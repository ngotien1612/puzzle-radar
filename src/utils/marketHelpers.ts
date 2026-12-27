import type {
  CountryCode,
  CrossMarketLeader,
  GenreKey,
  GooglePlayChartEntry,
  IosChartEntry,
  IosChartKey,
  MarketPayload,
  NewAndRisingItem,
  NewAndStrugglingItem,
  SelectedGameDetail,
  WatchlistGame,
} from '../types/market';

export const COUNTRY_META: Record<
  CountryCode,
  { code: CountryCode; label: string; fullName: string; flag: string }
> = {
  us: { code: 'us', label: 'US', fullName: 'United States', flag: '🇺🇸' },
  gb: { code: 'gb', label: 'UK', fullName: 'United Kingdom', flag: '🇬🇧' },
  jp: { code: 'jp', label: 'JP', fullName: 'Japan', flag: '🇯🇵' },
  kr: { code: 'kr', label: 'KR', fullName: 'South Korea', flag: '🇰🇷' },
  vn: { code: 'vn', label: 'VN', fullName: 'Vietnam', flag: '🇻🇳' },
};

export const GENRE_META: Record<GenreKey, { key: GenreKey; label: string; iosId: string; gpId: string }> = {
  puzzle: { key: 'puzzle', label: 'Puzzle', iosId: '7012', gpId: 'GAME_PUZZLE' },
  board: { key: 'board', label: 'Board', iosId: '7004', gpId: 'GAME_BOARD' },
  word: { key: 'word', label: 'Word', iosId: '7019', gpId: 'GAME_WORD' },
};

export const COUNTRY_ORDER: CountryCode[] = ['us', 'gb', 'jp', 'kr', 'vn'];
export const GENRE_ORDER: GenreKey[] = ['puzzle', 'board', 'word'];

export function formatCompactNumber(num: number | null | undefined): string {
  if (num === null || num === undefined || Number.isNaN(num)) return '—';
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return num.toLocaleString('en-US');
}

