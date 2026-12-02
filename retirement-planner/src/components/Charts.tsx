import type { ReactNode } from 'react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { earliestAge, type AgeCurves, type AgePoint, type MonteCarloResult } from '../engine/montecarlo';
import type { PartTime } from '../engine/types';
import type { SimResult, YearRow } from '../engine/simulate';
import { money, moneyShort, pct } from '../format';

const SERIES = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => `var(--series-${i})`);
const AXIS = { stroke: 'var(--grid)', tick: { fill: 'var(--text-2)', fontSize: 12 }, tickLine: false } as const;
const MARGIN = { top: 8, right: 12, bottom: 4, left: 4 };

interface Item0 {
  name: string;
  color: string;
  line?: boolean;
}

interface Item {
  name: string;
  value: number;
  color?: string;
}

function Tip({ title, items, note }: { title: string; items: Item[]; note?: string }) {
  return (
    <div className="tip">
      <div className="tip-title">{title}</div>
      {items.map((it) => (
        <div className="tip-row" key={it.name}>
          <span className="swatch" style={{ background: it.color ?? 'transparent' }} />
          <span>{it.name}</span>
          <span className="tip-value">{money(it.value)}</span>
        </div>
      ))}
      {note && <div className="tip-note">{note}</div>}
    </div>
  );
}

// Recharts passes these to custom tooltip content.
interface TipProps {
  active?: boolean;
  label?: number | string;
  payload?: { name?: string; value?: number | number[]; color?: string; payload?: Record<string, unknown> }[];
}

function StackTip({ active, label, payload, total }: TipProps & { total?: string }) {
  if (!active || !payload?.length) return null;
  const items = payload
    .filter((p) => typeof p.value === 'number' && Math.abs(p.value) >= 0.5)
    .map((p) => ({ name: String(p.name), value: p.value as number, color: p.color }));
  const bars = items.filter((i) => i.name !== total);
  const sum = bars.reduce((s, i) => s + i.value, 0);
  return <Tip title={`Age ${label}`} items={[...items].reverse()} note={total ? undefined : `Total ${money(sum)}`} />;
}

function Frame({ title, subtitle, legend, children }: { title: string; subtitle: string; legend: Item0[]; children: ReactNode }) {
  return (
    <figure className="chart">
      <figcaption>
        <h3>{title}</h3>
        <p>{subtitle}</p>
      </figcaption>
      <div className="chart-plot">{children}</div>
      <ul className="legend">
        {legend.map((l) => (
          <li key={l.name}>
            <span className={l.line ? 'swatch line' : 'swatch'} style={{ background: l.color }} />
            {l.name}
          </li>
        ))}
      </ul>
    </figure>
  );
}

export function OutlookChart({ mc, retirementAge }: { mc: MonteCarloResult; retirementAge: number }) {
  const data = mc.bands.map((b) => ({ age: b.age, outer: [b.p10, b.p90], inner: [b.p25, b.p75], median: b.p50 }));
  return (
    <Frame
      title="Range of outcomes"
      subtitle={`Portfolio value across ${mc.runs.toLocaleString()} simulated futures, in today's dollars. The line is the middle outcome; the bands hold half and four-fifths of futures.`}
      legend={[
        { name: 'Middle outcome', color: 'var(--series-1)', line: true },
        { name: 'Half of futures', color: 'var(--band-inner)' },
        { name: '80% of futures', color: 'var(--band-outer)' },
      ]}
    >
      <ResponsiveContainer width="100%" height={340}>
        <ComposedChart data={data} margin={MARGIN}>
          <CartesianGrid stroke="var(--grid)" vertical={false} />
          <XAxis dataKey="age" {...AXIS} minTickGap={24} />
          <YAxis {...AXIS} axisLine={false} tickFormatter={moneyShort} width={64} />
          <Tooltip
            cursor={{ stroke: 'var(--text-2)', strokeDasharray: '3 3' }}
            content={({ active, label }) => {
              const b = mc.bands.find((x) => x.age === label);
              if (!active || !b) return null;
              return (
                <Tip
                  title={`Age ${label}`}
                  items={[
                    { name: 'Strong markets (top 10%)', value: b.p90, color: 'var(--band-outer)' },
                    { name: 'Better than usual (top 25%)', value: b.p75, color: 'var(--band-inner)' },
                    { name: 'Middle outcome', value: b.p50, color: 'var(--series-1)' },
                    { name: 'Worse than usual (bottom 25%)', value: b.p25, color: 'var(--band-inner)' },
                    { name: 'Poor markets (bottom 10%)', value: b.p10, color: 'var(--band-outer)' },
                  ]}
                />
              );
            }}
          />
          <Area dataKey="outer" name="80% of futures" stroke="none" fill="var(--band-outer)" fillOpacity={1} isAnimationActive={false} activeDot={false} />
          <Area dataKey="inner" name="50% of futures" stroke="none" fill="var(--band-inner)" fillOpacity={1} isAnimationActive={false} activeDot={false} />
          <Line dataKey="median" name="Middle outcome" stroke="var(--series-1)" strokeWidth={2} dot={false} isAnimationActive={false} />
          <ReferenceLine x={retirementAge} stroke="var(--text-2)" strokeDasharray="4 4" label={{ value: 'Retire', position: 'insideTopRight', fill: 'var(--text-2)', fontSize: 12 }} />
        </ComposedChart>
      </ResponsiveContainer>
    </Frame>
  );
}

