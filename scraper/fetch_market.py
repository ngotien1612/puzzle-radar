#!/usr/bin/env python3
"""
PuzzleRadar - Mobile Game Market Data Pipeline
Fetches real market charts from Apple App Store (Top 100 scan, Top 30 stored)
& Google Play across 5 countries and 3 puzzle-adjacent genres, plus detailed
competitor watchlist intelligence, historical rank/rating deltas, and a
deduplicated `newAndRising` breakout radar (games launched within <= 180 days).
"""

from __future__ import annotations

import json
import math
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import quote

import requests
import google_play_scraper as gps
from google_play_scraper.exceptions import NotFoundError

# ---------------------------------------------------------------------------
# Paths & Constants
# ---------------------------------------------------------------------------
ROOT_DIR = Path(__file__).resolve().parent.parent
SCRAPER_DIR = ROOT_DIR / "scraper"
WATCHLIST_PATH = SCRAPER_DIR / "watchlist.json"
DATA_DIR = ROOT_DIR / "public" / "data"
HISTORY_DIR = DATA_DIR / "history"
LATEST_PATH = DATA_DIR / "latest.json"

COUNTRIES = ["us", "gb", "jp", "kr", "vn"]
COUNTRY_PRIORITY = {cc: idx for idx, cc in enumerate(COUNTRIES)}

IOS_GENRES = {
    "puzzle": {"id": "7012", "label": "Puzzle"},
    "board": {"id": "7004", "label": "Board"},
    "word": {"id": "7019", "label": "Word"},
}

IOS_CHARTS = {
    "top_free": "topfreeapplications",
    "top_grossing": "topgrossingapplications",
}

IOS_RSS_SCAN_LIMIT = 100
IOS_CHART_STORE_LIMIT = 30
IOS_LOOKUP_BATCH_SIZE = 50

GP_GENRES = {
    "puzzle": {
        "genreId": "GAME_PUZZLE",
        "label": "Puzzle",
        "expectedGenre": "Puzzle",
        "queries": ["top puzzle games", "logic puzzle game"],
    },
    "board": {
        "genreId": "GAME_BOARD",
        "label": "Board",
        "expectedGenre": "Board",
        "queries": ["top board games", "classic board game"],
    },
    "word": {
        "genreId": "GAME_WORD",
        "label": "Word",
        "expectedGenre": "Word",
        "queries": ["top word games", "word puzzle game"],
    },
}

GP_CHART_LIMIT = 20
GP_SEARCH_HITS = 30
GP_MAX_WORKERS = 4
WATCHLIST_LOW_STAR_TARGET = 10
MAX_SCREENSHOTS = 5
MAX_NEW_RISING_SCREENSHOTS = 4
MAX_RELEASE_NOTES_LEN = 1200
MAX_DESCRIPTION_SNIPPET_LEN = 280

NEW_AND_RISING_MAX_AGE_DAYS = 180
NEW_AND_RISING_LIMIT = 60

STRUGGLING_MIN_AGE_DAYS = 14
STRUGGLING_MAX_AGE_DAYS = 180
STRUGGLING_LIMIT = 40
STRUGGLING_MAX_RATINGS_WEAK = 50
STRUGGLING_MAX_RPD_WEAK = 0.8
STRUGGLING_MAX_INSTALLS_WEAK = 50_000
STRUGGLING_LOW_RATING_THRESHOLD = 3.8

IOS_STRUGGLING_QUERIES = {
    "puzzle": {
        "genreId": "7012",
        "terms": [
            "tidy room",
            "color sort",
            "logic puzzle",
            "bridges puzzle",
            "nonogram",
            "block puzzle",
            "slice puzzle",
        ],
    },
    "board": {
        "genreId": "7004",
        "terms": ["board puzzle", "ludo", "parking puzzle"],
    },
    "word": {
        "genreId": "7019",
        "terms": ["word puzzle", "hexa word", "word tiles"],
    },
}

IOS_ALLOWED_GENRE_IDS = {"7012": "puzzle", "7004": "board", "7019": "word"}

GP_STRUGGLING_QUERIES = [
    "tidy room puzzle",
    "color sort puzzle",
    "logic grid puzzle",
    "word puzzle new",
    "board puzzle game",
]
GP_STRUGGLING_HITS_PER_QUERY = 18
GP_ALLOWED_GENRE_IDS = {
    "GAME_PUZZLE": "puzzle",
    "GAME_BOARD": "board",
    "GAME_WORD": "word",
}

