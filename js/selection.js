// SELECTION: region, forest reserve and start date inputs, SHOW ME, net change and RESULT-TABLE.
import { emit, on } from './events.js';
import { last_updated_date } from './config.js';
import { filterChanges, sumHa, unique, formatDate, formatHa, planKey, planUrl, gazetteKey, gazetteUrl, changeKey, reserveKey } from './data.js';

export const DEFAULT_START = '2022-01-01';

export function initSelection({ changes, reserves, planPdfs, gazettePdfs }) {
  const form = document.getElementById('selection-form');
  const region = document.getElementById('region');
  const reserve = document.getElementById('reserve');
  const reserveList = document.getElementById('reserve-list');
  const start = document.getElementById('start-date');
  const summary = document.getElementById('result-summary');
  const tbody = document.querySelector('#result-table tbody');

  // REGION = "state" column
  // The empty option lets the user clear the region; the chart then asks them to pick one.
  region.add(new Option('No region', ''));
  unique(changes, 'state').forEach((s) => region.add(new Option(s, s)));
  region.selectedIndex = region.options.length > 1 ? 1 : 0; // start on the first real region

  // Reserves on the map layer (hsk_jpsm_pahang.geojson), including those with no gazetted change
  const boundaries = (reserves?.features || [])
    .map((f) => ({ name: String(f.properties.reserve || '').trim(), state: f.properties.state || '' }))
    .filter((b) => b.name);

  // FOREST RESERVE suggestions = "forest_reserve" column plus the reserves map layer, for the chosen region.
  // Where the two spell a name the same way (see reserveKey), the master_data.csv spelling is listed.
  const fillReserves = () => {
    const inRegion = (s) => !region.value || s === region.value;
    const names = new Map();
    changes.filter((r) => inRegion(r.state)).forEach((r) => names.set(reserveKey(r.reserve), r.reserve));
    boundaries.filter((b) => inRegion(b.state)).forEach((b) => { if (!names.has(reserveKey(b.name))) names.set(reserveKey(b.name), b.name); });
    const sorted = [...names.values()].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
    reserveList.replaceChildren(...sorted.map((n) => new Option(n)));
  };
  region.addEventListener('change', fillReserves);
  fillReserves();

  start.value = DEFAULT_START;
  start.max = last_updated_date;
  const end = document.getElementById('end-date');
  end.value = formatDate(last_updated_date);
  end.textContent = formatDate(last_updated_date);

  const show = (popup, changeId) => { // popup, changeId: passed on to the map when the search came from a map click
    const filters = { state: region.value, reserve: reserve.value.trim(), start: start.value, end: last_updated_date };
    clearBtn.hidden = !filters.reserve;

    if (filters.reserve) {
      // Look the reserve up in master_data.csv first, then in the reserves map layer.
      const key = reserveKey(filters.reserve);
      const inRegion = (s) => !filters.state || s === filters.state;
      const csvName = changes.find((r) => reserveKey(r.reserve) === key && inRegion(r.state))?.reserve;
      const mapName = boundaries.find((b) => reserveKey(b.name) === key && inRegion(b.state))?.name;

      // In neither file
      if (!csvName && !mapName) {
        current = [];
        summary.innerHTML = `There's no record of <strong>${esc(filters.reserve)}</strong> forest reserve.`;
        tbody.replaceChildren(emptyRow('No results.'));
        emit('change:clear', { source: 'selection' });
        emit('results:shown', { rows: [], filters, net: 0, message: `There's no record of ${filters.reserve} forest reserve.` });
        lastReserve = filters.reserve;
        return;
      }

      // Known reserve, but no gazetted change in the period: say so, and still zoom the map to it
      const name = csvName || mapName;
      const found = filterChanges(changes, filters);
      if (!found.length) {
        const since = filters.start ? `since ${formatDate(filters.start)}` : `up to ${formatDate(filters.end)}`;
        current = [];
        summary.innerHTML = `There has been no addition or removal in <strong>${esc(name)}</strong> forest reserve ${since}.`;
        tbody.replaceChildren(emptyRow('No gazetted changes.'));
        emit('change:clear', { source: 'selection' });
        emit('results:shown', { rows: [], filters, net: 0, message: `There has been no addition or removal in ${name} forest reserve ${since}.` });
        emit('map:focus-reserve', { name, popup, changeId });
        lastReserve = filters.reserve;
        return;
      }
    }

    const rows = filterChanges(changes, filters);
    const net = sumHa(rows);
    current = rows;
    renderSummary(summary, rows, net, filters);
    renderTable(tbody, sortRows(rows, sort), planPdfs, gazettePdfs);
    emit('change:clear', { source: 'selection' });
    emit('results:shown', { rows, filters, net });

    // Keep the map in step: zoom to the chosen reserve, or back to the default view
    // when the user has just gone back to all reserves.
    if (filters.reserve && rows.length) emit('map:focus-reserve', { name: rows[0].reserve, popup, changeId });
    else if (!filters.reserve && lastReserve) emit('map:reset-request');
    lastReserve = filters.reserve;
  };
  let lastReserve = '';

  // "× All reserves": clears the reserve box and shows every reserve again
  const clearBtn = document.getElementById('reserve-clear');
  reserve.addEventListener('input', () => { clearBtn.hidden = !reserve.value.trim(); });
  clearBtn.addEventListener('click', () => { reserve.value = ''; show(); reserve.focus(); });

  // ---- Table clicks ----
  // Reserve name -> select that reserve everywhere (same as typing it and pressing SHOW ME).
  // Anywhere else on a row -> select that one change on the map and the scatter plot.
  // PDF links and the note icon keep their own behaviour.
  let selectedId = null;
  const highlight = (scroll) => {
    tbody.querySelectorAll('tr.is-selected').forEach((tr) => tr.classList.remove('is-selected'));
    if (!selectedId) return;
    const tr = tbody.querySelector(`tr[data-change-id="${selectedId}"]`);
    if (!tr) return;
    tr.classList.add('is-selected');
    if (scroll) tr.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  };
  const pickRow = (tr) => {
    selectedId = tr.dataset.changeId;
    highlight(false);
    emit('change:select', { changeId: selectedId, source: 'table' });
  };
  tbody.addEventListener('click', (e) => {
    const name = e.target.closest('a.reserve-link');
    if (name) {
      e.preventDefault();
      reserve.value = name.dataset.reserve;
      show();
      return;
    }
    if (e.target.closest('a, .note')) return;
    const tr = e.target.closest('tr[data-change-id]');
    if (tr) pickRow(tr);
  });
  tbody.addEventListener('keydown', (e) => {
    const tr = e.target.closest('tr[data-change-id]');
    if (tr && e.target === tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pickRow(tr); }
  });
  on('change:select', ({ changeId, source }) => {
    selectedId = changeKey(changeId);
    highlight(source !== 'table');
  });
  on('change:clear', () => { selectedId = null; highlight(false); });

  // ---- Sortable columns: Forest reserve and Change (ha) ----
  // Each click cycles: ascending -> descending -> back to the default order (newest first).
  let current = [];
  let sort = { key: null, dir: null };
  const headers = document.querySelectorAll('#result-table th[data-sort]');
  headers.forEach((th) => {
    th.querySelector('button').addEventListener('click', () => {
      const key = th.dataset.sort;
      if (sort.key !== key) sort = { key, dir: 'ascending' };
      else if (sort.dir === 'ascending') sort = { key, dir: 'descending' };
      else sort = { key: null, dir: null };
      headers.forEach((h) => h.setAttribute('aria-sort', h.dataset.sort === sort.key ? sort.dir : 'none'));
      if (current.length) renderTable(tbody, sortRows(current, sort), planPdfs, gazettePdfs);
      highlight(false);
    });
  });

  form.addEventListener('submit', (e) => { e.preventDefault(); show(); });

  // A reserve clicked on the map runs the same search as typing its name and pressing SHOW ME.
  on('reserve:search', ({ name, state, popup, changeId }) => {
    if (state && region.value && region.value !== state && [...region.options].some((o) => o.value === state)) {
      region.value = state;
      fillReserves();
    }
    reserve.value = name;
    show(popup, changeId);
    // A change polygon was clicked: pick that change in the table (highlight + scroll) and the scatter plot
    if (changeId != null) emit('change:select', { changeId, source: 'map' });
  });
  show(); // show everything on first load so the table is never empty
}

