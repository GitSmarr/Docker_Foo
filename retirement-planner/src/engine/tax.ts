import type { Filing } from './types';

/** Tax year of the figures below. Bracket thresholds are indexed to inflation in projections. */
export const TAX_YEAR = 2026;

interface Bracket {
  top: number;
  rate: number;
}

const ORDINARY: Record<Filing, Bracket[]> = {
  single: [
    { top: 12400, rate: 0.1 },
    { top: 50400, rate: 0.12 },
    { top: 105700, rate: 0.22 },
    { top: 201775, rate: 0.24 },
    { top: 256225, rate: 0.32 },
    { top: 640600, rate: 0.35 },
    { top: Infinity, rate: 0.37 },
  ],
  mfj: [
    { top: 24800, rate: 0.1 },
    { top: 100800, rate: 0.12 },
    { top: 211400, rate: 0.22 },
    { top: 403550, rate: 0.24 },
    { top: 512450, rate: 0.32 },
    { top: 768700, rate: 0.35 },
    { top: Infinity, rate: 0.37 },
  ],
};

const GAINS: Record<Filing, Bracket[]> = {
  single: [
    { top: 49450, rate: 0 },
    { top: 545500, rate: 0.15 },
    { top: Infinity, rate: 0.2 },
  ],
  mfj: [
    { top: 98900, rate: 0 },
    { top: 613700, rate: 0.15 },
    { top: Infinity, rate: 0.2 },
  ],
};

const STANDARD_DEDUCTION: Record<Filing, number> = { single: 16100, mfj: 32200 };
/** Extra standard deduction at 65+: per person. */
const SENIOR_EXTRA: Record<Filing, number> = { single: 2050, mfj: 1650 };

/** Frozen by statute: never indexed to inflation. */
const SS_THRESHOLDS: Record<Filing, { base: number; upper: number }> = {
  single: { base: 25000, upper: 34000 },
  mfj: { base: 32000, upper: 44000 },
};
/** Net investment income tax threshold: also not indexed. */
const NIIT_THRESHOLD: Record<Filing, number> = { single: 200000, mfj: 250000 };
const NIIT_RATE = 0.038;

export interface TaxInput {
  /** Ordinary income excluding Social Security (pre-tax withdrawals, pensions, conversions). */
  ordinary: number;
  /** Realized long-term capital gains. */
  gains: number;
  /** Gross Social Security benefits. */
  ss: number;
  filing: Filing;
  age: number;
  /** Cumulative inflation since TAX_YEAR used to index brackets and deductions. */
  index: number;
}

export interface TaxResult {
  federal: number;
  taxableSS: number;
  deduction: number;
  niit: number;
}

export function standardDeduction(filing: Filing, age: number, index: number): number {
  const people = filing === 'mfj' ? 2 : 1;
  return (STANDARD_DEDUCTION[filing] + (age >= 65 ? SENIOR_EXTRA[filing] * people : 0)) * index;
}

/** Taxable part of Social Security under the provisional-income rules (0–85%). */
export function taxableSocialSecurity(otherIncome: number, ss: number, filing: Filing): number {
  if (ss <= 0) return 0;
  const { base, upper } = SS_THRESHOLDS[filing];
  const provisional = otherIncome + ss / 2;
  if (provisional <= base) return 0;
  if (provisional <= upper) return Math.min(0.5 * ss, 0.5 * (provisional - base));
  return Math.min(0.85 * ss, 0.85 * (provisional - upper) + Math.min(0.5 * ss, 0.5 * (upper - base)));
}

function bracketTax(income: number, brackets: Bracket[], index: number): number {
  let tax = 0;
  let floor = 0;
  for (const b of brackets) {
    const top = b.top * index;
    if (income <= floor) break;
    tax += (Math.min(income, top) - floor) * b.rate;
    floor = top;
  }
  return tax;
}

