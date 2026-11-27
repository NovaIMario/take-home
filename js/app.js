import { t, lang, setLang, applyStatic } from "./i18n.js";
import { YEAR, PA, BANDS, BAND_NAMES, NI, LOANS, PLANS, annual, rateSteps, salaryFor } from "./calc.js";
import { payeRun, yearEnd, BASES } from "./paye.js";
import { stepChart } from "./chart.js";

const $ = (sel, root = document) => root.querySelector(sel);
const fill = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter((k) => k != null && k !== false));
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
  return el;
}

// ---------- saved state (everything stays in this browser) ----------
const PREFIX = "take-home:";
const raw = {
  get(k) { try { return localStorage.getItem(PREFIX + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(PREFIX + k, v); } catch { /* storage blocked: keep working without it */ } },
};
const loadJSON = (k) => { try { return JSON.parse(raw.get(k) ?? "null"); } catch { return null; } };

const MAX = 10_000_000;
const REGIONS = ["ruk", "scot"];
const METHODS = ["sacrifice", "netpay", "ras"];
const PLAN_KEYS = ["", ...PLANS];
const num = (v, d, lo, hi) => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : d);
const oneOf = (v, list, d) => (list.includes(v) ? v : d);
const obj = (o) => (o && typeof o === "object" ? o : {});

const DEFAULT_OFFERS = [
  { name: "", salary: 45000, bonus: 0, region: "ruk", pensionPct: 5, employerPct: 5 },
  { name: "", salary: 42000, bonus: 4000, region: "scot", pensionPct: 5, employerPct: 8 },
  { name: "", salary: 50000, bonus: 0, region: "ruk", pensionPct: 3, employerPct: 3 },
];
function cleanMe(o) {
  o = obj(o);
  return {
    salary: num(o.salary, 35000, 0, MAX), bonus: num(o.bonus, 0, 0, MAX), region: oneOf(o.region, REGIONS, "ruk"),
    plan: oneOf(o.plan, PLAN_KEYS, ""), pgl: o.pgl === true,
    pensionPct: num(o.pensionPct, 5, 0, 100), pensionMethod: oneOf(o.pensionMethod, METHODS, "sacrifice"), employerPct: num(o.employerPct, 3, 0, 100),
  };
}
function cleanOffer(o, i) {
  const d = DEFAULT_OFFERS[i] ?? DEFAULT_OFFERS[0];
  o = obj(o);
  return {
    name: typeof o.name === "string" ? o.name.slice(0, 40) : "", salary: num(o.salary, d.salary, 0, MAX), bonus: num(o.bonus, d.bonus, 0, MAX),
    region: oneOf(o.region, REGIONS, d.region), pensionPct: num(o.pensionPct, d.pensionPct, 0, 100), employerPct: num(o.employerPct, d.employerPct, 0, 100),
  };
}
function cleanIntern(o) {
  o = obj(o);
  const start = Math.round(num(o.start, 3, 1, 12));
  return {
    pay: num(o.pay, 2500, 0, 1e6), start, months: Math.min(Math.round(num(o.months, 3, 1, 12)), 13 - start),
    basis: oneOf(o.basis, BASES, "cumulative"), region: oneOf(o.region, REGIONS, "ruk"), plan: oneOf(o.plan, PLAN_KEYS, ""), pgl: o.pgl === true,
    otherIncome: num(o.otherIncome, 0, 0, MAX), otherTax: num(o.otherTax, 0, 0, MAX),
  };
}
const S = cleanMe(loadJSON("me"));
const savedOffers = loadJSON("offers");
const OFFERS = (Array.isArray(savedOffers) && savedOffers.length >= 2 ? savedOffers.slice(0, 3) : DEFAULT_OFFERS.slice(0, 2)).map(cleanOffer);
const IN = cleanIntern(loadJSON("intern"));
const save = () => { raw.set("me", JSON.stringify(S)); raw.set("offers", JSON.stringify(OFFERS)); raw.set("intern", JSON.stringify(IN)); };

