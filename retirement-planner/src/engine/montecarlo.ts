import type { Plan } from './types';
import { randomPath, rng } from './market';
import { simulate } from './simulate';

export interface Band {
  age: number;
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
}

export interface MonteCarloResult {
  runs: number;
  /** Share of futures in which spending was met every year. */
  successRate: number;
  /** Portfolio value percentiles by age, today's dollars. */
  bands: Band[];
  /** Ending balance percentiles, today's dollars. */
  finalP10: number;
  finalP50: number;
  finalP90: number;
  /** Age by which 10% of futures have run short; null if fewer than 10% ever do. */
  depletionP10: number | null;
  /** Median age of running short among futures that do; null if none. */
  depletionMedian: number | null;
  /** Median of the lowest spending level reached (guardrails), fraction of plan. */
  medianMinSpending: number;
}

function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function runMonteCarlo(plan: Plan, startYear: number, runs = 1000, seed = 20260101): MonteCarloResult {
  const years = Math.max(1, plan.profile.endAge - plan.profile.currentAge + 1);
  const rand = rng(seed);
  const byYear: number[][] = Array.from({ length: years }, () => new Array<number>(runs));
  const finals = new Array<number>(runs);
  const minSpend = new Array<number>(runs);
  const depletions: number[] = [];

  for (let k = 0; k < runs; k++) {
    const result = simulate(plan, randomPath(plan.market, years, rand), startYear, false);
    for (let t = 0; t < years; t++) byYear[t][k] = result.totalsReal[t];
    finals[k] = result.finalReal;
    minSpend[k] = result.minSpendingFactor;
    if (result.depletionAge !== null) depletions.push(result.depletionAge);
  }

  const asc = (a: number, b: number) => a - b;
  const bands = byYear.map((values, t) => {
    values.sort(asc);
    return {
      age: plan.profile.currentAge + t,
      p10: quantile(values, 0.1),
      p25: quantile(values, 0.25),
      p50: quantile(values, 0.5),
      p75: quantile(values, 0.75),
      p90: quantile(values, 0.9),
    };
  });
  finals.sort(asc);
  minSpend.sort(asc);
  depletions.sort(asc);
  const tenth = Math.ceil(runs * 0.1);

  return {
    runs,
    successRate: 1 - depletions.length / runs,
    bands,
    finalP10: quantile(finals, 0.1),
    finalP50: quantile(finals, 0.5),
    finalP90: quantile(finals, 0.9),
    depletionP10: depletions.length >= tenth ? depletions[tenth - 1] : null,
    depletionMedian: depletions.length ? quantile(depletions, 0.5) : null,
    medianMinSpending: quantile(minSpend, 0.5),
  };
}

/** Largest yearly spending (today's dollars) that still succeeds in `target` of futures. */
export function findSafeSpending(plan: Plan, startYear: number, target = 0.9, runs = 400): number {
  const rate = (annual: number) =>
    runMonteCarlo({ ...plan, spending: { ...plan.spending, annual } }, startYear, runs).successRate;
  let lo = 0;
  let hi = Math.max(20000, plan.spending.annual);
  for (let i = 0; i < 8 && rate(hi) >= target; i++) hi *= 2;
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    if (rate(mid) >= target) lo = mid;
    else hi = mid;
  }
  return Math.floor(lo / 100) * 100;
}

export interface AgePoint {
  age: number;
  /** Chance the money lasts if you stop full-time work at this age. */
  successRate: number;
  /** Middle-outcome portfolio at that age, today's dollars. */
  portfolio: number;
}

/** Chance of success for every possible retirement age from now to 70. */
export function retirementCurve(plan: Plan, startYear: number, runs = 300): AgePoint[] {
  const from = plan.profile.currentAge;
  const to = Math.min(Math.max(70, from), plan.profile.endAge - 1);
  const points: AgePoint[] = [];
  for (let age = from; age <= to; age++) {
    const mc = runMonteCarlo({ ...plan, profile: { ...plan.profile, retirementAge: age } }, startYear, runs);
    points.push({ age, successRate: mc.successRate, portfolio: mc.bands[age - from].p50 });
  }
  return points;
}

export interface AgeCurves {
  /** The plan as entered (including any part-time work). */
  plan: AgePoint[];
  /** The same plan with no part-time work; null when the plan has none. */
  fullStop: AgePoint[] | null;
}

export function retirementCurves(plan: Plan, startYear: number): AgeCurves {
  return {
    plan: retirementCurve(plan, startYear),
    fullStop:
      plan.partTime.annual > 0
        ? retirementCurve({ ...plan, partTime: { ...plan.partTime, annual: 0 } }, startYear)
        : null,
  };
}

/** Earliest age from which the chance of success stays at or above `goal`. */
export function earliestAge(curve: AgePoint[], goal = 0.9): AgePoint | undefined {
  return curve.find((_, i) => curve.slice(i).every((q) => q.successRate >= goal));
}
