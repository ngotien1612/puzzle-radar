import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  BarChart2,
  CalendarClock,
  Clock,
  Eye,
  Flame,
  Globe2,
  Megaphone,
  PlayCircle,
  Scale,
  Search,
  Sparkles,
  Star,
  TrendingDown,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import type {
  CountryCode,
  GenreKey,
  MarketPayload,
  NewAndRisingItem,
  NewAndStrugglingItem,
  SelectedGameDetail,
} from '../types/market';
import {
  COUNTRY_META,
  COUNTRY_ORDER,
  GENRE_META,
  GENRE_ORDER,
  buildAppMagicUrl,
  formatCompactNumber,
  formatDateShort,
  formatIapPrice,
  newAndRisingToDetail,
  newAndStrugglingToDetail,
} from '../utils/marketHelpers';
import { AppIcon } from './AppIcon';
import { RankDeltaBadge } from './DeltaBadge';

interface NewAndRisingTabProps {
  data: MarketPayload;
  onSelectGame: (detail: SelectedGameDetail) => void;
}

type CohortMode = 'winners' | 'struggling';
type AgeWindow = 30 | 90 | 180;
type SortKey = 'breakout' | 'newest' | 'velocity' | 'rank';
type StrugglingStoreFilter = 'all' | 'app_store' | 'google_play';
type StruggleSignalFilter = 'all' | 'low_rating' | 'zero_ratings' | 'no_update' | 'no_iap';
type StrugglingSortKey = 'newest' | 'lowest_rating' | 'stale_update';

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

