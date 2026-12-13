# Fate of Our Forest: Pahang forest reserve changes, 2022–2026 (prototype)

A static website that lets readers explore gazetted additions to and removals from
forest reserves in Pahang, Malaysia, between 2022 and 2026, on a map and in a table.

This is a prototype. The complete product will cover Peninsular Malaysia from 2002 to 2026.

## Data

| File | Contents |
| --- | --- |
| `data/master_data.csv` | One row per gazetted change (date, reserve, hectares, gazette number, plan, district, notes) |
| `data/pahang_2022-2026.geojson` | Polygon of every change in `master_data.csv`, matched by `change_id` |
| `data/hsk_jpsm_pahang.geojson` | Forest reserve boundaries in Pahang as of 2022 (simplified to about 30% of vertices for fast loading) |
| `data/plan_pdfs.json` | Plans that have a PDF in `plan_pdf/`, used to link the Plan column |
| `data/gazette_pdfs.json` | Gazettes that have a PDF in `gazettes_pdf/`, used to link the Gazette number column |
| `plan_pdf/` | Gazette plans (pelan warta), named `<plan>.<state>.pdf`, e.g. `PW.5580.Pahang.pdf` |
| `gazettes_pdf/` | Gazettes, named `<state>.<year>.<number>.pdf`, e.g. `Pahang.2022.1.pdf`. The year is taken from `date_gazette`. |

When you add PDFs, add their names to `plan_pdfs.json` or `gazette_pdfs.json` too, otherwise the table shows the number without a link.

Units: area in hectares, length in kilometres, dates as DD/MM/YYYY.

Sources: state government gazettes and JUPEM pelan warta, digitised and analysed by Law Yao Hua.

## Preview locally

Browsers will not load the data files from a page opened by double-clicking, so run a small
web server in this folder and open the address it prints:

```
python -m http.server 8000
```

Then visit http://localhost:8000

## Code

| File | Role |
| --- | --- |
| `index.html` | Landing and main section markup |
| `css/style.css` | Palette, layout, table and landing styles |
| `js/main.js` | Loads the data and starts each part |
| `js/data.js` | CSV and GeoJSON loading, filtering, number and date formatting |
| `js/landing.js` | CLICK ME fade |
| `js/map.js` | Leaflet map, layers, legend and popups |
| `js/selection.js` | Inputs, SHOW ME, net change and result table |
| `js/chart.js` | Placeholder for charts |
| `js/events.js` | Small event hub for linking map, selection and charts later |
| `vendor/` | Leaflet 1.9.4 and Papa Parse 5 (both open source; licences included) |

## Publish on GitHub Pages

Push this folder to a GitHub repository, then in the repository go to
Settings > Pages, choose "Deploy from a branch", pick `main` and `/ (root)`, and save.

© Law Yao Hua. Basemap © OpenStreetMap contributors.
