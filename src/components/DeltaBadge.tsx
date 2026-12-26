import { ArrowDown, ArrowUp, Minus, Sparkles } from 'lucide-react';
import type { RankDelta } from '../types/market';
import { formatCompactNumber } from '../utils/marketHelpers';

export function RankDeltaBadge({ delta }: { delta: RankDelta }) {
  if (delta === 'NEW') {
    return (
      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold tracking-wide bg-amber-50 text-amber-700 border border-amber-200/80">
        <Sparkles className="w-2.5 h-2.5" />
        NEW
      </span>
    );
  }
  if (delta === null || delta === undefined) {
    return (
      <span className="inline-flex items-center text-xs text-slate-400 font-medium" title="Available after 2nd daily snapshot">
        —
      </span>
    );
  }
  if (delta > 0) {
    return (
      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
        <ArrowUp className="w-3 h-3" />
        +{delta}
      </span>
    );
  }
  if (delta < 0) {
    return (
      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200/80">
        <ArrowDown className="w-3 h-3" />
        {delta}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-500">
      <Minus className="w-2.5 h-2.5" />
      0
    </span>
  );
}

export function RatingDeltaPill({ delta }: { delta: number | null | undefined }) {
  if (delta === null || delta === undefined || delta === 0) return null;
  const positive = delta > 0;
  return (
    <span
      className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold ${
        positive
          ? 'bg-emerald-50 text-emerald-700'
          : 'bg-rose-50 text-rose-700'
      }`}
    >
      {positive ? '+' : ''}
      {formatCompactNumber(delta)}
    </span>
  );
}
