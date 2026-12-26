import { useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Megaphone,
  MessageSquareWarning,
  Search,
  Star,
  ThumbsUp,
  X,
} from 'lucide-react';
import type {
  LowStarReview,
  MarketPayload,
  SelectedGameDetail,
  WatchlistGame,
} from '../types/market';
import {
  formatCompactNumber,
  formatDateShort,
  formatIapPrice,
  formatReleaseNotes,
  watchlistToDetail,
} from '../utils/marketHelpers';
import { AppIcon } from './AppIcon';

interface WatchlistTabProps {
  data: MarketPayload;
  onSelectGame: (detail: SelectedGameDetail) => void;
}

const PAIN_KEYWORDS = ['ads', 'pay', 'hint', 'bug', 'freeze', 'hard', 'level'] as const;

type EnrichedReview = LowStarReview & {
  gameSlug: string;
  gameName: string;
  gameIcon: string | null;
  game: WatchlistGame;
};

function highlightText(text: string, terms: string[]) {
  const active = terms.filter((t) => t.trim().length > 0);
  if (active.length === 0) return text;
  const escaped = active.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);
  return parts.map((part, idx) => {
    const matched = active.some((t) => part.toLowerCase() === t.toLowerCase());
    if (matched) {
      return (
        <mark
          key={idx}
          className="bg-amber-200/80 text-slate-900 rounded px-0.5 font-medium"
        >
          {part}
        </mark>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function WatchlistTab({ data, onSelectGame }: WatchlistTabProps) {
  const [selectedSlug, setSelectedSlug] = useState<string>('all');
  const [starFilter, setStarFilter] = useState<'all' | 1 | 2>('all');
  const [reviewQuery, setReviewQuery] = useState('');
  const [activeKeyword, setActiveKeyword] = useState<string | null>(null);
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>({});
  const reviewsRef = useRef<HTMLElement | null>(null);

  const allReviews: EnrichedReview[] = useMemo(() => {
    const combined: EnrichedReview[] = [];
    for (const game of data.watchlist) {
      const icon = game.ios?.artworkUrl512 || game.android?.icon || null;
      for (const rev of game.lowStarReviews || []) {
        combined.push({
          ...rev,
          gameSlug: game.slug,
          gameName: game.name,
          gameIcon: icon,
          game,
        });
      }
    }
    combined.sort((a, b) => (b.at || '').localeCompare(a.at || ''));
    return combined;
  }, [data.watchlist]);

  // Base reviews filtered only by selected game + star rating (used to compute live keyword counts)
  const gameAndStarScoped = useMemo(() => {
    return allReviews.filter((r) => {
      if (selectedSlug !== 'all' && r.gameSlug !== selectedSlug) return false;
      if (starFilter !== 'all' && r.score !== starFilter) return false;
      return true;
    });
  }, [allReviews, selectedSlug, starFilter]);

  const keywordCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const kw of PAIN_KEYWORDS) {
      counts[kw] = gameAndStarScoped.filter((r) =>
        r.content.toLowerCase().includes(kw)
      ).length;
    }
    return counts;
  }, [gameAndStarScoped]);

  const filteredReviews = useMemo(() => {
    const q = reviewQuery.trim().toLowerCase();
    return gameAndStarScoped.filter((r) => {
      const hay = `${r.content} ${r.gameName} ${r.userName || ''}`.toLowerCase();
      if (activeKeyword && !r.content.toLowerCase().includes(activeKeyword)) {
        return false;
      }
      if (q && !hay.includes(q)) return false;
      return true;
    });
  }, [gameAndStarScoped, activeKeyword, reviewQuery]);

  const jumpToGameReviews = (slug: string) => {
    setSelectedSlug(slug);
    reviewsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="space-y-8">
      {/* Section 1: Competitor Watchlist Cards (iOS vs Android Comparison) */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              PeekaBridge Competitor Watchlist ({data.watchlist.length} Games)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Side-by-side iOS vs Android versions, ratings, IAP monetization bands, and release notes.
            </p>
          </div>
          <span className="text-xs text-slate-500">
            Click any card header or Inspect to open full screenshots &amp; store links
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {data.watchlist.map((game) => {
            const isExpanded = Boolean(expandedNotes[game.slug]);
            const compactNotes = formatReleaseNotes(game.summary.releaseNotes, true);
            const fullNotes = formatReleaseNotes(game.summary.releaseNotes, false);
            const hasLongNotes =
              compactNotes.length > 150 || compactNotes.split('\n').length > 3;

            return (
              <article
                key={game.slug}
                className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs hover:border-indigo-200 transition-colors overflow-hidden flex flex-col"
              >
                {/* Card Header */}
                <div className="p-4 sm:p-5 border-b border-slate-100 flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onSelectGame(watchlistToDetail(game))}
                    className="flex items-start gap-3.5 text-left min-w-0 flex-1 cursor-pointer group"
                  >
                    <AppIcon
                      src={game.ios?.artworkUrl512 || game.android?.icon}
                      name={game.name}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-sm font-bold text-slate-900 group-hover:text-indigo-700 truncate">
                          {game.name}
                        </h3>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-100">
                          {game.relevance}
                        </span>
                      </div>
                      <p className="text-[11px] font-medium text-slate-500 mt-0.5">
                        {game.niche} · {game.ios?.sellerName || game.android?.sellerName}
                      </p>
                      <p className="text-xs text-slate-600 mt-1.5 leading-snug">
                        {game.notes}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectGame(watchlistToDetail(game))}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-slate-700 transition-colors shrink-0 cursor-pointer"
                  >
                    Inspect
                  </button>
                </div>

                {/* iOS vs Android Comparison Grid */}
                <div className="grid grid-cols-2 divide-x divide-slate-100 bg-slate-50/50 text-xs">
                  {/* iOS Column */}
                  <div className="p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        iOS App Store
                      </span>
                      <span className="font-semibold text-slate-700">
                        {game.ios?.version ? `v${game.ios.version}` : '—'}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-1.5">
                      <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400 self-center" />
                      <span className="text-sm font-bold text-slate-900">
                        {game.ios?.averageUserRating?.toFixed(2) ?? '—'}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        ({formatCompactNumber(game.ios?.userRatingCount)})
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Updated: <strong className="text-slate-700">{formatDateShort(game.ios?.currentVersionReleaseDate)}</strong>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Price: <span className="text-slate-700 font-medium">{game.ios?.formattedPrice || 'Free'}</span>
                    </div>
                  </div>

                  {/* Android Column */}
                  <div className="p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                        Google Play
                      </span>
                      <span className="font-semibold text-slate-700 truncate max-w-[90px]" title={game.android?.version || ''}>
                        {game.android?.version ? `v${game.android.version}` : '—'}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-1.5">
                      <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400 self-center" />
                      <span className="text-sm font-bold text-slate-900">
                        {game.android?.averageUserRating?.toFixed(2) ?? '—'}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        ({formatCompactNumber(game.android?.userRatingCount)})
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Updated: <strong className="text-slate-700">{formatDateShort(game.android?.currentVersionReleaseDate)}</strong>
                    </div>
                    <div
                      className="text-[11px] text-slate-500 truncate"
                      title={game.android?.inAppProductPrice || 'Free'}
                    >
                      IAP:{' '}
                      <span className="text-emerald-700 font-semibold">
                        {formatIapPrice(game.android?.inAppProductPrice)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Release Notes */}
                <div className="px-4 py-3 border-t border-slate-100 flex-1">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Release Notes
                    </span>
                    {game.android?.installs && (
                      <span className="text-[10px] font-semibold text-slate-500">
                        Android Installs: {game.android.installs}
                      </span>
                    )}
                  </div>
                  <p
                    className={`text-xs text-slate-600 whitespace-pre-line leading-relaxed ${
                      isExpanded ? '' : 'line-clamp-3'
                    }`}
                  >
                    {(isExpanded ? fullNotes : compactNotes) ||
                      'No recent changelog text available.'}
                  </p>
                  {hasLongNotes && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedNotes((prev) => ({
                          ...prev,
                          [game.slug]: !prev[game.slug],
                        }))
                      }
                      className="mt-1 inline-flex items-center gap-0.5 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                    >
                      {isExpanded ? (
                        <>
                          Show less <ChevronUp className="w-3 h-3" />
                        </>
                      ) : (
                        <>
                          Read full notes <ChevronDown className="w-3 h-3" />
                        </>
                      )}
                    </button>
                  )}
                </div>

                {/* Card Footer Actions */}
                <div className="px-4 py-2.5 bg-slate-50/70 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => jumpToGameReviews(game.slug)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 hover:text-rose-800 bg-rose-50 hover:bg-rose-100/80 px-2.5 py-1 rounded-lg border border-rose-200/70 transition-colors cursor-pointer"
                  >
                    <MessageSquareWarning className="w-3.5 h-3.5" />
                    {game.lowStarReviews.length} Pain-Point Reviews
                  </button>

                  <div className="inline-flex items-center gap-1.5">
                    <a
                      href={game.metaAdLibraryUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white text-indigo-700 hover:bg-indigo-50 border border-slate-200 transition-colors"
                    >
                      <Megaphone className="w-3 h-3" />
                      Meta Ads
                    </a>
                    <a
                      href={game.googleAdsTransparencyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white text-slate-700 hover:bg-slate-100 border border-slate-200 transition-colors"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Google Ads
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Section 2: Pain-Point Explorer (100 Review 1–2★) */}
      <section
        ref={reviewsRef}
        className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden scroll-mt-24"
      >
        <div className="px-6 py-5 border-b border-slate-100 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <MessageSquareWarning className="w-5 h-5 text-rose-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Pain-Point Explorer ({allReviews.length} Recent 1★–2★ Reviews)
                </h2>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Mine real competitor complaints about ad frequency, paywalls, difficulty spikes, hints, or crashes.
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-600 bg-slate-100 px-3 py-1 rounded-full self-start sm:self-auto">
              Showing {filteredReviews.length} of {gameAndStarScoped.length} reviews
            </span>
          </div>

          {/* Game Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedSlug('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                selectedSlug === 'all'
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70'
              }`}
            >
              All 10 Competitors ({allReviews.length})
            </button>
            {data.watchlist.map((g) => (
              <button
                key={g.slug}
                type="button"
                onClick={() => setSelectedSlug(g.slug)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                  selectedSlug === g.slug
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200/70'
                }`}
              >
                <AppIcon
                  src={g.ios?.artworkUrl512 || g.android?.icon}
                  name={g.name}
                  size="xs"
                />
                <span>{g.name}</span>
                <span
                  className={`text-[10px] font-bold ${
                    selectedSlug === g.slug ? 'text-indigo-200' : 'text-slate-400'
                  }`}
                >
                  {g.lowStarReviews.length}
                </span>
              </button>
            ))}
          </div>

          {/* Search + Star Filter + Quick Keyword Chips */}
          <div className="flex flex-col lg:flex-row lg:items-center gap-3 pt-2 border-t border-slate-100">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={reviewQuery}
                onChange={(e) => setReviewQuery(e.target.value)}
                placeholder="Search complaints (e.g. battery, ad, subscription, crash)..."
                className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 outline-none text-xs text-slate-800"
              />
              {reviewQuery && (
                <button
                  type="button"
                  onClick={() => setReviewQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label="Clear review search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Star rating toggle */}
            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs shrink-0 self-start lg:self-auto">
              {(
                [
                  { id: 'all', label: '1★ & 2★' },
                  { id: 1, label: '1★ Only' },
                  { id: 2, label: '2★ Only' },
                ] as const
              ).map((opt) => (
                <button
                  key={String(opt.id)}
                  type="button"
                  onClick={() => setStarFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                    starFilter === opt.id
                      ? 'bg-white text-rose-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Quick Pain-Point Keyword Chips */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mr-1">
              Quick Filter:
            </span>
            {PAIN_KEYWORDS.map((kw) => {
              const isSelected = activeKeyword === kw;
              const cnt = keywordCounts[kw] || 0;
              return (
                <button
                  key={kw}
                  type="button"
                  onClick={() => setActiveKeyword(isSelected ? null : kw)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-rose-600 text-white border-rose-600 shadow-2xs'
                      : cnt > 0
                        ? 'bg-white text-slate-700 border-slate-200 hover:border-rose-300 hover:text-rose-700'
                        : 'bg-slate-50 text-slate-400 border-slate-200/70'
                  }`}
                >
                  <span>#{kw}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                      isSelected
                        ? 'bg-rose-500 text-white'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {cnt}
                  </span>
                </button>
              );
            })}
            {(activeKeyword || reviewQuery || selectedSlug !== 'all' || starFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setActiveKeyword(null);
                  setReviewQuery('');
                  setSelectedSlug('all');
                  setStarFilter('all');
                }}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 ml-1 cursor-pointer"
              >
                Reset all
              </button>
            )}
          </div>
        </div>

        {/* Review Cards List */}
        {filteredReviews.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-semibold text-slate-700">
              No reviews match your current keyword or filter.
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Try switching to &ldquo;All 10 Competitors&rdquo; or clearing the keyword filter.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto scrollbar-thin">
            {filteredReviews.map((rev) => (
              <div
                key={`${rev.gameSlug}-${rev.reviewId}`}
                className="px-6 py-4 hover:bg-slate-50/70 transition-colors"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md text-xs font-bold ${
                        rev.score === 1
                          ? 'bg-rose-50 text-rose-700 border border-rose-200/80'
                          : 'bg-amber-50 text-amber-700 border border-amber-200/80'
                      }`}
                    >
                      {rev.score}★
                    </span>

                    <button
                      type="button"
                      onClick={() => onSelectGame(watchlistToDetail(rev.game))}
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-indigo-50 text-xs font-semibold text-slate-800 hover:text-indigo-700 transition-colors cursor-pointer"
                    >
                      <AppIcon src={rev.gameIcon} name={rev.gameName} size="xs" />
                      {rev.gameName}
                    </button>

                    {rev.appVersion && (
                      <span className="text-[11px] text-slate-400">
                        v{rev.appVersion}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3 text-[11px] text-slate-400">
                    {rev.thumbsUpCount !== null && rev.thumbsUpCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-slate-500 font-medium">
                        <ThumbsUp className="w-3 h-3" />
                        {rev.thumbsUpCount}
                      </span>
                    )}
                    <span>{formatDateShort(rev.at)}</span>
                  </div>
                </div>

                <p className="text-sm text-slate-700 leading-relaxed">
                  {highlightText(rev.content, [
                    ...(activeKeyword ? [activeKeyword] : []),
                    ...(reviewQuery.trim() ? [reviewQuery.trim()] : []),
                  ])}
                </p>

                <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-400">
                  <span className="font-medium text-slate-500">
                    {rev.userName || 'Anonymous'}
                  </span>
                  <span>·</span>
                  <span>
                    {rev.source === 'google_play' ? 'Google Play' : 'Apple App Store'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
