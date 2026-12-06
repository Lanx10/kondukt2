/**
 * The store's schema version, its bootstrap DDL, and the statements that bring
 * an older database up to it.
 *
 * Pure — no `expo-sqlite`, no React — for one reason: this is where the store
 * went wrong, and a pure module is the only version of it plain `tsx` can test
 * against a real SQLite engine (`storeSchema.test.ts` runs the statements
 * below on a genuine database).
 *
 * ── The defect this file exists to make impossible ─────────────────────────
 * The bootstrap used to create `trips` **with** `uses_sctex`, then stamp the
 * fresh database `v4` — the version *before* that column — in a literal
 * written at the end of the seed. The next launch read `v4` and applied the
 * `v5` step, an `ALTER TABLE trips ADD COLUMN uses_sctex` against a table that
 * already had it. SQLite rejects a duplicate column, the seed threw, and
 * because `openDatabase` caches its promise the rejection was shared by every
 * later caller: **the whole app failed to read any record from its second
 * launch onward**, which on a device looks exactly like losing every trip.
 *
 * Two rules close it, and both are structural rather than a corrected literal:
 *
 *  1. `SEEDED_VERSION` is the single version literal, and the fresh seed
 *     writes THIS constant — a database can no longer be stamped behind the
 *     schema it was just built with.
 *  2. Every migration step is **idempotent against the live schema**: it reads
 *     the table's actual columns and emits an `ALTER` only for a column that is
 *     genuinely missing. A device already stamped `v4` — every install of the
 *     broken build — now heals instead of aborting, and a re-run can never
 *     duplicate.
 */

/** The version a database carries once it matches the schema below exactly. */
export const SEEDED_VERSION = 'v7';

/**
 * The tables, in creation order: `municipalities` before `terminals`, because
 * the terminal row's link references it.
 *
 * These are the same bytes the first launch runs and the same bytes a rebuilt
 * database is recreated from, so there is exactly one definition of the schema
 * in the app.
 */
export const TRIPS_TABLE_SQL = `CREATE TABLE IF NOT EXISTS trips (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trip_number TEXT NOT NULL,
  origin_location_snapshot TEXT NOT NULL,
  destination_location_snapshot TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  distance_km_milli INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'COMPLETED')),
  uses_sctex INTEGER NOT NULL DEFAULT 0,
  route_coverage_id INTEGER REFERENCES route_coverages(id),
  route_name_snapshot TEXT,
  route_type_snapshot TEXT
)`;

export const PASSENGER_TRANSACTIONS_TABLE_SQL = `CREATE TABLE IF NOT EXISTS passenger_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trip_id INTEGER NOT NULL REFERENCES trips(id),
  created_at INTEGER NOT NULL,
  origin_location_snapshot TEXT NOT NULL,
  destination_location_snapshot TEXT NOT NULL,
  passenger_type TEXT NOT NULL
    CHECK (passenger_type IN ('REGULAR', 'STUDENT', 'SENIOR_CITIZEN', 'PWD')),
  passenger_quantity INTEGER NOT NULL,
  final_fare_per_passenger INTEGER NOT NULL,
  total_fare INTEGER NOT NULL
)`;

export const PASSENGER_TRANSACTIONS_INDEX_SQL = `CREATE INDEX IF NOT EXISTS idx_transactions_trip
  ON passenger_transactions (trip_id, created_at DESC, id DESC)`;

export const META_TABLE_SQL = `CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
)`;

export const MUNICIPALITIES_TABLE_SQL = `CREATE TABLE IF NOT EXISTS municipalities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  province TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1
)`;

export const TERMINALS_TABLE_SQL = `CREATE TABLE IF NOT EXISTS terminals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  km_marker INTEGER NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  municipality_id INTEGER REFERENCES municipalities(id),
  kind TEXT NOT NULL DEFAULT 'BARANGAY',
  parent_terminal_id INTEGER REFERENCES terminals(id)
)`;

