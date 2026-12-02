import { describe, expect, it } from 'vitest';
import { DEFAULT_PLAN } from './defaults';
import { medianPath, randomPath, rng, stockShare } from './market';
import { findSafeSpending, retirementCurve, runMonteCarlo } from './montecarlo';
import { simulate } from './simulate';
import { claimingFactor, contributionLimit, federalTax, rmdDivisor, taxableSocialSecurity } from './tax';
import type { Plan } from './types';

const YEAR = 2026;
const clone = (p: Plan): Plan => JSON.parse(JSON.stringify(p));
const flat = (years: number, r: number, infl = 0) => ({
  stock: new Array(years).fill(r),
  bond: new Array(years).fill(r),
  infl: new Array(years).fill(infl),
});

describe('federal tax', () => {
  it('taxes ordinary income through the 2026 single brackets', () => {
    // 66,100 income - 16,100 deduction = 50,000 taxable: 12,400 @10% + 37,600 @12%
    const t = federalTax({ ordinary: 66100, gains: 0, ss: 0, filing: 'single', age: 50, index: 1 });
    expect(t.federal).toBeCloseTo(1240 + 4512, 2);
  });
  it('adds the senior deduction at 65', () => {
    const young = federalTax({ ordinary: 60000, gains: 0, ss: 0, filing: 'mfj', age: 64, index: 1 });
    const old = federalTax({ ordinary: 60000, gains: 0, ss: 0, filing: 'mfj', age: 65, index: 1 });
    expect(old.deduction - young.deduction).toBe(3300);
    expect(old.federal).toBeLessThan(young.federal);
  });
  it('taxes long-term gains at 0% inside the 0% band and 15% above it', () => {
    const zero = federalTax({ ordinary: 16100, gains: 40000, ss: 0, filing: 'single', age: 50, index: 1 });
    expect(zero.federal).toBe(0);
    // taxable ordinary 30,000; gains 40,000 span 30,000..70,000; 49,450 is the 0% top
    const mixed = federalTax({ ordinary: 46100, gains: 40000, ss: 0, filing: 'single', age: 50, index: 1 });
    const ordinary = 1240 + (30000 - 12400) * 0.12;
    expect(mixed.federal).toBeCloseTo(ordinary + (70000 - 49450) * 0.15, 2);
  });
  it('indexes brackets with inflation', () => {
    const now = federalTax({ ordinary: 80000, gains: 0, ss: 0, filing: 'single', age: 50, index: 1 });
    const later = federalTax({ ordinary: 160000, gains: 0, ss: 0, filing: 'single', age: 50, index: 2 });
    expect(later.federal).toBeCloseTo(now.federal * 2, 6);
  });
  it('phases Social Security into taxable income', () => {
    expect(taxableSocialSecurity(10000, 20000, 'single')).toBe(0);
    expect(taxableSocialSecurity(20000, 20000, 'single')).toBeCloseTo(2500);
    expect(taxableSocialSecurity(200000, 30000, 'single')).toBeCloseTo(25500);
  });
});

describe('rules', () => {
  it('adjusts Social Security for claiming age', () => {
    expect(claimingFactor(62)).toBeCloseTo(0.7);
    expect(claimingFactor(67)).toBe(1);
    expect(claimingFactor(70)).toBeCloseTo(1.24);
  });
  it('knows RMD divisors and contribution limits', () => {
    expect(rmdDivisor(75)).toBe(24.6);
    expect(rmdDivisor(120)).toBe(2.0);
    expect(contributionLimit('401k', 40, 'single')).toBe(24500);
    expect(contributionLimit('401k', 61, 'single')).toBe(35750);
    expect(contributionLimit('ira', 55, 'mfj')).toBe(17200);
  });
  it('glides the stock share into retirement', () => {
    const m = DEFAULT_PLAN.market;
    expect(stockShare(m, 40, 65)).toBe(0.85);
    expect(stockShare(m, 60, 65)).toBeCloseTo(0.7);
    expect(stockShare(m, 65, 65)).toBe(0.55);
  });
});

