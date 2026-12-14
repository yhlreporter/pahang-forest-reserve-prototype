// CHART: two views of the selected changes, switched by a toggle (top right).
//   Columns: net change per year (hectares)
//   Scatter: one dot per change, date across, hectares up
// Both follow SELECTION:
// - A forest reserve is selected  -> that reserve only
// - Only a region is selected      -> the whole region
// - Neither                        -> a message asking the user to pick one
// Hand-drawn SVG, no chart library. Hover a column or a dot for details.
import { on, emit } from './events.js';
import { formatDate, formatHa, changeKey } from './data.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const MARGIN_FULL = { top: 28, right: 16, bottom: 34, left: 64 };
const MARGIN_COMPACT = { top: 20, right: 10, bottom: 24, left: 48 }; // small plots (phones)
let MARGIN = MARGIN_FULL;
const fitMargin = (W, H) => { MARGIN = H < 200 || W < 480 ? MARGIN_COMPACT : MARGIN_FULL; };
const MAX_BAR = 24;          // px, columns never fill their slot
const RADIUS = 4;            // rounded data end, square at the baseline

const DOT_R = 5;             // dot radius (>= 8px across)
const HIT_R = 16;            // how close the pointer must be to pick a dot

let root, state = null;
let view = 'columns';        // 'columns' | 'scatter'
let selectedId = null;       // change selected anywhere on the page (table, map or a dot here)
let scatterDots = [];        // dots currently drawn, so a selection can be marked without redrawing

export function initChart() {
  root = document.getElementById('chart');
  root.innerHTML = `
    <div class="chart__head">
      <div>
        <h2 class="chart__title" id="chart-title"></h2>
        <p class="chart__subtitle" id="chart-subtitle"></p>
      </div>
      <div class="chart__toggle" role="group" aria-label="Chart type">
        <button type="button" data-view="columns" aria-pressed="true">Net yearly change</button>
        <button type="button" data-view="scatter" aria-pressed="false">Every change</button>
      </div>
    </div>
    <div class="chart__plot" id="chart-plot"></div>
    <p class="chart__note" id="chart-note"></p>
    <div class="chart__tooltip" id="chart-tooltip" role="status" hidden></div>`;
  root.querySelectorAll('.chart__toggle button').forEach((btn) => {
    btn.addEventListener('click', () => {
      view = btn.dataset.view;
      root.querySelectorAll('.chart__toggle button').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      if (state) render();
    });
  });
  on('results:shown', (detail) => { state = detail; render(); });
  on('change:select', ({ changeId }) => { selectedId = changeKey(changeId); markSelected(); });
  on('change:clear', () => { selectedId = null; markSelected(); });
  new ResizeObserver(() => state && render()).observe(document.getElementById('chart-plot'));
  // Touch screens have no hover-out: a tap anywhere outside the plot closes the tooltip.
  document.addEventListener('pointerdown', (e) => {
    if (!document.getElementById('chart-plot').contains(e.target)) hideTip();
  });
}

function render() {
  const plot = document.getElementById('chart-plot');
  const title = document.getElementById('chart-title');
  const subtitle = document.getElementById('chart-subtitle');
  const note = document.getElementById('chart-note');
  hideTip();
  scatterDots = [];

  const { rows = [], filters = {}, invalid } = state;
  const subject = filters.reserve ? (rows[0]?.reserve || filters.reserve) : filters.state;

  if (invalid) return message(`No forest reserve called “${filters.reserve}”. Pick a name from the suggestions.`);
  if (!filters.state && !filters.reserve) {
    return message(`Pick a region or a forest reserve to see its ${view === 'scatter' ? 'changes over time' : 'net change by year'}.`);
  }

  if (view === 'scatter') {
    title.textContent = `Every gazetted change, ${subject}`;
    subtitle.textContent = `Each dot is one change in hectares, ${formatDate(filters.start)} to ${formatDate(filters.end)}`;
    note.textContent = 'Dots that share a date are spread slightly sideways so they do not hide each other.';
    if (!rows.length) {
      plot.innerHTML = `<p class="chart__empty">No gazetted changes for ${esc(subject)} in this period.</p>`;
      return;
    }
    drawScatter(plot, rows, filters.start || rows.at(-1).date, filters.end);
    return;
  }

  title.textContent = `Net change by year, ${subject}`;
  subtitle.textContent = `Hectares added minus hectares removed, ${formatDate(filters.start)} to ${formatDate(filters.end)}`;

  const years = byYear(rows, filters.start, filters.end);
  const partial = partialYears(filters.start, filters.end);
  note.textContent = partial.length
    ? `* ${partial.map((p) => `${p.year} covers ${p.from} to ${p.to} only`).join('. ')}.`
    : '';
  if (!rows.length) {
    plot.innerHTML = `<p class="chart__empty">No gazetted changes for ${esc(subject)} in this period.</p>`;
    return;
  }
  draw(plot, years, partial.map((p) => p.year));

  function message(text) {
    title.textContent = '';
    subtitle.textContent = '';
    note.textContent = '';
    plot.innerHTML = `<p class="chart__empty">${esc(text)}</p>`;
  }
}