export const PLACE_KM_POSTS_TABLE_SQL = `CREATE TABLE IF NOT EXISTS place_km_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  place_id INTEGER NOT NULL REFERENCES terminals(id),
  label TEXT NOT NULL,
  km_marker INTEGER NOT NULL CHECK (km_marker >= 0),
  is_active INTEGER NOT NULL DEFAULT 1,
  is_primary INTEGER NOT NULL DEFAULT 0
)`;
export const PLACE_KM_POSTS_INDEX_SQL = `CREATE UNIQUE INDEX IF NOT EXISTS idx_place_km_posts_one_primary
  ON place_km_posts (place_id) WHERE is_primary = 1 AND is_active = 1`;

export const ROUTE_COVERAGES_TABLE_SQL = `CREATE TABLE IF NOT EXISTS route_coverages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  route_type TEXT NOT NULL CHECK (route_type IN ('INNER_CITIES','EXPRESS','POINT_TO_POINT')),
  origin_terminal_id INTEGER NOT NULL REFERENCES terminals(id),
  destination_terminal_id INTEGER NOT NULL REFERENCES terminals(id),
  is_active INTEGER NOT NULL DEFAULT 1
)`;
export const ROUTE_COVERAGE_PLACES_TABLE_SQL = `CREATE TABLE IF NOT EXISTS route_coverage_places (
  route_coverage_id INTEGER NOT NULL REFERENCES route_coverages(id),
  place_id INTEGER NOT NULL REFERENCES terminals(id),
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (route_coverage_id, place_id)
)`;
export const ROUTE_COVERAGE_PLACES_INDEX_SQL = `CREATE INDEX IF NOT EXISTS idx_route_coverage_places_place
  ON route_coverage_places (place_id, route_coverage_id)`;
export const ROUTE_COVERAGE_KM_POSTS_TABLE_SQL = `CREATE TABLE IF NOT EXISTS route_coverage_km_posts (
  route_coverage_id INTEGER NOT NULL REFERENCES route_coverages(id),
  km_post_id INTEGER NOT NULL REFERENCES place_km_posts(id),
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (route_coverage_id, km_post_id)
)`;
export const ROUTE_COVERAGE_KM_POSTS_INDEX_SQL = `CREATE INDEX IF NOT EXISTS idx_route_coverage_km_posts_post
  ON route_coverage_km_posts (km_post_id, route_coverage_id)`;

/**
 * The fare configuration tables.
 *
 * They belong to `fareStore`'s read/write path, and the DDL lives here for the
 * same reason the tables above do: the *seed* writes a configuration row, so
 * the schema that row needs has to exist before the first fare read — and two
 * copies of the same `CREATE TABLE` is how this store drifted in the first
 * place. `fareStore` still owns the additive column migration for devices that
 * installed before the express-way columns existed.
 */
export const FARE_CONFIGURATION_TABLE_SQL = `CREATE TABLE IF NOT EXISTS fare_configuration (
  id INTEGER PRIMARY KEY,
  minimum_fare INTEGER NOT NULL,
  minimum_distance_milli INTEGER NOT NULL,
  rate_per_km INTEGER NOT NULL,
  deluxe_rate_per_km INTEGER NOT NULL,
  special_rate_per_km INTEGER NOT NULL,
  deluxe_discount_bp INTEGER NOT NULL,
  sctex_discount_bp INTEGER NOT NULL,
  express_rate_per_km INTEGER NOT NULL DEFAULT 0,
  express_deluxe_rate_per_km INTEGER NOT NULL DEFAULT 0,
  special_express_rate_per_km INTEGER NOT NULL DEFAULT 0,
  special_deluxe_rate_per_km INTEGER NOT NULL DEFAULT 0,
  special_express_deluxe_rate_per_km INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
)`;

