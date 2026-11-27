# Take-Home

**UK take-home pay for the 2026/27 tax year. It covers income tax (including Scotland's six bands), National Insurance, student and postgraduate loans, and all three ways of paying into a pension. You can compare job offers, work out what an internship pays each month and what comes back afterwards, and see how much of a pay rise you keep.**

**▶ Live site: https://novaimario.github.io/take-home/** (English and 中文, works on phones)

| Page | What it does |
| --- | --- |
| **Take-home pay** | Turns salary and bonus into take-home pay per year, month and week, and shows where every pound goes, band by band. It also shows how the next £1 is split between tax, NI, loan, pension and you. It warns about the £100,000 allowance taper and says what extra pension contribution would fix it, and about Scotland's 50% band. |
| **Compare offers** | Puts two or three offers side by side after tax, including bonus, location and employer pension. It also shows the salary each offer would need to match the best one. |
| **Internship tax** | Month-by-month PAYE for a job that covers part of the tax year. It handles the usual 1257L code, the emergency code, BR and 0T. It then shows what's left after the tax year: overpaid income tax that comes back, student loan repayments you can reclaim if the year's income was under your threshold, and NI, which doesn't come back. |
| **Tax rates** | A step chart of the marginal rate from £0 to £160,000 for your settings, plus the 2026/27 tables and their sources. |

Nothing you type leaves the browser. Inputs are kept in `localStorage` so the page remembers them.

## Rates used (2026/27)

- **Personal allowance** £12,570. Above £100,000 it shrinks by £1 for every £2, and it's gone at £125,140.
- **England, Wales and Northern Ireland**: 20% up to £50,270, 40% up to £125,140, 45% above.
- **Scotland**: rates 19%, 20%, 21%, 42%, 45% and 48%. Each new rate starts just above £16,537, £29,526, £43,662, £75,000 and £125,140 of gross pay.
- **Employee NI**: 8% between £12,570 and £50,270 a year (£1,048 to £4,189 a month), and 2% above.
- **Student loans**, all at 9%: Plan 1 £26,900, Plan 2 £29,385, Plan 4 £33,795, Plan 5 £25,000. The postgraduate loan is 6% above £21,000. With two undergraduate plans you repay 9% above the lower threshold in total, and a postgraduate loan adds its 6% on top.

Sources:
- [Rates and thresholds for employers 2026 to 2027](https://www.gov.uk/guidance/rates-and-thresholds-for-employers-2026-to-2027) (last updated 1 September 2026)
- [Income Tax in Scotland](https://www.gov.uk/scottish-income-tax)
- [Repaying your student loan](https://www.gov.uk/repaying-your-student-loan/what-you-pay)

## How it works

- **Pensions.**
  - Salary sacrifice lowers the pay that tax, NI and student loan are worked out on.
  - Net pay lowers it for income tax only.
  - Relief at source: you pay 80% and the scheme adds 20%. The tax bands then widen by the gross contribution: the basic band and every band above it, but not Scotland's 19% starter band. That gives higher-rate taxpayers their extra relief. Two tests check this: for higher-rate taxpayers, relief at source costs exactly the same as net pay; for Scottish starter-rate taxpayers it is 1% better.
  - Any pension contribution also lowers the income used for the £100,000 taper.
- **PAYE.**
  - Code 1257L allows £12,579 a year (£1,048.25 a month), building up month by month from April.
  - Each month's tax bands are a twelfth of the year's for each month so far, rounded up to whole pounds. Taxable pay is rounded down to whole pounds.
  - The emergency code treats every month as the first month of the year. BR is 20% on everything; 0T gives no allowance.
  - NI and student loan are worked out for each pay period. Loan deductions are rounded down to the pound.
- **After the tax year.** Income tax is worked out again on the whole year's income. Student loan repayments can be reclaimed if that income was under the plan's threshold. NI isn't refunded.
- **Marginal rates.** These use an unrounded copy of the calculation, so the chart's steps fall exactly on the thresholds rather than wobbling with pennies. This includes thresholds that move when part of your salary is sacrificed.

## How it's checked

`node --test` runs 11 tests:

- **Worked examples.** Hand-worked figures for England and Scotland, and the Scottish government's gross thresholds.
- **Loans.**
  - Each plan.
  - Two undergraduate plans and a postgraduate loan together.
  - Salary sacrifice lowering repayments.
- **Pensions.** All three methods.
- **Marginal rates.**
  - 62% in the taper.
  - 50% in Scotland between £43,663 and £50,270.
  - 77% with Plan 2 and a postgraduate loan.
- **Step chart.** Every threshold comes out to the pound, including 12,570 ÷ 0.95 with 5% salary sacrifice.
- **PAYE.**
  - **Summer internship.** £3,000 a month from June pays £0, then £361.40, then £390.20 in tax, and all of it comes back.
  - **Graduate job from September.** Its first tax year's Plan 2 repayments can be reclaimed.
  - **Full year on 1257L.** It lands £1.80 off the annual figure because the code allows £9 more than the allowance. Its NI is 48p lower, because the monthly threshold is £1,048 rather than £12,570 ÷ 12.
  - **Refunds through payroll.** The cumulative code pays tax back when pay drops.

The interface was also checked end to end in Edge, at 1,280 px in English and 375 px in Chinese in dark mode. The figures on screen are compared with the calculation module.

**Not covered:**
- Self-employment, and NI categories other than A.
- Tax codes outside the 1257L family.
- Marriage allowance, Blind Person's Allowance and benefits in kind.
- The High Income Child Benefit Charge.
- Pension annual-allowance limits.

## Run it locally

```sh
node --test          # 11 tests
npx http-server .    # or any static server
```

No build step and no dependencies. Every push runs the tests on GitHub Actions and deploys to GitHub Pages.
