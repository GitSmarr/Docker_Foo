import { useEffect, useMemo, useRef, useState } from 'react';
import { BalanceChart, CashFlowChart, OutlookChart, TaxChart, WhenChart } from './components/Charts';
import { Segmented } from './components/fields';
import { Inputs } from './components/Inputs';
import { Method } from './components/Method';
import { YearTable } from './components/YearTable';
import { DEFAULT_PLAN } from './engine/defaults';
import { medianPath } from './engine/market';
import type { AgeCurves, MonteCarloResult } from './engine/montecarlo';
import { simulate } from './engine/simulate';
import type { Plan } from './engine/types';
import { money, moneyShort, pct } from './format';

const STORAGE_KEY = 'retirement-planner.plan.v1';
const YEAR = new Date().getFullYear();
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** Fill gaps from the defaults so old or hand-edited files still load. */
function hydrate(raw: unknown): Plan {
  const p = (raw && typeof raw === 'object' ? raw : {}) as Partial<Plan>;
  return {
    profile: { ...DEFAULT_PLAN.profile, ...p.profile },
    accounts: Array.isArray(p.accounts) ? p.accounts : DEFAULT_PLAN.accounts,
    incomes: Array.isArray(p.incomes) ? p.incomes : [],
    home: { ...DEFAULT_PLAN.home, ...p.home },
    events: Array.isArray(p.events) ? p.events : [],
    partTime: { ...DEFAULT_PLAN.partTime, ...p.partTime },
    socialSecurity: { ...DEFAULT_PLAN.socialSecurity, ...p.socialSecurity },
    spending: { ...DEFAULT_PLAN.spending, ...p.spending },
    market: { ...DEFAULT_PLAN.market, ...p.market },
    strategy: { ...DEFAULT_PLAN.strategy, ...p.strategy },
  };
}

/** Keep ages consistent while the user is mid-edit. */
function sanitize(p: Plan): Plan {
  const currentAge = clamp(p.profile.currentAge, 18, 100);
  const retirementAge = clamp(p.profile.retirementAge, currentAge, 100);
  const endAge = clamp(p.profile.endAge, retirementAge + 1, 110);
  return { ...p, profile: { ...p.profile, currentAge, retirementAge, endAge } };
}

function load(): Plan {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    return text ? hydrate(JSON.parse(text)) : DEFAULT_PLAN;
  } catch {
    return DEFAULT_PLAN;
  }
}

function useWorker<T>(kind: 'mc' | 'safe' | 'ages', plan: Plan | null, delay: number): T | null {
  const [result, setResult] = useState<{ plan: Plan; value: T } | null>(null);
  const worker = useRef<Worker | null>(null);
  const latest = useRef(0);
  useEffect(() => {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    return () => w.terminate();
  }, []);
  useEffect(() => {
    if (!plan) return;
    const id = ++latest.current;
    const timer = setTimeout(() => {
      const w = worker.current;
      if (!w) return;
      w.onmessage = (e: MessageEvent<{ id: number; result: T }>) => {
        if (e.data.id === latest.current) setResult({ plan, value: e.data.result });
      };
      w.postMessage({ id, kind, plan, year: YEAR });
    }, delay);
    return () => clearTimeout(timer);
  }, [plan, kind, delay]);
  return plan && result ? result.value : null;
}

type Tab = 'outlook' | 'when' | 'balances' | 'cash' | 'taxes' | 'table' | 'method';
const TABS: { value: Tab; label: string }[] = [
  { value: 'outlook', label: 'Outlook' },
  { value: 'when', label: 'When can I retire?' },
  { value: 'balances', label: 'Balances' },
  { value: 'cash', label: 'Income' },
  { value: 'taxes', label: 'Taxes' },
  { value: 'table', label: 'Table' },
  { value: 'method', label: 'Method' },
];

function Tile({ label, value, sub, status }: { label: string; value: string; sub: string; status?: 'good' | 'warn' | 'bad' }) {
  const mark = status === 'good' ? '✓ On track' : status === 'warn' ? '! Borderline' : status === 'bad' ? '✕ At risk' : null;
  return (
    <div className="tile">
      <div className="tile-label">{label}</div>
      <div className="tile-value">
        {value}
        {mark && <span className={`status ${status}`}>{mark}</span>}
      </div>
      <div className="tile-sub">{sub}</div>
    </div>
  );
}

