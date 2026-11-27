// Month-by-month PAYE for a short job such as a summer internship, and what can come back after.
// Income tax is settled on the whole tax year, so overpaid tax is refunded. National Insurance is
// worked out pay period by pay period and is not. Student loan repayments are refunded if your
// income for the whole tax year was below your plan's threshold.
import { BANDS, LOANS, NI, PA, personalAllowance, taxOn, loanRows, round2 } from "./calc.js";

export const FREE_PAY_MONTH = (1257 * 10 + 9) / 12; // tax code 1257L allows £12,579 a year: £1,048.25 a month
export const BASES = ["cumulative", "month1", "br", "0t"];

/** Tax due to date on pay to date in tax month m (1 = April … 12 = March), with PAYE's pro-rated bands. */
export function taxToDate(payToDate, m, region = "ruk", freePay = FREE_PAY_MONTH) {
  const taxable = Math.floor(Math.max(0, payToDate - freePay * m));
  const bands = BANDS[region].map(([limit, rate]) => [limit === Infinity ? Infinity : Math.ceil((limit * m) / 12), rate]);
  return taxOn(taxable, bands).tax;
}

export function niMonth(pay) {
  return round2(Math.max(0, Math.min(pay, NI.uelMonth) - NI.ptMonth) * NI.main + Math.max(0, pay - NI.uelMonth) * NI.upper);
}

/**
 * basis: "cumulative" (1257L), "month1" (1257L M1, the emergency code), "br" (20% on everything) or
 * "0t" (0T M1: no allowance, monthly bands). pays: [{ m: 1–12, pay }] in date order.
 */
export function payeRun({ pays, basis = "cumulative", region = "ruk", plan = null, pgl = false }) {
  let toDate = 0, paid = 0;
  const rows = pays.map(({ m, pay }) => {
    toDate = round2(toDate + pay);
    let tax;
    if (basis === "br") tax = round2(pay * 0.2);
    else if (basis === "month1") tax = taxToDate(pay, 1, region);
    else if (basis === "0t") tax = taxToDate(pay, 1, region, 0);
    else tax = round2(taxToDate(toDate, m, region) - paid); // can be negative: a refund through payroll
    paid = round2(paid + tax);
    const ni = niMonth(pay);
    const loans = loanRows(pay, { plan, pgl }, "month");
    const loan = loans.reduce((a, x) => a + x.amount, 0);
    return { m, pay, tax, ni, loans, loan, net: round2(pay - tax - ni - loan) };
  });
  const sum = (f) => round2(rows.reduce((a, r) => a + f(r), 0));
  const keys = [plan, pgl ? "pgl" : null].filter((k) => LOANS[k]);
  return {
    rows,
    totals: {
      pay: sum((r) => r.pay), tax: sum((r) => r.tax), ni: sum((r) => r.ni), loan: sum((r) => r.loan), net: sum((r) => r.net),
      loans: keys.map((key) => ({ plan: key, amount: sum((r) => r.loans.find((x) => x.plan === key).amount) })),
    },
  };
}

/** After the tax year: the tax owed on the whole year's income, and what should come back. */
export function yearEnd({ run, region = "ruk", otherIncome = 0, otherTax = 0 }) {
  const income = round2(run.totals.pay + otherIncome);
  const owed = taxOn(Math.max(0, income - personalAllowance(income)), BANDS[region]).tax;
  const paid = round2(run.totals.tax + otherTax);
  const loanBack = run.totals.loans.map(({ plan, amount }) => ({ plan, deducted: amount, refund: income < LOANS[plan].year ? amount : 0 }));
  return {
    income, owed, paid,
    taxRefund: round2(paid - owed),
    loanBack, loanRefund: round2(loanBack.reduce((a, x) => a + x.refund, 0)),
    belowAllowance: income <= PA,
  };
}
