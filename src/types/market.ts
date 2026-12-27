export type CountryCode = 'us' | 'gb' | 'jp' | 'kr' | 'vn';
export type GenreKey = 'puzzle' | 'board' | 'word';
export type IosChartKey = 'top_free' | 'top_grossing';
export type StoreKey = 'appleAppStore' | 'googlePlay';
export type RankDelta = number | 'NEW' | null;

export interface MarketMeta {
  project: string;
  schemaVersion: string;
  snapshotDate: string;
  generatedAt: string;
  previousSnapshotDate: string | null;
  countries: CountryCode[];
  iosGenres: Record<GenreKey, string>;
  googlePlayGenres: Record<GenreKey, string>;
  durationSeconds: number;
  errorCount: number;
  errors: Array<Record<string, unknown>>;
  stats: {
    appleAppStore: {
      totalEntries: number;
      byCountryGenre: Record<
        CountryCode,
        Record<GenreKey, { top_free: number; top_grossing: number }>
      >;
    };
    googlePlay: {
      totalEntries: number;
      byCountryGenre: Record<CountryCode, Record<GenreKey, number>>;
    };
    watchlist: {
      total: number;
      completeWithReviews: number;
      totalLowStarReviews: number;
    };
    newAndRising?: {
      total: number;
      ageLe30: number;
      ageLe90: number;
      ageLe180: number;
      byStore: {
        app_store: number;
        google_play: number;
        both: number;
      };
      byGenre: Record<GenreKey, number>;
    };
    newAndStruggling?: {
      total: number;
      byStore: {
        app_store: number;
        google_play: number;
      };
      byGenre: Record<GenreKey, number>;
    };
  };
}

export interface IosChartEntry {
  id: string;
  bundleId: string | null;
  rank: number;
  rankDelta: RankDelta;
  name: string;
  sellerName: string;
  artworkUrl512: string | null;
  averageUserRating: number | null;
  userRatingCount: number | null;
  ratingDelta: number | null;
  version: string | null;
  currentVersionReleaseDate: string | null;
  releaseDate: string | null;
  releaseNotes: string | null;
  formattedPrice: string | null;
  primaryGenreName: string | null;
  screenshotUrls: string[];
  trackViewUrl: string | null;
  metaAdLibraryUrl: string;
  googleAdsTransparencyUrl: string;
}

export interface GooglePlayChartEntry {
  id: string;
  rank: number;
  rankDelta: RankDelta;
  name: string;
  sellerName: string;
  icon: string | null;
  averageUserRating: number | null;
  userRatingCount: number | null;
  ratingDelta: number | null;
  reviewsCount: number | null;
  installs: string | null;
  realInstalls: number | null;
  version: string | null;
  currentVersionReleaseDate: string | null;
  lastUpdatedOn: string | null;
  releaseDate: string | null;
  formattedPrice: string | null;
  inAppProductPrice: string | null;
  offersIAP: boolean | null;
  containsAds: boolean | null;
  primaryGenreName: string | null;
  genreId: string | null;
  screenshotUrls: string[];
  trackViewUrl: string | null;
  metaAdLibraryUrl: string;
  googleAdsTransparencyUrl: string;
}

export interface WatchlistIosData {
  id: string;
  name: string;
  sellerName: string | null;
  artworkUrl512: string | null;
  version: string | null;
  currentVersionReleaseDate: string | null;
  releaseDate: string | null;
  releaseNotes: string | null;
  averageUserRating: number | null;
  userRatingCount: number | null;
  ratingDelta: number | null;
  formattedPrice: string | null;
  primaryGenreName: string | null;
  screenshotUrls: string[];
  trackViewUrl: string | null;
}

export interface WatchlistAndroidData {
  id: string;
  name: string;
  sellerName: string | null;
  icon: string | null;
  version: string | null;
  currentVersionReleaseDate: string | null;
  lastUpdatedOn: string | null;
  releaseDate: string | null;
  releaseNotes: string | null;
  averageUserRating: number | null;
  userRatingCount: number | null;
  ratingDelta: number | null;
  reviewsCount: number | null;
  installs: string | null;
  realInstalls: number | null;
  formattedPrice: string | null;
  inAppProductPrice: string | null;
  offersIAP: boolean | null;
  containsAds: boolean | null;
  primaryGenreName: string | null;
  genreId: string | null;
  screenshotUrls: string[];
  trackViewUrl: string | null;
}

export interface LowStarReview {
  reviewId: string;
  source: 'google_play' | 'apple_app_store' | string;
  score: number | null;
  userName: string | null;
  title: string | null;
  content: string;
  at: string | null;
  thumbsUpCount: number | null;
  appVersion: string | null;
}

export interface WatchlistSummary {
  latestVersion: string | null;
  latestUpdateDate: string | null;
  releaseNotes: string | null;
  iosRating: number | null;
  iosRatingCount: number | null;
  androidRating: number | null;
  androidRatingCount: number | null;
  inAppProductPrice: string | null;
  lowStarReviewCount: number;
}