// ---------- formatting ----------
const nf0 = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function money(x, dp = 0) {
  const v = dp ? Math.round(x * 100) / 100 : Math.round(x);
  return `${v < 0 ? "−" : ""}£${(dp ? nf2 : nf0).format(Math.abs(v))}`;
}
// The 1e-7 nudge shows halves such as 19.95 as 20, not 19.9 (binary floats land just below them).
const pct = (x) => { const v = Math.round(x * 1000 + 1e-7) / 10; return `${Number.isInteger(v) ? v : v.toFixed(1)}%`; };
const kTick = (v) => (v === 0 ? "£0" : `£${v / 1000}k`);
const pence = (x) => { const v = Math.round(x * 1000 + 1e-7) / 10; const s = Number.isInteger(v) ? String(v) : v.toFixed(1); return lang() === "zh" ? `${s} 便士` : `${s}p`; };
const listJoin = (items) => items.join(lang() === "zh" ? "，" : ", ");
const fieldText = (v) => (Number.isInteger(v) ? nf0.format(v) : nf2.format(v));
function parseAmount(text) {
  let str = String(text).trim().toLowerCase().replace(/[£,\s]/g, "");
  let mult = 1;
  if (str.endsWith("k")) { mult = 1e3; str = str.slice(0, -1); }
  else if (str.endsWith("m")) { mult = 1e6; str = str.slice(0, -1); }
  if (!/^(\d+\.?\d*|\.\d+)$/.test(str)) return NaN;
  return Math.round(Number(str) * mult * 100) / 100;
}
const monthLabel = (m) => new Intl.DateTimeFormat(lang() === "zh" ? "zh-CN" : "en-GB", { month: "short", year: "numeric" })
  .format(new Date(m <= 9 ? 2026 : 2027, (m + 2) % 12, 15)); // tax month 1 is April 2026

// ---------- form pieces ----------
let uid = 0;
const nextId = () => `f${++uid}`;

function amountField({ label, value, onValue, hint, optional = false, percent = false, max = percent ? 100 : MAX }) {
  const id = nextId(), hintId = `${id}-hint`, errId = `${id}-err`;
  const input = h("input", { id, class: "amount", type: "text", inputmode: "decimal", autocomplete: "off", spellcheck: "false", value: percent ? String(value) : fieldText(value) });
  const err = h("p", { class: "field-err", id: errId, hidden: true }, t(percent ? "invalidPct" : "invalid"));
  const describe = (bad) => {
    const ids = [hint ? hintId : null, bad ? errId : null].filter(Boolean).join(" ");
    if (ids) input.setAttribute("aria-describedby", ids); else input.removeAttribute("aria-describedby");
  };
  describe(false);
  const read = () => { const text = input.value.replace(/%/g, ""); return text.trim() === "" && optional ? 0 : parseAmount(text); };
  const valid = (v) => Number.isFinite(v) && v >= 0 && v <= max;
  input.addEventListener("input", () => {
    const v = read(), ok = valid(v);
    input.setAttribute("aria-invalid", ok ? "false" : "true");
    err.hidden = ok;
    describe(!ok);
    if (ok) onValue(v);
  });
  input.addEventListener("change", () => { const v = read(); if (valid(v)) input.value = percent ? String(v) : fieldText(v); });
  return h("div", { class: "field" },
    h("label", { for: id }, label),
    h("div", { class: "amount-wrap" },
      percent ? null : h("span", { class: "affix", "aria-hidden": "true" }, "£"),
      input,
      percent ? h("span", { class: "affix", "aria-hidden": "true" }, "%") : null),
    hint ? h("p", { class: "hint", id: hintId }, hint) : null,
    err);
}

function textField({ label, value, placeholder, onValue }) {
  const id = nextId();
  const input = h("input", { id, class: "text-in", type: "text", value, placeholder, maxlength: 40, autocomplete: "off" });
  input.addEventListener("input", () => onValue(input.value));
  return h("div", { class: "field" }, h("label", { for: id }, label), input);
}

function choiceField({ legend, value, options, onValue }) {
  const group = nextId();
  return h("fieldset", { class: "field" }, h("legend", null, legend),
    h("div", { class: "chips" }, options.map(([v, text]) => {
      const id = nextId();
      const input = h("input", { type: "radio", name: group, id, value: v, checked: v === value });
      input.addEventListener("change", () => { if (input.checked) onValue(v); });
      return h("label", { class: "chip", for: id }, input, h("span", null, text));
    })));
}

function selectField({ label, value, options, onValue, hint }) {
  const id = nextId(), hintId = `${id}-hint`;
  const sel = h("select", { id, "aria-describedby": hint ? hintId : null }, options.map(([v, text]) => h("option", { value: v, selected: v === value }, text)));
  sel.addEventListener("change", () => onValue(sel.value));
  return h("div", { class: "field" }, h("label", { for: id }, label), sel, hint ? h("p", { class: "hint", id: hintId }, hint) : null);
}