interface ViewProps {
  sim: SimResult;
  real: boolean;
  retirementAge: number;
}

const unit = (real: boolean) => (real ? "today's dollars" : 'future (inflated) dollars');
const scale = (row: YearRow, real: boolean) => (real ? 1 / row.priceIndex : 1);

export function BalanceChart({ sim, real, retirementAge }: ViewProps) {
  const shown = sim.accounts.map((a, i) => ({ a, i })).filter(({ i }) => sim.rows.some((r) => r.balances[i] > 0.5));
  const data = sim.rows.map((r) => {
    const point: Record<string, number> = { age: r.age };
    for (const { a, i } of shown) point[a.id] = r.balances[i] * scale(r, real);
    point.home = Math.max(0, r.homeEquity) * scale(r, real);
    return point;
  });
  const hasHome = data.some((d) => d.home > 0.5);
  const legend = shown.map(({ a, i }) => ({ name: a.name, color: SERIES[i % 8] }));
  if (hasHome) legend.push({ name: 'Home equity', color: SERIES[7] });
  return (
    <Frame title="Balances by account" subtitle={`If every year earned the typical (median) return, in ${unit(real)}.`} legend={legend}>
      <ResponsiveContainer width="100%" height={340}>
        <ComposedChart data={data} margin={MARGIN}>
          <CartesianGrid stroke="var(--grid)" vertical={false} />
          <XAxis dataKey="age" {...AXIS} minTickGap={24} />
          <YAxis {...AXIS} axisLine={false} tickFormatter={moneyShort} width={64} />
          <Tooltip cursor={{ stroke: 'var(--text-2)', strokeDasharray: '3 3' }} content={<StackTip />} />
          {shown.map(({ a, i }) => (
            <Area key={a.id} dataKey={a.id} name={a.name} stackId="1" stroke="var(--surface)" strokeWidth={1.5} fill={SERIES[i % 8]} fillOpacity={1} isAnimationActive={false} />
          ))}
          {hasHome && (
            <Area dataKey="home" name="Home equity" stackId="1" stroke="var(--surface)" strokeWidth={1.5} fill={SERIES[7]} fillOpacity={1} isAnimationActive={false} />
          )}
          <ReferenceLine x={retirementAge} stroke="var(--text-2)" strokeDasharray="4 4" label={{ value: 'Retire', position: 'insideTopRight', fill: 'var(--text-2)', fontSize: 12 }} />
        </ComposedChart>
      </ResponsiveContainer>
    </Frame>
  );
}

const SOURCES = [
  { key: 'ss', name: 'Social Security' },
  { key: 'income', name: 'Pensions & other income' },
  { key: 'pretax', name: 'Pre-tax withdrawals' },
  { key: 'taxable', name: 'Taxable withdrawals' },
  { key: 'roth', name: 'Roth withdrawals' },
  { key: 'hsa', name: 'HSA withdrawals' },
  { key: 'work', name: 'Part-time work' },
] as const;
const NEED = 'Spending + taxes';