export const SCTEX_CONFIGURATION_TABLE_SQL = `CREATE TABLE IF NOT EXISTS sctex_fare_configuration (
  id INTEGER PRIMARY KEY,
  km_adjustment_milli INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
)`;

/** Every statement the first launch runs, in order, as one SQL string. */
export const BOOTSTRAP_SQL = [
  ROUTE_COVERAGES_TABLE_SQL,
  TRIPS_TABLE_SQL,
  PASSENGER_TRANSACTIONS_TABLE_SQL,
  PASSENGER_TRANSACTIONS_INDEX_SQL,
  META_TABLE_SQL,
  MUNICIPALITIES_TABLE_SQL,
  TERMINALS_TABLE_SQL,
  PLACE_KM_POSTS_TABLE_SQL,
  PLACE_KM_POSTS_INDEX_SQL,
  ROUTE_COVERAGE_PLACES_TABLE_SQL,
  ROUTE_COVERAGE_PLACES_INDEX_SQL,
  ROUTE_COVERAGE_KM_POSTS_TABLE_SQL,
  ROUTE_COVERAGE_KM_POSTS_INDEX_SQL,
  FARE_CONFIGURATION_TABLE_SQL,
  SCTEX_CONFIGURATION_TABLE_SQL,
].join(';\n');

/** The tables a rebuild-from-scratch drops before recreating them. */
export const REBUILT_TABLES = [
  'passenger_transactions',
  'route_coverage_km_posts',
  'route_coverage_places',
  'trips',
  'route_coverages',
  'place_km_posts',
  'meta',
  'terminals',
  'municipalities',
] as const;

/**
 * `ALTER TABLE … ADD COLUMN …`, or null when the column is already there.
 *
 * SQLite has no `ADD COLUMN IF NOT EXISTS`, so the presence check is the
 * caller's: the column list comes from `PRAGMA table_info`. An `ALTER` for a
 * column that exists is not a no-op — it is an error that aborts the whole
 * open — which is precisely the failure this guard removes.
 */
export function addColumnStatement(
  table: string,
  column: string,
  definition: string,
  existingColumns: readonly string[],
): string | null {
  if (existingColumns.includes(column)) return null;
  return `ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`;
}

/** Stamps the database as current. Parameter-free so it can be planned purely. */
export function markSeededStatement(version: string = SEEDED_VERSION) {
  return `UPDATE meta SET value = '${version}' WHERE key = 'seeded'`;
}

/** The columns a planner needs, read from the live schema. */
export type SchemaColumns = {
  trips: readonly string[];
  terminals: readonly string[];
  /** Present table names, when the caller can read them. Optional for callers
   * that only plan a column repair; absent means "assume present". */
  tables?: readonly string[];
};

/**
 * The statements that bring an existing database to `SEEDED_VERSION`, or an
 * empty list when it is already there.
 *
 * Only the additive versions are migrated: `v1`/`v2` and an unstamped
 * database are rebuilt by the caller from `BOOTSTRAP_SQL` (no user data has
 * ever shipped under them). Everything returned here is safe to run on a
 * database that is partly migrated already, which is the state every device
 * carrying the broken build is in.
 */
