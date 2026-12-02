import type { Plan } from './types';

export const DEFAULT_PLAN: Plan = {
  profile: { currentAge: 40, retirementAge: 65, endAge: 95, filing: 'single', stateTaxRate: 0.04 },
  accounts: [
    {
      id: 'a1',
      name: 'Company 401(k)',
      type: 'trad401k',
      balance: 150000,
      contribution: 15000,
      contributionGrowth: 0.01,
      matchPct: 0.5,
      matchCap: 4500,
    },
    { id: 'a2', name: 'Roth IRA', type: 'rothIra', balance: 40000, contribution: 7000, contributionGrowth: 0 },
    {
      id: 'a3',
      name: 'Brokerage',
      type: 'taxable',
      balance: 25000,
      contribution: 3000,
      contributionGrowth: 0,
      costBasis: 18000,
    },
  ],
  incomes: [],
  socialSecurity: { monthlyAtFRA: 2400, claimAge: 67 },
  spending: { annual: 70000, strategy: 'fixed', lateLifeDecline: 0.01, preMedicareHealth: 0 },
  market: {
    stockReturn: 0.09,
    stockVol: 0.17,
    bondReturn: 0.045,
    bondVol: 0.06,
    inflation: 0.027,
    inflationVol: 0.012,
    fees: 0.002,
    stocksPre: 0.85,
    stocksPost: 0.55,
    glideYears: 10,
  },
  strategy: { order: 'bracketFill', rothConversions: false, bracketTarget: 0.12 },
};
