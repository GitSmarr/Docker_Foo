import type { Market } from './types';

/** One simulated future: yearly nominal stock/bond returns and inflation. */
export interface Path {
  stock: number[];
  bond: number[];
  infl: number[];
}

/** Seeded PRNG (mulberry32) so results are stable between renders. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rand: () => number): number {
  let u = 0;
  while (u === 0) u = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

/** Log-normal parameters matching an arithmetic mean and volatility. */
function logParams(mean: number, vol: number): { m: number; s: number } {
  const s2 = Math.log(1 + (vol * vol) / ((1 + mean) * (1 + mean)));
  return { m: Math.log(1 + mean) - s2 / 2, s: Math.sqrt(s2) };
}

/** Median (geometric) yearly return implied by a mean and volatility. */
export function medianReturn(mean: number, vol: number): number {
  return Math.exp(logParams(mean, vol).m) - 1;
}

const STOCK_BOND_CORRELATION = 0.1;
const INFLATION_PERSISTENCE = 0.6;

/** The "typical" future: every year earns the median return. */
export function medianPath(market: Market, years: number): Path {
  return {
    stock: new Array(years).fill(medianReturn(market.stockReturn, market.stockVol)),
    bond: new Array(years).fill(medianReturn(market.bondReturn, market.bondVol)),
    infl: new Array(years).fill(market.inflation),
  };
}

/** A random future: correlated log-normal returns and persistent (AR-1) inflation. */
export function randomPath(market: Market, years: number, rand: () => number): Path {
  const s = logParams(market.stockReturn, market.stockVol);
  const b = logParams(market.bondReturn, market.bondVol);
  const rho = STOCK_BOND_CORRELATION;
  const shock = market.inflationVol * Math.sqrt(1 - INFLATION_PERSISTENCE ** 2);
  const path: Path = { stock: new Array(years), bond: new Array(years), infl: new Array(years) };
  let infl = market.inflation;
  for (let t = 0; t < years; t++) {
    const z1 = gaussian(rand);
    const z2 = rho * z1 + Math.sqrt(1 - rho * rho) * gaussian(rand);
    path.stock[t] = Math.exp(s.m + s.s * z1) - 1;
    path.bond[t] = Math.exp(b.m + b.s * z2) - 1;
    infl = market.inflation + INFLATION_PERSISTENCE * (infl - market.inflation) + shock * gaussian(rand);
    path.infl[t] = Math.max(-0.02, infl);
  }
  return path;
}

/** Stock share at a given age: flat, then a linear glide into the retirement mix. */
export function stockShare(market: Market, age: number, retirementAge: number): number {
  if (age >= retirementAge) return market.stocksPost;
  const yearsLeft = retirementAge - age;
  if (market.glideYears <= 0 || yearsLeft >= market.glideYears) return market.stocksPre;
  const w = yearsLeft / market.glideYears;
  return market.stocksPost + (market.stocksPre - market.stocksPost) * w;
}

/** Median real (after inflation and fees) portfolio return for a stock share. */
export function medianRealReturn(market: Market, share: number): number {
  const nominal =
    share * medianReturn(market.stockReturn, market.stockVol) +
    (1 - share) * medianReturn(market.bondReturn, market.bondVol) -
    market.fees;
  return (1 + nominal) / (1 + market.inflation) - 1;
}
