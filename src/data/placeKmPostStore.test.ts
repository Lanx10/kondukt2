/// <reference types="node" />
/** Run: npx --yes tsx src/data/placeKmPostStore.test.ts */
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import type * as SQLite from 'expo-sqlite';
import { BOOTSTRAP_SQL } from '../lib/storeSchema';
import {
  fetchKmPosts,
  saveKmPost,
  deactivateKmPost,
  saveTerminal,
  saveRouteCoverage,
  fetchRouteCoverages,
  seedIfEmpty,
} from './tripTicketsStore';

function shim(db: DatabaseSync) {
  return {
    execAsync: async (sql: string) => { db.exec(sql); },
    runAsync: async (sql: string, ...params: unknown[]) => {
      const info = db.prepare(sql).run(...(params as never[]));
      return { changes: Number(info.changes), lastInsertRowId: Number(info.lastInsertRowid) };
    },
    getFirstAsync: async <T,>(sql: string, ...params: unknown[]): Promise<T | null> =>
      (db.prepare(sql).get(...(params as never[])) ?? null) as T | null,
    getAllAsync: async <T,>(sql: string, ...params: unknown[]): Promise<T[]> =>
      db.prepare(sql).all(...(params as never[])) as T[],
    withTransactionAsync: async (task: () => Promise<void>) => {
      db.exec('BEGIN');
      try { await task(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  } as unknown as SQLite.SQLiteDatabase;
}

async function main() {
  const db = new DatabaseSync(':memory:');
  db.exec(BOOTSTRAP_SQL);
  const h = shim(db);
  db.exec(`INSERT INTO municipalities (id,name,province,is_active) VALUES (1,'Olongapo City','Zambales',1)`);
  const term = await saveTerminal({ id: null, name: 'Sta. Cruz Terminal', km_marker: 228000, is_active: 1, municipality_id: 1, kind: 'TERMINAL' }, h);
  assert.equal(term.kind, 'saved');
  const term2 = await saveTerminal({ id: null, name: 'Pasay Terminal', km_marker: 314200, is_active: 1, municipality_id: null, kind: 'TERMINAL' }, h);
  assert.equal(term2.kind, 'saved');
  const tid = term.kind === 'saved' ? term.id : 0;
  const tid2 = term2.kind === 'saved' ? term2.id : 0;

  const place = await saveTerminal({ id: null, name: 'Bagong, Olongapo City', km_marker: 232400, is_active: 1, municipality_id: 1, kind: 'BARANGAY', parent_terminal_id: tid }, h);
  assert.equal(place.kind, 'saved', JSON.stringify(place));
  const pid = place.kind === 'saved' ? place.id : 0;

  // same name, different KM allowed (Q4)
  const place2 = await saveTerminal({ id: null, name: 'Bagong, Olongapo City', km_marker: 999000, is_active: 1, municipality_id: 1, kind: 'BARANGAY', parent_terminal_id: tid }, h);
  assert.equal(place2.kind, 'saved', JSON.stringify(place2));
  // same KM, different name refused
  const dup = await saveTerminal({ id: null, name: 'Other, Olongapo City', km_marker: 232400, is_active: 1, municipality_id: 1, kind: 'BARANGAY', parent_terminal_id: tid }, h);
  assert.equal(dup.kind, 'rejected');

  const p1 = await saveKmPost({ id: null, place_id: pid, label: 'Northbound entrance', km_marker: 232400, is_primary: true }, h);
  assert.equal(p1.kind, 'saved', JSON.stringify(p1));
  const p2 = await saveKmPost({ id: null, place_id: pid, label: 'Market stop', km_marker: 233800, is_primary: true }, h);
  assert.equal(p2.kind, 'saved', JSON.stringify(p2));
  let posts = await fetchKmPosts(pid, h);
  assert.equal(posts.filter((r) => r.is_primary === 1).length, 1);
  assert.equal(posts.find((r) => r.is_primary === 1)?.label, 'Market stop');
  const mirrored = db.prepare('SELECT km_marker FROM terminals WHERE id = ?').get(pid) as any;
  assert.equal(mirrored.km_marker, 233800);

  const dupKm = await saveKmPost({ id: null, place_id: pid, label: 'Copy', km_marker: 233800, is_primary: false }, h);
  assert.equal(dupKm.kind, 'rejected');

  const postId2 = p2.kind === 'saved' ? p2.id : 0;
  const deact = await deactivateKmPost(postId2, h);
  assert.equal(deact.kind, 'deactivated', JSON.stringify(deact));
  posts = await fetchKmPosts(pid, h);
  assert.equal(posts.find((r) => r.is_primary === 1)?.label, 'Northbound entrance');
  const last = await deactivateKmPost(posts.find((r) => r.is_active === 1)!.id, h);
  assert.equal(last.kind, 'lastActive');

  const postId1 = p1.kind === 'saved' ? p1.id : 0;
  const route = await saveRouteCoverage(
    { id: null, name: 'Sta. Cruz to Pasay', route_type: 'POINT_TO_POINT', origin_terminal_id: tid, destination_terminal_id: tid2, place_ids: [pid], km_post_ids: [postId1] },
    h,
  );
  assert.equal(route.kind, 'saved', JSON.stringify(route));
  const badRoute = await saveRouteCoverage(
    { id: null, name: 'Bad', route_type: 'EXPRESS', origin_terminal_id: tid, destination_terminal_id: tid2, place_ids: [], km_post_ids: [postId1] },
    h,
  );
  assert.equal(badRoute.kind, 'rejected');
  const routes = await fetchRouteCoverages(h);
  assert.equal(routes.length, 1);
  console.log('\nall passed');
}

/** A browser DB stamped v7 but missing the v7 column must self-repair, no data loss. */
async function stampedButBehindSchema() {
  const db = new DatabaseSync(':memory:');
  db.exec(BOOTSTRAP_SQL);
  db.exec('ALTER TABLE terminals DROP COLUMN parent_terminal_id');
  db.exec('ALTER TABLE trips DROP COLUMN route_coverage_id');
  db.exec(`INSERT INTO terminals (id, name, km_marker, is_active, kind) VALUES (77,'Existing terminal',228000,1,'TERMINAL')`);
  db.exec(`INSERT INTO trips (id, trip_number, origin_location_snapshot, destination_location_snapshot, started_at, distance_km_milli, status, uses_sctex)
           VALUES (55,'#55','from','to',1000,1000,'ACTIVE',0)`);
  db.exec(`INSERT INTO meta (key, value) VALUES ('seeded', 'v7')`);
  await seedIfEmpty(shim(db), { demo: false });
  const cols = db.prepare('PRAGMA table_info(terminals)').all() as { name: string }[];
  assert.ok(cols.some((c) => c.name === 'parent_terminal_id'), 'parent column restored on a stamped-v7 database');
  const tripCols = db.prepare('PRAGMA table_info(trips)').all() as { name: string }[];
  assert.ok(tripCols.some((c) => c.name === 'route_coverage_id'), 'trip route link restored');
  assert.equal((db.prepare('SELECT name FROM terminals WHERE id = 77').get() as any).name, 'Existing terminal', 'existing terminal preserved');
  assert.equal((db.prepare('SELECT trip_number FROM trips WHERE id = 55').get() as any).trip_number, '#55', 'existing trip preserved');
  console.log('\nstamped-behind-schema passed');
}


/** The exact web state: old columns, no seeded stamp, real rows on device. */
async function unstampedOldSchemaWithRows() {
  const db = new DatabaseSync(':memory:');
  db.exec(BOOTSTRAP_SQL);
  db.exec('ALTER TABLE terminals DROP COLUMN parent_terminal_id');
  db.exec('ALTER TABLE trips DROP COLUMN route_coverage_id');
  db.exec(`INSERT INTO terminals (id, name, km_marker, is_active, kind) VALUES (77,'Existing terminal',228000,1,'TERMINAL')`);
  db.exec(`INSERT INTO trips (id, trip_number, origin_location_snapshot, destination_location_snapshot, started_at, distance_km_milli, status, uses_sctex)
           VALUES (55,'#55','from','to',1000,1000,'ACTIVE',0)`);
  // No stamp: the pre-stamp browser database.
  await seedIfEmpty(shim(db), { demo: true });
  const cols = db.prepare('PRAGMA table_info(terminals)').all() as { name: string }[];
  assert.ok(cols.some((c) => c.name === 'parent_terminal_id'), 'unstamped old DB repaired');
  assert.equal((db.prepare('SELECT name FROM terminals WHERE id = 77').get() as any).name, 'Existing terminal', 'rows preserved');
  assert.equal((db.prepare('SELECT COUNT(*) n FROM terminals').get() as any).n, 1, 'no demo reseed over real rows');
  assert.equal((db.prepare("SELECT value FROM meta WHERE key = 'seeded'").get() as any).value, 'v7', 'and stamped current');
  console.log('\nunstamped-old-schema passed');
}
main().then(stampedButBehindSchema).then(unstampedOldSchemaWithRows).catch((e) => { console.error(e); process.exit(1); });