function checkField({ label, checked, onValue }) {
  const id = nextId();
  const box = h("input", { type: "checkbox", id, checked });
  box.addEventListener("change", () => onValue(box.checked));
  return h("label", { class: "check", for: id }, box, h("span", null, label));
}

const regionField = (o, after) => choiceField({ legend: t("region.legend"), value: o.region, options: REGIONS.map((r) => [r, t(`region.${r}`)]), onValue: (v) => { o.region = v; after(); } });

const loanFields = (o, after) => h("div", { class: "field-group" },
  selectField({ label: t("loan.label"), value: o.plan, options: PLAN_KEYS.map((p) => [p, t(p ? `loan.${p}` : "loan.none")]), onValue: (v) => { o.plan = v; after(); } }),
  checkField({ label: t("loan.pgl"), checked: o.pgl, onValue: (v) => { o.pgl = v; after(); } }),
  h("details", { class: "help" }, h("summary", null, t("loan.which")), h("p", null, t("loan.hint"))));

const methodField = (after) => selectField({ label: t("pension.method"), value: S.pensionMethod, options: METHODS.map((k) => [k, t(`pension.${k}`)]), hint: t("pension.hint"), onValue: (v) => { S.pensionMethod = v; after(); } });

const pensionFields = (after) => h("fieldset", { class: "field-group" }, h("legend", null, t("pension.legend")),
  h("div", { class: "grid-2" },
    amountField({ label: t("pension.you"), value: S.pensionPct, percent: true, optional: true, onValue: (v) => { S.pensionPct = v; after(); } }),
    amountField({ label: t("pension.employer"), value: S.employerPct, percent: true, optional: true, onValue: (v) => { S.employerPct = v; after(); } })),
  methodField(after));

const bar = (x) => h("div", { class: "bar" },
  h("span", { class: "bar-track", "aria-hidden": "true" }, h("i", { style: `width:${(Math.max(0, Math.min(1, x)) * 100).toFixed(1)}%` })),
  h("span", { class: "bar-label" }, pct(x)));
const tile = (label, value, cls) => h("div", { class: "tile" }, h("div", { class: "tile-label" }, label), h("div", { class: `tile-value${cls ? ` ${cls}` : ""}` }, value));
const scrollTable = (...kids) => h("div", { class: "scroll-x" }, h("table", { class: "data" }, ...kids));
const form = (...kids) => h("form", { class: "panel form", novalidate: true, onsubmit: (ev) => ev.preventDefault() }, ...kids);

// ---------- take-home pay ----------
function mountPay(root) {
  const out = h("div", { class: "results" });
  const live = h("p", { class: "sr-only", "aria-live": "polite" });
  const after = () => { save(); paintPay(out, live); };
  root.replaceChildren(
    h("h1", null, t("pay.title")),
    h("p", { class: "lead" }, t("pay.lead", { year: YEAR })),
    h("div", { class: "split" },
      form(
        amountField({ label: t("pay.salary"), value: S.salary, hint: t("pay.salaryHint"), onValue: (v) => { S.salary = v; after(); } }),
        amountField({ label: t("pay.bonus"), value: S.bonus, optional: true, onValue: (v) => { S.bonus = v; after(); } }),
        regionField(S, after),
        loanFields(S, after),
        pensionFields(after)),
      out),
    live);
  paintPay(out, live);
}

