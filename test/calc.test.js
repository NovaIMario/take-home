import test from "node:test";
import assert from "node:assert/strict";
import { annual, marginalRate, rateSteps, salaryFor, personalAllowance, taxOn, loanRows, BANDS } from "../js/calc.js";
import { payeRun, yearEnd, taxToDate, niMonth, FREE_PAY_MONTH } from "../js/paye.js";

const near = (a, b, tol, msg = "") => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`);

test("England, Wales and Northern Ireland: hand-worked examples", () => {
  let r = annual({ salary: 30000 });
  assert.equal(r.tax, 3486); // (30,000 − 12,570) × 20%
  assert.equal(r.ni, 1394.4); // 17,430 × 8%
  assert.equal(r.takeHome, 25119.6);
  r = annual({ salary: 60000 });
  assert.equal(r.tax, 11432); // 37,700 × 20% + 9,730 × 40%
  assert.equal(r.ni, 3210.6); // 37,700 × 8% + 9,730 × 2%
  r = annual({ salary: 110000 });
  assert.equal(r.pa, 7570); // £10,000 over £100k costs £5,000 of allowance
  assert.equal(r.tax, 33432); // 37,700 × 20% + 64,730 × 40%
  assert.equal(r.ni, 4210.6);
  r = annual({ salary: 150000 });
  assert.equal(r.pa, 0);
  assert.equal(r.tax, 53703); // 7,540 + 87,440 × 40% + 24,860 × 45%
  assert.equal(personalAllowance(125140), 0);
  assert.equal(personalAllowance(125138), 1);
  assert.equal(personalAllowance(100001), 12570); // the allowance goes down a whole pound per £2
  assert.equal(annual({ salary: 0 }).takeHome, 0);
  assert.equal(annual({ salary: 12570 }).deductions, 0);
});

test("Scotland: hand-worked examples with the 2026/27 bands", () => {
  assert.equal(annual({ salary: 30000, region: "scot" }).tax, 3451.07); // 3,967 × 19% + 12,989 × 20% + 474 × 21%
  assert.equal(annual({ salary: 50000, region: "scot" }).tax, 8982.05); // + 14,136 × 21% + 6,338 × 42%
  assert.equal(annual({ salary: 80000, region: "scot" }).tax, 21732.05); // + 31,338 × 42% + 5,000 × 45%
  // The gross thresholds on the Scottish government's page: 16,537 / 29,526 / 43,662 / 75,000.
  const edges = [16537, 29526, 43662, 75000];
  const rates = [0.19, 0.2, 0.21, 0.42, 0.45];
  edges.forEach((g, i) => {
    near(marginalRate({ salary: g - 20, region: "scot" }) - (g - 20 < 50270 ? 0.08 : 0.02), rates[i], 1e-9, `below ${g}`);
    near(marginalRate({ salary: g + 10, region: "scot" }) - (g + 10 < 50270 ? 0.08 : 0.02), rates[i + 1], 1e-9, `above ${g}`);
  });
});

test("student and postgraduate loans", () => {
  assert.equal(annual({ salary: 40000, plan: "plan2" }).loanTotal, 955.35); // 9% of 10,615
  assert.equal(annual({ salary: 40000, plan: "plan2", pgl: true }).loanTotal, 2095.35); // + 6% of 19,000
  assert.equal(annual({ salary: 25000, plan: "plan1" }).loanTotal, 0);
  assert.equal(annual({ salary: 30000, plan: "plan5" }).loanTotal, 450);
  assert.equal(annual({ salary: 40000, plan: "plan4" }).loanTotal, 558.45); // 9% of 6,205
  assert.deepEqual(loanRows(3000, { plan: "plan1", pgl: true }, "month"), [{ plan: "plan1", amount: 68 }, { plan: "pgl", amount: 75 }]);
  assert.deepEqual(loanRows(2000, { plan: "plan2" }, "month"), [{ plan: "plan2", amount: 0 }]);
  // salary sacrifice lowers the pay that repayments are worked out on; net pay doesn't
  assert.equal(annual({ salary: 40000, plan: "plan2", pensionPct: 5, pensionMethod: "sacrifice" }).loanTotal, 775.35);
  assert.equal(annual({ salary: 40000, plan: "plan2", pensionPct: 5, pensionMethod: "netpay" }).loanTotal, 955.35);
});

test("pensions: the three methods", () => {
  const ss = annual({ salary: 40000, pensionPct: 5, pensionMethod: "sacrifice" });
  assert.equal(ss.tax, 5086);
  assert.equal(ss.ni, 2034.4);
  assert.equal(ss.takeHome, 30879.6);
  const np = annual({ salary: 40000, pensionPct: 5, pensionMethod: "netpay" });
  const ras = annual({ salary: 40000, pensionPct: 5, pensionMethod: "ras" });
  assert.equal(np.takeHome, 30719.6);
  assert.equal(ras.takeHome, np.takeHome); // basic-rate taxpayer: same cost either way
  // Higher rate: relief at source plus the wider basic band costs the same as net pay.
  const np2 = annual({ salary: 60000, pensionPct: 10, pensionMethod: "netpay" });
  const ras2 = annual({ salary: 60000, pensionPct: 10, pensionMethod: "ras" });
  assert.equal(ras2.tax, 10232);
  assert.equal(np2.tax, 9032);
  assert.equal(ras2.tax + ras2.pensionFromPay, np2.tax + np2.pensionFromPay);
  // Scotland, higher rate: relief at 42% either way.
  const sn = annual({ salary: 50000, region: "scot", pensionPct: 10, pensionMethod: "netpay" });
  const sr = annual({ salary: 50000, region: "scot", pensionPct: 10, pensionMethod: "ras" });
  assert.equal(sn.tax, 6882.05);
  assert.equal(sr.tax, 7882.05);
  assert.equal(sr.tax + sr.pensionFromPay, sn.tax + sn.pensionFromPay);
  // Scotland, starter rate: relief at source still adds 20%, 1% more than net pay's 19%.
  const sn2 = annual({ salary: 15000, region: "scot", pensionPct: 5, pensionMethod: "netpay" });
  const sr2 = annual({ salary: 15000, region: "scot", pensionPct: 5, pensionMethod: "ras" });
  near(sr2.takeHome - sn2.takeHome, 7.5, 1e-9);
  // Salary sacrifice or relief at source that brings £110k under £100k restores the whole allowance.
  assert.equal(annual({ salary: 110000, pensionPct: 10, pensionMethod: "sacrifice" }).pa, 12570);
  assert.equal(annual({ salary: 110000, pensionPct: 10, pensionMethod: "ras" }).pa, 12570);
  assert.equal(annual({ salary: 40000, pensionPct: 5, employerPct: 3 }).intoPension, 3200);
});

test("marginal rates: the 62% band, Scotland's 50% band, loans", () => {
  near(marginalRate({ salary: 110000 }), 0.62, 1e-9);
  near(marginalRate({ salary: 130000 }), 0.47, 1e-9);
  near(marginalRate({ salary: 40000, plan: "plan2" }), 0.37, 1e-9);
  near(marginalRate({ salary: 48000, region: "scot" }), 0.5, 1e-9);
  near(marginalRate({ salary: 110000, plan: "plan2", pgl: true }), 0.77, 1e-9);
  const target = annual({ salary: 50000 }).takeHome;
  const s = salaryFor(target, { region: "scot" });
  assert.ok(annual({ salary: s, region: "scot" }).takeHome >= target);
  assert.ok(annual({ salary: s - 1, region: "scot" }).takeHome < target);
  assert.ok(s > 50000);
});

test("rate steps: every threshold comes out to the pound", () => {
  const fmt = (steps) => steps.map((x) => `${x.from}-${x.to}@${Math.round(x.rate * 1000) / 10}`);
  assert.deepEqual(fmt(rateSteps()), ["0-12570@0", "12570-50270@28", "50270-100000@42", "100000-125140@62", "125140-160000@47"]);
  assert.deepEqual(fmt(rateSteps({ region: "scot" })), [
    "0-12570@0", "12570-16537@27", "16537-29526@28", "29526-43662@29", "43662-50270@50", "50270-75000@44", "75000-100000@47", "100000-125140@69.5", "125140-160000@50",
  ]);
  assert.deepEqual(fmt(rateSteps({ plan: "plan2", pgl: true })), ["0-12570@0", "12570-21000@28", "21000-29385@34", "29385-50270@43", "50270-100000@57", "100000-125140@77", "125140-160000@62"]);
  // 5% salary sacrifice moves every threshold up by 1/0.95: 12,570 → 13,231.58
  const ss = rateSteps({ pensionPct: 5, pensionMethod: "sacrifice" });
  assert.equal(ss[1].from, 13231);
  near(ss[1].rate, 0.266, 1e-9);
});

test("PAYE: a three-month internship at £3,000 a month from June", () => {
  const pays = [3, 4, 5].map((m) => ({ m, pay: 3000 }));
  const cum = payeRun({ pays, basis: "cumulative", plan: "plan2" });
  assert.deepEqual(cum.rows.map((r) => r.tax), [0, 361.4, 390.2]); // the allowance has built up since April
  assert.equal(cum.totals.tax, 751.6);
  assert.equal(cum.totals.ni, 468.48); // 3 × (3,000 − 1,048) × 8%
  assert.deepEqual(cum.totals.loans, [{ plan: "plan2", amount: 147 }]); // 3 × ⌊(3,000 − 2,448.75) × 9%⌋
  const end = yearEnd({ run: cum });
  assert.equal(end.owed, 0);
  assert.equal(end.taxRefund, 751.6);
  assert.deepEqual(end.loanBack, [{ plan: "plan2", deducted: 147, refund: 147 }]);
  assert.equal(end.loanRefund, 147);
  assert.deepEqual(payeRun({ pays, basis: "month1" }).rows.map((r) => r.tax), [390.2, 390.2, 390.2]); // one month's allowance each time
  assert.equal(payeRun({ pays, basis: "br" }).totals.tax, 1800);
  assert.deepEqual(payeRun({ pays, basis: "0t" }).rows.map((r) => r.tax), [600, 600, 600]); // no allowance, all inside the month's £3,142 basic band
  // Other income that takes the year over the allowance changes the answer.
  const end2 = yearEnd({ run: cum, otherIncome: 6000 });
  assert.equal(end2.owed, 486); // (15,000 − 12,570) × 20%
  assert.equal(end2.taxRefund, 265.6);
});

test("PAYE: a graduate job from September can get its first year's loan repayments back", () => {
  const pays = [6, 7, 8, 9, 10, 11, 12].map((m) => ({ m, pay: 4000 }));
  const run = payeRun({ pays, plan: "plan2" });
  assert.equal(run.totals.pay, 28000);
  assert.deepEqual(run.totals.loans, [{ plan: "plan2", amount: 973 }]); // 7 × ⌊1,551.25 × 9%⌋
  const end = yearEnd({ run });
  assert.equal(end.loanRefund, 973); // £28,000 for the tax year is under Plan 2's £29,385
  assert.equal(end.owed, 3086);
  assert.equal(end.taxRefund, -1.8);
});

test("PAYE: a full year on 1257L lands within pennies of the annual figure", () => {
  const pays = Array.from({ length: 12 }, (_, i) => ({ m: i + 1, pay: 2500 }));
  const run = payeRun({ pays });
  const end = yearEnd({ run });
  assert.equal(end.owed, annual({ salary: 30000 }).tax);
  assert.equal(end.taxRefund, -1.8); // 1257L allows £12,579 a year, £9 more than the allowance: 9 × 20%
  assert.equal(run.totals.ni, 1393.92); // the monthly threshold £1,048 × 12 = £12,576, £6 above the yearly £12,570
  assert.equal(FREE_PAY_MONTH, 1048.25);
});

test("PAYE: the cumulative basis refunds through payroll when pay drops", () => {
  const run = payeRun({ pays: [{ m: 1, pay: 5000 }, { m: 2, pay: 0 }] });
  assert.deepEqual(run.rows.map((r) => r.tax), [952, -371.4]);
});

test("PAYE pieces: Scottish monthly bands and NI per month", () => {
  // £5,000 in month 1: taxable 3,951 over monthly bands of 331 / 1,413 / 2,591 / 5,203.
  assert.equal(taxToDate(5000, 1, "scot"), 1097.87);
  assert.equal(niMonth(5000), 267.5); // 3,141 × 8% + 811 × 2%
  assert.equal(niMonth(1000), 0);
  assert.equal(taxOn(100, BANDS.ruk).tax, 20);
  assert.deepEqual(taxOn(0, BANDS.ruk).parts, []);
});
