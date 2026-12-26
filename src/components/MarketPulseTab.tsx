import { useMemo, useState } from 'react';
import {
  BarChart3,
  Clock,
  Crown,
  Globe2,
  MessageSquareWarning,
  ShieldCheck,
  Star,
  Trophy,
} from 'lucide-react';
import type {
  CountryCode,
  CrossMarketLeader,
  GenreKey,
  MarketPayload,
  SelectedGameDetail,
} from '../types/market';
import {
  COUNTRY_META,
  COUNTRY_ORDER,
  GENRE_META,
  GENRE_ORDER,
  computeCrossMarketLeaders,
  formatCompactNumber,
  formatDateShort,
  formatIapPrice,
  formatReleaseNotes,
  getLatestWatchlistDateIso,
  getLatestWatchlistTimestamp,
  gpEntryToDetail,
  iosEntryToDetail,
  watchlistToDetail,
} from '../utils/marketHelpers';
import { AppIcon } from './AppIcon';
import { RankDeltaBadge } from './DeltaBadge';

interface MarketPulseTabProps {
  data: MarketPayload;
  onSelectGame: (detail: SelectedGameDetail) => void;
  onNavigateTab: (tab: 'charts' | 'watchlist') => void;
}

const GROSSING_COUNTRIES: CountryCode[] = ['us', 'jp', 'kr'];