function computeDaysBetween(isoDate: string | null | undefined, snapshotDate: string): number | null {
  if (!isoDate) return null;
  const a = new Date(isoDate.slice(0, 10)).getTime();
  const b = new Date(snapshotDate.slice(0, 10)).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((acc, v) => acc + v, 0) / values.length;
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
  const strugglingItems = data.newAndStruggling || [];
  const snapshotDate = data.meta.snapshotDate;

  const [mode, setMode] = useState<CohortMode>('winners');

  // Winners filters
  const [ageWindow, setAgeWindow] = useState<AgeWindow>(90);
  const [genre, setGenre] = useState<'all' | GenreKey>('all');
  const [country, setCountry] = useState<'all' | CountryCode>('all');
  const [search, setSearch] = useState('');
  const [moversOnly, setMoversOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>('breakout');

  // Struggling filters
  const [sAgeWindow, setSAgeWindow] = useState<AgeWindow>(180);
  const [sGenre, setSGenre] = useState<'all' | GenreKey>('all');
  const [sStore, setSStore] = useState<StrugglingStoreFilter>('all');
  const [sSignal, setSSignal] = useState<StruggleSignalFilter>('all');
  const [sSearch, setSSearch] = useState('');
  const [sSortBy, setSSortBy] = useState<StrugglingSortKey>('newest');

  // Winners vs. Flops live benchmark metrics
  const benchmark = useMemo(() => {
    const wRpdVals = items.map((x) => x.ratingsPerDay);
    const fRpdVals = strugglingItems.map((x) => x.ratingsPerDay);

    const wRatings = items
      .map((x) => x.averageUserRating)
      .filter((r): r is number => r !== null && r > 0);
    const fRatings = strugglingItems
      .map((x) => x.averageUserRating)
      .filter((r): r is number => r !== null && r > 0);

    const wIapPct =
      items.length > 0
        ? (items.filter((x) => Boolean(x.inAppProductPrice)).length / items.length) * 100
        : 0;
    const fIapPct =
      strugglingItems.length > 0
        ? (strugglingItems.filter((x) => x.hasIap || Boolean(x.inAppProductPrice)).length /
            strugglingItems.length) *
          100
        : 0;

    const wUpdateDays: number[] = [];
    let wUpdatedAfterLaunch = 0;
    for (const x of items) {
      const updIso = x.currentVersionReleaseDate?.slice(0, 10);
      if (updIso && x.releaseDate && updIso > x.releaseDate) {
        wUpdatedAfterLaunch += 1;
      }
      const d = computeDaysBetween(x.currentVersionReleaseDate, snapshotDate);
      if (d !== null) wUpdateDays.push(d);
    }

    const fUpdateDays: number[] = [];
    let fUpdatedAfterLaunch = 0;
    for (const x of strugglingItems) {
      const updIso = x.currentVersionReleaseDate?.slice(0, 10);
      if (updIso && x.releaseDate && updIso > x.releaseDate) {
        fUpdatedAfterLaunch += 1;
      }
      const d =
        x.daysSinceLastUpdate !== null
          ? x.daysSinceLastUpdate
          : computeDaysBetween(x.currentVersionReleaseDate, snapshotDate);
      if (d !== null) fUpdateDays.push(d);
    }

    return {
      winners: {
        count: items.length,
        medianRpd: median(wRpdVals),
        avgRpd: average(wRpdVals),
        avgRating: wRatings.length > 0 ? average(wRatings) : null,
        ratedCount: wRatings.length,
        iapPct: wIapPct,
        updatedPct: items.length > 0 ? (wUpdatedAfterLaunch / items.length) * 100 : 0,
        avgDaysSinceUpdate: wUpdateDays.length > 0 ? average(wUpdateDays) : null,
      },
      flops: {
        count: strugglingItems.length,
        medianRpd: median(fRpdVals),
        avgRpd: average(fRpdVals),
        avgRating: fRatings.length > 0 ? average(fRatings) : null,
        ratedCount: fRatings.length,
        iapPct: fIapPct,
        updatedPct:
          strugglingItems.length > 0 ? (fUpdatedAfterLaunch / strugglingItems.length) * 100 : 0,
        avgDaysSinceUpdate: fUpdateDays.length > 0 ? average(fUpdateDays) : null,
      },
    };
  }, [items, strugglingItems, snapshotDate]);

  // Winners derived state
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

  const filteredWinners = useMemo(() => {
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
      if (b.breakoutScore !== a.breakoutScore) return b.breakoutScore - a.breakoutScore;
      return b.ratingsPerDay - a.ratingsPerDay;
    });

    return sorted;
  }, [items, ageWindow, genre, country, search, moversOnly, sortBy]);

  // Struggling derived state
  const sCount30 = useMemo(
    () => strugglingItems.filter((x) => x.ageDays <= 30).length,
    [strugglingItems]
  );
  const sCount90 = useMemo(
    () => strugglingItems.filter((x) => x.ageDays <= 90).length,
    [strugglingItems]
  );
  const sCount180 = strugglingItems.length;

  const filteredStruggling = useMemo(() => {
    const q = sSearch.trim().toLowerCase();
    const list = strugglingItems.filter((item) => {
      if (item.ageDays > sAgeWindow) return false;
      if (sGenre !== 'all' && item.genre !== sGenre) return false;
      if (sStore !== 'all' && item.store !== sStore) return false;
      if (sSignal === 'low_rating') {
        if (item.averageUserRating === null || item.averageUserRating <= 0 || item.averageUserRating >= 3.8)
          return false;
      } else if (sSignal === 'zero_ratings') {
        if (item.userRatingCount !== 0) return false;
      } else if (sSignal === 'no_update') {
        if (!item.struggleSignals.some((s) => s.toLowerCase().includes('no update')))
          return false;
      } else if (sSignal === 'no_iap') {
        if (item.hasIap) return false;
      }
      if (q) {
        const hay = `${item.name} ${item.developer} ${item.descriptionSnippet || ''} ${item.struggleSignals.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sSortBy === 'lowest_rating') {
        const ra = a.averageUserRating !== null && a.averageUserRating > 0 ? a.averageUserRating : 99;
        const rb = b.averageUserRating !== null && b.averageUserRating > 0 ? b.averageUserRating : 99;
        if (ra !== rb) return ra - rb;
        return a.userRatingCount - b.userRatingCount;
      }
      if (sSortBy === 'stale_update') {
        const da = a.daysSinceLastUpdate ?? a.ageDays;
        const db = b.daysSinceLastUpdate ?? b.ageDays;
        if (db !== da) return db - da;
        return b.ageDays - a.ageDays;
      }
      // newest
      if (a.ageDays !== b.ageDays) return a.ageDays - b.ageDays;
      return b.struggleSignals.length - a.struggleSignals.length;
    });

    return sorted;
  }, [strugglingItems, sAgeWindow, sGenre, sStore, sSignal, sSearch, sSortBy]);

  if (items.length === 0 && strugglingItems.length === 0) {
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
      {/* PART A: Winners vs. Flops Benchmark Comparison */}
      {strugglingItems.length > 0 && (
        <section className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <Scale className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 leading-tight">
                  Winners vs. Flops — Why New Games Succeed or Fail
                </h2>
                <p className="text-[11px] text-slate-500">
                  Live comparison: {benchmark.winners.count} Top-100 Rising Winners vs.{' '}
                  {benchmark.flops.count} Struggling launches (14–180d, outside Top 100)
                </p>
              </div>
            </div>
            <div className="inline-flex items-center gap-2 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                🔥 Winners ({benchmark.winners.count})
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200/70">
                📉 Flops ({benchmark.flops.count})
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* 1. Rating Velocity */}
            <div className="rounded-xl bg-slate-50/90 border border-slate-200/70 p-3.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                Ratings / Day (Median · Avg)
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <div className="text-[10px] font-semibold text-emerald-700">Winners</div>
                  <div className="text-base font-extrabold text-slate-900">
                    {benchmark.winners.medianRpd.toFixed(1)}
                    <span className="text-[11px] font-medium text-slate-500 ml-1">
                      (avg {benchmark.winners.avgRpd.toFixed(1)})
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-semibold text-rose-600">Flops</div>
                  <div className="text-base font-extrabold text-rose-700">
                    {benchmark.flops.medianRpd.toFixed(2)}
                    <span className="text-[11px] font-medium text-slate-500 ml-1">
                      (avg {benchmark.flops.avgRpd.toFixed(2)})
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Average Star Rating */}
            <div className="rounded-xl bg-slate-50/90 border border-slate-200/70 p-3.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                Avg Star Rating (&gt;0★)
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <div className="text-[10px] font-semibold text-emerald-700">
                    Winners ({benchmark.winners.ratedCount} rated)
                  </div>
                  <div className="text-base font-extrabold text-slate-900 inline-flex items-center gap-1">
                    <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                    {benchmark.winners.avgRating !== null
                      ? benchmark.winners.avgRating.toFixed(2)
                      : '—'}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-semibold text-rose-600">
                    Flops ({benchmark.flops.ratedCount} rated)
                  </div>
                  <div className="text-base font-extrabold text-rose-700 inline-flex items-center gap-1 justify-end">
                    <Star className="w-3.5 h-3.5 text-rose-400 fill-rose-300" />
                    {benchmark.flops.avgRating !== null
                      ? benchmark.flops.avgRating.toFixed(2)
                      : '—'}
                  </div>
                </div>
              </div>
            </div>

            {/* 3. IAP Presence */}
            <div className="rounded-xl bg-slate-50/90 border border-slate-200/70 p-3.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                IAP Listed Rate
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <div className="text-[10px] font-semibold text-emerald-700">Winners</div>
                  <div className="text-base font-extrabold text-slate-900">
                    {benchmark.winners.iapPct.toFixed(0)}%
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-semibold text-rose-600">Flops</div>
                  <div className="text-base font-extrabold text-rose-700">
                    {benchmark.flops.iapPct.toFixed(0)}%
                  </div>
                </div>
              </div>
              <div className="text-[10px] text-slate-400 mt-1">
                Android / cross-store IAP detected
              </div>
            </div>

            {/* 4. LiveOps / Update Cadence */}
            <div className="rounded-xl bg-slate-50/90 border border-slate-200/70 p-3.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                LiveOps · Updated Post-Launch
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <div className="text-[10px] font-semibold text-emerald-700">Winners</div>
                  <div className="text-base font-extrabold text-slate-900">
                    {benchmark.winners.updatedPct.toFixed(0)}%
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {benchmark.winners.avgDaysSinceUpdate !== null
                      ? `~${Math.round(benchmark.winners.avgDaysSinceUpdate)}d since upd`
                      : '—'}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-semibold text-rose-600">Flops</div>
                  <div className="text-base font-extrabold text-rose-700">
                    {benchmark.flops.updatedPct.toFixed(0)}%
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {benchmark.flops.avgDaysSinceUpdate !== null
                      ? `~${Math.round(benchmark.flops.avgDaysSinceUpdate)}d since upd`
                      : '—'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Cohort Mode Switcher */}
      <section className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex rounded-2xl bg-slate-200/70 p-1 text-xs"
          role="tablist"
          aria-label="Cohort mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'winners'}
            onClick={() => setMode('winners')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold transition-all cursor-pointer ${
              mode === 'winners'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>🔥 Rising Winners</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold ${
                mode === 'winners'
                  ? 'bg-indigo-50 text-indigo-700'
                  : 'bg-slate-300/60 text-slate-600'
              }`}
            >
              {items.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={mode === 'struggling'}
            onClick={() => setMode('struggling')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl font-bold transition-all cursor-pointer ${
              mode === 'struggling'
                ? 'bg-white text-rose-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>📉 Struggling / Flopped</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold ${
                mode === 'struggling'
                  ? 'bg-rose-50 text-rose-700'
                  : 'bg-slate-300/60 text-slate-600'
              }`}
            >
              {strugglingItems.length}
            </span>
          </button>
        </div>

        <p className="text-xs text-slate-500">
          {mode === 'winners'
            ? 'New launches (≤180d) already breaking into Top 100 across 5 markets'
            : 'Control group: launched 14–180d ago, outside Top 100, weak traction or <3.8★'}
        </p>
      </section>

      {/* ==================== MODE 1: RISING WINNERS ==================== */}
      {mode === 'winners' && (
        <>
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

          {/* Filter & Sort Toolbar (Winners) */}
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
                  <strong className="text-slate-800">{filteredWinners.length}</strong> games
                </span>
              </div>
            </div>
          </section>

          {/* Winners Cards Grid */}
          {filteredWinners.length === 0 ? (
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
              {filteredWinners.map((item) => {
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

                    {/* Inline 3-4 Screenshot Previews */}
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
        </>
      )}

      {/* ==================== MODE 2: STRUGGLING / FLOPPED ==================== */}
      {mode === 'struggling' && (
        <>
          {/* Filter & Sort Toolbar (Struggling) */}
          <section className="bg-white rounded-2xl border border-rose-200/70 p-4 shadow-2xs space-y-3.5">
            <div className="flex flex-wrap items-center gap-3">
              {/* Age Window */}
              <div className="flex flex-col gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
                  Launch Age
                </span>
                <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs">
                  {(
                    [
                      { days: 30 as AgeWindow, label: '14–30d', count: sCount30 },
                      { days: 90 as AgeWindow, label: '≤ 90d', count: sCount90 },
                      { days: 180 as AgeWindow, label: '≤ 180d', count: sCount180 },
                    ]
                  ).map((opt) => (
                    <button
                      key={opt.days}
                      type="button"
                      onClick={() => setSAgeWindow(opt.days)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                        sAgeWindow === opt.days
                          ? 'bg-white text-rose-700 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span>{opt.label}</span>
                      <span
                        className={`text-[10px] px-1 rounded ${
                          sAgeWindow === opt.days
                            ? 'bg-rose-50 text-rose-700'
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
                    onClick={() => setSGenre('all')}
                    className={`px-2.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                      sGenre === 'all'
                        ? 'bg-white text-rose-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    All
                  </button>
                  {GENRE_ORDER.map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setSGenre(g)}
                      className={`px-2.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                        sGenre === g
                          ? 'bg-white text-rose-700 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {GENRE_META[g].label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Store */}
              <div className="flex flex-col gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
                  Store
                </span>
                <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs">
                  {(
                    [
                      { key: 'all' as StrugglingStoreFilter, label: 'All' },
                      { key: 'app_store' as StrugglingStoreFilter, label: 'App Store' },
                      { key: 'google_play' as StrugglingStoreFilter, label: 'Google Play' },
                    ]
                  ).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setSStore(opt.key)}
                      className={`px-2.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                        sStore === opt.key
                          ? 'bg-white text-rose-700 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Struggle Signal Filter */}
              <div className="flex flex-col gap-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1">
                  Signal Filter
                </span>
                <div className="inline-flex flex-wrap rounded-xl bg-slate-100 p-1 text-xs">
                  {(
                    [
                      { key: 'all' as StruggleSignalFilter, label: 'All' },
                      { key: 'low_rating' as StruggleSignalFilter, label: 'Low Rating (<3.8★)' },
                      { key: 'zero_ratings' as StruggleSignalFilter, label: '0 Ratings' },
                      { key: 'no_update' as StruggleSignalFilter, label: 'No Update' },
                      { key: 'no_iap' as StruggleSignalFilter, label: 'No IAP' },
                    ]
                  ).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setSSignal(opt.key)}
                      className={`px-2.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                        sSignal === opt.key
                          ? 'bg-white text-rose-700 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Row 2: Search + Sort */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-2.5 border-t border-slate-100">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={sSearch}
                  onChange={(e) => setSSearch(e.target.value)}
                  placeholder="Search struggling games, studios, or signals..."
                  className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-rose-400 focus:ring-2 focus:ring-rose-100 outline-none text-xs text-slate-800"
                />
                {sSearch && (
                  <button
                    type="button"
                    onClick={() => setSSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-slate-50/70 text-xs">
                  <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <label htmlFor="nas-sort" className="sr-only">
                    Sort by
                  </label>
                  <select
                    id="nas-sort"
                    value={sSortBy}
                    onChange={(e) => setSSortBy(e.target.value as StrugglingSortKey)}
                    className="bg-transparent text-xs font-semibold text-slate-700 outline-none cursor-pointer pr-1"
                  >
                    <option value="newest">Mới nhất (Newest)</option>
                    <option value="lowest_rating">Điểm sao thấp nhất (Lowest ★)</option>
                    <option value="stale_update">Lâu không update nhất (Stalest)</option>
                  </select>
                </div>

                <span className="text-xs text-slate-500 whitespace-nowrap">
                  <strong className="text-slate-800">{filteredStruggling.length}</strong> games
                </span>
              </div>
            </div>
          </section>

          {/* Struggling Cards Grid */}
          {filteredStruggling.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 px-6 py-14 text-center shadow-2xs">
              <div className="w-11 h-11 rounded-2xl bg-rose-50 text-rose-400 flex items-center justify-center mx-auto mb-3">
                <TrendingDown className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-bold text-slate-900">
                No struggling games match your filters
              </h3>
              <p className="text-xs text-slate-500 mt-1.5 max-w-md mx-auto">
                Try switching the launch age to ≤ 180d or clearing the signal / store filter.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSAgeWindow(180);
                  setSGenre('all');
                  setSStore('all');
                  setSSignal('all');
                  setSSearch('');
                }}
                className="mt-4 px-4 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold transition-colors cursor-pointer"
              >
                Reset all filters
              </button>
            </div>
          ) : (
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredStruggling.map((item: NewAndStrugglingItem) => {
                const detail = newAndStrugglingToDetail(item);
                const screenshots = (item.screenshots || []).slice(0, 4);
                const hasValidRating =
                  item.averageUserRating !== null && item.averageUserRating > 0;
                const iapDisplay = item.inAppProductPrice
                  ? formatIapPrice(item.inAppProductPrice, 'IAP')
                  : item.hasIap
                    ? 'Has IAP'
                    : 'No IAP';

                return (
                  <article
                    key={`flop-${item.store}-${item.id}`}
                    className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs hover:border-rose-200 transition-colors overflow-hidden flex flex-col"
                  >
                    {/* Card Header */}
                    <div className="p-4 sm:p-5 pb-3 flex items-start justify-between gap-3">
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
                              className="text-sm font-bold text-slate-900 hover:text-rose-700 text-left truncate max-w-[240px] cursor-pointer"
                              title={item.name}
                            >
                              {item.name}
                            </button>
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200/80 shrink-0"
                              title={`Released ${item.releaseDate}`}
                            >
                              {item.ageDays}d old
                            </span>
                          </div>

                          <p className="text-xs text-slate-500 truncate mt-0.5">
                            {item.developer}
                          </p>

                          {/* Store & Genre Pills */}
                          <div className="flex flex-wrap items-center gap-1.5 mt-2">
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-600">
                              {GENRE_META[item.genre].label}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                                item.store === 'app_store'
                                  ? 'bg-slate-900 text-white'
                                  : 'bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              {item.store === 'app_store' ? 'iOS' : 'Android'}
                            </span>
                            {item.installs && (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200/70">
                                {item.installs} installs
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Struggle Signals Tag Row */}
                    <div className="px-4 sm:px-5 pb-3 flex flex-wrap items-center gap-1.5">
                      {item.struggleSignals.map((sig) => (
                        <span
                          key={sig}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                            sig.includes('Low rating') || sig.includes('0 ratings')
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200/80'
                          }`}
                        >
                          <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                          {sig}
                        </span>
                      ))}
                    </div>

                    {/* Metrics Row */}
                    <div className="mx-4 sm:mx-5 px-3 py-2.5 rounded-xl bg-rose-50/40 border border-rose-100 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Ratings / Day
                        </div>
                        <div className="font-extrabold text-rose-700 mt-0.5">
                          {item.ratingsPerDay.toFixed(2)}
                        </div>
                      </div>

                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Rating
                        </div>
                        <div className="inline-flex items-center gap-1 font-bold text-slate-900 mt-0.5">
                          <Star
                            className={`w-3 h-3 shrink-0 ${
                              hasValidRating && (item.averageUserRating ?? 0) < 3.8
                                ? 'text-rose-500 fill-rose-400'
                                : 'text-amber-500 fill-amber-400'
                            }`}
                          />
                          <span>
                            {hasValidRating ? item.averageUserRating!.toFixed(2) : '—'}
                          </span>
                          <span className="text-[11px] font-normal text-slate-500">
                            ({formatCompactNumber(item.userRatingCount)})
                          </span>
                        </div>
                      </div>

                      <div title={item.inAppProductPrice || iapDisplay}>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          {item.installs ? 'Installs / IAP' : 'IAP'}
                        </div>
                        <div className="font-semibold text-slate-700 truncate mt-0.5">
                          {item.installs ? `${item.installs} · ${iapDisplay}` : iapDisplay}
                        </div>
                      </div>

                      <div
                        title={
                          item.currentVersionReleaseDate
                            ? `Updated ${formatDateShort(item.currentVersionReleaseDate)}`
                            : 'No update date'
                        }
                      >
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Last Update
                        </div>
                        <div className="inline-flex items-center gap-1 font-semibold text-slate-700 mt-0.5">
                          <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>
                            {item.daysSinceLastUpdate !== null
                              ? `${item.daysSinceLastUpdate}d ago`
                              : '—'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Inline 3-4 Screenshot Previews */}
                    {screenshots.length > 0 && (
                      <div className="px-4 sm:px-5 pt-3.5">
                        <div
                          className={`grid gap-2 ${
                            screenshots.length <= 3 ? 'grid-cols-3' : 'grid-cols-4'
                          }`}
                        >
                          {screenshots.map((url, idx) => (
                            <PreviewScreenshot
                              key={`flop-${item.id}-shot-${idx}`}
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
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-rose-600 text-white hover:bg-rose-700 transition-colors cursor-pointer shadow-2xs"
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
        </>
      )}
    </div>
  );
}
