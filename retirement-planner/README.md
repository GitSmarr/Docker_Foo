# Retirement Planner

A retirement calculator that runs entirely in the browser. It projects your savings to retirement, simulates
withdrawals after tax, and shows the range of outcomes across 1,000 simulated market futures.

Inspired by [mjcrepeau/retirement-planner](https://github.com/mjcrepeau/retirement-planner) (MIT), rewritten from
scratch with a more realistic model. US only for now.

## What is different from the original

| Area | Original | This version |
|---|---|---|
| Returns | One fixed return per account | Stock/bond mix with a glide path, fees, and 1,000 random futures (Monte Carlo) giving a chance of success |
| Spending | Derived from a withdrawal rate | You enter what you spend; optional late-life slowdown, pre-Medicare health cost, and guardrails that cut spending in bad markets |
| Social Security | Fixed amount | Benefit at 67 adjusted for the age you claim (62–70) |
| Pensions | Always inflation-adjusted | Optional: most private pensions are fixed and lose buying power |
| Contributions | Unlimited | Capped at IRS limits, with catch-up amounts |
| Taxes | Brackets, gains, Social Security | Adds the age-65 deduction, NIIT, exact after-tax spending solve, RMD surplus reinvested |
| Strategy | One withdrawal order | Bracket filling or conventional order, optional Roth conversions |
| Units | Future dollars | Today's dollars by default, switchable |
| Extras | | "Spending you can sustain" solver at 90% confidence |

Also added: a home with mortgage, sale and capital-gains exclusion; one-off money in or out; part-time work after leaving full-time work; and a "When can I retire?" view showing the chance of success for every retirement age.

Not carried over yet: Canada, PDF report, per-figure calculation breakdowns.

## Run it

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # engine tests
npm run build    # static site in dist/
```

Or with Docker: `docker compose up -d --build`, then open http://localhost:8080.

## Layout

- `src/engine/` – pure TypeScript model, no UI: `tax.ts` (2026 federal rules), `market.ts` (return paths),
  `simulate.ts` (one future, year by year), `montecarlo.ts` (many futures), `engine.test.ts`.
- `src/components/` – inputs, charts, table, methodology.
- `src/worker.ts` – runs the Monte Carlo off the main thread.

Estimates only; not financial advice. The Method tab in the app lists what the model leaves out.
