import { useEffect } from 'react';
import { Database, Info, ShieldAlert, X } from 'lucide-react';
import type { MarketMeta } from '../types/market';
import { formatDateShort } from '../utils/marketHelpers';

interface DataNotesModalProps {
  open: boolean;
  onClose: () => void;
  meta: MarketMeta;
}

export function DataNotesModal({ open, onClose, meta }: DataNotesModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="data-notes-title"
    >
      <div
        className="w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-100">
              <Info className="w-5 h-5" />
            </div>
            <div>
              <h2 id="data-notes-title" className="text-base font-bold text-slate-900">
                Data Sources & Methodology Notes
              </h2>
              <p className="text-xs text-slate-500">
                Snapshot: {formatDateShort(meta.snapshotDate)} · Schema v{meta.schemaVersion}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-5 max-h-[75vh] overflow-y-auto text-sm text-slate-600">
          <div>
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-600 mb-2.5">
              <Database className="w-4 h-4" />
              Public Real-World Data Sources
            </h3>
            <ul className="space-y-2 list-disc pl-5 text-slate-600 leading-relaxed">
              <li>
                <span className="font-semibold text-slate-800">Apple App Store (iOS):</span>{' '}
                Official public iTunes RSS feeds (<code className="text-xs bg-slate-100 px-1 py-0.5 rounded">Top Free</code> &amp;{' '}
                <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">Top Grossing</code>, Top 30 per genre) for{' '}
                <strong>Puzzle (7012)</strong>, <strong>Board (7004)</strong>, and <strong>Word (7019)</strong> across{' '}
                <strong>US, UK, JP, KR, VN</strong>, enriched via iTunes Lookup API (ratings, version, release notes, screenshots).
              </li>
              <li>
                <span className="font-semibold text-slate-800">Google Play (Android):</span>{' '}
                Public store metadata via <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">google-play-scraper</code>{' '}
                across the same 5 markets and 3 niches (<code className="text-xs bg-slate-100 px-1 py-0.5 rounded">GAME_PUZZLE</code>,{' '}
                <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">GAME_BOARD</code>,{' '}
                <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">GAME_WORD</code>), including public install tiers and IAP price ranges.
              </li>
              <li>
                <span className="font-semibold text-slate-800">Competitor Watchlist &amp; 1–2★ Reviews:</span>{' '}
                Dual-platform tracking of 10 PeekaBridge-adjacent puzzle competitors with up to 10 newest 1–2★ reviews per game for UX/monetization pain-point analysis.
              </li>
              <li>
                <span className="font-semibold text-slate-800">Ad Intelligence Shortcuts:</span>{' '}
                Direct search links to public <strong>Meta Ad Library</strong> and <strong>Google Ads Transparency Center</strong> for every game.
              </li>
            </ul>
          </div>

          <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200/70">
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-800 mb-2">
              <ShieldAlert className="w-4 h-4" />
              Transparency vs. Paid Tools (AppMagic / Sensor Tower)
            </h3>
            <ul className="space-y-1.5 list-disc pl-5 text-xs text-amber-900/90 leading-relaxed">
              <li>
                <strong>No proprietary revenue or daily download estimates:</strong> Paid platforms use private SDK panels to estimate dollar revenue and daily installs. PuzzleRadar uses 100% real public store rankings, rating counts, install brackets, and IAP price ranges.
              </li>
              <li>
                <strong>Google Play chart methodology:</strong> Because Google Play removed public Top Grossing HTML endpoints, Google Play listings represent top genre-filtered search visibility per country rather than official grossing ranks.
              </li>
              <li>
                <strong>Daily Rank &amp; Rating Deltas:</strong>{' '}
                {meta.previousSnapshotDate ? (
                  <>
                    Currently comparing against previous snapshot <strong>{meta.previousSnapshotDate}</strong>.
                  </>
                ) : (
                  <>
                    This is the first recorded snapshot (<strong>{meta.snapshotDate}</strong>), so deltas display as <strong>—</strong> until the next daily pipeline run generates a comparison history file.
                  </>
                )}
              </li>
            </ul>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>
            Pipeline runtime: {meta.durationSeconds}s · Errors: {meta.errorCount}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700 transition-colors cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
