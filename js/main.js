// Entry point: load the data, then start each part of the page.
import { loadChanges, loadGeoJSON, loadPdfList } from './data.js';
import { initLanding } from './landing.js';
import { initMap } from './map.js';
import { initSelection } from './selection.js';
import { initChart } from './chart.js';

let mapApi = null;

initLanding({
  // Leaflet needs to measure the map box once it is visible.
  onEnter: () => setTimeout(() => mapApi && mapApi.map.invalidateSize(), 650),
});

(async function start() {
  try {
    const [changes, reserves, changeShapes, planPdfs, gazettePdfs] = await Promise.all([
      loadChanges(),
      loadGeoJSON('hsk_jpsm_pahang.geojson'),
      loadGeoJSON('pahang_2022-2026.geojson'),
      loadPdfList('plan_pdfs.json'),
      loadPdfList('gazette_pdfs.json'),
    ]);
    mapApi = initMap({ reserves, changes: changeShapes, records: changes, planPdfs, gazettePdfs });
    initChart({ changes }); // before selection, so it hears the first results
    initSelection({ changes, reserves, planPdfs, gazettePdfs });
  } catch (err) {
    console.error(err);
    document.getElementById('result-summary').textContent =
      'Sorry, the data could not be loaded. If you opened this file directly, run a local web server instead (see README).';
  }
})();
