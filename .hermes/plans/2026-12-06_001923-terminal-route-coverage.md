# Terminal & Route Coverage Configuration — Implementation Plan

**Date:** 2026-12-06 · **Status:** PLAN ONLY — do not implement until approved.

## Goal

Transform the existing **Barangay Configuration** screen (`src/screens/BarangayConfigScreen.tsx`) into **Terminal & Route Coverage Configuration** with two tabs — **Terminals** and **Places & KM Posts** — modelling `Terminal → Places → KM Posts`, reusing the existing stores, editors and transfer flow, with `municipalities` preserved as the place grouping the current app already has.

**Owner clarification (2026-12-06):** each KM post carries its own registered KM like an old Barangay row. Route coverage is also classified by type — **Inner Cities**, **Express**, and **Point-to-Point** — and indicates the possible places with their KM posts, bus stops, and terminals covered by each route.

**Owner answers (2026-12-06, §8 Q6 resolved):** **A — named route coverages.** A route is connected to a bus trip: e.g. Sta. Cruz, Zambales → Pasay starts at the Sta. Cruz terminal and ends at the Pasay terminal, and that route's coverage applies. **B — yes:** the three names are the route-type classification. **C — same rules:** ticket boarding/destination eligibility keeps the current rules (no new route-type restriction on pickers, no ticket-time KM-post selection). See §3A as amended.

**Owner approvals (2026-12-06, §8 Q1–Q5 resolved):** keep `TerminalConfigScreen` (basic need); **no deleting anywhere** — modify the plan so deletion is not offered (see §1 row 5 correction: KM posts deactivate like everything else); pricing calculation unchanged; **same place name allowed, same KM not allowed** (duplicate rule revised in §3 invariant 4); screenshot reference ignored (proceed on current recipes).

**Owner definitions (2026-12-06, §8 Q6):** Inner Cities = traditional-route tag (full A→B coverage, may detour via Bataan/San Fernando en route to Caloocan); Express = cover the whole origin province (e.g. all Zambales), then SCTEX/NLEX; Point-to-Point = direct trip serving no intermediate posts (Cubao → Baguio skips Dau/Dagupan). All three are **user-grouped tags**: the operator groups places/terminals and adds the tag; the app never infers them. Full text in §3A/§8.

---

## 1. Corrections to the brief (facts proven in the code — fix these first)

These are wrong in the task description. They change the design if taken at face value, so they are recorded here and corrected throughout the plan.

| # | Brief says | Code reality | Consequence for this plan |
|---|---|---|---|
| 1 | "Barangay and Municipality models", one Barangay system | **There is no `barangays` table.** Both barangays and terminals are rows of one SQLite table `terminals` (`src/lib/storeSchema.ts:83`), discriminated by `kind TEXT NOT NULL DEFAULT 'BARANGAY'` (`'TERMINAL' \| 'BARANGAY'`, `src/data/schema.ts:29`). Two screens read half each: `TerminalConfigScreen` reads `fetchAllTerminals('TERMINAL')`, `BarangayConfigScreen` reads `fetchAllTerminals('BARANGAY')`. | "Barangay = Place" is **true**, but it is a *row kind*, not a model. The redesign is a relationship change on this one table plus one new child table. No second registry may be created. |
| 2 | "Barangay Configuration page" is THE page to transform | A sibling **Terminal Configuration** screen already exists (`src/screens/TerminalConfigScreen.tsx`, 1107 lines) with its own editor (`src/screens/TerminalEditorScreen.tsx`) and state module (`src/lib/terminalConfigState.ts`). Settings lists both cards (`src/screens/SettingsScreen.tsx:84,92`). **Owner decision (Q1): KEEP the Terminal screen — “that is the basic need in the system.”** | The coverage screen **adjoins** it; terminal create/edit stays on the existing `TerminalEditorScreen` reached from both surfaces. Do not build a third editor. The earlier “retire it” recommendation is withdrawn (§5). |
| 3 | "Local storage / offline functionality" | Storage is **expo-sqlite `kondukt.db`** (`src/data/tripTicketsStore.ts`), opening via `getDefaultDatabase()`, with a hand-written in-memory SQL fallback for web (`memoryBackend()`, `tripTicketsStore.ts:74`). There is no `localStorage` for registry data. | Every new SQL statement needs a **memory-backend handler** too, or the web preview silently returns empty. This is spelled out as its own task (T5) — it is the easiest one to forget and the hardest to debug. |
| 4 | "checked in `npm run dev`" | There is no `dev` script. Scripts are `start` (= `expo start`), `android`, `ios`, `web`, `lint` (`package.json:34`). | Commands below use `npm start` / `npm run web` / `npx tsc --noEmit` / `npx expo lint` / per-file `npx --yes tsx <file>`. |
| 5 | `Terminal → Places → KM Posts` with "delete terminals" — and the earlier plan draft hard-deleted KM posts | The app-wide contract is **deactivate, never delete**: `deactivateTerminal` (`tripTicketsStore.ts:856`), `deactivateMunicipality` (refuses while active children exist, `tripTicketsStore.ts:1314`), and import "never DELETES" (`tripTicketsStore.ts:1022`). Trips/tickets store **name snapshots**, not ids. **Owner decision (Q2): NO deleting is going to be made at all — modify the plan to be effective without it.** | **No hard delete anywhere in this change.** KM posts gain `deactivateKmPost` (same guarded shape as `deactivateTerminal`: `UPDATE … SET is_active = 0 WHERE id = ? AND is_active = 1`, `{kind:'deactivated'|'notFound'|'failed'}`); there is **no `deleteKmPost`** — T3 is rewritten accordingly, the §5 confirm copy becomes a deactivate confirm, and invariant 2/7 are restated below. The one exception that already exists in the app and is untouched: the demo-rebuild drop (`REBUILT_TABLES`, dev-only). |
| 6 | Screenshot reference for tab identity | No screenshot was attached to this task. **Owner decision (Q5): ignore.** | Proceed on today's recipes: segmented control, glass control card, status caption, section-head add pill, record sheet and confirm sheet from `BarangayConfigScreen.tsx` (shared with `TerminalConfigScreen.tsx` via `ConfigSearchRow`). |
| 7 | (implicit) a play from the prompt: fares re-price from KM posts | **Fare math reads `terminals.km_marker` and nothing else**: `routeDistanceMilli` (`addTicketFare.ts:437`), `commitBlockReason` (`addTicketFare.ts:408`), `addTripState.ts:38,61,111`, `startTrip`'s transaction (`tripTicketsStore.ts:1424`). Tickets store snapshot names only. | The plan keeps `terminals.km_marker` as the **priced marker**, mirrored from the place's primary KM post. Multi-post pricing at ticket time is a separate feature (Question 3), not part of this change. |
| 8 | (implicit) `HomeScreen.tsx` / `AddTicketScreen.tsx` are normal TSX | They are **Babel-compiled artifacts committed as `.tsx`** — they contain `_reactJsxRuntime.jsx(...)` calls and zero JSX syntax (verified: `grep -l _reactJsxRuntime src/**/*.tsx`). The repo no longer holds their sources. | Any routing change in `HomeScreen.tsx` must be written in that compiled style, byte-for-byte mechanically, or not made. `AddTicketScreen.tsx` (1921 lines, compiled) must **not be touched at all** by this change — which is another reason fares keep reading `terminals.km_marker`. |
| 9 | Route says Inner Cities / Express / Point-to-Point, therefore that type already exists | **No route-type entity exists today.** The only related fields are `trips.uses_sctex` (`src/data/schema.ts:71`) and `AddTripScreen`'s Ordinary/SCTEX road choice (`src/screens/AddTripScreen.tsx:61,100,160,460,470`, calling `measureTrip(..., usesSctex)` in `src/lib/addTripState.ts:91,117`). Trips store origin/destination **name snapshots**; they do not store an ordered stop list. | **Resolved by owner (Q6):** route types are a new classification on **named route coverages linked to trips** (§3A). Not SCTEX. Ticket rules unchanged (owner answer C). |
| 10 | KM post is merely an alternate marker | Owner clarified each KM post holds its own KM registration, like the old Barangay row held `terminals.km_marker`. | `place_km_posts.km_marker` is the authoritative registered KM per labelled post. **Fare-compatible primary mirror remains required** until ticket selection/pricing explicitly supports choosing a post; otherwise existing fares break. See Question 3. |

### Pre-existing defect found while inspecting (fix in passing, T7)

`importStops` duplicate check is **not scoped by `kind`**: it runs `SELECT COUNT(*) … WHERE lower(name) = lower(?)` (`tripTicketsStore.ts:1051`), while `saveTerminal` correctly scopes by kind (`tripTicketsStore.ts:939`). Effect today: importing a terminal whose name matches an existing barangay is refused. The fix is one `AND kind = ?` clause plus `kind` already passed by the caller. This matters more once places gain a parent terminal (see Q4), so it is fixed in this change rather than left to drift.

