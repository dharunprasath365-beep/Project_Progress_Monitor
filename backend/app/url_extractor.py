from __future__ import annotations

import html as html_lib
import ipaddress
import json
import re
import socket
from datetime import datetime, timezone
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit

import httpx
from fastapi import HTTPException, status

MAX_FETCH_BYTES = 512 * 1024  # 512 KB
MAX_REDIRECTS = 4
FETCH_TIMEOUT = 8.0

HOST_ORGANIZERS = {
    "devpost.com": "Devpost",
    "unstop.com": "Unstop",
    "devfolio.co": "Devfolio",
    "dorahacks.io": "DoraHacks",
    "mlh.io": "Major League Hacking",
    "ethglobal.com": "ETHGlobal",
    "hackerearth.com": "HackerEarth",
    "kaggle.com": "Kaggle",
    "lu.ma": "Luma",
    "luma.com": "Luma",
    "eventbrite.com": "Eventbrite",
    "meetup.com": "Meetup",
    "arxiv.org": "arXiv",
    "openreview.net": "OpenReview",
    "overleaf.com": "Overleaf",
    "ieeexplore.ieee.org": "IEEE",
    "ieee.org": "IEEE",
    "dl.acm.org": "ACM",
    "springer.com": "Springer",
    "github.com": "GitHub",
}

SITE_SUFFIX_RE = re.compile(
    r"\s*[\|\-–—]\s*(Devpost|Unstop|Devfolio|DoraHacks|Kaggle|Eventbrite|Luma|Meetup|arXiv|OpenReview|HackerEarth|ETHGlobal|GitHub|MLH).*$",
    re.IGNORECASE,
)

GITHUB_REPO_LINK_RE = re.compile(
    r"^https?://(?:www\.)?github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\.git)?(?:/|$|\?|#)",
    re.IGNORECASE,
)
PAPER_LINK_RE = re.compile(
    r"^https?://(?:www\.)?(?:overleaf\.com/(?:read|project)|arxiv\.org/(?:abs|pdf)|openreview\.net/forum|ieeexplore\.ieee\.org/document)/",
    re.IGNORECASE,
)
DECK_LINK_RE = re.compile(
    r"^https?://(?:docs\.google\.com/presentation|www\.canva\.com/design|pitch\.com/v/|slides\.com/)",
    re.IGNORECASE,
)
DATE_HINT_RE = re.compile(
    r"(?:deadline|submit(?:ting)?\s+by|submission(?:s)?\s+(?:close|due|end)|ends?\s+on|due\s+date)"
    r"[:\s\-]{0,6}"
    r"(\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)?"
    r"|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}"
    r"|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?,?\s+\d{4})",
    re.IGNORECASE,
)

IGNORED_GH_OWNERS = {
    "features",
    "topics",
    "collections",
    "events",
    "sponsors",
    "about",
    "pricing",
    "login",
    "signup",
    "join",
    "site",
    "orgs",
    "settings",
    "marketplace",
    "explore",
    "security",
}


def _is_public_ip(ip_str: str) -> bool:
    try:
        ip = ipaddress.ip_address(ip_str)
    except ValueError:
        return False
    return bool(
        ip.is_global
        and not ip.is_private
        and not ip.is_loopback
        and not ip.is_link_local
        and not ip.is_multicast
        and not ip.is_reserved
        and not ip.is_unspecified
    )


