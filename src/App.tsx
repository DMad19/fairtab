import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  RefreshCw,
  Shuffle,
  Sparkles,
  Users,
  Wine,
  Utensils,
  Terminal,
} from 'lucide-react';
import {
  calculateSplit,
  clampBillInputs,
  DEFAULT_BILL_INPUTS,
  formatINR,
  formatWhatsAppSummary,
  type BillInputs,
  type SplitMode,
} from './lib/splitMath';
import {
  getTelemetryLog,
  initFlagsmith,
  subscribeTelemetryLog,
  switchToNewRandomUser,
  trackModeToggled,
  trackSplitCopied,
  variantToSplitMode,
  type FlagsmithSessionState,
  type TelemetryLogEntry,
} from './lib/flagsmithClient';

interface Preset {
  label: string;
  inputs: BillInputs;
}

const PRESETS: Preset[] = [
  { label: 'Friday Pub Night', inputs: DEFAULT_BILL_INPUTS },
  { label: 'All Drinkers', inputs: { foodTotal: 3000, alcoholTotal: 2400, totalPeople: 4, drinkers: 4 } },
  { label: 'Zero Alcohol', inputs: { foodTotal: 2400, alcoholTotal: 0, totalPeople: 4, drinkers: 0 } },
];

export default function App() {
  const [inputs, setInputs] = useState<BillInputs>(DEFAULT_BILL_INPUTS);
  const [session, setSession] = useState<FlagsmithSessionState | null>(null);
  const [activeMode, setActiveMode] = useState<SplitMode>('equal');
  const [copied, setCopied] = useState(false);
  const [switchingUser, setSwitchingUser] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [logs, setLogs] = useState<TelemetryLogEntry[]>(() => getTelemetryLog());

  useEffect(() => {
    const unsubscribe = subscribeTelemetryLog(() => {
      setLogs(getTelemetryLog());
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    let active = true;
    initFlagsmith().then((nextSession) => {
      if (!active) return;
      setSession(nextSession);
      setActiveMode(variantToSplitMode(nextSession.variant));
    });
    return () => {
      active = false;
    };
  }, []);

  const result = useMemo(() => calculateSplit(inputs), [inputs]);
  const whatsappText = useMemo(
    () => formatWhatsAppSummary(result, activeMode),
    [result, activeMode],
  );

  function updateField(field: keyof BillInputs, rawValue: string) {
    const parsed = rawValue === '' ? 0 : Number(rawValue);
    setInputs((prev) => clampBillInputs({ ...prev, [field]: parsed }));
    setCopied(false);
  }

  async function handleToggleMode() {
    const nextMode: SplitMode = activeMode === 'equal' ? 'fair' : 'equal';
    const previousMode = activeMode;
    setActiveMode(nextMode);
    setCopied(false);
    if (session) {
      await trackModeToggled(session.identity, previousMode, nextMode, session.variant);
    }
  }

  async function handleCopyForWhatsApp() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(whatsappText);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }

    if (session) {
      await trackSplitCopied(session.identity, activeMode, session.variant);
    }
  }

  async function handleNewRandomUser() {
    setSwitchingUser(true);
    setCopied(false);
    try {
      const nextSession = await switchToNewRandomUser();
      setSession(nextSession);
      setActiveMode(variantToSplitMode(nextSession.variant));
    } finally {
      setSwitchingUser(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <header className="border-b border-slate-800/80 bg-slate-900/60 backdrop-blur">
        <div className="mx-auto max-w-2xl px-4 py-4 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-bold">
                ₹
              </span>
              <h1 className="text-lg font-bold tracking-tight text-white">FairTab</h1>
              <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs font-medium text-slate-300 border border-slate-700">
                Party Bill Splitter
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Separate food &amp; alcohol fairly — A/B tested via self-hosted Flagsmith
            </p>
          </div>
          <a
            href="http://localhost:8000"
            target="_blank"
            rel="noreferrer"
            className="shrink-0 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition"
          >
            Flagsmith UI ↗
          </a>
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6 space-y-5">
        {session?.errorMessage && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
            <div>
              <span className="font-semibold">Flagsmith local fallback:</span>{' '}
              {session.errorMessage}
            </div>
          </div>
        )}

        {/* Preset pills */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-400 mr-1">Quick scenarios:</span>
          {PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setInputs(preset.inputs);
                setCopied(false);
              }}
              className="rounded-full border border-slate-700/80 bg-slate-900 px-3 py-1 text-xs font-medium text-slate-300 hover:border-emerald-500/50 hover:text-white transition cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Inputs Card */}
        <section
          aria-label="Bill Inputs"
          className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 shadow-xl shadow-black/30 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
              1. Enter Group Bill
            </h2>
            <span className="text-xs font-medium text-slate-400">
              Total:{' '}
              <strong className="text-white">{formatINR(result.grandTotal)}</strong>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <Utensils className="h-3.5 w-3.5 text-emerald-400" />
                Food &amp; Tax Total (₹)
              </span>
              <input
                type="number"
                min={0}
                step="50"
                aria-label="Food & Tax Total"
                value={inputs.foodTotal}
                onChange={(e) => updateField('foodTotal', e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-base font-semibold text-white focus:border-emerald-500 focus:outline-none"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <Wine className="h-3.5 w-3.5 text-amber-400" />
                Alcohol Total (₹)
              </span>
              <input
                type="number"
                min={0}
                step="50"
                aria-label="Alcohol Total"
                value={inputs.alcoholTotal}
                onChange={(e) => updateField('alcoholTotal', e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-base font-semibold text-white focus:border-emerald-500 focus:outline-none"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <Users className="h-3.5 w-3.5 text-sky-400" />
                Total People
              </span>
              <input
                type="number"
                min={1}
                step={1}
                aria-label="Total People"
                value={inputs.totalPeople}
                onChange={(e) => updateField('totalPeople', e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-base font-semibold text-white focus:border-emerald-500 focus:outline-none"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="flex items-center justify-between text-xs font-medium text-slate-300">
                <span className="flex items-center gap-1.5">
                  <Wine className="h-3.5 w-3.5 text-rose-400" />
                  Number of Drinkers
                </span>
                <span className="text-[11px] text-slate-400">
                  {result.nonDrinkers} non-{result.nonDrinkers === 1 ? 'drinker' : 'drinkers'}
                </span>
              </span>
              <input
                type="number"
                min={0}
                max={inputs.totalPeople}
                step={1}
                aria-label="Number of Drinkers"
                value={inputs.drinkers}
                onChange={(e) => updateField('drinkers', e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-base font-semibold text-white focus:border-emerald-500 focus:outline-none"
              />
            </label>
          </div>
        </section>

        {/* Split Result Card (Driven by Flagsmith Experiment) */}
        <section
          aria-label="Split Breakdown"
          className={`rounded-2xl border p-5 shadow-xl shadow-black/30 space-y-5 transition ${
            activeMode === 'fair'
              ? 'border-emerald-500/40 bg-gradient-to-br from-emerald-950/40 via-slate-900 to-slate-900'
              : 'border-sky-500/40 bg-gradient-to-br from-sky-950/35 via-slate-900 to-slate-900'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles
                className={`h-4 w-4 ${
                  activeMode === 'fair' ? 'text-emerald-400' : 'text-sky-400'
                }`}
              />
              <h2 className="text-sm font-semibold uppercase tracking-wider text-white">
                {activeMode === 'fair' ? 'Fair Split' : 'Equal Split'}
              </h2>
            </div>

            <button
              type="button"
              onClick={handleToggleMode}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white transition cursor-pointer"
            >
              <Shuffle className="h-3.5 w-3.5" />
              {activeMode === 'equal'
                ? 'Wait — split alcohol separately?'
                : 'Just split equally'}
            </button>
          </div>

          {activeMode === 'equal' ? (
            <div className="rounded-xl border border-sky-500/25 bg-slate-950/60 p-5 text-center space-y-1">
              <p className="text-xs font-medium uppercase tracking-wider text-sky-300">
                Everyone pays ({result.totalPeople}{' '}
                {result.totalPeople === 1 ? 'person' : 'people'})
              </p>
              <p className="text-4xl font-extrabold tracking-tight text-white">
                {formatINR(result.equalPerPerson)}
              </p>
              <p className="text-xs text-slate-400 pt-1">
                Includes both food ({formatINR(result.foodTotal)}) and alcohol (
                {formatINR(result.alcoholTotal)}) divided equally
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-emerald-500/25 bg-slate-950/60 p-4">
                  <p className="text-xs font-medium uppercase tracking-wider text-emerald-300">
                    Drinkers ({result.drinkers})
                  </p>
                  <p className="mt-1 text-3xl font-extrabold tracking-tight text-white">
                    {result.drinkers > 0 ? formatINR(result.drinkerShare) : '—'}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    {result.drinkers > 0
                      ? 'Food share + split of alcohol'
                      : 'No drinkers in group'}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-700/80 bg-slate-950/60 p-4">
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-300">
                    Non-Drinkers ({result.nonDrinkers})
                  </p>
                  <p className="mt-1 text-3xl font-extrabold tracking-tight text-white">
                    {result.nonDrinkers > 0 ? formatINR(result.nonDrinkerShare) : '—'}
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    {result.nonDrinkers > 0
                      ? 'Food & tax share only'
                      : 'Everyone had drinks'}
                  </p>
                </div>
              </div>

              {result.hasUnassignedAlcohol && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-400" />
                  <span>
                    0 drinkers selected — alcohol total ({formatINR(result.alcoholTotal)})
                    has no drinkers to split across. Increase drinkers or set alcohol to ₹0.
                  </span>
                </div>
              )}
            </div>
          )}

          {/* WhatsApp Preview */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              WhatsApp Message Preview
            </p>
            <pre className="whitespace-pre-wrap font-sans text-xs text-slate-200 leading-relaxed">
              {whatsappText}
            </pre>
          </div>

          <button
            type="button"
            onClick={handleCopyForWhatsApp}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400 active:scale-[0.99] transition cursor-pointer shadow-lg shadow-emerald-500/20"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4" />
                Copied! Ready to paste in WhatsApp
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                Copy Split for WhatsApp
              </>
            )}
          </button>
        </section>
      </main>

      {/* Judge Demo & Debug Footer Bar */}
      <footer className="border-t border-slate-800 bg-slate-900/90">
        <div className="mx-auto max-w-2xl px-4 py-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium border ${
                  session?.connected
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    session?.connected ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                {session?.connected ? 'Flagsmith Connected' : 'Local Fallback'}
              </span>

              <span className="rounded-md bg-slate-800 px-2 py-1 font-mono text-[11px] text-slate-300">
                id: {session?.identity ?? 'loading...'}
              </span>

              <span
                data-testid="assigned-variant"
                className={`rounded-md px-2 py-1 font-mono text-[11px] font-semibold ${
                  session?.variant === 'fair_first'
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                }`}
              >
                variant: {session?.variant ?? 'loading...'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowLogs((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:text-white cursor-pointer"
              >
                <Terminal className="h-3 w-3" />
                Events ({logs.length})
              </button>

              <button
                type="button"
                onClick={handleNewRandomUser}
                disabled={switchingUser}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800 px-3 py-1 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50 transition cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${switchingUser ? 'animate-spin' : ''}`} />
                New Random User
              </button>
            </div>
          </div>

          {showLogs && (
            <div className="rounded-xl border border-slate-800 bg-slate-950 p-2.5 max-h-36 overflow-y-auto font-mono text-[11px] space-y-1">
              {logs.length === 0 ? (
                <p className="text-slate-500">No Flagsmith events recorded yet.</p>
              ) : (
                logs.map((entry) => (
                  <div key={entry.id} className="flex items-center gap-2 text-slate-300">
                    <span className="text-slate-500 shrink-0">{entry.timestamp}</span>
                    <span className="text-emerald-400 shrink-0">{entry.event}</span>
                    <span className="text-slate-400 truncate">
                      [{entry.identity}] {entry.detail}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </footer>
    </div>
  );
}