function paintPay(out, live) {
  const r = annual(S);
  const share = (v) => (r.gross > 0 ? v / r.gross : 0);
  const pensionOut = r.sacrifice + r.pensionFromPay;
  const rows = [
    ["pay.row.takeHome", r.takeHome, "main"],
    ["pay.row.tax", r.tax],
    ["pay.row.ni", r.ni],
    ...r.loans.map((x) => [x.plan === "pgl" ? "pay.row.pgl" : "pay.row.loan", x.amount]),
    ...(pensionOut > 0 ? [[`pay.row.pension.${S.pensionMethod}`, pensionOut]] : []),
  ];

  // where the next £1 of salary goes
  const a = annual(S, { exact: true }), b = annual({ ...S, salary: S.salary + 1 }, { exact: true });
  const parts = [
    ["pay.m.tax", b.tax - a.tax], ["pay.m.ni", b.ni - a.ni], ["pay.m.loan", b.loanTotal - a.loanTotal],
    ["pay.m.pension", b.sacrifice + b.pensionFromPay - a.sacrifice - a.pensionFromPay],
  ].filter(([, v]) => Math.abs(v) > 1e-9);
  const keepPound = b.takeHome - a.takeHome;
  const up = annual({ ...S, salary: S.salary + 1000 });
  const keep = up.takeHome - r.takeHome, potUp = up.intoPension - r.intoPension;

  const tips = [];
  if (r.gross > 0 && r.taxable <= r.pa) tips.push(t("pay.underPA"));
  if (r.pa < PA) {
    tips.push(t("pay.taper", { pa: money(r.pa) }));
    const over = r.taxable - r.rasGross - 100000;
    const newPct = S.salary > 0 ? S.pensionPct + (over / S.salary) * 100 : Infinity;
    if (over > 0 && newPct <= 100) {
      const fixed = annual({ ...S, pensionPct: newPct });
      tips.push(t("pay.taperFix", { n: money(over), c: money(r.takeHome - fixed.takeHome) }));
    }
  }
  if (S.region === "scot" && BAND_NAMES.scot[r.parts.at(-1)?.band] === "higher" && r.niPay < NI.uel) tips.push(t("pay.scot50"));
  if (S.bonus > 0) tips.push(t("pay.bonusNote"));

  const pot = [];
  if (r.intoPension > 0) {
    if (S.pensionMethod === "ras") {
      if (r.pensionFromPay > 0) pot.push(t("pay.pot.you", { n: money(r.pensionFromPay) }), t("pay.pot.relief", { n: money(r.pension - r.pensionFromPay) }));
    } else if (r.pension > 0) pot.push(t("pay.pot.you", { n: money(r.pension) }));
    if (r.employerPension > 0) pot.push(t("pay.pot.employer", { n: money(r.employerPension) }));
  }
  live.textContent = `${t("pay.takeHome")}: ${money(r.takeHome / 12)} ${t("per.month")}`;

  fill(out,
    h("section", { class: "panel hero-card" },
      h("p", { class: "eyebrow" }, t("pay.takeHome")),
      h("p", { class: "hero" }, money(r.takeHome / 12), " ", h("span", { class: "per" }, t("per.month"))),
      h("p", { class: "sub" }, `${money(r.takeHome)} ${t("per.year")} · ${money(r.takeHome / 52)} ${t("per.week")}`),
      h("p", { class: "muted small" }, `${t("pay.effective", { p: pct(share(r.deductions)) })} ${t("pay.gross", { n: money(r.gross) })}`)),
    tips.length ? h("section", { class: "panel tips-card" }, h("ul", { class: "tips" }, tips.map((x) => h("li", null, x)))) : null,
    h("section", { class: "panel" }, h("h2", null, t("pay.where")),
      h("div", { class: "scroll-x" }, h("table", { class: "data split-table" },
        h("thead", null, h("tr", null,
          h("th", { scope: "col" }, h("span", { class: "sr-only" }, t("col.item"))),
          h("th", { scope: "col", class: "num" }, t("col.year")),
          h("th", { scope: "col", class: "num" }, t("col.month")),
          h("th", { scope: "col", class: "share-col" }, t("col.share")))),
        h("tbody", null, rows.map(([key, v, cls]) => h("tr", { class: cls ?? null },
          h("th", { scope: "row" }, t(key)),
          h("td", { class: "num" }, money(v, 2)),
          h("td", { class: "num" }, money(v / 12, 2)),
          h("td", { class: "share-col" }, bar(share(v)))))))),
      pot.length ? h("p", { class: "muted small" }, t("pay.pot", { n: money(r.intoPension), parts: listJoin(pot) })) : null,
      h("p", { class: "muted small" }, t("pay.monthNote"))),
    h("section", { class: "panel" }, h("h2", null, t("pay.next")),
      h("p", { class: "big-line" }, t("pay.raise", { n: money(keep) })),
      potUp >= 0.5 ? h("p", { class: "muted" }, t("pay.raisePension", { n: money(potUp) })) : null,
      h("p", null, parts.length ? t("pay.perPound", { parts: listJoin(parts.map(([k, v]) => t(k, { p: pence(v) }))), keep: pence(keepPound) }) : t("pay.marginalZero")),
      h("p", null, h("a", { href: "#rates" }, t("pay.seeChart")))),
    h("details", { class: "panel fold" }, h("summary", null, t("pay.bands")), bandTable(r)));
}

