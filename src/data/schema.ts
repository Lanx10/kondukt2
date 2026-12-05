/**
 * Row shapes of the local SQLite store (`kondukt.db`).
 *
 * Types only — no `expo-sqlite` import — so the pure mapper and its tests can
 * run under plain `tsx` without pulling the native module. Column names match
 * the database exactly (`SELECT *` feeds these directly); money columns are
 * integer centavos and distance is integer thousandths of a kilometre.
 */

/** Lifecycle of a trip in the store. */
export type TripStatusRecord = 'ACTIVE' | 'COMPLETED';

/**
 * Which of the two registries a stop belongs to.
 *
 * One table holds both collections — `terminals` has always been the stop
 * registry the trip reader, the ticket picker and the Barangay Picker read —
 * and until now nothing said WHICH module a row came from, so Terminal
 * Configuration and Barangay Configuration listed the same rows: a screen
 * bug the driver reported as "the two configurations are displaying the
 * same". The column is the discriminator, written by the editor that creates
 * the row and never moved by an edit, so a record stays where it was filed.
 *
 * Reads that serve a flow (trip route, ticket stops) still take every stop,
 * whatever the kind: a route and its boardings are priced off the same km
 * markers, and splitting them would strand an install whose stops were all
 * created by one module.
 */
export type TerminalKind = 'TERMINAL' | 'BARANGAY';

/** A configured stop. `km_marker` is integer thousandths of a km. */
export type TerminalRowRecord = {
  id: number;
  name: string;
  km_marker: number;
  is_active: number;
  /** The municipality grouping this stop belongs to; null when unlinked. */
  municipality_id: number | null;
  /** The registry this stop was filed under — see `TerminalKind`. */
  kind: TerminalKind;
  /** Owning terminal for a place (BARANGAY) row; null = Unassigned. */
  parent_terminal_id?: number | null;
};

export type PlaceKmPostRowRecord = {
  id: number;
  place_id: number;
  label: string;
  km_marker: number;
  is_active: number;
  is_primary: number;
};

export type RouteType = 'INNER_CITIES' | 'EXPRESS' | 'POINT_TO_POINT';

export type RouteCoverageRowRecord = {
  id: number;
  name: string;
  route_type: RouteType;
  origin_terminal_id: number;
  destination_terminal_id: number;
  is_active: number;
};

export type RouteCoveragePlaceRowRecord = {
  route_coverage_id: number;
  place_id: number;
  sort_order: number;
};

export type RouteCoverageKmPostRowRecord = {
  route_coverage_id: number;
  km_post_id: number;
  sort_order: number;
};

/**
 * A grouping of barangays. Added for the Barangay Configuration screen —
 * the Barangay Picker's registry stays the `terminals` table.
 */
export type MunicipalityRowRecord = {
  id: number;
  name: string;
  province: string;
  is_active: number;
};

export type PassengerType = 'REGULAR' | 'STUDENT' | 'SENIOR_CITIZEN' | 'PWD';

export type TripRowRecord = {
  id: number;
  /** Public display number — the one screens show. Unique. */
  trip_number: string;
  /** Location as recorded when the trip started, e.g. "Santa Cruz, Olongapo". */
  origin_location_snapshot: string;
  destination_location_snapshot: string;
  /** Epoch millis. */
  started_at: number;
  /** Null while the trip is running. */
  ended_at: number | null;
  /** Integer thousandths of a km (86200 → 86.200 km). */
  distance_km_milli: number;
  status: TripStatusRecord;
  /** 1 when the trip runs on the express way, 0 on the ordinary road. */
  uses_sctex: number;
  /** Named route coverage adopted at trip start; null = none (all legacy trips). */
  route_coverage_id?: number | null;
  route_name_snapshot?: string | null;
  route_type_snapshot?: string | null;
};

export type TicketRowRecord = {
  id: number;
  trip_id: number;
  /** Epoch millis. */
  created_at: number;
  origin_location_snapshot: string;
  destination_location_snapshot: string;
  passenger_type: PassengerType;
  passenger_quantity: number;
  /** Centavos. */
  final_fare_per_passenger: number;
  /** Centavos. */
  total_fare: number;
};