def validate_public_http_url(raw_url: str, *, resolve_dns: bool = True) -> str:
    url = (raw_url or "").strip()
    if not url:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Event URL is required",
        )
    if re.match(r"^[a-zA-Z][a-zA-Z0-9+.\-]*:", url) and not re.match(
        r"^[a-zA-Z][a-zA-Z0-9+.\-]*://", url
    ):
        # Allow bare host:port (e.g. example.com:8080/path), reject schemes like javascript:, data:, file:
        if not re.match(r"^[A-Za-z0-9.\-]+:\d+(?:/|$)", url):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Event URL must be a valid http:// or https:// URL",
            )
    if not re.match(r"^[a-zA-Z][a-zA-Z0-9+.\-]*://", url):
        url = f"https://{url}"

    parts = urlsplit(url)
    if parts.scheme.lower() not in {"http", "https"} or not parts.hostname:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Event URL must be a valid http:// or https:// URL",
        )
    if parts.username or parts.password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Event URL must not contain embedded credentials",
        )

    host = parts.hostname.lower().strip(".")
    if host in {"localhost", "metadata.google.internal"} or host.endswith(".local") or host.endswith(".internal"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Private or local URLs cannot be fetched",
        )

    # Reject literal private/loopback IP addresses even when DNS check is skipped in tests.
    try:
        literal_ip = ipaddress.ip_address(host)
        if not _is_public_ip(str(literal_ip)):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Private or local IP addresses cannot be fetched",
            )
    except ValueError:
        pass

    if resolve_dns:
        port = parts.port or (443 if parts.scheme.lower() == "https" else 80)
        try:
            infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
        except socket.gaierror as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Could not resolve hostname '{host}'",
            ) from exc
        if not infos:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Could not resolve hostname '{host}'",
            )
        for info in infos:
            ip_str = info[4][0]
            if not _is_public_ip(ip_str):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Event URL resolves to a non-public network address",
                )

    return url


def _fetch_html_safely(url: str) -> tuple[str, str, str | None]:
    """Fetch public HTML with SSRF checks on every redirect and bounded response size."""
    headers = {
        "User-Agent": (
            "Mozilla/5.0 (compatible; HackPulseBot/1.0; +https://project-progress-monitor-one.vercel.app)"
        ),
        "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.5",
        "Accept-Language": "en-US,en;q=0.9",
    }
    current = validate_public_http_url(url, resolve_dns=True)
    with httpx.Client(timeout=FETCH_TIMEOUT, follow_redirects=False) as client:
        for _ in range(MAX_REDIRECTS + 1):
            with client.stream("GET", current, headers=headers) as resp:
                if resp.status_code in {301, 302, 303, 307, 308}:
                    loc = resp.headers.get("location")
                    if not loc:
                        return "", current, "Redirect missing target location."
                    next_url = urljoin(current, loc)
                    current = validate_public_http_url(next_url, resolve_dns=True)
                    continue

                if resp.status_code >= 400:
                    return (
                        "",
                        current,
                        f"Site returned HTTP {resp.status_code}; filled details from URL structure instead.",
                    )

                ctype = (resp.headers.get("content-type") or "").lower()
                if ctype and not any(t in ctype for t in ("text/html", "application/xhtml", "text/plain", "application/json")):
                    return (
                        "",
                        current,
                        "URL does not point to an HTML event page; filled details from URL structure instead.",
                    )

                chunks: list[bytes] = []
                total = 0
                for chunk in resp.iter_bytes(chunk_size=16384):
                    total += len(chunk)
                    if total > MAX_FETCH_BYTES:
                        chunks.append(chunk[: MAX_FETCH_BYTES - (total - len(chunk))])
                        break
                    chunks.append(chunk)
                charset = resp.encoding or "utf-8"
                try:
                    text = b"".join(chunks).decode(charset, errors="replace")
                except LookupError:
                    text = b"".join(chunks).decode("utf-8", errors="replace")
                return text, current, None

    return "", current, "Too many redirects; filled details from URL structure instead."