// One entry per calendar year in the period, including years with no changes.
function byYear(rows, start, end) {
  const y0 = Number((start || rows.at(-1)?.date || end).slice(0, 4));
  const y1 = Number(end.slice(0, 4));
  const years = [];
  for (let y = y0; y <= y1; y++) years.push({ year: y, net: 0, added: 0, removed: 0, nAdded: 0, nRemoved: 0 });
  rows.forEach((r) => {
    const e = years.find((d) => d.year === Number(r.date.slice(0, 4)));
    if (!e) return;
    e.net += r.ha;
    if (r.ha >= 0) { e.added += r.ha; e.nAdded++; } else { e.removed += r.ha; e.nRemoved++; }
  });
  return years;
}

// Years the period only partly covers (a start date after 1 January, or the
// last-updated date before 31 December).
function partialYears(start, end) {
  const out = [];
  const sy = start ? start.slice(0, 4) : null, ey = end.slice(0, 4);
  if (start && start.slice(5) !== '01-01') {
    out.push({ year: Number(sy), from: formatDate(start), to: sy === ey ? formatDate(end) : `31/12/${sy}` });
  }
  if (end.slice(5) !== '12-31' && !out.some((p) => p.year === Number(ey))) {
    out.push({ year: Number(ey), from: `01/01/${ey}`, to: formatDate(end) });
  }
  return out;
}

function draw(plot, years, partial) {
  const W = plot.clientWidth, H = plot.clientHeight;
  if (W < 50 || H < 50) return;
  fitMargin(W, H);
  const iw = W - MARGIN.left - MARGIN.right, ih = H - MARGIN.top - MARGIN.bottom;

  const lo = Math.min(0, ...years.map((d) => d.net));
  const hi = Math.max(0, ...years.map((d) => d.net));
  const ticks = niceTicks(lo, hi, ih < 110 ? 3 : 5); // fewer gridlines on short plots
  const yMin = ticks[0], yMax = ticks.at(-1);
  const y = (v) => MARGIN.top + ih - ((v - yMin) / (yMax - yMin || 1)) * ih;
  const band = iw / years.length;
  const bw = Math.min(MAX_BAR, band * 0.6);
  const x = (i) => MARGIN.left + band * i + band / 2;
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

  const svg = el('svg', { width: W, height: H, role: 'img', 'aria-label': 'Column chart of net change in hectares by year' });

  // Gridlines and y-axis labels
  const grid = el('g', { class: 'chart__grid' });
  ticks.forEach((t) => {
    grid.append(el('line', { x1: MARGIN.left, x2: W - MARGIN.right, y1: y(t), y2: y(t), class: t === 0 ? 'chart__zero' : '' }));
    const label = el('text', { x: MARGIN.left - 8, y: y(t) + 4, 'text-anchor': 'end', class: 'chart__tick' });
    label.textContent = tickLabel(t);
    grid.append(label);
  });
  const unit = el('text', { x: MARGIN.left - 8, y: MARGIN.top - 12, 'text-anchor': 'end', class: 'chart__tick' });
  unit.textContent = 'ha';
  grid.append(unit);
  svg.append(grid);

  // Columns, value labels, year labels, hover targets
  const showValues = years.length <= 12; // label every cap only while there is room
  years.forEach((d, i) => {
    const g = el('g', { class: 'chart__col', tabindex: 0, 'aria-label': `${d.year}: net ${formatHa(d.net)} hectares` });
    if (d.net !== 0) {
      const top = y(Math.max(d.net, 0)), bottom = y(Math.min(d.net, 0));
      const fill = d.net > 0 ? css('--added-mark') : css('--removed');
      g.append(el('path', { d: columnPath(x(i) - bw / 2, top, bw, bottom - top, d.net > 0), fill, class: 'chart__bar' }));
    }
    if (showValues) {
      const vy = d.net >= 0 ? y(d.net) - 6 : y(d.net) + 14;
      const v = el('text', { x: x(i), y: vy, 'text-anchor': 'middle', class: 'chart__value' });
      v.textContent = d.net === 0 ? '0' : formatHa(d.net);
      g.append(v);
    }
    const yl = el('text', { x: x(i), y: H - 14, 'text-anchor': 'middle', class: 'chart__year' });
    yl.textContent = partial.includes(d.year) ? `${d.year}*` : String(d.year);
    g.append(yl);
    // Hit target: the whole year band, bigger than the column
    g.append(el('rect', { x: MARGIN.left + band * i, y: MARGIN.top, width: band, height: ih, class: 'chart__hit' }));

    const show = () => showTip(d, partial.includes(d.year), x(i), plot);
    g.addEventListener('mouseenter', show);
    g.addEventListener('focus', show);
    g.addEventListener('mouseleave', hideTip);
    g.addEventListener('blur', hideTip);
    svg.append(g);
  });

  plot.replaceChildren(svg);
}