function bandTable(r) {
  const names = BAND_NAMES[S.region];
  return h("div", null,
    scrollTable(
      h("thead", null, h("tr", null, ["col.band", "col.rate", "col.income", "col.tax"].map((k, i) => h("th", { scope: "col", class: i ? "num" : null }, t(k))))),
      h("tbody", null,
        h("tr", null, h("th", { scope: "row" }, t("band.allowance")), h("td", { class: "num" }, "0%"), h("td", { class: "num" }, money(Math.min(r.taxable, r.pa), 2)), h("td", { class: "num" }, money(0, 2))),
        r.parts.map((p) => h("tr", null,
          h("th", { scope: "row" }, t(`band.${names[p.band]}`)),
          h("td", { class: "num" }, pct(p.rate)),
          h("td", { class: "num" }, money(p.amount, 2)),
          h("td", { class: "num" }, money(p.tax, 2))))),
      h("tfoot", null, h("tr", null, h("th", { scope: "row" }, t("total")), h("td", null, ""), h("td", { class: "num" }, money(r.taxable, 2)), h("td", { class: "num" }, money(r.tax, 2))))),
    r.rasGross > 0 ? h("p", { class: "muted small" }, t("pay.rasBands", { n: money(r.rasGross) })) : null);
}

// ---------- compare offers ----------
const offerName = (i) => OFFERS[i].name.trim() || t("cmp.offer", { n: "ABC"[i] });
const offerOpts = (o) => ({ salary: o.salary, bonus: o.bonus, region: o.region, pensionPct: o.pensionPct, employerPct: o.employerPct, pensionMethod: S.pensionMethod, plan: S.plan, pgl: S.pgl });

function mountCompare(root) {
  const out = h("div", { class: "cmp-out" });
  const after = () => { save(); paintCompare(out); };
  const grid = h("div", { class: "offers" });
  const drawOffers = () => fill(grid,
    ...OFFERS.map((o, i) => offerCard(o, i, after, drawOffers)),
    OFFERS.length < 3 ? h("button", { type: "button", class: "btn add-offer", onclick: () => { OFFERS.push(cleanOffer(null, OFFERS.length)); drawOffers(); after(); } }, `+ ${t("cmp.add")}`) : null);
  drawOffers();
  root.replaceChildren(
    h("h1", null, t("cmp.title")),
    h("p", { class: "lead" }, t("cmp.lead")),
    h("section", { class: "panel" }, h("h2", null, t("cmp.shared")), h("div", { class: "grid-2 wide" }, loanFields(S, after), methodField(after))),
    grid,
    out);
  paintCompare(out);
}

function offerCard(o, i, after, redraw) {
  const title = h("h2", null, offerName(i));
  return h("section", { class: "panel offer" },
    h("div", { class: "offer-head" }, title,
      i >= 2 ? h("button", { type: "button", class: "link", onclick: () => { OFFERS.splice(i, 1); redraw(); after(); } }, t("cmp.remove")) : null),
    textField({ label: t("cmp.name"), value: o.name, placeholder: t("cmp.offer", { n: "ABC"[i] }), onValue: (v) => { o.name = v.slice(0, 40); title.textContent = offerName(i); after(); } }),
    amountField({ label: t("pay.salary"), value: o.salary, onValue: (v) => { o.salary = v; after(); } }),
    amountField({ label: t("pay.bonus"), value: o.bonus, optional: true, onValue: (v) => { o.bonus = v; after(); } }),
    selectField({ label: t("region.legend"), value: o.region, options: REGIONS.map((r) => [r, t(`region.${r}`)]), onValue: (v) => { o.region = v; after(); } }),
    h("div", { class: "grid-2" },
      amountField({ label: t("pension.you"), value: o.pensionPct, percent: true, optional: true, onValue: (v) => { o.pensionPct = v; after(); } }),
      amountField({ label: t("pension.employer"), value: o.employerPct, percent: true, optional: true, onValue: (v) => { o.employerPct = v; after(); } })));
}

