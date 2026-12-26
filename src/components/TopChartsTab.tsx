import { useMemo, useState } from 'react';
import {
  ExternalLink,
  Megaphone,
  Search,
  Sparkles,
  Star,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  CountryCode,
  GenreKey,
  GooglePlayChartEntry,
  IosChartEntry,
  IosChartKey,
  MarketPayload,
  SelectedGameDetail,
  StoreKey,
} from '../types/market';
import {
  COUNTRY_META,
  COUNTRY_ORDER,
  GENRE_META,
  GENRE_ORDER,
  findWatchlistMatch,
  formatCompactNumber,
  formatDateShort,
  formatIapPrice,
  gpEntryToDetail,
  iosEntryToDetail,
} from '../utils/marketHelpers';
import { AppIcon } from './AppIcon';
import { RankDeltaBadge, RatingDeltaPill } from './DeltaBadge';

interface TopChartsTabProps {
  data: MarketPayload;
  onSelectGame: (detail: SelectedGameDetail) => void;
}

type UnifiedChartRow = {
  store: StoreKey;
  id: string;
  rank: number;
  rankDelta: number | 'NEW' | null;
  name: string;
  sellerName: string;
  icon: string | null;
  averageUserRating: number | null;
  userRatingCount: number | null;
  ratingDelta: number | null;
  priceDisplay: string;
  priceTitle: string;
  priceSubtext: string | null;
  updatedDate: string | null;
  metaAdLibraryUrl: string;
  googleAdsTransparencyUrl: string;
  isWatchlisted: boolean;
  rawIos?: IosChartEntry;
  rawGp?: GooglePlayChartEntry;
};