export function MarketPulseTab({
  data,
  onSelectGame,
  onNavigateTab,
}: MarketPulseTabProps) {
  const [leaderStore, setLeaderStore] = useState<'all' | 'appleAppStore' | 'googlePlay'>('all');
  const [leaderGenre, setLeaderGenre] = useState<'all' | GenreKey>('all');

  const totalEntries =
    data.meta.stats.appleAppStore.totalEntries + data.meta.stats.googlePlay.totalEntries;

  const crossMarketLeaders = useMemo(
    () => computeCrossMarketLeaders(data, leaderStore, leaderGenre).slice(0, 12),
    [data, leaderStore, leaderGenre]
  );

  const recentWatchlist = useMemo(() => {
    return [...data.watchlist].sort(
      (a, b) => getLatestWatchlistTimestamp(b) - getLatestWatchlistTimestamp(a)
    );
  }, [data.watchlist]);

  const handleOpenLeader = (leader: CrossMarketLeader) => {
    if (leader.store === 'appleAppStore' && leader.sampleIos) {
      onSelectGame(
        iosEntryToDetail(
          leader.sampleIos,
          leader.sampleCountry,
          leader.sampleGenre,
          leader.sampleChart || 'top_free',
          data.watchlist
        )
      );
    } else if (leader.store === 'googlePlay' && leader.sampleGp) {
      onSelectGame(
        gpEntryToDetail(
          leader.sampleGp,
          leader.sampleCountry,
          leader.sampleGenre,
          data.watchlist
        )
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* 4 KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs hover:border-indigo-200 transition-colors">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Chart Entries
            </span>
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <BarChart3 className="w-4.5 h-4.5" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-slate-900 tracking-tight">
            {totalEntries.toLocaleString('en-US')}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {data.meta.stats.appleAppStore.totalEntries} App Store ·{' '}
            {data.meta.stats.googlePlay.totalEntries} Google Play
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs hover:border-indigo-200 transition-colors">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Markets Tracked
            </span>
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <Globe2 className="w-4.5 h-4.5" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-slate-900 tracking-tight">
            {data.meta.countries.length} Markets
          </div>
          <p className="text-xs text-slate-500 mt-1">
            US · UK · JP · KR · VN (Puzzle / Board / Word)
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigateTab('watchlist')}
          className="text-left bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs hover:border-indigo-300 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Watchlist Competitors
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <ShieldCheck className="w-4.5 h-4.5" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-slate-900 tracking-tight">
            {data.meta.stats.watchlist.total} Games
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {data.meta.stats.watchlist.completeWithReviews}/{data.meta.stats.watchlist.total}{' '}
            complete dual-store profiles
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('watchlist')}
          className="text-left bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs hover:border-rose-300 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Pain-Point Reviews
            </span>
            <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <MessageSquareWarning className="w-4.5 h-4.5" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-slate-900 tracking-tight">
            {data.meta.stats.watchlist.totalLowStarReviews} Reviews
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Newest 1★ &amp; 2★ competitor complaints
          </p>
        </button>
      </section>

      {/* Cross-Market Leaders */}
      <section className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Trophy className="w-4.5 h-4.5 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900">
                Cross-Market Leaders (5-Country Reach)
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Puzzle, Board &amp; Word titles charting simultaneously across US, UK, JP, KR &amp; VN — click any row to inspect.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Store quick toggle */}
            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-xs">
              {(
                [
                  { id: 'all', label: 'All Stores' },
                  { id: 'appleAppStore', label: 'App Store' },
                  { id: 'googlePlay', label: 'Google Play' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLeaderStore(opt.id)}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                    leaderStore === opt.id
                      ? 'bg-white text-indigo-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Genre quick toggle */}
            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setLeaderGenre('all')}
                className={`px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                  leaderGenre === 'all'
                    ? 'bg-white text-indigo-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All
              </button>
              {GENRE_ORDER.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setLeaderGenre(g)}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                    leaderGenre === g
                      ? 'bg-white text-indigo-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {GENRE_META[g].label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 pl-6 pr-3 w-10">#</th>
                <th className="py-3 px-3">Game &amp; Publisher</th>
                <th className="py-3 px-3">Store / Genre</th>
                <th className="py-3 px-3">Markets Reached</th>
                <th className="py-3 px-3 text-right">Best / Avg Rank</th>
                <th className="py-3 pl-3 pr-6 text-right">Rating</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {crossMarketLeaders.map((item, idx) => (
                <tr
                  key={item.key}
                  onClick={() => handleOpenLeader(item)}
                  className="hover:bg-indigo-50/35 transition-colors cursor-pointer group"
                >
                  <td className="py-3 pl-6 pr-3 text-xs font-bold text-slate-400">
                    {idx + 1}
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex items-center gap-3 min-w-[200px]">
                      <AppIcon src={item.icon} name={item.name} size="sm" />
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 group-hover:text-indigo-700 truncate max-w-[260px]">
                          {item.name}
                        </div>
                        <div className="text-xs text-slate-500 truncate max-w-[260px]">
                          {item.sellerName}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                          item.store === 'appleAppStore'
                            ? 'bg-slate-900 text-white'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                        }`}
                      >
                        {item.store === 'appleAppStore' ? 'iOS' : 'Android'}
                      </span>
                      {item.genres.map((g) => (
                        <span
                          key={g}
                          className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-600"
                        >
                          {GENRE_META[g].label}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-100 mr-1">
                        {item.countries.length}/5
                      </span>
                      {COUNTRY_ORDER.map((cc) => {
                        const r = item.countryRanks[cc];
                        if (r === undefined) return null;
                        return (
                          <span
                            key={cc}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700"
                            title={`${COUNTRY_META[cc].fullName}: Best rank #${r}`}
                          >
                            {COUNTRY_META[cc].label}
                            <span className="text-indigo-600 font-semibold">#{r}</span>
                          </span>
                        );
                      })}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right whitespace-nowrap">
                    <span className="font-bold text-slate-900">#{item.bestRank}</span>
                    <span className="text-xs text-slate-400 ml-1.5">avg #{item.avgRank}</span>
                  </td>
                  <td className="py-3 pl-3 pr-6 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1 text-xs font-semibold text-slate-800">
                      <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                      {item.averageUserRating !== null ? item.averageUserRating.toFixed(2) : '—'}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {formatCompactNumber(item.userRatingCount)}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Top Grossing Puzzle (US / JP / KR) */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Crown className="w-4.5 h-4.5 text-amber-500" />
              <h2 className="text-base font-bold text-slate-900">
                Top Grossing Puzzle — US / JP / KR (App Store Top 10)
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Highest-monetizing Puzzle titles in the three largest Tier-1 mobile gaming markets.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('charts')}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer self-start sm:self-auto"
          >
            Explore all 5 markets →
          </button>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
          {GROSSING_COUNTRIES.map((cc) => {
            const top10 = (
              data.stores.appleAppStore[cc]?.puzzle?.top_grossing || []
            ).slice(0, 10);
            return (
              <div
                key={cc}
                className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden flex flex-col"
              >
                <div className="px-4 py-3 bg-slate-50/80 border-b border-slate-100 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-base">{COUNTRY_META[cc].flag}</span>
                    <span className="text-sm font-bold text-slate-900">
                      {COUNTRY_META[cc].label} · {COUNTRY_META[cc].fullName}
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">
                    Top Grossing
                  </span>
                </div>

                <div className="divide-y divide-slate-100">
                  {top10.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() =>
                        onSelectGame(
                          iosEntryToDetail(entry, cc, 'puzzle', 'top_grossing', data.watchlist)
                        )
                      }
                      className="w-full px-4 py-2.5 flex items-center gap-3 hover:bg-indigo-50/40 transition-colors text-left cursor-pointer group"
                    >
                      <div className="w-6 text-center shrink-0">
                        <span
                          className={`text-xs font-bold ${
                            entry.rank <= 3 ? 'text-indigo-600' : 'text-slate-400'
                          }`}
                        >
                          {entry.rank}
                        </span>
                      </div>
                      <AppIcon src={entry.artworkUrl512} name={entry.name} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-slate-900 group-hover:text-indigo-700 truncate">
                            {entry.name}
                          </span>
                          {entry.rankDelta !== null && (
                            <RankDeltaBadge delta={entry.rankDelta} />
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {entry.sellerName}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="flex items-center justify-end gap-1 text-[11px] font-semibold text-slate-700">
                          <Star className="w-3 h-3 text-amber-500 fill-amber-400" />
                          {entry.averageUserRating !== null
                            ? entry.averageUserRating.toFixed(2)
                            : '—'}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {formatCompactNumber(entry.userRatingCount)}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Recent Watchlist Updates */}
      <section className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Clock className="w-4.5 h-4.5 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900">
                Recent Watchlist Updates
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Tracked PeekaBridge-adjacent competitors sorted by most recent store release.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('watchlist')}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer shrink-0"
          >
            Open Watchlist &amp; Reviews →
          </button>
        </div>

        <div className="divide-y divide-slate-100">
          {recentWatchlist.map((game) => {
            const latestIso = getLatestWatchlistDateIso(game);
            return (
              <button
                key={game.slug}
                type="button"
                onClick={() => onSelectGame(watchlistToDetail(game))}
                className="w-full px-6 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-indigo-50/35 transition-colors text-left cursor-pointer group"
              >
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  <AppIcon
                    src={game.ios?.artworkUrl512 || game.android?.icon}
                    name={game.name}
                    size="md"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 group-hover:text-indigo-700">
                        {game.name}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-600">
                        {game.niche}
                      </span>
                      {game.summary.latestVersion && (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-indigo-50 text-indigo-700">
                          v{game.summary.latestVersion}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1 line-clamp-1">
                      {formatReleaseNotes(game.summary.releaseNotes, true) || game.notes}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 md:gap-6 shrink-0 pl-14 md:pl-0 text-xs">
                  <div className="text-left md:text-right">
                    <div className="text-[11px] text-slate-400">iOS / Android</div>
                    <div className="font-semibold text-slate-800">
                      ★ {game.summary.iosRating?.toFixed(2) ?? '—'} /{' '}
                      {game.summary.androidRating?.toFixed(2) ?? '—'}
                    </div>
                  </div>
                  <div className="text-left md:text-right min-w-[115px]">
                    <div className="text-[11px] text-slate-400">IAP Range</div>
                    <div
                      className="font-medium text-slate-700 truncate max-w-[155px]"
                      title={game.summary.inAppProductPrice || 'Free'}
                    >
                      {formatIapPrice(game.summary.inAppProductPrice)}
                    </div>
                  </div>
                  <div className="text-left md:text-right min-w-[95px]">
                    <div className="text-[11px] text-slate-400">Updated</div>
                    <div className="font-semibold text-slate-900">
                      {formatDateShort(latestIso)}
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