// Returns a sorted copy; ties keep the default newest-first order.
function sortRows(rows, { key, dir }) {
  if (!key) return rows;
  const sign = dir === 'descending' ? -1 : 1;
  const cmp = key === 'ha'
    ? (a, b) => a.ha - b.ha
    : (a, b) => a.reserve.localeCompare(b.reserve, 'en', { sensitivity: 'base' });
  return rows.map((r, i) => [r, i]).sort((a, b) => sign * cmp(a[0], b[0]) || a[1] - b[1]).map(([r]) => r);
}

function renderSummary(el, rows, net, { reserve, start, end, state }) {
  const cls = net > 0 ? 'pos' : net < 0 ? 'neg' : '';
  const where = reserve ? esc(canonical(rows, reserve)) : state ? `all forest reserves in ${esc(state)}` : 'all forest reserves in all regions';
  const since = start ? ` from ${formatDate(start)} to ${formatDate(end)}` : ` up to ${formatDate(end)}`;
  const count = `${rows.length} gazetted change${rows.length === 1 ? '' : 's'}`;
  el.innerHTML = rows.length
    ? `Net change for ${where}${since}: <strong class="${cls}">${formatHa(net)} ha</strong> ` +
      `<span class="muted">(${count})</span>`
    : `No gazetted changes for ${where}${since}.`;
}