export interface WatchlistGame {
  slug: string;
  name: string;
  niche: string;
  relevance: string;
  notes: string;
  iosId: string;
  androidId: string;
  metaAdLibraryUrl: string;
  googleAdsTransparencyUrl: string;
  ios: WatchlistIosData | null;
  android: WatchlistAndroidData | null;
  lowStarReviews: LowStarReview[];
  summary: WatchlistSummary;
}

export interface NewAndRisingItem {
  id: string;
  name: string;
  developer: string;
  store: 'app_store' | 'google_play' | 'both';
  genre: GenreKey;
  icon: string | null;
  releaseDate: string;
  ageDays: number;
  bestRank: number;
  bestRankCountry: CountryCode;
  bestRankChart: 'top_free' | 'top_grossing' | 'notable';
  rankDelta: number | null;
  isNew: boolean;
  markets: CountryCode[];
  marketCount: number;
  averageUserRating: number | null;
  userRatingCount: number | null;
  ratingDelta: number | null;
  ratingsPerDay: number;
  installs: string | null;
  inAppProductPrice: string | null;
  version: string | null;
  currentVersionReleaseDate: string | null;
  descriptionSnippet: string | null;
  screenshots: string[];
  storeUrls: {
    appStore: string | null;
    googlePlay: string | null;
  };
  adLinks: {
    meta: string;
    google: string;
    tiktok: string;
  };
  breakoutScore: number;
}

export interface NewAndStrugglingItem {
  id: string;
  name: string;
  developer: string;
  store: 'app_store' | 'google_play';
  genre: GenreKey;
  icon: string | null;
  releaseDate: string;
  ageDays: number;
  averageUserRating: number | null;
  userRatingCount: number;
  ratingsPerDay: number;
  installs: string | null;
  inAppProductPrice: string | null;
  version: string | null;
  currentVersionReleaseDate: string | null;
  daysSinceLastUpdate: number | null;
  descriptionSnippet: string | null;
  screenshots: string[];
  screenshotCount: number;
  hasIap: boolean;
  storeUrls: {
    appStore: string | null;
    googlePlay: string | null;
  };
  adLinks: {
    meta: string;
    google: string;
    tiktok: string;
  };
  struggleSignals: string[];
}

export interface MarketPayload {
  meta: MarketMeta;
  stores: {
    appleAppStore: Record<
      CountryCode,
      Record<GenreKey, Record<IosChartKey, IosChartEntry[]>>
    >;
    googlePlay: Record<CountryCode, Record<GenreKey, GooglePlayChartEntry[]>>;
  };
  watchlist: WatchlistGame[];
  newAndRising?: NewAndRisingItem[];
  newAndStruggling?: NewAndStrugglingItem[];
}

export interface SelectedGameDetail {
  id: string;
  name: string;
  sellerName: string;
  icon: string | null;
  storeLabel: string;
  countryLabel: string;
  genreLabel: string;
  rank: number | null;
  rankDelta: RankDelta;
  averageUserRating: number | null;
  userRatingCount: number | null;
  ratingDelta: number | null;
  version: string | null;
  currentVersionReleaseDate: string | null;
  releaseNotes: string | null;
  formattedPrice: string | null;
  inAppProductPrice: string | null;
  installs: string | null;
  containsAds: boolean | null;
  screenshotUrls: string[];
  appStoreUrl: string | null;
  googlePlayUrl: string | null;
  metaAdLibraryUrl: string;
  googleAdsTransparencyUrl: string;
  // Optional dual-platform stats when from Watchlist or matched
  iosStats?: {
    version: string | null;
    rating: number | null;
    ratingCount: number | null;
    updatedAt: string | null;
  } | null;
  androidStats?: {
    version: string | null;
    rating: number | null;
    ratingCount: number | null;
    updatedAt: string | null;
    installs: string | null;
  } | null;
  niche?: string;
  notes?: string;
  // Optional New & Rising / New & Struggling fields
  releaseDate?: string | null;
  ageDays?: number | null;
  ratingsPerDay?: number | null;
  descriptionSnippet?: string | null;
  markets?: CountryCode[];
  breakoutScore?: number | null;
  struggleSignals?: string[];
  daysSinceLastUpdate?: number | null;
}

export interface CrossMarketLeader {
  key: string;
  id: string;
  store: StoreKey;
  name: string;
  sellerName: string;
  icon: string | null;
  genres: GenreKey[];
  countries: CountryCode[];
  countryRanks: Partial<Record<CountryCode, number>>;
  bestRank: number;
  avgRank: number;
  appearances: number;
  averageUserRating: number | null;
  userRatingCount: number | null;
  sampleIos?: IosChartEntry;
  sampleGp?: GooglePlayChartEntry;
  sampleCountry: CountryCode;
  sampleGenre: GenreKey;
  sampleChart?: IosChartKey;
}
