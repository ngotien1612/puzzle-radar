import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CalendarDays,
  Flame,
  Info,
  Lightbulb,
  Radar,
  RefreshCw,
  ShieldCheck,
  Trophy,
} from 'lucide-react';
import type { MarketPayload, SelectedGameDetail } from './types/market';
import { DataNotesModal } from './components/DataNotesModal';
import { GameDetailDrawer } from './components/GameDetailDrawer';
import { InsightsTab } from './components/InsightsTab';
import { MarketPulseTab } from './components/MarketPulseTab';
import { NewAndRisingTab } from './components/NewAndRisingTab';
import { TopChartsTab } from './components/TopChartsTab';
import { WatchlistTab } from './components/WatchlistTab';
import { formatDateShort } from './utils/marketHelpers';

type TabKey = 'pulse' | 'rising' | 'charts' | 'watchlist' | 'insights';

const TABS: Array<{ key: TabKey; label: string; icon: typeof Activity }> = [
  { key: 'pulse', label: 'Market Pulse', icon: Activity },
  { key: 'rising', label: 'New & Rising', icon: Flame },
  { key: 'charts', label: 'Top Charts', icon: Trophy },
  { key: 'watchlist', label: 'Watchlist', icon: ShieldCheck },
  { key: 'insights', label: 'Insights', icon: Lightbulb },
];

export default function App() {
  const [data, setData] = useState<MarketPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('pulse');
  const [notesOpen, setNotesOpen] = useState(false);
  const [selectedGame, setSelectedGame] = useState<SelectedGameDetail | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const url = `${import.meta.env.BASE_URL}data/latest.json`;
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} loading ${url}`);
      }
      const json: MarketPayload = await res.json();
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load market data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activeTab]);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      {/* Sticky SaaS Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
            {/* Brand */}
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm shadow-indigo-600/20">
                <Radar className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-extrabold tracking-tight text-slate-900 leading-none">
                    PuzzleRadar
                  </h1>
                  {data && (
                    <span
                      className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/70"
                      title={`Generated at ${data.meta.generatedAt}`}
                    >
                      <CalendarDays className="w-3 h-3" />
                      {formatDateShort(data.meta.snapshotDate)}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Mobile Puzzle Market Intelligence
                </p>
              </div>
            </div>

            {/* Right controls: Tabs on lg+, Data Notes button */}
            <div className="flex items-center gap-2">
              <nav
                className="hidden md:inline-flex items-center rounded-xl bg-slate-100 p-1"
                aria-label="Primary navigation"
              >
                {TABS.map((t) => {
                  const Icon = t.icon;
                  const active = activeTab === t.key;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => setActiveTab(t.key)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        active
                          ? 'bg-white text-indigo-700 shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {t.label}
                    </button>
                  );
                })}
              </nav>

              {data && (
                <button
                  type="button"
                  onClick={() => setNotesOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/50 text-xs font-semibold text-slate-700 hover:text-indigo-700 transition-colors cursor-pointer"
                  title="Data Sources & Methodology Notes"
                >
                  <Info className="w-4 h-4 text-indigo-600" />
                  <span className="hidden sm:inline">Data Notes</span>
                </button>
              )}
            </div>
          </div>

          {/* Mobile Tabs Bar + Snapshot Date */}
          <div className="flex md:hidden items-center justify-between gap-2 pb-3 overflow-x-auto">
            <nav className="inline-flex items-center rounded-xl bg-slate-100 p-1 shrink-0">
              {TABS.map((t) => {
                const Icon = t.icon;
                const active = activeTab === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setActiveTab(t.key)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      active
                        ? 'bg-white text-indigo-700 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </nav>
            {data && (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-emerald-50 text-emerald-700 shrink-0">
                {data.meta.snapshotDate}
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {loading && (
          <div className="space-y-5 animate-pulse">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-28 rounded-2xl bg-white border border-slate-200/80"
                />
              ))}
            </div>
            <div className="h-96 rounded-2xl bg-white border border-slate-200/80" />
          </div>
        )}

        {!loading && error && (
          <div className="max-w-lg mx-auto my-12 bg-white rounded-2xl border border-rose-200 p-6 text-center shadow-2xs">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
              <AlertCircle className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-slate-900">
              Unable to load market snapshot
            </h2>
            <p className="text-xs text-slate-600 mt-1.5">{error}</p>
            <button
              type="button"
              onClick={() => void loadData()}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
          </div>
        )}

        {!loading && !error && data && (
          <>
            {activeTab === 'pulse' && (
              <MarketPulseTab
                data={data}
                onSelectGame={setSelectedGame}
                onNavigateTab={(t) => setActiveTab(t)}
              />
            )}
            {activeTab === 'rising' && (
              <NewAndRisingTab data={data} onSelectGame={setSelectedGame} />
            )}
            {activeTab === 'charts' && (
              <TopChartsTab data={data} onSelectGame={setSelectedGame} />
            )}
            {activeTab === 'watchlist' && (
              <WatchlistTab data={data} onSelectGame={setSelectedGame} />
            )}
            {activeTab === 'insights' && (
              <InsightsTab data={data} onSelectGame={setSelectedGame} />
            )}
          </>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200/70 bg-white mt-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            <strong>PuzzleRadar</strong> · Public Store Intelligence for Mobile Puzzle Studios
          </span>
          {data && (
            <span>
              Snapshot {data.meta.snapshotDate} · {data.meta.countries.length} Markets · 0 Mock Data
            </span>
          )}
        </div>
      </footer>

      {/* Modals & Drawers */}
      {data && (
        <DataNotesModal
          open={notesOpen}
          onClose={() => setNotesOpen(false)}
          meta={data.meta}
        />
      )}
      <GameDetailDrawer
        game={selectedGame}
        onClose={() => setSelectedGame(null)}
      />
    </div>
  );
}