// ---------- Scatter: one dot per change ----------
function drawScatter(plot, rows, start, end) {
  const W = plot.clientWidth, H = plot.clientHeight;
  if (W < 50 || H < 50) return;
  fitMargin(W, H);
  const iw = W - MARGIN.left - MARGIN.right, ih = H - MARGIN.top - MARGIN.bottom;
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

  // x: time from the start date to the last-updated date
  const day = (iso) => Date.parse(iso + 'T00:00:00Z') / 864e5;
  const t0 = day(start), t1 = Math.max(day(end), t0 + 1);
  const x = (iso) => MARGIN.left + ((day(iso) - t0) / (t1 - t0)) * iw;

  // y: hectares, always including zero
  const ticks = niceTicks(Math.min(0, ...rows.map((r) => r.ha)), Math.max(0, ...rows.map((r) => r.ha)), ih < 110 ? 3 : 5); // fewer gridlines on short plots
  const yMin = ticks[0], yMax = ticks.at(-1);
  const y = (v) => MARGIN.top + ih - ((v - yMin) / (yMax - yMin || 1)) * ih;

  const svg = el('svg', { width: W, height: H, role: 'img', 'aria-label': `Scatter plot of ${rows.length} gazetted changes, date against hectares` });

  const grid = el('g', { class: 'chart__grid' });
  ticks.forEach((t) => {
    grid.append(el('line', { x1: MARGIN.left, x2: W - MARGIN.right, y1: y(t), y2: y(t), class: t === 0 ? 'chart__zero' : '' }));
    const label = el('text', { x: MARGIN.left - 8, y: y(t) + 4, 'text-anchor': 'end', class: 'chart__tick' });
    label.textContent = tickLabel(t);
    grid.append(label);
  });
  const unit = el('text', { x: MARGIN.left - 8, y: MARGIN.top - 12, 'text-anchor': 'end', class: 'chart__tick' });
  unit.textContent = 'ha';
  grid.append(unit);

  // Year ticks on 1 January, plus the start and end dates at the ends
  const y0 = Number(start.slice(0, 4)), y1 = Number(end.slice(0, 4));
  const xTicks = [];
  for (let yr = y0; yr <= y1 + 1; yr++) {
    const iso = `${yr}-01-01`;
    if (day(iso) >= t0 && day(iso) <= t1) xTicks.push({ iso, label: String(yr) });
  }
  xTicks.forEach(({ iso, label }) => {
    grid.append(el('line', { x1: x(iso), x2: x(iso), y1: MARGIN.top, y2: MARGIN.top + ih, class: 'chart__vgrid' }));
    const t = el('text', { x: x(iso), y: H - 14, 'text-anchor': 'middle', class: 'chart__year' });
    t.textContent = label;
    grid.append(t);
  });
  svg.append(grid);

  // Dots, oldest first so the newest sit on top. A 2px ring in the surface colour keeps overlaps legible.
  const surface = css('--paper') || '#0e0a1f';
  const dots = rows.slice().sort((a, b) => a.date.localeCompare(b.date)).map((r) => ({ r, cx: x(r.date), cy: y(r.ha) }));
  spreadSameDate(dots);
  scatterDots = dots;
  const layer = el('g', { class: 'chart__dots' });
  dots.forEach((d) => {
    d.node = el('circle', {
      cx: d.cx, cy: d.cy, r: DOT_R,
      // Light teal dots get a darker teal edge so they read on honeydew; scarlet ones keep a surface ring
      fill: d.r.ha < 0 ? css('--removed') : css('--added-mark'),
      stroke: surface, 'stroke-width': 1.5, class: 'chart__dot',
    });
    layer.append(d.node);
  });
  svg.append(layer);

  // Hover: pick the nearest dot to the pointer, within HIT_R pixels
  const hit = el('rect', { x: MARGIN.left - HIT_R, y: MARGIN.top - HIT_R, width: iw + 2 * HIT_R, height: ih + 2 * HIT_R, class: 'chart__hit' });
  let active = null;
  const clear = () => { if (active) active.node.classList.remove('is-active'); active = null; hideTip(); };
  const pick = (e) => {
    const box = svg.getBoundingClientRect();
    const px = e.clientX - box.left, py = e.clientY - box.top;
    let best = null, bestD = HIT_R * HIT_R;
    dots.forEach((d) => {
      const dd = (d.cx - px) ** 2 + (d.cy - py) ** 2;
      if (dd <= bestD) { best = d; bestD = dd; } // ties go to the later (top-most) dot
    });
    hit.style.cursor = best ? 'pointer' : 'default';
    if (best === active) return;
    clear();
    if (!best) return;
    active = best;
    best.node.classList.add('is-active');
    layer.append(best.node); // bring to front
    const same = dots.filter((d) => Math.abs(d.cx - best.cx) < 1 && Math.abs(d.cy - best.cy) < 1).length;
    showDotTip(best.r, best.cx, best.cy, plot, same);
  };
  hit.addEventListener('mousemove', pick);
  hit.addEventListener('pointerdown', pick); // a tap on a touch screen picks the dot before the click
  hit.addEventListener('mouseleave', clear);
  // Click a dot -> select that change on the map and in the table
  hit.addEventListener('click', () => {
    if (active) emit('change:select', { changeId: active.r.changeId, source: 'chart' });
  });
  svg.append(hit);

  plot.replaceChildren(svg);
  markSelected();
}

