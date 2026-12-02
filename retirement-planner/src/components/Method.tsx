import { TAX_YEAR } from '../engine/tax';

export function Method() {
  return (
    <div className="chart method">
      <h3>How this works</h3>
      <p>
        The planner steps through your life one year at a time. While you work it adds your contributions and employer
        match and grows the balances. Once you retire it collects Social Security and other income, withdraws just
        enough to cover your spending <em>after</em> federal and state tax, then grows what is left.
      </p>
      <h4>Market risk</h4>
      <p>
        Returns are not a fixed number. Each of 1,000 simulated futures draws a different sequence of stock returns, bond
        returns and inflation (log-normal returns; inflation that persists from year to year). The chance of success is
        the share of futures in which your spending is met every year. Other charts show the single "typical" future in
        which every year earns the median return, which is lower than the average return because volatility drags on
        compounding.
      </p>
      <h4>Taxes ({TAX_YEAR} law, indexed to inflation)</h4>
      <ul>
        <li>Federal brackets and standard deduction, including the extra deduction at 65.</li>
        <li>Long-term capital gains at 0/15/20%, stacked on ordinary income, on the gain part of taxable withdrawals only.</li>
        <li>Social Security taxed through the provisional-income formula; its thresholds are fixed by law and are not indexed.</li>
        <li>3.8% net investment income tax, a flat state rate (Social Security exempt), and a 10% penalty on retirement-account withdrawals before 59½.</li>
        <li>Required minimum distributions from 73 or 75 depending on birth year; any RMD you do not need is reinvested in a taxable account.</li>
      </ul>
      <h4>Other rules</h4>
      <ul>
        <li>Contributions are capped at the IRS limits (with catch-up amounts from 50), which rise with inflation.</li>
        <li>Social Security is reduced for claiming before 67 and raised 8% a year for waiting, up to 70.</li>
        <li>Pensions without a cost-of-living adjustment lose buying power every year after they start.</li>
        <li>Guardrails cut spending 10% when the portfolio covers less than 90% of remaining planned spending, never below 75% of plan, and restore it when the portfolio recovers.</li>
      </ul>
      <h4>What it leaves out</h4>
      <p>
        Taxes on dividends and interest while you hold a taxable account, Medicare premium surcharges, state-specific
        rules, itemised deductions, a second earner with a different age, home equity, long-term care and changes in tax
        law. Withdrawals from Roth accounts before 59½ are treated as fully penalised, which is conservative. This is an
        estimate to explore trade-offs, not financial advice.
      </p>
    </div>
  );
}