describe('simulation', () => {
  it('compounds a balance with no flows', () => {
    const p = clone(DEFAULT_PLAN);
    p.accounts = [{ id: 'x', name: 'IRA', type: 'rothIra', balance: 100000, contribution: 0, contributionGrowth: 0 }];
    p.market.fees = 0;
    p.profile = { ...p.profile, currentAge: 40, retirementAge: 50, endAge: 50 };
    const r = simulate(p, flat(11, 0.05), YEAR);
    expect(r.rows[10].total).toBeCloseTo(100000 * 1.05 ** 10, 4);
  });

  it('caps contributions at the IRS limit and applies the match', () => {
    const p = clone(DEFAULT_PLAN);
    p.accounts = [
      { id: 'x', name: '401k', type: 'trad401k', balance: 0, contribution: 40000, contributionGrowth: 0, matchPct: 0.5, matchCap: 5000 },
    ];
    const r = simulate(p, flat(60, 0), YEAR);
    expect(r.rows[0].limited).toBe(true);
    expect(r.rows[0].contributions[0]).toBe(24500);
    expect(r.rows[0].employerMatch).toBe(5000);
  });

  it('meets spending exactly after tax while money lasts', () => {
    const p = clone(DEFAULT_PLAN);
    const years = p.profile.endAge - p.profile.currentAge + 1;
    const r = simulate(p, medianPath(p.market, years), YEAR);
    for (const row of r.rows.filter((x) => x.phase === 'retire' && x.shortfall === 0)) {
      const inflow =
        row.socialSecurity + row.pension + row.otherIncome + row.taxFreeIncome + row.withdrawals.reduce((s, v) => s + v, 0);
      const outflow = row.spending + row.federalTax + row.stateTax + row.penalty + row.reinvested;
      expect(inflow).toBeCloseTo(outflow, 0);
      expect(row.spending).toBeCloseTo(row.spendingTarget, 0);
    }
  });

  it('takes RMDs and reinvests what is not needed', () => {
    const p = clone(DEFAULT_PLAN);
    p.profile = { ...p.profile, currentAge: 76, retirementAge: 76, endAge: 80 };
    p.accounts = [{ id: 'x', name: 'IRA', type: 'tradIra', balance: 2000000, contribution: 0, contributionGrowth: 0 }];
    p.spending.annual = 20000;
    p.socialSecurity = { monthlyAtFRA: 3000, claimAge: 67 };
    const r = simulate(p, flat(5, 0.03), YEAR);
    expect(r.rows[0].rmd).toBeCloseTo(2000000 / 23.7, 4);
    expect(r.rows[0].reinvested).toBeGreaterThan(0);
    expect(r.rows[1].balances[1]).toBeGreaterThan(0); // synthetic taxable account
  });

  it('penalises early pre-tax withdrawals', () => {
    const p = clone(DEFAULT_PLAN);
    p.profile = { ...p.profile, currentAge: 50, retirementAge: 50, endAge: 55 };
    p.accounts = [{ id: 'x', name: 'IRA', type: 'tradIra', balance: 1000000, contribution: 0, contributionGrowth: 0 }];
    const r = simulate(p, flat(6, 0.03), YEAR);
    expect(r.rows[0].penalty).toBeCloseTo(0.1 * r.rows[0].withdrawals[0], 4);
  });

  it('reports the age the money runs out', () => {
    const p = clone(DEFAULT_PLAN);
    p.spending.annual = 250000;
    const years = p.profile.endAge - p.profile.currentAge + 1;
    const r = simulate(p, medianPath(p.market, years), YEAR);
    expect(r.depletionAge).not.toBeNull();
    expect(r.depletionAge!).toBeGreaterThan(65);
    expect(r.depletionAge!).toBeLessThan(80);
  });

  it('freezes non-COLA pensions in nominal terms', () => {
    const p = clone(DEFAULT_PLAN);
    p.incomes = [{ id: 'p', name: 'Pension', monthly: 1000, startAge: 65, endAge: null, kind: 'pension', cola: false }];
    const years = p.profile.endAge - p.profile.currentAge + 1;
    const r = simulate(p, flat(years, 0.05, 0.03), YEAR);
    const retired = r.rows.filter((x) => x.phase === 'retire');
    expect(retired[0].pension).toBeCloseTo(12000 * 1.03 ** 25, 4);
    expect(retired[10].pension).toBeCloseTo(retired[0].pension, 6);
  });

  it('moves money to Roth when conversions are on', () => {
    const p = clone(DEFAULT_PLAN);
    p.strategy.rothConversions = true;
    const years = p.profile.endAge - p.profile.currentAge + 1;
    const r = simulate(p, medianPath(p.market, years), YEAR);
    expect(r.rows.some((x) => x.conversion > 0)).toBe(true);
  });

  it('guardrails cut spending in bad markets and improve survival', () => {
    const fixed = clone(DEFAULT_PLAN);
    fixed.spending.annual = 130000;
    const guarded = clone(fixed);
    guarded.spending.strategy = 'guardrails';
    const a = runMonteCarlo(fixed, YEAR, 300);
    const b = runMonteCarlo(guarded, YEAR, 300);
    expect(b.successRate).toBeGreaterThan(a.successRate);
    expect(b.medianMinSpending).toBeLessThan(1);
  });
});

