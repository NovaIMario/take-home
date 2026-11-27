// A single-series step chart in SVG: hairline grid, 2px line, a ringed dot for "you", an optional
// shaded band, a crosshair tooltip on hover or arrow keys, and a table view of the same numbers.
// It is drawn at the container's real width (and redrawn when that changes) so text never stretches.

const NS = "http://www.w3.org/2000/svg";
const s = (tag, attrs = {}, text) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text != null) el.textContent = text;
  return el;
};
const e = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
};

/**
 * steps: [{ from, to, rate }] covering 0..xMax.
 * o: { xMax, marker, shade: [a, b] | null, label, shadeLabel, youLabel, tick(x), money(x), pct(r), tip(r), table: { caption, from, to, rate, above } }
 */
export function stepChart(box, steps, o) {
  box._draw = () => draw(box, steps, o);
  if (!box._ro && "ResizeObserver" in window) {
    box._ro = new ResizeObserver(() => {
      const w = box.clientWidth;
      if (w && Math.abs(w - (box._w ?? 0)) > 1) box._draw();
    });
    box._ro.observe(box);
  }
  box._draw();
}

function draw(box, steps, o) {
  const plotHost = box.querySelector(".chart-plot");
  const wasFocused = plotHost && plotHost === document.activeElement;
  box.replaceChildren();
  box.classList.add("chart");
  const W = Math.max(280, Math.round(box.clientWidth || 640));
  box._w = W;
  const narrow = W < 520;
  const H = narrow ? 250 : 300;
  const m = { l: 40, r: 14, t: 28, b: 30 };
  const maxRate = Math.max(...steps.map((x) => x.rate), 0);
  const yTop = Math.max(0.5, Math.ceil((maxRate + 0.04) * 10) / 10);
  const yStep = yTop > 0.6 ? 0.2 : 0.1;
  const xStep = narrow ? 50000 : 25000;
  const X = (v) => m.l + (Math.min(Math.max(v, 0), o.xMax) / o.xMax) * (W - m.l - m.r);
  const Y = (r) => m.t + (1 - r / yTop) * (H - m.t - m.b);
  const rateAt = (v) => (steps.find((x) => v >= x.from && v < x.to) ?? steps.at(-1)).rate;

  const wrap = e("div", "chart-plot");
  wrap.tabIndex = 0;
  wrap.setAttribute("role", "group");
  wrap.setAttribute("aria-label", o.label);
  const svg = s("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, "aria-hidden": "true" });

  if (o.shade) {
    const [a, b] = o.shade;
    svg.append(s("rect", { x: X(a), y: m.t, width: Math.max(0, X(b) - X(a)), height: H - m.t - m.b, class: "shade" }));
    const cx = (X(a) + X(b)) / 2;
    svg.append(s("text", { x: Math.min(Math.max(cx, m.l + 40), W - m.r - 40), y: m.t - 10, "text-anchor": "middle", class: "shade-label" }, o.shadeLabel));
  }
  for (let v = 0; v <= yTop + 1e-9; v += yStep) {
    const y = Y(v);
    svg.append(s("line", { x1: m.l, x2: W - m.r, y1: y, y2: y, class: v === 0 ? "axis" : "grid" }));
    svg.append(s("text", { x: m.l - 6, y: y + 4, "text-anchor": "end", class: "tick" }, `${Math.round(v * 100)}%`));
  }
  for (let v = 0; v <= o.xMax; v += xStep) {
    svg.append(s("text", { x: X(v), y: H - 9, "text-anchor": v === 0 ? "start" : v + xStep > o.xMax ? "end" : "middle", class: "tick" }, o.tick(v)));
  }
  let d = "";
  steps.forEach((st, k) => { d += `${k ? "V" : `M${X(st.from).toFixed(1)},`}${Y(st.rate).toFixed(1)}H${X(st.to).toFixed(1)}`; });
  svg.append(s("path", { d, class: "line" }));

  if (o.marker != null) {
    const r = rateAt(o.marker), x = X(o.marker), y = Y(r);
    svg.append(s("circle", { cx: x, cy: y, r: 5, class: "dot" }));
    const anchor = x > W - 90 ? "end" : x < m.l + 60 ? "start" : "middle";
    const above = y - 12 > m.t + 4;
    svg.append(s("text", { x, y: above ? y - 12 : y + 20, "text-anchor": anchor, class: "marker-label" }, `${o.youLabel} · ${o.pct(r)}`));
  }

  const cross = s("line", { y1: m.t, y2: H - m.b, class: "cross", visibility: "hidden" });
  const hot = s("circle", { r: 5, class: "dot", visibility: "hidden" });
  svg.append(cross, hot);
  const tip = e("div", "chart-tip");
  tip.hidden = true;
  const live = e("p", "sr-only");
  live.setAttribute("aria-live", "polite");
  wrap.append(svg, tip, live);
  box.append(wrap);

  let at = null;
  const show = (v) => {
    at = v;
    if (v == null) { cross.setAttribute("visibility", "hidden"); hot.setAttribute("visibility", "hidden"); tip.hidden = true; return; }
    const r = rateAt(v), x = X(v), y = Y(r);
    cross.setAttribute("x1", x); cross.setAttribute("x2", x); cross.setAttribute("visibility", "visible");
    hot.setAttribute("cx", x); hot.setAttribute("cy", y); hot.setAttribute("visibility", "visible");
    tip.replaceChildren(e("strong", null, `${o.money(v)} · ${o.pct(r)}`), e("span", null, o.tip(r)));
    tip.hidden = false;
    tip.style.left = `${Math.min(Math.max(x, 90), W - 90)}px`;
    tip.style.top = `${Math.max(y - 14, 8)}px`;
    live.textContent = `${o.money(v)}: ${o.pct(r)}, ${o.tip(r)}`;
  };
  const fromEvent = (ev) => {
    const rect = svg.getBoundingClientRect();
    const px = ((ev.clientX - rect.left) / rect.width) * W;
    return Math.round((Math.min(Math.max((px - m.l) / (W - m.l - m.r), 0), 1) * o.xMax) / 100) * 100;
  };
  svg.addEventListener("pointermove", (ev) => show(fromEvent(ev)));
  svg.addEventListener("pointerdown", (ev) => show(fromEvent(ev)));
  svg.addEventListener("pointerleave", (ev) => { if (ev.pointerType === "mouse") show(null); });
  wrap.addEventListener("keydown", (ev) => {
    const big = ev.shiftKey ? 10000 : 1000;
    const start = at ?? o.marker ?? 0;
    let next = null;
    if (ev.key === "ArrowRight" || ev.key === "ArrowUp") next = Math.min(o.xMax, start + (at == null ? 0 : big));
    else if (ev.key === "ArrowLeft" || ev.key === "ArrowDown") next = Math.max(0, start - (at == null ? 0 : big));
    else if (ev.key === "Home") next = 0;
    else if (ev.key === "End") next = o.xMax;
    else if (ev.key === "Escape") { show(null); return; }
    else return;
    ev.preventDefault();
    show(next);
  });
  wrap.addEventListener("blur", () => show(null));
  if (wasFocused) wrap.focus();

  const det = e("details", "chart-table");
  det.append(e("summary", null, o.table.caption));
  const tbl = e("table", "data");
  const head = e("tr");
  [o.table.from, o.table.to, o.table.rate].forEach((label, i) => head.append(Object.assign(e("th", i ? "num" : null, label), { scope: "col" })));
  const thead = e("thead");
  thead.append(head);
  const tb = e("tbody");
  for (const st of steps) {
    const tr = e("tr");
    [o.money(st.from), st.to >= o.xMax ? o.table.above : o.money(st.to), o.pct(st.rate)].forEach((c, i) => tr.append(e("td", i ? "num" : null, c)));
    tb.append(tr);
  }
  tbl.append(thead, tb);
  det.append(tbl);
  box.append(det);
}