export function formatDateShort(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatIapPrice(
  price: string | null | undefined,
  fallback = 'Free'
): string {
  if (!price || !price.trim()) return fallback;
  const cleaned = price
    .trim()
    .replace(/\s+if\s+billed\s+through.*$/i, '')
    .replace(/\s+per\s+item$/i, '')
    .trim();
  return cleaned || fallback;
}

export function formatReleaseNotes(
  text: string | null | undefined,
  compact = false
): string {
  if (!text) return '';
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return '';
  if (compact) {
    return normalized
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .join('\n');
  }
  return normalized
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
}

export function buildTikTokAdLibraryUrl(name: string): string {
  return `https://library.tiktok.com/ads?region=all&adv_name=${encodeURIComponent(
    (name || '').trim()
  )}`;
}

export function buildAppMagicUrl(name: string): string {
  return `https://appmagic.rocks/top-charts/apps?search=${encodeURIComponent(
    (name || '').trim()
  )}`;
}

export function getLatestWatchlistTimestamp(game: WatchlistGame): number {
  const candidates = [
    game.ios?.currentVersionReleaseDate,
    game.android?.currentVersionReleaseDate,
    game.summary.latestUpdateDate,
  ];
  let maxTs = 0;
  for (const c of candidates) {
    if (!c) continue;
    const ts = new Date(c).getTime();
    if (!Number.isNaN(ts) && ts > maxTs) {
      maxTs = ts;
    }
  }
  return maxTs;
}

export function getLatestWatchlistDateIso(game: WatchlistGame): string | null {
  const ts = getLatestWatchlistTimestamp(game);
  return ts > 0 ? new Date(ts).toISOString() : null;
}

export function findWatchlistMatch(
  watchlist: WatchlistGame[],
  iosId?: string,
  androidId?: string
): WatchlistGame | undefined {
  return watchlist.find(
    (w) => (iosId && w.iosId === iosId) || (androidId && w.androidId === androidId)
  );
}

export function iosEntryToDetail(
  entry: IosChartEntry,
  country: CountryCode,
  genre: GenreKey,
  chart: IosChartKey,
  watchlist: WatchlistGame[]
): SelectedGameDetail {
  const wl = findWatchlistMatch(watchlist, entry.id, undefined);
  return {
    id: entry.id,
    name: entry.name,
    sellerName: entry.sellerName || 'Unknown Publisher',
    icon: entry.artworkUrl512,
    storeLabel: chart === 'top_grossing' ? 'App Store · Top Grossing' : 'App Store · Top Free',
    countryLabel: `${COUNTRY_META[country].label} (${COUNTRY_META[country].fullName})`,
    genreLabel: GENRE_META[genre].label,
    rank: entry.rank,
    rankDelta: entry.rankDelta,
    averageUserRating: entry.averageUserRating,
    userRatingCount: entry.userRatingCount,
    ratingDelta: entry.ratingDelta,
    version: entry.version,
    currentVersionReleaseDate: entry.currentVersionReleaseDate,
    releaseNotes: entry.releaseNotes,
    formattedPrice: entry.formattedPrice,
    inAppProductPrice: wl?.android?.inAppProductPrice ?? null,
    installs: wl?.android?.installs ?? null,
    containsAds: wl?.android?.containsAds ?? null,
    screenshotUrls: entry.screenshotUrls || [],
    appStoreUrl: entry.trackViewUrl,
    googlePlayUrl: wl?.android?.trackViewUrl ?? null,
    metaAdLibraryUrl: entry.metaAdLibraryUrl,
    googleAdsTransparencyUrl: entry.googleAdsTransparencyUrl,
    iosStats: {
      version: entry.version,
      rating: entry.averageUserRating,
      ratingCount: entry.userRatingCount,
      updatedAt: entry.currentVersionReleaseDate,
    },
    androidStats: wl?.android
      ? {
          version: wl.android.version,
          rating: wl.android.averageUserRating,
          ratingCount: wl.android.userRatingCount,
          updatedAt: wl.android.currentVersionReleaseDate,
          installs: wl.android.installs,
        }
      : null,
    niche: wl?.niche,
    notes: wl?.notes,
  };
}

export function gpEntryToDetail(
  entry: GooglePlayChartEntry,
  country: CountryCode,
  genre: GenreKey,
  watchlist: WatchlistGame[]
): SelectedGameDetail {
  const wl = findWatchlistMatch(watchlist, undefined, entry.id);
  return {
    id: entry.id,
    name: entry.name,
    sellerName: entry.sellerName || 'Unknown Publisher',
    icon: entry.icon,
    storeLabel: 'Google Play · Top Notable',
    countryLabel: `${COUNTRY_META[country].label} (${COUNTRY_META[country].fullName})`,
    genreLabel: GENRE_META[genre].label,
    rank: entry.rank,
    rankDelta: entry.rankDelta,
    averageUserRating: entry.averageUserRating,
    userRatingCount: entry.userRatingCount,
    ratingDelta: entry.ratingDelta,
    version: entry.version,
    currentVersionReleaseDate: entry.currentVersionReleaseDate,
    releaseNotes: wl?.ios?.releaseNotes ?? null,
    formattedPrice: entry.formattedPrice,
    inAppProductPrice: entry.inAppProductPrice,
    installs: entry.installs,
    containsAds: entry.containsAds,
    screenshotUrls: entry.screenshotUrls || [],
    appStoreUrl: wl?.ios?.trackViewUrl ?? null,
    googlePlayUrl: entry.trackViewUrl,
    metaAdLibraryUrl: entry.metaAdLibraryUrl,
    googleAdsTransparencyUrl: entry.googleAdsTransparencyUrl,
    iosStats: wl?.ios
      ? {
          version: wl.ios.version,
          rating: wl.ios.averageUserRating,
          ratingCount: wl.ios.userRatingCount,
          updatedAt: wl.ios.currentVersionReleaseDate,
        }
      : null,
    androidStats: {
      version: entry.version,
      rating: entry.averageUserRating,
      ratingCount: entry.userRatingCount,
      updatedAt: entry.currentVersionReleaseDate,
      installs: entry.installs,
    },
    niche: wl?.niche,
    notes: wl?.notes,
  };
}

export function watchlistToDetail(game: WatchlistGame): SelectedGameDetail {
  const screenshots =
    game.ios?.screenshotUrls?.length
      ? game.ios.screenshotUrls
      : game.android?.screenshotUrls || [];

  return {
    id: game.slug,
    name: game.name,
    sellerName: game.ios?.sellerName || game.android?.sellerName || 'Unknown Publisher',
    icon: game.ios?.artworkUrl512 || game.android?.icon || null,
    storeLabel: 'Competitor Watchlist · iOS + Android',
    countryLabel: 'US Benchmark',
    genreLabel: game.niche,
    rank: null,
    rankDelta: null,
    averageUserRating: game.ios?.averageUserRating ?? game.android?.averageUserRating ?? null,
    userRatingCount: game.ios?.userRatingCount ?? game.android?.userRatingCount ?? null,
    ratingDelta: game.ios?.ratingDelta ?? game.android?.ratingDelta ?? null,
    version: game.summary.latestVersion,
    currentVersionReleaseDate: getLatestWatchlistDateIso(game),
    releaseNotes: game.summary.releaseNotes,
    formattedPrice: game.ios?.formattedPrice || game.android?.formattedPrice || 'Free',
    inAppProductPrice: game.android?.inAppProductPrice ?? null,
    installs: game.android?.installs ?? null,
    containsAds: game.android?.containsAds ?? null,
    screenshotUrls: screenshots,
    appStoreUrl: game.ios?.trackViewUrl ?? null,
    googlePlayUrl: game.android?.trackViewUrl ?? null,
    metaAdLibraryUrl: game.metaAdLibraryUrl,
    googleAdsTransparencyUrl: game.googleAdsTransparencyUrl,
    iosStats: game.ios
      ? {
          version: game.ios.version,
          rating: game.ios.averageUserRating,
          ratingCount: game.ios.userRatingCount,
          updatedAt: game.ios.currentVersionReleaseDate,
        }
      : null,
    androidStats: game.android
      ? {
          version: game.android.version,
          rating: game.android.averageUserRating,
          ratingCount: game.android.userRatingCount,
          updatedAt: game.android.currentVersionReleaseDate,
          installs: game.android.installs,
        }
      : null,
    niche: game.niche,
    notes: game.notes,
  };
}

export function newAndRisingToDetail(item: NewAndRisingItem): SelectedGameDetail {
  const storePrefix =
    item.store === 'both'
      ? 'App Store + Google Play'
      : item.store === 'app_store'
        ? 'App Store'
        : 'Google Play';
  const chartLabel =
    item.bestRankChart === 'top_grossing'
      ? 'Top Grossing'
      : item.bestRankChart === 'top_free'
        ? 'Top Free'
        : 'Top Notable';

  return {
    id: item.id,
    name: item.name,
    sellerName: item.developer || 'Unknown Publisher',
    icon: item.icon,
    storeLabel: `${storePrefix} · ${chartLabel}`,
    countryLabel: `${COUNTRY_META[item.bestRankCountry].label} (${COUNTRY_META[item.bestRankCountry].fullName})`,
    genreLabel: GENRE_META[item.genre].label,
    rank: item.bestRank,
    rankDelta: item.isNew ? 'NEW' : item.rankDelta,
    averageUserRating: item.averageUserRating,
    userRatingCount: item.userRatingCount,
    ratingDelta: item.ratingDelta,
    version: item.version,
    currentVersionReleaseDate: item.currentVersionReleaseDate,
    releaseNotes: null,
    formattedPrice: 'Free',
    inAppProductPrice: item.inAppProductPrice,
    installs: item.installs,
    containsAds: null,
    screenshotUrls: item.screenshots || [],
    appStoreUrl: item.storeUrls.appStore,
    googlePlayUrl: item.storeUrls.googlePlay,
    metaAdLibraryUrl: item.adLinks.meta,
    googleAdsTransparencyUrl: item.adLinks.google,
    releaseDate: item.releaseDate,
    ageDays: item.ageDays,
    ratingsPerDay: item.ratingsPerDay,
    descriptionSnippet: item.descriptionSnippet,
    markets: item.markets,
    breakoutScore: item.breakoutScore,
  };
}

export function newAndStrugglingToDetail(item: NewAndStrugglingItem): SelectedGameDetail {
  const storePrefix = item.store === 'app_store' ? 'App Store' : 'Google Play';

  return {
    id: item.id,
    name: item.name,
    sellerName: item.developer || 'Unknown Publisher',
    icon: item.icon,
    storeLabel: `${storePrefix} · Struggling Control`,
    countryLabel: 'US (United States)',
    genreLabel: GENRE_META[item.genre].label,
    rank: null,
    rankDelta: null,
    averageUserRating:
      item.averageUserRating !== null && item.averageUserRating > 0
        ? item.averageUserRating
        : null,
    userRatingCount: item.userRatingCount,
    ratingDelta: null,
    version: item.version,
    currentVersionReleaseDate: item.currentVersionReleaseDate,
    releaseNotes: null,
    formattedPrice: 'Free',
    inAppProductPrice: item.inAppProductPrice,
    installs: item.installs,
    containsAds: null,
    screenshotUrls: item.screenshots || [],
    appStoreUrl: item.storeUrls.appStore,
    googlePlayUrl: item.storeUrls.googlePlay,
    metaAdLibraryUrl: item.adLinks.meta,
    googleAdsTransparencyUrl: item.adLinks.google,
    releaseDate: item.releaseDate,
    ageDays: item.ageDays,
    ratingsPerDay: item.ratingsPerDay,
    descriptionSnippet: item.descriptionSnippet,
    struggleSignals: item.struggleSignals,
    daysSinceLastUpdate: item.daysSinceLastUpdate,
  };
}

/**
 * Computes Cross-Market Leaders directly from latest.json across all 5 markets.
 * Groups apps per store by stable store app ID (iOS trackId / Android packageId),
 * tracking how many distinct markets (out of 5) they chart in and their best/avg rank.
 */
export function computeCrossMarketLeaders(
  data: MarketPayload,
  storeFilter: 'all' | 'appleAppStore' | 'googlePlay' = 'all',
  genreFilter: 'all' | GenreKey = 'all'
): CrossMarketLeader[] {
  type Acc = {
    key: string;
    id: string;
    store: 'appleAppStore' | 'googlePlay';
    name: string;
    sellerName: string;
    icon: string | null;
    genres: Set<GenreKey>;
    countryRanks: Partial<Record<CountryCode, number>>;
    appearances: number;
    bestRank: number;
    rating: number | null;
    ratingCount: number | null;
    sampleIos?: IosChartEntry;
    sampleGp?: GooglePlayChartEntry;
    sampleCountry: CountryCode;
    sampleGenre: GenreKey;
    sampleChart?: IosChartKey;
    hasUsSample: boolean;
  };

  const map = new Map<string, Acc>();
  const genresToScan = genreFilter === 'all' ? GENRE_ORDER : [genreFilter];

  if (storeFilter === 'all' || storeFilter === 'appleAppStore') {
    for (const cc of COUNTRY_ORDER) {
      const countryData = data.stores.appleAppStore[cc];
      if (!countryData) continue;
      for (const genre of genresToScan) {
        const genreData = countryData[genre];
        if (!genreData) continue;
        for (const chart of ['top_free', 'top_grossing'] as IosChartKey[]) {
          const list = genreData[chart] || [];
          for (const item of list) {
            const key = `ios:${item.id}`;
            let acc = map.get(key);
            if (!acc) {
              acc = {
                key,
                id: item.id,
                store: 'appleAppStore',
                name: item.name,
                sellerName: item.sellerName,
                icon: item.artworkUrl512,
                genres: new Set([genre]),
                countryRanks: { [cc]: item.rank },
                appearances: 1,
                bestRank: item.rank,
                rating: item.averageUserRating,
                ratingCount: item.userRatingCount,
                sampleIos: item,
                sampleCountry: cc,
                sampleGenre: genre,
                sampleChart: chart,
                hasUsSample: cc === 'us',
              };
              map.set(key, acc);
            } else {
              acc.appearances += 1;
              acc.genres.add(genre);
              const prevCcRank = acc.countryRanks[cc];
              if (prevCcRank === undefined || item.rank < prevCcRank) {
                acc.countryRanks[cc] = item.rank;
              }
              if (item.rank < acc.bestRank) {
                acc.bestRank = item.rank;
              }
              // Prefer US sample for clean English title & US ratings
              if (cc === 'us' && !acc.hasUsSample) {
                acc.name = item.name;
                acc.sellerName = item.sellerName;
                acc.icon = item.artworkUrl512 || acc.icon;
                acc.rating = item.averageUserRating;
                acc.ratingCount = item.userRatingCount;
                acc.sampleIos = item;
                acc.sampleCountry = cc;
                acc.sampleGenre = genre;
                acc.sampleChart = chart;
                acc.hasUsSample = true;
              }
            }
          }
        }
      }
    }
  }

  if (storeFilter === 'all' || storeFilter === 'googlePlay') {
    for (const cc of COUNTRY_ORDER) {
      const countryData = data.stores.googlePlay[cc];
      if (!countryData) continue;
      for (const genre of genresToScan) {
        const list = countryData[genre] || [];
        for (const item of list) {
          const key = `gp:${item.id}`;
          let acc = map.get(key);
          if (!acc) {
            acc = {
              key,
              id: item.id,
              store: 'googlePlay',
              name: item.name,
              sellerName: item.sellerName,
              icon: item.icon,
              genres: new Set([genre]),
              countryRanks: { [cc]: item.rank },
              appearances: 1,
              bestRank: item.rank,
              rating: item.averageUserRating,
              ratingCount: item.userRatingCount,
              sampleGp: item,
              sampleCountry: cc,
              sampleGenre: genre,
              hasUsSample: cc === 'us',
            };
            map.set(key, acc);
          } else {
            acc.appearances += 1;
            acc.genres.add(genre);
            const prevCcRank = acc.countryRanks[cc];
            if (prevCcRank === undefined || item.rank < prevCcRank) {
              acc.countryRanks[cc] = item.rank;
            }
            if (item.rank < acc.bestRank) {
              acc.bestRank = item.rank;
            }
            if (cc === 'us' && !acc.hasUsSample) {
              acc.name = item.name;
              acc.sellerName = item.sellerName;
              acc.icon = item.icon || acc.icon;
              acc.rating = item.averageUserRating;
              acc.ratingCount = item.userRatingCount;
              acc.sampleGp = item;
              acc.sampleCountry = cc;
              acc.sampleGenre = genre;
              acc.hasUsSample = true;
            }
          }
        }
      }
    }
  }

  const leaders: CrossMarketLeader[] = [];
  for (const acc of map.values()) {
    const countries = COUNTRY_ORDER.filter((c) => acc.countryRanks[c] !== undefined);
    const ranks = countries.map((c) => acc.countryRanks[c] as number);
    const avgRank = ranks.reduce((a, b) => a + b, 0) / ranks.length;
    leaders.push({
      key: acc.key,
      id: acc.id,
      store: acc.store,
      name: acc.name,
      sellerName: acc.sellerName,
      icon: acc.icon,
      genres: Array.from(acc.genres),
      countries,
      countryRanks: acc.countryRanks,
      bestRank: acc.bestRank,
      avgRank: Number(avgRank.toFixed(1)),
      appearances: acc.appearances,
      averageUserRating: acc.rating,
      userRatingCount: acc.ratingCount,
      sampleIos: acc.sampleIos,
      sampleGp: acc.sampleGp,
      sampleCountry: acc.sampleCountry,
      sampleGenre: acc.sampleGenre,
      sampleChart: acc.sampleChart,
    });
  }

  leaders.sort((a, b) => {
    if (b.countries.length !== a.countries.length) {
      return b.countries.length - a.countries.length;
    }
    if (b.appearances !== a.appearances) {
      return b.appearances - a.appearances;
    }
    return a.avgRank - b.avgRank;
  });

  return leaders;
}