HTTP_TIMEOUT = 15
HTTP_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json, text/plain, */*",
}

CORP_SUFFIX_RE = re.compile(
    r"\b(inc|ltd|llc|limited|corp|corporation|co|gmbh|pte|plc|srl|sa|bv|"
    r"oyun|teknoloji|teknolojileri|anonim|sirketi|dijital|a\.?s\.?)\b",
    re.IGNORECASE,
)


# ---------------------------------------------------------------------------
# Utility Helpers
# ---------------------------------------------------------------------------
def build_ad_links(name: str) -> dict[str, str]:
    encoded = quote((name or "").strip(), safe="")
    return {
        "metaAdLibraryUrl": (
            f"https://www.facebook.com/ads/library/"
            f"?active_status=active&ad_type=all&country=ALL&q={encoded}"
        ),
        "googleAdsTransparencyUrl": (
            f"https://adstransparency.google.com/?text={encoded}"
        ),
        "tiktokAdLibraryUrl": (
            f"https://library.tiktok.com/ads?region=all&adv_name={encoded}"
        ),
    }


def truncate_text(text: str | None, max_len: int = MAX_RELEASE_NOTES_LEN) -> str | None:
    if not text:
        return None
    cleaned = str(text).strip()
    if len(cleaned) <= max_len:
        return cleaned
    return cleaned[: max_len - 3].rstrip() + "..."


def make_description_snippet(
    text: str | None, max_len: int = MAX_DESCRIPTION_SNIPPET_LEN
) -> str | None:
    if not text:
        return None
    # Collapse blank lines and excessive whitespace into crisp single-spaced text
    lines = [re.sub(r"\s+", " ", ln).strip() for ln in str(text).replace("\r\n", "\n").split("\n")]
    cleaned = " ".join([ln for ln in lines if ln])
    if not cleaned:
        return None
    if len(cleaned) <= max_len:
        return cleaned
    cut = cleaned[: max_len - 3]
    # Avoid cutting mid-word when possible
    if " " in cut and len(cut.rsplit(" ", 1)[0]) >= max_len // 2:
        cut = cut.rsplit(" ", 1)[0]
    return cut.rstrip(" ,.;:-") + "..."


def parse_release_date_iso(raw: Any) -> str | None:
    """Parse Apple ISO-8601 or Google Play human release date into YYYY-MM-DD."""
    if not raw:
        return None
    s = str(raw).strip()
    if not s:
        return None

    # ISO prefix YYYY-MM-DD (covers Apple iTunes RSS & Lookup timestamps)
    m = re.match(r"^(\d{4}-\d{2}-\d{2})", s)
    if m:
        try:
            date.fromisoformat(m.group(1))
            return m.group(1)
        except ValueError:
            pass

    # Common Google Play formats (lang='en'): "Apr 10, 2019", "November 13, 2026", "13 Nov 2026"
    for fmt in ("%b %d, %Y", "%B %d, %Y", "%d %b %Y", "%d %B %Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(s, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue

    return None


def compute_age_days(release_iso: str | None, snapshot_date: date) -> int | None:
    """Return non-negative age in days, or None if unparseable or future pre-order."""
    if not release_iso:
        return None
    try:
        rel = date.fromisoformat(release_iso)
    except ValueError:
        return None
    delta = (snapshot_date - rel).days
    # Allow small timezone drift (-2..0 days -> 0), exclude future pre-orders (< -2)
    if delta < -2:
        return None
    return max(0, delta)


def normalize_alnum(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", (text or "").lower()).strip()


def normalize_base_title(name: str) -> str:
    before_delim = re.split(r"[:\-–—(]", name or "", maxsplit=1)[0]
    return normalize_alnum(before_delim) or normalize_alnum(name or "")


def normalize_publisher(dev: str) -> str:
    cleaned = CORP_SUFFIX_RE.sub(" ", (dev or "").lower())
    cleaned = re.sub(r"[^a-z0-9]+", " ", cleaned).strip()
    return "".join(cleaned.split()[:2])


def build_cross_store_key(name: str, developer: str) -> str | None:
    base_title = normalize_base_title(name)
    if not base_title or len(base_title) < 3:
        return None
    base_pub = normalize_publisher(developer)
    return f"{base_title}|{base_pub}" if base_pub else None


def unix_to_iso(ts: int | float | None) -> str | None:
    if ts is None:
        return None
    try:
        return datetime.fromtimestamp(float(ts), tz=timezone.utc).isoformat()
    except Exception:
        return None


def dt_to_iso(val: Any) -> str | None:
    if val is None:
        return None
    if isinstance(val, datetime):
        if val.tzinfo is None:
            return val.replace(tzinfo=timezone.utc).isoformat()
        return val.astimezone(timezone.utc).isoformat()
    return str(val)


def safe_round(val: Any, digits: int = 2) -> float | None:
    if val is None:
        return None
    try:
        return round(float(val), digits)
    except (TypeError, ValueError):
        return None


def safe_int(val: Any) -> int | None:
    if val is None:
        return None
    try:
        return int(val)
    except (TypeError, ValueError):
        return None


def parse_installs_floor(installs: str | None) -> int | None:
    """Parse Google Play installs string like '10,000+' or '500+' into integer floor."""
    if not installs:
        return None
    digits = re.sub(r"[^0-9]", "", str(installs))
    if not digits:
        return None
    try:
        return int(digits)
    except ValueError:
        return None


def format_installs_short(installs: str | None) -> str:
    num = parse_installs_floor(installs)
    if num is None:
        return str(installs or "")
    if num >= 1_000_000:
        return f"{num // 1_000_000}M+"
    if num >= 1_000:
        return f"{num // 1_000}K+"
    return f"{num}+"


def fetch_json_with_retry(
    session: requests.Session,
    url: str,
    params: dict[str, Any] | None = None,
    timeout: int = HTTP_TIMEOUT,
    retries: int = 2,
    base_delay: float = 0.8,
) -> dict[str, Any]:
    last_err: Exception | None = None
    for attempt in range(retries + 1):
        try:
            resp = session.get(url, params=params, timeout=timeout)
            if resp.status_code in (429, 500, 502, 503, 504):
                raise requests.HTTPError(f"HTTP {resp.status_code}", response=resp)
            resp.raise_for_status()
            return resp.json()
        except Exception as exc:
            last_err = exc
            if attempt < retries:
                time.sleep(base_delay * (2**attempt))
    raise RuntimeError(f"Failed GET {url}: {last_err}") from last_err


def call_with_retry(
    fn: Any,
    *args: Any,
    retries: int = 2,
    base_delay: float = 0.8,
    **kwargs: Any,
) -> Any:
    last_err: Exception | None = None
    for attempt in range(retries + 1):
        try:
            return fn(*args, **kwargs)
        except NotFoundError:
            raise
        except Exception as exc:
            last_err = exc
            if attempt < retries:
                time.sleep(base_delay * (2**attempt))
    raise RuntimeError(f"Failed {getattr(fn, '__name__', str(fn))}: {last_err}") from last_err


# ---------------------------------------------------------------------------
# Previous Snapshot Loading & Delta Helpers
# ---------------------------------------------------------------------------
def load_previous_snapshot(today_str: str) -> tuple[str | None, dict[str, Any] | None]:
    if not HISTORY_DIR.exists():
        return None, None

    date_pattern = re.compile(r"^(\d{4}-\d{2}-\d{2})\.json$")
    candidates: list[tuple[str, Path]] = []
    for path in HISTORY_DIR.iterdir():
        if not path.is_file():
            continue
        m = date_pattern.match(path.name)
        if m and m.group(1) < today_str:
            candidates.append((m.group(1), path))

    if not candidates:
        return None, None

    candidates.sort(key=lambda item: item[0], reverse=True)
    prev_date, prev_path = candidates[0]
    try:
        with prev_path.open("r", encoding="utf-8") as f:
            return prev_date, json.load(f)
    except Exception as exc:
        print(f"[WARN] Could not read previous snapshot {prev_path}: {exc}")
        return None, None


def build_previous_indexes(prev_data: dict[str, Any] | None) -> dict[str, Any]:
    indexes: dict[str, Any] = {
        "hasPrev": prev_data is not None,
        "iosCharts": {},          # (cc, genre, chart) -> {app_id: (rank, ratingCount)}
        "gpCharts": {},           # (cc, genre) -> {app_id: (rank, ratingCount)}
        "watchlist": {},          # slug -> {"iosRatingCount": int|None, "androidRatingCount": int|None}
        "hasPrevNewRising": False,
        "newAndRisingById": {},   # id -> (bestRank, userRatingCount)
        "newAndRisingByKey": {},  # cross_key -> (bestRank, userRatingCount)
    }
    if not prev_data:
        return indexes

    ios_store = prev_data.get("stores", {}).get("appleAppStore", {})
    for cc, genres in ios_store.items():
        if not isinstance(genres, dict):
            continue
        for genre, charts in genres.items():
            if not isinstance(charts, dict):
                continue
            for chart_type, items in charts.items():
                if not isinstance(items, list):
                    continue
                chart_map: dict[str, tuple[int | None, int | None]] = {}
                for item in items:
                    app_id = str(item.get("id", ""))
                    if app_id:
                        chart_map[app_id] = (
                            safe_int(item.get("rank")),
                            safe_int(item.get("userRatingCount")),
                        )
                indexes["iosCharts"][(cc, genre, chart_type)] = chart_map

    gp_store = prev_data.get("stores", {}).get("googlePlay", {})
    for cc, genres in gp_store.items():
        if not isinstance(genres, dict):
            continue
        for genre, items in genres.items():
            if not isinstance(items, list):
                continue
            chart_map = {}
            for item in items:
                app_id = str(item.get("id", ""))
                if app_id:
                    chart_map[app_id] = (
                        safe_int(item.get("rank")),
                        safe_int(item.get("userRatingCount")),
                    )
            indexes["gpCharts"][(cc, genre)] = chart_map

    for item in prev_data.get("watchlist", []):
        slug = item.get("slug")
        if slug:
            indexes["watchlist"][slug] = {
                "iosRatingCount": safe_int((item.get("ios") or {}).get("userRatingCount")),
                "androidRatingCount": safe_int((item.get("android") or {}).get("userRatingCount")),
            }

    prev_nar = prev_data.get("newAndRising")
    if isinstance(prev_nar, list) and len(prev_nar) > 0:
        indexes["hasPrevNewRising"] = True
        for item in prev_nar:
            rec = (safe_int(item.get("bestRank")), safe_int(item.get("userRatingCount")))
            iid = str(item.get("id", "")).strip()
            if iid:
                indexes["newAndRisingById"][iid] = rec
            ck = build_cross_store_key(item.get("name", ""), item.get("developer", ""))
            if ck:
                indexes["newAndRisingByKey"][ck] = rec

    return indexes


def compute_deltas(
    has_prev: bool,
    prev_map: dict[str, tuple[int | None, int | None]],
    app_id: str,
    curr_rank: int,
    curr_rating_count: int | None,
) -> tuple[int | str | None, int | None]:
    if not has_prev:
        return None, None
    if app_id not in prev_map:
        return "NEW", None
    prev_rank, prev_rating_count = prev_map[app_id]
    rank_delta: int | str | None = (
        (prev_rank - curr_rank) if prev_rank is not None else "NEW"
    )
    rating_delta: int | None = (
        (curr_rating_count - prev_rating_count)
        if (curr_rating_count is not None and prev_rating_count is not None)
        else None
    )
    return rank_delta, rating_delta


# ---------------------------------------------------------------------------
# Apple App Store Scraper (Scan Top 100, Store Top 30)
# ---------------------------------------------------------------------------
def parse_ios_rss_entry(entry: dict[str, Any], rank: int) -> dict[str, Any]:
    id_attrs = entry.get("id", {}).get("attributes", {})
    app_id = str(id_attrs.get("im:id", "")).strip()
    bundle_id = id_attrs.get("im:bundleId")
    name = entry.get("im:name", {}).get("label") or entry.get("title", {}).get("label") or ""
    seller = entry.get("im:artist", {}).get("label") or ""
    images = entry.get("im:image") or []
    icon = images[-1].get("label") if isinstance(images, list) and images else None
    price = entry.get("im:price", {}).get("label")
    release_date = entry.get("im:releaseDate", {}).get("label")
    summary = entry.get("summary", {}).get("label")
    category = entry.get("category", {}).get("attributes", {}).get("label")

    track_url = None
    links = entry.get("link")
    if isinstance(links, list):
        for lnk in links:
            attrs = lnk.get("attributes", {})
            if attrs.get("rel") == "alternate":
                track_url = attrs.get("href")
                break
    elif isinstance(links, dict):
        track_url = links.get("attributes", {}).get("href")

    return {
        "id": app_id,
        "bundleId": bundle_id,
        "rank": rank,
        "name": name,
        "sellerName": seller,
        "artworkUrl512": icon,
        "formattedPrice": price,
        "releaseDate": release_date,
        "summary": summary,
        "primaryGenreName": category,
        "trackViewUrl": track_url,
    }


def batch_ios_lookup(
    session: requests.Session,
    app_ids: list[str],
    country: str,
    errors: list[dict[str, Any]],
) -> dict[str, dict[str, Any]]:
    lookup_map: dict[str, dict[str, Any]] = {}
    unique_ids = list(dict.fromkeys([i for i in app_ids if i]))
    for idx in range(0, len(unique_ids), IOS_LOOKUP_BATCH_SIZE):
        batch = unique_ids[idx : idx + IOS_LOOKUP_BATCH_SIZE]
        url = "https://itunes.apple.com/lookup"
        params = {"id": ",".join(batch), "country": country}
        try:
            payload = fetch_json_with_retry(session, url, params=params)
            for item in payload.get("results", []):
                tid = str(item.get("trackId", "")).strip()
                if tid:
                    lookup_map[tid] = item
        except Exception as exc:
            errors.append(
                {
                    "store": "appleAppStore",
                    "country": country,
                    "stage": "lookup",
                    "batchSize": len(batch),
                    "error": str(exc),
                }
            )
        time.sleep(0.2)
    return lookup_map


def fetch_apple_app_store(
    session: requests.Session,
    prev_indexes: dict[str, Any],
    snapshot_date: date,
    errors: list[dict[str, Any]],
) -> tuple[dict[str, Any], list[dict[str, Any]], set[str]]:
    store_data: dict[str, Any] = {}
    ios_new_candidates: list[dict[str, Any]] = []
    ios_top100_ids: set[str] = set()
    has_prev = prev_indexes["hasPrev"]

    for cc in COUNTRIES:
        print(f"[iOS] Scanning Top {IOS_RSS_SCAN_LIMIT} charts for country={cc.upper()} ...")
        store_data[cc] = {}
        raw_charts: dict[tuple[str, str], list[dict[str, Any]]] = {}
        lookup_ids_for_country: list[str] = []

        for genre_key, genre_cfg in IOS_GENRES.items():
            store_data[cc][genre_key] = {}
            genre_id = genre_cfg["id"]
            for chart_key, feed_type in IOS_CHARTS.items():
                rss_url = (
                    f"https://itunes.apple.com/{cc}/rss/{feed_type}/"
                    f"limit={IOS_RSS_SCAN_LIMIT}/genre={genre_id}/json"
                )
                entries_parsed: list[dict[str, Any]] = []
                try:
                    data = fetch_json_with_retry(session, rss_url)
                    raw_entries = data.get("feed", {}).get("entry", [])
                    if isinstance(raw_entries, dict):
                        raw_entries = [raw_entries]
                    for rank_idx, raw_entry in enumerate(raw_entries, start=1):
                        parsed = parse_ios_rss_entry(raw_entry, rank_idx)
                        if parsed["id"]:
                            entries_parsed.append(parsed)
                            ios_top100_ids.add(parsed["id"])
                            # Always lookup Top 30; for 31..100 lookup all unique IDs so
                            # releaseDate is 100% verified by Lookup API
                            lookup_ids_for_country.append(parsed["id"])
                except Exception as exc:
                    errors.append(
                        {
                            "store": "appleAppStore",
                            "country": cc,
                            "genre": genre_key,
                            "chart": chart_key,
                            "stage": "rss",
                            "error": str(exc),
                        }
                    )
                raw_charts[(genre_key, chart_key)] = entries_parsed
                time.sleep(0.1)

        # Batch enrich all unique Top 100 IDs for this country (50 IDs/call)
        lookup_map = batch_ios_lookup(session, lookup_ids_for_country, cc, errors)

        for (genre_key, chart_key), base_entries in raw_charts.items():
            prev_map = prev_indexes["iosCharts"].get((cc, genre_key, chart_key), {})
            enriched_top30: list[dict[str, Any]] = []

            for base in base_entries:
                app_id = base["id"]
                meta = lookup_map.get(app_id, {})
                name = meta.get("trackName") or base["name"]
                seller = meta.get("sellerName") or base["sellerName"]
                icon = (
                    meta.get("artworkUrl512")
                    or meta.get("artworkUrl100")
                    or base["artworkUrl512"]
                )
                rating = safe_round(meta.get("averageUserRating"), 2)
                rating_count = safe_int(meta.get("userRatingCount"))
                raw_rel_date = meta.get("releaseDate") or base["releaseDate"]
                rel_iso = parse_release_date_iso(raw_rel_date)
                age_days = compute_age_days(rel_iso, snapshot_date)
                screenshots = meta.get("screenshotUrls") or []
                if isinstance(screenshots, list):
                    screenshots = screenshots[:MAX_SCREENSHOTS]
                else:
                    screenshots = []
                track_url = meta.get("trackViewUrl") or base["trackViewUrl"]
                formatted_price = meta.get("formattedPrice") or base["formattedPrice"]

                # Collect into Top 30 stored chart
                if base["rank"] <= IOS_CHART_STORE_LIMIT:
                    rank_delta, rating_delta = compute_deltas(
                        has_prev, prev_map, app_id, base["rank"], rating_count
                    )
                    ad_links = build_ad_links(name)
                    enriched_top30.append(
                        {
                            "id": app_id,
                            "bundleId": meta.get("bundleId") or base["bundleId"],
                            "rank": base["rank"],
                            "rankDelta": rank_delta,
                            "name": name,
                            "sellerName": seller,
                            "artworkUrl512": icon,
                            "averageUserRating": rating,
                            "userRatingCount": rating_count,
                            "ratingDelta": rating_delta,
                            "version": meta.get("version"),
                            "currentVersionReleaseDate": meta.get("currentVersionReleaseDate"),
                            "releaseDate": raw_rel_date,
                            "releaseNotes": truncate_text(meta.get("releaseNotes")),
                            "formattedPrice": formatted_price,
                            "primaryGenreName": (
                                meta.get("primaryGenreName") or base["primaryGenreName"]
                            ),
                            "screenshotUrls": screenshots,
                            "trackViewUrl": track_url,
                            "metaAdLibraryUrl": ad_links["metaAdLibraryUrl"],
                            "googleAdsTransparencyUrl": ad_links["googleAdsTransparencyUrl"],
                        }
                    )

                # Collect into New & Rising pool if launched within <= 180 days
                if rel_iso and age_days is not None and age_days <= NEW_AND_RISING_MAX_AGE_DAYS:
                    ios_new_candidates.append(
                        {
                            "store": "app_store",
                            "id": app_id,
                            "name": name,
                            "developer": seller,
                            "genre": genre_key,
                            "country": cc,
                            "chart": chart_key,
                            "rank": base["rank"],
                            "icon": icon,
                            "releaseDate": rel_iso,
                            "ageDays": age_days,
                            "averageUserRating": rating,
                            "userRatingCount": rating_count,
                            "version": meta.get("version"),
                            "currentVersionReleaseDate": meta.get("currentVersionReleaseDate"),
                            "formattedPrice": formatted_price,
                            "inAppProductPrice": None,
                            "installs": None,
                            "description": meta.get("description") or base.get("summary"),
                            "screenshots": screenshots[:MAX_NEW_RISING_SCREENSHOTS],
                            "appStoreUrl": track_url,
                            "googlePlayUrl": None,
                        }
                    )

            store_data[cc][genre_key][chart_key] = enriched_top30

    return store_data, ios_new_candidates, ios_top100_ids


# ---------------------------------------------------------------------------
# Google Play Scraper
# ---------------------------------------------------------------------------
def search_gp_genre(
    country: str,
    genre_key: str,
    cfg: dict[str, Any],
    errors: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    expected = cfg["expectedGenre"].lower()
    matched: list[dict[str, Any]] = []
    fallback: list[dict[str, Any]] = []
    seen: set[str] = set()

    for query in cfg["queries"]:
        try:
            hits = call_with_retry(
                gps.search,
                query,
                lang="en",
                country=country,
                n_hits=GP_SEARCH_HITS,
            )
            for hit in hits or []:
                app_id = hit.get("appId")
                if not app_id or app_id in seen:
                    continue
                seen.add(app_id)
                hit_genre = (hit.get("genre") or "").strip().lower()
                if hit_genre == expected:
                    matched.append(hit)
                else:
                    fallback.append(hit)
        except Exception as exc:
            errors.append(
                {
                    "store": "googlePlay",
                    "country": country,
                    "genre": genre_key,
                    "stage": "search",
                    "query": query,
                    "error": str(exc),
                }
            )
        if len(matched) >= GP_CHART_LIMIT:
            break
        time.sleep(0.2)

    combined = matched + fallback
    return combined[:GP_CHART_LIMIT]


def fetch_gp_app_detail(app_id: str, country: str) -> dict[str, Any] | None:
    try:
        return call_with_retry(gps.app, app_id, lang="en", country=country)
    except NotFoundError:
        return None


def fetch_google_play(
    prev_indexes: dict[str, Any],
    snapshot_date: date,
    errors: list[dict[str, Any]],
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    store_data: dict[str, Any] = {}
    gp_new_candidates: list[dict[str, Any]] = []
    has_prev = prev_indexes["hasPrev"]

    for cc in COUNTRIES:
        print(f"[Google Play] Fetching top games for country={cc.upper()} ...")
        store_data[cc] = {}
        search_lists: dict[str, list[dict[str, Any]]] = {}
        unique_ids: list[str] = []

        for genre_key, cfg in GP_GENRES.items():
            hits = search_gp_genre(cc, genre_key, cfg, errors)
            search_lists[genre_key] = hits
            for h in hits:
                aid = h.get("appId")
                if aid and aid not in unique_ids:
                    unique_ids.append(aid)

        # Fetch full app metadata concurrently with gentle worker limit
        details_map: dict[str, dict[str, Any]] = {}
        with ThreadPoolExecutor(max_workers=GP_MAX_WORKERS) as executor:
            future_to_id = {
                executor.submit(fetch_gp_app_detail, aid, cc): aid for aid in unique_ids
            }
            for future in as_completed(future_to_id):
                aid = future_to_id[future]
                try:
                    detail = future.result()
                    if detail:
                        details_map[aid] = detail
                except Exception as exc:
                    errors.append(
                        {
                            "store": "googlePlay",
                            "country": cc,
                            "appId": aid,
                            "stage": "app_detail",
                            "error": str(exc),
                        }
                    )

        for genre_key, hits in search_lists.items():
            prev_map = prev_indexes["gpCharts"].get((cc, genre_key), {})
            enriched_list: list[dict[str, Any]] = []
            for rank_idx, base in enumerate(hits, start=1):
                app_id = base.get("appId", "")
                detail = details_map.get(app_id, {})
                name = detail.get("title") or base.get("title") or app_id
                seller = detail.get("developer") or base.get("developer") or ""
                icon = detail.get("icon") or base.get("icon")
                rating = safe_round(
                    detail.get("score") if detail.get("score") is not None else base.get("score"),
                    2,
                )
                rating_count = safe_int(detail.get("ratings"))
                rank_delta, rating_delta = compute_deltas(
                    has_prev, prev_map, app_id, rank_idx, rating_count
                )

                is_free = detail.get("free", base.get("free", True))
                price_val = detail.get("price", base.get("price", 0))
                currency = detail.get("currency", base.get("currency", "USD"))
                formatted_price = (
                    "Free"
                    if is_free or not price_val
                    else f"{price_val} {currency}".strip()
                )

                screenshots = detail.get("screenshots") or base.get("screenshots") or []
                if isinstance(screenshots, list):
                    screenshots = screenshots[:MAX_SCREENSHOTS]
                else:
                    screenshots = []

                rel_iso = parse_release_date_iso(detail.get("released"))
                age_days = compute_age_days(rel_iso, snapshot_date)
                track_url = (
                    detail.get("url")
                    or f"https://play.google.com/store/apps/details?id={app_id}"
                )
                updated_iso = unix_to_iso(detail.get("updated"))
                installs = detail.get("installs") or base.get("installs")
                iap_price = detail.get("inAppProductPrice")

                ad_links = build_ad_links(name)
                enriched_list.append(
                    {
                        "id": app_id,
                        "rank": rank_idx,
                        "rankDelta": rank_delta,
                        "name": name,
                        "sellerName": seller,
                        "icon": icon,
                        "averageUserRating": rating,
                        "userRatingCount": rating_count,
                        "ratingDelta": rating_delta,
                        "reviewsCount": safe_int(detail.get("reviews")),
                        "installs": installs,
                        "realInstalls": safe_int(detail.get("realInstalls")),
                        "version": detail.get("version"),
                        "currentVersionReleaseDate": updated_iso,
                        "lastUpdatedOn": detail.get("lastUpdatedOn"),
                        "releaseDate": rel_iso or detail.get("released"),
                        "ageDays": age_days,
                        "formattedPrice": formatted_price,
                        "inAppProductPrice": iap_price,
                        "offersIAP": detail.get("offersIAP"),
                        "containsAds": detail.get("containsAds"),
                        "primaryGenreName": detail.get("genre") or base.get("genre"),
                        "genreId": detail.get("genreId") or GP_GENRES[genre_key]["genreId"],
                        "screenshotUrls": screenshots,
                        "trackViewUrl": track_url,
                        "metaAdLibraryUrl": ad_links["metaAdLibraryUrl"],
                        "googleAdsTransparencyUrl": ad_links["googleAdsTransparencyUrl"],
                    }
                )

                # Collect into New & Rising pool if launched within <= 180 days
                if rel_iso and age_days is not None and age_days <= NEW_AND_RISING_MAX_AGE_DAYS:
                    gp_new_candidates.append(
                        {
                            "store": "google_play",
                            "id": app_id,
                            "name": name,
                            "developer": seller,
                            "genre": genre_key,
                            "country": cc,
                            "chart": "notable",
                            "rank": rank_idx,
                            "icon": icon,
                            "releaseDate": rel_iso,
                            "ageDays": age_days,
                            "averageUserRating": rating,
                            "userRatingCount": rating_count,
                            "version": detail.get("version"),
                            "currentVersionReleaseDate": updated_iso,
                            "formattedPrice": formatted_price,
                            "inAppProductPrice": iap_price,
                            "installs": installs,
                            "description": detail.get("description") or base.get("description"),
                            "screenshots": screenshots[:MAX_NEW_RISING_SCREENSHOTS],
                            "appStoreUrl": None,
                            "googlePlayUrl": track_url,
                        }
                    )

            store_data[cc][genre_key] = enriched_list

    return store_data, gp_new_candidates


# ---------------------------------------------------------------------------
# New & Rising Breakout Aggregator (<= 180 days)
# ---------------------------------------------------------------------------
def build_new_and_rising(
    ios_candidates: list[dict[str, Any]],
    gp_candidates: list[dict[str, Any]],
    gp_store_data: dict[str, Any],
    watchlist_data: list[dict[str, Any]],
    prev_indexes: dict[str, Any],
) -> list[dict[str, Any]]:
    # Build USD IAP & Installs cross-reference maps from US Google Play & Watchlist
    us_gp_by_id: dict[str, dict[str, Any]] = {}
    us_gp_by_key: dict[str, dict[str, Any]] = {}
    for g_items in gp_store_data.get("us", {}).values():
        for entry in g_items or []:
            eid = entry.get("id")
            if eid:
                us_gp_by_id[eid] = entry
            ck = build_cross_store_key(entry.get("name", ""), entry.get("sellerName", ""))
            if ck and ck not in us_gp_by_key:
                us_gp_by_key[ck] = entry

    wl_by_ios: dict[str, dict[str, Any]] = {}
    wl_by_android: dict[str, dict[str, Any]] = {}
    for wl in watchlist_data:
        if wl.get("iosId"):
            wl_by_ios[str(wl["iosId"])] = wl
        if wl.get("androidId"):
            wl_by_android[str(wl["androidId"])] = wl

    # Merge records using stable store IDs first, then cross-store (baseTitle, publisher)
    groups: list[dict[str, Any]] = []
    ios_id_to_idx: dict[str, int] = {}
    gp_id_to_idx: dict[str, int] = {}
    cross_key_to_idx: dict[str, int] = {}

    all_raw = ios_candidates + gp_candidates

    for raw in all_raw:
        store = raw["store"]
        rid = str(raw["id"]).strip()
        ck = build_cross_store_key(raw["name"], raw["developer"])

        # Also check watchlist linkage so cross-store watchlist hits merge cleanly
        wl = wl_by_ios.get(rid) if store == "app_store" else wl_by_android.get(rid)

        group_idx: int | None = None
        if store == "app_store" and rid in ios_id_to_idx:
            group_idx = ios_id_to_idx[rid]
        elif store == "google_play" and rid in gp_id_to_idx:
            group_idx = gp_id_to_idx[rid]
        elif wl:
            if wl.get("iosId") and str(wl["iosId"]) in ios_id_to_idx:
                group_idx = ios_id_to_idx[str(wl["iosId"])]
            elif wl.get("androidId") and str(wl["androidId"]) in gp_id_to_idx:
                group_idx = gp_id_to_idx[str(wl["androidId"])]
        if group_idx is None and ck and ck in cross_key_to_idx:
            group_idx = cross_key_to_idx[ck]

        if group_idx is None:
            group_idx = len(groups)
            groups.append(
                {
                    "iosId": rid if store == "app_store" else None,
                    "gpId": rid if store == "google_play" else None,
                    "stores": {store},
                    "name": raw["name"],
                    "nameCountryPriority": COUNTRY_PRIORITY.get(raw["country"], 99),
                    "developer": raw["developer"],
                    "genre": raw["genre"],
                    "icon": raw["icon"],
                    "releaseDate": raw["releaseDate"],
                    "ageDays": raw["ageDays"],
                    "bestRank": raw["rank"],
                    "bestRankCountry": raw["country"],
                    "bestRankChart": raw["chart"],
                    "markets": {raw["country"]},
                    "averageUserRating": raw["averageUserRating"],
                    "userRatingCount": raw["userRatingCount"],
                    "ratingCountryPriority": COUNTRY_PRIORITY.get(raw["country"], 99)
                    if raw["userRatingCount"] is not None
                    else 999,
                    "installs": raw["installs"],
                    "inAppProductPrice": raw["inAppProductPrice"],
                    "iapCountryPriority": COUNTRY_PRIORITY.get(raw["country"], 99)
                    if raw["inAppProductPrice"]
                    else 999,
                    "version": raw["version"],
                    "currentVersionReleaseDate": raw["currentVersionReleaseDate"],
                    "description": raw["description"],
                    "descCountryPriority": COUNTRY_PRIORITY.get(raw["country"], 99)
                    if raw["description"]
                    else 999,
                    "screenshots": list(raw["screenshots"] or []),
                    "appStoreUrl": raw["appStoreUrl"],
                    "googlePlayUrl": raw["googlePlayUrl"],
                    "hasTopGrossing": raw["chart"] == "top_grossing",
                    "crossKey": ck,
                }
            )
        else:
            g = groups[group_idx]
            g["stores"].add(store)
            g["markets"].add(raw["country"])
            if store == "app_store" and not g["iosId"]:
                g["iosId"] = rid
            if store == "google_play" and not g["gpId"]:
                g["gpId"] = rid
            if raw["chart"] == "top_grossing":
                g["hasTopGrossing"] = True

            # Prefer US/GB English name, developer, icon, description, screenshots
            cc_prio = COUNTRY_PRIORITY.get(raw["country"], 99)
            if cc_prio < g["nameCountryPriority"] and raw["name"]:
                g["name"] = raw["name"]
                g["developer"] = raw["developer"] or g["developer"]
                g["nameCountryPriority"] = cc_prio
                if raw["icon"]:
                    g["icon"] = raw["icon"]
                if raw["screenshots"]:
                    g["screenshots"] = list(raw["screenshots"])
            elif not g["icon"] and raw["icon"]:
                g["icon"] = raw["icon"]
            elif not g["screenshots"] and raw["screenshots"]:
                g["screenshots"] = list(raw["screenshots"])

            if raw["description"] and cc_prio < g["descCountryPriority"]:
                g["description"] = raw["description"]
                g["descCountryPriority"] = cc_prio

            # Best rank (tie-break by country priority & top_grossing preference)
            if (raw["rank"] < g["bestRank"]) or (
                raw["rank"] == g["bestRank"]
                and cc_prio < COUNTRY_PRIORITY.get(g["bestRankCountry"], 99)
            ):
                g["bestRank"] = raw["rank"]
                g["bestRankCountry"] = raw["country"]
                g["bestRankChart"] = raw["chart"]
                g["genre"] = raw["genre"]

            # Keep earliest valid launch date if cross-store
            if raw["ageDays"] > g["ageDays"]:
                g["releaseDate"] = raw["releaseDate"]
                g["ageDays"] = raw["ageDays"]

            # Prefer largest rating count (or US rating count when comparable)
            rc = raw["userRatingCount"]
            if rc is not None:
                cur_rc = g["userRatingCount"]
                if cur_rc is None or rc > cur_rc:
                    g["userRatingCount"] = rc
                    g["averageUserRating"] = raw["averageUserRating"]
                    g["ratingCountryPriority"] = cc_prio

            if raw["installs"] and not g["installs"]:
                g["installs"] = raw["installs"]

            # Prioritize US USD IAP price
            if raw["inAppProductPrice"] and cc_prio < g["iapCountryPriority"]:
                g["inAppProductPrice"] = raw["inAppProductPrice"]
                g["iapCountryPriority"] = cc_prio

            if raw["version"] and not g["version"]:
                g["version"] = raw["version"]
            if raw["currentVersionReleaseDate"] and (
                not g["currentVersionReleaseDate"]
                or raw["currentVersionReleaseDate"] > g["currentVersionReleaseDate"]
            ):
                g["currentVersionReleaseDate"] = raw["currentVersionReleaseDate"]

            if raw["appStoreUrl"] and (not g["appStoreUrl"] or cc_prio == 0):
                g["appStoreUrl"] = raw["appStoreUrl"]
            if raw["googlePlayUrl"] and (not g["googlePlayUrl"] or cc_prio == 0):
                g["googlePlayUrl"] = raw["googlePlayUrl"]
            if ck and not g["crossKey"]:
                g["crossKey"] = ck

        # Update lookup indices
        if store == "app_store":
            ios_id_to_idx[rid] = group_idx
        else:
            gp_id_to_idx[rid] = group_idx
        if ck:
            cross_key_to_idx[ck] = group_idx

    # Finalize records, enrich USD IAP / deltas / breakoutScore
    has_prev_nar = prev_indexes["hasPrevNewRising"]
    prev_by_id = prev_indexes["newAndRisingById"]
    prev_by_key = prev_indexes["newAndRisingByKey"]

    final_items: list[dict[str, Any]] = []
    for g in groups:
        # Cross-check US Google Play or Watchlist for USD IAP & installs if still missing or non-USD
        wl = (
            wl_by_ios.get(g["iosId"])
            if g["iosId"]
            else (wl_by_android.get(g["gpId"]) if g["gpId"] else None)
        )
        us_gp = (
            us_gp_by_id.get(g["gpId"])
            if g["gpId"]
            else (us_gp_by_key.get(g["crossKey"]) if g["crossKey"] else None)
        )

        if wl and (wl.get("android") or {}).get("inAppProductPrice"):
            g["inAppProductPrice"] = wl["android"]["inAppProductPrice"]
            if not g["installs"]:
                g["installs"] = wl["android"].get("installs")
            if not g["googlePlayUrl"]:
                g["googlePlayUrl"] = wl["android"].get("trackViewUrl")
        elif us_gp:
            if us_gp.get("inAppProductPrice"):
                g["inAppProductPrice"] = us_gp["inAppProductPrice"]
            if not g["installs"] and us_gp.get("installs"):
                g["installs"] = us_gp["installs"]
            if not g["googlePlayUrl"] and us_gp.get("trackViewUrl"):
                g["googlePlayUrl"] = us_gp["trackViewUrl"]

        primary_id = g["iosId"] or g["gpId"] or ""
        store_label = (
            "both"
            if len(g["stores"]) > 1
            else ("app_store" if "app_store" in g["stores"] else "google_play")
        )
        markets_sorted = [cc for cc in COUNTRIES if cc in g["markets"]]
        market_count = len(markets_sorted)
        age_days = int(g["ageDays"])
        rating_count = g["userRatingCount"]
        ratings_per_day = (
            round(rating_count / max(age_days, 1), 2) if rating_count is not None else 0.0
        )

        # Delta vs previous snapshot's newAndRising
        rank_delta: int | None = None
        rating_delta: int | None = None
        is_new = False
        if has_prev_nar:
            prev_rec = prev_by_id.get(primary_id) or (
                prev_by_key.get(g["crossKey"]) if g["crossKey"] else None
            )
            if prev_rec is None:
                is_new = True
            else:
                prev_rank, prev_rc = prev_rec
                if prev_rank is not None:
                    rank_delta = prev_rank - g["bestRank"]
                if rating_count is not None and prev_rc is not None:
                    rating_delta = rating_count - prev_rc

        # Transparent Breakout Score
        rank_pts = max(0.0, (101 - min(g["bestRank"], 100)) / 100.0) * 35.0
        velocity_pts = min(35.0, math.log1p(max(ratings_per_day, 0.0)) * 6.5)
        market_pts = market_count * 6.0
        freshness_bonus = 10.0 if age_days <= 30 else (6.0 if age_days <= 60 else 0.0)
        momentum_bonus = (
            min(12.0, rank_delta * 1.5)
            if (rank_delta is not None and rank_delta > 0)
            else (5.0 if is_new else 0.0)
        )
        grossing_bonus = 5.0 if g["hasTopGrossing"] else 0.0
        breakout_score = round(
            rank_pts
            + velocity_pts
            + market_pts
            + freshness_bonus
            + momentum_bonus
            + grossing_bonus,
            2,
        )

        links = build_ad_links(g["name"])
        final_items.append(
            {
                "id": primary_id,
                "name": g["name"],
                "developer": g["developer"],
                "store": store_label,
                "genre": g["genre"],
                "icon": g["icon"],
                "releaseDate": g["releaseDate"],
                "ageDays": age_days,
                "bestRank": g["bestRank"],
                "bestRankCountry": g["bestRankCountry"],
                "bestRankChart": g["bestRankChart"],
                "rankDelta": rank_delta,
                "isNew": is_new,
                "markets": markets_sorted,
                "marketCount": market_count,
                "averageUserRating": g["averageUserRating"],
                "userRatingCount": rating_count,
                "ratingDelta": rating_delta,
                "ratingsPerDay": ratings_per_day,
                "installs": g["installs"],
                "inAppProductPrice": g["inAppProductPrice"],
                "version": g["version"],
                "currentVersionReleaseDate": g["currentVersionReleaseDate"],
                "descriptionSnippet": make_description_snippet(g["description"]),
                "screenshots": g["screenshots"][:MAX_NEW_RISING_SCREENSHOTS],
                "storeUrls": {
                    "appStore": g["appStoreUrl"],
                    "googlePlay": g["googlePlayUrl"],
                },
                "adLinks": {
                    "meta": links["metaAdLibraryUrl"],
                    "google": links["googleAdsTransparencyUrl"],
                    "tiktok": links["tiktokAdLibraryUrl"],
                },
                "breakoutScore": breakout_score,
            }
        )

    final_items.sort(
        key=lambda x: (
            x["breakoutScore"],
            x["ratingsPerDay"],
            -x["bestRank"],
        ),
        reverse=True,
    )
    return final_items[:NEW_AND_RISING_LIMIT]


# ---------------------------------------------------------------------------
# New & Struggling Control Group (14..180 days, outside Top 100, weak traction)
# ---------------------------------------------------------------------------
def build_struggle_signals(
    *,
    store: str,
    age_days: int,
    rating_count: int,
    ratings_per_day: float,
    avg_rating: float | None,
    installs: str | None,
    days_since_update: int | None,
    release_iso: str,
    update_iso: str | None,
    has_iap: bool,
) -> list[str]:
    signals: list[str] = ["Not in Top 100"]

    if rating_count == 0:
        if age_days >= 30:
            signals.append("0 ratings after 30d+")
        else:
            signals.append("0 ratings")
    elif ratings_per_day < 1.0:
        signals.append("< 1 rating/day")

    installs_floor = parse_installs_floor(installs)
    if installs_floor is not None and installs_floor <= STRUGGLING_MAX_INSTALLS_WEAK:
        signals.append(f"Low installs ({format_installs_short(installs)})")

    if avg_rating is not None and 0 < avg_rating < STRUGGLING_LOW_RATING_THRESHOLD:
        signals.append("Low rating (<3.8★)")

    no_update = False
    if update_iso and update_iso == release_iso and age_days >= 21:
        no_update = True
    elif (
        days_since_update is not None
        and age_days >= 21
        and abs(days_since_update - age_days) <= 2
    ):
        no_update = True
    if no_update:
        signals.append("No update since launch")

    if store == "google_play" and not has_iap:
        signals.append("No IAP listed")

    return signals


def evaluate_struggling_candidate(
    raw: dict[str, Any],
    snapshot_date: date,
    excluded_ids: set[str],
    excluded_keys: set[str],
) -> dict[str, Any] | None:
    app_id = str(raw.get("id") or "").strip()
    name = (raw.get("name") or "").strip()
    developer = (raw.get("developer") or "").strip()
    if not app_id or not name:
        return None
    if app_id in excluded_ids:
        return None
    ck = build_cross_store_key(name, developer)
    if ck and ck in excluded_keys:
        return None

    rel_iso = parse_release_date_iso(raw.get("releaseDate"))
    age_days = compute_age_days(rel_iso, snapshot_date)
    if rel_iso is None or age_days is None:
        return None
    if age_days < STRUGGLING_MIN_AGE_DAYS or age_days > STRUGGLING_MAX_AGE_DAYS:
        return None

    icon = raw.get("icon")
    all_screenshots = [s for s in (raw.get("screenshots") or []) if s]
    if not icon or len(all_screenshots) < 1:
        return None

    store = raw["store"]
    rating_count = safe_int(raw.get("userRatingCount"))
    if rating_count is None:
        rating_count = 0
    avg_rating = safe_round(raw.get("averageUserRating"), 2)
    ratings_per_day = round(rating_count / max(age_days, 1), 2)
    installs = raw.get("installs")
    installs_floor = parse_installs_floor(installs)

    # Flop / struggling criteria:
    # (1) Weak traction: ratingCount <= 50 OR ratingsPerDay < 0.8 (and GP installs <= 50,000+)
    # (2) OR poor rating: 0 < avg_rating < 3.8
    gp_installs_ok = (
        store != "google_play"
        or installs_floor is None
        or installs_floor <= STRUGGLING_MAX_INSTALLS_WEAK
    )
    weak_traction = gp_installs_ok and (
        rating_count <= STRUGGLING_MAX_RATINGS_WEAK
        or ratings_per_day < STRUGGLING_MAX_RPD_WEAK
    )
    poor_rating = (
        avg_rating is not None
        and avg_rating > 0
        and avg_rating < STRUGGLING_LOW_RATING_THRESHOLD
    )
    if not (weak_traction or poor_rating):
        return None

    cur_ver_raw = raw.get("currentVersionReleaseDate")
    update_iso = parse_release_date_iso(cur_ver_raw)
    days_since_update = compute_age_days(update_iso, snapshot_date) if update_iso else None

    has_iap = bool(raw.get("hasIap"))
    signals = build_struggle_signals(
        store=store,
        age_days=age_days,
        rating_count=rating_count,
        ratings_per_day=ratings_per_day,
        avg_rating=avg_rating,
        installs=installs,
        days_since_update=days_since_update,
        release_iso=rel_iso,
        update_iso=update_iso,
        has_iap=has_iap,
    )

    links = build_ad_links(name)
    return {
        "id": app_id,
        "name": name,
        "developer": developer,
        "store": store,
        "genre": raw["genre"],
        "icon": icon,
        "releaseDate": rel_iso,
        "ageDays": age_days,
        "averageUserRating": avg_rating,
        "userRatingCount": rating_count,
        "ratingsPerDay": ratings_per_day,
        "installs": installs,
        "inAppProductPrice": raw.get("inAppProductPrice"),
        "version": raw.get("version"),
        "currentVersionReleaseDate": cur_ver_raw,
        "daysSinceLastUpdate": days_since_update,
        "descriptionSnippet": make_description_snippet(raw.get("description")),
        "screenshots": all_screenshots[:MAX_NEW_RISING_SCREENSHOTS],
        "screenshotCount": len(all_screenshots),
        "hasIap": has_iap,
        "storeUrls": {
            "appStore": raw.get("appStoreUrl"),
            "googlePlay": raw.get("googlePlayUrl"),
        },
        "adLinks": {
            "meta": links["metaAdLibraryUrl"],
            "google": links["googleAdsTransparencyUrl"],
            "tiktok": links["tiktokAdLibraryUrl"],
        },
        "struggleSignals": signals,
        "_crossKey": ck,
    }


def fetch_ios_struggling_candidates(
    session: requests.Session,
    errors: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    candidates: list[dict[str, Any]] = []
    seen_ids: set[str] = set()

    print("[iOS Struggling] Searching Apple iTunes Search API for control group ...")
    for genre_key, cfg in IOS_STRUGGLING_QUERIES.items():
        genre_id = cfg["genreId"]
        for term in cfg["terms"]:
            url = "https://itunes.apple.com/search"
            params = {
                "term": term,
                "country": "us",
                "entity": "software",
                "genreId": genre_id,
                "limit": 50,
            }
            try:
                payload = fetch_json_with_retry(session, url, params=params)
                for item in payload.get("results", []):
                    tid = str(item.get("trackId", "")).strip()
                    if not tid or tid in seen_ids:
                        continue
                    if (item.get("primaryGenreName") or "").strip() != "Games":
                        continue
                    g_ids = [str(g) for g in (item.get("genreIds") or [])]
                    matched_genre = None
                    if genre_id in g_ids:
                        matched_genre = genre_key
                    else:
                        for gid in g_ids:
                            if gid in IOS_ALLOWED_GENRE_IDS:
                                matched_genre = IOS_ALLOWED_GENRE_IDS[gid]
                                break
                    if not matched_genre:
                        continue

                    seen_ids.add(tid)
                    screenshots = item.get("screenshotUrls") or []
                    if not isinstance(screenshots, list):
                        screenshots = []
                    candidates.append(
                        {
                            "store": "app_store",
                            "id": tid,
                            "name": item.get("trackName") or "",
                            "developer": item.get("sellerName") or item.get("artistName") or "",
                            "genre": matched_genre,
                            "icon": item.get("artworkUrl512") or item.get("artworkUrl100"),
                            "releaseDate": item.get("releaseDate"),
                            "averageUserRating": item.get("averageUserRating"),
                            "userRatingCount": item.get("userRatingCount"),
                            "installs": None,
                            "inAppProductPrice": None,
                            "hasIap": False,
                            "version": item.get("version"),
                            "currentVersionReleaseDate": item.get("currentVersionReleaseDate"),
                            "description": item.get("description"),
                            "screenshots": screenshots,
                            "appStoreUrl": item.get("trackViewUrl"),
                            "googlePlayUrl": None,
                        }
                    )
            except Exception as exc:
                errors.append(
                    {
                        "store": "appleAppStore",
                        "stage": "struggling_search",
                        "genre": genre_key,
                        "term": term,
                        "error": str(exc),
                    }
                )
            time.sleep(0.15)

    return candidates


def fetch_gp_struggling_candidates(
    excluded_ids: set[str],
    errors: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    print("[Google Play Struggling] Searching Google Play for control group ...")
    unique_ids: list[str] = []
    seen: set[str] = set()

    for query in GP_STRUGGLING_QUERIES:
        try:
            hits = call_with_retry(
                gps.search,
                query,
                lang="en",
                country="us",
                n_hits=GP_STRUGGLING_HITS_PER_QUERY,
            )
            for hit in hits or []:
                aid = (hit.get("appId") or "").strip()
                if not aid or aid in seen or aid in excluded_ids:
                    continue
                seen.add(aid)
                unique_ids.append(aid)
        except Exception as exc:
            errors.append(
                {
                    "store": "googlePlay",
                    "stage": "struggling_search",
                    "query": query,
                    "error": str(exc),
                }
            )
        time.sleep(0.2)

    candidates: list[dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=GP_MAX_WORKERS) as executor:
        future_to_id = {
            executor.submit(fetch_gp_app_detail, aid, "us"): aid for aid in unique_ids
        }
        for future in as_completed(future_to_id):
            aid = future_to_id[future]
            try:
                detail = future.result()
                if not detail:
                    continue
                genre_id = (detail.get("genreId") or "").strip()
                mapped_genre = GP_ALLOWED_GENRE_IDS.get(genre_id)
                if not mapped_genre:
                    continue
                screenshots = detail.get("screenshots") or []
                if not isinstance(screenshots, list):
                    screenshots = []
                iap_price = detail.get("inAppProductPrice")
                offers_iap = bool(detail.get("offersIAP") or iap_price)
                candidates.append(
                    {
                        "store": "google_play",
                        "id": aid,
                        "name": detail.get("title") or aid,
                        "developer": detail.get("developer") or "",
                        "genre": mapped_genre,
                        "icon": detail.get("icon"),
                        "releaseDate": detail.get("released"),
                        "averageUserRating": detail.get("score"),
                        "userRatingCount": detail.get("ratings"),
                        "installs": detail.get("installs"),
                        "inAppProductPrice": iap_price,
                        "hasIap": offers_iap,
                        "version": detail.get("version"),
                        "currentVersionReleaseDate": unix_to_iso(detail.get("updated")),
                        "description": detail.get("description"),
                        "screenshots": screenshots,
                        "appStoreUrl": None,
                        "googlePlayUrl": detail.get("url")
                        or f"https://play.google.com/store/apps/details?id={aid}",
                    }
                )
            except Exception as exc:
                errors.append(
                    {
                        "store": "googlePlay",
                        "stage": "struggling_detail",
                        "appId": aid,
                        "error": str(exc),
                    }
                )

    return candidates


def build_new_and_struggling(
    session: requests.Session,
    snapshot_date: date,
    ios_top100_ids: set[str],
    new_and_rising: list[dict[str, Any]],
    watchlist_data: list[dict[str, Any]],
    errors: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    excluded_ids: set[str] = set(ios_top100_ids)
    excluded_keys: set[str] = set()

    for item in new_and_rising:
        if item.get("id"):
            excluded_ids.add(str(item["id"]).strip())
        ck = build_cross_store_key(item.get("name", ""), item.get("developer", ""))
        if ck:
            excluded_keys.add(ck)

    for wl in watchlist_data:
        if wl.get("iosId"):
            excluded_ids.add(str(wl["iosId"]).strip())
        if wl.get("androidId"):
            excluded_ids.add(str(wl["androidId"]).strip())
        ck = build_cross_store_key(wl.get("name", ""), (wl.get("ios") or {}).get("sellerName") or "")
        if ck:
            excluded_keys.add(ck)

    ios_raw = fetch_ios_struggling_candidates(session, errors)
    gp_raw = fetch_gp_struggling_candidates(excluded_ids, errors)

    print(
        f"[New & Struggling] Raw search hits: iOS={len(ios_raw)}, Google Play={len(gp_raw)}"
    )

    evaluated: list[dict[str, Any]] = []
    seen_store_ids: set[tuple[str, str]] = set()
    seen_cross_keys: set[str] = set()

    for raw in ios_raw + gp_raw:
        item = evaluate_struggling_candidate(raw, snapshot_date, excluded_ids, excluded_keys)
        if not item:
            continue
        pair = (item["store"], item["id"])
        if pair in seen_store_ids:
            continue
        ck = item.pop("_crossKey", None)
        if ck and ck in seen_cross_keys:
            continue
        seen_store_ids.add(pair)
        if ck:
            seen_cross_keys.add(ck)
        evaluated.append(item)

    # Rank each bucket by clarity of struggling evidence (more signals, mature age >= 30d, lower velocity)
    def sort_key(x: dict[str, Any]) -> tuple[Any, ...]:
        has_low_rating = 1 if (x["averageUserRating"] is not None and 0 < x["averageUserRating"] < STRUGGLING_LOW_RATING_THRESHOLD) else 0
        mature = 1 if x["ageDays"] >= 30 else 0
        return (
            len(x["struggleSignals"]),
            has_low_rating,
            mature,
            -x["ratingsPerDay"],
            -x["userRatingCount"],
            x["ageDays"],
        )

    buckets: dict[tuple[str, str], list[dict[str, Any]]] = {}
    bucket_order = [
        ("puzzle", "app_store"),
        ("puzzle", "google_play"),
        ("board", "app_store"),
        ("board", "google_play"),
        ("word", "app_store"),
        ("word", "google_play"),
    ]
    for b in bucket_order:
        buckets[b] = []
    for item in evaluated:
        buckets.setdefault((item["genre"], item["store"]), []).append(item)
    for b_list in buckets.values():
        b_list.sort(key=sort_key, reverse=True)

    # Balanced round-robin across (genre, store) up to STRUGGLING_LIMIT
    selected: list[dict[str, Any]] = []
    while len(selected) < STRUGGLING_LIMIT:
        progressed = False
        for b in bucket_order:
            if buckets[b] and len(selected) < STRUGGLING_LIMIT:
                selected.append(buckets[b].pop(0))
                progressed = True
        if not progressed:
            break

    selected.sort(key=sort_key, reverse=True)
    return selected


# ---------------------------------------------------------------------------
# Competitor Watchlist Scraper
# ---------------------------------------------------------------------------
def fetch_ios_low_star_reviews(
    session: requests.Session,
    ios_id: str,
    limit: int = 10,
) -> list[dict[str, Any]]:
    url = f"https://itunes.apple.com/us/rss/customerreviews/id={ios_id}/sortBy=mostRecent/json"
    reviews_out: list[dict[str, Any]] = []
    try:
        data = fetch_json_with_retry(session, url, retries=1)
        entries = data.get("feed", {}).get("entry", [])
        if isinstance(entries, dict):
            entries = [entries]
        for entry in entries:
            if "im:rating" not in entry:
                continue
            rating = safe_int(entry.get("im:rating", {}).get("label"))
            if rating not in (1, 2):
                continue
            reviews_out.append(
                {
                    "reviewId": str(entry.get("id", {}).get("label", "")),
                    "source": "apple_app_store",
                    "score": rating,
                    "userName": entry.get("author", {}).get("name", {}).get("label"),
                    "title": entry.get("title", {}).get("label"),
                    "content": (entry.get("content", {}).get("label") or "").strip(),
                    "at": entry.get("updated", {}).get("label"),
                    "thumbsUpCount": None,
                    "appVersion": entry.get("im:version", {}).get("label"),
                }
            )
            if len(reviews_out) >= limit:
                break
    except Exception:
        pass
    return reviews_out


def fetch_gp_low_star_reviews(
    android_id: str,
    target_count: int = WATCHLIST_LOW_STAR_TARGET,
) -> list[dict[str, Any]]:
    collected: list[dict[str, Any]] = []
    seen_ids: set[str] = set()

    for star in (1, 2):
        try:
            revs, _ = call_with_retry(
                gps.reviews,
                android_id,
                lang="en",
                country="us",
                sort=gps.Sort.NEWEST,
                count=target_count,
                filter_score_with=star,
            )
            for rev in revs or []:
                rid = str(rev.get("reviewId", ""))
                content = (rev.get("content") or "").strip()
                if not content or (rid and rid in seen_ids):
                    continue
                if rid:
                    seen_ids.add(rid)
                collected.append(
                    {
                        "reviewId": rid,
                        "source": "google_play",
                        "score": safe_int(rev.get("score")),
                        "userName": rev.get("userName"),
                        "title": None,
                        "content": content,
                        "at": dt_to_iso(rev.get("at")),
                        "thumbsUpCount": safe_int(rev.get("thumbsUpCount")),
                        "appVersion": rev.get("appVersion") or rev.get("reviewCreatedVersion"),
                    }
                )
        except Exception:
            continue

    collected.sort(key=lambda r: r.get("at") or "", reverse=True)
    return collected[:target_count]


def fetch_watchlist(
    session: requests.Session,
    prev_indexes: dict[str, Any],
    snapshot_date: date,
    errors: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    if not WATCHLIST_PATH.exists():
        errors.append({"stage": "watchlist", "error": f"Missing {WATCHLIST_PATH}"})
        return []

    with WATCHLIST_PATH.open("r", encoding="utf-8") as f:
        config_items = json.load(f)

    print(f"[Watchlist] Fetching details & 1-2 star reviews for {len(config_items)} games ...")
    ios_ids = [str(item.get("iosId", "")).strip() for item in config_items if item.get("iosId")]
    ios_lookup = batch_ios_lookup(session, ios_ids, "us", errors)

    has_prev = prev_indexes["hasPrev"]
    results: list[dict[str, Any]] = []

    for item in config_items:
        slug = item["slug"]
        name = item["name"]
        ios_id = str(item.get("iosId", "")).strip()
        android_id = str(item.get("androidId", "")).strip()
        prev_wl = prev_indexes["watchlist"].get(slug, {})

        # 1) iOS metadata
        ios_meta = ios_lookup.get(ios_id)
        ios_block: dict[str, Any] | None = None
        if ios_meta:
            ios_rating_count = safe_int(ios_meta.get("userRatingCount"))
            prev_ios_rc = prev_wl.get("iosRatingCount")
            ios_rating_delta = (
                (ios_rating_count - prev_ios_rc)
                if (has_prev and ios_rating_count is not None and prev_ios_rc is not None)
                else None
            )
            ios_block = {
                "id": ios_id,
                "name": ios_meta.get("trackName") or name,
                "sellerName": ios_meta.get("sellerName"),
                "artworkUrl512": ios_meta.get("artworkUrl512") or ios_meta.get("artworkUrl100"),
                "version": ios_meta.get("version"),
                "currentVersionReleaseDate": ios_meta.get("currentVersionReleaseDate"),
                "releaseDate": ios_meta.get("releaseDate"),
                "releaseNotes": truncate_text(ios_meta.get("releaseNotes")),
                "averageUserRating": safe_round(ios_meta.get("averageUserRating"), 2),
                "userRatingCount": ios_rating_count,
                "ratingDelta": ios_rating_delta,
                "formattedPrice": ios_meta.get("formattedPrice"),
                "primaryGenreName": ios_meta.get("primaryGenreName"),
                "screenshotUrls": (ios_meta.get("screenshotUrls") or [])[:MAX_SCREENSHOTS],
                "trackViewUrl": ios_meta.get("trackViewUrl"),
            }
        else:
            errors.append(
                {
                    "stage": "watchlist_ios",
                    "slug": slug,
                    "iosId": ios_id,
                    "error": "No iTunes Lookup result returned",
                }
            )

        # 2) Android metadata
        android_block: dict[str, Any] | None = None
        if android_id:
            try:
                gp_detail = call_with_retry(gps.app, android_id, lang="en", country="us")
                gp_rating_count = safe_int(gp_detail.get("ratings"))
                prev_gp_rc = prev_wl.get("androidRatingCount")
                gp_rating_delta = (
                    (gp_rating_count - prev_gp_rc)
                    if (has_prev and gp_rating_count is not None and prev_gp_rc is not None)
                    else None
                )
                is_free = gp_detail.get("free", True)
                price_val = gp_detail.get("price", 0)
                currency = gp_detail.get("currency", "USD")
                formatted_price = (
                    "Free" if is_free or not price_val else f"{price_val} {currency}".strip()
                )
                rel_iso = parse_release_date_iso(gp_detail.get("released"))
                android_block = {
                    "id": android_id,
                    "name": gp_detail.get("title") or name,
                    "sellerName": gp_detail.get("developer"),
                    "icon": gp_detail.get("icon"),
                    "version": gp_detail.get("version"),
                    "currentVersionReleaseDate": unix_to_iso(gp_detail.get("updated")),
                    "lastUpdatedOn": gp_detail.get("lastUpdatedOn"),
                    "releaseDate": rel_iso or gp_detail.get("released"),
                    "ageDays": compute_age_days(rel_iso, snapshot_date),
                    "releaseNotes": truncate_text(gp_detail.get("recentChanges")),
                    "averageUserRating": safe_round(gp_detail.get("score"), 2),
                    "userRatingCount": gp_rating_count,
                    "ratingDelta": gp_rating_delta,
                    "reviewsCount": safe_int(gp_detail.get("reviews")),
                    "installs": gp_detail.get("installs"),
                    "realInstalls": safe_int(gp_detail.get("realInstalls")),
                    "formattedPrice": formatted_price,
                    "inAppProductPrice": gp_detail.get("inAppProductPrice"),
                    "offersIAP": gp_detail.get("offersIAP"),
                    "containsAds": gp_detail.get("containsAds"),
                    "primaryGenreName": gp_detail.get("genre"),
                    "genreId": gp_detail.get("genreId"),
                    "screenshotUrls": (gp_detail.get("screenshots") or [])[:MAX_SCREENSHOTS],
                    "trackViewUrl": gp_detail.get("url"),
                }
            except Exception as exc:
                errors.append(
                    {
                        "stage": "watchlist_android",
                        "slug": slug,
                        "androidId": android_id,
                        "error": str(exc),
                    }
                )

        # 3) 5-10 newest 1-2 star reviews (Google Play primary, iOS RSS fallback/top-up)
        low_star_reviews = fetch_gp_low_star_reviews(android_id, WATCHLIST_LOW_STAR_TARGET)
        if len(low_star_reviews) < 5 and ios_id:
            ios_revs = fetch_ios_low_star_reviews(
                session, ios_id, limit=WATCHLIST_LOW_STAR_TARGET - len(low_star_reviews)
            )
            low_star_reviews.extend(ios_revs)
            low_star_reviews.sort(key=lambda r: r.get("at") or "", reverse=True)
            low_star_reviews = low_star_reviews[:WATCHLIST_LOW_STAR_TARGET]

        ad_links = build_ad_links(name)
        results.append(
            {
                "slug": slug,
                "name": name,
                "niche": item.get("niche"),
                "relevance": item.get("relevance"),
                "notes": item.get("notes"),
                "iosId": ios_id,
                "androidId": android_id,
                "metaAdLibraryUrl": ad_links["metaAdLibraryUrl"],
                "googleAdsTransparencyUrl": ad_links["googleAdsTransparencyUrl"],
                "ios": ios_block,
                "android": android_block,
                "lowStarReviews": low_star_reviews,
                "summary": {
                    "latestVersion": (ios_block or {}).get("version")
                    or (android_block or {}).get("version"),
                    "latestUpdateDate": (ios_block or {}).get("currentVersionReleaseDate")
                    or (android_block or {}).get("currentVersionReleaseDate"),
                    "releaseNotes": (ios_block or {}).get("releaseNotes")
                    or (android_block or {}).get("releaseNotes"),
                    "iosRating": (ios_block or {}).get("averageUserRating"),
                    "iosRatingCount": (ios_block or {}).get("userRatingCount"),
                    "androidRating": (android_block or {}).get("averageUserRating"),
                    "androidRatingCount": (android_block or {}).get("userRatingCount"),
                    "inAppProductPrice": (android_block or {}).get("inAppProductPrice"),
                    "lowStarReviewCount": len(low_star_reviews),
                },
            }
        )
        time.sleep(0.15)

    return results


# ---------------------------------------------------------------------------
# Main Pipeline Runner
# ---------------------------------------------------------------------------
def build_stats(payload: dict[str, Any]) -> dict[str, Any]:
    ios_counts: dict[str, Any] = {}
    ios_total = 0
    for cc, genres in payload["stores"]["appleAppStore"].items():
        ios_counts[cc] = {}
        for g, charts in genres.items():
            tf = len(charts.get("top_free", []))
            tg = len(charts.get("top_grossing", []))
            ios_counts[cc][g] = {"top_free": tf, "top_grossing": tg}
            ios_total += tf + tg

    gp_counts: dict[str, Any] = {}
    gp_total = 0
    for cc, genres in payload["stores"]["googlePlay"].items():
        gp_counts[cc] = {}
        for g, items in genres.items():
            cnt = len(items)
            gp_counts[cc][g] = cnt
            gp_total += cnt

    wl_items = payload["watchlist"]
    wl_complete = sum(
        1
        for w in wl_items
        if w.get("ios") and w.get("android") and len(w.get("lowStarReviews", [])) >= 5
    )

    nar = payload.get("newAndRising", [])
    age_le_30 = sum(1 for x in nar if x["ageDays"] <= 30)
    age_le_90 = sum(1 for x in nar if x["ageDays"] <= 90)
    age_le_180 = len(nar)

    nas = payload.get("newAndStruggling", [])

    return {
        "appleAppStore": {"totalEntries": ios_total, "byCountryGenre": ios_counts},
        "googlePlay": {"totalEntries": gp_total, "byCountryGenre": gp_counts},
        "watchlist": {
            "total": len(wl_items),
            "completeWithReviews": wl_complete,
            "totalLowStarReviews": sum(len(w.get("lowStarReviews", [])) for w in wl_items),
        },
        "newAndRising": {
            "total": age_le_180,
            "ageLe30": age_le_30,
            "ageLe90": age_le_90,
            "ageLe180": age_le_180,
            "byStore": {
                "app_store": sum(1 for x in nar if x["store"] == "app_store"),
                "google_play": sum(1 for x in nar if x["store"] == "google_play"),
                "both": sum(1 for x in nar if x["store"] == "both"),
            },
            "byGenre": {
                g: sum(1 for x in nar if x["genre"] == g) for g in ("puzzle", "board", "word")
            },
        },
        "newAndStruggling": {
            "total": len(nas),
            "byStore": {
                "app_store": sum(1 for x in nas if x["store"] == "app_store"),
                "google_play": sum(1 for x in nas if x["store"] == "google_play"),
            },
            "byGenre": {
                g: sum(1 for x in nas if x["genre"] == g) for g in ("puzzle", "board", "word")
            },
        },
    }


def main() -> int:
    start_ts = time.time()
    now_local = datetime.now()
    today_str = now_local.strftime("%Y-%m-%d")
    snapshot_date = now_local.date()
    generated_at = datetime.now(timezone.utc).isoformat()

    HISTORY_DIR.mkdir(parents=True, exist_ok=True)
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    prev_date, prev_snapshot = load_previous_snapshot(today_str)
    prev_indexes = build_previous_indexes(prev_snapshot)
    print(
        f"[Init] Snapshot date={today_str} | "
        f"Previous snapshot={prev_date or 'None (first run -> deltas=null)'}"
    )

    errors: list[dict[str, Any]] = []
    session = requests.Session()
    session.headers.update(HTTP_HEADERS)

    ios_data, ios_new_candidates, ios_top100_ids = fetch_apple_app_store(
        session, prev_indexes, snapshot_date, errors
    )
    gp_data, gp_new_candidates = fetch_google_play(prev_indexes, snapshot_date, errors)
    watchlist_data = fetch_watchlist(session, prev_indexes, snapshot_date, errors)

    print(
        f"[New & Rising] Raw candidates (<= {NEW_AND_RISING_MAX_AGE_DAYS}d): "
        f"iOS={len(ios_new_candidates)}, Google Play={len(gp_new_candidates)}"
    )
    new_and_rising = build_new_and_rising(
        ios_new_candidates,
        gp_new_candidates,
        gp_data,
        watchlist_data,
        prev_indexes,
    )
    new_and_struggling = build_new_and_struggling(
        session,
        snapshot_date,
        ios_top100_ids,
        new_and_rising,
        watchlist_data,
        errors,
    )

    elapsed = round(time.time() - start_ts, 2)
    payload: dict[str, Any] = {
        "meta": {
            "project": "PuzzleRadar",
            "schemaVersion": "1.2.0",
            "snapshotDate": today_str,
            "generatedAt": generated_at,
            "previousSnapshotDate": prev_date,
            "countries": COUNTRIES,
            "iosGenres": {k: v["id"] for k, v in IOS_GENRES.items()},
            "googlePlayGenres": {k: v["genreId"] for k, v in GP_GENRES.items()},
            "iosRssScanLimit": IOS_RSS_SCAN_LIMIT,
            "iosChartStoreLimit": IOS_CHART_STORE_LIMIT,
            "newAndRisingMaxAgeDays": NEW_AND_RISING_MAX_AGE_DAYS,
            "newAndStrugglingAgeRangeDays": [STRUGGLING_MIN_AGE_DAYS, STRUGGLING_MAX_AGE_DAYS],
            "durationSeconds": elapsed,
            "errorCount": len(errors),
            "errors": errors,
        },
        "stores": {
            "appleAppStore": ios_data,
            "googlePlay": gp_data,
        },
        "watchlist": watchlist_data,
        "newAndRising": new_and_rising,
        "newAndStruggling": new_and_struggling,
    }
    payload["meta"]["stats"] = build_stats(payload)

    history_file = HISTORY_DIR / f"{today_str}.json"
    serialized = json.dumps(payload, indent=2, ensure_ascii=False)

    history_file.write_text(serialized, encoding="utf-8")
    LATEST_PATH.write_text(serialized, encoding="utf-8")

    size_kb = round(LATEST_PATH.stat().st_size / 1024, 1)
    print("\n================ PIPELINE SUMMARY ================")
    print(f"Elapsed: {elapsed}s | File size: {size_kb} KB")
    print(f"Saved: {LATEST_PATH}")
    print(f"Saved: {history_file}")
    print(json.dumps(payload["meta"]["stats"], indent=2, ensure_ascii=False))
    print(f"Errors recorded: {len(errors)}")
    if errors:
        print(json.dumps(errors[:10], indent=2, ensure_ascii=False))
    print("==================================================")
    return 0


if __name__ == "__main__":
    sys.exit(main())
