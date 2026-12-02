import type { Account, AccountType, Plan, TaxKind } from './types';
import { taxKind } from './types';
import type { Path } from './market';
import { medianRealReturn, stockShare } from './market';
import {
  claimingFactor,
  contributionLimit,
  federalTax,
  homeSaleExclusion,
  rmdDivisor,
  rmdStartAge,
  roomInBracket,
  stateTax,
} from './tax';

export interface SimAccount {
  id: string;
  name: string;
  type: AccountType;
  kind: TaxKind;
  /** Added by the engine to hold reinvested surpluses or Roth conversions. */
  synthetic: boolean;
  source?: Account;
}

export interface YearRow {
  age: number;
  year: number;
  phase: 'work' | 'retire';
  /** Cumulative inflation since today; divide nominal figures by this for today's dollars. */
  priceIndex: number;
  stockShare: number;
  portfolioReturn: number;
  /** Start-of-year balance per account (same order as SimResult.accounts). */
  balances: number[];
  total: number;
  contributions: number[];
  employerMatch: number;
  /** True when contributions were cut back to the IRS limit. */
  limited: boolean;
  spendingTarget: number;
  spending: number;
  socialSecurity: number;
  pension: number;
  otherIncome: number;
  taxFreeIncome: number;
  /** Part-time pay before tax. */
  wages: number;
  /** Social Security and Medicare tax on that pay. */
  payrollTax: number;
  withdrawals: number[];
  rmd: number;
  conversion: number;
  federalTax: number;
  stateTax: number;
  penalty: number;
  shortfall: number;
  reinvested: number;
  /** Home value less mortgage at the start of the year. */
  homeEquity: number;
  mortgageBalance: number;
  /** Mortgage principal and interest paid this year. */
  mortgagePaid: number;
  /** Rent paid after selling the home. */
  rent: number;
  /** Cash released by selling the home, after costs, mortgage and any replacement home. */
  homeSaleProceeds: number;
  /** One-off money received (+) or spent (-). */
  oneOff: number;
}

export interface SimResult {
  accounts: SimAccount[];
  rows: YearRow[];
  /** Start-of-year total balance per year, in today's dollars. */
  totalsReal: number[];
  /** Balance left at the end of the plan, today's dollars. */
  finalReal: number;
  /** First age at which spending could not be met; null if the money lasts. */
  depletionAge: number | null;
  /** Lowest spending level reached, as a fraction of the plan (guardrails). */
  minSpendingFactor: number;
  lifetimeTax: number;
  lifetimeTaxReal: number;
  /** Home equity at the end of the plan, today's dollars. */
  finalHomeEquityReal: number;
}

export const SYNTHETIC_TAXABLE = '__taxable';
export const SYNTHETIC_ROTH = '__roth';

/** Plan accounts plus any holding accounts the engine needs. */
export function effectiveAccounts(plan: Plan): SimAccount[] {
  const list: SimAccount[] = plan.accounts.map((a) => ({
    id: a.id,
    name: a.name,
    type: a.type,
    kind: taxKind(a.type),
    synthetic: false,
    source: a,
  }));
  if (!list.some((a) => a.kind === 'taxable')) {
    list.push({ id: SYNTHETIC_TAXABLE, name: 'Taxable (reinvested)', type: 'taxable', kind: 'taxable', synthetic: true });
  }
  if (plan.strategy.rothConversions && !list.some((a) => a.kind === 'roth')) {
    list.push({ id: SYNTHETIC_ROTH, name: 'Roth (conversions)', type: 'rothIra', kind: 'roth', synthetic: true });
  }
  return list;
}

const LIMIT_GROUP: Partial<Record<AccountType, '401k' | 'ira' | 'hsa'>> = {
  trad401k: '401k',
  roth401k: '401k',
  tradIra: 'ira',
  rothIra: 'ira',
  hsa: 'hsa',
};

const GUARD = { cutBelow: 0.9, restoreAbove: 1.1, step: 0.1, floor: 0.75, cap: 1 };
const PENALTY_AGE = 60; // 59½, rounded to whole years
const MEDICARE_AGE = 65;
const DECLINE_START_AGE = 75;
const PAYROLL_TAX = 0.0765; // employee share of Social Security and Medicare
const SELLING_COST = 0.06; // agent fees and closing costs
/** Tax on a home-sale gain realised while still working, when wages are not modelled. */
const WORKING_GAINS_RATE = 0.15;