describe('home and one-off events', () => {
  const withHome = (patch: Partial<Plan['home']>): Plan => {
    const p = clone(DEFAULT_PLAN);
    p.home = { ...p.home, enabled: true, ...patch };
    return p;
  };
  const run = (p: Plan, infl = 0) =>
    simulate(p, flat(p.profile.endAge - p.profile.currentAge + 1, 0.05, infl), YEAR);

  it('amortises the mortgage and stops paying once it is cleared', () => {
    const p = withHome({ mortgageBalance: 100000, mortgageRate: 0.05, monthlyPayment: 1000 });
    const r = run(p);
    expect(r.rows[1].mortgageBalance).toBeCloseTo(100000 * 1.05 - 12000, 6);
    const paidOff = r.rows.findIndex((x) => x.mortgageBalance === 0);
    expect(paidOff).toBeGreaterThan(8);
    expect(paidOff).toBeLessThan(14);
    expect(r.rows[paidOff].mortgagePaid).toBe(0);
  });

  it('adds mortgage payments to what retirement has to fund', () => {
    const p = withHome({ mortgageBalance: 900000, mortgageRate: 0.04, monthlyPayment: 4000 });
    const base = run(clone(DEFAULT_PLAN)).rows.find((x) => x.phase === 'retire')!;
    const row = run(p).rows.find((x) => x.phase === 'retire')!;
    expect(row.spendingTarget - base.spendingTarget).toBeCloseTo(48000, 4);
  });

  it('grows home value with inflation plus real appreciation', () => {
    const p = withHome({ value: 400000, mortgageBalance: 0, realAppreciation: 0.01 });
    const r = run(p, 0.03);
    expect(r.rows[10].homeEquity).toBeCloseTo(400000 * (1.03 * 1.01) ** 10, 2);
  });

  it('sells the home: pays costs and mortgage, excludes $250k of gain, taxes the rest', () => {
    const p = withHome({ value: 1000000, purchasePrice: 300000, realAppreciation: 0, mortgageBalance: 0, monthlyPayment: 0, sellAge: 70 });
    const sale = run(p).rows.find((x) => x.age === 70)!;
    expect(sale.homeSaleProceeds).toBeCloseTo(940000, 4);
    expect(sale.homeEquity).toBe(0);
    // 940,000 - 300,000 basis - 250,000 exclusion = 390,000 taxable gain
    const noSale = run(withHome({ value: 1000000, purchasePrice: 300000, realAppreciation: 0, mortgageBalance: 0, monthlyPayment: 0 }))
      .rows.find((x) => x.age === 70)!;
    expect(sale.federalTax - noSale.federalTax).toBeGreaterThan(390000 * 0.14);
    expect(sale.federalTax - noSale.federalTax).toBeLessThan(390000 * 0.24);
  });

  it('downsizes into a cheaper home and keeps the difference', () => {
    const p = withHome({ value: 800000, purchasePrice: 700000, realAppreciation: 0, mortgageBalance: 100000, monthlyPayment: 1, mortgageRate: 0, sellAge: 66, nextValue: 400000 });
    const sale = run(p).rows.find((x) => x.age === 66)!;
    expect(sale.homeEquity).toBeCloseTo(400000, 4);
    expect(sale.homeSaleProceeds).toBeCloseTo(800000 * 0.94 - (100000 - 26 * 12) - 400000, 4);
  });

  it('applies one-off money in and out', () => {
    const p = clone(DEFAULT_PLAN);
    p.events = [
      { id: 'i', name: 'Inheritance', age: 50, amount: 100000, kind: 'in' },
      { id: 'o', name: 'Roof', age: 70, amount: 30000, kind: 'out' },
    ];
    const base = run(clone(DEFAULT_PLAN));
    const r = run(p);
    expect(r.rows[10].total - base.rows[10].total).toBeCloseTo(100000, 4);
    expect(r.rows[30].spendingTarget - base.rows[30].spendingTarget).toBeCloseTo(30000, 4);
  });
});

