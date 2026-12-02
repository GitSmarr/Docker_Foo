import type { SimResult, YearRow } from '../engine/simulate';
import { money } from '../format';

const COLUMNS: { label: string; get: (r: YearRow) => number }[] = [
  { label: 'Start balance', get: (r) => r.total },
  { label: 'Saved', get: (r) => r.contributions.reduce((s, v) => s + v, 0) + r.employerMatch },
  { label: 'Spending', get: (r) => r.spending },
  { label: 'Social Security', get: (r) => r.socialSecurity },
  { label: 'Part-time pay', get: (r) => r.wages },
  { label: 'Other income', get: (r) => r.pension + r.otherIncome + r.taxFreeIncome },
  { label: 'Withdrawals', get: (r) => r.withdrawals.reduce((s, v) => s + v, 0) },
  { label: 'of which RMD', get: (r) => r.rmd },
  { label: 'Roth conversion', get: (r) => r.conversion },
  { label: 'Federal tax', get: (r) => r.federalTax },
  { label: 'State tax', get: (r) => r.stateTax },
  { label: 'Penalty', get: (r) => r.penalty },
  { label: 'Payroll tax', get: (r) => r.payrollTax },
  { label: 'Reinvested', get: (r) => r.reinvested },
  { label: 'Home equity', get: (r) => r.homeEquity },
  { label: 'Mortgage paid', get: (r) => r.mortgagePaid },
  { label: 'Rent', get: (r) => r.rent },
  { label: 'Home sale cash', get: (r) => r.homeSaleProceeds },
  { label: 'One-off', get: (r) => r.oneOff },
  { label: 'Shortfall', get: (r) => r.shortfall },
];

function download(sim: SimResult, real: boolean) {
  const head = ['Age', 'Year', 'Phase', 'Price index', 'Stock share', 'Portfolio return', ...COLUMNS.map((c) => c.label)];
  const lines = sim.rows.map((r) => {
    const k = real ? 1 / r.priceIndex : 1;
    return [r.age, r.year, r.phase, r.priceIndex.toFixed(4), r.stockShare.toFixed(3), r.portfolioReturn.toFixed(4), ...COLUMNS.map((c) => (c.get(r) * k).toFixed(2))].join(',');
  });
  const blob = new Blob([[head.join(','), ...lines].join('\n')], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `retirement-plan-${real ? 'todays-dollars' : 'future-dollars'}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function YearTable({ sim, real }: { sim: SimResult; real: boolean }) {
  const cell = (v: number) => (Math.abs(v) < 0.5 ? <span className="muted">–</span> : money(v));
  return (
    <div className="chart">
      <div className="table-head">
        <div>
          <h3>Year by year</h3>
          <p>Typical (median-return) path, in {real ? "today's dollars" : 'future (inflated) dollars'}.</p>
        </div>
        <button type="button" onClick={() => download(sim, real)}>
          Download CSV
        </button>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Age</th>
              <th>Year</th>
              {COLUMNS.map((c) => (
                <th key={c.label}>{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sim.rows.map((r) => {
              const k = real ? 1 / r.priceIndex : 1;
              return (
                <tr key={r.age} className={r.shortfall > 0.01 * r.spendingTarget ? 'short' : undefined}>
                  <th>{r.age}</th>
                  <td>{r.year}</td>
                  {COLUMNS.map((c) => (
                    <td key={c.label}>{cell(c.get(r) * k)}</td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