/**
 * Run one future. Each row is one year of life: flows happen during the year,
 * `balances` are as of the start of it.
 */
export function simulate(plan: Plan, path: Path, startYear: number, detail = true): SimResult {
  const { profile, spending, market, strategy, socialSecurity, home } = plan;
  const accounts = effectiveAccounts(plan);
  const n = accounts.length;
  const years = Math.max(1, profile.endAge - profile.currentAge + 1);
  const rmdAge = rmdStartAge(startYear - profile.currentAge);
  const zeros = () => new Array<number>(n).fill(0);

  const bal = accounts.map((a) => Math.max(0, a.source?.balance ?? 0));
  const basis = accounts.map((a, i) =>
    a.kind === 'taxable' ? Math.min(bal[i], Math.max(0, a.source?.costBasis ?? bal[i])) : 0,
  );
  const byKind = (kind: TaxKind) => accounts.map((a, i) => (a.kind === kind ? i : -1)).filter((i) => i >= 0);
  const idx = { pretax: byKind('pretax'), roth: byKind('roth'), taxable: byKind('taxable'), hsa: byKind('hsa') };
  const sum = (ids: number[], arr: number[]) => ids.reduce((s, i) => s + arr[i], 0);

  const ssAnnualReal = socialSecurity.monthlyAtFRA * 12 * claimingFactor(socialSecurity.claimAge);

  // Expected income by age in today's dollars, for the guardrail funding check.
  const expectedIncomeReal = (age: number): number => {
    let total = age >= socialSecurity.claimAge ? ssAnnualReal : 0;
    for (const s of plan.incomes) {
      if (age < s.startAge || (s.endAge !== null && age > s.endAge)) continue;
      const erosion = s.cola ? 1 : Math.pow(1 + market.inflation, -(age - Math.max(s.startAge, profile.currentAge)));
      total += s.monthly * 12 * erosion;
    }
    return total;
  };
  const plannedSpendReal = (age: number): number =>
    spending.annual * Math.pow(1 - spending.lateLifeDecline, Math.max(0, age - DECLINE_START_AGE));
  const rentReal = (age: number): number =>
    home.enabled && home.sellAge !== null && age >= home.sellAge ? home.rentAfter : 0;
  const healthReal = (age: number): number => (age < MEDICARE_AGE ? spending.preMedicareHealth : 0) + rentReal(age);
  const discount = medianRealReturn(market, market.stocksPost);

  const rows: YearRow[] = [];
  const totalsReal = new Array<number>(years);
  // Price index when each non-COLA income stream started paying.
  const frozenIndex = new Map<string, number>();

  let index = 1;
  let factor = 1;
  let minFactor = 1;
  let depletionAge: number | null = null;
  let lifetimeTax = 0;
  let lifetimeTaxReal = 0;

  // Roth contributions can come out before 59½ without penalty; earnings cannot.
  let rothBasis = accounts.reduce(
    (s, a, i) => s + (a.kind === 'roth' ? Math.min(bal[i], Math.max(0, a.source?.costBasis ?? 0)) : 0),
    0,
  );

  let homeValue = home.enabled ? Math.max(0, home.value) : 0;
  let homeBasis = home.enabled ? Math.max(0, home.purchasePrice) : 0;
  let mortgage = home.enabled ? Math.max(0, home.mortgageBalance) : 0;
  let sold = false;
  const deposit = (amount: number) => {
    const i = idx.taxable[0];
    bal[i] += amount;
    basis[i] += amount;
  };

  for (let t = 0; t < years; t++) {
    const age = profile.currentAge + t;
    const share = stockShare(market, age, profile.retirementAge);
    const r = share * path.stock[t] + (1 - share) * path.bond[t] - market.fees;
    const working = age < profile.retirementAge;

    // ---- Start of year: home sale and one-off events. ----
    let homeGain = 0;
    let saleProceeds = 0;
    let saleTax = 0;
    if (home.enabled && !sold && home.sellAge !== null && age >= home.sellAge) {
      sold = true;
      const costs = homeValue * SELLING_COST;
      homeGain = Math.max(0, homeValue - costs - homeBasis - homeSaleExclusion(profile.filing));
      let proceeds = Math.max(0, homeValue - costs - mortgage);
      if (working) {
        saleTax = Math.min(proceeds, homeGain * (WORKING_GAINS_RATE + profile.stateTaxRate));
        proceeds -= saleTax;
        homeGain = 0;
      }
      const next = Math.min(proceeds, Math.max(0, home.nextValue) * index);
      homeValue = next;
      homeBasis = next;
      mortgage = 0;
      saleProceeds = proceeds - next;
      deposit(saleProceeds);
    }
    let oneOff = 0;
    let extraSpending = 0;
    for (const e of plan.events) {
      if (e.age !== age || !(e.amount > 0)) continue;
      const amount = e.amount * index;
      if (e.kind === 'in') {
        deposit(amount);
        oneOff += amount;
      } else if (!working) {
        extraSpending += amount;
        oneOff -= amount;
      } else {
        // Paid from taxable savings while working; anything beyond that comes from pay.
        const have = sum(idx.taxable, bal);
        const frac = have > 0 ? Math.min(1, amount / have) : 0;
        for (const i of idx.taxable) {
          bal[i] *= 1 - frac;
          basis[i] *= 1 - frac;
        }
        oneOff -= have * frac;
      }
    }
    const homeEquity = homeValue - mortgage;
    const mortgageAtStart = mortgage;
    let mortgagePaid = 0;
    if (mortgage > 0) {
      const due = mortgage * (1 + home.mortgageRate);
      mortgagePaid = Math.min(due, Math.max(0, home.monthlyPayment) * 12);
      mortgage = due - mortgagePaid;
    }
    const rent = sold ? Math.max(0, home.rentAfter) * index : 0;

    const total = bal.reduce((s, b) => s + b, 0);
    totalsReal[t] = total / index;

    const row: YearRow | null = detail
      ? {
          age,
          year: startYear + t,
          phase: working ? 'work' : 'retire',
          priceIndex: index,
          stockShare: share,
          portfolioReturn: r,
          balances: bal.slice(),
          total,
          contributions: zeros(),
          employerMatch: 0,
          limited: false,
          spendingTarget: 0,
          spending: 0,
          socialSecurity: 0,
          pension: 0,
          otherIncome: 0,
          taxFreeIncome: 0,
          wages: 0,
          payrollTax: 0,
          withdrawals: zeros(),
          rmd: 0,
          conversion: 0,
          federalTax: 0,
          stateTax: 0,
          penalty: 0,
          shortfall: 0,
          reinvested: 0,
          homeEquity,
          mortgageBalance: mortgageAtStart,
          mortgagePaid,
          rent,
          homeSaleProceeds: saleProceeds,
          oneOff,
        }
      : null;

    for (const s of plan.incomes) {
      if (!s.cola && age >= s.startAge && !frozenIndex.has(s.id)) frozenIndex.set(s.id, index);
    }

    if (working) {
      // ---- Working year: contribute (within IRS limits), then grow. ----
      const wanted = accounts.map((a) =>
        a.source ? Math.max(0, a.source.contribution) * Math.pow(1 + a.source.contributionGrowth, t) : 0,
      );
      for (const group of ['401k', 'ira', 'hsa'] as const) {
        const members = accounts.map((a, i) => (LIMIT_GROUP[a.type] === group ? i : -1)).filter((i) => i >= 0);
        const want = sum(members, wanted);
        const limit = contributionLimit(group, age, profile.filing);
        if (want > limit) {
          for (const i of members) wanted[i] *= limit / want;
          if (row) row.limited = true;
        }
      }
      for (let i = 0; i < n; i++) {
        const src = accounts[i].source;
        const match = src?.matchPct && accounts[i].type.endsWith('401k')
          ? Math.min(wanted[i] * src.matchPct, src.matchCap ?? Infinity)
          : 0;
        const added = (wanted[i] + match) * index;
        // Contributions arrive through the year, so they earn about half a year's return.
        bal[i] = bal[i] * (1 + r) + added * (1 + r / 2);
        if (accounts[i].kind === 'taxable') basis[i] += added;
        if (accounts[i].kind === 'roth') rothBasis += wanted[i] * index;
        if (row) {
          row.contributions[i] = wanted[i] * index;
          row.employerMatch += match * index;
        }
      }
    } else {
      // ---- Retirement year: collect income, withdraw to meet spending, pay tax, then grow. ----
      const ss = age >= socialSecurity.claimAge ? ssAnnualReal * index : 0;
      let pension = 0;
      let other = 0;
      let taxFree = 0;
      for (const s of plan.incomes) {
        if (age < s.startAge || (s.endAge !== null && age > s.endAge)) continue;
        const amount = s.monthly * 12 * (s.cola ? index : frozenIndex.get(s.id) ?? index);
        if (s.kind === 'pension') pension += amount;
        else if (s.kind === 'other') other += amount;
        else taxFree += amount;
      }
      const wages = age < plan.partTime.untilAge ? Math.max(0, plan.partTime.annual) * index : 0;
      const payrollTax = wages * PAYROLL_TAX;
      other += wages;
      const cashIncome = ss + pension + other + taxFree - payrollTax;
      const ordinaryBase = pension + other;

      if (spending.strategy === 'guardrails') {
        // Funded ratio: portfolio vs the present value of what it still has to pay for.
        let pv = 0;
        for (let a = age; a <= profile.endAge; a++) {
          const need = plannedSpendReal(a) * factor + healthReal(a) - expectedIncomeReal(a);
          if (need > 0) pv += need / Math.pow(1 + discount, a - age);
        }
        const funded = pv > 0 ? total / index / pv : Infinity;
        if (funded < GUARD.cutBelow) factor = Math.max(GUARD.floor, factor * (1 - GUARD.step));
        else if (funded > GUARD.restoreAbove) factor = Math.min(GUARD.cap, factor * (1 + GUARD.step));
        minFactor = Math.min(minFactor, factor);
      }
      // The mortgage payment is fixed in nominal dollars; rent is already in healthReal.
      const target = (plannedSpendReal(age) * factor + healthReal(age)) * index + mortgagePaid + extraSpending;

      const pretaxTotal = sum(idx.pretax, bal);
      const rothTotal = sum(idx.roth, bal);
      const taxableTotal = sum(idx.taxable, bal);
      const hsaTotal = sum(idx.hsa, bal);
      const gainRatio = taxableTotal > 0 ? Math.max(0, 1 - sum(idx.taxable, basis) / taxableTotal) : 0;
      const rmd = age >= rmdAge ? pretaxTotal / rmdDivisor(age) : 0;
      const pretaxFree = pretaxTotal - rmd;
      const penaltyRate = age < PENALTY_AGE ? 0.1 : 0;
      const canConvert = strategy.rothConversions && age < rmdAge && age >= PENALTY_AGE && idx.roth.length > 0;

      // Order in which accounts are tapped beyond the RMD.
      type Step = { kind: TaxKind; cap: number };
      let steps: Step[];
      if (strategy.order === 'bracketFill' && age >= PENALTY_AGE) {
        const room = roomInBracket(strategy.bracketTarget, ordinaryBase + rmd, ss, profile.filing, age, index);
        const first = Math.min(pretaxFree, room);
        steps = [
          { kind: 'pretax', cap: first },
          { kind: 'taxable', cap: taxableTotal },
          { kind: 'roth', cap: rothTotal },
          { kind: 'pretax', cap: pretaxFree - first },
          { kind: 'hsa', cap: hsaTotal },
        ];
      } else if (age < PENALTY_AGE) {
        // Early retirement: use what can come out penalty-free first.
        const freeRoth = Math.min(rothTotal, rothBasis);
        steps = [
          { kind: 'taxable', cap: taxableTotal },
          { kind: 'roth', cap: freeRoth },
          { kind: 'pretax', cap: pretaxFree },
          { kind: 'roth', cap: rothTotal - freeRoth },
          { kind: 'hsa', cap: hsaTotal },
        ];
      } else {
        steps = [
          { kind: 'taxable', cap: taxableTotal },
          { kind: 'pretax', cap: pretaxFree },
          { kind: 'roth', cap: rothTotal },
          { kind: 'hsa', cap: hsaTotal },
        ];
      }
      const available = taxableTotal + pretaxFree + rothTotal + hsaTotal;

      const w = { pretax: 0, roth: 0, taxable: 0, hsa: 0 };
      let conv = 0;
      let fed = 0;
      let st = 0;
      let penalty = 0;
      /** Cash left to spend after tax if `gross` is withdrawn beyond the RMD. */
      const netOf = (gross: number): number => {
        w.pretax = rmd;
        w.roth = w.taxable = w.hsa = 0;
        let left = gross;
        for (const s of steps) {
          if (left <= 0) break;
          const take = Math.min(left, s.cap);
          w[s.kind] += take;
          left -= take;
        }
        const gains = w.taxable * gainRatio + homeGain;
        const ordinary = ordinaryBase + w.pretax;
        conv = canConvert
          ? Math.min(
              pretaxTotal - w.pretax,
              roomInBracket(strategy.bracketTarget, ordinary, ss, profile.filing, age, index),
            )
          : 0;
        fed = federalTax({ ordinary: ordinary + conv, gains, ss, filing: profile.filing, age, index }).federal;
        st = stateTax(ordinary + conv, gains, profile.stateTaxRate);
        penalty = penaltyRate * (w.pretax + Math.max(0, w.roth - rothBasis));
        return cashIncome + w.pretax + w.roth + w.taxable + w.hsa - fed - st - penalty;
      };

      let net = netOf(0);
      if (net < target) {
        net = netOf(available);
        if (net > target) {
          let lo = 0;
          let hi = available;
          for (let k = 0; k < 32; k++) {
            const mid = (lo + hi) / 2;
            if (netOf(mid) < target) lo = mid;
            else hi = mid;
          }
          net = netOf(hi);
        }
      }
      const shortfall = Math.max(0, target - net);
      const surplus = Math.max(0, net - target);
      if (depletionAge === null && shortfall > 0.01 * target) depletionAge = age;

      rothBasis = Math.max(0, rothBasis - w.roth);

      // Apply withdrawals pro rata within each tax kind.
      const totals = { pretax: pretaxTotal, roth: rothTotal, taxable: taxableTotal, hsa: hsaTotal };
      for (const kind of ['pretax', 'roth', 'taxable', 'hsa'] as const) {
        if (totals[kind] <= 0) continue;
        const frac = Math.min(1, w[kind] / totals[kind]);
        for (const i of idx[kind]) {
          const out = bal[i] * frac;
          if (kind === 'taxable') basis[i] *= 1 - frac;
          bal[i] -= out;
          if (row) row.withdrawals[i] = out;
        }
      }
      if (conv > 0) {
        const left = sum(idx.pretax, bal);
        const frac = left > 0 ? Math.min(1, conv / left) : 0;
        for (const i of idx.pretax) bal[i] *= 1 - frac;
        bal[idx.roth[0]] += conv;
      }
      if (surplus > 0) {
        // Income or RMDs beyond spending are saved, not spent.
        const i = idx.taxable[0];
        bal[i] += surplus;
        basis[i] += surplus;
      }
      for (let i = 0; i < n; i++) bal[i] *= 1 + r;

      const tax = fed + st + penalty + payrollTax;
      lifetimeTax += tax;
      lifetimeTaxReal += tax / index;
      if (row) {
        row.spendingTarget = target;
        row.spending = target - shortfall;
        row.socialSecurity = ss;
        row.pension = pension;
        row.otherIncome = other;
        row.taxFreeIncome = taxFree;
        row.wages = wages;
        row.otherIncome = other - wages;
        row.payrollTax = payrollTax;
        row.rmd = rmd;
        row.conversion = conv;
        row.federalTax = fed;
        row.stateTax = st;
        row.penalty = penalty;
        row.shortfall = shortfall;
        row.reinvested = surplus;
      }
    }

    if (saleTax > 0) {
      lifetimeTax += saleTax;
      lifetimeTaxReal += saleTax / index;
      if (row) row.federalTax += saleTax;
    }
    if (row) rows.push(row);
    homeValue *= (1 + path.infl[t]) * (1 + home.realAppreciation);
    index *= 1 + path.infl[t];
  }

  return {
    accounts,
    rows,
    totalsReal,
    finalReal: bal.reduce((s, b) => s + b, 0) / index,
    depletionAge,
    minSpendingFactor: minFactor,
    lifetimeTax,
    lifetimeTaxReal,
    finalHomeEquityReal: (homeValue - mortgage) / index,
  };
}