function paintCompare(out) {
  const res = OFFERS.map((o) => annual(offerOpts(o)));
  const total = (r) => r.takeHome + r.intoPension;
  const best = res.reduce((bi, r, i) => (r.takeHome > res[bi].takeHome + 0.004 ? i : bi), 0);
  const bestTotal = res.reduce((bi, r, i) => (total(r) > total(res[bi]) + 0.004 ? i : bi), 0);
  const rows = [
    ["cmp.r.year", (r) => money(r.takeHome), "main"],
    ["cmp.r.month", (r) => money(r.takeHome / 12)],
    ["cmp.r.pension", (r) => money(r.intoPension)],
    ["cmp.r.total", (r) => money(total(r))],
    ["cmp.r.diff", (r, i) => (i === best ? t("cmp.best") : money(r.takeHome - res[best].takeHome)), null, best],
    ["cmp.r.diffTotal", (r, i) => (i === bestTotal ? t("cmp.best") : money(total(r) - total(res[bestTotal]))), null, bestTotal],
  ];
  const matches = res.map((r, i) => (i === best ? null
    : t("cmp.match", { a: offerName(i), n: money(salaryFor(res[best].takeHome, offerOpts(OFFERS[i]))), b: offerName(best) }))).filter(Boolean);
  out.replaceChildren(h("section", { class: "panel" }, h("h2", null, t("cmp.after")),
    h("div", { class: "scroll-x" }, h("table", { class: "data cmp-table" },
      h("thead", null, h("tr", null, h("th", { scope: "col" }, h("span", { class: "sr-only" }, t("col.item"))), OFFERS.map((_, i) => h("th", { scope: "col", class: "num" }, offerName(i))))),
      h("tbody", null, rows.map(([key, f, cls, winner]) => h("tr", { class: cls ?? null },
        h("th", { scope: "row" }, t(key)),
        res.map((r, i) => h("td", { class: i === winner ? "num best" : "num" }, f(r, i)))))))),
    matches.length ? h("ul", { class: "tips" }, matches.map((x) => h("li", null, x))) : null,
    h("p", { class: "muted small" }, t("cmp.pensionNote"))));
}

// ---------- internship and first-job PAYE ----------
function mountIntern(root) {
  const out = h("div", { class: "results" });
  const after = () => { save(); paintIntern(out); };
  const monthsBox = h("div");
  const drawMonths = () => monthsBox.replaceChildren(selectField({
    label: t("in.months"), value: String(IN.months),
    options: Array.from({ length: 13 - IN.start }, (_, k) => [String(k + 1), String(k + 1)]),
    onValue: (v) => { IN.months = +v; after(); },
  }));
  drawMonths();
  root.replaceChildren(
    h("h1", null, t("in.title")),
    h("p", { class: "lead" }, t("in.lead")),
    h("p", { class: "note intro" }, t("in.tip")),
    h("div", { class: "split" },
      form(
        amountField({ label: t("in.pay"), value: IN.pay, max: 1e6, onValue: (v) => { IN.pay = v; after(); } }),
        h("div", { class: "field-group" },
          h("div", { class: "grid-2" },
            selectField({
              label: t("in.start"), value: String(IN.start),
              options: Array.from({ length: 12 }, (_, k) => [String(k + 1), monthLabel(k + 1)]),
              onValue: (v) => { IN.start = +v; IN.months = Math.min(IN.months, 13 - IN.start); drawMonths(); after(); },
            }),
            monthsBox),
          h("p", { class: "hint" }, t("in.yearHint"))),
        selectField({ label: t("in.code"), value: IN.basis, options: BASES.map((b) => [b, t(`in.code.${b}`)]), hint: t("in.codeHint"), onValue: (v) => { IN.basis = v; after(); } }),
        regionField(IN, after),
        loanFields(IN, after),
        amountField({ label: t("in.other"), value: IN.otherIncome, optional: true, hint: t("in.otherHint"), onValue: (v) => { IN.otherIncome = v; after(); } }),
        amountField({ label: t("in.otherTax"), value: IN.otherTax, optional: true, onValue: (v) => { IN.otherTax = v; after(); } })),
      out));
  paintIntern(out);
}

