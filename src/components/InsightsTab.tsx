import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart2,
  Check,
  CheckSquare,
  ClipboardCopy,
  Compass,
  ExternalLink,
  Eye,
  Flame,
  Gamepad2,
  Layers,
  Megaphone,
  NotebookPen,
  PlayCircle,
  Plus,
  Search,
  Sparkles,
  Square,
  Star,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import type {
  CountryCode,
  GenreKey,
  GooglePlayChartEntry,
  IosChartKey,
  MarketPayload,
  RankDelta,
  SelectedGameDetail,
  StoreKey,
  WatchlistGame,
} from '../types/market';
import { CORE_LOOP_TEARDOWNS } from '../data/teardowns';
import {
  COUNTRY_ORDER,
  GENRE_META,
  GENRE_ORDER,
  buildAppMagicUrl,
  buildTikTokAdLibraryUrl,
  findWatchlistMatch,
  formatCompactNumber,
  formatDateShort,
  formatIapPrice,
  gpEntryToDetail,
  iosEntryToDetail,
  watchlistToDetail,
} from '../utils/marketHelpers';
import { AppIcon } from './AppIcon';
import { RankDeltaBadge } from './DeltaBadge';

interface InsightsTabProps {
  data: MarketPayload;
  onSelectGame: (detail: SelectedGameDetail) => void;
}

interface RadarCandidate {
  key: string;
  id: string;
  store: StoreKey;
  name: string;
  sellerName: string;
  icon: string | null;
  genre: GenreKey;
  country: CountryCode;
  chart?: IosChartKey;
  rank: number;
  rankDelta: RankDelta;
  ratingDelta: number | null;
  averageUserRating: number | null;
  userRatingCount: number | null;
  installs: string | null;
  iapRaw: string | null;
  formattedPrice: string | null;
  updatedAt: string | null;
  countriesCount: number;
  isWatchlist: boolean;
  isRecentlyUpdated: boolean;
  signalLabel: string;
  signalTone: 'emerald' | 'amber' | 'indigo' | 'sky';
  metaAdLibraryUrl: string;
  googleAdsTransparencyUrl: string;
  score: number;
  detail: SelectedGameDetail;
}

interface PlaytestChecklist {
  risingOnCharts: boolean;
  storeTractionChecked: boolean;
  adsRunning30d: boolean;
  playedAndAnalyzed: boolean;
}

interface PlaytestNote {
  id: string;
  gameName: string;
  createdAt: string;
  checklist: PlaytestChecklist;
  coreLoop: string;
  keyTakeaway: string;
}

const STORAGE_KEY = 'puzzleradar_playtest_notes_v1';

const PLAYBOOK_STEPS = [
  {
    num: '01',
    title: 'Spot Rising Games',
    subtitle: 'Rank Movers & AppMagic Free',
    desc: 'Filter daily +Δ / NEW chart movers across US, UK, JP, KR, VN or cross-check breakout curves on AppMagic Free.',
    icon: TrendingUp,
    accent: 'bg-indigo-50 text-indigo-600 border-indigo-100',
  },
  {
    num: '02',
    title: 'Check Store Traction',
    subtitle: 'Installs, Ratings & IAP Band',
    desc: 'Validate real scale via Google Play install tiers, total rating volume, star quality, and public IAP price range.',
    icon: BarChart2,
    accent: 'bg-sky-50 text-sky-600 border-sky-100',
  },
  {
    num: '03',
    title: 'Verify Ad Longevity',
    subtitle: 'Meta & TikTok Ad Library (>30d)',
    desc: 'Inspect active creatives on Meta & TikTok Ad Library. Creatives running 30+ days signal profitable paid UA.',
    icon: Megaphone,
    accent: 'bg-rose-50 text-rose-600 border-rose-100',
  },
  {
    num: '04',
    title: 'Playtest & Core Loop',
    subtitle: 'Hands-on Teardown & Takeaways',
    desc: 'Install and play 15 minutes: dissect onboarding feel, core loop, retention hooks, and log reusable design notes.',
    icon: Gamepad2,
    accent: 'bg-emerald-50 text-emerald-600 border-emerald-100',
  },
] as const;

const CHECKLIST_ITEMS: Array<{ key: keyof PlaytestChecklist; label: string }> = [
  { key: 'risingOnCharts', label: 'Rising on Charts' },
  { key: 'storeTractionChecked', label: 'Store Traction Checked' },
  { key: 'adsRunning30d', label: 'Ads Running >30d' },
  { key: 'playedAndAnalyzed', label: 'Played & Analyzed' },
];

