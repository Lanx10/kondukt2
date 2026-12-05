import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassCard } from '../components/GlassCard';
import { Sheet } from '../components/BottomSheet';
import { ConfigSearchRow, ConfigTransferSheet } from '../components/ConfigTransferSheet';
import { useConfigTransfer } from '../lib/useConfigTransfer';
import { BARANGAY_REGISTRY } from '../lib/transferRegistry';
import { SectionChrome } from '../components/SectionChrome';
import { maxContentWidth, radius, space, type, type KonduktTheme } from '../theme';
import { useThemedStyles } from '../lib/useThemedStyles';
import {
  deactivateKmPost,
  deactivateRouteCoverage,
  fetchAllMunicipalities,
  fetchAllTerminals,
  fetchKmPosts,
  fetchRouteCoverageKmPosts,
  fetchRouteCoveragePlaces,
  fetchRouteCoverages,
  saveKmPost,
  saveRouteCoverage,
  subscribeToTrips,
} from '../data/tripTicketsStore';
import type {
  MunicipalityRowRecord,
  PlaceKmPostRowRecord,
  RouteCoverageRowRecord,
  RouteType,
  TerminalRowRecord,
} from '../data/schema';
import {
  coverageTypeBadges,
  coveredStopsInOrder,
  placeCountByTerminal,
  postsForPlace,
  routeTypeLabel,
} from '../lib/routeCoverageState';
import { formatScaled, SCALE_KM } from '../lib/fareFormat';

export type CoverageConfigScreenProps = {
  onBack: () => void;
  onOpenBarangayEditor: (barangayId: number | null) => void;
  onOpenMunicipalityEditor: (municipalityId: number | null) => void;
  onOpenTerminalEditor: (terminalId: number | null) => void;
};

type Tab = 'TERMINALS' | 'PLACES' | 'ROUTES';
type Overlay =
  | { kind: 'terminal'; id: number }
  | { kind: 'place'; id: number }
  | { kind: 'post'; placeId: number; postId: number | null }
  | { kind: 'postConfirm'; postId: number }
  | { kind: 'route'; id: number | null }
  | { kind: 'routeDetail'; id: number }
  | { kind: 'transfer' };

const fmtKm = (milli: number): string => `${formatScaled(milli, SCALE_KM)} KM`;

