import type {
  PlaceKmPostRowRecord,
  RouteCoverageKmPostRowRecord,
  RouteCoveragePlaceRowRecord,
  RouteCoverageRowRecord,
  RouteType,
  TerminalRowRecord,
} from '../data/schema';

/** Pure derivations for Terminal → Places → KM Posts + route coverages. */

export function routeTypeLabel(type: RouteType): string {
  if (type === 'INNER_CITIES') return 'Inner Cities';
  if (type === 'EXPRESS') return 'Express';
  return 'Point-to-Point';
}

/** The composed stop name's first half — the title every coverage row prints. */
export function coverageTitle(name: string): string {
  const i = name.indexOf(',');
  return i === -1 ? name.trim() : name.slice(0, i).trim();
}

/** The row's second line: source municipality, primary KM, and post count. */
export function coveragePlaceValue(
  place: TerminalRowRecord,
  municipalityName: string,
  postCount: number,
  formatKm: (milliKm: number) => string,
): string {
  const muni =
    municipalityName ||
    (place.name.includes(',') ? place.name.slice(place.name.indexOf(',') + 1).trim() : '') ||
    place.name.trim() ||
    'Not linked';
  return `${muni} · ${formatKm(place.km_marker)} · ${postCount} KM ${postCount === 1 ? 'post' : 'posts'}`;
}

/** The route row's second line: type, endpoints, and covered-stop count. */
export function coverageRouteValue(
  route: RouteCoverageRowRecord,
  originName: string,
  destinationName: string,
  stopCount: number,
): string {
  return `${routeTypeLabel(route.route_type)} · ${originName} → ${destinationName} · ${stopCount} ${stopCount === 1 ? 'stop' : 'stops'}`;
}

/** What the strip's two facts say in the chrome, on every tab. */
export function coverageChromeSubtitle(placeCount: number, routeCount: number): string {
  return `${placeCount} ${placeCount === 1 ? 'place' : 'places'} · ${routeCount} ${routeCount === 1 ? 'route' : 'routes'}`;
}

/** The add pill's announcement, pluralised from the collection's own size. */
export function coverageCountAnnouncement(
  shown: number,
  total: number,
  noun: 'place' | 'route coverage',
): string {
  const many = noun === 'place' ? 'places' : 'route coverages';
  return `${shown} of ${total} ${total === 1 ? noun : many} shown`;
}

export type CoverageEmptyState = {
  kind: 'query' | 'filtered' | 'empty';
  title: string;
  body: string;
  action: 'clearQuery' | 'clearFilter' | null;
  actionLabel: string | null;
};

/** Three causes, three shapes — the same order as the sibling registries. */
export function coverageEmptyState(input: {
  hasQuery: boolean;
  status: 'ALL' | 'ACTIVE' | 'INACTIVE';
  noun: 'places' | 'routes';
}): CoverageEmptyState {
  if (input.hasQuery) {
    return {
      kind: 'query',
      title: 'NO MATCH',
      body: `No ${input.noun} match that search.`,
      action: 'clearQuery',
      actionLabel: 'Clear the search',
    };
  }
  if (input.status !== 'ALL') {
    return {
      kind: 'filtered',
      title: 'FILTERED OUT',
      body: `No ${input.noun} are ${input.status}. They are still saved.`,
      action: 'clearFilter',
      actionLabel: 'Clear the filter',
    };
  }
  return {
    kind: 'empty',
    title: 'NOTHING HERE YET',
    body:
      input.noun === 'places'
        ? 'Add a place, then register its KM posts.'
        : 'Add a route coverage to group the places a trip serves.',
    action: null,
    actionLabel: null,
  };
}

export function placesForTerminal(
  places: TerminalRowRecord[],
  terminalId: number | null,
): TerminalRowRecord[] {
  if (terminalId === null) return places.filter((p) => (p.parent_terminal_id ?? null) === null);
  return places.filter((p) => (p.parent_terminal_id ?? null) === terminalId);
}

export function placeCountByTerminal(places: TerminalRowRecord[]): Record<number, number> {
  const out: Record<number, number> = {};
  for (const p of places) {
    if (p.parent_terminal_id == null) continue;
    out[p.parent_terminal_id] = (out[p.parent_terminal_id] ?? 0) + 1;
  }
  return out;
}

export function postsForPlace(
  posts: PlaceKmPostRowRecord[],
  placeId: number,
): PlaceKmPostRowRecord[] {
  return posts
    .filter((p) => p.place_id === placeId)
    .sort((a, b) => b.is_primary - a.is_primary || a.km_marker - b.km_marker || a.id - b.id);
}

export function primaryPost(
  posts: PlaceKmPostRowRecord[],
  placeId: number,
): PlaceKmPostRowRecord | null {
  return posts.find((p) => p.place_id === placeId && p.is_primary === 1 && p.is_active === 1) ?? null;
}

export function routesForTerminalPair(
  routes: RouteCoverageRowRecord[],
  originId: number,
  destinationId: number,
): RouteCoverageRowRecord[] {
  return routes.filter(
    (r) =>
      (r.origin_terminal_id === originId && r.destination_terminal_id === destinationId) ||
      (r.origin_terminal_id === destinationId && r.destination_terminal_id === originId),
  );
}

export function coverageTypeBadges(
  postId: number,
  routes: RouteCoverageRowRecord[],
  links: RouteCoverageKmPostRowRecord[],
): RouteType[] {
  const routeIds = new Set(links.filter((l) => l.km_post_id === postId).map((l) => l.route_coverage_id));
  const types: RouteType[] = [];
  for (const r of routes) if (routeIds.has(r.id) && !types.includes(r.route_type)) types.push(r.route_type);
  return types;
}

export type CoveredStop = {
  place: TerminalRowRecord | null;
  post: PlaceKmPostRowRecord | null;
};

export function coveredStopsInOrder(input: {
  coverageId: number;
  places: TerminalRowRecord[];
  posts: PlaceKmPostRowRecord[];
  placeLinks: RouteCoveragePlaceRowRecord[];
  postLinks: RouteCoverageKmPostRowRecord[];
}): CoveredStop[] {
  const placeById = new Map(input.places.map((p) => [p.id, p]));
  const postById = new Map(input.posts.map((p) => [p.id, p]));
  const myPosts = input.postLinks
    .filter((l) => l.route_coverage_id === input.coverageId)
    .sort((a, b) => a.sort_order - b.sort_order || a.km_post_id - b.km_post_id);
  if (myPosts.length > 0) {
    return myPosts.map((l) => {
      const post = postById.get(l.km_post_id) ?? null;
      return { place: post ? placeById.get(post.place_id) ?? null : null, post };
    });
  }
  return input.placeLinks
    .filter((l) => l.route_coverage_id === input.coverageId)
    .sort((a, b) => a.sort_order - b.sort_order || a.place_id - b.place_id)
    .map((l) => ({ place: placeById.get(l.place_id) ?? null, post: primaryPost(input.posts, l.place_id) }));
}

export function searchPlaces(
  places: TerminalRowRecord[],
  query: string,
  municipalitiesById: Record<number, string>,
): TerminalRowRecord[] {
  const q = query.trim().toLowerCase();
  if (q === '') return places;
  return places.filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      (municipalitiesById[p.municipality_id ?? -1]?.toLowerCase().includes(q) ?? false),
  );
}
