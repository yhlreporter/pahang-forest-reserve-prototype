// Leaflet map: Mapbox basemap (Law Yao Hua style), the 2022 reserves and the 2022-2026 changes.
/* global L */
import { emit, on } from './events.js';
import { formatDate, formatHa, toIsoDate, planKey, planUrl, gazetteKey, gazetteUrl, reserveKey } from './data.js';
import { MAPBOX_TRACKER_BASEMAP_STYLE_URL } from './config.js';

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

// changes = change polygons (GeoJSON); records = rows from master_data.csv.
// Popups and colours read from master_data.csv, matched on change_id, so the CSV
// is the single place to correct a change. The GeoJSON only supplies the shape.
export function initMap({ reserves, changes, records = [], planPdfs = new Set(), gazettePdfs = new Set() }) {
  const byId = new Map(records.map((r) => [changeKey(r.changeId), r]));
  const recordFor = (f) => byId.get(changeKey(f.properties.change_id)) || fromProps(f.properties);
  const unmatched = changes.features.filter((f) => !byId.has(changeKey(f.properties.change_id)));
  if (records.length && unmatched.length) {
    console.warn(`${unmatched.length} change polygon(s) have no matching change_id in master_data.csv:`,
      unmatched.map((f) => f.properties.change_id));
  }

  const colours = {
    // Role colours from css/style.css, so a palette change only touches the CSS
    ink: css('--map-ink') || '#0e0a1f',
    added: css('--added') || '#92bda3',
    addedEdge: css('--added-edge') || '#3f7a5a',
    removed: css('--removed') || '#ee4266',
    accent: css('--accent') || '#ffd23f',
    mapselect: css('--map-select') || '#835b05',
  };

  // zoomSnap 0.5 allows half-step zooms (e.g. 7.5); +/- buttons still move one full step.
  const DEFAULT_VIEW = { center: [4.1, 102.1], zoom: 8 };
  const map = L.map('map', { zoomControl: true, minZoom: 5, zoomSnap: 0.5 })
    .setView(DEFAULT_VIEW.center, DEFAULT_VIEW.zoom);
  let selected = []; // polygons outlined in orange: a clicked shape, a selected change, or every polygon of a selected reserve

  L.tileLayer(MAPBOX_TRACKER_BASEMAP_STYLE_URL, {
    maxZoom: 20,
    attribution:
      '&copy; <a href="https://www.mapbox.com/about/maps/">Mapbox</a>' +
      ' &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' +
      ' <strong><a href="https://www.mapbox.com/map-feedback/">Improve this map</a></strong>' +
      ' | Forest reserve data from state gazettes, JUPEM, and JPSM' + ' | &copy; Law Yao Hua',
  }).addTo(map);

  // Changes sit in their own pane so they always draw above the reserves.
  map.createPane('changes');
  map.getPane('changes').style.zIndex = 420;

  const reservesLayer = L.geoJSON(reserves, {
    style: () => ({ color: colours.ink, weight: 1, opacity: 0.8, fillColor: colours.ink, fillOpacity: 0.12 }),
    onEachFeature: (f, layer) => {
      const name = f.properties.reserve;
      const html =
        `<p class="popup__title">${esc(name)}</p>` +
        `<p class="popup__row"><span class="popup__label">Forest reserve Pahang (~2022) boundary</span></p>`;
      layer.popupHtml = html;
      layer.on('click', (e) => {
        // Same as searching for this reserve: SELECTION fills the table and chart,
        // then asks the map to outline and zoom to every part of it.
        emit('reserve:search', { name, state: f.properties.state, popup: { latlng: e.latlng, html } });
      });
      layer.on('mouseover', () => layer.setStyle({ weight: 2.5, color: colours.mapselect }));
      layer.on('mouseout', () => { if (!selected.includes(layer)) reservesLayer.resetStyle(layer); });
    },
  });

  const changesLayer = L.geoJSON(changes, {
    pane: 'changes',
    style: (f) => {
      const removed = recordFor(f).ha < 0;
      // Teal is light, so added polygons get a darker teal edge and a stronger fill to stand out on the basemap
      return removed
        ? { color: colours.removed, weight: 1.5, opacity: 1, fillColor: colours.removed, fillOpacity: 0.6 }
        : { color: colours.addedEdge, weight: 1.5, opacity: 1, fillColor: colours.added, fillOpacity: 0.75 };
    },
    onEachFeature: (f, layer) => {
      const r = recordFor(f);
      const cls = r.ha < 0 ? 'neg' : 'pos';
      const html =
        `<p class="popup__title">${esc(r.reserve)}</p>` +
        row('Change', `<span class="${cls}">${formatHa(r.ha)} ha</span>`) +
        row('Date of change', formatDate(r.date)) +
        row('Gazette number', pdfLink(gazettePdfs.has(gazetteKey(r)), gazetteUrl(r), r.gazetteNum)) +
        row('Plan', pdfLink(planPdfs.has(planKey(r)), planUrl(r), r.plan)) +
        row('Location', esc([r.mukim, r.daerah].filter(Boolean).join(', ')));
      layer.popupHtml = html;
      layer.on('click', (e) => {
        // Same as searching for this change's reserve, with this change picked:
        // SELECTION fills the table and chart and highlights its row; the map outlines
        // every part of the reserve but stays zoomed on the clicked change.
        emit('reserve:search', { name: r.reserve, state: r.state, changeId: r.changeId, popup: { latlng: e.latlng, html } });
      });
      layer.on('mouseover', () => layer.setStyle({ weight: 3, color: colours.mapselect }));
      layer.on('mouseout', () => { if (!selected.includes(layer)) changesLayer.resetStyle(layer); });
    },
  });

  reservesLayer.addTo(map); // loaded at start; changes start switched off

  // Overlays listed top to bottom as in the brief.
  L.control.layers(null, {
    'Gazetted changes 2022–2026': changesLayer,
    'Forest reserves Pahang (~2022)': reservesLayer,
  }, { collapsed: window.matchMedia('(orientation: portrait) and (max-width: 640px)').matches }).addTo(map); // folded into an icon on phones

  addLegend(map, colours);
  L.control.scale({ metric: true, imperial: false }).addTo(map);

  // ---- Zoom to a shape, then open its popup ----
  // Padding keeps the shape clear of the layer control (top right) and legend (bottom right).
  // Room around a zoomed shape for the controls and popup; less on a small (phone) map
  const fitOptions = () => (map.getSize().x < 500
    ? { paddingTopLeft: [50, 50], paddingBottomRight: [20, 60], maxZoom: 16 }
    : { paddingTopLeft: [40, 60], paddingBottomRight: [200, 40], maxZoom: 16 });
  // Keep popups clear of the zoom and reset buttons on the left
  const popup = L.popup({ maxWidth: 320, autoPanPaddingTopLeft: L.point(56, 12) });

  function select(layers) {
    const prev = selected;
    selected = layers || [];
    prev.forEach(restyle);
    selected.forEach((l) => { l.setStyle({ weight: 6, color: colours.mapselect }); l.bringToFront(); });
  }

  function restyle(layer) {
    if (reservesLayer.hasLayer(layer)) reservesLayer.resetStyle(layer);
    else if (changesLayer.hasLayer(layer)) changesLayer.resetStyle(layer);
  }

  function focus(bounds, latlng, html) {
    map.closePopup();
    let opened = false;
    const open = () => {
      if (opened) return;
      opened = true;
      if (html) popup.setLatLng(latlng || bounds.getCenter()).setContent(html).openOn(map);
    };
    map.once('moveend', open);
    map.fitBounds(bounds, fitOptions());
    setTimeout(open, 600); // in case the map was already in place and did not move
  }

  // ---- Linking with SELECTION, the table and the scatter plot (see events.js) ----

  // Outline and zoom to every polygon of a reserve, in both layers.
  // Reserves gazetted after 2022 exist only as change polygons, so the changes layer is switched on for them.
  function focusReserve(name, popup, changeId) {
    const want = reserveKey(name);
    const inReserves = [], inChanges = [];
    reservesLayer.eachLayer((l) => { if (reserveKey(l.feature.properties.reserve) === want) inReserves.push(l); });
    changesLayer.eachLayer((l) => { if (reserveKey(recordFor(l.feature).reserve) === want) inChanges.push(l); });
    const layers = inReserves.concat(inChanges);
    if (!layers.length) return false;
    if (!inReserves.length && !map.hasLayer(changesLayer)) changesLayer.addTo(map);
    const bounds = L.latLngBounds([]);
    layers.forEach((l) => bounds.extend(l.getBounds()));
    select(layers);
    // From a click on a change polygon: zoom to that change, not the whole reserve
    const clicked = changeId != null && inChanges.find((l) => changeKey(l.feature.properties.change_id) === changeKey(changeId));
    if (clicked) clicked.bringToFront();
    focus(clicked ? clicked.getBounds() : bounds, popup?.latlng, popup?.html); // popup: where the map was clicked
    return true;
  }

  // Outline and zoom to one change, switching the changes layer on if needed, and open its popup.
  function focusChange(changeId) {
    let target = null;
    changesLayer.eachLayer((l) => {
      if (changeKey(l.feature.properties.change_id) === changeKey(changeId)) target = l;
    });
    if (!target) return false;
    if (!map.hasLayer(changesLayer)) changesLayer.addTo(map);
    select([target]);
    focus(target.getBounds(), target.getBounds().getCenter(), target.popupHtml);
    return true;
  }

  on('map:focus-reserve', ({ name, popup, changeId }) => focusReserve(name, popup, changeId));
  on('change:select', ({ changeId, source }) => { if (source !== 'map') focusChange(changeId); });
  on('change:clear', ({ source } = {}) => {
    if (source === 'map') return;
    map.closePopup();
    select([]);
  });

  // ---- Reset: back to the default view, nothing selected, no popup ----
  function reset() {
    map.closePopup();
    select([]);
    map.setView(DEFAULT_VIEW.center, DEFAULT_VIEW.zoom);
    emit('change:clear', { source: 'map' });
    emit('map:reset');
  }
  addResetButton(map, reset);
  on('map:reset-request', reset);

  return { map, reservesLayer, changesLayer, focusReserve, focusChange, reset };
}

