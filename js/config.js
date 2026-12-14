// Settings to change when the dataset is updated.

// Date of the most recent gazette included in master_data.csv (YYYY-MM-DD).
// Shown as the fixed end date in SELECTION; changes after this date are not shown.
export const last_updated_date = '2026-12-09';

// Basemap: Law Yao Hua's Mapbox Studio style.
// The token is a public (pk.) token restricted to the site's URLs in the Mapbox account,
// so it is safe to keep here. Add any new address (e.g. http://localhost:8000) to the
// token's URL restrictions in Mapbox, or the basemap stays blank there.
export const MAPBOX_TRACKER_BASEMAP_TOKEN =
  'pk.eyJ1IjoieWhscmVwb3J0ZXIiLCJhIjoiY21rdDB5MWZyMW5sdTNmb2ZzejdneWRsbyJ9.yMkXycg47C2hQG20mqKoAw';
export const MAPBOX_TRACKER_BASEMAP_STYLE_URL =
  'https://api.mapbox.com/styles/v1/yhlreporter/cmkn2sb5b00a701qm8uo8aiol/tiles/256/{z}/{x}/{y}@2x?access_token=' +
  MAPBOX_TRACKER_BASEMAP_TOKEN;
