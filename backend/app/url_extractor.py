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

MAX_FETCH_BYTES = 768 * 1024  # 768 KB (Next.js __NEXT_DATA__ pages can be ~300-600 KB)
MAX_REDIRECTS = 4
FETCH_TIMEOUT = 9.0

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
    "townscript.com": "Townscript",
    "konfhub.com": "KonfHub",
}

PLATFORM_NAMES = {
    "unstop",
    "devpost",
    "devfolio",
    "dorahacks",
    "kaggle",
    "eventbrite",
    "luma",
    "meetup",
    "arxiv",
    "openreview",
    "hackerearth",
    "ethglobal",
    "github",
    "mlh",
    "major league hacking",
    "townscript",
    "konfhub",
    "dare2compete",
}

PLATFORM_PART_RE = re.compile(
    r"^(?:(?:register\s+(?:now|on|for)\s+)?(?:unstop|dare2compete|devpost|devfolio|dorahacks|kaggle|eventbrite|luma|meetup|arxiv|openreview|hackerearth|ethglobal|github|mlh|townscript|konfhub)|competitions?(?:\s*&\s*hackathons?)?|hackathons?(?:\s*&\s*competitions?)?|home|official\s+page)$",
    re.IGNORECASE,
)

BOILERPLATE_DESC_RE = re.compile(
    r"^(?:discover\s+hackathons|explore\s+competitions|sign\s+in\s+to|log\s+in\s+to|create\s+an\s+account|cookies?\s+|javascript\s+is\s+required|unstop\s*[-–—]\s*connecting\s+talent)",
    re.IGNORECASE,
)