---

## 2. Current architecture (actual files)

### Data layer — `kondukt.db` (expo-sqlite), owned by `src/lib/storeSchema.ts` + `src/data/tripTicketsStore.ts`

| File | Role |
|---|---|
| `src/lib/storeSchema.ts` | **The schema.** `SEEDED_VERSION = 'v6'` (line 33), `BOOTSTRAP_SQL` (line 128), `upgradeStatements()` (line 187, additive + idempotent against live columns via `addColumnStatement`), `REBUILT_TABLES` (line 140). Every new table/column goes here. |
| `src/data/tripTicketsStore.ts` (1621 lines) | **The data layer.** `openDatabase()` (line 444) → `BOOTSTRAP_SQL` → `seedIfEmpty()` (line 488) runs the migration plan. Registry reads/writes: `fetchAllTerminals(kind?)` (819), `fetchTerminalById` (835), `deactivateTerminal` (856), `saveTerminal` (925, duplicate SELECT scoped by kind), `importStops` (1034), `fetchAllMunicipalities` (1163), `saveMunicipality` (1188), `deactivateMunicipality` (1314). Live repaint via `subscribeToTrips` (1523). `memoryBackend()` (74) mirrors every statement for web. |
| `src/data/schema.ts` | Row types only. `TerminalRowRecord` (line 32), `MunicipalityRowRecord` (47), `TerminalKind` (29). |
| `src/lib/seedData.ts` | Demo dataset (dev/web only — release builds never seed, `tripTicketsStore.ts:46`). 5 seeded stops, all `kind:'TERMINAL'` (line 93). No seeded places. |
| `src/lib/storeSchema.test.ts` | Runs `upgradeStatements` against a **real SQLite engine** under `tsx`. Any schema change must extend it. |

Relevant tables today:

```sql
terminals(id, name TEXT, km_marker INTEGER NOT NULL, is_active INTEGER NOT NULL DEFAULT 1,
          municipality_id INTEGER REFERENCES municipalities(id), kind TEXT NOT NULL DEFAULT 'BARANGAY')
municipalities(id, name TEXT, province TEXT, is_active INTEGER NOT NULL DEFAULT 1)
trips(...), passenger_transactions(...)   -- snapshots by name, never by terminal id
```

### Screens and editors

| File | Role |
|---|---|
| `src/screens/BarangayConfigScreen.tsx` (1553 lines) | **The screen being transformed.** Tabs `BARANGAYS \| MUNICIPALITIES` (line 77), status caption shared by both tabs, municipality scope trigger, record sheet + confirm sheet, `config` transfer import/export via `useConfigTransfer`. Children kept private (`RecordRow`, `RecordSheet`, `ConfirmSheet`, `PickOption`, `InlineEmpty`, `LoadingState`). |
| `src/screens/TerminalConfigScreen.tsx` (1107 lines) | Existing terminal list. **Question:** does it stay, merge, or get retired? See Q1. Its recipes (search, status caption, sheet) are already shared components. |
| `src/screens/BarangayEditor.tsx` (873 lines) | Place create/edit: name + municipality (sheet picker) + KM. Becomes the **Place editor** with an added parent-terminal picker. Uses `validateBarangayEditorFields` / `barangayEditorComposeName` / `barangayEditorHint`. |
| `src/screens/TerminalEditorScreen.tsx` (620 lines) | Terminal create/edit: name + KM, no municipality field. **Reusable as-is** for parent terminals. |
| `src/screens/MunicipalityEditor.tsx` (556 lines) | Municipality create/edit. Kept; reached from the place editor's municipality picker. |
| `src/screens/HomeScreen.tsx` (992 lines, **compiled**) | The router: `open` state + `OpenRoute` union (line 109) + per-route branches. Route keys: `terminal`, `terminalEditor`, `barangay`, `barangayEditor`, `municipalityEditor`. |
| `src/screens/SettingsScreen.tsx` | Module cards: `onOpenTerminal` → 'Terminal Configuration' (line 84), `onOpenBarangay` → 'Barangay Configuration' (line 92). |

### Pure state modules (the codebase's pattern: screens render, modules decide, tests prove)

| File | What to reuse |
|---|---|
| `src/lib/barangayConfigState.ts` (468 lines) | `deriveLocationView`, `filterByStatus`, `scopeMenuItems` / `scopeTriggerLabel`, `locationEmptyState`, `locationCountAnnouncement`, detail pairs. The pattern to follow for the new coverage derivation. |
| `src/lib/terminalConfigState.ts` (255 lines) | `terminalRowValue`, `deriveTerminalView`, `formatMarkerKm`, `terminalNameOf`. |
| `src/lib/terminalEditorState.ts` (569 lines) | `validateBarangayEditorFields`, `validateTerminalEditorFields`, `parseTerminalKm` (KM rule: 1–3 digits, ≤2 decimals, positive, **refuses raw thousandths**), `barangayEditorComposeName`, `convertKmField` (parseScaled + safe-integer wall). KM posts use the same rules — no new parser. |
| `src/lib/addTicketFare.ts` | `commitBlockReason`, `routeDistanceMilli` — **unchanged**. Proves the fare path needs no edit. |
| `src/lib/transferState.ts` (594 lines) | `TRANSFER_FORMAT_VERSION = 1`, `buildBarangayFile` / `buildTerminalFile`, `parseTransferFile`. Exported stop = `{name, municipality, km_marker, is_active}`. PDF is a base64 JSON container (`src/lib/transferPdf.ts:125`) — **extending the doc needs no PDF change**. |
| `src/components/ConfigTransferSheet.tsx` | Shared search row + transfer sheet. Reused unchanged. |
| `src/lib/useConfigTransfer.ts` | The import/export flow hook. Extended, not replaced. |

### Styling discipline (enforced by tests/lint)

- All styles inside `const makeStyles = (theme: KonduktTheme) => StyleSheet.create({...})` + `useThemedStyles(makeStyles)` — module-scope sheets reading theme tokens are a **lint error** (`eslint-rules/no-module-scope-stylesheet.js`) and a tested bug class (`src/lib/noModuleScopeStylesheet.test.ts`).
- Colors from theme tokens only (`theme.palette`, `theme.glass`, `theme.tintedGlass.error|accent`), radius/space/type from `src/theme.ts`. No literals for color.
- Row = `GlassCard` 90px min height; one solid pill = the add action; sheet actions EDIT (ghost) / DEACTIVATE (red glass).

---

## 3. Target data model

```
municipalities ──< terminals(kind='TERMINAL')        -- the parent terminals (route endpoints)
municipalities ──< terminals(kind='BARANGAY')        -- the Places (unchanged rows)
terminals(kind='TERMINAL') ──< terminals(kind='BARANGAY')   -- via parent_terminal_id (NEW)
terminals(kind='BARANGAY') ──< place_km_posts               -- NEW table
```

**Barangay IS the Place entity.** No rename of model or table: a place is a `terminals` row with `kind='BARANGAY'`, keeping its `municipality_id` link, its composed `name` (`"Bagong, Olongapo"`), its `is_active` flag, and its duplicate semantics (scoped, see below). This is what makes fares, the ticket picker, the trip route and transfer files keep working with **zero edits to their code**.

### New schema — version `v7`

```sql
-- terminals gains one nullable self-reference (only set on kind='BARANGAY' rows)
ALTER TABLE terminals ADD COLUMN parent_terminal_id INTEGER REFERENCES terminals(id)

CREATE TABLE IF NOT EXISTS place_km_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  terminal_id INTEGER NOT NULL REFERENCES terminals(id),
  label TEXT NOT NULL,
  km_marker INTEGER NOT NULL,
  is_primary INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1
);
-- exactly one primary per place, enforced by the database
CREATE UNIQUE INDEX IF NOT EXISTS idx_place_km_posts_primary
  ON place_km_posts (terminal_id) WHERE is_primary = 1;
CREATE INDEX IF NOT EXISTS idx_place_km_posts_place
  ON place_km_posts (terminal_id, km_marker, id);
```

Added to `BOOTSTRAP_SQL` (fresh installs) and to `upgradeStatements` for `v6` (existing installs), following the established idempotent pattern: `addColumnStatement` for the column; `CREATE … IF NOT EXISTS` for the table; backfill as a self-guarding `INSERT … SELECT` (safe to re-run):

```sql
INSERT INTO place_km_posts (terminal_id, label, km_marker, is_primary, is_active)
SELECT id, 'Main', km_marker, 1, is_active FROM terminals
WHERE NOT EXISTS (SELECT 1 FROM place_km_posts p WHERE p.terminal_id = terminals.id);
```