// Ring the selected change's dot in orange and bring it to the front.
function markSelected() {
  scatterDots.forEach((d) => {
    const on = selectedId !== null && changeKey(d.r.changeId) === selectedId;
    d.node.classList.toggle('is-selected', on);
    if (on) d.node.parentNode && d.node.parentNode.append(d.node);
  });
}

// Changes gazetted on the same date share an x position and often a similar
// value, so they pile up. Nudge each dot sideways within a small window
// (MAX_SPREAD px either side, about two weeks at desktop width), picking the
// offset closest to its true date that does not overlap a dot already placed
// from the same date. If the window is full, it takes the least-overlapping
// offset, so dots never drift far from their real date.
const MAX_SPREAD = 14;
function spreadSameDate(dots) {
  const minGap = DOT_R * 2 + 1;   // centre-to-centre distance at which dots stop overlapping
  const step = 2;
  const groups = new Map();
  dots.forEach((d) => {
    if (!groups.has(d.r.date)) groups.set(d.r.date, []);
    groups.get(d.r.date).push(d);
  });
  groups.forEach((group) => {
    if (group.length < 2) return;
    const placed = [];
    group.slice().sort((a, b) => a.cy - b.cy).forEach((d) => {
      const x0 = d.cx;
      let bestOff = 0, bestGap = -1;
      for (let k = 0; ; k++) {
        const off = k === 0 ? 0 : Math.ceil(k / 2) * step * (k % 2 ? 1 : -1);
        if (Math.abs(off) > MAX_SPREAD) break;
        const gap = Math.min(Infinity, ...placed.map((p) => Math.hypot(p.cx - (x0 + off), p.cy - d.cy)));
        if (gap >= minGap) { bestOff = off; break; }
        if (gap > bestGap) { bestGap = gap; bestOff = off; }
      }
      d.cx = x0 + bestOff;
      placed.push(d);
    });
  });
}