export function CashFlowChart({ sim, real }: ViewProps) {
  const rows = sim.rows.filter((r) => r.phase === 'retire');
  const data = rows.map((r) => {
    const k = scale(r, real);
    const byKind = { pretax: 0, roth: 0, taxable: 0, hsa: 0 };
    sim.accounts.forEach((a, i) => (byKind[a.kind] += r.withdrawals[i]));
    return {
      age: r.age,
      ss: r.socialSecurity * k,
      income: (r.pension + r.otherIncome + r.taxFreeIncome) * k,
      pretax: byKind.pretax * k,
      taxable: byKind.taxable * k,
      roth: byKind.roth * k,
      hsa: byKind.hsa * k,
      work: r.wages * k,
      need: (r.spendingTarget + r.federalTax + r.stateTax + r.penalty + r.payrollTax) * k,
    };
  });
  const used = SOURCES.map((s, i) => ({ ...s, color: SERIES[i] })).filter((s) => data.some((d) => d[s.key] > 0.5));
  return (
    <Frame
      title="Where the money comes from"
      subtitle={`Yearly income by source against what you need for spending and taxes, in ${unit(real)}. Bars above the line are surplus that gets reinvested; bars below it are a shortfall.`}
      legend={[...used.map((u) => ({ name: u.name, color: u.color })), { name: NEED, color: 'var(--text)', line: true }]}
    >
      <ResponsiveContainer width="100%" height={340}>
        <ComposedChart data={data} margin={MARGIN} barCategoryGap="18%">
          <CartesianGrid stroke="var(--grid)" vertical={false} />
          <XAxis dataKey="age" {...AXIS} minTickGap={24} />
          <YAxis {...AXIS} axisLine={false} tickFormatter={moneyShort} width={64} />
          <Tooltip cursor={{ fill: 'var(--hover)' }} content={<StackTip total={NEED} />} />
          {used.map((s) => (
            <Bar key={s.key} dataKey={s.key} name={s.name} stackId="1" fill={s.color} stroke="var(--surface)" strokeWidth={1} isAnimationActive={false} />
          ))}
          <Line dataKey="need" name={NEED} stroke="var(--text)" strokeWidth={2} dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </Frame>
  );
}

export function TaxChart({ sim, real }: ViewProps) {
  const rows = sim.rows.filter((r) => r.phase === 'retire');
  const data = rows.map((r) => {
    const k = scale(r, real);
    return { age: r.age, federal: r.federalTax * k, state: r.stateTax * k, penalty: r.penalty * k, payroll: r.payrollTax * k };
  });
  const parts = [
    { key: 'federal', name: 'Federal income tax', color: SERIES[0] },
    { key: 'state', name: 'State income tax', color: SERIES[1] },
    { key: 'penalty', name: 'Early-withdrawal penalty', color: SERIES[2] },
    { key: 'payroll', name: 'Payroll tax on part-time pay', color: SERIES[3] },
  ].filter((p) => data.some((d) => d[p.key as 'federal'] > 0.5));
  return (
    <Frame title="Taxes in retirement" subtitle={`Yearly tax on withdrawals and income, in ${unit(real)}.`} legend={parts.map((p) => ({ name: p.name, color: p.color }))}>
      <ResponsiveContainer width="100%" height={300}>
        <ComposedChart data={data} margin={MARGIN} barCategoryGap="18%">
          <CartesianGrid stroke="var(--grid)" vertical={false} />
          <XAxis dataKey="age" {...AXIS} minTickGap={24} />
          <YAxis {...AXIS} axisLine={false} tickFormatter={moneyShort} width={64} />
          <Tooltip cursor={{ fill: 'var(--hover)' }} content={<StackTip />} />
          {parts.map((p) => (
            <Bar key={p.key} dataKey={p.key} name={p.name} stackId="1" fill={p.color} stroke="var(--surface)" strokeWidth={1} isAnimationActive={false} />
          ))}
        </ComposedChart>
      </ResponsiveContainer>
    </Frame>
  );
}