`SEEDED_VERSION` becomes `'v7'`; `seedIfEmpty`'s additive branch accepts `'v3' | 'v4' | 'v5' | 'v6'` and logs the same migration banner. `REBUILT_TABLES` gains nothing (it is the demo-rebuild drop list; the new table is created by `BOOTSTRAP_SQL` on rebuild and is empty until backfilled — which the statement above also handles).

### KM-post meaning (owner clarification)

A KM post is **not just a label attached to a place**. Each row owns a registered KM value — exactly the role the old Barangay row's `terminals.km_marker` had. Example:

```text
Place: Bagong, Olongapo
  KM post: Northbound entrance — 232.400 KM
  KM post: Market stop        — 233.800 KM
  KM post: Highway junction   — 235.100 KM
```

All three values are real registered distances. During transition, the place's **primary** post also mirrors into `terminals.km_marker` so current ticketing/fare code keeps working unchanged. If the owner later approves ticket-time post selection, that mirror becomes a compatibility fallback rather than the only priced value (Question 3).

### 3A. Route types and route coverage (owner clarification)

#### Current facts

- There is **no route, route_type, route_coverage, or covered-stop table** in the current schema (`src/lib/storeSchema.ts` has `trips`, `passenger_transactions`, `municipalities`, `terminals`, fare configuration).
- A trip currently stores only origin/destination **name snapshots** and `uses_sctex` (`src/data/schema.ts:71`); `measureTrip` uses `usesSctex` only to select ordinary vs expressway fare rate (`src/lib/addTripState.ts:117`).
- Ticket stop eligibility is currently derived from the trip's origin/destination KM range: `tripStopsWithinBounds` / `destinationStopsAfterOrigin` / `stopsForTicketPick` in `src/lib/barangayPickerState.ts:93,139,269`. `AddTicketScreen.tsx:172-173` filters registry rows to `kind === 'BARANGAY'`, then applies that range logic.

Therefore **Inner Cities / Express / Point-to-Point cannot be planned as a simple label on `terminals`** without first deciding what “coverage” means operationally. The three names must not be conflated with Ordinary/SCTEX:

**Owner-defined semantics (Q6, 2026-12-06 — these definitions govern §3A and the T8/T9 derivations):**

- **Inner Cities** = the **traditional route** service tag: the coverage spans the entire A→B route, and the run may follow a longer traditional alignment before reaching the destination. Owner example: a Sta. Cruz bus bound for Caloocan may route via **Bataan** or **San Fernando** first, then on to Caloocan — every place/KM post that traditional alignment passes is covered.
- **Express** = whole-province coverage, then the expressway: e.g. the bus covers **all of Zambales**, then takes **SCTEX** and **NLEX**. Covered posts = the provincial stops served before the expressway entry, plus the endpoints; the expressway stretch itself serves no intermediate posts.
- **Point-to-Point** = a **direct trip** from the origin terminal to the destination terminal that does **not** serve intermediate KM posts. Owner example: **Cubao → Baguio** does not cover (no drop-off at) **Dau** or **Dagupan** places, even though they lie along the way.
- **User-grouped (owner):** “these 3 depends on the users how it group the places and terminals then add the tag of inner, express and P2P.” The app stores the operator's grouping per named route and tags it; it never infers a type or a coverage list from KM order, terminal pairs, or province. Consequences: (a) the same pair of terminals may carry **multiple** named routes of different types (Sta. Cruz → Caloocan Inner Cities via Bataan *and* Sta. Cruz → Caloocan Express via SCTEX); (b) a Point-to-Point route legitimately covers **zero** intermediate posts — empty coverage is data, not an error; (c) route-type badges on terminals/places/posts report the operator's tags only.

| Owner term | Existing app concept | Are they the same? |
|---|---|---|
| Express route type (owner-defined above) | `uses_sctex` expressway fare rate | **Related but not identical.** An Express *route* usually runs SCTEX/NLEX, but `uses_sctex` is a per-trip fare-rate choice that stays orthogonal and independent (owner Q3: pricing unchanged). A trip may adopt an Express route and still bill Ordinary or SCTEX road rates exactly as today. Never convert one into the other. |
| Inner Cities | No existing field | New route classification/coverage definition (§3A model). |
| Point-to-Point | No existing field | New route classification/coverage definition (§3A model). |

#### Recommended minimal model (owner-approved: A + B + C)

**Owner-approved (Q6-A/B/C):** a named route coverage connects to a bus trip. Example: **Sta. Cruz, Zambales terminal → Pasay terminal** — the trip starts at Sta. Cruz terminal, ends at Pasay terminal, and adopts that route's coverage (its covered places/KM posts/bus stops). The three types (`INNER_CITIES`, `EXPRESS`, `POINT_TO_POINT`) classify the named route. Ticket boarding/destination rules are **unchanged** (owner answer C: same rules — range-based eligibility in `barangayPickerState.ts`, primary-marker pricing, no picker restriction by route type, no ticket-time KM-post choice). The least-risk extension is:

- `trips` gains three nullable columns (`route_coverage_id`, `route_name_snapshot`, `route_type_snapshot`) and `route_coverages` is created; no `TRANSFER_FORMAT_VERSION` bump is needed for the trip link itself (trips are not transferred). Transfer v3 (T11) is only for carrying the coverage registry between devices.

```sql
CREATE TABLE IF NOT EXISTS route_coverages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  route_type TEXT NOT NULL
    CHECK (route_type IN ('INNER_CITIES', 'EXPRESS', 'POINT_TO_POINT')),
  origin_terminal_id INTEGER REFERENCES terminals(id),
  destination_terminal_id INTEGER REFERENCES terminals(id),
  is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS route_coverage_places (
  route_coverage_id INTEGER NOT NULL REFERENCES route_coverages(id),
  place_id INTEGER NOT NULL REFERENCES terminals(id),
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (route_coverage_id, place_id)
);
CREATE INDEX IF NOT EXISTS idx_route_coverage_places_place
  ON route_coverage_places (place_id, route_coverage_id);

CREATE TABLE IF NOT EXISTS route_coverage_km_posts (
  route_coverage_id INTEGER NOT NULL REFERENCES route_coverages(id),
  km_post_id INTEGER NOT NULL REFERENCES place_km_posts(id),
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (route_coverage_id, km_post_id)
);
CREATE INDEX IF NOT EXISTS idx_route_coverage_km_posts_post
  ON route_coverage_km_posts (km_post_id, route_coverage_id);
```

`trips` gains the columns by the existing idempotent pattern:

```sql
ALTER TABLE trips ADD COLUMN route_coverage_id INTEGER REFERENCES route_coverages(id)
ALTER TABLE trips ADD COLUMN route_name_snapshot TEXT
ALTER TABLE trips ADD COLUMN route_type_snapshot TEXT
```

All three are nullable with no default backfill (existing trips carry NULL = “no named route recorded”, which is exactly how they ran). Driver-code note: SQLite needs the coverage table to exist before the `trips` FK is meaningful on fresh installs — order within `BOOTSTRAP_SQL` is trips first today, but FK enforcement is off by default in expo-sqlite (`PRAGMA foreign_keys` is never enabled in this store — verify at implementation), so creation order is cosmetic; the store-level checks in rule 8 are the real enforcement.