class _PageMetadataParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.meta: dict[str, str] = {}
        self.title_parts: list[str] = []
        self._in_title = False
        self.json_ld_blocks: list[str] = []
        self._in_ld_json = False
        self._ld_parts: list[str] = []
        self.links: list[str] = []
        self.text_parts: list[str] = []
        self._skip_depth = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        if t == "title":
            self._in_title = True
        elif t == "script":
            stype = attr_map.get("type", "").lower()
            if "ld+json" in stype:
                self._in_ld_json = True
                self._ld_parts = []
            else:
                self._skip_depth += 1
        elif t in {"style", "noscript"}:
            self._skip_depth += 1
        elif t == "meta":
            key = (attr_map.get("property") or attr_map.get("name") or "").lower().strip()
            val = attr_map.get("content", "").strip()
            if key and val and key not in self.meta:
                self.meta[key] = html_lib.unescape(val)
        elif t == "a":
            href = attr_map.get("href", "").strip()
            if href:
                self.links.append(href)

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t == "title":
            self._in_title = False
        elif t == "script":
            if self._in_ld_json:
                self._in_ld_json = False
                block = "".join(self._ld_parts).strip()
                if block:
                    self.json_ld_blocks.append(block)
            elif self._skip_depth > 0:
                self._skip_depth -= 1
        elif t in {"style", "noscript"} and self._skip_depth > 0:
            self._skip_depth -= 1

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self.title_parts.append(data)
        if self._in_ld_json:
            self._ld_parts.append(data)
        elif self._skip_depth == 0 and len(self.text_parts) < 400:
            stripped = data.strip()
            if stripped:
                self.text_parts.append(stripped)


def _flatten_json_ld(blocks: list[str]) -> list[dict]:
    items: list[dict] = []

    def _visit(node) -> None:
        if isinstance(node, dict):
            if isinstance(node.get("@graph"), list):
                for sub in node["@graph"]:
                    _visit(sub)
            items.append(node)
        elif isinstance(node, list):
            for sub in node:
                _visit(sub)

    for raw in blocks:
        try:
            _visit(json.loads(raw))
        except (ValueError, TypeError):
            continue
    return items


def _parse_datetime_string(raw: str | None) -> datetime | None:
    if not raw:
        return None
    s = raw.strip().replace("Sept ", "Sep ").replace("Sept.", "Sep.")
    if not s:
        return None
    # ISO 8601
    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        pass
    # Common textual formats
    for fmt in (
        "%b %d, %Y",
        "%B %d, %Y",
        "%b %d %Y",
        "%B %d %Y",
        "%b. %d, %Y",
        "%d %b %Y",
        "%d %B %Y",
        "%d %b, %Y",
        "%d %B, %Y",
        "%Y-%m-%d %H:%M",
        "%Y-%m-%d %H:%M:%S",
    ):
        try:
            return datetime.strptime(s, fmt).replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    return None


def _host_to_organizer(host: str) -> str:
    h = host.lower().removeprefix("www.")
    for domain, label in HOST_ORGANIZERS.items():
        if h == domain or h.endswith("." + domain):
            return label
    base = h.split(".")[0] if h else ""
    return base.replace("-", " ").replace("_", " ").title() if base else ""


def _title_from_url(url: str) -> str:
    parts = urlsplit(url)
    segs = [s for s in parts.path.split("/") if s and s not in {"events", "event", "hackathons", "hackathon", "competitions", "competition", "challenges", "c", "p", "read", "project", "abs"}]
    if not segs:
        return _host_to_organizer(parts.hostname or "")
    candidate = segs[-1] if len(segs) == 1 else (segs[1] if parts.hostname and "github.com" in parts.hostname.lower() else segs[0])
    candidate = re.sub(r"[-_]+", " ", candidate).strip()
    candidate = re.sub(r"\.\w+$", "", candidate)
    return candidate.title()[:160]


def _classify_event_type(url: str, title: str, description: str, ld_types: set[str]) -> str:
    host = (urlsplit(url).hostname or "").lower()
    blob = f"{host} {url} {title} {description} {' '.join(ld_types)}".lower()

    if (
        any(d in host for d in ("arxiv.org", "openreview.net", "overleaf.com", "ieee.org", "dl.acm.org", "springer.com"))
        or "scholarlyarticle" in ld_types
        or any(k in blob for k in ("paper presentation", "research paper", "call for papers", "symposium", "journal", "manuscript", "abstract submission", "conference paper"))
    ):
        return "paper"
    if (
        any(d in host for d in ("devpost.com", "devfolio.co", "dorahacks.io", "mlh.io", "ethglobal.com", "hackerearth.com"))
        or any(k in blob for k in ("hackathon", "buildathon", "makeathon", "hack day", "hackfest", "codefest"))
    ):
        return "hackathon"
    if (
        any(d in host for d in ("kaggle.com", "codeforces.com", "leetcode.com", "topcoder.com"))
        or any(k in blob for k in ("competition", "contest", "olympiad", "datathon", "case study", "ideathon", "quiz", "tournament", "challenge"))
    ):
        return "competition"
    return "hackathon"