export function WhenChart({
  curves,
  partTime,
  retirementAge,
  onPick,
}: {
  curves: AgeCurves;
  partTime: PartTime;
  retirementAge: number;
  onPick: (age: number) => void;
}) {
  const { plan, fullStop } = curves;
  const earliest = earliestAge(plan);
  const earliestStop = fullStop ? earliestAge(fullStop) : undefined;
  const lastAge = plan[plan.length - 1].age;
  const data = plan.map((p, i) => ({ ...p, chance: p.successRate * 100, stop: fullStop ? fullStop[i].successRate * 100 : undefined }));
  const at = (p: AgePoint | undefined) => (!p ? `not by ${lastAge}` : p.age === plan[0].age ? 'now' : `at ${p.age}`);
  const pay = `${money(partTime.annual)} a year of part-time pay until ${partTime.untilAge}`;

  let title: string;
  if (fullStop) {
    const gained = earliest && earliestStop ? earliestStop.age - earliest.age : null;
    title = `With part-time work you could leave full-time work ${at(earliest)}; with a full stop, ${at(earliestStop)}`;
    if (gained !== null && gained <= 0) title = `Part-time work does not bring the date forward: you could leave ${at(earliest)} either way`;
  } else {
    title = earliest ? `You could stop full-time work ${at(earliest)}` : `No age up to ${lastAge} reaches a 90% chance`;
  }

  return (
    <figure className="chart">
      <figcaption>
        <h3>{title}</h3>
        <p>
          Chance your money lasts for each age you might leave full-time work, with your spending and everything else as
          entered. The dashed line is a 90% chance.{' '}
          {fullStop
            ? `Bars include ${pay}; the orange line is the same plan with no work at all.`
            : 'To test barista FIRE, enter a yearly pay under "Part-time work after leaving" on the left and this chart will compare both.'}{' '}
          Click a bar to use that age. Leaving work years early can also lower the Social Security benefit you entered.
        </p>
      </figcaption>
      <div className="chart-plot">
        <ResponsiveContainer width="100%" height={320}>
          <ComposedChart data={data} margin={MARGIN} barCategoryGap="18%">
            <CartesianGrid stroke="var(--grid)" vertical={false} />
            <XAxis dataKey="age" {...AXIS} minTickGap={16} />
            <YAxis {...AXIS} axisLine={false} domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(v: number) => `${v}%`} width={48} />
            <Tooltip
              cursor={{ fill: 'var(--hover)' }}
              content={({ active, label }) => {
                const i = plan.findIndex((x) => x.age === label);
                if (!active || i < 0) return null;
                return (
                  <div className="tip">
                    <div className="tip-title">Leave full-time work at {plan[i].age}</div>
                    <div>
                      {pct(plan[i].successRate)} chance the money lasts{fullStop ? ' with part-time work' : ''}
                    </div>
                    {fullStop && <div>{pct(fullStop[i].successRate)} with a full stop</div>}
                    <div>{moneyShort(plan[i].portfolio)} middle-outcome portfolio then</div>
                  </div>
                );
              }}
            />
            <Bar
              dataKey="chance"
              isAnimationActive={false}
              onClick={(d) => onPick((d as unknown as AgePoint).age)}
              shape={(props: unknown) => {
                const { x, y, width, height, payload } = props as { x: number; y: number; width: number; height: number; payload: AgePoint };
                const current = payload.age === retirementAge;
                return (
                  <rect x={x} y={y} width={width} height={Math.max(0, height)} rx={Math.min(4, width / 2)} fill={current ? 'var(--series-1)' : 'var(--band-inner)'} style={{ cursor: 'pointer' }} />
                );
              }}
            />
            {fullStop && (
              <Line dataKey="stop" stroke="var(--series-2)" strokeWidth={2} dot={{ r: 3, fill: 'var(--series-2)', stroke: 'var(--surface)', strokeWidth: 1 }} isAnimationActive={false} />
            )}
            <ReferenceLine y={90} stroke="var(--text-2)" strokeDasharray="4 4" label={{ value: '90%', position: 'insideTopLeft', fill: 'var(--text-2)', fontSize: 12 }} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <ul className="legend">
        <li>
          <span className="swatch" style={{ background: 'var(--band-inner)' }} />
          {fullStop ? 'With part-time work' : 'Chance the money lasts'}
        </li>
        <li>
          <span className="swatch" style={{ background: 'var(--series-1)' }} />
          Your current "Retire at" age ({retirementAge})
        </li>
        {fullStop && (
          <li>
            <span className="swatch line" style={{ background: 'var(--series-2)' }} />
            Full stop, no work
          </li>
        )}
      </ul>
    </figure>
  );
}
