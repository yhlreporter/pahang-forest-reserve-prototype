# UPDATE_ToDo: data update script (not built yet)

Goal: one command that updates the website after you change the CSV, the GeoJSON files
or the PDFs. Run it, read its report, preview the site, then publish.

Status: **planned, not started** (13/12/2026).

---

## 1. What the site reads today

| Site file | Comes from | How it gets there now |
| --- | --- | --- |
| `data/master_data.csv` | Your master CSV | Copied by hand |
| `data/pahang_2022-2026.geojson` | `pahang_2022-2026.geojson` | Copied, coordinates rounded to 5 decimals (about 1 m) |
| `data/hsk_jpsm_pahang.geojson` | `hsk_jpsm_pahang.geojson` (4.3 MB) | Simplified to about 30% of the points (0.6 MB) with mapshaper |
| `data/plan_pdfs.json` | Files in `plan_pdf/` | List typed by hand |
| `data/gazette_pdfs.json` | Files in `gazettes_pdf/` | List typed by hand |

File naming the site relies on:

- Plan PDFs: `plan_pdf/<plan with . for space>.<state>.pdf`, e.g. `PW.5580.Pahang.pdf` for plan `PW 5580`
- Gazette PDFs: `gazettes_pdf/<state>.<year>.<gazette_num>.pdf`, e.g. `Pahang.2022.1.pdf`.
  The year is the year of `date_gazette`.
- Polygons are matched to CSV rows by `change_id` (`654`, `654.0` and `654.00` all count as the same).
- The map popups and the table read everything from the CSV. The changes GeoJSON only supplies the shapes.

## 2. What the script should do

- [ ] **Copy the CSV** into `data/master_data.csv`.
- [ ] **Copy the changes GeoJSON** into `data/`, rounding coordinates to 5 decimals.
- [ ] **Simplify the reserves GeoJSON** into `data/` (mapshaper, keep 30%, keep small shapes).
- [ ] **Rebuild `plan_pdfs.json`** from the files in `plan_pdf/`.
- [ ] **Rebuild `gazette_pdfs.json`** from the files in `gazettes_pdf/`.
- [ ] **Update `last_updated_date`** in `js/config.js`, or warn when the latest `date_gazette` in the CSV is later than it (changes after that date are hidden).
- [ ] **Print a report** of everything below, and stop with a clear message if there are errors.

## 3. Checks the script should run

Errors (stop):

- [ ] Required CSV columns are present: `change_id, date_gazette, forest_reserve, change_effect, change_ha, plan, gazette_num, state`.
- [ ] Every `date_gazette` can be read, as either `YYYY-MM-DD` or `D/M/YYYY` (Excel changes the format when it saves).
- [ ] Every `change_ha` is a number.
- [ ] No duplicate `change_id` in the CSV or in the GeoJSON.

Warnings (report, carry on):

- [ ] `change_effect` agrees with the sign of `change_ha` (Add is positive, Remove is negative). This would have caught the Bukit Tinggi row 133 mistake.
- [ ] Every CSV row has a polygon, and every polygon has a CSV row.
- [ ] Every row has a plan PDF and a gazette PDF.
- [ ] PDFs in the folders that no row uses (possible typo in a file name).
- [ ] Reserve names that look like near-duplicates, e.g. "Lesong" and "Lesung", or a trailing space.
- [ ] Dates outside the range the site describes (currently 2022 to 2026). The landing text may need updating.

Summary to print:

- [ ] Number of changes, how many added or removed, the net hectares, and the earliest and latest dates.
- [ ] What changed since the last run: rows added, removed or edited.

## 4. Decisions to make before building

- [ ] **Language:** Python (needs Python only) or Node.js (mapshaper runs on Node natively). Recommendation: Node, so the simplify step needs no extra install.
- [ ] **Where the originals live:** keep editing the files in the folder root and let the script copy them into `data/`, or edit `data/` directly. Recommendation: keep the originals in the root as now. You might also move them into a `source/` folder so they are not published.
- [ ] **How to run it:** a double-click file such as `update.bat` on Windows, a terminal command, or a GitHub Action that runs on every push.
- [ ] **Landing text and years:** should the script also update "2022–2026" on the page from the dates in the CSV?

## 5. Until the script exists: manual update steps

1. Save the new `master_data.csv` into `data/` (either date format is fine).
2. If the change polygons changed, copy `pahang_2022-2026.geojson` into `data/`.
3. If the reserve boundaries changed, ask Claude to simplify `hsk_jpsm_pahang.geojson` into `data/`.
4. For each new PDF, add its name to `data/plan_pdfs.json` (e.g. `"PW 5920"`) or
   `data/gazette_pdfs.json` (e.g. `"Pahang.2026.2300"`).
5. Change `last_updated_date` in `js/config.js` to the date of the newest gazette (format `YYYY-MM-DD`).
6. Preview with `python -m http.server 8000`, then press Ctrl+F5 in the browser.