export default function App() {
  const [plan, setPlan] = useState<Plan>(load);
  const [real, setReal] = useState(true);
  const [tab, setTab] = useState<Tab>('outlook');
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
  );
  const fileInput = useRef<HTMLInputElement>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(plan));
  }, [plan]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const valid = useMemo(() => sanitize(plan), [plan]);
  const { profile } = valid;
  const sim = useMemo(() => {
    const years = profile.endAge - profile.currentAge + 1;
    return simulate(valid, medianPath(valid.market, years), YEAR);
  }, [valid, profile.endAge, profile.currentAge]);
  const mc = useWorker<MonteCarloResult>('mc', valid, 200);

  const curve = useWorker<AgeCurves>('ages', tab === 'when' ? valid : null, 300);

  // Safe spending does not depend on the spending amount itself, so keep it while that changes.
  const safeKey = JSON.stringify({ ...valid, spending: { ...valid.spending, annual: 0 } });
  const [safeFor, setSafeFor] = useState<string | null>(null);
  const safePlan = useMemo(() => (safeFor === safeKey ? valid : null), [safeFor, safeKey]); // eslint-disable-line
  const safe = useWorker<number>('safe', safePlan, 0);

  const retired = profile.currentAge >= profile.retirementAge;
  const atRetirement = mc?.bands[profile.retirementAge - profile.currentAge];
  const status = !mc ? undefined : mc.successRate >= 0.9 ? 'good' : mc.successRate >= 0.75 ? 'warn' : 'bad';

  const notes: string[] = [];
  const penalties = sim.rows.reduce((s, r) => s + r.penalty / r.priceIndex, 0);
  if (sim.depletionAge !== null)
    notes.push(`With typical returns the money runs short at age ${sim.depletionAge}. Lower spending, a later retirement or more saving would close the gap.`);
  if (sim.rows.some((r) => r.limited))
    notes.push('Your planned contributions exceed the IRS limit in some years and were capped. Extra savings would need to go to a taxable account.');
  if (penalties > 1)
    notes.push(`${money(penalties)} goes to 10% early-withdrawal penalties because retirement accounts are tapped before 59½. A larger taxable account would bridge those years.`);
  if (profile.retirementAge < 65 && valid.spending.preMedicareHealth === 0)
    notes.push('You retire before Medicare starts at 65. Consider adding a health insurance cost for those years.');
  if (valid.home.enabled) {
    const rows = sim.rows;
    const last = rows[rows.length - 1];
    const lastPayment = rows.filter((r) => r.mortgagePaid > 0).pop();
    if (last.mortgageBalance > rows[0].mortgageBalance && rows[0].mortgageBalance > 0)
      notes.push('The mortgage payment does not cover the interest, so the loan never shrinks. Check the payment and rate.');
    else if (lastPayment && lastPayment.age >= profile.retirementAge)
      notes.push(`Mortgage payments continue to age ${lastPayment.age}, so retirement has to fund them on top of your spending.`);
    const sale = rows.find((r) => r.homeSaleProceeds > 0);
    if (sale) notes.push(`Selling the home at ${sale.age} releases ${money(sale.homeSaleProceeds / sale.priceIndex)} (today's dollars) into your taxable savings, after selling costs, the mortgage and any replacement home.`);
    if (sim.finalHomeEquityReal > 1)
      notes.push(`You still own ${money(sim.finalHomeEquityReal)} of home equity (today's dollars) at ${profile.endAge}. It is a reserve; it is not counted in the chance your money lasts.`);
  }
  if (valid.spending.strategy === 'guardrails' && mc && mc.medianMinSpending < 1)
    notes.push(`With guardrails, the typical future involves cutting spending to ${pct(mc.medianMinSpending)} of plan at some point.`);

  const exportPlan = () => {
    const blob = new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'retirement-plan.json';
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const importPlan = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPlan(hydrate(JSON.parse(await file.text())));
      setMessage(null);
    } catch {
      setMessage('That file is not a saved plan.');
    }
  };

  const view = { sim, real, retirementAge: profile.retirementAge };

  return (
    <div className="app">
      <header>
        <h1>Retirement Planner</h1>
        <div className="actions">
          <Segmented
            label="Dollar units"
            value={real ? 'real' : 'nominal'}
            options={[
              { value: 'real', label: "Today's dollars" },
              { value: 'nominal', label: 'Future dollars' },
            ]}
            onChange={(v) => setReal(v === 'real')}
          />
          <button type="button" onClick={exportPlan}>Save</button>
          <button type="button" onClick={() => fileInput.current?.click()}>Load</button>
          <input ref={fileInput} type="file" accept="application/json" hidden onChange={(e) => { void importPlan(e.target.files?.[0]); e.target.value = ''; }} />
          <button
            type="button"
            onBlur={() => setConfirmReset(false)}
            onClick={() => {
              if (confirmReset) setPlan(DEFAULT_PLAN);
              setConfirmReset(!confirmReset);
            }}
          >
            {confirmReset ? 'Click again to reset' : 'Reset'}
          </button>
          <button type="button" aria-label="Toggle dark mode" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
            {theme === 'dark' ? 'Light' : 'Dark'}
          </button>
        </div>
      </header>

      {message && <p className="notes" role="alert">{message}</p>}

      <div className="layout">
        <aside>
          <Inputs plan={plan} onChange={setPlan} />
        </aside>

        <main>
          <section className="tiles">
            <Tile
              label="Chance your money lasts"
              value={mc ? pct(mc.successRate) : '…'}
              status={status}
              sub={`Share of ${mc?.runs.toLocaleString() ?? '1,000'} simulated futures that fund spending to age ${profile.endAge}`}
            />
            <Tile
              label={retired ? 'Portfolio today' : `Portfolio at ${profile.retirementAge}`}
              value={atRetirement ? moneyShort(atRetirement.p50) : '…'}
              sub={atRetirement && !retired ? `Middle outcome, today's dollars. Likely range ${moneyShort(atRetirement.p10)}–${moneyShort(atRetirement.p90)}` : "Today's dollars"}
            />
            <Tile
              label="In poor markets, money lasts to"
              value={!mc ? '…' : mc.depletionP10 === null ? `Past ${profile.endAge}` : `Age ${mc.depletionP10}`}
              sub={
                mc && mc.depletionP10 !== null
                  ? `1 in 10 futures runs short by then. Typical returns: ${sim.depletionAge === null ? `lasts past ${profile.endAge}` : `short at ${sim.depletionAge}`}`
                  : `Fewer than 1 in 10 futures runs short. Middle outcome leaves ${mc ? moneyShort(mc.finalP50) : '…'}`
              }
            />
            <Tile label="Lifetime tax in retirement" value={moneyShort(sim.lifetimeTaxReal)} sub="Federal, state and penalties with typical returns, today's dollars" />
            <div className="tile">
              <div className="tile-label">Spending you can sustain</div>
              {safeFor === safeKey && safe !== null ? (
                <>
                  <div className="tile-value">{money(safe)}</div>
                  <div className="tile-sub">
                    A year, today's dollars, with a 90% chance of lasting. Your plan: {money(valid.spending.annual)}
                  </div>
                </>
              ) : (
                <>
                  <div className="tile-value">
                    <button type="button" className="primary" disabled={safeFor === safeKey} onClick={() => setSafeFor(safeKey)}>
                      {safeFor === safeKey ? 'Working…' : 'Calculate'}
                    </button>
                  </div>
                  <div className="tile-sub">Finds the yearly spending that lasts in 90% of futures</div>
                </>
              )}
            </div>
          </section>

          {notes.length > 0 && (
            <ul className="notes">
              {notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}

          <nav className="tabs">
            <Segmented label="View" value={tab} options={TABS} onChange={setTab} />
          </nav>

          {tab === 'outlook' && (mc ? <OutlookChart mc={mc} retirementAge={profile.retirementAge} /> : <div className="chart loading">Simulating…</div>)}
          {tab === 'when' &&
            (curve ? (
              <WhenChart curves={curve} partTime={valid.partTime} retirementAge={profile.retirementAge} onPick={(age) => setPlan({ ...plan, profile: { ...plan.profile, retirementAge: age } })} />
            ) : (
              <div className="chart loading">Trying every retirement age…</div>
            ))}
          {tab === 'balances' && <BalanceChart {...view} />}
          {tab === 'cash' && <CashFlowChart {...view} />}
          {tab === 'taxes' && <TaxChart {...view} />}
          {tab === 'table' && <YearTable sim={sim} real={real} />}
          {tab === 'method' && <Method />}

          <p className="disclaimer">Estimates only, based on {YEAR} tax law and your assumptions. Not financial advice.</p>
        </main>
      </div>
    </div>
  );
}