HTML_TAG_RE = re.compile(r"<[^>]+>")
BLOCK_TAG_RE = re.compile(r"</?(?:p|div|br|li|h[1-6]|tr)[^>]*>", re.IGNORECASE)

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
    r"(?:deadline|submit(?:ting)?\s+by|submission(?:s)?\s+(?:close|due|end)|registration\s+(?:deadline|closes|ends)|ends?\s+on|due\s+date)"
    r"[:\s\-]{0,8}"
    r"(\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?)?"
    r"|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}"
    r"|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?,?\s+\d{4})",
    re.IGNORECASE,
)
VENUE_LABEL_RE = re.compile(
    r"(?:^|[\n\r|•·])\s*(?:venue|location|where|event\s+mode|mode)\s*[:\-–]\s*([^\n\r|•·]{2,90})",
    re.IGNORECASE,
)
UNSTOP_ID_RE = re.compile(
    r"^/(?:hackathons|competitions|workshops|conferences|events|quizzes|college-fests|scholarships|internships)/[^?#]*?-(\d{4,12})(?:[/?#]|$)",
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

EVENT_LD_TYPES = {
    "event",
    "hackathon",
    "businessevent",
    "educationevent",
    "socialevent",
    "screeningevent",
    "exhibitionevent",
    "literaryevent",
    "scholarlyarticle",
    "competition",
    "sports_event",
    "sportsevent",
}

SKIP_LD_TYPES = {
    "website",
    "webpage",
    "organization",
    "breadcrumblist",
    "searchaction",
    "person",
    "sitenavigationelement",
    "listitem",
}


def _strip_html(raw: str | None) -> str:
    if not raw:
        return ""
    text = BLOCK_TAG_RE.sub(" ", raw)
    text = HTML_TAG_RE.sub(" ", text)
    text = html_lib.unescape(text)
    return re.sub(r"\s+", " ", text).strip()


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


def _fetch_safely(url: str, *, accept: str = "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.5") -> tuple[str, str, int, str | None]:
    """Fetch public HTTP resource with SSRF validation on every redirect and bounded size."""
    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
            "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
        ),
        "Accept": accept,
        "Accept-Language": "en-US,en;q=0.9",
    }
    current = validate_public_http_url(url, resolve_dns=True)
    with httpx.Client(timeout=FETCH_TIMEOUT, follow_redirects=False) as client:
        for _ in range(MAX_REDIRECTS + 1):
            with client.stream("GET", current, headers=headers) as resp:
                if resp.status_code in {301, 302, 303, 307, 308}:
                    loc = resp.headers.get("location")
                    if not loc:
                        return "", current, resp.status_code, "Redirect missing target location."
                    next_url = urljoin(current, loc)
                    current = validate_public_http_url(next_url, resolve_dns=True)
                    continue

                if resp.status_code >= 400:
                    return (
                        "",
                        current,
                        resp.status_code,
                        f"Site returned HTTP {resp.status_code}; filled details from URL structure instead.",
                    )

                ctype = (resp.headers.get("content-type") or "").lower()
                if ctype and not any(t in ctype for t in ("text/html", "application/xhtml", "text/plain", "application/json")):
                    return (
                        "",
                        current,
                        resp.status_code,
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
                return text, current, resp.status_code, None

    return "", current, 302, "Too many redirects; filled details from URL structure instead."


class _PageMetadataParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.meta: dict[str, str] = {}
        self.title_parts: list[str] = []
        self._in_title = False
        self.h1_list: list[str] = []
        self._in_h1 = False
        self._h1_parts: list[str] = []
        self.paragraphs: list[str] = []
        self._in_p = False
        self._p_parts: list[str] = []
        self.json_ld_blocks: list[str] = []
        self._in_ld_json = False
        self._ld_parts: list[str] = []
        self.next_data_blocks: list[str] = []
        self._in_next_data = False
        self._next_parts: list[str] = []
        self.links: list[str] = []
        self.text_parts: list[str] = []
        self._skip_depth = 0
        self._in_chrome_depth = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        t = tag.lower()
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        if t in {"header", "nav", "footer"}:
            self._in_chrome_depth += 1
        elif t == "title":
            self._in_title = True
        elif t == "h1" and len(self.h1_list) < 5:
            self._in_h1 = True
            self._h1_parts = []
        elif t == "p" and self._in_chrome_depth == 0 and len(self.paragraphs) < 12:
            self._in_p = True
            self._p_parts = []
        elif t == "script":
            stype = attr_map.get("type", "").lower()
            sid = attr_map.get("id", "").lower()
            if "ld+json" in stype:
                self._in_ld_json = True
                self._ld_parts = []
            elif sid == "__next_data__" or ("json" in stype and sid):
                self._in_next_data = True
                self._next_parts = []
            else:
                self._skip_depth += 1
        elif t in {"style", "noscript", "svg"}:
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
        if t in {"header", "nav", "footer"} and self._in_chrome_depth > 0:
            self._in_chrome_depth -= 1
        elif t == "title":
            self._in_title = False
        elif t == "h1" and self._in_h1:
            self._in_h1 = False
            txt = re.sub(r"\s+", " ", html_lib.unescape("".join(self._h1_parts))).strip()
            if txt:
                self.h1_list.append(txt)
        elif t == "p" and self._in_p:
            self._in_p = False
            txt = re.sub(r"\s+", " ", html_lib.unescape("".join(self._p_parts))).strip()
            if len(txt) >= 35 and not BOILERPLATE_DESC_RE.match(txt):
                self.paragraphs.append(txt)
        elif t == "script":
            if self._in_ld_json:
                self._in_ld_json = False
                block = "".join(self._ld_parts).strip()
                if block:
                    self.json_ld_blocks.append(block)
            elif self._in_next_data:
                self._in_next_data = False
                block = "".join(self._next_parts).strip()
                if block:
                    self.next_data_blocks.append(block)
            elif self._skip_depth > 0:
                self._skip_depth -= 1
        elif t in {"style", "noscript", "svg"} and self._skip_depth > 0:
            self._skip_depth -= 1

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self.title_parts.append(data)
        if self._in_h1:
            self._h1_parts.append(data)
        if self._in_p:
            self._p_parts.append(data)
        if self._in_ld_json:
            self._ld_parts.append(data)
        elif self._in_next_data:
            self._next_parts.append(data)
        elif self._skip_depth == 0 and len(self.text_parts) < 500:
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


def _find_next_data_event(blocks: list[str]) -> dict:
    """Heuristically extract event title, description, dates, organizer & venue from Next.js JSON."""
    extracted: dict[str, str | None] = {}
    best_score = 0

    def _walk(node, depth: int = 0) -> None:
        nonlocal best_score, extracted
        if depth > 9:
            return
        if isinstance(node, list):
            for item in node[:20]:
                _walk(item, depth + 1)
            return
        if not isinstance(node, dict):
            return

        title = node.get("name") or node.get("title") or node.get("event_name")
        desc = (
            node.get("description")
            or node.get("desc")
            or node.get("details")
            or node.get("tagline")
            or node.get("summary")
        )
        start = node.get("start_at") or node.get("starts_at") or node.get("startDate") or node.get("start_date")
        end = node.get("end_at") or node.get("ends_at") or node.get("endDate") or node.get("end_date")
        venue = ""
        if isinstance(node.get("is_online"), bool):
            if node["is_online"]:
                venue = "Online"
        geo = node.get("geo_address_json") or node.get("geo_address_info")
        if isinstance(geo, dict):
            parts = [geo.get("full_address"), geo.get("address"), geo.get("city"), geo.get("country")]
            joined = ", ".join(p.strip() for p in parts if isinstance(p, str) and p.strip())
            if joined:
                venue = joined
        if not venue:
            loc = node.get("location") or node.get("venue")
            if isinstance(loc, str) and loc.strip():
                venue = loc.strip()
            elif isinstance(loc, dict):
                parts = [loc.get("name"), loc.get("city"), loc.get("address")]
                joined = ", ".join(p.strip() for p in parts if isinstance(p, str) and p.strip())
                if joined:
                    venue = joined
        if not venue and isinstance(node.get("city"), str) and node["city"].strip():
            venue = node["city"].strip()
        if not venue and isinstance(node.get("mode"), str) and node["mode"].strip():
            venue = node["mode"].strip().title()
        if not venue and isinstance(node.get("region"), str) and node["region"].strip():
            reg = node["region"].strip().lower()
            venue = "Online" if reg == "online" else ("Hybrid" if reg == "hybrid" else reg.title())

        if isinstance(title, str) and len(title.strip()) >= 3 and (desc or start or end or venue):
            clean_t = _strip_html(title)
            if clean_t.lower() not in PLATFORM_NAMES:
                score = 2
                if isinstance(desc, str) and len(_strip_html(desc)) >= 20:
                    score += 3
                if start or end:
                    score += 2
                if venue:
                    score += 2
                if score > best_score:
                    best_score = score
                    org = ""
                    raw_org = node.get("organization") or node.get("organisation") or node.get("organizer")
                    if isinstance(raw_org, dict):
                        org = str(raw_org.get("name") or "").strip()
                    elif isinstance(raw_org, str):
                        org = raw_org.strip()
                    elif isinstance(node.get("org_name"), str):
                        org = node["org_name"].strip()
                    elif isinstance(node.get("hosts"), list) and node["hosts"] and isinstance(node["hosts"][0], dict):
                        org = str(node["hosts"][0].get("name") or "").strip()

                    extracted = {
                        "title": clean_t[:160],
                        "description": _strip_html(desc)[:1000] if isinstance(desc, str) else "",
                        "organizer": org[:140],
                        "venue": _strip_html(venue)[:140],
                        "start": str(start) if start else None,
                        "end": str(end) if end else None,
                    }

        for val in node.values():
            if isinstance(val, (dict, list)):
                _walk(val, depth + 1)

    for raw in blocks:
        try:
            _walk(json.loads(raw))
        except (ValueError, TypeError):
            continue
    return extracted


def _parse_datetime_string(raw: str | None) -> datetime | None:
    if not raw:
        return None
    s = raw.strip().replace("Sept ", "Sep ").replace("Sept.", "Sep.")
    if not s:
        return None
    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        pass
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
    segs = [
        s
        for s in parts.path.split("/")
        if s
        and s.lower()
        not in {
            "events",
            "event",
            "hackathons",
            "hackathon",
            "competitions",
            "competition",
            "challenges",
            "c",
            "p",
            "read",
            "project",
            "abs",
            "workshops",
            "quizzes",
            "college-fests",
        }
    ]
    if not segs:
        return _host_to_organizer(parts.hostname or "")
    candidate = (
        segs[-1]
        if len(segs) == 1
        else (segs[1] if parts.hostname and "github.com" in parts.hostname.lower() else segs[0])
    )
    # Strip trailing numeric IDs (e.g. unstop slug-1234567)
    candidate = re.sub(r"-\d{4,12}$", "", candidate)
    candidate = re.sub(r"[-_]+", " ", candidate).strip()
    candidate = re.sub(r"\.\w+$", "", candidate)
    return candidate.title()[:160]


def _classify_event_type(url: str, title: str, description: str, ld_types: set[str]) -> str:
    host = (urlsplit(url).hostname or "").lower()
    blob = f"{host} {url} {title} {description} {' '.join(ld_types)}".lower()

    if (
        any(d in host for d in ("arxiv.org", "openreview.net", "overleaf.com", "ieee.org", "dl.acm.org", "springer.com"))
        or "scholarlyarticle" in ld_types
        or any(
            k in blob
            for k in (
                "paper presentation",
                "research paper",
                "call for papers",
                "symposium",
                "journal",
                "manuscript",
                "abstract submission",
                "conference paper",
            )
        )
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
        mode = str(ld_event.get("eventAttendanceMode") or "").lower()
        loc = ld_event.get("location")
        if isinstance(loc, list) and loc:
            loc = loc[0]
        if isinstance(loc, str) and loc.strip():
            return _strip_html(loc)[:140]
        if isinstance(loc, dict):
            ltype = str(loc.get("@type") or "").lower()
            if "virtuallocation" in ltype:
                return "Hybrid" if "mixed" in mode else "Online"
            name = _strip_html(str(loc.get("name") or ""))
            addr = loc.get("address")
            city = ""
            if isinstance(addr, str):
                city = _strip_html(addr)
            elif isinstance(addr, dict):
                city = ", ".join(
                    p.strip()
                    for p in [
                        addr.get("streetAddress"),
                        addr.get("addressLocality"),
                        addr.get("addressRegion"),
                        addr.get("addressCountry"),
                    ]
                    if isinstance(p, str) and p.strip()
                )
            combined = " · ".join(p for p in [name, city] if p and p.lower() not in name.lower())
            if not combined:
                combined = name or city
            if combined:
                return f"{combined} (Hybrid)"[:140] if "mixed" in mode and "hybrid" not in combined.lower() else combined[:140]
        if "online" in mode:
            return "Online"
        if "mixed" in mode:
            return "Hybrid"
        if "offline" in mode:
            return "In-Person"

    # Explicit labeled venue/location/mode in visible text
    m = VENUE_LABEL_RE.search(text_blob)
    if m:
        candidate = re.sub(r"\s+", " ", m.group(1)).strip(" ,;:-")
        if 2 <= len(candidate) <= 90 and not re.search(r"^(?:http|sign\s+in|log\s+in|click)", candidate, re.IGNORECASE):
            return candidate

    low = text_blob.lower()
    if re.search(r"\bhybrid(?:\s+(?:event|mode|hackathon|format|conference))?\b", low):
        return "Hybrid"
    if re.search(r"\b(?:online|virtual)\s+(?:event|hackathon|competition|conference|mode|format|edition|challenge|round)\b", low) or re.search(r"\b(?:fully|100%)\s+(?:online|virtual)\b", low):
        return "Online"
    if re.search(r"\b(?:in[\s\-]person|offline)\s+(?:event|hackathon|competition|conference|mode|format|venue)\b", low) or re.search(r"\bon[\s\-]campus\b", low):
        return "In-Person"
    if re.search(r"\b(?:online|virtual)\b", low) and not re.search(r"\b(?:offline|in[\s\-]person)\b", low):
        return "Online"
    return ""


def _pick_ld_primary(ld_items: list[dict]) -> tuple[dict | None, set[str]]:
    ld_types: set[str] = set()
    preferred: dict | None = None
    for item in ld_items:
        raw_type = item.get("@type")
        types = [raw_type] if isinstance(raw_type, str) else (raw_type if isinstance(raw_type, list) else [])
        norm = [str(t).lower().split("/")[-1] for t in types if t]
        ld_types.update(norm)
        if any(t in SKIP_LD_TYPES for t in norm) and not any(t in EVENT_LD_TYPES for t in norm):
            continue
        if any(t in EVENT_LD_TYPES or "event" in t for t in norm):
            if preferred is None:
                preferred = item
    return preferred, ld_types


def _clean_title(raw: str) -> str:
    t = _strip_html(raw)
    if not t:
        return ""
    # Split on common title separators and drop platform-only segments (prefix or suffix)
    parts = [p.strip(" -|–—·:") for p in re.split(r"\s*[\|–—·]\s*|\s+-\s+", t) if p.strip(" -|–—·:")]
    kept = [p for p in parts if not PLATFORM_PART_RE.match(p)]
    if kept:
        # Prefer the longest informative segment if multiple remain (e.g., "Smart India Hackathon 2027")
        result = kept[0] if len(kept[0]) >= 10 else max(kept, key=len)
    else:
        result = t
    return result[:160]


def _is_good_title(candidate: str) -> bool:
    c = (candidate or "").strip()
    if len(c) < 3:
        return False
    return c.lower() not in PLATFORM_NAMES and not PLATFORM_PART_RE.match(c)


def _is_good_description(candidate: str) -> bool:
    c = (candidate or "").strip()
    return len(c) >= 20 and not BOILERPLATE_DESC_RE.match(c)


def _extract_related_links(page_url: str, anchors: list[str]) -> dict[str, str]:
    found = {"repo_url": "", "deck_url": "", "paper_url": ""}
    candidates = [page_url] + [urljoin(page_url, href) for href in anchors[:140]]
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


def _build_result(
    *,
    url: str,
    title: str,
    event_type: str,
    organizer: str,
    description: str,
    venue: str,
    deadline_dt: datetime | None,
    event_dt: datetime | None,
    repo_url: str = "",
    deck_url: str = "",
    paper_url: str = "",
    warning: str | None = None,
) -> dict:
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
        "title": title[:160],
        "event_type": event_type,
        "organizer": organizer[:140],
        "description": description[:1000],
        "venue": venue[:140],
        "submission_deadline": deadline_dt.isoformat() if deadline_dt else None,
        "event_date": event_dt.isoformat() if event_dt else None,
        "status": event_status,
        "stage": stage,
        "repo_url": repo_url[:400],
        "deck_url": deck_url[:400],
        "paper_url": paper_url[:400],
        "warning": warning,
    }
    result["extracted_fields"] = [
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
    return result


def parse_unstop_api_payload(url: str, payload: dict) -> dict | None:
    """Parse Unstop public competition JSON into Event fields."""
    comp = payload.get("data", {}).get("competition") or payload.get("data") or payload
    if not isinstance(comp, dict) or not comp.get("title"):
        return None

    title = _strip_html(str(comp.get("title")))
    org_obj = comp.get("organisation") or comp.get("organization") or {}
    organizer = (
        _strip_html(str(org_obj.get("name") or ""))
        if isinstance(org_obj, dict)
        else ""
    ) or "Unstop"

    desc_raw = (
        comp.get("details")
        or (comp.get("seo_details") or {}).get("description")
        or comp.get("description")
        or ""
    )
    description = _strip_html(str(desc_raw))[:1000]

    region = str(comp.get("region") or "").strip().lower()
    venue = ""
    addr_obj = comp.get("address_with_country_logo") or {}
    if isinstance(addr_obj, dict):
        loc_parts = [
            addr_obj.get("address"),
            addr_obj.get("city"),
            addr_obj.get("state"),
            (addr_obj.get("country") or {}).get("name") if isinstance(addr_obj.get("country"), dict) else addr_obj.get("country"),
        ]
        loc_str = ", ".join(p.strip() for p in loc_parts if isinstance(p, str) and p.strip())
    else:
        loc_str = ""
    if region == "online":
        venue = "Online"
    elif region == "hybrid":
        venue = f"{loc_str} (Hybrid)" if loc_str else "Hybrid"
    elif loc_str:
        venue = loc_str
    elif region:
        venue = "In-Person" if region == "offline" else region.title()

    regn = comp.get("regnRequirements") or {}
    deadline_dt = _parse_datetime_string(
        str(regn.get("end_regn_dt") or comp.get("end_date") or "")
    )
    event_dt = _parse_datetime_string(str(comp.get("start_date") or ""))

    raw_type = str(comp.get("type") or "").lower()
    if "hack" in raw_type or "/hackathons/" in url.lower():
        event_type = "hackathon"
    elif "paper" in raw_type:
        event_type = "paper"
    else:
        event_type = _classify_event_type(url, title, description, set())

    return _build_result(
        url=url,
        title=title,
        event_type=event_type,
        organizer=organizer,
        description=description,
        venue=venue,
        deadline_dt=deadline_dt,
        event_dt=event_dt,
    )


def _try_unstop_public_api(url: str) -> dict | None:
    parts = urlsplit(url)
    host = (parts.hostname or "").lower().removeprefix("www.")
    if host != "unstop.com":
        return None
    m = UNSTOP_ID_RE.search(parts.path)
    if not m:
        return None
    comp_id = m.group(1)
    api_url = f"https://unstop.com/api/public/competition/{comp_id}"
    try:
        body, _final, status_code, err = _fetch_safely(api_url, accept="application/json")
        if err or status_code != 200 or not body:
            return None
        return parse_unstop_api_payload(url, json.loads(body))
    except (HTTPException, httpx.HTTPError, ValueError, TypeError):
        return None


def extract_metadata_from_html(url: str, html_text: str, warning: str | None = None) -> dict:
    """Parse HTML/JSON-LD/__NEXT_DATA__/OG/headings/paragraphs into normalized Event fields."""
    parser = _PageMetadataParser()
    if html_text:
        try:
            parser.feed(html_text)
        except Exception:
            pass

    ld_items = _flatten_json_ld(parser.json_ld_blocks)
    ld_primary, ld_types = _pick_ld_primary(ld_items)
    next_data = _find_next_data_event(parser.next_data_blocks)

    # Title: prefer Event JSON-LD -> Next.js event -> og:title / twitter:title -> h1 -> <title> -> URL slug
    title_candidates = [
        _clean_title(str(ld_primary.get("name") or ld_primary.get("headline") or "")) if ld_primary else "",
        _clean_title(str(next_data.get("title") or "")),
        _clean_title(parser.meta.get("og:title") or ""),
        _clean_title(parser.meta.get("twitter:title") or ""),
        *[_clean_title(h) for h in parser.h1_list],
        _clean_title("".join(parser.title_parts)),
    ]
    title = next((c for c in title_candidates if _is_good_title(c)), "") or _title_from_url(url)

    # Description: prefer Event JSON-LD -> Next.js event -> OG/meta -> first substantive body paragraphs
    desc_candidates = [
        _strip_html(str(ld_primary.get("description") or "")) if ld_primary and isinstance(ld_primary.get("description"), str) else "",
        _strip_html(str(next_data.get("description") or "")),
        _strip_html(parser.meta.get("og:description") or ""),
        _strip_html(parser.meta.get("description") or ""),
        _strip_html(parser.meta.get("twitter:description") or ""),
    ]
    description = next((d for d in desc_candidates if _is_good_description(d)), "")
    if not description and parser.paragraphs:
        description = " ".join(parser.paragraphs[:3])[:1000]

    # Organizer
    organizer = ""
    if ld_primary:
        org = ld_primary.get("organizer") or ld_primary.get("publisher")
        if isinstance(org, list) and org:
            org = org[0]
        if isinstance(org, dict):
            organizer = _strip_html(str(org.get("name") or ""))
        elif isinstance(org, str):
            organizer = _strip_html(org)
    if not organizer and next_data.get("organizer"):
        organizer = str(next_data["organizer"])
    if not organizer:
        organizer = (
            parser.meta.get("og:site_name")
            or parser.meta.get("author")
            or _host_to_organizer(urlsplit(url).hostname or "")
        )

    # Dates
    deadline_dt: datetime | None = None
    event_dt: datetime | None = None
    if ld_primary:
        event_dt = _parse_datetime_string(str(ld_primary.get("startDate") or ""))
        deadline_dt = _parse_datetime_string(str(ld_primary.get("endDate") or ""))
    if event_dt is None and next_data.get("start"):
        event_dt = _parse_datetime_string(next_data["start"])
    if deadline_dt is None and next_data.get("end"):
        deadline_dt = _parse_datetime_string(next_data["end"])
    if deadline_dt is None and event_dt is not None:
        deadline_dt = event_dt
    if deadline_dt is None:
        for key in ("event:end_time", "event:start_time", "article:expiration_time", "article:published_time"):
            dt = _parse_datetime_string(parser.meta.get(key))
            if dt is not None:
                deadline_dt = dt
                break

    page_text = "\n".join(parser.text_parts)
    if deadline_dt is None:
        m = DATE_HINT_RE.search(f"{description}\n{page_text}")
        if m:
            deadline_dt = _parse_datetime_string(m.group(1))

    # Venue / Mode: prefer JSON-LD location -> Next.js structured venue -> labeled text / mode keywords
    venue = _extract_location(ld_primary, "") if ld_primary else ""
    if not venue and next_data.get("venue"):
        venue = str(next_data["venue"])[:140]
    if not venue:
        venue = _extract_location(None, f"{description}\n{page_text}")

    event_type = _classify_event_type(url, title, description, ld_types)
    related = _extract_related_links(url, parser.links)

    return _build_result(
        url=url,
        title=title,
        event_type=event_type,
        organizer=organizer,
        description=description,
        venue=venue,
        deadline_dt=deadline_dt,
        event_dt=event_dt,
        repo_url=related["repo_url"],
        deck_url=related["deck_url"],
        paper_url=related["paper_url"],
        warning=warning,
    )


def extract_event_from_url(raw_url: str) -> dict:
    """Validate, safely fetch, and extract structured Event fields from an event URL."""
    validated_url = validate_public_http_url(raw_url, resolve_dns=True)

    # Try platform public JSON API first (e.g., Unstop) for richest title/description/venue
    unstop_res = _try_unstop_public_api(validated_url)
    if unstop_res is not None:
        return unstop_res

    html_text = ""
    final_url = validated_url
    warning: str | None = None
    try:
        html_text, final_url, _code, warning = _fetch_safely(validated_url)
    except HTTPException:
        raise
    except httpx.HTTPError as exc:
        warning = f"Could not reach site ({type(exc).__name__}); filled details from URL structure instead."
    return extract_metadata_from_html(final_url, html_text, warning=warning)