Coverage display then reads (owner's Sta. Cruz → Pasay example):

```text
STA. CRUZ, ZAMBALES → PASAY   (POINT_TO_POINT)
  Bus stops covered, in order:
    Bagong — Market stop · 233.800 KM

INNER CITIES — OLONGAPO
  Terminal: Olongapo
  Places/stops covered:
    Bagong — Northbound entrance · 232.400 KM
    Bagong — Market stop · 233.800 KM
    Poblacion — Highway junction · 235.100 KM

EXPRESS
  Terminal: Olongapo → Manila
  Covered: terminal endpoints + only the KM posts assigned to this coverage
```

Rules to encode in the store (not only UI):

1. `route_coverages.route_type` is restricted to `INNER_CITIES | EXPRESS | POINT_TO_POINT`.
2. A covered place must be an active `BARANGAY` row; a covered KM post must belong to that place.
3. Coverage order is explicit (`sort_order`), then KM marker as tie-breaker. Do not infer order solely from KM if the business route sequence differs.
4. A terminal coverage header shows origin/destination terminal; places and KM posts below it are the **possible stops covered by that route**, matching the owner's wording.
5. Removing/deactivating a place or post does not silently delete historical trip/ticket snapshots; coverage links deactivate/hide, following the existing deactivate-first convention.
6. Ticketing changes are **out of scope by owner decision C** (“still the same rule there”): `AddTicketScreen.tsx` keeps today's behaviour — registry filtered to `kind='BARANGAY'` (`AddTicketScreen.tsx:172`), range eligibility via `stopsForTicketPick` (`:173`), fares from the primary marker. **Route coverage does not restrict pickers and does not re-price.** The only trip link added is recording which named route a trip ran on (rule 8 below), so coverage/config screens can show it; fares and eligibility never read it.
7. Route endpoints are **terminals** (`kind='TERMINAL'` rows): origin terminal and destination terminal define the route's span. Places/KM posts between them are the covered stops. A route coverage names its endpoints (nullable during draft creation, both required before a trip can adopt it — rule 8).
8. **Trip link (the “connected to the trip” requirement):** `trips` gains `route_coverage_id INTEGER REFERENCES route_coverages(id)` (nullable — trips started before this change, and trips whose operator never picks a route, carry NULL and behave exactly as today). At `startTrip` (`tripTicketsStore.ts:1386`, which already re-validates origin/destination inside its transaction at `:1400-1428`), when a route is supplied the store re-checks inside the same transaction: route exists and is active, its origin/destination terminal ids match the trip's origin/destination terminals. Mismatch refuses with `'That route does not run between these terminals.'` — never silently adopt a different route. The trip also snapshots the route name + type (`route_name_snapshot`, `route_type_snapshot`) alongside the existing terminal name snapshots, so renaming/deactivating a route later never rewrites trip history. No other trip or ticket field changes.

#### UI implication

The requested two tabs remain, but each tab needs a route-type surface:

- **Terminals tab:** terminal cards show covered route types/counts, e.g. `Olongapo · 232.4 KM · Inner Cities · Express · 3 places`.
- **Places & KM Posts tab:** group by terminal, and under each place show its KM posts plus route-type badges (`Inner Cities`, `Express`, `Point-to-Point`) for coverages containing that post.
- **Route coverage detail:** selecting a terminal/route type lists covered places → KM posts in route order. This detail is the coverage editor destination (named routes are approved, Q6-A).
- **Add Trip adoption:** at trip start (`AddTripScreen.tsx`, which already holds origin/destination state `:98-99` and calls `startTrip` with `originTerminalId/destinationTerminalId/usesSctex` `:260-272`), the operator may pick the matching named route from the routes registered between those two terminals (optional; NULL = today's behaviour). The picked route's name/type display on the started-trip confirmation alongside the existing Road row (`:704`). `uses_sctex` stays exactly as it is — Ordinary/SCTEX road choice is orthogonal to route type (owner answer B confirmed the three types classify routes; SCTEX was never one of them).
- **Current Trip:** the existing SCTEX/ORDINARY ROAD badge (`CurrentTripScreen.tsx:397`) is unchanged; the route name/type snapshot may be shown beside it as information only — never as a pricing or eligibility input.

#### Migration implication

Existing `uses_sctex` values must **not** be auto-converted into `route_type = EXPRESS`: SCTEX means expressway road/fare rate, “Express” here is a route classification — different axes (owner answer B). Existing trips keep `route_coverage_id = NULL` and their snapshots; nothing is backfilled. Any initial route coverages (e.g. Sta. Cruz → Pasay) are created through the new UI/transfer or supplied by the owner as seed mappings — the plan does not invent them.

#### Tasks affected (owner approved A + B + C — these are now in scope)

- **T1:** add the three coverage tables plus `trips.route_coverage_id` / `route_name_snapshot` / `route_type_snapshot` to schema v7 in the same additive migration (split into v8 only if the KM-post migration must ship first — decide at implementation start based on approval timing).
- **T3/T5:** store CRUD + memory-backend handlers for coverage and link rows; `startTrip` gains optional `routeCoverageId` with the in-transaction endpoint/existence/active re-check and snapshot write (rule 8). `AddTripScreen.tsx` gains the optional route picker from routes between the chosen terminals (source file is real TSX — verified not compiled).
- **T8:** add `routeCoverageState` derivations: coverage-by-type, covered places/posts ordered, terminal badges, search, routes-between-terminals lookup for the trip picker.
- **T9/T10:** screen/editor surfaces for route-type badges and coverage assignment; coverage detail sheet/editor reachable from the Terminals tab.
- **T11:** transfer format must carry route coverages after KM posts (likely `TRANSFER_FORMAT_VERSION = 3`, with v1/v2 still readable).
- **T12:** router changes expand — compiled `HomeScreen.tsx` edit must be diff-checked again; possibly a new coverage editor route.
- **Final gates:** add coverage ordering, inactive-place/post exclusion, duplicate-link, wrong-kind/wrong-place link rejection, endpoint-mismatch refusal at trip start, NULL-route backward compatibility, and transfer round-trip tests. `AddTicketScreen` behaviour is regression-checked unchanged (owner C).

**Owner-approved (Q6): named route coverages (A) with the three-type classification (B); ticket rules unchanged (C).** The simpler label-only alternative is therefore **not** used. Remaining detail defaults (say if wrong): terminals are route endpoints/headers (places/KM posts are the covered stops); a route's covered KM posts must belong to its covered places; trip route adoption is optional (NULL keeps today's behaviour); existing SCTEX values are never converted.


### Invariants (enforced in the store, not the screens)

1. **Exactly one primary KM post per place** — DB partial-unique index (above) + store transactions. The primary must be an **active** post: deactivating the primary promotes the lowest-marker remaining active post in the same transaction (§3A rule 8 analogue for posts).
2. **`terminals.km_marker` mirrors the primary post's marker.** Every post write happens in one transaction with the mirror update. Fare code, ticket picker and trip route keep reading the column — **pricing calculation is unchanged (owner Q3)**. If the primary is *deactivated*, the *lowest-marker remaining active post* is promoted and mirrored in the same transaction; deactivating a place's *last active* post is refused (`'A place needs at least one active KM post.'`) — the column is `NOT NULL` and a place with no active marker is the existing km<0 refusal case. **There is no delete path (owner Q2)** — a wrong post is corrected by editing its label/KM or deactivating it; the row stays for audit/history.
3. **A place's parent terminal must be a `TERMINAL`-kind row** (or null = `Unassigned`). Store re-checks inside the write; a `BARANGAY` row cannot parent another.
4. **Same place name allowed, same KM not allowed (owner-approved, Q4).** The duplicate rule is re-scoped from *name* to *registered KM*: a place save is refused only when another place **in the same scope** — `(kind, parent_terminal_id, municipality_id)` — already carries the **same `km_marker`** (compared on the primary post after the mirror, integer thousandths, so `232.4` and `232.400` are the same KM). Two different terminals may each hold a place named `Poblacion`, and even the *same* terminal + municipality may hold two places with the same name **at different KMs** (e.g. two distinct “Poblacion” stops on one run). NULL parent and NULL municipality compare as themselves (SQLite `IS` semantics in the SELECT). Rejection sentence: `'A place at <KM> is already registered in <Municipality> under <Terminal>.'` This is the one behavioural change to `saveTerminal` (T4/T6); editor validation mirrors it. **Migration note:** existing data cannot violate the new rule — the old rule (name-scoped) was stricter on names and never checked KM, so a legacy DB could theoretically hold two same-scope places at the same KM under different names. The migration does **not** rewrite them; the rule bites only on the next edit/save of those rows, and the rejection sentence tells the operator which KM to fix. No data loss, no silent change.
5. **KM post labels unique per place**, case-insensitive, among *all* posts (inactive included) — same "a deactivated row still owns its name" rule the barangay duplicate already follows. Additionally, **two posts on the same place may not share the same `km_marker`** (owner Q4 applied at post level: same KM allowed to exist once per place; different places may share a KM freely). Label has no comma rule (labels are never split) but is trimmed, non-empty, ≤ 60 chars like the other name fields.
6. Posts are **ordered by `km_marker`, then `id`** everywhere (route order, primary promotion, display). Inactive posts keep their order slot in history views but are hidden from active pickers/coverage lists.
7. **No hard delete anywhere (owner Q2).** Terminals, places, KM posts and route coverages all deactivate behind a confirm sheet; deactivation is the only removal verb in every new screen, sheet copy included (“DEACTIVATE”, never “DELETE”).

### What happens to existing records

- Every current row keeps its id, name, marker, municipality link, kind and active flag. Migration only *adds* the column, the table, and one `Main` post per row mirroring its marker. **No UPDATE touches existing columns.**
- Rollback (if ever needed): the migration is additive; downgrading is "ship the previous binary". The old binary ignores the new column/table and works. No data is destroyed by the upgrade itself, so there is nothing to roll back in the database. (The only destructive path in the store is the demo-rebuild branch, which never runs on release builds — `tripTicketsStore.ts:541`.)

---

## 4. Reuse / Modify / Extend / New classification

**REUSE (unchanged code, no edits)**
- `TerminalEditorScreen.tsx` + `validateTerminalEditorFields` / `composeTerminalName` — parent-terminal create/edit. It has no municipality field; a parent terminal does not need one.
- `MunicipalityEditor.tsx` + `municipalityEditorState.ts` — municipality CRUD, reached from the place editor.
- `fareStore`, `addTicketFare.ts`, `addTripState.ts`, `startTrip`, trip/ticket flows, `AddTicketScreen.tsx` — **no edits**. Fares read `terminals.km_marker`, which the mirror keeps current.
- `ConfigTransferSheet`, `ConfigSearchRow`, `transferPdf`, `transferFile` — container logic unchanged.
- All shared components (`GlassCard`, `Sheet`, `DetailCard/DetailRow`, `SectionChrome`, `Icon`) and theme tokens.

**MODIFY (existing files)**
- `src/lib/storeSchema.ts` — v7: new DDL, column, backfill, version bump.
- `src/data/schema.ts` — `parent_terminal_id` on `TerminalRowRecord`; new `PlaceKmPostRowRecord`.
- `src/data/tripTicketsStore.ts` — extend `SaveTerminalInput` with `parent_terminal_id`; replace the duplicate SELECT with the owner-approved KM-scoped rule (T4/T6: same name allowed, same KM in the same `(kind, parent_terminal_id, municipality_id)` scope refused); **fix `importStops` kind-scoping** (T7); new post functions (`fetchKmPosts`, `saveKmPost`, `deactivateKmPost` — no delete, owner Q2) with primary-mirror transactions; memory-backend handlers for every new statement (T5).
- `src/screens/BarangayConfigScreen.tsx` → renamed/moved (T9): two tabs, coverage derivation, place groups, posts section in the record sheet.
- `src/screens/BarangayEditor.tsx` → becomes the place editor: gains a **parent-terminal picker** (same sheet pattern as the municipality picker) + posts summary. Keep its testID prefix stable where possible (`ab-*` → `pl-*` only if renamed; see T10 note).
- `src/lib/barangayConfigState.ts` — gains terminal-grouping derivation and tab copy; existing barangay/municipality helpers kept (municipality tab and sheet reuse them).
- `src/lib/terminalEditorState.ts` — `validateBarangayEditorFields` gains the parent scope for its duplicate rule (context param, backward-compatible default).
- `src/lib/transferState.ts` — `ExportedStop` gains `terminal` (parent name, nullable) and `km_posts`; `TRANSFER_FORMAT_VERSION = 2`; parser accepts v1 (single implied primary post) and v2.
- `src/lib/transferRegistry.ts` — barangay registry label/copy updated ("Places …"); `useConfigTransfer` gains a posts write step after `importStops`.
- `src/screens/HomeScreen.tsx` — **compiled file**: route import + branches rewritten mechanically in compiled style (T12). Keep the `OpenRoute` keys and held-id state shape identical.
- `src/screens/SettingsScreen.tsx` — card copy for the transformed screen (one label + description).

**EXTEND (new files, following the existing three-part pattern screen + state module + test)**
- `src/lib/routeCoverageState.ts` + `src/lib/routeCoverageState.test.ts` — pure derivations for both tabs.
- `src/lib/kmPostState.ts` + `src/lib/kmPostState.test.ts` — validation (reusing `parseTerminalKm`), ordering, primary selection, copy.
- `src/components/KmPostSheet.tsx` — add/edit post sheet (label + KM), confirm-delete sheet. (Alternatively inline in the screen <500 lines — see T11 note.)

**NEW ROUTES (HomeScreen only)**
- None strictly required if editors stay: terminal editor route exists; place editor route exists. New: a **KM-post manager** reachable from the place record sheet → opens as a sheet on the coverage screen (not a route). Minimal navigation churn in the compiled router.

---

## 5. UI/UX plan

Screen title: **Terminal & Route Coverage** (chrome sentence-case as today). Subtitle: `` `<n> terminals · <n> places · <n> KM posts` `` (unfiltered collection facts, same rule as `terminalChromeSubtitle`).

### Shared chrome (both tabs — the existing control card, kept)

Glass control card holding: the two-segment tab control (`TERMINALS <count>` | `PLACES & KM POSTS <count>`), then the search + Import/Export row (`ConfigSearchRow`, shared with Terminal screen), then — on the Places tab only — a **Terminal scope trigger** (same two-line field as today's municipality scope: label `Terminal`, value `All Terminals` / chosen, sheet picker reusing `scopeMenuItems` pattern with active terminals). Below the card: the status caption sentence (`Status filter: ALL, applied to both lists. Change`) — shared filter, kept verbatim.

### TAB 1 — TERMINALS

- Section head: `TERMINALS` + add pill `` `<shown> | ADD TERMINAL +` `` → existing `TerminalEditorScreen` (create).
- Row (`GlassCard`, 90px): **title** = terminal name before first comma; **value** = `Municipality · 232.4 KM · 3 places`; status pill; chevron. Row opens the record sheet.
- Record sheet: detail pairs (Municipality, Registered KM, Status, Terminal ID — existing `terminalDetailPairs`) **plus** `Places: 3` and a scrollable list of its assigned places (each tappable → jumps to Places tab scoped to this terminal). Footer EDIT / DEACTIVATE exactly as today.
- Search matches: terminal name, its municipality name/province, its marker as printed, and **place names under it** (a conductor searches for the stop they mean). Pure logic in `routeCoverageState`.
- Empty states: reuse the three-shape contract (`NO MATCH` / `FILTERED OUT` / `NOTHING HERE YET`) from `terminalEmptyState` pattern via `locationEmptyState`.

### TAB 2 — PLACES & KM POSTS

- Grouped `FlatList` with section headers: one group per terminal (name + count chip), places sorted by primary marker then name; trailing `Unassigned` group for null-parent places. Section header rows are non-interactive; place rows are the 90px `GlassCard` rows (title = place name, value = `Municipality · 232.4 KM · 2 posts`).
- Search matches: place name, municipality, terminal name, label of any of its posts, marker as printed. Scope (terminal) + status filter narrow as today.
- Section head: `PLACES` + add pill `ADD PLACE` → place editor (create).
- Record sheet for a place: existing detail pairs (Municipality, National KM …, Status, Barrangay ID → relabelled **Place ID**) + a **KM Posts list** (label · marker · PRIMARY badge · active state), each row tappable to edit; footer `ADD POST` (new) and EDIT / DEACTIVATE (existing place actions). Post edit/removal lives in `KmPostSheet` with its own **deactivate** confirm (`Deactivate KM post "X"? The post stays in history; the earliest remaining post becomes primary.`) — **no Delete verb anywhere (owner Q2)**.
- Place editor (existing `BarangayEditor`): fields name, municipality, **Terminal (new picker, optional)**, KM — the KM field now reads **primary KM post** and its hint (`barangayEditorHint`) extended with the terminal's count: `Stores "Bagong, Olongapo" · Terminal Olongapo · 2 km posts …`.

### Municipalities (preserved, no third tab by default)

Municipality CRUD stays reachable: the place editor's municipality picker gains a trailing row `Manage municipalities…` opening the existing `MunicipalityEditor` route (and the picker keeps "Choose a municipality" semantics). If you prefer a third tab instead, say so (Q1) — it is a 20-line change to the tab list and the transfer scope note, and the plan's derivation already isolates it.

### Keep `TerminalConfigScreen` (owner-approved, Q1)

**Owner decision (2026-12-06): KEEP the Terminal Configuration screen** — “that is the basic need in the system.” The plan is revised accordingly (the retire recommendation is withdrawn):

- `src/screens/TerminalConfigScreen.tsx`, `src/screens/TerminalEditorScreen.tsx` and `src/lib/terminalConfigState.ts` stay **exactly as they are**, including the Settings card (`SettingsScreen.tsx:83-90`: “Terminal Configuration — Add, edit, or manage terminals and their registered KM markers.”). No copy change, no route change.
- The new coverage screen's **Terminals tab is read-mostly**: it lists terminals with assigned-place/post counts and route-type badges, opens the record sheet (details + assigned places + coverage list), and its actions are *jump to the existing screens* — EDIT opens the existing `TerminalEditorScreen`, ADD TERMINAL opens its create form. The coverage tab never becomes a second terminal editor. This keeps one editing surface per registry while the coverage tab adds what Terminal Configuration lacks: places, posts, and route coverage.
- `TERMINAL_REGISTRY` transfer (`src/lib/transferRegistry.ts:74`) stays on the Terminal screen unchanged. The coverage screen carries the **places** registry (existing `BARANGAY_REGISTRY` kind) plus posts/coverage (T11). Two cards, two registries, no merge.

---

## 6. Implementation roadmap

Conventions for every task: write the failing test first, run it (`npx --yes tsx <file>`), implement the smallest thing that passes, run the gates, commit. Repo style: imperative commit subjects matching `git log`. Gates after every task that touches types: `npx tsc --noEmit` · `npx expo lint`. Full gate at the end (T14).

### T0 — Verify the baseline (2 min, read-only)

```bash
npx tsc --noEmit && echo TSC_OK
npx expo lint 2>&1 | tail -5
for f in src/lib/storeSchema.test.ts src/lib/transferState.test.ts src/data/seedIfEmpty.test.ts src/lib/barangayConfigState.test.ts src/lib/terminalEditorState.test.ts; do npx --yes tsx "$f" >/dev/null 2>&1 && echo "PASS $f" || echo "FAIL $f"; done
```
Expected: `TSC_OK`, no lint errors, all five `PASS`. If any fail **before** starting, stop and report — the plan assumes a green base.

### T1 — Schema v7 DDL + migration plan (test first)

Edit `src/lib/storeSchema.ts`:
- `SEEDED_VERSION = 'v7'`.
- Add `PLACE_KM_POSTS_TABLE_SQL`, `PRIMARY_INDEX_SQL`, `PLACE_INDEX_SQL` (exact SQL in §3) and append to `BOOTSTRAP_SQL` after `TERMINALS_TABLE_SQL`.
- `upgradeStatements`: accept `'v6'` in addition to v3/v4/v5; for `v6`: `addColumnStatement('terminals', 'parent_terminal_id', 'INTEGER REFERENCES terminals(id)', columns.terminals)` + the two `CREATE TABLE/INDEX` + backfill `INSERT … SELECT` (§3) + `markSeededStatement()`. For v3/v4/v5 the existing steps run, then the same v7 block (order: after the v5/v6 steps, before the stamp).

Add to `src/lib/storeSchema.test.ts` (following its existing `check()` style):
- a v6 database (columns without `parent_terminal_id`, one seeded terminal row) plans: 1 ALTER, table, 2 indexes, backfill, stamp — and running them twice is a no-op (re-plan empty; `place_km_posts` still has exactly 1 row);
- the backfill is the §3 statement and is idempotent (`INSERT … WHERE NOT EXISTS`);
- the partial-unique index refuses a second `is_primary = 1` for the same place.

```bash
npx --yes tsx src/lib/storeSchema.test.ts
```
Expected: `all passed`. Commit: `schema v7: place_km_posts + terminals.parent_terminal_id`.

### T2 — Row types (2 min)

- `src/data/schema.ts`: add `parent_terminal_id: number | null` to `TerminalRowRecord`; add
  ```ts
  export type PlaceKmPostRowRecord = {
    id: number; terminal_id: number; label: string; km_marker: number;
    is_primary: number; is_active: number;
  };
  ```
- `npx tsc --noEmit` will now fail in `tripTicketsStore.ts` / `seedData.ts` (missing field) — that is expected; T3/T4 fix it. (If you want green-between-tasks, make the field optional first and tighten in T4. Preferred: land T2+T3+T4 in one commit each but keep typecheck red between them only locally, never committed.)

### T3 — Store: post reads/writes with the primary mirror (TDD against a real engine)

Follow the `handle?` injection pattern `importStops` already uses. Add to `tripTicketsStore.ts`:

```ts
export async function fetchKmPosts(terminalId?: number): Promise<PlaceKmPostRowRecord[]>
export async function fetchKmPostsForPlaces(placeIds: number[]): Promise<PlaceKmPostRowRecord[]> // one query, chunked ids
export type SaveKmPostInput = { id: number|null; terminal_id: number; label: string; km_marker: number; is_primary: number; is_active?: 0|1 };
export type SaveKmPostResult =
  | { kind: 'saved'; id: number }
  | { kind: 'rejected'; reason: string }   // duplicate label, invalid parent
  | { kind: 'notFound' }
  | { kind: 'failed' };
export async function saveKmPost(input: SaveKmPostInput, handle?: SQLite.Database): Promise<SaveKmPostResult>
export type DeactivateKmPostResult =
  | { kind: 'deactivated' }
  | { kind: 'lastActive'; reason: string }   // the place's only active post — refused
  | { kind: 'notFound' }
  | { kind: 'failed' };
export async function deactivateKmPost(id: number, handle?: SQLite.Database): Promise<DeactivateKmPostResult>
```

- `saveKmPost` in **one transaction**: validate parent exists and `kind='BARANGAY'`; duplicate label SELECT (`lower(label)`, per place, excluding self); duplicate-KM SELECT (`km_marker = ?`, per place, excluding self — owner Q4 at post level); if `is_primary`, clear siblings first; write; then mirror `UPDATE terminals SET km_marker = ? WHERE id = ?`.
- `deactivateKmPost` (replaces any delete — owner Q2: no deleting is going to be made): guarded `UPDATE place_km_posts SET is_active = 0 WHERE id = ? AND is_active = 1`; refuse when it is the place's **last active** post (`{kind:'lastActive', reason:'A place needs at least one active KM post.'}`); if it was primary, promote the lowest-marker remaining active post and re-mirror `terminals.km_marker`, all in the same transaction. The row is never removed — history and route-coverage links keep pointing at a real row.
- New tests in `src/lib/placeKmPostStore.test.ts` driving a real `node:sqlite` handle (copy the `seedIfEmpty` suite's pattern): primary mirror on create/edit, duplicate-label rejection, duplicate-KM rejection, last-active-post deactivation refusal, primary-promotion on deactivation, parent-kind guard, reactivation via `saveKmPost` round-trip (edit path stays the only way back).

```bash
npx --yes tsx src/lib/placeKmPostStore.test.ts   # expect: all passed
```

### T4 — `saveTerminal` gains `parent_terminal_id` + owner KM duplicate rule (same name OK, same KM refused)

- `SaveTerminalInput` (`tripTicketsStore.ts:869`) gains `parent_terminal_id?: number | null` (same "absent = leave alone" discipline as `municipality_id`).
- Duplicate SELECT **replaces** today's name rule (`tripTicketsStore.ts:939,944`: `WHERE lower(name) = lower(?) AND kind = ?`) with the owner-approved KM rule (Q4): `WHERE km_marker = ? AND kind = ? AND parent_terminal_id IS ? AND municipality_id IS ?` (+ `AND id != ?` on update). `IS` handles NULL equality in SQLite. Name no longer participates — two `Poblacion`s at different KMs in the same scope both save; the same KM twice in the same scope refuses.
- When `parent_terminal_id` is passed, validate the parent row exists with `kind = 'TERMINAL'`; else `{kind:'rejected', reason:'That terminal is no longer available.'}`.
- Reject duplicate reason sentence (owner Q4 wording): `'A place at <KM> is already registered in <Municipality> under <Terminal>.'` — KM formatted via the existing `formatKm`, halves named only when present.

### T5 — Memory-backend handlers (do not skip)

In `memoryBackend()` (`tripTicketsStore.ts:74`) add handlers, in the same `/regex/` style as the existing ones:
- `getAllAsync`: `/FROM place_km_posts/` → filter by `terminal_id` param when present; `/FROM terminals/` already covers the new column (rows carry it).
- `getFirstAsync`: primary-post lookup if used by the store (`is_primary = 1 AND terminal_id = ?`).
- `runAsync`: `INSERT INTO place_km_posts` / `UPDATE place_km_posts SET` (incl. the deactivate update) / `UPDATE terminals SET km_marker` (the mirror) — each notifying `memory.listeners`. **No `DELETE FROM place_km_posts` handler exists** (owner Q2) — if a stray delete ever reaches the backend it must fall through to the existing no-op, never be added.
- `memorySeed()` gains `kmPosts: []` + `nextKmPostId`.

Verify: `npm run web`, open the coverage screen, create/edit a post — the list repaints (memory listeners) and no "Unable to load" appears.

### T6 — KM duplicate rule in the pure validator (owner Q4)

`validateBarangayEditorFields` (`terminalEditorState.ts:348`) gains a context field `parentTerminalId: number | null` (default null). The duplicate check stops comparing **names** and compares **KM within scope** instead: `duplicateBarangayError` (signature gains the scope + the candidate KM) returns the owner sentence `'A place at <KM> is already registered in <Municipality> under <Terminal>.'` — mirroring T4's store rule exactly, so the editor never lets a save through that the store will refuse (the existing “no refusal here they cannot meet at the press” discipline). Update `terminalEditorState.test.ts` first (red): same name + different KM now **passes**; same KM + different name now **fails**; different parent terminal + same KM passes. Then implement (green).

### T7 — Fix the `importStops` kind-scoping defect

`tripTicketsStore.ts:1051`: add `AND kind = ?` with the `kind` the function already receives. Extend `src/lib/transferState.test.ts` (or the store suite) with: importing a TERMINAL whose name equals an existing BARANGAY inserts (previously refused). One-line fix, one test.

### T8 — Pure modules: `kmPostState` + `routeCoverageState`

New files, following `terminalConfigState.ts`'s structure exactly (types → filters → derivation → copy):

`src/lib/kmPostState.ts`:
```ts
export const KM_POST_LABEL_ERROR = 'Enter a label for this KM post.';
export const KM_POST_COMMA_ERROR = 'This label is only shown on posts, commas are fine.'; // no refusal — see note
export function validateKmPost(input: { label: string; km: string }, existing: KmPost[], editingId: number | null):
  { labelError: string | null; kmError: string | null; kmStored: number | null }
export function postValue(post: KmPost, formatKm: (m: number) => string): string  // "Main · 232.4 KM · Primary"
export function sortKmPosts(posts: KmPost[]): KmPost[]
export function primaryPostOf(posts: KmPost[]): KmPost | null
export function placeValue(place, posts, linkedMunicipalityName): string          // "Olongapo · 232.4 KM · 2 posts"
```
KM validation reuses `parseTerminalKm` (terminal route rule) so there is one KM parser in the app. Label rule: trimmed non-empty, ≤60, unique per place (case-insensitive, all statuses). **No comma refusal** — labels are never split by any reader (verify: `grep -rn "indexOf(',')" src/lib` — splitters act on `terminals.name` only).

`src/lib/routeCoverageState.ts`:
```ts
export type CoverageTab = 'TERMINALS' | 'PLACES';
export type CoverageFilter = 'ALL' | 'ACTIVE' | 'INACTIVE';
export function deriveTerminalRows(input: { terminals; places; posts; query; filter }): { rows; total: number }
export function groupPlaces(input: { places; terminals; posts; query; filter; terminalId: number | null }):
  { groups: { terminal: TerminalRowRecord | null; places: { place; posts }[] }[]; total: number }
export function coverageChromeSubtitle(counts: { terminals: number; places: number; posts: number }): string
export function terminalRowValue2(row, placeCount, postCount, municipalities): string
export function coveragePlaceValue(place, posts, municipalityName): string  // reuse kmPostState.placeValue
export function coverageEmptyState(hasQuery: boolean, filter: CoverageFilter): { kind: 'search'|'filter'|'nothing'; title: string; body: string }
```
Tests (`routeCoverageState.test.ts`, `kmPostState.test.ts`) written first, in the local `check()` style: counts unfiltered, search across terminal/post labels, Unassigned group last, primary-first ordering of posts, inactive included in counts, **route-type derivations per owner Q6 definitions**: `routesForTerminalPair(originId, destinationId)` (the Add-Trip picker source), `coverageTypeBadges(postId)` → the types whose coverage contains the post, `coveredStopsInOrder(coverageId)` (places → posts in `sort_order`, KM tie-break), and the **user-grouped** semantics — types never derive from data, they only ever report what the operator grouped (see §3A owner definitions).

### T9 — The screen: modify `BarangayConfigScreen.tsx` in place, then rename

Do the transform **in the existing file** (do not fork a copy — the 1553-line sheet/chrome recipes are the asset), in this order:
1. `TABS` becomes `[{TERMINALS}, {PLACES & KM POSTS}]`; `LocationTab` gains the new values (keep the type name or alias it — cheapest: extend the union, update `initialLocationUiState` default to `'TERMINALS'`).
2. Data load: `Promise.all([fetchAllTerminals('TERMINAL'), fetchAllTerminals('BARANGAY'), fetchKmPosts(), fetchAllMunicipalities()])` under the same `subscribeToTrips`.
3. Control card: tab segments, `ConfigSearchRow` (placeholder per tab), terminal-scope field on Places tab (copy the municipality-scope field + `Sheet` picker, `scopeMenuItems` pattern with terminals), status caption unchanged.
4. Section logic: Terminals tab → rows from `deriveTerminalRows`; Places tab → `groupPlaces` rendered with `SectionList`-style headers inside the existing `FlatList` header/footer pattern.
5. Overlays: add `{kind:'post'; placeId; postId}` and `{kind:'postConfirm'; placeId; postId}` to the `Overlay` union (confirm = **deactivate**, owner Q2); place `RecordSheet` gains the posts list + `ADD POST`; terminal `RecordSheet` gains `Places: n` + place jump list + **route coverage list by type** (owner Q6: the terminal's routes grouped Inner Cities / Express / Point-to-Point, each opening the coverage detail). Terminals-tab actions are jumps only (owner Q1: EDIT/ADD open the existing Terminal screens; this tab never edits a terminal itself).
6. Transfer: `useConfigTransfer` with `BARANGAY_REGISTRY` (unchanged kind) + posts (T11).

Only after the transform compiles: rename the file to `src/screens/RouteCoverageScreen.tsx`, component `RouteCoverageScreen`, props `RouteCoverageScreenProps`. `git mv` so history follows. New testIDs use prefix `rc-*` (`rc-list`, `rc-add-terminal`, `rc-add-place`); keep `bc-*` where a test already asserts them (see T13) — rename only if the existing test is edited in the same commit.

### T10 — Place editor gains the terminal picker

`src/screens/BarangayEditor.tsx` → after it compiles, rename to `PlaceEditor.tsx` (`git mv`, component `PlaceEditor`). Changes:
- new field between Municipality and KM: **Terminal** picker (same `Sheet` pattern as the municipality picker; options = active `TERMINAL` rows, sorted by name; value `Not assigned` default). State slot `terminalId: number | null` beside `municipalityId`.
- save writes `parent_terminal_id` (create always; edit passes it) and keeps the existing KM field as **primary marker** — on edit, the primary post's marker is written through `saveKmPost` in the same save (or the store mirrors from `terminals.km_marker`; choose store-mirror: save the place, then upsert the primary post).
- hint extended via `barangayEditorHint` terminal clause (T6/T8).

### T11 — Transfer v2 (posts + parent terminal)

- `transferState.ts`: `TRANSFER_FORMAT_VERSION = 2`; `ExportedStop` gains `terminal: string | null` and `km_posts: { label: string; km_marker: number; is_active: 0|1 }[]`. Builders emit both; a stop with no posts exports `[{label:'Main', km_marker, is_active}]` (back-compat, mirrors the migration).
- Parser: v1 files (no `km_posts`) parse to one primary post labelled `Main`; v2 posts validated by `validateKmPost`; parent terminal resolved by **name** among existing TERMINAL rows (never created by a places file — same rule as `createsMunicipalities:false` for terminal files; mirror it: the places file may *create municipalities* but only *link* terminals).
- `useConfigTransfer`: after `importStops`, write each stop's posts via `saveKmPost` (primary first), collecting rejections into `issues`.
- Tests first in `transferState.test.ts`: v1 fixture → 1 primary post; v2 fixture round-trip (export→import→assert posts+parent); unknown parent name → `Not linked`, no refusal.

### T12 — Router + Settings (compiled-file edits, mechanical)

In `src/screens/HomeScreen.tsx` (compiled style — see §1.8): update the `_BarangayConfigScreen` import path/name, the `barangay` branch's component reference, and `setOpen` targets unchanged (`'barangay'`, `'barangayEditor'`, `'municipalityEditor'` stay so every other branch is untouched). In `src/screens/SettingsScreen.tsx`: card title → `Terminal & Route Coverage`, description → `Terminals, places, municipalities and KM posts.` Verify with `git diff src/screens/HomeScreen.tsx` that the diff is limited to the import + 3 branch lines (no accidental whole-file reformat). **If the diff is larger than ~15 lines, stop and hand-edit again — a reformatted compiled file is unreviewable.**

### T13 — Existing tests: expected edits (all mechanical, do these in the same commits as the code)

- `src/lib/barangayConfigState.test.ts` — tab default/type renames if the union changes.
- `src/lib/terminalEditorState.test.ts` — KM-scoped duplicate rule (T6: same name/different KM passes, same KM/different name fails, different parent + same KM passes).
- `src/lib/transferState.test.ts` — version-2 fixtures + T7 case.
- `src/lib/seedData.test.ts` — if seed places are added (T14 optional).
- `src/data/seedIfEmpty.test.ts` — v7 stamps; existing v3/v4/v5 cases keep passing (migration plan superset).
- Any screen test asserting `bc-*` testIDs or the `Barangay Configuration` title: update strings only.

### T14 — Optional demo seed (skip if you want the diff minimal)

Add 2 `BARANGAY` places under terminal 1 + 3 posts in `buildSeed` so the dev/web preview shows both tabs populated. ~15 lines + `seedData.test.ts` assertion that each place's primary post marker equals its `km_marker`. Recommend yes — a screen you cannot see populated in the preview is untestable by eye.

### Final gates (all must pass; report honestly what was not run)

```bash
npx tsc --noEmit                                  # expect: silent, exit 0
npx expo lint                                     # expect: no errors (module-scope rule included)
for f in src/lib/*.test.ts src/data/*.test.ts src/theme/*.test.ts src/*.test.ts; do npx --yes tsx "$f" >/dev/null 2>&1 || echo "FAIL $f"; done; echo SUITES_DONE   # expect: only SUITES_DONE
npx expo export --platform android --output-dir "$TMPDIR/kondukt-export" --clear   # expect: "Android Bundled … 8xx modules"
npm run web   # then in browser: create terminal → place under it → 2 posts → set primary → ticket flowstill prices from the primary marker
```

Plus manual passes: (a) v6 database upgraded in place (data intact), (b) v1 transfer file imports, (c) web memory backend repaints on post edit, (d) deactivating a place removes it from both pickers but keeps history, (e) **no-delete regression**: attempt every removal path in the new UI — terminal, place, KM post, route coverage all show DEACTIVATE only, and a deactivated KM post still appears under the places tab's INACTIVE filter, (f) **KM duplicate regression**: save two same-name places at different KMs (passes) and a third at a duplicate KM (refused with the owner sentence), (g) route coverage by type: group a Sta. Cruz → Caloocan run as Inner Cities covering Bataan/San Fernando way-stops, an Express run covering Zambales posts then SCTEX/NLEX, and a Cubao → Baguio Point-to-Point excluding Dau/Dagupan posts — badges and coverage detail match the grouping (owner Q6 examples).

---

## 7. Risks & tradeoffs

1. **`HomeScreen.tsx` is compiled.** The single most likely way to break this change is a sloppy edit there. Mitigation: T12's diff-size check; bundle export in the gates.
2. **`AddTicketScreen.tsx` is compiled and will not be touched.** Any future "pick a specific KM post at ticket time" re-pricing needs its source rebuilt first. Out of scope here by design (Q3).
3. **Two sources of truth** (`terminals.km_marker` vs primary post). Mitigated by the mirror transaction + DB partial-unique index; there is no other reader of posts that could disagree. If a future reader needs posts, it must read posts **and** treat `km_marker` as the primary — document in `schema.ts`.
4. **Duplicate rule becomes KM-scoped (owner Q4: same name allowed, same KM not).** Two identically-named places at different KMs in one scope become legal (intended, tested T4/T6/T11). Migration is safe — no existing row is rewritten — but a legacy DB holding two same-scope places at the *same* KM under different names stays as-is until one is next edited, when the refusal names the KM to fix. Transfer files previously refused on a duplicate *name* will now import; files with a duplicate *KM in scope* refuse per stop with the owner sentence. Both directions covered by tests.
5. **Memory backend drift** — its handlers silently `return []`/`{changes:0}` on unhandled SQL (by design, `tripTicketsStore.ts:152`). A forgotten handler looks like "the feature is empty on web". T5 + the web manual pass guard this.
6. **`isTerminalRowShape`** (`tripTicketsStore.ts:774`) does not validate `kind` or `parent_terminal_id` — a corrupt row passes the shape guard and fails later. Pre-existing; the new column is nullable so no new failure mode. (Optionally harden in T2; not required.)
7. **Partial-index portability:** `CREATE UNIQUE INDEX … WHERE` works in SQLite ≥3.8 (ecto-sqlite ships newer). Covered by `storeSchema.test.ts` on a real engine.
8. **No-delete discipline (owner Q2).** Every removal verb in the new surfaces reads *Deactivate*; there is no `deleteKmPost`, no `DELETE FROM place_km_posts` handler, and no delete confirm copy anywhere. A wrong row is fixed by editing (label/KM/scope) or deactivating — which also keeps route-coverage links and trip snapshots pointing at real rows. Regression pass (e) in the final gates proves no Delete affordance shipped.

## 8. Questions requiring approval — ALL RESOLVED by owner (2026-12-06)

1. **Keep `TerminalConfigScreen`? — YES, owner-approved.** “Yes keep the terminal screen because that is the basic need in the system.” The screen, its editor, state module, Settings card and `TERMINAL_REGISTRY` transfer stay unchanged; the coverage Terminals tab is read-mostly and jumps to them (§5). The earlier retire recommendation is withdrawn.
2. **Deleting? — NONE, owner-approved.** “There are no deleting is going to be made but modifying it to make sure the plan is going to be effective.” No hard delete anywhere: terminals, places, KM posts and route coverages deactivate only; `deleteKmPost` is replaced by guarded `deactivateKmPost` (T3); no DELETE handler in the memory backend (T5); §5/§7 copy and invariant 7 restated; final-gate regression (e) added.
3. **Pricing? — UNCHANGED, owner-approved.** “The pricing is still going to be the same how it calculates in the system.” Fares keep reading the primary-marker mirror (`terminals.km_marker`); no ticket-time post choice, no re-pricing anything derived from posts or route types.
4. **Duplicate rule? — SAME NAME ALLOWED, SAME KM NOT, owner-approved.** “Allow same name but not same km.” Implemented as §3 invariant 4 + T4/T6: refusal only on equal `km_marker` within `(kind, parent_terminal_id, municipality_id)`; the `Unassigned` (NULL parent) group is one scope, as are NULL-municipality places within a parent.
5. **Screenshot? — IGNORED, owner-approved.** “Ignore.” Proceed on the current screen recipes (§1 row 6).
6. **Route-type semantics? — OWNER-DEFINED (2026-12-06), recorded verbatim in §3A:**
   - **Inner Cities** — a bus-service label/tag for the **traditional route**: coverage spans the entire A→B route, and the run may take a longer traditional alignment before reaching the destination — e.g. a Sta. Cruz bus going to Caloocan may route via Bataan or San Fernando first, then on to Caloocan. Its covered places/KM posts are everything the traditional alignment passes.
   - **Express** — coverage of the full origin province run (e.g. all of Zambales), **then the expressway (SCTEX, then NLEX)**. Covered posts are the provincial stops up to the expressway entry plus the endpoints — the expressway stretch itself has no intermediate served posts.
   - **Point-to-Point** — starts at the origin terminal and ends at the destination terminal as a **direct trip** that does **not** serve intermediate KM posts: e.g. Cubao → Baguio does **not** cover (no drop-off at) Dau or Dagupan places.
   - **User-grouped:** “these 3 depends on the users how it group the places and terminals then add the tag of inner, express and P2P” — the app stores whatever grouping the operator defines per named route; the type is that operator-assigned tag. The system never infers a route's type or coverage from distances or terminal pairs.
   - (Earlier A/B/C answers still hold: named coverages linked to trips; three-type classification; ticket rules unchanged.)

Additional defaults taken (say if any is wrong): municipality CRUD reachable from the place editor's picker (no third tab); place names keep the comma refusal; km posts carry no comma refusal; seeded demo gains 2 places (T14); **existing SCTEX `uses_sctex` is not auto-converted to Express route coverage**; route coverage tables start empty unless you supply terminal/place/KM-post mappings (e.g. the Sta. Cruz → Pasay route and its covered stops); terminals are endpoints/headers, places/KM posts are covered stops; trip route adoption is optional (NULL = today's behaviour).

---

*Plan by inspection of: `src/data/{schema,konduktStore,tripTicketsStore}.ts`, `src/lib/{storeSchema,barangayConfigState,terminalConfigState,terminalEditorState,addTicketFare,transferState,transferRegistry,transferPdf,useConfigTransfer,barangayPickerState,seedData}.ts`, `src/screens/{BarangayConfigScreen,BarangayEditor,TerminalConfigScreen,TerminalEditorScreen,SettingsScreen,HomeScreen}.tsx`, `App.tsx`, `eslint.config.js`, `package.json`. No files were changed in producing this plan.*

...[truncated 10316 chars]


## 9. Owner correction — flat places, no terminal/municipality grouping (latest, overrides §5

Latest owner instructions supersede the earlier grouping design:

- **Terminals are not repeated here.** The separate Terminal Configuration screen owns terminal create/edit; Coverage screen has only **Places & KM Posts** and **Routes** tabs.
- **Places are flat.** No barangay/municipality grouping in the Places list. A place is just a place with a registered KM and optional KM posts.
- **Route coverage covers places directly.** The Routes sheet offers **COVER ALL PLACES** plus a flat per-place checkbox list and per-KM-post checkboxes. No municipality intermediate step.
- Place editor hides the municipality and terminal pickers; those links remain stored for existing rows and are never cleared. New places can be saved unlinked.

No schema change. Data relationships stay additive and non-destructive.
