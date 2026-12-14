// Tiny event hub so the map, selection and chart can talk to each other later.
// Usage: on('results:shown', fn); emit('results:shown', rows);
const handlers = new Map();

export function on(name, fn) {
  if (!handlers.has(name)) handlers.set(name, new Set());
  handlers.get(name).add(fn);
  return () => handlers.get(name).delete(fn);
}

export function emit(name, detail) {
  (handlers.get(name) || []).forEach((fn) => fn(detail));
}

// Event names:
//   'results:shown'     { rows, filters, net, message? }  selection.js after SHOW ME -> chart redraws
//                        (message: shown instead of a chart, e.g. no record of that reserve)
//   'change:select'     { changeId, source }  a change was picked in 'table', 'chart' (scatter) or 'map'
//                        -> map zooms to and outlines it, table highlights its row, scatter rings its dot
//   'change:clear'      { source }            nothing selected any more (map reset, new results)
//   'map:focus-reserve' { name }              map outlines and zooms to every polygon of that reserve
//   'map:reset-request'                       map returns to its default view and clears selection
//   'map:reset'                               map has been reset (by its button or a request)
//   'reserve:search'    { name, state, changeId?, popup? }  any polygon was clicked on the map
//                        -> selection searches for that reserve; for a change polygon, that change is also picked
