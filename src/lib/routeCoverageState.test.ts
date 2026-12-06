/// <reference types="node" />
/** Run: npx tsx src/lib/routeCoverageState.test.ts */
import type { PlaceKmPostRowRecord, RouteCoverageRowRecord, TerminalRowRecord } from '../data/schema';
import {
  coverageChromeSubtitle,
  coverageCountAnnouncement,
  coverageEmptyState,
  coveragePlaceValue,
  coverageRouteValue,
  coverageTitle,
  coverageTypeBadges,
  coveredStopsInOrder,
  placeCountByTerminal,
  placesForTerminal,
  postsForPlace,
  primaryPost,
  routeTypeLabel,
  routesForTerminalPair,
} from './routeCoverageState';

let failures = 0;
function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures++;
  console.log(`${ok ? 'pass' : 'FAIL'}  ${name}${ok ? '' : `\n  expected ${JSON.stringify(expected)}\n  actual   ${JSON.stringify(actual)}`}`);
}

const term = (id: number, name: string, municipalityId: number | null = null, parent: number | null = null): TerminalRowRecord =>
  ({ id, name, km_marker: id * 1000, is_active: 1, municipality_id: municipalityId, kind: municipalityId === null && parent === null ? 'TERMINAL' : 'BARANGAY', parent_terminal_id: parent }) as TerminalRowRecord;
const place = (id: number, parent: number | null, km: number): TerminalRowRecord =>
  ({ id, name: `Place ${id}`, km_marker: km, is_active: 1, municipality_id: 1, kind: 'BARANGAY', parent_terminal_id: parent }) as TerminalRowRecord;
const post = (id: number, placeId: number, km: number, primary: number): PlaceKmPostRowRecord =>
  ({ id, place_id: placeId, label: `P${id}`, km_marker: km, is_active: 1, is_primary: primary });

const terminals = [term(10, 'Sta. Cruz'), term(20, 'Pasay'), term(30, 'Cubao'), term(40, 'Baguio')];
const places = [place(1, 10, 233800), place(2, 10, 232400), place(3, null, 100000), place(4, 20, 5000)];
const posts: PlaceKmPostRowRecord[] = [post(11, 1, 233800, 1), post(12, 1, 232400, 0), post(13, 2, 232400, 1)];

check('labels', [routeTypeLabel('INNER_CITIES'), routeTypeLabel('EXPRESS'), routeTypeLabel('POINT_TO_POINT')], ['Inner Cities', 'Express', 'Point-to-Point']);
check('places for terminal', placesForTerminal(places, 10).map((p) => p.id), [1, 2]);
check('unassigned places', placesForTerminal(places, null).map((p) => p.id), [3]);
check('counts', placeCountByTerminal(places), { 10: 2, 20: 1 });
check('fixture terminals count', terminals.length, 4);
check('posts primary first', postsForPlace(posts, 1).map((p) => p.id), [11, 12]);
check('primary post', primaryPost(posts, 1)?.id, 11);

const routes: RouteCoverageRowRecord[] = [
  { id: 1, name: 'SC-Pasay P2P', route_type: 'POINT_TO_POINT', origin_terminal_id: 10, destination_terminal_id: 20, is_active: 1 },
  { id: 2, name: 'Cubao-Baguio P2P', route_type: 'POINT_TO_POINT', origin_terminal_id: 30, destination_terminal_id: 40, is_active: 1 },
  { id: 3, name: 'SC-Caloocan Inner', route_type: 'INNER_CITIES', origin_terminal_id: 10, destination_terminal_id: 20, is_active: 1 },
];
check('routes for pair either direction', routesForTerminalPair(routes, 20, 10).map((r) => r.id), [1, 3]);
check('badges for covered post', coverageTypeBadges(11, routes, [{ route_coverage_id: 1, km_post_id: 11, sort_order: 0 }]), ['POINT_TO_POINT']);
check(
  'covered stops order',
  coveredStopsInOrder({
    coverageId: 1,
    places,
    posts,
    placeLinks: [{ route_coverage_id: 1, place_id: 1, sort_order: 0 }],
    postLinks: [{ route_coverage_id: 1, km_post_id: 12, sort_order: 1 }, { route_coverage_id: 1, km_post_id: 11, sort_order: 0 }],
  }).map((s) => s.post?.id),
  [11, 12],
);
check('P2P with no posts covered is empty stops', coveredStopsInOrder({ coverageId: 2, places, posts, placeLinks: [], postLinks: [] }).length, 0);

const fmt = (milli: number) => `${(milli / 1000).toFixed(1)} KM`;
check('coverage title cuts the composed name at the first comma', coverageTitle('Bagong, Olongapo'), 'Bagong');
check('coverage title keeps an uncomposed name', coverageTitle('Pasay'), 'Pasay');
check('coverage place value', coveragePlaceValue(place(2, 10, 232400), 'Olongapo', 1, fmt), 'Olongapo · 232.4 KM · 1 KM post');
check('coverage place value falls back to the composed municipality', coveragePlaceValue(place(2, 10, 232400), '', 2, fmt), 'Place 2 · 232.4 KM · 2 KM posts');
check('coverage route value', coverageRouteValue(routes[0]!, 'Sta. Cruz', 'Pasay', 0), 'Point-to-Point · Sta. Cruz → Pasay · 0 stops');
check('coverage count announcement', coverageCountAnnouncement(2, 5, 'place'), '2 of 5 places shown');
check('coverage count announcement singular', coverageCountAnnouncement(1, 1, 'route coverage'), '1 of 1 route coverage shown');
check('coverage chrome subtitle', coverageChromeSubtitle(3, 2), '3 places · 2 routes');
check('coverage empty search', coverageEmptyState({ hasQuery: true, status: 'ALL', noun: 'places' }), {
  kind: 'query', title: 'NO MATCH', body: 'No places match that search.', action: 'clearQuery', actionLabel: 'Clear the search',
});
check('coverage empty filter', coverageEmptyState({ hasQuery: false, status: 'INACTIVE', noun: 'routes' }), {
  kind: 'filtered', title: 'FILTERED OUT', body: 'No routes are INACTIVE. They are still saved.', action: 'clearFilter', actionLabel: 'Clear the filter',
});
check('coverage empty registry', coverageEmptyState({ hasQuery: false, status: 'ALL', noun: 'places' }), {
  kind: 'empty', title: 'NOTHING HERE YET', body: 'Add a place, then register its KM posts.', action: null, actionLabel: null,
});

console.log(failures === 0 ? '\nall passed' : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);