export function federalTax(input: TaxInput): TaxResult {
  const { ordinary, gains, ss, filing, age, index } = input;
  const taxableSS = taxableSocialSecurity(ordinary + gains, ss, filing);
  const deduction = standardDeduction(filing, age, index);
  const ordinaryIncome = ordinary + taxableSS;
  const taxableOrdinary = Math.max(0, ordinaryIncome - deduction);
  const taxableGains = Math.max(0, gains - Math.max(0, deduction - ordinaryIncome));

  let tax = bracketTax(taxableOrdinary, ORDINARY[filing], index);

  // Long-term gains stack on top of ordinary income in their own brackets.
  let floor = 0;
  const gainsStart = taxableOrdinary;
  const gainsEnd = taxableOrdinary + taxableGains;
  for (const b of GAINS[filing]) {
    const top = b.top * index;
    const lo = Math.max(floor, gainsStart);
    const hi = Math.min(top, gainsEnd);
    if (hi > lo) tax += (hi - lo) * b.rate;
    floor = top;
  }

  const magi = ordinaryIncome + gains;
  const niit = NIIT_RATE * Math.min(gains, Math.max(0, magi - NIIT_THRESHOLD[filing]));
  return { federal: tax + niit, taxableSS, deduction, niit };
}

/**
 * How much more ordinary income fits before leaving the bracket taxed at `rate`.
 * Assumes the worst case of 85% of Social Security being taxable, so it never overshoots.
 */
export function roomInBracket(
  rate: number,
  ordinary: number,
  ss: number,
  filing: Filing,
  age: number,
  index: number,
): number {
  const bracket = ORDINARY[filing].find((b) => Math.abs(b.rate - rate) < 1e-9);
  if (!bracket || bracket.top === Infinity) return 0;
  const ceiling = bracket.top * index + standardDeduction(filing, age, index);
  return Math.max(0, ceiling - ordinary - 0.85 * ss);
}

/** State tax: flat effective rate on income other than Social Security. */
export function stateTax(ordinary: number, gains: number, rate: number): number {
  return Math.max(0, ordinary + gains) * rate;
}

// --- Social Security claiming -------------------------------------------------

export const FULL_RETIREMENT_AGE = 67;

/** Benefit multiplier relative to the full-retirement-age amount (FRA 67). */
export function claimingFactor(claimAge: number): number {
  const age = Math.min(70, Math.max(62, claimAge));
  const months = Math.round((age - FULL_RETIREMENT_AGE) * 12);
  if (months >= 0) return 1 + months * (2 / 300); // +8% per year delayed
  const early = -months;
  return 1 - Math.min(early, 36) * (5 / 900) - Math.max(0, early - 36) * (5 / 1200);
}

// --- Required minimum distributions -------------------------------------------

const UNIFORM_LIFETIME = [
  26.5, 25.5, 24.6, 23.7, 22.9, 22.0, 21.1, 20.2, 19.4, 18.5, 17.7, 16.8, 16.0, 15.2, 14.4, 13.7,
  12.9, 12.2, 11.5, 10.8, 10.1, 9.5, 8.9, 8.4, 7.8, 7.3, 6.8, 6.4, 6.0, 5.6, 5.2, 4.9, 4.6, 4.3, 4.1,
  3.9, 3.7, 3.5, 3.4, 3.3, 3.1, 3.0, 2.9, 2.8, 2.7, 2.5, 2.3, 2.0,
]; // ages 73..120

/** SECURE 2.0: RMDs begin at 73 if born before 1960, otherwise 75. */
export function rmdStartAge(birthYear: number): number {
  return birthYear >= 1960 ? 75 : 73;
}

export function rmdDivisor(age: number): number {
  if (age < 73) return Infinity;
  return UNIFORM_LIFETIME[Math.min(age, 120) - 73];
}

// --- Contribution limits (2026, indexed in projections) ------------------------

/** Per-person employee limits; doubled for a married couple. */
export function contributionLimit(group: '401k' | 'ira' | 'hsa', age: number, filing: Filing): number {
  const people = filing === 'mfj' ? 2 : 1;
  if (group === '401k') {
    const catchUp = age >= 60 && age <= 63 ? 11250 : age >= 50 ? 8000 : 0;
    return (24500 + catchUp) * people;
  }
  if (group === 'ira') return (7500 + (age >= 50 ? 1100 : 0)) * people;
  return (filing === 'mfj' ? 8750 : 4400) + (age >= 55 ? 1000 * people : 0);
}

// --- Home sale ---------------------------------------------------------------

/** Gain on a primary home excluded from tax (Section 121). Not indexed to inflation. */
export function homeSaleExclusion(filing: Filing): number {
  return filing === 'mfj' ? 500000 : 250000;
}
