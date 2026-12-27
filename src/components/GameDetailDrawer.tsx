import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  ExternalLink,
  Flame,
  Globe2,
  Megaphone,
  Package,
  PlayCircle,
  Search,
  Smartphone,
  Star,
  Tag,
  X,
  Zap,
} from 'lucide-react';
import type { SelectedGameDetail } from '../types/market';
import {
  COUNTRY_META,
  buildTikTokAdLibraryUrl,
  formatCompactNumber,
  formatDateShort,
  formatIapPrice,
  formatReleaseNotes,
} from '../utils/marketHelpers';
import { AppIcon } from './AppIcon';
import { RankDeltaBadge, RatingDeltaPill } from './DeltaBadge';

function ScreenshotCard({
  url,
  alt,
}: {
  url: string;
  alt: string;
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

  if (failed) return null;

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="shrink-0 w-36 sm:w-40 aspect-[9/16] rounded-lg overflow-hidden relative group border border-slate-200 bg-slate-100 hover:border-indigo-400 transition-colors"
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
        className={`w-full h-full object-cover group-hover:scale-[1.02] transition-all duration-300 ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </a>
  );
}

interface GameDetailDrawerProps {
  game: SelectedGameDetail | null;
  onClose: () => void;
}

export function GameDetailDrawer({ game, onClose }: GameDetailDrawerProps) {
  useEffect(() => {
    if (!game) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [game, onClose]);

  if (!game) return null;

  const encodedName = encodeURIComponent(game.name.trim());
  const appStoreHref =
    game.appStoreUrl || `https://apps.apple.com/us/search?term=${encodedName}`;
  const googlePlayHref =
    game.googlePlayUrl || `https://play.google.com/store/search?q=${encodedName}&c=apps`;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${game.name} details`}
    >
      <aside
        className="w-full max-w-xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="px-6 py-5 border-b border-slate-100 flex items-start justify-between gap-4 bg-gradient-to-b from-slate-50/90 to-white">
          <div className="flex items-start gap-4 min-w-0">
            <AppIcon src={game.icon} name={game.name} size="lg" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 mb-1">
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-100">
                  {game.storeLabel}
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-600">
                  {game.genreLabel}
                </span>
              </div>
              <h2 className="text-lg font-bold text-slate-900 leading-snug break-words">
                {game.name}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 truncate">{game.sellerName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            aria-label="Close drawer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6 scrollbar-thin">
          {/* Struggle Signals Banner (when inspecting a Struggling / Flopped control game) */}
          {game.struggleSignals && game.struggleSignals.length > 0 && (
            <div className="p-3.5 rounded-xl bg-rose-50/80 border border-rose-200/90 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-rose-700">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                Struggle Signals ({game.struggleSignals.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {game.struggleSignals.map((sig) => (
                  <span
                    key={sig}
                    className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-white text-rose-700 border border-rose-200 shadow-2xs"
                  >
                    {sig}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Context Strip */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-medium">
              Market: {game.countryLabel}
            </span>
            {game.rank !== null && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 font-semibold">
                Rank #{game.rank}
                <RankDeltaBadge delta={game.rankDelta} />
              </span>
            )}
            {game.ageDays !== undefined && game.ageDays !== null && (
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold ${
                  game.ageDays <= 30
                    ? 'bg-rose-50 text-rose-700 border border-rose-200/80'
                    : 'bg-indigo-50 text-indigo-700 border border-indigo-200/70'
                }`}
                title={game.releaseDate ? `Released ${game.releaseDate}` : undefined}
              >
                <Flame className="w-3.5 h-3.5" />
                {game.ageDays <= 30 ? `Fresh · ${game.ageDays}d old` : `${game.ageDays}d old`}
              </span>
            )}
            {game.ratingsPerDay !== undefined && game.ratingsPerDay !== null && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 font-semibold border border-amber-200/80">
                <Zap className="w-3.5 h-3.5 text-amber-600" />
                {game.ratingsPerDay.toLocaleString('en-US', {
                  maximumFractionDigits: 1,
                })}{' '}
                ratings/day
              </span>
            )}
            {game.markets && game.markets.length > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 text-sky-800 font-medium">
                <Globe2 className="w-3.5 h-3.5" />
                {game.markets.length}/5 Mkts (
                {game.markets.map((cc) => COUNTRY_META[cc].label).join(', ')})
              </span>
            )}
            {game.installs && (
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-medium">
                {game.installs} installs
              </span>
            )}
            {game.containsAds && (
              <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 font-medium">
                Contains Ads
              </span>
            )}
          </div>

          {game.notes && (
            <div className="p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-100 text-xs text-indigo-900 leading-relaxed">
              <span className="font-semibold text-indigo-700">Watchlist Note: </span>
              {game.notes}
            </div>
          )}

          {/* Core Metrics Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 mb-1">
                <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                Rating &amp; Count
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-lg font-bold text-slate-900">
                  {game.averageUserRating !== null ? game.averageUserRating.toFixed(2) : '—'}
                </span>
                <span className="text-xs text-slate-500">
                  ({formatCompactNumber(game.userRatingCount)})
                </span>
                <RatingDeltaPill delta={game.ratingDelta} />
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 mb-1">
                <Package className="w-3.5 h-3.5 text-indigo-500" />
                Latest Version
              </div>
              <div className="text-base font-bold text-slate-900 truncate">
                {game.version ? `v${game.version}` : '—'}
              </div>
              <div className="flex items-center gap-1 text-[11px] text-slate-500 mt-0.5">
                <Calendar className="w-3 h-3" />
                {formatDateShort(game.currentVersionReleaseDate)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 col-span-2 sm:col-span-1">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 mb-1">
                <Tag className="w-3.5 h-3.5 text-emerald-600" />
                IAP / Price
              </div>
              <div
                className="text-xs font-bold text-slate-900 leading-snug"
                title={game.inAppProductPrice || game.formattedPrice || 'Free'}
              >
                {formatIapPrice(game.inAppProductPrice, game.formattedPrice || 'Free')}
              </div>
              {game.inAppProductPrice && game.formattedPrice && (
                <div className="text-[11px] text-slate-500 mt-0.5">
                  App: {game.formattedPrice}
                </div>
              )}
            </div>
          </div>

          {/* Dual-store comparison if available */}
          {game.iosStats && game.androidStats && (
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Cross-Store Benchmark (iOS vs Android)
              </div>
              <div className="grid grid-cols-2 divide-x divide-slate-200 text-xs">
                <div className="p-3.5 space-y-1">
                  <div className="font-semibold text-slate-800">Apple App Store</div>
                  <div className="text-slate-600">
                    Rating:{' '}
                    <span className="font-semibold text-slate-900">
                      {game.iosStats.rating?.toFixed(2) ?? '—'}
                    </span>{' '}
                    ({formatCompactNumber(game.iosStats.ratingCount)})
                  </div>
                  <div className="text-slate-600">
                    Version: <span className="font-medium">v{game.iosStats.version ?? '—'}</span>
                  </div>
                  <div className="text-slate-500 text-[11px]">
                    Updated: {formatDateShort(game.iosStats.updatedAt)}
                  </div>
                </div>
                <div className="p-3.5 space-y-1">
                  <div className="font-semibold text-slate-800">Google Play</div>
                  <div className="text-slate-600">
                    Rating:{' '}
                    <span className="font-semibold text-slate-900">
                      {game.androidStats.rating?.toFixed(2) ?? '—'}
                    </span>{' '}
                    ({formatCompactNumber(game.androidStats.ratingCount)})
                  </div>
                  <div className="text-slate-600">
                    Version: <span className="font-medium">v{game.androidStats.version ?? '—'}</span>
                  </div>
                  <div className="text-slate-500 text-[11px]">
                    Updated: {formatDateShort(game.androidStats.updatedAt)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Description / Core Gameplay Snippet (when available from New & Rising) */}
          {game.descriptionSnippet && (
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Store Description &amp; Core Hook
              </h3>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70 text-xs text-slate-700 leading-relaxed">
                {game.descriptionSnippet}
              </div>
            </div>
          )}

          {/* Release Notes */}
          {(!game.descriptionSnippet || game.releaseNotes) && (
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Latest Release Notes
              </h3>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70 text-xs text-slate-700 whitespace-pre-line leading-relaxed max-h-48 overflow-y-auto scrollbar-thin">
                {formatReleaseNotes(game.releaseNotes, false) ||
                  'No public release notes available from this store endpoint.'}
              </div>
            </div>
          )}

          {/* Horizontal Screenshots */}
          {game.screenshotUrls.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Store Screenshots ({game.screenshotUrls.length})
                </h3>
                <span className="text-[11px] text-slate-400">Scroll horizontally · Click to open</span>
              </div>
              <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-thin">
                {game.screenshotUrls.map((url, idx) => (
                  <ScreenshotCard
                    key={`${game.id}-${url}-${idx}`}
                    url={url}
                    alt={`${game.name} screenshot ${idx + 1}`}
                  />
                ))}
              </div>
            </div>
          )}

          {/* External Store & Ad Intelligence Links */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
              Store &amp; Ad Intelligence Links
            </h3>
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <a
                  href={appStoreHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/40 transition-colors text-xs font-semibold text-slate-800"
                >
                  <span className="flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-slate-600" />
                    {game.appStoreUrl ? 'App Store' : 'Search App Store'}
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                </a>

                <a
                  href={googlePlayHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:border-emerald-300 hover:bg-emerald-50/40 transition-colors text-xs font-semibold text-slate-800"
                >
                  <span className="flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-emerald-600" />
                    {game.googlePlayUrl ? 'Google Play' : 'Search Google Play'}
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                </a>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <a
                  href={game.metaAdLibraryUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between px-3 py-2.5 rounded-xl border border-indigo-200 bg-indigo-50/50 hover:bg-indigo-100/70 transition-colors text-xs font-semibold text-indigo-800"
                >
                  <span className="flex items-center gap-1.5">
                    <Megaphone className="w-4 h-4 text-indigo-600 shrink-0" />
                    Meta Ads
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                </a>

                <a
                  href={buildTikTokAdLibraryUrl(game.name)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between px-3 py-2.5 rounded-xl border border-rose-200 bg-rose-50/50 hover:bg-rose-100/70 transition-colors text-xs font-semibold text-rose-800"
                >
                  <span className="flex items-center gap-1.5">
                    <PlayCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    TikTok Ads
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                </a>

                <a
                  href={game.googleAdsTransparencyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between px-3 py-2.5 rounded-xl border border-blue-200 bg-blue-50/50 hover:bg-blue-100/70 transition-colors text-xs font-semibold text-blue-800"
                >
                  <span className="flex items-center gap-1.5">
                    <Search className="w-4 h-4 text-blue-600 shrink-0" />
                    Google Ads
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                </a>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