describe('early retirement', () => {
  const early = (): Plan => {
    const p = clone(DEFAULT_PLAN);
    p.profile = { ...p.profile, currentAge: 50, retirementAge: 50, endAge: 90 };
    p.spending.annual = 40000;
    p.accounts = [{ id: 'r', name: 'Roth', type: 'rothIra', balance: 800000, contribution: 0, contributionGrowth: 0, costBasis: 100000 }];
    return p;
  };

  it('lets Roth contributions out penalty-free, then penalises earnings', () => {
    const r = simulate(early(), flat(41, 0.04), YEAR);
    expect(r.rows[0].penalty).toBe(0);
    expect(r.rows[1].penalty).toBe(0);
    expect(r.rows[3].penalty).toBeGreaterThan(0); // the 100k of contributions is used up
    expect(r.rows[10].penalty).toBe(0); // 60 and over
  });

  it('part-time pay replaces withdrawals and is taxed', () => {
    const p = early();
    p.partTime = { annual: 30000, untilAge: 60 };
    const base = simulate(early(), flat(41, 0.04), YEAR).rows[0];
    const row = simulate(p, flat(41, 0.04), YEAR).rows[0];
    expect(row.wages).toBe(30000);
    expect(row.payrollTax).toBeCloseTo(2295, 6);
    expect(row.withdrawals[0]).toBeLessThan(base.withdrawals[0] - 20000);
    expect(simulate(p, flat(41, 0.04), YEAR).rows[10].wages).toBe(0);
  });

  it('later retirement ages are safer', () => {
    const curve = retirementCurve(DEFAULT_PLAN, YEAR, 100);
    expect(curve[0].age).toBe(40);
    expect(curve[curve.length - 1].age).toBe(70);
    expect(curve[0].successRate).toBeLessThan(0.1);
    expect(curve[curve.length - 1].successRate).toBeGreaterThan(0.9);
  });
});

describe('monte carlo', () => {
  it('is deterministic for a seed and orders its percentiles', () => {
    const a = runMonteCarlo(DEFAULT_PLAN, YEAR, 200);
    const b = runMonteCarlo(DEFAULT_PLAN, YEAR, 200);
    expect(a.successRate).toBe(b.successRate);
    for (const band of a.bands) {
      expect(band.p10).toBeLessThanOrEqual(band.p50);
      expect(band.p50).toBeLessThanOrEqual(band.p90);
    }
  });
  it('random paths average near the configured mean', () => {
    const path = randomPath(DEFAULT_PLAN.market, 20000, rng(1));
    const mean = path.stock.reduce((s, v) => s + v, 0) / path.stock.length;
    expect(mean).toBeCloseTo(DEFAULT_PLAN.market.stockReturn, 2);
  });
  it('lower spending is safer, and safe spending hits its target', () => {
    const p = clone(DEFAULT_PLAN);
    const safe = findSafeSpending(p, YEAR, 0.9, 200);
    p.spending.annual = safe;
    expect(runMonteCarlo(p, YEAR, 200).successRate).toBeGreaterThanOrEqual(0.9);
    p.spending.annual = safe * 1.3;
    expect(runMonteCarlo(p, YEAR, 200).successRate).toBeLessThan(0.9);
  });
});