function showDotTip(r, cx, cy, plot, overlapping) {
  const tip = document.getElementById('chart-tooltip');
  tip.innerHTML =
    `<p class="chart__tip-year">${esc(r.reserve)}</p>` +
    `<p class="chart__tip-net">${formatHa(r.ha)} ha</p>` +
    `<p>${formatDate(r.date)} · Gazette ${esc(r.gazetteNum)} · ${esc(r.plan)}</p>` +
    (overlapping > 1 ? `<p class="chart__tip-more">${overlapping - 1} more change${overlapping > 2 ? 's' : ''} at this spot. See the table.</p>` : '');
  tip.hidden = false;
  const box = root.getBoundingClientRect(), p = plot.getBoundingClientRect();
  let left = p.left - box.left + cx + 14;
  if (left + tip.offsetWidth > box.width - 8) left = p.left - box.left + cx - tip.offsetWidth - 14;
  let top = p.top - box.top + cy - tip.offsetHeight - 12;
  if (top < 4) top = p.top - box.top + cy + 14;
  tip.style.left = `${Math.max(4, left)}px`;
  tip.style.top = `${top}px`;
}

// A column with a 4px rounded data end and a square end at the baseline.
function columnPath(x0, y0, w, h, up) {
  const r = Math.min(RADIUS, w / 2, h);
  if (up) {
    return `M${x0},${y0 + h}V${y0 + r}Q${x0},${y0} ${x0 + r},${y0}H${x0 + w - r}Q${x0 + w},${y0} ${x0 + w},${y0 + r}V${y0 + h}Z`;
  }
  const yb = y0 + h;
  return `M${x0},${y0}V${yb - r}Q${x0},${yb} ${x0 + r},${yb}H${x0 + w - r}Q${x0 + w},${yb} ${x0 + w},${yb - r}V${y0}Z`;
}

function showTip(d, isPartial, cx, plot) {
  const tip = document.getElementById('chart-tooltip');
  const changes = (n) => `${n} change${n === 1 ? '' : 's'}`;
  tip.innerHTML =
    `<p class="chart__tip-year">${d.year}${isPartial ? ' (part year)' : ''}</p>` +
    `<p class="chart__tip-net">Net ${formatHa(d.net)} ha</p>` +
    `<p><span class="chart__key chart__key--add"></span>Added ${formatHa(d.added, { sign: false })} ha (${changes(d.nAdded)})</p>` +
    `<p><span class="chart__key chart__key--remove"></span>Removed ${formatHa(Math.abs(d.removed), { sign: false })} ha (${changes(d.nRemoved)})</p>`;
  tip.hidden = false;
  // Sit beside the column, clear of its value label, at the top of the plot.
  const box = root.getBoundingClientRect(), p = plot.getBoundingClientRect();
  const gap = 44;
  let left = p.left - box.left + cx + gap;
  if (left + tip.offsetWidth > box.width - 8) left = p.left - box.left + cx - tip.offsetWidth - gap;
  tip.style.left = `${Math.max(4, left)}px`;
  tip.style.top = `${p.top - box.top + MARGIN.top}px`;
}

function hideTip() {
  const tip = document.getElementById('chart-tooltip');
  if (tip) tip.hidden = true;
}

// Round, evenly spaced y-axis ticks that include zero.
function niceTicks(lo, hi, count) {
  if (lo === hi) hi = lo + 1;
  const step0 = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0);
  const ticks = [];
  for (let t = Math.floor(lo / step) * step; t <= hi + step * 1e-9; t += step) ticks.push(Math.round(t * 1e6) / 1e6);
  if (ticks.at(-1) < hi) ticks.push(ticks.at(-1) + step);
  return ticks;
}

function tickLabel(t) {
  const a = Math.abs(t);
  const s = a >= 10000 ? `${Math.round(a / 100) / 10}K` : a.toLocaleString('en-GB', { maximumFractionDigits: 1 });
  return t < 0 ? `−${s}` : s;
}

function el(name, attrs = {}) {
  const n = document.createElementNS(SVG_NS, name);
  Object.entries(attrs).forEach(([k, v]) => v !== '' && n.setAttribute(k, v));
  return n;
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