function renderTable(tbody, rows, planPdfs, gazettePdfs) {
  if (!rows.length) { tbody.replaceChildren(emptyRow('No results for this selection.')); return; }
  const frag = document.createDocumentFragment();
  rows.forEach((r) => {
    const tr = document.createElement('tr');
    tr.dataset.changeId = changeKey(r.changeId);
    tr.tabIndex = 0;
    tr.title = 'Show this change on the map';
    const cls = r.ha < 0 ? 'neg' : 'pos';
    const plan = pdfLink(planPdfs.has(planKey(r)), planUrl(r), r.plan, `Gazette plan ${r.plan} (PDF)`);
    const gazette = pdfLink(gazettePdfs.has(gazetteKey(r)), gazetteUrl(r), r.gazetteNum,
      `${r.state} gazette no. ${r.gazetteNum}, ${r.date.slice(0, 4)} (PDF)`);
    const note = r.notes ? `<span class="note" title="${esc(r.notes)}" aria-label="Note: ${esc(r.notes)}">i</span>` : '';
    tr.innerHTML =
      `<td>${formatDate(r.date)}</td>` +
      `<td><a href="#" class="reserve-link" data-reserve="${esc(r.reserve)}" title="Show only ${esc(r.reserve)}">${esc(r.reserve)}</a>${note}</td>` +
      `<td class="num ${cls}">${formatHa(r.ha)}</td>` +
      `<td>${gazette}</td>` +
      `<td>${plan}</td>`;
    frag.appendChild(tr);
  });
  tbody.replaceChildren(frag);
}

const pdfLink = (exists, url, text, title) =>
  exists ? `<a href="${url}" target="_blank" rel="noopener" title="${esc(title)}">${esc(text)}</a>` : esc(text);

const canonical = (rows, name) => (rows[0] ? rows[0].reserve : name);

function emptyRow(text) {
  const tr = document.createElement('tr');
  tr.className = 'result__empty';
  tr.innerHTML = `<td colspan="5">${esc(text)}</td>`;
  return tr;
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
