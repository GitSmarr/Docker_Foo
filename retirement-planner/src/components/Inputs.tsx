import { claimingFactor } from '../engine/tax';
import { ACCOUNT_TYPES, taxKind, type Account, type IncomeStream, type OneOff, type Plan } from '../engine/types';
import { money, pct } from '../format';
import { Check, Num, Section, Select, Text } from './fields';

const MAX_ACCOUNTS = 5;
const newId = () => Math.random().toString(36).slice(2, 10);

export function Inputs({ plan, onChange }: { plan: Plan; onChange: (p: Plan) => void }) {
  const set = <K extends keyof Plan>(key: K, patch: Partial<Plan[K]>) =>
    onChange({ ...plan, [key]: { ...(plan[key] as object), ...patch } });
  const { profile, spending, market, strategy, socialSecurity: ss, home, partTime } = plan;
  const setEvent = (id: string, patch: Partial<OneOff>) =>
    onChange({ ...plan, events: plan.events.map((e) => (e.id === id ? { ...e, ...patch } : e)) });

  const setAccount = (id: string, patch: Partial<Account>) =>
    onChange({ ...plan, accounts: plan.accounts.map((a) => (a.id === id ? { ...a, ...patch } : a)) });
  const setIncome = (id: string, patch: Partial<IncomeStream>) =>
    onChange({ ...plan, incomes: plan.incomes.map((s) => (s.id === id ? { ...s, ...patch } : s)) });

  const saved = plan.accounts.reduce((s, a) => s + a.balance, 0);
  const ssMonthly = ss.monthlyAtFRA * claimingFactor(ss.claimAge);

  return (
    <div className="inputs">
      <Section title="You" summary={`Age ${profile.currentAge}, retire at ${profile.retirementAge}`} open>
        <div className="grid3">
          <Num label="Current age" kind="int" min={18} max={100} value={profile.currentAge} onChange={(v) => set('profile', { currentAge: v })} />
          <Num label="Retire at" kind="int" min={18} max={100} value={profile.retirementAge} onChange={(v) => set('profile', { retirementAge: v })} />
          <Num label="Plan to age" kind="int" min={50} max={110} value={profile.endAge} onChange={(v) => set('profile', { endAge: v })} />
        </div>
        <div className="grid2">
          <Select
            label="Tax filing"
            value={profile.filing}
            options={[
              { value: 'single', label: 'Single' },
              { value: 'mfj', label: 'Married, joint' },
            ]}
            onChange={(v) => set('profile', { filing: v })}
          />
          <Num label="State income tax" kind="pct" max={0.15} value={profile.stateTaxRate} onChange={(v) => set('profile', { stateTaxRate: v })} hint="Effective rate; 0 if none" />
        </div>
      </Section>

      <Section title="Part-time work after leaving" summary={partTime.annual > 0 ? `${money(partTime.annual)} a year until ${partTime.untilAge}` : 'None'} open>
        <div className="grid2">
          <Num label="Pay per year, before tax" value={partTime.annual} onChange={(v) => set('partTime', { annual: v })} hint="Today's dollars; 0 for a full stop" />
          <Num label="Until age" kind="int" max={100} value={partTime.untilAge} onChange={(v) => set('partTime', { untilAge: v })} />
        </div>
        <p className="hint">
          "Barista FIRE": leave full-time work at your "Retire at" age, stop saving, and cover part of your spending with lighter work. If the job comes with health cover, leave "Health cost before 65" at 0.
        </p>
      </Section>

      <Section title="Spending in retirement" summary={`${money(spending.annual)} a year`} open>
        <Num label="Yearly spending after tax" value={spending.annual} onChange={(v) => set('spending', { annual: v })} hint="In today's dollars. Rises with inflation." />
        <div className="grid2">
          <Num label="Slowdown after 75" kind="pct" max={0.05} value={spending.lateLifeDecline} onChange={(v) => set('spending', { lateLifeDecline: v })} hint="Real drop per year; retirees typically spend ~1% less" />
          <Num label="Health cost before 65" value={spending.preMedicareHealth} onChange={(v) => set('spending', { preMedicareHealth: v })} hint="Extra per year until Medicare" />
        </div>
        <Select
          label="When markets fall"
          value={spending.strategy}
          options={[
            { value: 'fixed', label: 'Keep spending the same' },
            { value: 'guardrails', label: 'Cut back, restore later (guardrails)' },
          ]}
          onChange={(v) => set('spending', { strategy: v })}
          hint={spending.strategy === 'guardrails' ? 'Trims spending 10% at a time, down to 75% of plan, when the portfolio falls behind.' : undefined}
        />
      </Section>

      <Section title="Accounts" summary={`${money(saved)} saved`} open>
        {plan.accounts.map((a) => (
          <div className="card" key={a.id}>
            <div className="card-head">
              <input className="card-title" aria-label="Account name" value={a.name} onChange={(e) => setAccount(a.id, { name: e.target.value })} />
              <button type="button" className="ghost" aria-label={`Remove ${a.name}`} onClick={() => onChange({ ...plan, accounts: plan.accounts.filter((x) => x.id !== a.id) })}>
                Remove
              </button>
            </div>
            <Select
              label="Type"
              value={a.type}
              options={ACCOUNT_TYPES.map((t) => ({ value: t.type, label: t.label }))}
              onChange={(v) => setAccount(a.id, { type: v })}
            />
            <div className="grid2">
              <Num label="Balance today" value={a.balance} onChange={(v) => setAccount(a.id, { balance: v })} />
              <Num label="You add per year" value={a.contribution} onChange={(v) => setAccount(a.id, { contribution: v })} />
            </div>
            <div className="grid2">
              <Num label="Raises above inflation" kind="pct" min={-0.1} max={0.2} value={a.contributionGrowth} onChange={(v) => setAccount(a.id, { contributionGrowth: v })} hint="Yearly growth of what you add" />
              {taxKind(a.type) === 'roth' && (
                <Num label="Contributions so far" value={a.costBasis ?? 0} onChange={(v) => setAccount(a.id, { costBasis: v })} hint="Can be withdrawn before 59½ without penalty" />
              )}
              {taxKind(a.type) === 'taxable' && (
                <Num label="Cost basis" value={a.costBasis ?? a.balance} onChange={(v) => setAccount(a.id, { costBasis: v })} hint="What you paid in; gains above it are taxed" />
              )}
            </div>
            {a.type.endsWith('401k') && (
              <div className="grid2">
                <Num label="Employer match" kind="pct" max={2} value={a.matchPct ?? 0} onChange={(v) => setAccount(a.id, { matchPct: v })} hint="Of what you add" />
                <Num label="Match cap per year" value={a.matchCap ?? 0} onChange={(v) => setAccount(a.id, { matchCap: v })} />
              </div>
            )}
          </div>
        ))}
        {plan.accounts.length < MAX_ACCOUNTS && (
          <button
            type="button"
            className="add"
            onClick={() =>
              onChange({
                ...plan,
                accounts: [...plan.accounts, { id: newId(), name: 'New account', type: 'taxable', balance: 0, contribution: 0, contributionGrowth: 0 }],
              })
            }
          >
            + Add account
          </button>
        )}
      </Section>

      <Section title="Social Security & other income" summary={ss.monthlyAtFRA > 0 ? `${money(ssMonthly)}/mo from ${ss.claimAge}` : 'None'}>
        <div className="grid2">
          <Num label="Monthly benefit at 67" value={ss.monthlyAtFRA} onChange={(v) => set('socialSecurity', { monthlyAtFRA: v })} hint="From your SSA statement, today's dollars. Household total." />
          <Num label="Claim at age" kind="int" min={62} max={70} value={ss.claimAge} onChange={(v) => set('socialSecurity', { claimAge: v })} hint={`${pct(claimingFactor(ss.claimAge))} of the age-67 benefit: ${money(ssMonthly)}/mo`} />
        </div>
        {plan.incomes.map((s) => (
          <div className="card" key={s.id}>
            <div className="card-head">
              <input className="card-title" aria-label="Income name" value={s.name} onChange={(e) => setIncome(s.id, { name: e.target.value })} />
              <button type="button" className="ghost" aria-label={`Remove ${s.name}`} onClick={() => onChange({ ...plan, incomes: plan.incomes.filter((x) => x.id !== s.id) })}>
                Remove
              </button>
            </div>
            <div className="grid3">
              <Num label="Per month" value={s.monthly} onChange={(v) => setIncome(s.id, { monthly: v })} />
              <Num label="From age" kind="int" max={110} value={s.startAge} onChange={(v) => setIncome(s.id, { startAge: v })} />
              <Text label="Until age" value={s.endAge === null ? '' : String(s.endAge)} onChange={(v) => setIncome(s.id, { endAge: /^\d+$/.test(v.trim()) ? Number(v) : null })} />
            </div>
            <Select
              label="Taxed as"
              value={s.kind}
              options={[
                { value: 'pension', label: 'Pension / annuity (taxable)' },
                { value: 'other', label: 'Work or rental income (taxable)' },
                { value: 'taxFree', label: 'Tax-free' },
              ]}
              onChange={(v) => setIncome(s.id, { kind: v })}
            />
            <Check label="Rises with inflation (most private pensions do not)" checked={s.cola} onChange={(v) => setIncome(s.id, { cola: v })} />
          </div>
        ))}
        <button
          type="button"
          className="add"
          onClick={() =>
            onChange({
              ...plan,
              incomes: [...plan.incomes, { id: newId(), name: 'Pension', monthly: 1000, startAge: profile.retirementAge, endAge: null, kind: 'pension', cola: false }],
            })
          }
        >
          + Add pension or other income
        </button>
      </Section>

      <Section title="Home & mortgage" summary={home.enabled ? `${money(home.value - home.mortgageBalance)} equity` : 'Not included'}>
        <Check label="Include my home in the plan" checked={home.enabled} onChange={(v) => set('home', { enabled: v })} />
        {home.enabled && (
          <>
            <div className="grid2">
              <Num label="Value today" value={home.value} onChange={(v) => set('home', { value: v })} />
              <Num label="Growth above inflation" kind="pct" min={-0.05} max={0.1} value={home.realAppreciation} onChange={(v) => set('home', { realAppreciation: v })} hint="Per year; long-run US average is about 1%" />
              <Num label="Mortgage balance" value={home.mortgageBalance} onChange={(v) => set('home', { mortgageBalance: v })} />
              <Num label="Interest rate" kind="pct" max={0.2} value={home.mortgageRate} onChange={(v) => set('home', { mortgageRate: v })} />
            </div>
            <Num label="Monthly payment (principal + interest)" value={home.monthlyPayment} onChange={(v) => set('home', { monthlyPayment: v })} hint="Paid from your pay while working, then added to retirement spending until the loan is cleared. Keep property tax, insurance and upkeep in your yearly spending." />
            <div className="grid2">
              <Text label="Sell at age" value={home.sellAge === null ? '' : String(home.sellAge)} onChange={(v) => set('home', { sellAge: /^\d+$/.test(v.trim()) ? Number(v) : null })} />
              <Num label="What you paid" value={home.purchasePrice} onChange={(v) => set('home', { purchasePrice: v })} hint="Plus improvements; sets the taxable gain" />
            </div>
            <p className="hint">Leave "Sell at age" blank to keep the home for life.</p>
            {home.sellAge !== null && (
              <div className="grid2">
                <Num label="Next home costs" value={home.nextValue} onChange={(v) => set('home', { nextValue: v })} hint="Today's dollars, bought with cash; 0 if none" />
                <Num label="Or rent per year" value={home.rentAfter} onChange={(v) => set('home', { rentAfter: v })} hint="Today's dollars; 0 if none" />
              </div>
            )}
          </>
        )}
      </Section>

      <Section title="One-off money in or out" summary={plan.events.length ? `${plan.events.length} planned` : 'None'}>
        {plan.events.map((e) => (
          <div className="card" key={e.id}>
            <div className="card-head">
              <input className="card-title" aria-label="Event name" value={e.name} onChange={(ev) => setEvent(e.id, { name: ev.target.value })} />
              <button type="button" className="ghost" aria-label={`Remove ${e.name}`} onClick={() => onChange({ ...plan, events: plan.events.filter((x) => x.id !== e.id) })}>
                Remove
              </button>
            </div>
            <div className="grid3">
              <Select
                label="Type"
                value={e.kind}
                options={[
                  { value: 'in', label: 'Money in' },
                  { value: 'out', label: 'Expense' },
                ]}
                onChange={(v) => setEvent(e.id, { kind: v })}
              />
              <Num label="Amount" value={e.amount} onChange={(v) => setEvent(e.id, { amount: v })} />
              <Num label="At age" kind="int" max={110} value={e.age} onChange={(v) => setEvent(e.id, { age: v })} />
            </div>
          </div>
        ))}
        <p className="hint">Today's dollars. Money in (inheritance, gift, sale of a business after tax) is treated as tax-free and invested. Expenses (car, roof, wedding) are paid from savings.</p>
        <button
          type="button"
          className="add"
          onClick={() => onChange({ ...plan, events: [...plan.events, { id: newId(), name: 'Inheritance', age: profile.retirementAge, amount: 50000, kind: 'in' }] })}
        >
          + Add one-off amount
        </button>
      </Section>

      <Section title="Investments & markets" summary={`${pct(market.stocksPre)} stocks → ${pct(market.stocksPost)}`}>
        <div className="grid3">
          <Num label="Stocks while working" kind="pct" max={1} value={market.stocksPre} onChange={(v) => set('market', { stocksPre: v })} />
          <Num label="Stocks in retirement" kind="pct" max={1} value={market.stocksPost} onChange={(v) => set('market', { stocksPost: v })} />
          <Num label="Glide years" kind="int" max={40} value={market.glideYears} onChange={(v) => set('market', { glideYears: v })} />
        </div>
        <p className="hint">The rest is in bonds. The mix shifts gradually over the glide years before retirement.</p>
        <div className="grid2">
          <Num label="Stock return (average)" kind="pct" min={-0.05} max={0.2} value={market.stockReturn} onChange={(v) => set('market', { stockReturn: v })} />
          <Num label="Stock volatility" kind="pct" max={0.5} value={market.stockVol} onChange={(v) => set('market', { stockVol: v })} />
          <Num label="Bond return (average)" kind="pct" min={-0.05} max={0.15} value={market.bondReturn} onChange={(v) => set('market', { bondReturn: v })} />
          <Num label="Bond volatility" kind="pct" max={0.3} value={market.bondVol} onChange={(v) => set('market', { bondVol: v })} />
          <Num label="Inflation (average)" kind="pct" max={0.15} value={market.inflation} onChange={(v) => set('market', { inflation: v })} />
          <Num label="Inflation volatility" kind="pct" max={0.1} value={market.inflationVol} onChange={(v) => set('market', { inflationVol: v })} />
          <Num label="Fees per year" kind="pct" max={0.03} value={market.fees} onChange={(v) => set('market', { fees: v })} hint="Fund expenses plus any advisor fee" />
        </div>
      </Section>

      <Section title="Withdrawal strategy" summary={strategy.order === 'bracketFill' ? 'Fill low bracket first' : 'Taxable first'}>
        <Select
          label="Order of withdrawals"
          value={strategy.order}
          options={[
            { value: 'bracketFill', label: 'Fill a low tax bracket from pre-tax, then taxable, then Roth' },
            { value: 'conventional', label: 'Taxable, then pre-tax, then Roth' },
          ]}
          onChange={(v) => set('strategy', { order: v })}
        />
        <Select
          label="Bracket to fill"
          value={String(strategy.bracketTarget) as '0.12' | '0.22' | '0.24'}
          options={[
            { value: '0.12', label: 'Up to the top of 12%' },
            { value: '0.22', label: 'Up to the top of 22%' },
            { value: '0.24', label: 'Up to the top of 24%' },
          ]}
          onChange={(v) => set('strategy', { bracketTarget: Number(v) })}
        />
        <Check label="Convert pre-tax money to Roth up to that bracket, from 60 until RMDs begin" checked={strategy.rothConversions} onChange={(v) => set('strategy', { rothConversions: v })} />
      </Section>
    </div>
  );
}
