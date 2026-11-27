// UK take-home pay for the 2026/27 tax year (6 April 2026 to 5 April 2027).
// Figures from GOV.UK: "Rates and thresholds for employers 2026 to 2027" (last updated 1 September 2026),
// "Income Tax in Scotland: current rates" and "Repaying your student loan: what you pay".

export const YEAR = "2026/27";

export const PA = 12570;
export const TAPER_FROM = 100000; // £1 of allowance is lost for every £2 of adjusted net income above this

/** Bands as [upper limit of taxable income (income after the allowance), rate]. */
export const BANDS = {
  ruk: [[37700, 0.2], [125140, 0.4], [Infinity, 0.45]], // England, Wales and Northern Ireland
  scot: [[3967, 0.19], [16956, 0.2], [31092, 0.21], [62430, 0.42], [125140, 0.45], [Infinity, 0.48]],
};
export const BAND_NAMES = { ruk: ["basic", "higher", "additional"], scot: ["starter", "basic", "intermediate", "higher", "advanced", "top"] };

export const NI = { pt: 12570, uel: 50270, main: 0.08, upper: 0.02, ptMonth: 1048, uelMonth: 4189 };

export const LOANS = {
  plan1: { year: 26900, month: 2241.66, rate: 0.09 },
  plan2: { year: 29385, month: 2448.75, rate: 0.09 },
  plan4: { year: 33795, month: 2816.25, rate: 0.09 },
  plan5: { year: 25000, month: 2083.33, rate: 0.09 },
  pgl: { year: 21000, month: 1750, rate: 0.06 },
};
export const PLANS = ["plan1", "plan2", "plan4", "plan5"];

export const round2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
const asIs = (x) => x;

/** smooth skips the rounding to whole pounds, so the marginal rate comes out exact. */
export function personalAllowance(adjustedNetIncome, smooth = false) {
  const lost = Math.max(0, adjustedNetIncome - TAPER_FROM) / 2;
  return Math.max(0, PA - (smooth ? lost : Math.floor(lost)));
}

/**
 * Tax on taxable income (income after the allowance). `extend` widens the basic band and every band
 * above it, as relief-at-source pension contributions do; Scotland's 19% starter band is not widened.
 */
export function taxOn(taxable, bands, extend = 0) {
  let raw = 0, lower = 0;
  const parts = [];
  bands.forEach(([limit, rate], band) => {
    if (lower >= taxable) return;
    const upper = limit === Infinity ? Infinity : limit + (rate >= 0.2 ? extend : 0);
    const slice = Math.min(taxable, upper) - lower;
    if (slice > 0) { parts.push({ band, rate, amount: slice, tax: round2(slice * rate) }); raw += slice * rate; }
    lower = upper;
  });
  return { tax: round2(raw), raw, parts };
}

export function niAnnual(pay, exact = false) {
  const v = Math.max(0, Math.min(pay, NI.uel) - NI.pt) * NI.main + Math.max(0, pay - NI.uel) * NI.upper;
  return exact ? v : round2(v);
}

/**
 * Student loan repayments on one pay figure. Only one undergraduate plan counts: with more than one,
 * you repay 9% above the lowest of their thresholds. A postgraduate loan is 6% on top.
 * period "year" gives pence; "month" rounds down to whole pounds as payroll does.
 */
export function loanRows(pay, { plan = null, pgl = false } = {}, period = "year", exact = false) {
  const rows = [];
  for (const key of [plan, pgl ? "pgl" : null]) {
    const L = LOANS[key];
    if (!L) continue;
    const raw = Math.max(0, pay - L[period]) * L.rate;
    rows.push({ plan: key, amount: exact ? raw : period === "year" ? round2(raw) : Math.floor(raw + 1e-9) });
  }
  return rows;
}

/**
 * A year's pay. pensionPct is your contribution as a percentage of salary, paid by salary sacrifice
 * (cuts tax, NI and student loan), net pay (cuts tax only) or relief at source (you pay 80% from
 * take-home pay; the scheme claims the other 20% and higher-rate relief comes through wider bands).
 * exact skips all rounding; it is for working out marginal rates.
 */
export function annual(opts = {}, { exact = false } = {}) {
  const { salary = 0, bonus = 0, region = "ruk", pensionPct = 0, pensionMethod = "sacrifice", employerPct = 0, plan = null, pgl = false } = opts;
  const r = exact ? asIs : round2;
  const gross = r(salary + bonus);
  const contribution = r((salary * pensionPct) / 100);
  let niPay = gross, taxable = gross, rasGross = 0, fromPay = 0, sacrifice = 0;
  if (pensionMethod === "sacrifice") { sacrifice = contribution; niPay = r(gross - contribution); taxable = niPay; }
  else if (pensionMethod === "netpay") { taxable = r(gross - contribution); fromPay = contribution; }
  else if (pensionMethod === "ras") { rasGross = contribution; fromPay = r(contribution * 0.8); }
  const pa = personalAllowance(taxable - rasGross, exact);
  const t = taxOn(Math.max(0, taxable - pa), BANDS[region] ?? BANDS.ruk, rasGross);
  const tax = exact ? t.raw : t.tax;
  const ni = niAnnual(niPay, exact);
  const loans = loanRows(niPay, { plan, pgl }, "year", exact);
  const loanTotal = r(loans.reduce((a, x) => a + x.amount, 0));
  const employerPension = r((salary * employerPct) / 100);
  return {
    gross, niPay, taxable, pa, tax, parts: t.parts, ni, loans, loanTotal,
    pension: contribution, pensionFromPay: fromPay, sacrifice, rasGross, employerPension,
    intoPension: r(contribution + employerPension),
    takeHome: r(gross - sacrifice - fromPay - tax - ni - loanTotal),
    deductions: r(tax + ni + loanTotal),
  };
}

/** The share of the next £1 of salary that goes on tax, NI and student loans. */
export function marginalRate(opts) {
  const s = opts.salary ?? 0;
  return annual({ ...opts, salary: s + 1 }, { exact: true }).deductions - annual({ ...opts, salary: s }, { exact: true }).deductions;
}

/** Where the marginal rate changes between `from` and `to`: [{ from, to, rate }], each change found to the pound. */
export function rateSteps(opts = {}, { from = 0, to = 160000, step = 250 } = {}) {
  const rate = (s) => marginalRate({ ...opts, salary: s });
  const same = (a, b) => Math.abs(a - b) < 1e-7;
  const steps = [];
  let start = from, s = from, current = rate(from);
  while (s < to) {
    const next = Math.min(s + step, to);
    if (same(rate(next), current)) { s = next; continue; }
    let lo = s, hi = next; // rate(lo) is the current rate, rate(hi) is not
    while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if (same(rate(mid), current)) lo = mid; else hi = mid; }
    steps.push({ from: start, to: hi, rate: current });
    start = hi;
    const here = rate(hi), after = rate(hi + 1);
    if (same(here, after) || hi + 1 > to) { current = here; s = hi; }
    else { current = after; s = hi + 1; } // the threshold falls between two whole pounds
  }
  steps.push({ from: start, to, rate: current });
  return steps.filter((x) => x.to > x.from);
}

/** The salary that gives a target take-home with otherwise identical settings (bisection). */
export function salaryFor(targetTakeHome, opts) {
  let lo = 0, hi = 2e6;
  for (let i = 0; i < 64; i++) {
    const mid = (lo + hi) / 2;
    if (annual({ ...opts, salary: mid }).takeHome < targetTakeHome) lo = mid; else hi = mid;
  }
  return Math.ceil(hi);
}