def _extract_location(ld_event: dict | None, text_blob: str) -> str:
    if ld_event:
        loc = ld_event.get("location")
        if isinstance(loc, list) and loc:
            loc = loc[0]
        if isinstance(loc, str) and loc.strip():
            return loc.strip()[:140]
        if isinstance(loc, dict):
            ltype = str(loc.get("@type") or "").lower()
            if "virtuallocation" in ltype:
                return "Online"
            name = str(loc.get("name") or "").strip()
            addr = loc.get("address")
            city = ""
            if isinstance(addr, str):
                city = addr.strip()
            elif isinstance(addr, dict):
                city = ", ".join(
                    p for p in [addr.get("addressLocality"), addr.get("addressCountry")] if isinstance(p, str) and p.strip()
                )
            combined = " · ".join(p for p in [name, city] if p)
            if combined:
                return combined[:140]
        mode = str(ld_event.get("eventAttendanceMode") or "").lower()
        if "online" in mode:
            return "Online"
        if "mixed" in mode:
            return "Hybrid"

    low = text_blob.lower()
    if "hybrid" in low:
        return "Hybrid"
    if any(k in low for k in ("online event", "virtual event", "fully online", "mode: online", "venue: online")):
        return "Online"
    return ""


def _pick_ld_primary(ld_items: list[dict]) -> tuple[dict | None, set[str]]:
    ld_types: set[str] = set()
    preferred: dict | None = None
    fallback: dict | None = None
    for item in ld_items:
        raw_type = item.get("@type")
        types = [raw_type] if isinstance(raw_type, str) else (raw_type if isinstance(raw_type, list) else [])
        norm = [str(t).lower() for t in types if t]
        ld_types.update(norm)
        if any(k in t for t in norm for k in ("event", "hackathon", "scholarlyarticle", "competition")):
            if preferred is None:
                preferred = item
        elif fallback is None and (item.get("name") or item.get("headline")):
            fallback = item
    return preferred or fallback, ld_types


def _clean_title(raw: str) -> str:
    t = html_lib.unescape(raw or "").strip()
    t = re.sub(r"\s+", " ", t)
    cleaned = SITE_SUFFIX_RE.sub("", t).strip(" -|–—")
    return (cleaned or t)[:160]


def _extract_related_links(page_url: str, anchors: list[str]) -> dict[str, str]:
    found = {"repo_url": "", "deck_url": "", "paper_url": ""}
    candidates = [page_url] + [urljoin(page_url, href) for href in anchors[:120]]
    for raw in candidates:
        parts = urlsplit(raw)
        if parts.scheme.lower() not in {"http", "https"}:
            continue
        if not found["repo_url"]:
            m = GITHUB_REPO_LINK_RE.match(raw)
            if m and m.group(1).lower() not in IGNORED_GH_OWNERS:
                found["repo_url"] = f"https://github.com/{m.group(1)}/{m.group(2)}"
        if not found["paper_url"] and PAPER_LINK_RE.match(raw):
            found["paper_url"] = raw[:400]
        if not found["deck_url"] and DECK_LINK_RE.match(raw):
            found["deck_url"] = raw[:400]
    return found