export function TopChartsTab({ data, onSelectGame }: TopChartsTabProps) {
  const [store, setStore] = useState<StoreKey>('appleAppStore');
  const [iosChart, setIosChart] = useState<IosChartKey>('top_grossing');
  const [genre, setGenre] = useState<GenreKey>('puzzle');
  const [country, setCountry] = useState<CountryCode>('us');
  const [search, setSearch] = useState('');
  const [moversOnly, setMoversOnly] = useState(false);

  const rows: UnifiedChartRow[] = useMemo(() => {
    if (store === 'appleAppStore') {
      const list = data.stores.appleAppStore[country]?.[genre]?.[iosChart] || [];
      return list.map((item) => {
        const wl = findWatchlistMatch(data.watchlist, item.id, undefined);
        return {
          store: 'appleAppStore',
          id: item.id,
          rank: item.rank,
          rankDelta: item.rankDelta,
          name: item.name,
          sellerName: item.sellerName,
          icon: item.artworkUrl512,
          averageUserRating: item.averageUserRating,
          userRatingCount: item.userRatingCount,
          ratingDelta: item.ratingDelta,
          priceDisplay: formatIapPrice(
            wl?.android?.inAppProductPrice,
            item.formattedPrice || 'Free'
          ),
          priceTitle: wl?.android?.inAppProductPrice || item.formattedPrice || 'Free',
          priceSubtext: wl?.android?.inAppProductPrice ? `App: ${item.formattedPrice || 'Free'}` : null,
          updatedDate: item.currentVersionReleaseDate,
          metaAdLibraryUrl: item.metaAdLibraryUrl,
          googleAdsTransparencyUrl: item.googleAdsTransparencyUrl,
          isWatchlisted: Boolean(wl),
          rawIos: item,
        };
      });
    }

    const gpList = data.stores.googlePlay[country]?.[genre] || [];
    return gpList.map((item) => {
      const wl = findWatchlistMatch(data.watchlist, undefined, item.id);
      return {
        store: 'googlePlay',
        id: item.id,
        rank: item.rank,
        rankDelta: item.rankDelta,
        name: item.name,
        sellerName: item.sellerName,
        icon: item.icon,
        averageUserRating: item.averageUserRating,
        userRatingCount: item.userRatingCount,
        ratingDelta: item.ratingDelta,
        priceDisplay: formatIapPrice(
          item.inAppProductPrice,
          item.formattedPrice || 'Free'
        ),
        priceTitle: item.inAppProductPrice || item.formattedPrice || 'Free',
        priceSubtext: item.installs ? `${item.installs} installs` : null,
        updatedDate: item.currentVersionReleaseDate,
        metaAdLibraryUrl: item.metaAdLibraryUrl,
        googleAdsTransparencyUrl: item.googleAdsTransparencyUrl,
        isWatchlisted: Boolean(wl),
        rawGp: item,
      };
    });
  }, [data, store, iosChart, genre, country]);

  const moversCount = useMemo(
    () =>
      rows.filter(
        (r) => r.rankDelta === 'NEW' || (typeof r.rankDelta === 'number' && r.rankDelta > 0)
      ).length,
    [rows]
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (moversOnly) {
        const isMover =
          r.rankDelta === 'NEW' || (typeof r.rankDelta === 'number' && r.rankDelta > 0);
        if (!isMover) return false;
      }
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.sellerName.toLowerCase().includes(q)
      );
    });
  }, [rows, search, moversOnly]);

  const handleRowClick = (row: UnifiedChartRow) => {
    if (row.store === 'appleAppStore' && row.rawIos) {
      onSelectGame(
        iosEntryToDetail(row.rawIos, country, genre, iosChart, data.watchlist)
      );
    } else if (row.store === 'googlePlay' && row.rawGp) {
      onSelectGame(gpEntryToDetail(row.rawGp, country, genre, data.watchlist));
    }
  };

  return (
    <div className="space-y-4">
      {/* Filter Toolbar */}
      <section className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs space-y-3.5">
        {/* Row 1: Store, Chart, Genre, Country */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Store */}
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
              Store
            </span>
            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs">
              <button
                type="button"
                onClick={() => setStore('appleAppStore')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                  store === 'appleAppStore'
                    ? 'bg-white text-indigo-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                App Store
              </button>
              <button
                type="button"
                onClick={() => setStore('googlePlay')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                  store === 'googlePlay'
                    ? 'bg-white text-indigo-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Google Play
              </button>
            </div>
          </div>

          {/* Chart */}
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
              Chart
            </span>
            {store === 'appleAppStore' ? (
              <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setIosChart('top_free')}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                    iosChart === 'top_free'
                      ? 'bg-white text-indigo-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Top Free
                </button>
                <button
                  type="button"
                  onClick={() => setIosChart('top_grossing')}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                    iosChart === 'top_grossing'
                      ? 'bg-white text-indigo-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Top Grossing
                </button>
              </div>
            ) : (
              <div className="inline-flex items-center px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200/80 text-xs font-semibold text-emerald-800">
                Top Notable · {GENRE_META[genre].gpId}
              </div>
            )}
          </div>

          {/* Genre */}
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
              Genre
            </span>
            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs">
              {GENRE_ORDER.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGenre(g)}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                    genre === g
                      ? 'bg-white text-indigo-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {GENRE_META[g].label}
                </button>
              ))}
            </div>
          </div>

          {/* Country */}
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
              Country
            </span>
            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs">
              {COUNTRY_ORDER.map((cc) => (
                <button
                  key={cc}
                  type="button"
                  onClick={() => setCountry(cc)}
                  className={`px-2.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer flex items-center gap-1 ${
                    country === cc
                      ? 'bg-white text-indigo-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title={COUNTRY_META[cc].fullName}
                >
                  <span>{COUNTRY_META[cc].flag}</span>
                  <span>{COUNTRY_META[cc].label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Row 2: Search + Movers Toggle + Result Count */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search game title or publisher..."
              className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 outline-none text-xs text-slate-800 transition-all"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMoversOnly((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                moversOnly
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:text-indigo-700'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              Movers (+Δ / NEW)
              <span
                className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                  moversOnly ? 'bg-indigo-500 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {moversCount}
              </span>
            </button>

            <span className="text-xs text-slate-500 whitespace-nowrap">
              Showing <strong className="text-slate-800">{filteredRows.length}</strong> /{' '}
              {rows.length}
            </span>
          </div>
        </div>
      </section>

      {/* Main Rankings Table */}
      <section className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
        {filteredRows.length === 0 ? (
          <div className="px-6 py-14 text-center max-w-md mx-auto">
            <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
              <Sparkles className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-bold text-slate-900">
              {moversOnly && !data.meta.previousSnapshotDate
                ? 'No rank movers yet (Day 1 Snapshot)'
                : 'No matching games found'}
            </h3>
            <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
              {moversOnly && !data.meta.previousSnapshotDate
                ? 'This is the baseline snapshot. Run the pipeline again on a subsequent day to automatically compute +Δ / -Δ and NEW chart entries.'
                : 'Try adjusting your search query or disabling the Movers filter.'}
            </p>
            {(moversOnly || search) && (
              <button
                type="button"
                onClick={() => {
                  setMoversOnly(false);
                  setSearch('');
                }}
                className="mt-4 px-4 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold transition-colors cursor-pointer"
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 pl-5 pr-3 w-24">Rank</th>
                  <th className="py-3 px-3">Game &amp; Publisher</th>
                  <th className="py-3 px-3 text-right">Rating</th>
                  <th className="py-3 px-3">IAP / Price</th>
                  <th className="py-3 px-3 whitespace-nowrap">Updated</th>
                  <th className="py-3 pl-3 pr-5 text-right">Ad Intel</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredRows.map((row) => (
                  <tr
                    key={`${row.store}-${row.id}`}
                    onClick={() => handleRowClick(row)}
                    className="hover:bg-indigo-50/35 transition-colors cursor-pointer group"
                  >
                    <td className="py-3 pl-5 pr-3 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-6 text-right font-bold text-sm ${
                            row.rank <= 3 ? 'text-indigo-600' : 'text-slate-700'
                          }`}
                        >
                          #{row.rank}
                        </span>
                        <RankDeltaBadge delta={row.rankDelta} />
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      <div className="flex items-center gap-3 min-w-[220px]">
                        <AppIcon src={row.icon} name={row.name} size="md" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-slate-900 group-hover:text-indigo-700 truncate max-w-[250px]">
                              {row.name}
                            </span>
                            {row.isWatchlisted && (
                              <span
                                className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200/70 shrink-0"
                                title="Tracked in Competitor Watchlist"
                              >
                                Watchlist
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 truncate max-w-[260px]">
                            {row.sellerName}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1 font-semibold text-slate-900 text-xs">
                        <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                        {row.averageUserRating !== null
                          ? row.averageUserRating.toFixed(2)
                          : '—'}
                      </div>
                      <div className="flex items-center justify-end gap-1 text-[11px] text-slate-500 mt-0.5">
                        <span>{formatCompactNumber(row.userRatingCount)}</span>
                        <RatingDeltaPill delta={row.ratingDelta} />
                      </div>
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap">
                      <div
                        className="text-xs font-semibold text-slate-800 max-w-[190px] truncate"
                        title={row.priceTitle}
                      >
                        {row.priceDisplay}
                      </div>
                      {row.priceSubtext && (
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {row.priceSubtext}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap text-xs text-slate-600">
                      {formatDateShort(row.updatedDate)}
                    </td>

                    <td
                      className="py-3 pl-3 pr-5 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        <a
                          href={row.metaAdLibraryUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200/60 transition-colors"
                          title={`Search "${row.name}" on Meta Ad Library`}
                        >
                          <Megaphone className="w-3 h-3" />
                          Meta Ads
                        </a>
                        <a
                          href={row.googleAdsTransparencyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200 transition-colors"
                          title={`Search "${row.name}" on Google Ads Transparency`}
                        >
                          <ExternalLink className="w-3 h-3" />
                          Google Ads
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
