import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  BarChart2,
  CalendarClock,
  Eye,
  Flame,
  Globe2,
  Megaphone,
  PlayCircle,
  Search,
  Sparkles,
  Star,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import type {
  CountryCode,
  GenreKey,
  MarketPayload,
  NewAndRisingItem,
  SelectedGameDetail,
} from '../types/market';
import {
  COUNTRY_META,
  COUNTRY_ORDER,
  GENRE_META,
  GENRE_ORDER,
  buildAppMagicUrl,
  formatCompactNumber,
  formatIapPrice,
  newAndRisingToDetail,
} from '../utils/marketHelpers';
import { AppIcon } from './AppIcon';
import { RankDeltaBadge } from './DeltaBadge';

interface NewAndRisingTabProps {
  data: MarketPayload;
  onSelectGame: (detail: SelectedGameDetail) => void;
}

type AgeWindow = 30 | 90 | 180;
type SortKey = 'breakout' | 'newest' | 'velocity' | 'rank';

function ChartBadgeText(item: NewAndRisingItem): string {
  const cc = COUNTRY_META[item.bestRankCountry]?.label || item.bestRankCountry.toUpperCase();
  const chart =
    item.bestRankChart === 'top_grossing'
      ? 'Top Grossing'
      : item.bestRankChart === 'top_free'
        ? 'Top Free'
        : 'Notable';
  return `#${item.bestRank} ${cc} ${chart}`;
}

function StorePillLabel(store: NewAndRisingItem['store']): string {
  if (store === 'both') return 'iOS + Android';
  return store === 'app_store' ? 'iOS' : 'Android';
}

function PreviewScreenshot({
  url,
  alt,
  onClick,
}: {
  url: string;
  alt: string;
  onClick: () => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setFailed(false);
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [url]);

  if (failed) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full aspect-[9/16] rounded-lg overflow-hidden bg-slate-100 border border-slate-200/80 flex items-center justify-center text-[10px] text-slate-400 cursor-pointer"
      >
        Preview
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full aspect-[9/16] rounded-lg overflow-hidden relative bg-slate-100 border border-slate-200/80 hover:border-indigo-400 transition-colors group cursor-pointer"
      title="Click to inspect full game details & screenshots"
    >
      {!loaded && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-slate-200/80 animate-pulse"
        />
      )}
      <img
        ref={imgRef}
        src={url}
        alt={alt}
        loading="lazy"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover group-hover:scale-[1.03] transition-all duration-300 ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </button>
  );
}

