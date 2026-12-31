from __future__ import annotations

import base64
import binascii
import io
import warnings

from fastapi import HTTPException, status
from PIL import Image, ImageOps, UnidentifiedImageError

MAX_AVATAR_BYTES = 2 * 1024 * 1024  # 2 MB decoded
AVATAR_SIZE = (256, 256)
Image.MAX_IMAGE_PIXELS = 25_000_000  # Block decompression bombs (~5000x5000)


def _matches_allowed_magic(raw: bytes) -> bool:
    if raw.startswith(b"\x89PNG\r\n\x1a\n"):
        return True
    if raw.startswith(b"\xff\xd8\xff"):
        return True
    if raw.startswith(b"RIFF") and len(raw) >= 12 and raw[8:12] == b"WEBP":
        return True
    if raw.startswith((b"GIF87a", b"GIF89a")):
        return True
    return False


def decode_and_sanitize_avatar(payload: str) -> tuple[bytes, str]:
    """Validate, re-encode, resize, and strip EXIF/metadata from an uploaded profile image.

    Accepts PNG, JPEG, WebP, or GIF only (explicitly rejects SVG/HTML/PDF/executables).
    Returns sanitized `(webp_bytes, "image/webp")`.
    """
    raw_str = (payload or "").strip()
    if raw_str.lower().startswith("data:"):
        if "," not in raw_str:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Malformed image upload data.",
            )
        header, b64_part = raw_str.split(",", 1)
        header_low = header.lower()
        if "svg" in header_low or not any(
            mime in header_low for mime in ("image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif")
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only PNG, JPG, WebP, or GIF images are allowed (SVG is blocked for security).",
            )
    else:
        b64_part = raw_str

    try:
        raw_bytes = base64.b64decode(b64_part, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid base64 image data.",
        ) from exc

    if len(raw_bytes) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded image is empty.",
        )
    if len(raw_bytes) > MAX_AVATAR_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Image must be 2 MB or smaller.",
        )

    # Check true file signature (never trust filename or Content-Type alone)
    if not _matches_allowed_magic(raw_bytes):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported or unsafe file type. Upload a real PNG, JPG, WebP, or GIF image.",
        )

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(raw_bytes)) as img:
                img.verify()
            with Image.open(io.BytesIO(raw_bytes)) as img:
                if (img.format or "").upper() not in {"PNG", "JPEG", "WEBP", "GIF"}:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Only PNG, JPG, WebP, or GIF images are allowed.",
                    )
                transposed = ImageOps.exif_transpose(img)
                has_alpha = transposed.mode in {"RGBA", "LA"} or (
                    transposed.mode == "P" and "transparency" in transposed.info
                )
                converted = transposed.convert("RGBA" if has_alpha else "RGB")
                cropped = ImageOps.fit(
                    converted,
                    AVATAR_SIZE,
                    method=Image.Resampling.LANCZOS,
                    centering=(0.5, 0.5),
                )
                # Strip all EXIF, GPS, ICC, and embedded chunks by saving fresh pixel buffer
                out = io.BytesIO()
                cropped.save(out, format="WEBP", quality=82, method=4)
                return out.getvalue(), "image/webp"
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError, Image.DecompressionBombWarning, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Image could not be verified safely. Please try a different PNG or JPG photo.",
        ) from exc