export function CoverageConfigScreen({
  onBack,
  onOpenBarangayEditor,
  onOpenMunicipalityEditor,
  onOpenTerminalEditor,
}: CoverageConfigScreenProps) {
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();

  const [tab, setTab] = useState<Tab>('TERMINALS');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [terminals, setTerminals] = useState<TerminalRowRecord[] | null>(null);
  const [places, setPlaces] = useState<TerminalRowRecord[] | null>(null);
  const [municipalities, setMunicipalities] = useState<MunicipalityRowRecord[] | null>(null);
  const [posts, setPosts] = useState<PlaceKmPostRowRecord[]>([]);
  const [routes, setRoutes] = useState<RouteCoverageRowRecord[]>([]);
  const [placeLinks, setPlaceLinks] = useState<Awaited<ReturnType<typeof fetchRouteCoveragePlaces>>>([]);
  const [postLinks, setPostLinks] = useState<Awaited<ReturnType<typeof fetchRouteCoverageKmPosts>>>([]);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [t, p, m, kp, rc, rpl, rpk] = await Promise.all([
        fetchAllTerminals('TERMINAL'),
        fetchAllTerminals('BARANGAY'),
        fetchAllMunicipalities(),
        fetchKmPosts(),
        fetchRouteCoverages(),
        fetchRouteCoveragePlaces(),
        fetchRouteCoverageKmPosts(),
      ]);
      setTerminals(t); setPlaces(p); setMunicipalities(m);
      setPosts(kp); setRoutes(rc); setPlaceLinks(rpl); setPostLinks(rpk);
      setLoadError(null);
    } catch {
      setLoadError('Unable to load coverage configuration.');
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- first load on mount
    void load();
    const unsub = subscribeToTrips(() => void load());
    return unsub;
  }, [load]);

  const isLoading = terminals === null || places === null;
  const byStatus = <T extends { is_active: number }>(rows: T[]): T[] =>
    status === 'ALL' ? rows : rows.filter((r) => (r.is_active === 1) === (status === 'ACTIVE'));
  const q = query.trim().toLowerCase();
  const matchQ = (s: string) => q === '' || s.toLowerCase().includes(q);

  const shownTerminals = useMemo(
    () => byStatus((terminals ?? []).filter((t) => matchQ(t.name))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [terminals, q, status],
  );
  const shownPlaces = useMemo(
    () => byStatus((places ?? []).filter((p) => matchQ(p.name))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [places, q, status],
  );
  const shownRoutes = useMemo(
    () => byStatus((routes ?? []).filter((r) => matchQ(r.name) || matchQ(routeTypeLabel(r.route_type)))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [routes, q, status],
  );

  const counts = placeCountByTerminal(places ?? []);
  const transfer = useConfigTransfer({
    registry: BARANGAY_REGISTRY,
    municipalities: municipalities ?? [],
    stops: places ?? [],
    allTerminals: [...(terminals ?? []), ...(places ?? [])],
    extra: {
      kmPosts: posts,
      routeCoverages: routes,
      allTerminals: [...(terminals ?? []), ...(places ?? [])],
      routePlaces: placeLinks,
      routePosts: postLinks,
    },
  });
  const termName = (id: number) => terminals?.find((t) => t.id === id)?.name ?? `Terminal ${id}`;

  const onDeactivatePost = async (postId: number) => {
    const r = await deactivateKmPost(postId);
    setOverlay(null);
    setNotice(r.kind === 'deactivated' ? 'KM post deactivated.' : r.kind === 'lastActive' ? r.reason : 'Unable to deactivate KM post.');
    void load();
  };

  const body = (() => {
    if (isLoading) return <Text style={styles.dim}>Loading…</Text>;
    if (loadError) return <Text style={styles.dim}>{loadError}</Text>;
    if (tab === 'TERMINALS') {
      return (
        <View style={styles.list}>
          {shownTerminals.map((t) => (
            <GlassCard key={t.id} cornerRadius={radius.glass} style={styles.row} onPress={() => setOverlay({ kind: 'terminal', id: t.id })} accessibilityRole="button" accessibilityLabel={`${t.name}, ${counts[t.id] ?? 0} places. Opens terminal.`}>
              <View>
                <Text style={styles.rowTitle}>{t.name}</Text>
                <Text style={styles.rowValue}>{fmtKm(t.km_marker)} · {counts[t.id] ?? 0} {(counts[t.id] ?? 0) === 1 ? 'place' : 'places'} · {t.is_active === 1 ? 'ACTIVE' : 'INACTIVE'}</Text>
              </View>
            </GlassCard>
          ))}
          {shownTerminals.length === 0 ? <Text style={styles.dim}>No terminals match.</Text> : null}
          <Pressable style={styles.cta} onPress={() => onOpenTerminalEditor(null)} accessibilityRole="button" accessibilityLabel="Add terminal">
            <Text style={styles.ctaText}>ADD TERMINAL</Text>
          </Pressable>
          <Text style={styles.hint}>Terminal create/edit stays in Terminal Configuration.</Text>
        </View>
      );
    }
    if (tab === 'PLACES') {
      const grouped = new Map<string, TerminalRowRecord[]>();
      for (const p of shownPlaces) {
        const key = p.parent_terminal_id == null ? 'Unassigned' : termName(p.parent_terminal_id);
        grouped.set(key, [...(grouped.get(key) ?? []), p]);
      }
      return (
        <View style={styles.list}>
          {[...grouped.entries()].map(([group, rows]) => (
            <View key={group}>
              <Text style={styles.groupHead}>{group.toUpperCase()} · {rows.length}</Text>
              {rows.map((p) => {
                const myPosts = postsForPlace(posts, p.id);
                return (
                  <GlassCard key={p.id} cornerRadius={radius.glass} style={styles.row} onPress={() => setOverlay({ kind: 'place', id: p.id })} accessibilityRole="button" accessibilityLabel={`${p.name}, ${myPosts.length} KM posts`}>
                    <View>
                      <Text style={styles.rowTitle}>{p.name}</Text>
                      <Text style={styles.rowValue}>{fmtKm(p.km_marker)} · {myPosts.length} KM {(myPosts.length) === 1 ? 'post' : 'posts'} · {p.is_active === 1 ? 'ACTIVE' : 'INACTIVE'}</Text>
                    </View>
                  </GlassCard>
                );
              })}
            </View>
          ))}
          {shownPlaces.length === 0 ? <Text style={styles.dim}>No places match.</Text> : null}
          <Pressable style={styles.cta} onPress={() => onOpenBarangayEditor(null)} accessibilityRole="button" accessibilityLabel="Add place">
            <Text style={styles.ctaText}>ADD PLACE</Text>
          </Pressable>
          <Pressable style={styles.secondary} onPress={() => onOpenMunicipalityEditor(null)} accessibilityRole="button" accessibilityLabel="Add municipality">
            <Text style={styles.secondaryText}>ADD MUNICIPALITY</Text>
          </Pressable>
        </View>
      );
    }
    return (
      <View style={styles.list}>
        {shownRoutes.map((r) => (
          <GlassCard key={r.id} cornerRadius={radius.glass} style={styles.row} onPress={() => setOverlay({ kind: 'routeDetail', id: r.id })} accessibilityRole="button" accessibilityLabel={`${r.name}, ${routeTypeLabel(r.route_type)}`}>
            <View>
              <Text style={styles.rowTitle}>{r.name}</Text>
              <Text style={styles.rowValue}>{routeTypeLabel(r.route_type)} · {termName(r.origin_terminal_id)} → {termName(r.destination_terminal_id)} · {r.is_active === 1 ? 'ACTIVE' : 'INACTIVE'}</Text>
            </View>
          </GlassCard>
        ))}
        {shownRoutes.length === 0 ? <Text style={styles.dim}>No route coverages yet. Add one to tag its covered places.</Text> : null}
        <Pressable style={styles.cta} onPress={() => setOverlay({ kind: 'route', id: null })} accessibilityRole="button" accessibilityLabel="Add route coverage">
          <Text style={styles.ctaText}>ADD ROUTE COVERAGE</Text>
        </Pressable>
      </View>
    );
  })();

  const placeTarget = overlay?.kind === 'place' ? (places ?? []).find((p) => p.id === overlay.id) : undefined;
  const terminalTarget = overlay?.kind === 'terminal' ? (terminals ?? []).find((t) => t.id === overlay.id) : undefined;
  const routeTarget = overlay?.kind === 'routeDetail' ? (routes ?? []).find((r) => r.id === overlay.id) : undefined;

  return (
    <View style={styles.root}>
      <SectionChrome title="Terminal & Route Coverage" subtitle={isLoading ? 'Loading' : `${terminals?.length ?? 0} terminals · ${places?.length ?? 0} places · ${routes.length} routes`} onBack={onBack} insets={insets} backLabel="Back to settings">
        <ScrollView contentContainerStyle={[styles.column, { paddingBottom: insets.bottom + space(8) }]} keyboardShouldPersistTaps="handled">
          {notice ? <Text style={styles.notice}>{notice}</Text> : null}
          <View style={styles.segment}>
            {([['TERMINALS', 'Terminals'], ['PLACES', 'Places & KM Posts'], ['ROUTES', 'Routes']] as [Tab, string][]).map(([key, label]) => (
              <Pressable key={key} style={[styles.segBtn, tab === key && styles.segBtnOn]} onPress={() => setTab(key)} accessibilityRole="tab" accessibilityState={{ selected: tab === key }} accessibilityLabel={label}>
                <Text style={[styles.segText, tab === key && styles.segTextOn]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <ConfigSearchRow
            value={query}
            onChangeText={setQuery}
            placeholder={tab === 'TERMINALS' ? 'Terminal name' : tab === 'PLACES' ? 'Place name' : 'Route name or type'}
            accessibilityLabel={tab === 'TERMINALS' ? 'Search terminals' : tab === 'PLACES' ? 'Search places' : 'Search routes'}
            transferLabel="Import / Export"
            transferTestID="cov-transfer"
            onOpenTransfer={() => setOverlay({ kind: 'transfer' })}
          />
          <View style={styles.filterRow}>
            {(['ALL', 'ACTIVE', 'INACTIVE'] as const).map((s) => (
              <Pressable key={s} style={[styles.chip, status === s && styles.chipOn]} onPress={() => setStatus(s)} accessibilityRole="button" accessibilityState={{ selected: status === s }} accessibilityLabel={`${s} filter`}>
                <Text style={[styles.chipText, status === s && styles.chipTextOn]}>{s}</Text>
              </Pressable>
            ))}
          </View>
          {body}
        </ScrollView>
      </SectionChrome>

      {overlay?.kind === 'terminal' && terminalTarget ? (
        <Sheet kind="cov-terminal" title={terminalTarget.name} subtitle={`${fmtKm(terminalTarget.km_marker)} · ${counts[terminalTarget.id] ?? 0} places`} onClose={() => setOverlay(null)}>
          <View style={styles.sheetBody}>
            <Text style={styles.sheetLabel}>PLACES</Text>
            {(places ?? []).filter((p) => p.parent_terminal_id === terminalTarget.id).map((p) => (
              <Pressable key={p.id} onPress={() => setOverlay({ kind: 'place', id: p.id })} accessibilityRole="button" accessibilityLabel={`Open ${p.name}`}>
                <Text style={styles.sheetRow}>{p.name} · {fmtKm(p.km_marker)}</Text>
              </Pressable>
            ))}
            {(places ?? []).filter((p) => p.parent_terminal_id === terminalTarget.id).length === 0 ? <Text style={styles.dim}>No places assigned.</Text> : null}
            <Text style={styles.sheetLabel}>ROUTES</Text>
            {routes.filter((r) => r.origin_terminal_id === terminalTarget.id || r.destination_terminal_id === terminalTarget.id).map((r) => (
              <Pressable key={r.id} onPress={() => setOverlay({ kind: 'routeDetail', id: r.id })} accessibilityRole="button" accessibilityLabel={`Open route ${r.name}`}>
                <Text style={styles.sheetRow}>{r.name} · {routeTypeLabel(r.route_type)}</Text>
              </Pressable>
            ))}
            <Pressable style={styles.cta} onPress={() => { setOverlay(null); onOpenTerminalEditor(terminalTarget.id); }} accessibilityRole="button" accessibilityLabel="Edit terminal">
              <Text style={styles.ctaText}>EDIT TERMINAL</Text>
            </Pressable>
          </View>
        </Sheet>
      ) : null}

      {overlay?.kind === 'place' && placeTarget ? (
        <Sheet kind="cov-place" title={placeTarget.name} subtitle={`${placeTarget.parent_terminal_id == null ? 'Unassigned' : termName(placeTarget.parent_terminal_id)} · ${fmtKm(placeTarget.km_marker)} · ${placeTarget.is_active === 1 ? 'ACTIVE' : 'INACTIVE'}`} onClose={() => setOverlay(null)}>
          <View style={styles.sheetBody}>
            <Text style={styles.sheetLabel}>KM POSTS</Text>
            {postsForPlace(posts, placeTarget.id).map((post) => (
              <View key={post.id} style={styles.postRow}>
                <Text style={styles.sheetRow}>{post.label} · {fmtKm(post.km_marker)}{post.is_primary === 1 ? ' · PRIMARY' : ''}{post.is_active !== 1 ? ' · INACTIVE' : ''} · {coverageTypeBadges(post.id, routes, postLinks).map(routeTypeLabel).join(', ')}</Text>
                <Pressable onPress={() => setOverlay({ kind: 'post', placeId: placeTarget.id, postId: post.id })} accessibilityRole="button" accessibilityLabel={`Edit KM post ${post.label}`}>
                  <Text style={styles.miniBtn}>EDIT</Text>
                </Pressable>
                {post.is_active === 1 ? (
                  <Pressable onPress={() => setOverlay({ kind: 'postConfirm', postId: post.id })} accessibilityRole="button" accessibilityLabel={`Deactivate KM post ${post.label}`}>
                    <Text style={styles.miniBtn}>DEACTIVATE</Text>
                  </Pressable>
                ) : null}
              </View>
            ))}
            {postsForPlace(posts, placeTarget.id).length === 0 ? <Text style={styles.dim}>No KM posts yet — this place prices from its registered KM.</Text> : null}
            <Pressable style={styles.cta} onPress={() => setOverlay({ kind: 'post', placeId: placeTarget.id, postId: null })} accessibilityRole="button" accessibilityLabel="Add KM post">
              <Text style={styles.ctaText}>ADD KM POST</Text>
            </Pressable>
            <Pressable style={styles.secondary} onPress={() => { setOverlay(null); onOpenBarangayEditor(placeTarget.id); }} accessibilityRole="button" accessibilityLabel="Edit place">
              <Text style={styles.secondaryText}>EDIT PLACE</Text>
            </Pressable>
          </View>
        </Sheet>
      ) : null}

      {overlay?.kind === 'post' ? (
        <KmPostSheet
          place={places?.find((p) => p.id === overlay.placeId) ?? null}
          post={posts.find((p) => p.id === overlay.postId) ?? null}
          onClose={() => setOverlay({ kind: 'place', id: overlay.placeId })}
          onSaved={() => { setOverlay({ kind: 'place', id: overlay.placeId }); void load(); }}
        />
      ) : null}

      {overlay?.kind === 'postConfirm' ? (
        <Sheet kind="cov-post-confirm" title="Deactivate KM post?" subtitle="The post stays in history; the earliest remaining post becomes primary. Nothing is deleted." onClose={() => setOverlay(null)}>
          <View style={styles.sheetBody}>
            <Pressable style={styles.cta} onPress={() => void onDeactivatePost(overlay.postId)} accessibilityRole="button" accessibilityLabel="Confirm deactivate KM post">
              <Text style={styles.ctaText}>DEACTIVATE</Text>
            </Pressable>
          </View>
        </Sheet>
      ) : null}

      {overlay?.kind === 'routeDetail' && routeTarget ? (
        <Sheet kind="cov-route" title={routeTarget.name} subtitle={`${routeTypeLabel(routeTarget.route_type)} · ${termName(routeTarget.origin_terminal_id)} → ${termName(routeTarget.destination_terminal_id)}`} onClose={() => setOverlay(null)}>
          <View style={styles.sheetBody}>
            <Text style={styles.sheetLabel}>COVERED STOPS, IN ORDER</Text>
            {coveredStopsInOrder({ coverageId: routeTarget.id, places: places ?? [], posts, placeLinks, postLinks }).map((s, i) => (
              <Text key={i} style={styles.sheetRow}>{s.place?.name ?? '—'}{s.post ? ` — ${s.post.label} · ${fmtKm(s.post.km_marker)}` : ''}</Text>
            ))}
            {coveredStopsInOrder({ coverageId: routeTarget.id, places: places ?? [], posts, placeLinks, postLinks }).length === 0 ? <Text style={styles.dim}>Direct trip — no intermediate stops covered.</Text> : null}
            <Pressable style={styles.cta} onPress={() => setOverlay({ kind: 'route', id: routeTarget.id })} accessibilityRole="button" accessibilityLabel="Edit route coverage">
              <Text style={styles.ctaText}>EDIT</Text>
            </Pressable>
            {routeTarget.is_active === 1 ? (
              <Pressable style={styles.secondary} onPress={() => { void deactivateRouteCoverage(routeTarget.id).then(() => { setOverlay(null); void load(); }); }} accessibilityRole="button" accessibilityLabel="Deactivate route coverage">
                <Text style={styles.secondaryText}>DEACTIVATE</Text>
              </Pressable>
            ) : null}
          </View>
        </Sheet>
      ) : null}

      {overlay?.kind === 'transfer' ? (
        <ConfigTransferSheet {...transfer.sheetProps} onClose={() => setOverlay(null)} />
      ) : null}

      {overlay?.kind === 'route' ? (
        <RouteCoverageSheet
          route={overlay.id === null ? null : routes.find((r) => r.id === overlay.id) ?? null}
          terminals={terminals ?? []}
          places={places ?? []}
          posts={posts}
          initialPlaceIds={overlay.id === null ? [] : placeLinks.filter((l) => l.route_coverage_id === overlay.id).map((l) => l.place_id)}
          initialPostIds={overlay.id === null ? [] : postLinks.filter((l) => l.route_coverage_id === overlay.id).map((l) => l.km_post_id)}
          onClose={() => setOverlay(null)}
          onSaved={() => { setOverlay(null); void load(); }}
        />
      ) : null}
    </View>
  );
}

function KmPostSheet({ place, post, onClose, onSaved }: {
  place: TerminalRowRecord | null;
  post: PlaceKmPostRowRecord | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const [label, setLabel] = useState(post?.label ?? '');
  const [km, setKm] = useState(post ? formatScaled(post.km_marker, SCALE_KM) : '');
  const [primary, setPrimary] = useState(post?.is_primary === 1 || post === null);
  const [insideKm, setInsideKm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!place || saving) return;
    const milli = Math.round(parseFloat(km.replace(/,/g, '')) * 1000);
    if (!label.trim()) { setError('Enter a KM post label.'); return; }
    if (!Number.isFinite(milli) || milli < 0) { setError('Enter a valid KM marker.'); return; }
    setSaving(true);
    const r = await saveKmPost({ id: post?.id ?? null, place_id: place.id, label: label.trim(), km_marker: milli, is_primary: primary, is_active: post?.is_active === 0 ? 0 : 1 });
    setSaving(false);
    if (r.kind === 'saved') onSaved();
    else setError(r.kind === 'rejected' ? r.reason : 'Unable to save KM post.');
  };

  return (
    <Sheet kind="cov-post-edit" title={post ? 'Edit KM post' : 'Add KM post'} subtitle={place?.name} onClose={onClose}>
      <View style={styles.sheetBody}>
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        <Text style={styles.fieldLabel}>LABEL</Text>
        <TextInput style={styles.input} value={label} onChangeText={setLabel} placeholder="e.g. Market stop" accessibilityLabel="KM post label" />
        <Text style={styles.fieldLabel}>KM MARKER</Text>
        <TextInput style={[styles.input, insideKm && styles.inputKm]} value={km} onChangeText={(v) => { setKm(v.replace(/[^0-9.]/g, '')); setInsideKm(true); }} onBlur={() => setInsideKm(false)} placeholder="233.8" keyboardType="decimal-pad" accessibilityLabel="KM marker" />
        <Pressable onPress={() => setPrimary((v) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: primary }} accessibilityLabel="Primary KM post">
          <Text style={styles.sheetRow}>{primary ? '☑' : '☐'} Primary (used for pricing)</Text>
        </Pressable>
        <Pressable style={styles.cta} onPress={() => void save()} accessibilityRole="button" accessibilityLabel="Save KM post">
          <Text style={styles.ctaText}>{saving ? 'SAVING…' : 'SAVE'}</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

function RouteCoverageSheet({ route, terminals, places, posts, initialPlaceIds, initialPostIds, onClose, onSaved }: {
  route: RouteCoverageRowRecord | null;
  terminals: TerminalRowRecord[];
  places: TerminalRowRecord[];
  posts: PlaceKmPostRowRecord[];
  initialPlaceIds: number[];
  initialPostIds: number[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const [name, setName] = useState(route?.name ?? '');
  const [type, setType] = useState<RouteType>(route?.route_type ?? 'INNER_CITIES');
  const [originId, setOriginId] = useState<number | null>(route?.origin_terminal_id ?? null);
  const [destId, setDestId] = useState<number | null>(route?.destination_terminal_id ?? null);
  const [placeIds, setPlaceIds] = useState<number[]>(initialPlaceIds);
  const [postIds, setPostIds] = useState<number[]>(initialPostIds);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const togglePlace = (id: number) => {
    setPlaceIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
    setPostIds((cur) => cur.filter((pid) => posts.find((p) => p.id === pid)?.place_id !== id || placeIds.includes(id)));
  };
  const togglePost = (id: number) => setPostIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const save = async () => {
    if (saving) return;
    if (!name.trim()) { setError('Enter a route name.'); return; }
    if (originId === null || destId === null) { setError('Choose origin and destination terminals.'); return; }
    setSaving(true);
    const r = await saveRouteCoverage({ id: route?.id ?? null, name: name.trim(), route_type: type, origin_terminal_id: originId, destination_terminal_id: destId, is_active: route?.is_active === 0 ? 0 : 1, place_ids: placeIds, km_post_ids: postIds.filter((pid) => placeIds.includes(posts.find((p) => p.id === pid)?.place_id ?? -1)) });
    setSaving(false);
    if (r.kind === 'saved') onSaved();
    else setError(r.kind === 'rejected' ? r.reason : 'Unable to save route coverage.');
  };

  return (
    <Sheet kind="cov-route-edit" title={route ? 'Edit route coverage' : 'Add route coverage'} subtitle="Group the places this route covers, then tag its type" onClose={onClose}>
      <ScrollView style={styles.sheetScroll} keyboardShouldPersistTaps="handled">
        <View style={styles.sheetBody}>
          {error ? <Text style={styles.errorText}>{error}</Text> : null}
          <Text style={styles.fieldLabel}>NAME</Text>
          <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="e.g. Sta. Cruz to Pasay" accessibilityLabel="Route name" />
          <Text style={styles.fieldLabel}>TYPE</Text>
          <View style={styles.filterRow}>
            {(['INNER_CITIES', 'EXPRESS', 'POINT_TO_POINT'] as RouteType[]).map((t) => (
              <Pressable key={t} style={[styles.chip, type === t && styles.chipOn]} onPress={() => setType(t)} accessibilityRole="button" accessibilityState={{ selected: type === t }} accessibilityLabel={`${routeTypeLabel(t)} type`}>
                <Text style={[styles.chipText, type === t && styles.chipTextOn]}>{routeTypeLabel(t)}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.fieldLabel}>ORIGIN TERMINAL</Text>
          <View style={styles.filterRow}>
            {terminals.map((t) => (
              <Pressable key={t.id} style={[styles.chip, originId === t.id && styles.chipOn]} onPress={() => setOriginId(t.id)} accessibilityRole="button" accessibilityState={{ selected: originId === t.id }} accessibilityLabel={`Origin ${t.name}`}>
                <Text style={[styles.chipText, originId === t.id && styles.chipTextOn]}>{t.name}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.fieldLabel}>DESTINATION TERMINAL</Text>
          <View style={styles.filterRow}>
            {terminals.map((t) => (
              <Pressable key={t.id} style={[styles.chip, destId === t.id && styles.chipOn]} onPress={() => setDestId(t.id)} accessibilityRole="button" accessibilityState={{ selected: destId === t.id }} accessibilityLabel={`Destination ${t.name}`}>
                <Text style={[styles.chipText, destId === t.id && styles.chipTextOn]}>{t.name}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.fieldLabel}>COVERED PLACES</Text>
          {places.map((p) => (
            <Pressable key={p.id} onPress={() => togglePlace(p.id)} accessibilityRole="checkbox" accessibilityState={{ checked: placeIds.includes(p.id) }} accessibilityLabel={`Cover place ${p.name}`}>
              <Text style={styles.sheetRow}>{placeIds.includes(p.id) ? '☑' : '☐'} {p.name}</Text>
            </Pressable>
          ))}
          <Text style={styles.fieldLabel}>COVERED KM POSTS</Text>
          {posts.filter((p) => placeIds.includes(p.place_id)).map((p) => (
            <Pressable key={p.id} onPress={() => togglePost(p.id)} accessibilityRole="checkbox" accessibilityState={{ checked: postIds.includes(p.id) }} accessibilityLabel={`Cover KM post ${p.label}`}>
              <Text style={styles.sheetRow}>{postIds.includes(p.id) ? '☑' : '☐'} {p.label} · {fmtKm(p.km_marker)}</Text>
            </Pressable>
          ))}
          <Pressable style={styles.cta} onPress={() => void save()} accessibilityRole="button" accessibilityLabel="Save route coverage">
            <Text style={styles.ctaText}>{saving ? 'SAVING…' : 'SAVE'}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </Sheet>
  );
}

const makeStyles = (theme: KonduktTheme) =>
  StyleSheet.create({
    root: { flex: 1 },
    column: { width: '100%', maxWidth: maxContentWidth, alignSelf: 'center', paddingHorizontal: space(4), gap: space(3) },
    dim: { ...type.bodyMedium, color: theme.palette.onSurfaceVariant },
    notice: { ...type.bodyMedium, color: theme.palette.primary },
    segment: { flexDirection: 'row', gap: space(1), flexWrap: 'wrap' },
    segBtn: { paddingHorizontal: space(3), paddingVertical: space(2), borderRadius: radius.full, borderWidth: 1, borderColor: theme.palette.outline },
    segBtnOn: { backgroundColor: theme.palette.primary, borderColor: theme.palette.primary },
    segText: { ...type.labelLarge, color: theme.palette.onSurfaceVariant },
    segTextOn: { color: theme.palette.onPrimary },
    filterRow: { flexDirection: 'row', gap: space(2), flexWrap: 'wrap' },
    chip: { paddingHorizontal: space(3), paddingVertical: space(1.5), borderRadius: 999, borderWidth: 1, borderColor: theme.palette.outline },
    chipOn: { backgroundColor: theme.palette.primary, borderColor: theme.palette.primary },
    chipText: { ...type.labelLarge, color: theme.palette.onSurfaceVariant },
    chipTextOn: { color: theme.palette.onPrimary },
    list: { gap: space(2) },
    row: { padding: space(3) },
    rowTitle: { ...type.titleMedium, color: theme.palette.onSurface },
    rowValue: { ...type.bodySmall, color: theme.palette.onSurfaceVariant },
    groupHead: { ...type.labelLarge, color: theme.palette.onSurfaceVariant, marginTop: space(2) },
    cta: { backgroundColor: theme.palette.primary, borderRadius: radius.full, paddingVertical: space(3), alignItems: 'center', marginTop: space(2) },
    ctaText: { ...type.labelLarge, color: theme.palette.onPrimary },
    secondary: { borderWidth: 1, borderColor: theme.palette.outline, borderRadius: radius.full, paddingVertical: space(2.5), alignItems: 'center', marginTop: space(2) },
    secondaryText: { ...type.labelLarge, color: theme.palette.onSurface },
    hint: { ...type.bodySmall, color: theme.palette.onSurfaceVariant },
    sheetBody: { gap: space(2), paddingBottom: space(2) },
    sheetScroll: { maxHeight: 460 },
    sheetLabel: { ...type.labelLarge, color: theme.palette.onSurfaceVariant, marginTop: space(2) },
    sheetRow: { ...type.bodyMedium, color: theme.palette.onSurface, paddingVertical: space(1) },
    postRow: { flexDirection: 'row', alignItems: 'center', gap: space(3), flexWrap: 'wrap' },
    miniBtn: { ...type.labelLarge, color: theme.palette.primary },
    fieldLabel: { ...type.labelLarge, color: theme.palette.onSurfaceVariant, marginTop: space(2) },
    input: { borderWidth: 1, borderColor: theme.palette.outline, borderRadius: radius.medium, padding: space(3), color: theme.palette.onSurface, ...type.bodyMedium },
    inputKm: {},
    errorText: { ...type.bodyMedium, color: theme.palette.error },
  });