export function NewAndRisingTab({ data, onSelectGame }: NewAndRisingTabProps) {
  const items = data.newAndRising || [];

  const [ageWindow, setAgeWindow] = useState<AgeWindow>(90);
  const [genre, setGenre] = useState<'all' | GenreKey>('all');
  const [country, setCountry] = useState<'all' | CountryCode>('all');
  const [search, setSearch] = useState('');
  const [moversOnly, setMoversOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>('breakout');

  const count30 = useMemo(() => items.filter((x) => x.ageDays <= 30).length, [items]);
  const count90 = useMemo(() => items.filter((x) => x.ageDays <= 90).length, [items]);
  const count180 = items.length;

  const fastestGame = useMemo(() => {
    if (items.length === 0) return null;
    return items.reduce((best, cur) =>
      cur.ratingsPerDay > best.ratingsPerDay ? cur : best
    );
  }, [items]);

  const moversCount = useMemo(
    () =>
      items.filter(
        (x) =>
          x.ageDays <= ageWindow &&
          (x.isNew || (x.rankDelta !== null && x.rankDelta > 0))
      ).length,
    [items, ageWindow]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((item) => {
      if (item.ageDays > ageWindow) return false;
      if (genre !== 'all' && item.genre !== genre) return false;
      if (country !== 'all' && !item.markets.includes(country)) return false;
      if (moversOnly) {
        const isMover = item.isNew || (item.rankDelta !== null && item.rankDelta > 0);
        if (!isMover) return false;
      }
      if (q) {
        const hay = `${item.name} ${item.developer} ${item.descriptionSnippet || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'newest') {
        if (a.ageDays !== b.ageDays) return a.ageDays - b.ageDays;
        return b.breakoutScore - a.breakoutScore;
      }
      if (sortBy === 'velocity') {
        if (b.ratingsPerDay !== a.ratingsPerDay) return b.ratingsPerDay - a.ratingsPerDay;
        return b.breakoutScore - a.breakoutScore;
      }
      if (sortBy === 'rank') {
        if (a.bestRank !== b.bestRank) return a.bestRank - b.bestRank;
        return b.ratingsPerDay - a.ratingsPerDay;
      }
      // default: breakout score
      if (b.breakoutScore !== a.breakoutScore) return b.breakoutScore - a.breakoutScore;
      return b.ratingsPerDay - a.ratingsPerDay;
    });

    return sorted;
  }, [items, ageWindow, genre, country, search, moversOnly, sortBy]);

  if (items.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/80 p-12 text-center shadow-2xs">
        <Flame className="w-8 h-8 text-slate-300 mx-auto mb-3" />
        <h2 className="text-base font-bold text-slate-900">
          No New &amp; Rising breakout data in this snapshot
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Run the updated market scraper to populate games launched within 180 days.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 4 Compact KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => setAgeWindow(30)}
          className={`text-left bg-white rounded-2xl border p-4 shadow-2xs transition-colors cursor-pointer ${
            ageWindow === 30
              ? 'border-rose-300 ring-2 ring-rose-100'
              : 'border-slate-200/80 hover:border-rose-200'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Fresh · ≤ 30 Days
            </span>
            <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <Flame className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-slate-900">{count30} Games</div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Brand-new launches already in Top 100
          </p>
        </button>

        <button
          type="button"
          onClick={() => setAgeWindow(90)}
          className={`text-left bg-white rounded-2xl border p-4 shadow-2xs transition-colors cursor-pointer ${
            ageWindow === 90
              ? 'border-indigo-300 ring-2 ring-indigo-100'
              : 'border-slate-200/80 hover:border-indigo-200'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Rising · ≤ 90 Days
            </span>
            <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <CalendarClock className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-slate-900">{count90} Games</div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Past-quarter breakout candidates
          </p>
        </button>

        <button
          type="button"
          onClick={() => setAgeWindow(180)}
          className={`text-left bg-white rounded-2xl border p-4 shadow-2xs transition-colors cursor-pointer ${
            ageWindow === 180
              ? 'border-sky-300 ring-2 ring-sky-100'
              : 'border-slate-200/80 hover:border-sky-200'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              All New · ≤ 180 Days
            </span>
            <div className="w-8 h-8 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
              <Globe2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-slate-900">{count180} Games</div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Top 60 deduplicated across 5 markets
          </p>
        </button>

        {fastestGame && (
          <button
            type="button"
            onClick={() => onSelectGame(newAndRisingToDetail(fastestGame))}
            className="text-left bg-white rounded-2xl border border-slate-200/80 hover:border-amber-300 p-4 shadow-2xs transition-colors cursor-pointer group"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Peak Velocity
              </span>
              <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <Zap className="w-4 h-4" />
              </div>
            </div>
            <div className="text-xl font-extrabold text-slate-900 leading-tight">
              {fastestGame.ratingsPerDay.toLocaleString('en-US', {
                maximumFractionDigits: 1,
              })}{' '}
              <span className="text-xs font-semibold text-amber-600">/day</span>
            </div>
            <p className="text-[11px] text-slate-600 group-hover:text-indigo-700 font-medium mt-1 truncate">
              {fastestGame.name} · {fastestGame.ageDays}d old
            </p>
          </button>
        )}
      </section>

      {/* Filter & Sort Toolbar */}
      <section className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs space-y-3.5">
        <div className="flex flex-wrap items-center gap-3">
          {/* Age Window */}
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
              Launch Age
            </span>
            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs">
              {(
                [
                  { days: 30 as AgeWindow, label: '≤ 30d', count: count30 },
                  { days: 90 as AgeWindow, label: '≤ 90d', count: count90 },
                  { days: 180 as AgeWindow, label: '≤ 180d', count: count180 },
                ]
              ).map((opt) => (
                <button
                  key={opt.days}
                  type="button"
                  onClick={() => setAgeWindow(opt.days)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                    ageWindow === opt.days
                      ? 'bg-white text-indigo-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>{opt.label}</span>
                  <span
                    className={`text-[10px] px-1 rounded ${
                      ageWindow === opt.days
                        ? 'bg-indigo-50 text-indigo-700'
                        : 'text-slate-400'
                    }`}
                  >
                    {opt.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Genre */}
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
              Genre
            </span>
            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs">
              <button
                type="button"
                onClick={() => setGenre('all')}
                className={`px-2.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                  genre === 'all'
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
                  onClick={() => setGenre(g)}
                  className={`px-2.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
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
              Market
            </span>
            <div className="inline-flex flex-wrap rounded-xl bg-slate-100 p-1 text-xs">
              <button
                type="button"
                onClick={() => setCountry('all')}
                className={`px-2.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                  country === 'all'
                    ? 'bg-white text-indigo-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All
              </button>
              {COUNTRY_ORDER.map((cc) => (
                <button
                  key={cc}
                  type="button"
                  onClick={() => setCountry(cc)}
                  className={`px-2 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer flex items-center gap-1 ${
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

        {/* Row 2: Search + Movers Toggle + Sort Dropdown */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-2.5 border-t border-slate-100">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search game, studio, or mechanic (e.g. sort, tidy, word, physics)..."
              className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 outline-none text-xs text-slate-800"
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

          <div className="flex flex-wrap items-center gap-2.5">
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

            <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50/70 text-xs">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <label htmlFor="nar-sort" className="sr-only">
                Sort by
              </label>
              <select
                id="nar-sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                className="bg-transparent text-xs font-semibold text-slate-700 outline-none cursor-pointer pr-1"
              >
                <option value="breakout">Breakout Score</option>
                <option value="newest">Newest (Youngest First)</option>
                <option value="velocity">Ratings / Day</option>
                <option value="rank">Best Rank</option>
              </select>
            </div>

            <span className="text-xs text-slate-500 whitespace-nowrap">
              <strong className="text-slate-800">{filteredItems.length}</strong> games
            </span>
          </div>
        </div>
      </section>

      {/* Cards Grid (2 Columns Desktop, 1 Column Mobile) */}
      {filteredItems.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 px-6 py-14 text-center shadow-2xs">
          <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
            <Sparkles className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-slate-900">
            {moversOnly && moversCount === 0
              ? 'No New & Rising movers yet (Baseline Snapshot)'
              : 'No new games match your filters'}
          </h3>
          <p className="text-xs text-slate-500 mt-1.5 max-w-md mx-auto leading-relaxed">
            {moversOnly && moversCount === 0
              ? 'Daily rank movements (+Δ / NEW) for New & Rising activate automatically on the next scheduled snapshot.'
              : 'Try expanding the launch age window to ≤ 180d or clearing your search / market filter.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setAgeWindow(180);
              setGenre('all');
              setCountry('all');
              setSearch('');
              setMoversOnly(false);
            }}
            className="mt-4 px-4 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold transition-colors cursor-pointer"
          >
            Reset all filters
          </button>
        </div>
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredItems.map((item) => {
            const isFresh = item.ageDays <= 30;
            const iapDisplay = formatIapPrice(item.inAppProductPrice, 'Free');
            const iapTitle = item.inAppProductPrice || 'Free';
            const detail = newAndRisingToDetail(item);
            const screenshots = (item.screenshots || []).slice(0, 4);
            const rankDeltaVal = item.isNew ? 'NEW' : item.rankDelta;

            return (
              <article
                key={`${item.store}-${item.id}`}
                className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs hover:border-indigo-200 transition-colors overflow-hidden flex flex-col"
              >
                {/* Card Header */}
                <div className="p-4 sm:p-5 pb-3.5 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onSelectGame(detail)}
                      className="cursor-pointer shrink-0"
                    >
                      <AppIcon src={item.icon} name={item.name} size="md" />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectGame(detail)}
                          className="text-sm font-bold text-slate-900 hover:text-indigo-700 text-left truncate max-w-[240px] cursor-pointer"
                          title={item.name}
                        >
                          {item.name}
                        </button>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border shrink-0 ${
                            isFresh
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : item.ageDays <= 90
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200/80'
                                : 'bg-slate-100 text-slate-600 border-slate-200/80'
                          }`}
                          title={`Released ${item.releaseDate}`}
                        >
                          {isFresh && <Flame className="w-2.5 h-2.5" />}
                          {isFresh ? `Fresh · ${item.ageDays}d old` : `${item.ageDays}d old`}
                        </span>
                      </div>

                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {item.developer}
                      </p>

                      {/* Rank & Category Pills */}
                      <div className="flex flex-wrap items-center gap-1.5 mt-2">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-100">
                          {ChartBadgeText(item)}
                        </span>
                        {rankDeltaVal !== null && <RankDeltaBadge delta={rankDeltaVal} />}
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-600">
                          {GENRE_META[item.genre].label}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                            item.store === 'both'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                              : item.store === 'app_store'
                                ? 'bg-slate-900 text-white'
                                : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {StorePillLabel(item.store)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Breakout Score pill */}
                  <div
                    className="shrink-0 text-right hidden sm:block"
                    title="Breakout Score combines Top 100 rank, rating velocity/day, multi-market reach, and launch freshness"
                  >
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Score
                    </div>
                    <div className="text-sm font-extrabold text-indigo-700">
                      {item.breakoutScore.toFixed(1)}
                    </div>
                  </div>
                </div>

                {/* Velocity & Traction Metrics Row */}
                <div className="mx-4 sm:mx-5 px-3 py-2.5 rounded-xl bg-slate-50/90 border border-slate-200/70 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Ratings / Day
                    </div>
                    <div className="inline-flex items-center gap-1 font-extrabold text-amber-700 mt-0.5">
                      <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span>
                        {item.ratingsPerDay.toLocaleString('en-US', {
                          maximumFractionDigits: 1,
                        })}
                      </span>
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Rating
                    </div>
                    <div className="inline-flex items-center gap-1 font-bold text-slate-900 mt-0.5">
                      <Star className="w-3 h-3 text-amber-500 fill-amber-400 shrink-0" />
                      <span>
                        {item.averageUserRating !== null
                          ? item.averageUserRating.toFixed(2)
                          : '—'}
                      </span>
                      <span className="text-[11px] font-normal text-slate-500">
                        ({formatCompactNumber(item.userRatingCount)})
                      </span>
                    </div>
                  </div>

                  <div
                    title={`Charting in: ${item.markets
                      .map((cc) => COUNTRY_META[cc].label)
                      .join(', ')}`}
                  >
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Reach
                    </div>
                    <div className="font-bold text-slate-800 mt-0.5">
                      {item.marketCount}/5 Mkts
                    </div>
                  </div>

                  <div title={iapTitle}>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      {item.installs ? 'IAP / Installs' : 'IAP / Price'}
                    </div>
                    <div className="font-semibold text-emerald-700 truncate mt-0.5">
                      {iapDisplay}
                    </div>
                  </div>
                </div>

                {/* Inline 3-4 Screenshot Previews (Visual Core Mechanic / Art Scan) */}
                {screenshots.length > 0 && (
                  <div className="px-4 sm:px-5 pt-3.5">
                    <div
                      className={`grid gap-2 ${
                        screenshots.length <= 3 ? 'grid-cols-3' : 'grid-cols-4'
                      }`}
                    >
                      {screenshots.map((url, idx) => (
                        <PreviewScreenshot
                          key={`${item.id}-shot-${idx}`}
                          url={url}
                          alt={`${item.name} preview ${idx + 1}`}
                          onClick={() => onSelectGame(detail)}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {/* Short Description Snippet */}
                <div className="px-4 sm:px-5 py-3 flex-1">
                  <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                    {item.descriptionSnippet || 'No store description snippet available.'}
                  </p>
                </div>

                {/* Action Footer (5 Buttons) */}
                <div className="px-4 sm:px-5 py-3 bg-slate-50/70 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSelectGame(detail)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-indigo-600 text-white hover:bg-indigo-700 transition-colors cursor-pointer shadow-2xs"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Inspect
                  </button>

                  <a
                    href={buildAppMagicUrl(item.name)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-violet-50 text-violet-700 hover:bg-violet-100 border border-violet-200/70 transition-colors"
                    title={`Search "${item.name}" on AppMagic Free`}
                  >
                    <BarChart2 className="w-3 h-3" />
                    AppMagic
                  </a>

                  <a
                    href={item.adLinks.meta}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200/70 transition-colors"
                    title={`Check "${item.name}" on Meta Ad Library`}
                  >
                    <Megaphone className="w-3 h-3" />
                    Meta Ads
                  </a>

                  <a
                    href={item.adLinks.tiktok}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200/70 transition-colors"
                    title={`Check "${item.name}" on TikTok Ad Library`}
                  >
                    <PlayCircle className="w-3 h-3" />
                    TikTok Ads
                  </a>

                  <a
                    href={item.adLinks.google}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white text-slate-700 hover:bg-slate-100 border border-slate-200 transition-colors"
                    title={`Check "${item.name}" on Google Ads Transparency`}
                  >
                    <Search className="w-3 h-3" />
                    Google Ads
                  </a>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