const DEFAULT_CHECKLIST: PlaytestChecklist = {
  risingOnCharts: true,
  storeTractionChecked: false,
  adsRunning30d: false,
  playedAndAnalyzed: false,
};

function normalizeTitleKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '').trim();
}

function normalizeBaseTitle(name: string): string {
  const beforeDelimiter = (name || '').split(/[:\-–—(]/)[0] || name;
  return normalizeTitleKey(beforeDelimiter);
}

function normalizePublisherKey(sellerName: string): string {
  const cleaned = (sellerName || '')
    .toLowerCase()
    .replace(
      /\b(inc|ltd|llc|limited|corp|corporation|co|gmbh|pte|plc|srl|sa|bv|oyun|teknoloji|teknolojileri|anonim|sirketi|dijital|a\.?s\.?)\b/g,
      ' '
    )
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return cleaned.split(/\s+/).slice(0, 2).join('');
}

function buildDedupKey(
  name: string,
  sellerName: string,
  watchlistMatch?: WatchlistGame
): string {
  if (watchlistMatch) {
    return `wl:${watchlistMatch.slug}`;
  }
  const baseTitle = normalizeBaseTitle(name) || normalizeTitleKey(name);
  const basePub = normalizePublisherKey(sellerName);
  return basePub ? `app:${baseTitle}|${basePub}` : `app:${baseTitle}`;
}

function isUpdatedWithinDays(
  dateIso: string | null | undefined,
  snapshotDate: string,
  days: number
): boolean {
  if (!dateIso) return false;
  const d = new Date(dateIso).getTime();
  const ref = new Date(snapshotDate).getTime();
  if (Number.isNaN(d) || Number.isNaN(ref)) return false;
  const diffDays = (ref - d) / (1000 * 60 * 60 * 24);
  return diffDays >= -2 && diffDays <= days;
}

function buildRadarCandidates(
  data: MarketPayload,
  genreFilter: 'all' | GenreKey
): { isDayOneBaseline: boolean; candidates: RadarCandidate[] } {
  const isDayOneBaseline = data.meta.previousSnapshotDate === null;
  const genresToScan: GenreKey[] = genreFilter === 'all' ? GENRE_ORDER : [genreFilter];

  // Build quick Google Play lookups (preferring US USD pricing) to enrich Radar cards
  const gpUsById = new Map<string, GooglePlayChartEntry>();
  const gpUsByDedup = new Map<string, GooglePlayChartEntry>();
  const gpAnyByDedup = new Map<string, GooglePlayChartEntry>();

  for (const g of GENRE_ORDER) {
    for (const item of data.stores.googlePlay.us?.[g] || []) {
      gpUsById.set(item.id, item);
      const wlMatch = findWatchlistMatch(data.watchlist, undefined, item.id);
      const dKey = buildDedupKey(item.name, item.sellerName, wlMatch);
      if (!gpUsByDedup.has(dKey)) {
        gpUsByDedup.set(dKey, item);
      }
    }
  }

  for (const cc of COUNTRY_ORDER) {
    for (const g of GENRE_ORDER) {
      for (const item of data.stores.googlePlay[cc]?.[g] || []) {
        const wlMatch = findWatchlistMatch(data.watchlist, undefined, item.id);
        const dKey = buildDedupKey(item.name, item.sellerName, wlMatch);
        if (!gpAnyByDedup.has(dKey) || cc === 'us') {
          gpAnyByDedup.set(dKey, item);
        }
      }
    }
  }

  // Count distinct markets per (store, id)
  const marketReach = new Map<string, Set<CountryCode>>();
  for (const cc of COUNTRY_ORDER) {
    for (const g of genresToScan) {
      for (const ch of ['top_free', 'top_grossing'] as IosChartKey[]) {
        for (const item of data.stores.appleAppStore[cc]?.[g]?.[ch] || []) {
          const k = `ios:${item.id}`;
          if (!marketReach.has(k)) marketReach.set(k, new Set());
          marketReach.get(k)!.add(cc);
        }
      }
      for (const item of data.stores.googlePlay[cc]?.[g] || []) {
        const k = `gp:${item.id}`;
        if (!marketReach.has(k)) marketReach.set(k, new Set());
        marketReach.get(k)!.add(cc);
      }
    }
  }

  const candidateMap = new Map<string, RadarCandidate>();

  const considerCandidate = (cand: RadarCandidate) => {
    const existing = candidateMap.get(cand.key);
    if (!existing) {
      candidateMap.set(cand.key, cand);
      return;
    }
    if (cand.score > existing.score) {
      candidateMap.set(cand.key, {
        ...cand,
        installs: cand.installs || existing.installs,
        iapRaw: cand.iapRaw || existing.iapRaw,
        countriesCount: Math.max(cand.countriesCount, existing.countriesCount),
      });
    } else {
      candidateMap.set(cand.key, {
        ...existing,
        installs: existing.installs || cand.installs,
        iapRaw: existing.iapRaw || cand.iapRaw,
        countriesCount: Math.max(existing.countriesCount, cand.countriesCount),
      });
    }
  };

  // Scan Google Play first (rich installs + IAP range)
  for (const cc of COUNTRY_ORDER) {
    for (const g of genresToScan) {
      for (const item of data.stores.googlePlay[cc]?.[g] || []) {
        const isRising =
          item.rankDelta === 'NEW' ||
          (typeof item.rankDelta === 'number' && item.rankDelta >= 3) ||
          (typeof item.ratingDelta === 'number' && item.ratingDelta > 0);

        if (!isDayOneBaseline && !isRising) continue;

        const wl = findWatchlistMatch(data.watchlist, undefined, item.id);
        const dedupKey = buildDedupKey(item.name, item.sellerName, wl);
        const usGpMatch = gpUsById.get(item.id) || gpUsByDedup.get(dedupKey);
        const preferredIap =
          wl?.android?.inAppProductPrice ||
          usGpMatch?.inAppProductPrice ||
          item.inAppProductPrice;
        const preferredInstalls =
          wl?.android?.installs || usGpMatch?.installs || item.installs;

        const reach = marketReach.get(`gp:${item.id}`)?.size || 1;
        const recent = isUpdatedWithinDays(
          item.currentVersionReleaseDate,
          data.meta.snapshotDate,
          30
        );

        let signalLabel = `${reach}/5 Markets`;
        let signalTone: RadarCandidate['signalTone'] = 'indigo';
        if (!isDayOneBaseline) {
          if (item.rankDelta === 'NEW') {
            signalLabel = 'NEW on Chart';
            signalTone = 'amber';
          } else if (typeof item.rankDelta === 'number' && item.rankDelta >= 3) {
            signalLabel = `+${item.rankDelta} Rank`;
            signalTone = 'emerald';
          } else if (typeof item.ratingDelta === 'number' && item.ratingDelta > 0) {
            signalLabel = `+${formatCompactNumber(item.ratingDelta)} Ratings`;
            signalTone = 'sky';
          }
        } else if (wl) {
          signalLabel = reach >= 3 ? `Watchlist · ${reach}/5 Mkts` : 'Watchlist Benchmark';
          signalTone = 'indigo';
        } else if (reach >= 4) {
          signalLabel = `${reach}/5 Markets`;
          signalTone = 'emerald';
        } else if (recent) {
          signalLabel = 'Recently Updated';
          signalTone = 'sky';
        }

        const momentumScore = !isDayOneBaseline
          ? (item.rankDelta === 'NEW' ? 80 : typeof item.rankDelta === 'number' ? item.rankDelta * 12 : 0) +
            (typeof item.ratingDelta === 'number' ? Math.min(item.ratingDelta / 100, 40) : 0) +
            (25 - Math.min(item.rank, 25))
          : reach * 22 +
            (wl ? 28 : 0) +
            (recent ? 12 : 0) +
            (preferredInstalls ? 10 : 0) +
            (preferredIap ? 6 : 0) +
            (cc === 'us' ? 8 : 0) +
            (21 - Math.min(item.rank, 20));

        const baseDetail = gpEntryToDetail(item, cc, g, data.watchlist);

        considerCandidate({
          key: dedupKey,
          id: item.id,
          store: 'googlePlay',
          name: wl?.name || item.name,
          sellerName: item.sellerName,
          icon: item.icon,
          genre: g,
          country: cc,
          rank: item.rank,
          rankDelta: item.rankDelta,
          ratingDelta: item.ratingDelta,
          averageUserRating: item.averageUserRating,
          userRatingCount: item.userRatingCount,
          installs: preferredInstalls,
          iapRaw: preferredIap,
          formattedPrice: item.formattedPrice,
          updatedAt: item.currentVersionReleaseDate,
          countriesCount: reach,
          isWatchlist: Boolean(wl),
          isRecentlyUpdated: recent,
          signalLabel,
          signalTone,
          metaAdLibraryUrl: item.metaAdLibraryUrl,
          googleAdsTransparencyUrl: item.googleAdsTransparencyUrl,
          score: momentumScore,
          detail: {
            ...baseDetail,
            installs: preferredInstalls || baseDetail.installs,
            inAppProductPrice: preferredIap || baseDetail.inAppProductPrice,
          },
        });
      }
    }
  }

  // Scan Apple App Store (Top Free & Top Grossing)
  for (const cc of COUNTRY_ORDER) {
    for (const g of genresToScan) {
      for (const ch of ['top_grossing', 'top_free'] as IosChartKey[]) {
        for (const item of data.stores.appleAppStore[cc]?.[g]?.[ch] || []) {
          const isRising =
            item.rankDelta === 'NEW' ||
            (typeof item.rankDelta === 'number' && item.rankDelta >= 3) ||
            (typeof item.ratingDelta === 'number' && item.ratingDelta > 0);

          if (!isDayOneBaseline && !isRising) continue;

          const wl = findWatchlistMatch(data.watchlist, item.id, undefined);
          const dedupKey = buildDedupKey(item.name, item.sellerName, wl);
          const usGpMatch = gpUsByDedup.get(dedupKey);
          const anyGpMatch = gpAnyByDedup.get(dedupKey);
          const gpMatch = usGpMatch || anyGpMatch;

          const reach = marketReach.get(`ios:${item.id}`)?.size || 1;
          const recent = isUpdatedWithinDays(
            item.currentVersionReleaseDate,
            data.meta.snapshotDate,
            30
          );

          let signalLabel = `${reach}/5 Markets`;
          let signalTone: RadarCandidate['signalTone'] = 'indigo';
          if (!isDayOneBaseline) {
            if (item.rankDelta === 'NEW') {
              signalLabel = 'NEW on Chart';
              signalTone = 'amber';
            } else if (typeof item.rankDelta === 'number' && item.rankDelta >= 3) {
              signalLabel = `+${item.rankDelta} Rank`;
              signalTone = 'emerald';
            } else if (typeof item.ratingDelta === 'number' && item.ratingDelta > 0) {
              signalLabel = `+${formatCompactNumber(item.ratingDelta)} Ratings`;
              signalTone = 'sky';
            }
          } else if (wl) {
            signalLabel = reach >= 3 ? `Watchlist · ${reach}/5 Mkts` : 'Watchlist Benchmark';
            signalTone = 'indigo';
          } else if (reach >= 4) {
            signalLabel = `${reach}/5 Markets`;
            signalTone = 'emerald';
          } else if (recent) {
            signalLabel = 'Recently Updated';
            signalTone = 'sky';
          }

          const momentumScore = !isDayOneBaseline
            ? (item.rankDelta === 'NEW' ? 80 : typeof item.rankDelta === 'number' ? item.rankDelta * 12 : 0) +
              (typeof item.ratingDelta === 'number' ? Math.min(item.ratingDelta / 100, 40) : 0) +
              (31 - Math.min(item.rank, 30))
            : reach * 21 +
              (wl ? 26 : 0) +
              (recent ? 12 : 0) +
              (ch === 'top_grossing' ? 6 : 0) +
              (cc === 'us' ? 8 : 0) +
              (31 - Math.min(item.rank, 30)) * 0.6;

          const detail = iosEntryToDetail(item, cc, g, ch, data.watchlist);
          // Enrich installs/IAP prioritizing Watchlist & US Google Play (USD)
          const installs =
            wl?.android?.installs ||
            usGpMatch?.installs ||
            anyGpMatch?.installs ||
            null;
          const iapRaw =
            wl?.android?.inAppProductPrice ||
            usGpMatch?.inAppProductPrice ||
            anyGpMatch?.inAppProductPrice ||
            null;

          considerCandidate({
            key: dedupKey,
            id: item.id,
            store: 'appleAppStore',
            name: wl?.name || item.name,
            sellerName: item.sellerName,
            icon: item.artworkUrl512,
            genre: g,
            country: cc,
            chart: ch,
            rank: item.rank,
            rankDelta: item.rankDelta,
            ratingDelta: item.ratingDelta,
            averageUserRating: item.averageUserRating,
            userRatingCount: item.userRatingCount,
            installs,
            iapRaw,
            formattedPrice: item.formattedPrice,
            updatedAt: item.currentVersionReleaseDate,
            countriesCount: reach,
            isWatchlist: Boolean(wl),
            isRecentlyUpdated: recent,
            signalLabel,
            signalTone,
            metaAdLibraryUrl: item.metaAdLibraryUrl,
            googleAdsTransparencyUrl: item.googleAdsTransparencyUrl,
            score: momentumScore,
            detail: {
              ...detail,
              installs: detail.installs || installs,
              inAppProductPrice: iapRaw || detail.inAppProductPrice,
              googlePlayUrl: detail.googlePlayUrl || gpMatch?.trackViewUrl || null,
            },
          });
        }
      }
    }
  }

  const sorted = Array.from(candidateMap.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 12);

  return { isDayOneBaseline, candidates: sorted };
}

function loadSavedNotes(): PlaytestNote[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function formatNoteAsMarkdown(note: PlaytestNote): string {
  const c = note.checklist;
  const box = (done: boolean) => (done ? '[x]' : '[ ]');
  return [
    `### Playtest Brief: ${note.gameName}`,
    `_Logged via PuzzleRadar · ${formatDateShort(note.createdAt)}_`,
    '',
    '**4-Step Funnel Checklist:**',
    `- ${box(c.risingOnCharts)} Rising on Charts`,
    `- ${box(c.storeTractionChecked)} Store Traction Checked`,
    `- ${box(c.adsRunning30d)} Ads Running >30d`,
    `- ${box(c.playedAndAnalyzed)} Played & Analyzed`,
    '',
    `**Core Loop:** ${note.coreLoop.trim() || '—'}`,
    `**Key Takeaway:** ${note.keyTakeaway.trim() || '—'}`,
  ].join('\n');
}

const SIGNAL_STYLES: Record<RadarCandidate['signalTone'], string> = {
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
  amber: 'bg-amber-50 text-amber-700 border-amber-200/80',
  indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200/80',
  sky: 'bg-sky-50 text-sky-700 border-sky-200/80',
};

export function InsightsTab({ data, onSelectGame }: InsightsTabProps) {
  const [genreFilter, setGenreFilter] = useState<'all' | GenreKey>('all');

  // Local Scratchpad state
  const [notes, setNotes] = useState<PlaytestNote[]>(() =>
    typeof window !== 'undefined' ? loadSavedNotes() : []
  );
  const [gameName, setGameName] = useState('');
  const [checklist, setChecklist] = useState<PlaytestChecklist>(DEFAULT_CHECKLIST);
  const [coreLoop, setCoreLoop] = useState('');
  const [keyTakeaway, setKeyTakeaway] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
    } catch {
      // Ignore storage quota / private mode errors
    }
  }, [notes]);

  const { isDayOneBaseline, candidates } = useMemo(
    () => buildRadarCandidates(data, genreFilter),
    [data, genreFilter]
  );

  const watchlistBySlug = useMemo(() => {
    const map = new Map<string, WatchlistGame>();
    for (const w of data.watchlist) {
      map.set(w.slug, w);
    }
    return map;
  }, [data.watchlist]);

  const handleSaveNote = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = gameName.trim();
    if (!trimmedName) return;

    const newNote: PlaytestNote = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      gameName: trimmedName,
      createdAt: new Date().toISOString(),
      checklist: { ...checklist },
      coreLoop: coreLoop.trim(),
      keyTakeaway: keyTakeaway.trim(),
    };

    setNotes((prev) => [newNote, ...prev]);
    setGameName('');
    setChecklist(DEFAULT_CHECKLIST);
    setCoreLoop('');
    setKeyTakeaway('');
  };

  const handleDeleteNote = (id: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== id));
  };

  const handleCopyMarkdown = async (note: PlaytestNote) => {
    const md = formatNoteAsMarkdown(note);
    try {
      await navigator.clipboard.writeText(md);
      setCopiedId(note.id);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === note.id ? null : cur));
      }, 2000);
    } catch {
      // Fallback copy via temporary textarea
      const ta = document.createElement('textarea');
      ta.value = md;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedId(note.id);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === note.id ? null : cur));
      }, 2000);
    }
  };

  return (
    <div className="space-y-8">
      {/* SECTION 1: 4-Step Market Playbook Strip */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Compass className="w-4.5 h-4.5 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900">
                4-Step Market Research Playbook
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Repeatable studio workflow from chart breakout detection to hands-on Core Loop teardown.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {PLAYBOOK_STEPS.map((step) => {
            const Icon = step.icon;
            return (
              <div
                key={step.num}
                className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs hover:border-indigo-200 transition-colors flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-extrabold tracking-widest text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-100">
                      STEP {step.num}
                    </span>
                    <div
                      className={`w-8 h-8 rounded-xl border flex items-center justify-center ${step.accent}`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">{step.title}</h3>
                  <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                    {step.subtitle}
                  </p>
                  <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                    {step.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 2: Rising & High-Signal Radar (Steps 1–3) */}
      <section className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Flame className="w-4.5 h-4.5 text-amber-500" />
                <h2 className="text-base font-bold text-slate-900">
                  Rising &amp; High-Signal Radar
                </h2>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                  Steps 01 → 03
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Spot momentum, verify install tiers &amp; IAP range, then jump directly into AppMagic, Meta, TikTok &amp; Google Ads.
              </p>
            </div>

            {/* Genre quick filter */}
            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs self-start lg:self-auto">
              <button
                type="button"
                onClick={() => setGenreFilter('all')}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                  genreFilter === 'all'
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
                  onClick={() => setGenreFilter(g)}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                    genreFilter === g
                      ? 'bg-white text-indigo-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {GENRE_META[g].label}
                </button>
              ))}
            </div>
          </div>

          {isDayOneBaseline && (
            <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-amber-50/80 border border-amber-200/80 text-xs text-amber-900">
              <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                <strong>Day-1 Baseline:</strong> Showing high-signal multi-market &amp; recently updated candidates; switches to live Rank Movers automatically on Day 2+.
              </span>
            </div>
          )}
        </div>

        {candidates.length === 0 ? (
          <div className="px-6 py-12 text-center text-xs text-slate-500">
            No rising candidates detected for this genre in the current snapshot.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {candidates.map((cand) => {
              const iapDisplay = formatIapPrice(
                cand.iapRaw,
                cand.formattedPrice || 'Free'
              );
              const iapTitle = cand.iapRaw || cand.formattedPrice || 'Free';

              return (
                <div
                  key={cand.key}
                  className="px-5 sm:px-6 py-4 hover:bg-slate-50/70 transition-colors flex flex-col xl:flex-row xl:items-center justify-between gap-4"
                >
                  {/* Left: Game Identity & Signal */}
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <AppIcon src={cand.icon} name={cand.name} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectGame(cand.detail)}
                          className="text-sm font-bold text-slate-900 hover:text-indigo-700 text-left truncate max-w-[260px] cursor-pointer"
                        >
                          {cand.name}
                        </button>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border ${SIGNAL_STYLES[cand.signalTone]}`}
                        >
                          {cand.signalLabel}
                        </span>
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-600">
                          {GENRE_META[cand.genre].label}
                        </span>
                        {cand.rankDelta !== null && (
                          <RankDeltaBadge delta={cand.rankDelta} />
                        )}
                      </div>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {cand.sellerName} · Updated {formatDateShort(cand.updatedAt)}
                      </p>

                      {/* Traction Strip: Installs / Ratings / IAP */}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-2 text-xs">
                        <div className="inline-flex items-center gap-1 text-slate-700">
                          <span className="text-[11px] text-slate-400">Traction:</span>
                          {cand.installs ? (
                            <span className="font-bold text-emerald-700">
                              {cand.installs} installs
                            </span>
                          ) : (
                            <span className="font-semibold text-slate-800">
                              {formatCompactNumber(cand.userRatingCount)} ratings
                            </span>
                          )}
                        </div>

                        <div className="inline-flex items-center gap-1 text-slate-700">
                          <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                          <span className="font-bold text-slate-900">
                            {cand.averageUserRating !== null
                              ? cand.averageUserRating.toFixed(2)
                              : '—'}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            ({formatCompactNumber(cand.userRatingCount)})
                          </span>
                        </div>

                        <div
                          className="inline-flex items-center gap-1 text-slate-700 max-w-[200px]"
                          title={iapTitle}
                        >
                          <span className="text-[11px] text-slate-400 shrink-0">IAP:</span>
                          <span className="font-semibold text-slate-800 truncate">
                            {iapDisplay}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Right: 5 Quick Action Buttons */}
                  <div className="flex flex-wrap items-center gap-1.5 pl-14 xl:pl-0 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelectGame(cand.detail)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-indigo-600 text-white hover:bg-indigo-700 transition-colors cursor-pointer shadow-2xs"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Inspect
                    </button>

                    <a
                      href={buildAppMagicUrl(cand.name)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-violet-50 text-violet-700 hover:bg-violet-100 border border-violet-200/70 transition-colors"
                      title={`Search "${cand.name}" on AppMagic Free`}
                    >
                      <BarChart2 className="w-3 h-3" />
                      AppMagic
                    </a>

                    <a
                      href={cand.metaAdLibraryUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200/70 transition-colors"
                      title={`Check "${cand.name}" ads on Meta Ad Library`}
                    >
                      <Megaphone className="w-3 h-3" />
                      Meta Ads
                    </a>

                    <a
                      href={buildTikTokAdLibraryUrl(cand.name)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200/70 transition-colors"
                      title={`Check "${cand.name}" ads on TikTok Ad Library`}
                    >
                      <PlayCircle className="w-3 h-3" />
                      TikTok Ads
                    </a>

                    <a
                      href={cand.googleAdsTransparencyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200 transition-colors"
                      title={`Check "${cand.name}" ads on Google Ads Transparency`}
                    >
                      <Search className="w-3 h-3" />
                      Google Ads
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* SECTION 3: Core Loop Teardowns & Playtest Scratchpad (Step 4) */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="w-4.5 h-4.5 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900">
                Core Loop Teardowns (Step 04 Reference Benchmarks)
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Hands-on deconstruction of 6 key puzzle benchmarks — pair with Inspect Live Data to compare real ratings, screenshots &amp; 1–2★ reviews.
            </p>
          </div>
        </div>

        {/* 5 Teardown Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {CORE_LOOP_TEARDOWNS.map((td) => {
            const wl = watchlistBySlug.get(td.id);
            const icon = wl?.ios?.artworkUrl512 || wl?.android?.icon || null;
            const iapRaw = wl?.android?.inAppProductPrice || null;
            const metaUrl =
              wl?.metaAdLibraryUrl ||
              `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=ALL&q=${encodeURIComponent(
                td.name
              )}`;

            return (
              <article
                key={td.id}
                className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs hover:border-indigo-200 transition-colors overflow-hidden flex flex-col"
              >
                {/* Header */}
                <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3 bg-slate-50/50">
                  <div className="flex items-start gap-3 min-w-0">
                    <AppIcon src={icon} name={td.name} size="md" />
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-slate-900 truncate">
                        {td.name}
                      </h3>
                      <span className="inline-block mt-0.5 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-100">
                        {td.subgenre}
                      </span>
                      {wl && (
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-1.5 text-[11px] text-slate-500">
                          <span>
                            iOS <strong className="text-slate-700">★ {wl.summary.iosRating?.toFixed(2) ?? '—'}</strong>
                          </span>
                          <span>
                            Android <strong className="text-slate-700">★ {wl.summary.androidRating?.toFixed(2) ?? '—'}</strong>
                          </span>
                          <span title={iapRaw || 'Free'}>
                            IAP <strong className="text-emerald-700">{formatIapPrice(iapRaw)}</strong>
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Body */}
                <div className="p-5 space-y-4 flex-1 text-xs">
                  {/* Core Loop Steps */}
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                      Core Loop Flow
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {td.coreLoop.map((stepText, idx) => (
                        <div key={idx} className="inline-flex items-center gap-1.5 max-w-full">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/80 text-slate-700 leading-snug">
                            <span className="w-4 h-4 rounded-full bg-indigo-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <span>{stepText}</span>
                          </span>
                          {idx < td.coreLoop.length - 1 && (
                            <ArrowRight className="w-3.5 h-3.5 text-slate-300 shrink-0 hidden sm:block" />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Retention / Monetization / Ad Angle */}
                  <div className="space-y-2.5 text-slate-600 leading-relaxed">
                    <div>
                      <span className="font-bold text-slate-800">Retention Hook: </span>
                      {td.retentionHook}
                    </div>
                    <div>
                      <span className="font-bold text-slate-800">Monetization Mix: </span>
                      {td.monetizationMix}
                    </div>
                    <div>
                      <span className="font-bold text-slate-800">Ad Creative Angle: </span>
                      {td.adAngle}
                    </div>
                  </div>

                  {/* Studio Takeaway Box */}
                  <div className="p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-100 text-indigo-950 leading-relaxed">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 mb-1">
                      Market Takeaway for Logic / Progression Puzzles
                    </div>
                    <p>{td.marketTakeaway}</p>
                  </div>
                </div>

                {/* Footer Actions */}
                <div className="px-5 py-3 bg-slate-50/70 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  {wl ? (
                    <button
                      type="button"
                      onClick={() => onSelectGame(watchlistToDetail(wl))}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 transition-colors cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Inspect Live Data
                    </button>
                  ) : (
                    <span />
                  )}

                  <div className="inline-flex items-center gap-1.5">
                    <a
                      href={metaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white text-indigo-700 hover:bg-indigo-50 border border-slate-200 transition-colors"
                    >
                      <Megaphone className="w-3 h-3" />
                      Meta Ads
                      <ExternalLink className="w-2.5 h-2.5 opacity-60" />
                    </a>
                    <a
                      href={buildTikTokAdLibraryUrl(td.name)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white text-rose-700 hover:bg-rose-50 border border-slate-200 transition-colors"
                    >
                      <PlayCircle className="w-3 h-3" />
                      TikTok Ads
                      <ExternalLink className="w-2.5 h-2.5 opacity-60" />
                    </a>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* Quick Playtest Note (Local Scratchpad) */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/60">
            <div>
              <div className="flex items-center gap-2">
                <NotebookPen className="w-4.5 h-4.5 text-indigo-600" />
                <h3 className="text-base font-bold text-slate-900">
                  Quick Playtest Note (Local Scratchpad)
                </h3>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Log hands-on playtest notes locally in your browser and copy formatted Markdown briefs for team chat.
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-600 bg-white border border-slate-200 px-3 py-1 rounded-full self-start sm:self-auto">
              {notes.length} Saved {notes.length === 1 ? 'Note' : 'Notes'}
            </span>
          </div>

          <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Form */}
            <form onSubmit={handleSaveNote} className="lg:col-span-5 space-y-4">
              <div>
                <label
                  htmlFor="playtest-game-name"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Game Name <span className="text-rose-500">*</span>
                </label>
                <input
                  id="playtest-game-name"
                  type="text"
                  required
                  value={gameName}
                  onChange={(e) => setGameName(e.target.value)}
                  placeholder="e.g. Tidy Room! or Connect Master"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 outline-none text-xs text-slate-900"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                  4-Step Verification Checklist
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {CHECKLIST_ITEMS.map((item) => {
                    const checked = checklist[item.key];
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() =>
                          setChecklist((prev) => ({
                            ...prev,
                            [item.key]: !prev[item.key],
                          }))
                        }
                        className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-left text-xs font-medium transition-colors cursor-pointer ${
                          checked
                            ? 'bg-indigo-50 border-indigo-200 text-indigo-800'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {checked ? (
                          <CheckSquare className="w-4 h-4 text-indigo-600 shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="playtest-core-loop"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Core Loop
                </label>
                <input
                  id="playtest-core-loop"
                  type="text"
                  value={coreLoop}
                  onChange={(e) => setCoreLoop(e.target.value)}
                  placeholder="e.g. Solve grid -> Earn stars -> Unlock themed chapter"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 outline-none text-xs text-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="playtest-takeaway"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Key Takeaway
                </label>
                <textarea
                  id="playtest-takeaway"
                  rows={3}
                  value={keyTakeaway}
                  onChange={(e) => setKeyTakeaway(e.target.value)}
                  placeholder="What makes the onboarding, difficulty curve, or monetization work (or fail)?"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50/70 focus:bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 outline-none text-xs text-slate-900 resize-y"
                />
              </div>

              <button
                type="submit"
                disabled={!gameName.trim()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Save Playtest Note
              </button>
            </form>

            {/* Saved Notes List */}
            <div className="lg:col-span-7 flex flex-col">
              {notes.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center p-8 rounded-2xl border border-dashed border-slate-200 bg-slate-50/50">
                  <NotebookPen className="w-8 h-8 text-slate-300 mb-2" />
                  <p className="text-sm font-semibold text-slate-700">
                    No playtest notes saved yet
                  </p>
                  <p className="text-xs text-slate-500 mt-1 max-w-sm">
                    Pick a rising candidate above, run through the 4-step checklist, and log your Core Loop takeaway here. Notes auto-save in your browser.
                  </p>
                </div>
              ) : (
                <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1 scrollbar-thin">
                  {notes.map((note) => {
                    const doneCount = CHECKLIST_ITEMS.filter(
                      (item) => note.checklist[item.key]
                    ).length;
                    const isCopied = copiedId === note.id;

                    return (
                      <div
                        key={note.id}
                        className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/50 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <h4 className="text-sm font-bold text-slate-900">
                                {note.gameName}
                              </h4>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-100">
                                {doneCount}/4 steps
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              {formatDateShort(note.createdAt)}
                            </p>
                          </div>

                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleCopyMarkdown(note)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                                isCopied
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-white text-slate-700 hover:text-indigo-700 hover:border-indigo-300 border-slate-200'
                              }`}
                            >
                              {isCopied ? (
                                <>
                                  <Check className="w-3 h-3" />
                                  Copied!
                                </>
                              ) : (
                                <>
                                  <ClipboardCopy className="w-3 h-3" />
                                  Copy Markdown
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteNote(note.id)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                              aria-label={`Delete note for ${note.gameName}`}
                              title="Delete note"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Checklist Pills */}
                        <div className="flex flex-wrap gap-1.5">
                          {CHECKLIST_ITEMS.map((item) => {
                            const checked = note.checklist[item.key];
                            return (
                              <span
                                key={item.key}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                                  checked
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                                    : 'bg-white text-slate-400 border border-slate-200/80 line-through'
                                }`}
                              >
                                {item.label}
                              </span>
                            );
                          })}
                        </div>

                        {note.coreLoop && (
                          <div className="text-xs text-slate-700">
                            <span className="font-semibold text-slate-900">Core Loop: </span>
                            {note.coreLoop}
                          </div>
                        )}
                        {note.keyTakeaway && (
                          <div className="text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                            <span className="font-semibold text-slate-900">Key Takeaway: </span>
                            {note.keyTakeaway}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
