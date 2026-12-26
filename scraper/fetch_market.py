#!/usr/bin/env python3
"""
PuzzleRadar - Mobile Game Market Data Pipeline (Step 1)
Fetches real market charts from Apple App Store & Google Play across 5 countries
and 3 puzzle-adjacent genres, plus detailed competitor watchlist intelligence
including 1-2 star user reviews and historical rank/rating deltas.
"""

from __future__ import annotations

import json
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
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

IOS_GENRES = {
    "puzzle": {"id": "7012", "label": "Puzzle"},
    "board": {"id": "7004", "label": "Board"},
    "word": {"id": "7019", "label": "Word"},
}

IOS_CHARTS = {
    "top_free": "topfreeapplications",
    "top_grossing": "topgrossingapplications",
}

IOS_RSS_LIMIT = 30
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
MAX_RELEASE_NOTES_LEN = 1200

HTTP_TIMEOUT = 15
HTTP_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json, text/plain, */*",
}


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
    }


def truncate_text(text: str | None, max_len: int = MAX_RELEASE_NOTES_LEN) -> str | None:
    if not text:
        return None
    cleaned = str(text).strip()
    if len(cleaned) <= max_len:
        return cleaned
    return cleaned[: max_len - 3].rstrip() + "..."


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
        "iosCharts": {},      # (cc, genre, chart) -> {app_id: (rank, ratingCount)}
        "gpCharts": {},       # (cc, genre) -> {app_id: (rank, ratingCount)}
        "watchlist": {},      # slug -> {"iosRatingCount": int|None, "androidRatingCount": int|None}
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
# Apple App Store Scraper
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
        time.sleep(0.15)
    return lookup_map


def fetch_apple_app_store(
    session: requests.Session,
    prev_indexes: dict[str, Any],
    errors: list[dict[str, Any]],
) -> dict[str, Any]:
    store_data: dict[str, Any] = {}
    has_prev = prev_indexes["hasPrev"]

    for cc in COUNTRIES:
        print(f"[iOS] Fetching charts for country={cc.upper()} ...")
        store_data[cc] = {}
        raw_charts: dict[tuple[str, str], list[dict[str, Any]]] = {}
        all_ids_for_country: list[str] = []

        for genre_key, genre_cfg in IOS_GENRES.items():
            store_data[cc][genre_key] = {}
            genre_id = genre_cfg["id"]
            for chart_key, feed_type in IOS_CHARTS.items():
                rss_url = (
                    f"https://itunes.apple.com/{cc}/rss/{feed_type}/"
                    f"limit={IOS_RSS_LIMIT}/genre={genre_id}/json"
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
                            all_ids_for_country.append(parsed["id"])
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

        # Batch enrich via iTunes Lookup API (max 50 IDs/call)
        lookup_map = batch_ios_lookup(session, all_ids_for_country, cc, errors)

        for (genre_key, chart_key), base_entries in raw_charts.items():
            prev_map = prev_indexes["iosCharts"].get((cc, genre_key, chart_key), {})
            enriched_list: list[dict[str, Any]] = []
            for base in base_entries:
                app_id = base["id"]
                meta = lookup_map.get(app_id, {})
                name = meta.get("trackName") or base["name"]
                rating_count = safe_int(meta.get("userRatingCount"))
                rank_delta, rating_delta = compute_deltas(
                    has_prev, prev_map, app_id, base["rank"], rating_count
                )
                screenshots = meta.get("screenshotUrls") or []
                if isinstance(screenshots, list):
                    screenshots = screenshots[:MAX_SCREENSHOTS]

                ad_links = build_ad_links(name)
                enriched_list.append(
                    {
                        "id": app_id,
                        "bundleId": meta.get("bundleId") or base["bundleId"],
                        "rank": base["rank"],
                        "rankDelta": rank_delta,
                        "name": name,
                        "sellerName": meta.get("sellerName") or base["sellerName"],
                        "artworkUrl512": (
                            meta.get("artworkUrl512")
                            or meta.get("artworkUrl100")
                            or base["artworkUrl512"]
                        ),
                        "averageUserRating": safe_round(meta.get("averageUserRating"), 2),
                        "userRatingCount": rating_count,
                        "ratingDelta": rating_delta,
                        "version": meta.get("version"),
                        "currentVersionReleaseDate": meta.get("currentVersionReleaseDate"),
                        "releaseDate": meta.get("releaseDate") or base["releaseDate"],
                        "releaseNotes": truncate_text(meta.get("releaseNotes")),
                        "formattedPrice": meta.get("formattedPrice") or base["formattedPrice"],
                        "primaryGenreName": (
                            meta.get("primaryGenreName") or base["primaryGenreName"]
                        ),
                        "screenshotUrls": screenshots,
                        "trackViewUrl": meta.get("trackViewUrl") or base["trackViewUrl"],
                        "metaAdLibraryUrl": ad_links["metaAdLibraryUrl"],
                        "googleAdsTransparencyUrl": ad_links["googleAdsTransparencyUrl"],
                    }
                )
            store_data[cc][genre_key][chart_key] = enriched_list

    return store_data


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
    errors: list[dict[str, Any]],
) -> dict[str, Any]:
    store_data: dict[str, Any] = {}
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

                ad_links = build_ad_links(name)
                enriched_list.append(
                    {
                        "id": app_id,
                        "rank": rank_idx,
                        "rankDelta": rank_delta,
                        "name": name,
                        "sellerName": detail.get("developer") or base.get("developer") or "",
                        "icon": detail.get("icon") or base.get("icon"),
                        "averageUserRating": safe_round(
                            detail.get("score") if detail.get("score") is not None else base.get("score"),
                            2,
                        ),
                        "userRatingCount": rating_count,
                        "ratingDelta": rating_delta,
                        "reviewsCount": safe_int(detail.get("reviews")),
                        "installs": detail.get("installs") or base.get("installs"),
                        "realInstalls": safe_int(detail.get("realInstalls")),
                        "version": detail.get("version"),
                        "currentVersionReleaseDate": unix_to_iso(detail.get("updated")),
                        "lastUpdatedOn": detail.get("lastUpdatedOn"),
                        "releaseDate": detail.get("released"),
                        "formattedPrice": formatted_price,
                        "inAppProductPrice": detail.get("inAppProductPrice"),
                        "offersIAP": detail.get("offersIAP"),
                        "containsAds": detail.get("containsAds"),
                        "primaryGenreName": detail.get("genre") or base.get("genre"),
                        "genreId": detail.get("genreId") or GP_GENRES[genre_key]["genreId"],
                        "screenshotUrls": screenshots,
                        "trackViewUrl": (
                            detail.get("url")
                            or f"https://play.google.com/store/apps/details?id={app_id}"
                        ),
                        "metaAdLibraryUrl": ad_links["metaAdLibraryUrl"],
                        "googleAdsTransparencyUrl": ad_links["googleAdsTransparencyUrl"],
                    }
                )
            store_data[cc][genre_key] = enriched_list

    return store_data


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
                android_block = {
                    "id": android_id,
                    "name": gp_detail.get("title") or name,
                    "sellerName": gp_detail.get("developer"),
                    "icon": gp_detail.get("icon"),
                    "version": gp_detail.get("version"),
                    "currentVersionReleaseDate": unix_to_iso(gp_detail.get("updated")),
                    "lastUpdatedOn": gp_detail.get("lastUpdatedOn"),
                    "releaseDate": gp_detail.get("released"),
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

    return {
        "appleAppStore": {"totalEntries": ios_total, "byCountryGenre": ios_counts},
        "googlePlay": {"totalEntries": gp_total, "byCountryGenre": gp_counts},
        "watchlist": {
            "total": len(wl_items),
            "completeWithReviews": wl_complete,
            "totalLowStarReviews": sum(len(w.get("lowStarReviews", [])) for w in wl_items),
        },
    }


def main() -> int:
    start_ts = time.time()
    today_str = datetime.now().strftime("%Y-%m-%d")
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

    ios_data = fetch_apple_app_store(session, prev_indexes, errors)
    gp_data = fetch_google_play(prev_indexes, errors)
    watchlist_data = fetch_watchlist(session, prev_indexes, errors)

    elapsed = round(time.time() - start_ts, 2)
    payload: dict[str, Any] = {
        "meta": {
            "project": "PuzzleRadar",
            "schemaVersion": "1.0.0",
            "snapshotDate": today_str,
            "generatedAt": generated_at,
            "previousSnapshotDate": prev_date,
            "countries": COUNTRIES,
            "iosGenres": {k: v["id"] for k, v in IOS_GENRES.items()},
            "googlePlayGenres": {k: v["genreId"] for k, v in GP_GENRES.items()},
            "durationSeconds": elapsed,
            "errorCount": len(errors),
            "errors": errors,
        },
        "stores": {
            "appleAppStore": ios_data,
            "googlePlay": gp_data,
        },
        "watchlist": watchlist_data,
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