function paintIntern(out) {
  const pays = Array.from({ length: IN.months }, (_, k) => ({ m: IN.start + k, pay: IN.pay }));
  const run = payeRun({ pays, basis: IN.basis, region: IN.region, plan: IN.plan, pgl: IN.pgl });
  const end = yearEnd({ run, region: IN.region, otherIncome: IN.otherIncome, otherTax: IN.otherTax });
  const T = run.totals;
  const hasLoan = T.loans.length > 0;
  const tr = end.taxRefund;
  const back = Math.max(0, tr) + end.loanRefund;
  const settled = tr + end.loanRefund;
  const cols = ["col.payday", "col.pay", "col.tax", "col.ni", ...(hasLoan ? ["col.loan"] : []), "col.net"];
  const cells = (x) => [x.pay, x.tax, x.ni, ...(hasLoan ? [x.loan] : []), x.net].map((v) => h("td", { class: "num" }, money(v, 2)));

  const lines = [h("li", null, t("in.income", { n: money(end.income, 2) }))];
  if (tr > 0.005) lines.push(h("li", null, t("in.taxBack", { paid: money(end.paid, 2), owed: money(end.owed, 2), n: money(tr, 2) })));
  else if (tr < -0.005) lines.push(h("li", null, t("in.taxOwe", { paid: money(end.paid, 2), owed: money(end.owed, 2), n: money(-tr, 2) })));
  else lines.push(h("li", null, t("in.taxEven", { paid: money(end.paid, 2) })));
  if (Math.abs(tr) > 0.005 && Math.abs(tr) < 5 && IN.basis === "cumulative") lines.push(h("li", { class: "muted" }, t("in.taxSmall")));
  for (const l of end.loanBack) {
    if (l.deducted <= 0) continue;
    lines.push(h("li", null, t(l.refund > 0 ? "in.loanBack" : "in.loanKeep", { plan: t(`loan.${l.plan}`), th: money(LOANS[l.plan].year), n: money(l.deducted, 2) })));
  }
  if (T.ni > 0) lines.push(h("li", null, t("in.ni", { n: money(T.ni, 2) })));
  if (settled > 0.005) lines.push(h("li", { class: "strong" }, t("in.total", { n: money(T.net + settled, 2), net: money(T.net, 2), back: money(settled, 2) })));

  const how = [
    tr > 0.005 ? h("li", null, t("in.how1")) : null,
    tr > 0.005 ? h("li", null, t("in.how2"), " ", h("a", { href: "https://www.gov.uk/claim-tax-refund", rel: "noopener" }, "GOV.UK")) : null,
    end.loanRefund > 0 ? h("li", null, t("in.how3"), " ", h("a", { href: "https://www.gov.uk/repaying-your-student-loan/getting-a-refund", rel: "noopener" }, "GOV.UK")) : null,
  ].filter(Boolean);

  fill(out,
    h("section", { class: "panel" }, h("div", { class: "tiles" },
      tile(t("in.paid"), money(T.net, 2)),
      tile(t("in.back"), money(back, 2), back > 0.005 ? "good" : null))),
    h("section", { class: "panel" }, h("h2", null, t("in.table")),
      scrollTable(
        h("thead", null, h("tr", null, cols.map((k, i) => h("th", { scope: "col", class: i ? "num" : null }, t(k))))),
        h("tbody", null, run.rows.map((x) => h("tr", null, h("th", { scope: "row" }, monthLabel(x.m)), cells(x)))),
        h("tfoot", null, h("tr", null, h("th", { scope: "row" }, t("total")), cells(T))))),
    h("section", { class: "panel" }, h("h2", null, t("in.after")), h("ul", { class: "tips" }, lines)),
    how.length ? h("section", { class: "panel" }, h("h2", null, t("in.how")), h("ul", { class: "tips" }, how)) : null);
}

// ---------- tax rates ----------
function mountRates(root) {
  const box = h("div", { class: "chart-box" });
  const note = h("p", { class: "muted small", hidden: true });
  const after = () => { save(); paintRates(box, note); };
  root.replaceChildren(
    h("h1", null, t("rates.title")),
    h("p", { class: "lead" }, t("rates.lead", { year: YEAR })),
    h("section", { class: "panel" }, h("div", { class: "grid-2 wide" }, regionField(S, after), loanFields(S, after))),
    h("section", { class: "panel chart-panel" }, h("h2", null, t("rates.chart")), note, box, h("p", { class: "muted small" }, t("rates.keys"))),
    rateTables());
  paintRates(box, note);
}

function taperRange(opts, xMax) {
  const pa = (s) => annual({ ...opts, salary: s }, { exact: true }).pa;
  const first = (pred) => {
    let lo = 0, hi = 5e6;
    if (!pred(hi)) return null;
    if (pred(lo)) return 0;
    for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (pred(mid)) hi = mid; else lo = mid; }
    return hi;
  };
  const a = first((s) => pa(s) < PA - 1e-6);
  if (a == null || a >= xMax) return null;
  return [a, Math.min(first((s) => pa(s) <= 1e-6) ?? xMax, xMax)];
}

function paintRates(box, note) {
  const xMax = 160000;
  note.textContent = S.pensionPct > 0 || S.bonus > 0 ? t("rates.uses") : "";
  note.hidden = !note.textContent;
  stepChart(box, rateSteps(S, { to: xMax }), {
    xMax, marker: S.salary <= xMax ? S.salary : null, shade: taperRange(S, xMax),
    label: t("chart.label", { max: money(xMax) }), shadeLabel: t("rates.taper"), youLabel: t("rates.you"),
    tick: kTick, money: (v) => money(v), pct, tip: (r) => t("rates.tip", { p: pence(r) }),
    table: { caption: t("rates.table"), from: t("col.from"), to: t("col.to"), rate: t("col.rate"), above: t("rates.above") },
  });
}