// "654", "654.0" and "654.00" are the same change.
const changeKey = (id) => String(Number(id));

// Fallback when a polygon has no row in master_data.csv.
const fromProps = (p) => ({
  changeId: p.change_id,
  reserve: p.forest_reserve,
  effect: p.change_effect,
  ha: Number(p.change_ha),
  date: toIsoDate(p.date_gazette),
  gazetteNum: p.gazette_num,
  plan: p.plan,
  state: p.state,
  daerah: p.daerah,
  mukim: p.mukim,
});

// Adds a reset button to the bottom of the +/- zoom bar.
function addResetButton(map, onReset) {
  const bar = map.zoomControl.getContainer();
  const btn = L.DomUtil.create('a', 'leaflet-control-reset', bar);
  btn.href = '#';
  btn.title = 'Reset map';
  btn.setAttribute('role', 'button');
  btn.setAttribute('aria-label', 'Reset map to the default view');
  btn.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M4 3v5h5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  L.DomEvent.disableClickPropagation(btn);
  L.DomEvent.on(btn, 'click', (e) => { L.DomEvent.preventDefault(e); onReset(); });
}

function addLegend(map, colours) {
  const legend = L.control({ position: 'bottomright' });
  legend.onAdd = () => {
    const div = L.DomUtil.create('div', 'map-legend');
    div.innerHTML =
      `<div><span class="map-legend__swatch" style="background:${colours.added};box-shadow:inset 0 0 0 1.5px ${colours.addedEdge}"></span>Added to reserve</div>` +
      `<div><span class="map-legend__swatch" style="background:${colours.removed}"></span>Removed from reserve</div>` +
      `<div><span class="map-legend__swatch" style="background:#d6d3d0;box-shadow:inset 0 0 0 1.5px ${colours.ink}"></span>Forest reserve Pahang (~2022)</div>`;
    return div;
  };
  legend.addTo(map);
}

const pdfLink = (exists, url, text) =>
  exists ? `<a href="${url}" target="_blank" rel="noopener">${esc(text)}</a>` : esc(text);

const row = (label, value) =>
  `<p class="popup__row"><span class="popup__label">${label}:</span> ${value}</p>`;

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