def extract_metadata_from_html(url: str, html_text: str, warning: str | None = None) -> dict:
    """Parse HTML/JSON-LD/OG tags and return normalized Event fields."""
    parser = _PageMetadataParser()
    if html_text:
        try:
            parser.feed(html_text)
        except Exception:
            pass

    ld_items = _flatten_json_ld(parser.json_ld_blocks)
    ld_primary, ld_types = _pick_ld_primary(ld_items)

    # Title
    title_raw = ""
    if ld_primary:
        title_raw = str(ld_primary.get("name") or ld_primary.get("headline") or "")
    if not title_raw:
        title_raw = (
            parser.meta.get("og:title")
            or parser.meta.get("twitter:title")
            or "".join(parser.title_parts)
        )
    title = _clean_title(title_raw) or _title_from_url(url)

    # Description
    desc_raw = ""
    if ld_primary and isinstance(ld_primary.get("description"), str):
        desc_raw = ld_primary["description"]
    if not desc_raw:
        desc_raw = (
            parser.meta.get("og:description")
            or parser.meta.get("description")
            or parser.meta.get("twitter:description")
            or ""
        )
    description = re.sub(r"\s+", " ", html_lib.unescape(desc_raw)).strip()[:1000]

    # Organizer
    organizer = ""
    if ld_primary:
        org = ld_primary.get("organizer") or ld_primary.get("publisher")
        if isinstance(org, list) and org:
            org = org[0]
        if isinstance(org, dict):
            organizer = str(org.get("name") or "").strip()
        elif isinstance(org, str):
            organizer = org.strip()
    if not organizer:
        organizer = (
            parser.meta.get("og:site_name")
            or parser.meta.get("author")
            or _host_to_organizer(urlsplit(url).hostname or "")
        )
    organizer = organizer[:140]

    # Dates
    deadline_dt: datetime | None = None
    event_dt: datetime | None = None
    if ld_primary:
        event_dt = _parse_datetime_string(str(ld_primary.get("startDate") or ""))
        deadline_dt = _parse_datetime_string(str(ld_primary.get("endDate") or ""))
        if deadline_dt is None and event_dt is not None:
            deadline_dt = event_dt

    if deadline_dt is None:
        for key in ("event:end_time", "event:start_time", "article:expiration_time", "article:published_time"):
            dt = _parse_datetime_string(parser.meta.get(key))
            if dt is not None:
                deadline_dt = dt
                break

    page_text = " ".join(parser.text_parts)
    if deadline_dt is None:
        m = DATE_HINT_RE.search(f"{description} {page_text}")
        if m:
            deadline_dt = _parse_datetime_string(m.group(1))

    venue = _extract_location(ld_primary, f"{description} {page_text}")
    event_type = _classify_event_type(url, title, description, ld_types)
    related = _extract_related_links(url, parser.links)

    now = datetime.now(timezone.utc)
    event_status = "active"
    stage = "Ideation"
    if deadline_dt is not None:
        if deadline_dt < now:
            event_status = "completed"
            stage = "Submitted"
        elif (deadline_dt - now).days > 14:
            event_status = "upcoming"
    elif event_dt is not None and event_dt > now:
        event_status = "upcoming"

    result = {
        "event_url": url[:500],
        "title": title,
        "event_type": event_type,
        "organizer": organizer,
        "description": description,
        "venue": venue,
        "submission_deadline": deadline_dt.isoformat() if deadline_dt else None,
        "event_date": event_dt.isoformat() if event_dt else None,
        "status": event_status,
        "stage": stage,
        "repo_url": related["repo_url"],
        "deck_url": related["deck_url"],
        "paper_url": related["paper_url"],
        "warning": warning,
    }
    extracted = [
        k
        for k in (
            "title",
            "event_type",
            "organizer",
            "description",
            "venue",
            "submission_deadline",
            "status",
            "stage",
            "repo_url",
            "deck_url",
            "paper_url",
        )
        if result.get(k)
    ]
    result["extracted_fields"] = extracted
    return result


def extract_event_from_url(raw_url: str) -> dict:
    """Validate, safely fetch, and extract structured Event fields from an event URL."""
    validated_url = validate_public_http_url(raw_url, resolve_dns=True)
    html_text = ""
    final_url = validated_url
    warning: str | None = None
    try:
        html_text, final_url, warning = _fetch_html_safely(validated_url)
    except HTTPException:
        raise
    except httpx.HTTPError as exc:
        warning = f"Could not reach site ({type(exc).__name__}); filled details from URL structure instead."
    return extract_metadata_from_html(final_url, html_text, warning=warning)
