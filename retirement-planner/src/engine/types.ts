export type AccountType = 'trad401k' | 'roth401k' | 'tradIra' | 'rothIra' | 'taxable' | 'hsa';
export type TaxKind = 'pretax' | 'roth' | 'taxable' | 'hsa';
export type Filing = 'single' | 'mfj';

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  balance: number;
  /** Annual employee contribution, today's dollars. */
  contribution: number;
  /** Real (above-inflation) yearly growth of the contribution, decimal. */
  contributionGrowth: number;
  /** Employer match as a fraction of the employee contribution (401k only). */
  matchPct?: number;
  /** Yearly cap on the employer match, today's dollars. */
  matchCap?: number;
  /**
   * Taxable accounts: amount originally invested (defaults to the balance).
   * Roth accounts: contributions made so far, which can be withdrawn early without penalty (defaults to 0).
   */
  costBasis?: number;
}

export type IncomeKind = 'pension' | 'other' | 'taxFree';

export interface IncomeStream {
  id: string;
  name: string;
  /** Monthly amount in today's dollars. */
  monthly: number;
  startAge: number;
  /** Last age the income is received; null = for life. */
  endAge: number | null;
  kind: IncomeKind;
  /** True: rises with inflation for life. False: frozen in nominal terms once it starts. */
  cola: boolean;
}

export interface SocialSecurity {
  /** Monthly benefit at full retirement age (67), today's dollars. Household total. */
  monthlyAtFRA: number;
  claimAge: number;
}

export interface Profile {
  currentAge: number;
  retirementAge: number;
  /** Plan through this age (inclusive). */
  endAge: number;
  filing: Filing;
  /** Flat effective state income tax rate, decimal. */
  stateTaxRate: number;
}

export interface Spending {
  /** Yearly after-tax retirement spending, today's dollars. */
  annual: number;
  strategy: 'fixed' | 'guardrails';
  /** Real yearly decline in spending after age 75, decimal (e.g. 0.01). */
  lateLifeDecline: number;
  /** Extra yearly health cost before Medicare (age 65), today's dollars. */
  preMedicareHealth: number;
}

export interface Market {
  /** Nominal arithmetic mean yearly returns and volatilities, decimals. */
  stockReturn: number;
  stockVol: number;
  bondReturn: number;
  bondVol: number;
  inflation: number;
  inflationVol: number;
  /** Yearly investment cost (expense ratios, advisory fees), decimal. */
  fees: number;
  /** Stock share of the portfolio while working / in retirement, 0..1. */
  stocksPre: number;
  stocksPost: number;
  /** Years before retirement over which the allocation glides from pre to post. */
  glideYears: number;
}

export interface Strategy {
  order: 'conventional' | 'bracketFill';
  rothConversions: boolean;
  /** Bracket to fill with pre-tax withdrawals / conversions (0.12, 0.22, 0.24). */
  bracketTarget: number;
}

export interface Home {
  enabled: boolean;
  /** Market value today. */
  value: number;
  /** What you paid plus improvements: the basis for capital gains. */
  purchasePrice: number;
  /** Yearly appreciation above inflation, decimal. */
  realAppreciation: number;
  mortgageBalance: number;
  /** Fixed yearly interest rate, decimal. */
  mortgageRate: number;
  /** Monthly principal and interest. Fixed in nominal dollars. */
  monthlyPayment: number;
  /** Sell at this age; null = keep for life. */
  sellAge: number | null;
  /** Price of the next home bought with the proceeds, today's dollars (0 = none). */
  nextValue: number;
  /** Yearly rent after selling, today's dollars (0 = none). */
  rentAfter: number;
}

/** A one-off amount at a given age, today's dollars. */
export interface OneOff {
  id: string;
  name: string;
  age: number;
  amount: number;
  /** 'in': tax-free money received (inheritance, gift). 'out': a large expense. */
  kind: 'in' | 'out';
}

/** Part-time work after leaving the full-time job ("barista FIRE"). */
export interface PartTime {
  /** Yearly pay before tax, today's dollars. */
  annual: number;
  /** Works part-time from the retirement age until this age (exclusive). */
  untilAge: number;
}

export interface Plan {
  partTime: PartTime;
  home: Home;
  events: OneOff[];
  profile: Profile;
  accounts: Account[];
  incomes: IncomeStream[];
  socialSecurity: SocialSecurity;
  spending: Spending;
  market: Market;
  strategy: Strategy;
}

export const ACCOUNT_TYPES: { type: AccountType; label: string; kind: TaxKind; match: boolean }[] = [
  { type: 'trad401k', label: 'Traditional 401(k)', kind: 'pretax', match: true },
  { type: 'roth401k', label: 'Roth 401(k)', kind: 'roth', match: true },
  { type: 'tradIra', label: 'Traditional IRA', kind: 'pretax', match: false },
  { type: 'rothIra', label: 'Roth IRA', kind: 'roth', match: false },
  { type: 'taxable', label: 'Taxable brokerage', kind: 'taxable', match: false },
  { type: 'hsa', label: 'HSA', kind: 'hsa', match: false },
];

export function taxKind(type: AccountType): TaxKind {
  return ACCOUNT_TYPES.find((a) => a.type === type)!.kind;
}

export function typeLabel(type: AccountType): string {
  return ACCOUNT_TYPES.find((a) => a.type === type)!.label;
}
