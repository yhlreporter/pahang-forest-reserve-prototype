// Loading, filtering and formatting of the change records.
/* global Papa */

const DATA_DIR = 'data/';
export const PLAN_DIR = 'plan_pdf/';         // gazette plans (pelan warta): <plan>.<state>.pdf
export const GAZETTE_DIR = 'gazettes_pdf/';  // gazettes: <state>.<year>.<number>.pdf

export async function loadChanges() {
  const text = await fetchText(DATA_DIR + 'master_data.csv');
  const parsed = Papa.parse(text.replace(/^﻿/, ''), { header: true, skipEmptyLines: true });
  return parsed.data
    .filter((r) => r.change_id)
    .map((r) => ({
      changeId: r.change_id,
      date: toIsoDate(r.date_gazette),    // normalised to ISO yyyy-mm-dd
      reserve: (r.forest_reserve || '').trim(),
      effect: r.change_effect,            // Add | Remove
      ha: Number(r.change_ha),
      plan: (r.plan || '').trim(),
      gazetteNum: (r.gazette_num || '').trim(),
      state: (r.state || '').trim(),
      daerah: r.daerah,
      mukim: r.mukim,
      notes: (r.notes || '').trim(),
    }));
}

export async function loadGeoJSON(name) {
  const res = await fetch(DATA_DIR + name);
  if (!res.ok) throw new Error(`Could not load ${name} (${res.status})`);
  return res.json();
}

// Lists of the PDFs that exist, so the table only links to files that are there.
// plan_pdfs.json: ["PW 5580", ...]   gazette_pdfs.json: ["Pahang.2022.1", ...]
export async function loadPdfList(name) {
  const res = await fetch(DATA_DIR + name);
  if (!res.ok) return new Set();
  return new Set(await res.json());
}

// Accepts yyyy-mm-dd (as exported by GIS tools) or D/M/YYYY and DD/MM/YYYY
// (as saved by Excel with a Malaysian/UK locale). Returns yyyy-mm-dd, or '' if unreadable.
export function toIsoDate(value) {
  const s = String(value || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  console.warn('Unreadable date in master_data.csv:', value);
  return '';
}

async function fetchText(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
  return res.text();
}

// filters: { state, reserve, start, end }  (reserve '' = all; start, end = 'yyyy-mm-dd' or '')
// One key for a reserve name, so spellings that differ only in small ways still match
// between master_data.csv and the reserves map layer: capitals, extra spaces,
// "Sg." for "Sungai", and "Hulu" for "Ulu".
export function reserveKey(name) {
  return String(name ?? '')
    .toLowerCase()
    .replace(/\bsg\.?\s*/g, 'sungai ')
    .replace(/\bhulu\b/g, 'ulu')
    .replace(/\s+/g, ' ')
    .trim();
}

export function filterChanges(rows, { state, reserve, start, end }) {
  const want = reserveKey(reserve);
  return rows
    .filter((r) => !state || r.state === state)
    .filter((r) => !want || reserveKey(r.reserve) === want)
    .filter((r) => !start || r.date >= start)
    .filter((r) => !end || r.date <= end)
    .sort((a, b) => b.date.localeCompare(a.date) || a.reserve.localeCompare(b.reserve));
}

export const sumHa = (rows) => rows.reduce((s, r) => s + r.ha, 0);

export const unique = (rows, key) =>
  [...new Set(rows.map((r) => r[key]).filter(Boolean))].sort((a, b) => a.localeCompare(b));

// yyyy-mm-dd -> DD/MM/YYYY
export function formatDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

const haFmt = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function formatHa(n, { sign = true } = {}) {
  const s = haFmt.format(Math.abs(n));
  if (!sign || n === 0) return n < 0 ? `−${s}` : s;
  return n > 0 ? `+${s}` : `−${s}`;
}

export const planKey = (r) => r.plan;
export const planUrl = (r) => `${PLAN_DIR}${r.plan.replace(/\s+/g, '.')}.${r.state}.pdf`;

// Gazette numbers restart each year, so the year comes from the gazette date.
export const gazetteKey = (r) => `${r.state}.${r.date.slice(0, 4)}.${r.gazetteNum}`;
export const gazetteUrl = (r) => `${GAZETTE_DIR}${gazetteKey(r)}.pdf`;

// "654", "654.0" and "654.00" are the same change (Excel and GIS tools format ids differently).
export const changeKey = (id) => String(Number(id));