function rateTables() {
  const table = (head, rows) => scrollTable(
    h("thead", null, h("tr", null, head.map((x, i) => h("th", { scope: "col", class: i === head.length - 1 ? "num" : null }, x)))),
    h("tbody", null, rows.map((row) => h("tr", null, row.map((c, i) => (i === 0 ? h("th", { scope: "row" }, c) : h("td", { class: i === row.length - 1 ? "num" : null }, c)))))));
  const bandRows = (region) => {
    const rows = [[t("band.allowance"), t("range.upTo", { a: money(PA) }), "0%"]];
    let lower = PA;
    BANDS[region].forEach(([limit, rate], k) => {
      const upper = limit === Infinity ? null : limit >= 125140 ? 125140 : limit + PA; // the allowance is gone by £125,140
      rows.push([t(`band.${BAND_NAMES[region][k]}`), upper == null ? t("range.over", { a: money(lower) }) : t("range", { a: money(lower + 1), b: money(upper) }), pct(rate)]);
      lower = upper;
    });
    return rows;
  };
  const link = (href, key) => h("li", null, h("a", { href, rel: "noopener" }, t(key)));
  return h("section", { class: "panel" },
    h("h2", null, t("rates.tables", { year: YEAR })),
    h("h3", null, t("rates.taxRuk")), table([t("col.band"), t("col.earnings"), t("col.rate")], bandRows("ruk")),
    h("h3", null, t("rates.taxScot")), table([t("col.band"), t("col.earnings"), t("col.rate")], bandRows("scot")),
    h("p", { class: "muted small" }, t("rates.taxNote")),
    h("h3", null, t("rates.ni")), table([t("col.year"), t("col.month"), t("col.rate")], [
      [t("range.upTo", { a: money(NI.pt) }), t("range.upTo", { a: money(NI.ptMonth) }), "0%"],
      [t("range", { a: money(NI.pt), b: money(NI.uel) }), t("range", { a: money(NI.ptMonth), b: money(NI.uelMonth) }), pct(NI.main)],
      [t("range.over", { a: money(NI.uel) }), t("range.over", { a: money(NI.uelMonth) }), pct(NI.upper)],
    ]),
    h("h3", null, t("rates.loans")), table([t("col.plan"), t("col.thYear"), t("col.thMonth"), t("col.rate")],
      [...PLANS, "pgl"].map((p) => [t(`loan.${p}`), money(LOANS[p].year), money(LOANS[p].month, 2), pct(LOANS[p].rate)])),
    h("h3", null, t("rates.sources")),
    h("ul", { class: "sources" },
      link("https://www.gov.uk/guidance/rates-and-thresholds-for-employers-2026-to-2027", "rates.src1"),
      link("https://www.gov.uk/scottish-income-tax", "rates.src2"),
      link("https://www.gov.uk/repaying-your-student-loan/what-you-pay", "rates.src3")));
}

// ---------- routing, language, theme ----------
const VIEWS = { pay: mountPay, compare: mountCompare, intern: mountIntern, rates: mountRates };
let view = null;
function route() {
  const id = location.hash.slice(1);
  const next = Object.hasOwn(VIEWS, id) ? id : "pay";
  const moved = next !== view;
  view = next;
  for (const k of Object.keys(VIEWS)) $(`#${k}`).hidden = k !== view;
  for (const a of document.querySelectorAll("#tabs a")) {
    if (a.getAttribute("href") === `#${view}`) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  }
  VIEWS[view]($(`#${view}`));
  document.title = view === "pay" ? "Take-Home" : `${t(`nav.${view}`)} · Take-Home`;
  if (moved) window.scrollTo(0, 0);
}
function setLanguage(l) {
  setLang(l);
  raw.set("lang", lang());
  applyStatic();
  const btn = $("#langBtn");
  btn.textContent = t("lang.other");
  btn.setAttribute("lang", lang() === "zh" ? "en" : "zh-CN");
}
$("#langBtn").addEventListener("click", () => { setLanguage(lang() === "zh" ? "en" : "zh"); route(); });
$("#themeBtn").addEventListener("click", () => {
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.theme = dark ? "light" : "dark";
  raw.set("theme", root.dataset.theme);
});
window.addEventListener("hashchange", route);
const savedLang = raw.get("lang");
setLanguage(savedLang === "zh" || savedLang === "en" ? savedLang : (navigator.language || "").toLowerCase().startsWith("zh") ? "zh" : "en");
route();