export function upgradeStatements(input: {
  seeded: string | null;
  columns: SchemaColumns;
}): string[] {
  const { seeded, columns } = input;
  const hasTable = (name: string) => !columns.tables || columns.tables.includes(name);
  // The stamp is an optimization, not the truth: a device can be stamped
  // current while a partially applied migration left a column missing (that
  // is exactly the web install that reported "table terminals has no column
  // ..." after the v7 update). Plan from the LIVE columns for a current stamp
  // too — every statement here is CREATE IF NOT EXISTS or guarded ADD COLUMN,
  // so a complete schema still plans an empty list and keeps its data.
  // Unknown versions (including an unstamped browser database from before
  // the stamp existed) still get a repair: the live schema is what matters,
  // and every statement below is guarded. Only unrecognized *stamped*
  // versions are left alone — guessing at their history would be worse.
  if (
    seeded !== null && seeded !== SEEDED_VERSION &&
    seeded !== 'v3' && seeded !== 'v4' && seeded !== 'v5' && seeded !== 'v6'
  ) return [];

  const statements: string[] = [];
  if (seeded === 'v3') {
    // v4: municipalities plus the terminal link column, without touching the
    // trips or ledger tables a device may already carry.
    if (!hasTable('municipalities')) statements.push(MUNICIPALITIES_TABLE_SQL);
    const link = addColumnStatement(
      'terminals',
      'municipality_id',
      'INTEGER REFERENCES municipalities(id)',
      columns.terminals,
    );
    if (link) statements.push(link);
  }
  // v5: `trips.uses_sctex`, the road the trip was started on. DEFAULT 0 is the
  // honest backfill — a trip stored before this column existed ran on the
  // ordinary road, and inventing an adjustment for it would reprice boardings
  // that were already sold.
  const road = addColumnStatement(
    'trips',
    'uses_sctex',
    'INTEGER NOT NULL DEFAULT 0',
    columns.trips,
  );
  if (road) statements.push(road);
  // v6: `terminals.kind`, which of the two registries a stop belongs to — the
  // discriminator that stops Terminal Configuration and Barangay
  // Configuration listing the same rows.
  //
  // The DEFAULT is the one judgement call in the migration, and it is aimed at
  // the only databases that can carry rows without the column: a release
  // install never seeds (the demo dataset is `__DEV__`-gated), so every row
  // such a device already holds was written by Add Barangay. File those as
  // barangays and they stay where the driver left them; file them as
  // terminals and the Barangay Configuration list reads empty, which looks
  // like lost data. A demo database's five seeded stops are written with
  // `kind` explicitly by the seed, and a demo build that still has rows from
  // before the column existed can be reseeded by clearing its data.
  const kind = addColumnStatement(
    'terminals',
    'kind',
    "TEXT NOT NULL DEFAULT 'BARANGAY'",
    columns.terminals,
  );
  if (kind) statements.push(kind);
  // v7: Terminal → Places → KM Posts + named route coverages. Additive only;
  // existing rows keep NULL parent / NULL route link. No backfill of posts or
  // routes — owner creates them through the coverage UI.
  if (!hasTable('route_coverages')) statements.push(ROUTE_COVERAGES_TABLE_SQL);
  const parent = addColumnStatement(
    'terminals',
    'parent_terminal_id',
    'INTEGER REFERENCES terminals(id)',
    columns.terminals,
  );
  if (parent) statements.push(parent);
  for (const col of ['route_coverage_id', 'route_name_snapshot', 'route_type_snapshot'] as const) {
    const def =
      col === 'route_coverage_id' ? 'INTEGER REFERENCES route_coverages(id)' : 'TEXT';
    const stmt = addColumnStatement('trips', col, def, columns.trips);
    if (stmt) statements.push(stmt);
  }
  if (!hasTable('place_km_posts')) {
    statements.push(PLACE_KM_POSTS_TABLE_SQL, PLACE_KM_POSTS_INDEX_SQL);
  }
  if (!hasTable('route_coverage_places')) {
    statements.push(ROUTE_COVERAGE_PLACES_TABLE_SQL, ROUTE_COVERAGE_PLACES_INDEX_SQL);
  }
  if (!hasTable('route_coverage_km_posts')) {
    statements.push(ROUTE_COVERAGE_KM_POSTS_TABLE_SQL, ROUTE_COVERAGE_KM_POSTS_INDEX_SQL);
  }
  // Always restamp a stale version, even when the schema was already current:
  // otherwise every launch replans the same work and the stamp never converges.
  if (statements.length > 0 || seeded !== SEEDED_VERSION) statements.push(markSeededStatement());
  return statements;
}
