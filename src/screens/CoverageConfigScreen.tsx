import { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassBackdrop } from '../components/GlassBackdrop';
import { GlassCard } from '../components/GlassCard';
import { DetailCard, DetailRow, Sheet } from '../components/BottomSheet';
import { ConfigSearchRow, ConfigTransferSheet } from '../components/ConfigTransferSheet';
import { SectionChrome } from '../components/SectionChrome';
import { Icon } from '../icons';
import {
  maxContentWidth,
  onPrimarySolid,
  radius,
  space,
  type,
  type KonduktTheme,
} from '../theme';
import { useKonduktTheme } from '../lib/themeContext';
import { useThemedStyles } from '../lib/useThemedStyles';
import { locationCountLabel } from '../lib/barangayConfigState';
import { takeScreenFlash } from '../lib/screenFlash';
import { useConfigTransfer } from '../lib/useConfigTransfer';
import { BARANGAY_REGISTRY } from '../lib/transferRegistry';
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
  coverageChromeSubtitle,
  coverageCountAnnouncement,
  coverageEmptyState,
  coveragePlaceValue,
  coverageRouteValue,
  coverageTitle,
  coverageTypeBadges,
  coveredStopsInOrder,
  postsForPlace,
  routeTypeLabel,
  type CoverageEmptyState,
} from '../lib/routeCoverageState';
import { formatScaled, SCALE_KM } from '../lib/fareFormat';

export type CoverageConfigScreenProps = {
  onBack: () => void;
  onOpenBarangayEditor: (barangayId: number | null) => void;
};

// Terminals are configured on their own screen — this screen covers
// places, KM posts and routes only.
type Tab = 'PLACES' | 'ROUTES';
type Status = 'ALL' | 'ACTIVE' | 'INACTIVE';
type Overlay =
  | { kind: 'status' }
  | { kind: 'place'; id: number }
  | { kind: 'post'; placeId: number; postId: number | null }
  | { kind: 'postConfirm'; postId: number }
  | { kind: 'route'; id: number | null }
  | { kind: 'routeDetail'; id: number }
  | { kind: 'transfer' };
type ListRow =
  | { kind: 'place'; place: TerminalRowRecord }
  | { kind: 'route'; route: RouteCoverageRowRecord };

const TABS: { key: Tab; label: string }[] = [
  { key: 'PLACES', label: 'Places & KM Posts' },
  { key: 'ROUTES', label: 'Routes' },
];
const STATUS_FILTERS: Status[] = ['ALL', 'ACTIVE', 'INACTIVE'];
const ROUTE_TYPES: RouteType[] = ['INNER_CITIES', 'EXPRESS', 'POINT_TO_POINT'];

const fmtKm = (milli: number): string => `${formatScaled(milli, SCALE_KM)} KM`;

/**
 * The coverage registry.
 *
 * Same recipe as the sibling config screens: one glass control card (tabs,
 * search, import/export), one caption that names the live status filter, one
 * section head whose count and Add are a single pill, one row shape with the
 * state on it, and sheets for every write. Loading, failure, empty and notice
 * use the same surfaces as Terminal Configuration so a conductor never has to
 * learn a second vocabulary one screen later.
 */
export function CoverageConfigScreen({
  onBack,
  onOpenBarangayEditor,
}: CoverageConfigScreenProps) {
  const { theme } = useKonduktTheme();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();

  const [tab, setTab] = useState<Tab>('PLACES');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<Status>('ALL');
  const [terminals, setTerminals] = useState<TerminalRowRecord[] | null>(null);
  const [places, setPlaces] = useState<TerminalRowRecord[] | null>(null);
  const [municipalities, setMunicipalities] = useState<MunicipalityRowRecord[] | null>(null);
  const [posts, setPosts] = useState<PlaceKmPostRowRecord[]>([]);
  const [routes, setRoutes] = useState<RouteCoverageRowRecord[]>([]);
  const [placeLinks, setPlaceLinks] = useState<Awaited<ReturnType<typeof fetchRouteCoveragePlaces>>>([]);
  const [postLinks, setPostLinks] = useState<Awaited<ReturnType<typeof fetchRouteCoverageKmPosts>>>([]);
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(() => takeScreenFlash());
  const [deactivatingPost, setDeactivatingPost] = useState(false);
  const [deactivatingRoute, setDeactivatingRoute] = useState(false);

  // Refetches triggered by saves and deactivation settle their states after
  // the awaited response. The mount/subscription path below guards cancelled
  // updates and keeps asynchronous state changes out of the effect body.
  const load = useCallback(async (isCancelled?: () => boolean) => {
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
      if (isCancelled?.()) return;
      setTerminals(t);
      setPlaces(p);
      setMunicipalities(m);
      setPosts(kp);
      setRoutes(rc);
      setPlaceLinks(rpl);
      setPostLinks(rpk);
      setLoadError(null);
    } catch {
      if (isCancelled?.()) return;
      setLoadError('Unable to load coverage configuration.');
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const run = () => void load(() => cancelled);
    run();
    const unsub = subscribeToTrips(run);
    return () => {
      cancelled = true;
      unsub();
    };
  }, [load]);

  const closeOverlay = useCallback(() => {
    setOverlay(null);
    setDeactivatingPost(false);
    setDeactivatingRoute(false);
  }, []);

  const isLoading =
    (terminals === null || places === null || municipalities === null) && loadError === null;
  const q = query.trim().toLowerCase();
  const matchQ = (s: string) => q === '' || s.toLowerCase().includes(q);
  const byStatus = <T extends { is_active: number }>(rows: T[]): T[] =>
    status === 'ALL' ? rows : rows.filter((r) => (r.is_active === 1) === (status === 'ACTIVE'));

  const termName = (id: number) => terminals?.find((t) => t.id === id)?.name ?? `Terminal ${id}`;
  const muniName = (id: number | null) =>
    municipalities?.find((m) => m.id === id)?.name ?? '';
  const stopCount = (routeId: number) =>
    coveredStopsInOrder({
      coverageId: routeId,
      places: places ?? [],
      posts,
      placeLinks,
      postLinks,
    }).length;

  const shownPlaces = byStatus(
    (places ?? [])
      .filter(
        (p) =>
          matchQ(coverageTitle(p.name)) ||
          matchQ(coveragePlaceValue(p, muniName(p.municipality_id), postsForPlace(posts, p.id).length, fmtKm)) ||
          postsForPlace(posts, p.id).some((post) => matchQ(post.label)),
      )
      .sort((a, b) => a.km_marker - b.km_marker || coverageTitle(a.name).localeCompare(coverageTitle(b.name))),
  );
  const shownRoutes = byStatus(
    (routes ?? [])
      .filter(
        (r) =>
          matchQ(r.name) ||
          matchQ(routeTypeLabel(r.route_type)) ||
          matchQ(termName(r.origin_terminal_id)) ||
          matchQ(termName(r.destination_terminal_id)),
      )
      .sort((a, b) => a.name.localeCompare(b.name)),
  );
  const rows: ListRow[] =
    tab === 'PLACES'
      ? shownPlaces.map((place): ListRow => ({ kind: 'place', place }))
      : shownRoutes.map((route): ListRow => ({ kind: 'route', route }));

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

  const onDeactivatePost = async (postId: number) => {
    if (deactivatingPost) return;
    setDeactivatingPost(true);
    const r = await deactivateKmPost(postId);
    setDeactivatingPost(false);
    setOverlay(null);
    setNotice(
      r.kind === 'deactivated'
        ? 'KM post deactivated.'
        : r.kind === 'lastActive'
          ? r.reason
          : 'Unable to deactivate KM post.',
    );
    void load();
  };

  const onDeactivateRoute = async (routeId: number) => {
    if (deactivatingRoute) return;
    setDeactivatingRoute(true);
    const r = await deactivateRouteCoverage(routeId);
    setDeactivatingRoute(false);
    setOverlay(null);
    setNotice(
      r === 'deactivated'
        ? 'Route coverage deactivated.'
        : r === 'notFound'
          ? 'Route coverage is no longer saved.'
          : 'Unable to deactivate route coverage.',
    );
    void load();
  };

  const clearEmpty = (action: 'clearQuery' | 'clearFilter') => {
    if (action === 'clearQuery') {
      setQuery('');
      return;
    }
    setQuery('');
    setStatus('ALL');
  };

  const chromeSubtitle = isLoading
    ? 'Loading coverage'
    : loadError !== null
      ? 'Coverage configuration unavailable'
      : coverageChromeSubtitle(places?.length ?? 0, routes.length);

  const body = (() => {
    if (isLoading) return <LoadingState />;
    if (loadError !== null) {
      return (
        <GlassCard
          testID="cov-state-error"
          tint={theme.tintedGlass.error}
          cornerRadius={radius.xlarge}
          style={styles.stateError}
          accessibilityLiveRegion="polite"
        >
          <Text style={styles.stateErrorTitle} accessibilityRole="header">
            Coverage configuration unavailable
          </Text>
          <Text style={styles.stateErrorBody}>{loadError}</Text>
          <Pressable
            onPress={onBack}
            testID="cov-state-back"
            accessibilityRole="button"
            accessibilityLabel="Go back to settings"
            style={({ pressed }) => [styles.stateGoBack, pressed && styles.pressed]}
          >
            <Text style={styles.stateGoBackLabel}>GO BACK</Text>
          </Pressable>
        </GlassCard>
      );
    }

    const shown = rows.length;
    const total = tab === 'PLACES' ? (places?.length ?? 0) : routes.length;
    const empty = coverageEmptyState({
      hasQuery: q !== '',
      status,
      noun: tab === 'PLACES' ? 'places' : 'routes',
    });
    const addLabel = tab === 'PLACES' ? 'Add Place' : 'Add Route Coverage';

    return (
      <KeyboardAvoidingView
        behavior={Platform.OS === 'android' ? undefined : 'padding'}
        style={styles.flex}
        pointerEvents="box-none"
      >
        <FlatList
          testID="cov-list"
          data={rows}
          keyExtractor={(item) => String(item.kind === 'place' ? item.place.id : item.route.id)}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          ItemSeparatorComponent={() => <View style={styles.rowGap} />}
          ListHeaderComponent={
            <>
              <View testID="cov-controls">
                {/* One card holds every control that defines the list. Same
                    segment track, search row and caption as the sibling
                    registries — this screen changes the data, not the grammar. */}
                <GlassCard style={styles.controlCard}>
                  <GlassCard
                    cornerRadius={radius.full}
                    style={styles.segments}
                    accessibilityRole="tablist"
                    accessibilityLabel="Coverage type"
                  >
                    {TABS.map((t) => {
                      const selected = t.key === tab;
                      const count = t.key === 'PLACES' ? (places?.length ?? 0) : routes.length;
                      return (
                        <Pressable
                          key={t.key}
                          onPress={() => {
                            setTab(t.key);
                            setQuery('');
                          }}
                          accessibilityRole="tab"
                          accessibilityLabel={`${t.label} ${count}`}
                          accessibilityState={{ selected }}
                          style={({ pressed }) => [
                            styles.segment,
                            selected && styles.segmentSelected,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Text
                            style={[
                              styles.segmentLabel,
                              selected && styles.segmentLabelSelected,
                            ]}
                          >
                            {t.label}
                          </Text>
                          <Text
                            style={[styles.segmentCount, selected && styles.segmentCountSelected]}
                          >
                            {count}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </GlassCard>
                  <View style={styles.fields}>
                    <ConfigSearchRow
                      testID="cov-q"
                      value={query}
                      onChangeText={setQuery}
                      placeholder={tab === 'PLACES' ? 'Search places or KM posts' : 'Search routes'}
                      accessibilityLabel={tab === 'PLACES' ? 'Search places' : 'Search routes'}
                      returnKeyType="search"
                      transferLabel={transfer.triggerLabel}
                      transferTestID="cov-transfer"
                      onOpenTransfer={() => setOverlay({ kind: 'transfer' })}
                    />
                  </View>
                </GlassCard>

                <View style={styles.caption} testID="cov-statusline">
                  <View
                    style={[
                      styles.captionDot,
                      { backgroundColor: status === 'ALL' ? theme.palette.outline : theme.palette.primary },
                    ]}
                  />
                  <Text style={styles.captionText} accessibilityLiveRegion="polite">
                    Status filter:{' '}
                    <Text style={styles.captionValue}>{status}</Text>, applied to both lists.
                  </Text>
                  <Pressable
                    onPress={() => setOverlay({ kind: 'status' })}
                    testID="cov-status"
                    accessibilityRole="button"
                    accessibilityLabel={`Status filter is ${status}. Change it.`}
                    hitSlop={8}
                    style={({ pressed }) => [styles.textAction, pressed && styles.pressed]}
                  >
                    {({ pressed }) => (
                      <Text
                        style={[
                          styles.textActionLabel,
                          pressed && styles.textActionLabelPressed,
                        ]}
                      >
                        Change
                      </Text>
                    )}
                  </Pressable>
                </View>
              </View>
              {notice !== null ? (
                  <GlassCard
                    testID="cov-banner"
                    cornerRadius={radius.large}
                    style={styles.caution}
                    accessibilityLiveRegion="polite"
                  >
                    <Text style={styles.cautionText}>{notice}</Text>
                    <Pressable
                      onPress={() => setNotice(null)}
                      accessibilityRole="button"
                      accessibilityLabel="Dismiss message"
                      hitSlop={8}
                      style={({ pressed }) => [styles.cautionClose, pressed && styles.pressed]}
                    >
                      <Icon name="close" size={18} color={theme.glass.onGlassVariant} />
                    </Pressable>
                  </GlassCard>
) : null}
              <View style={styles.sectionHead}>
                <Text style={styles.sectionLabel} accessibilityRole="header">
                  {tab === 'PLACES' ? 'PLACES & KM POSTS' : 'ROUTES'}
                </Text>
                <View style={styles.sectionEnd}>
                  <Pressable
                    onPress={() =>
                      tab === 'PLACES'
                        ? onOpenBarangayEditor(null)
                        : setOverlay({ kind: 'route', id: null })
                    }
                    testID="cov-add"
                    accessibilityRole="button"
                    accessibilityLiveRegion="polite"
                    accessibilityLabel={`${coverageCountAnnouncement(
                      shown,
                      total,
                      tab === 'PLACES' ? 'place' : 'route coverage',
                    )}. ${addLabel}`}
                    style={({ pressed }) => [styles.addPill, pressed && styles.pressed]}
                  >
                    <Text style={styles.addPillCount}>
                      <Text style={styles.addPillCountStrong}>{locationCountLabel(shown, total)}</Text>
                    </Text>
                    <View style={styles.addPillDiv} />
                    <Text style={styles.addPillLabel} numberOfLines={1}>
                      {tab === 'PLACES' ? 'ADD PLACE' : 'ADD ROUTE COVERAGE'}
                    </Text>
                    <Icon name="plus" size={14} color={onPrimarySolid} />
                  </Pressable>
                </View>
              </View>
            </>
            }
          ListEmptyComponent={<InlineEmpty empty={empty} onAction={clearEmpty} />}
          renderItem={({ item }) => {
            if (item.kind === 'place') {
              const postCount = postsForPlace(posts, item.place.id).length;
              return (
                <CoverageRecordRow
                  testID={`cov-row-${item.place.id}`}
                  title={coverageTitle(item.place.name)}
                  value={coveragePlaceValue(
                    item.place,
                    muniName(item.place.municipality_id),
                    postCount,
                    fmtKm,
                  )}
                  active={item.place.is_active === 1}
                  onPress={() => setOverlay({ kind: 'place', id: item.place.id })}
                />
              );
            }
            return (
              <CoverageRecordRow
                testID={`cov-row-${item.route.id}`}
                title={item.route.name}
                value={coverageRouteValue(
                  item.route,
                  termName(item.route.origin_terminal_id),
                  termName(item.route.destination_terminal_id),
                  stopCount(item.route.id),
                )}
                active={item.route.is_active === 1}
                onPress={() => setOverlay({ kind: 'routeDetail', id: item.route.id })}
              />
            );
          }}
          ListFooterComponent={
            <>
              <Text style={styles.secNote}>
                {tab === 'PLACES'
                  ? 'Places group the KM posts a trip can stop at.'
                  : 'Route coverages group the places a named trip serves.'}
              </Text>
              <GlassCard
                testID="cov-storage"
                style={styles.noteLock}
                accessible
                accessibilityLabel="Offline storage. All coverage configurations are saved locally and work offline."
              >
                <Icon name="lock" size={18} color={theme.glass.onGlassVariant} />
                <View style={styles.noteLockBody}>
                  <Text style={styles.noteLockLabel}>OFFLINE STORAGE</Text>
                  <Text style={styles.noteLockText} testID="cov-offline">
                    All coverage configurations are saved locally and work offline.
                  </Text>
                </View>
              </GlassCard>
            </>
          }
          contentContainerStyle={[
            styles.column,
            { paddingBottom: insets.bottom + space(9) },
          ]}
        />
      </KeyboardAvoidingView>
    );
  })();

  const placeTarget = places?.find((p) => p.id === (overlay?.kind === 'place' ? overlay.id : -1));
  const routeTarget = routes.find((r) => r.id === (overlay?.kind === 'routeDetail' ? overlay.id : -1));
  const coveredStops = routeTarget
    ? coveredStopsInOrder({
        coverageId: routeTarget.id,
        places: places ?? [],
        posts,
        placeLinks,
        postLinks,
      })
    : [];

  return (
    <View style={styles.screen}>
      <GlassBackdrop />
      <SectionChrome
        title="Terminal & Route Coverage"
        titleMinHeight={56}
        subtitle={chromeSubtitle}
        subtitleTestID="cov-sub"
        onBack={onBack}
        insets={insets}
        backLabel="Back to settings"
        testID="cov-chrome"
        backTestID="cov-back"
      >
        {body}
      </SectionChrome>

      {overlay?.kind === 'status' ? (
        <Sheet
          kind="status"
          title="Status filter"
          subtitle="Applies to both lists"
          onClose={closeOverlay}
          closeTestID="cov-sheet-close"
        >
          <View style={styles.pickList}>
            {STATUS_FILTERS.map((option) => (
              <GlassOption
                key={option}
                label={option}
                sub={status === option ? 'Currently applied' : undefined}
                selected={status === option}
                onPress={() => {
                  setStatus(option);
                  closeOverlay();
                }}
                testID={`cov-status-${option}`}
              />
            ))}
          </View>
        </Sheet>
      ) : null}

      {overlay?.kind === 'place' && placeTarget ? (
        <Sheet
          kind="place"
          title={coverageTitle(placeTarget.name)}
          subtitle={`${fmtKm(placeTarget.km_marker)} · ${placeTarget.is_active === 1 ? 'ACTIVE' : 'INACTIVE'}`}
          onClose={closeOverlay}
          closeTestID="cov-sheet-close"
          footer={
            <View style={styles.sheetActions}>
              <SheetAction
                label="ADD POST"
                variant="primary"
                onPress={() => setOverlay({ kind: 'post', placeId: placeTarget.id, postId: null })}
                accessibilityLabel="Add KM post"
                testID="cov-add-post"
              />
              <SheetAction
                label="EDIT PLACE"
                onPress={() => {
                  closeOverlay();
                  onOpenBarangayEditor(placeTarget.id);
                }}
                accessibilityLabel={`Edit ${coverageTitle(placeTarget.name)}`}
              />
            </View>
          }
        >
          <DetailCard>
            <DetailRow label="Municipality" value={muniName(placeTarget.municipality_id) || 'Not linked'} tabular={false} />
            <DetailRow label="Terminal" value={placeTarget.parent_terminal_id == null ? 'Unassigned' : termName(placeTarget.parent_terminal_id)} tabular={false} />
            <DetailRow label="Registered KM" value={fmtKm(placeTarget.km_marker)} />
            <DetailRow label="KM posts" value={String(postsForPlace(posts, placeTarget.id).length)} />
            <DetailRow label="Place ID" value={String(placeTarget.id)} />
            <DetailRow label="Status" value={placeTarget.is_active === 1 ? 'ACTIVE' : 'INACTIVE'} tabular={false} />
          </DetailCard>
          <Text style={styles.sheetLabel}>KM POSTS</Text>
          {postsForPlace(posts, placeTarget.id).length > 0 ? (
            <View style={styles.pickList}>
              {postsForPlace(posts, placeTarget.id).map((post) => (
                <CoverageRecordRow
                  key={post.id}
                  testID={`cov-post-${post.id}`}
                  title={`${post.label}${post.is_primary === 1 ? ' · PRIMARY' : ''}`}
                  value={`${fmtKm(post.km_marker)} · ${coverageTypeBadges(post.id, routes, postLinks).map(routeTypeLabel).join(', ') || 'No route'}${post.is_active !== 1 ? ' · INACTIVE' : ''}`}
                  active={post.is_active === 1}
                  onPress={() => setOverlay({ kind: 'post', placeId: placeTarget.id, postId: post.id })}
                />
              ))}
            </View>
          ) : (
            <GlassCard cornerRadius={radius.large} style={styles.inlineEmpty}>
              <Text style={styles.inlineEmptyBody}>
                No KM posts yet — this place prices from its registered KM.
              </Text>
            </GlassCard>
          )}
        </Sheet>
      ) : null}

      {overlay?.kind === 'post' ? (
        <KmPostSheet
          place={places?.find((p) => p.id === overlay.placeId) ?? null}
          post={posts.find((p) => p.id === overlay.postId) ?? null}
          onClose={() => setOverlay({ kind: 'place', id: overlay.placeId })}
          onSaved={() => {
            setOverlay({ kind: 'place', id: overlay.placeId });
            void load();
          }}
          onDeactivate={(postId) => setOverlay({ kind: 'postConfirm', postId })}
        />
      ) : null}

      {overlay?.kind === 'postConfirm' ? (
        <Sheet
          kind="post-confirm"
          title="Deactivate KM post?"
          subtitle="The post stays in history; the earliest remaining post becomes primary."
          onClose={closeOverlay}
          closeTestID="cov-sheet-close"
          footer={
            <View style={styles.sheetActions}>
              <SheetAction label="CANCEL" onPress={closeOverlay} accessibilityLabel="Cancel, keep the KM post active" />
              <SheetAction
                label={deactivatingPost ? 'DEACTIVATING…' : 'DEACTIVATE'}
                variant="primary"
                busy={deactivatingPost}
                onPress={() => void onDeactivatePost(overlay.postId)}
                accessibilityLabel="Confirm deactivate KM post"
                testID="cov-post-deactivate"
              />
            </View>
          }
        >
          <Text style={styles.sheetBodyText}>
            Nothing is deleted. Existing trips and tickets keep their recorded KM.
          </Text>
        </Sheet>
      ) : null}

      {overlay?.kind === 'routeDetail' && routeTarget ? (
        <Sheet
          kind="route"
          title={routeTarget.name}
          subtitle={`${routeTypeLabel(routeTarget.route_type)} · ${termName(routeTarget.origin_terminal_id)} → ${termName(routeTarget.destination_terminal_id)}`}
          onClose={closeOverlay}
          closeTestID="cov-sheet-close"
          footer={
            <View style={styles.sheetActions}>
              <SheetAction
                label="EDIT"
                onPress={() => setOverlay({ kind: 'route', id: routeTarget.id })}
                accessibilityLabel={`Edit ${routeTarget.name}`}
              />
              <SheetAction
                label={deactivatingRoute ? 'DEACTIVATING…' : 'DEACTIVATE'}
                variant="destructive"
                disabled={routeTarget.is_active !== 1}
                busy={deactivatingRoute}
                onPress={() => void onDeactivateRoute(routeTarget.id)}
                accessibilityLabel={`Deactivate ${routeTarget.name}`}
                testID={`cov-route-deactivate-${routeTarget.id}`}
              />
            </View>
          }
        >
          <DetailCard>
            <DetailRow label="Type" value={routeTypeLabel(routeTarget.route_type)} tabular={false} />
            <DetailRow label="Origin" value={termName(routeTarget.origin_terminal_id)} tabular={false} />
            <DetailRow label="Destination" value={termName(routeTarget.destination_terminal_id)} tabular={false} />
            <DetailRow label="Covered stops" value={String(coveredStops.length)} />
            <DetailRow label="Route ID" value={String(routeTarget.id)} />
            <DetailRow label="Status" value={routeTarget.is_active === 1 ? 'ACTIVE' : 'INACTIVE'} tabular={false} />
          </DetailCard>
          <Text style={styles.sheetLabel}>COVERED STOPS, IN ORDER</Text>
          {coveredStops.length > 0 ? (
            <DetailCard>
              {coveredStops.map((stop, index) => (
                <DetailRow
                  key={`${stop.post?.id ?? stop.place?.id ?? index}-${index}`}
                  label={`${index + 1}. ${stop.place?.name ?? '—'}`}
                  value={stop.post ? `${stop.post.label} · ${fmtKm(stop.post.km_marker)}` : '—'}
                  tabular={false}
                />
              ))}
            </DetailCard>
          ) : (
            <GlassCard cornerRadius={radius.large} style={styles.inlineEmpty}>
              <Text style={styles.inlineEmptyBody}>Direct trip — no intermediate stops covered.</Text>
            </GlassCard>
          )}
        </Sheet>
      ) : null}

      {overlay?.kind === 'transfer' ? (
        <ConfigTransferSheet {...transfer.sheetProps} onClose={closeOverlay} />
      ) : null}

      {overlay?.kind === 'route' ? (
        <RouteCoverageSheet
          route={overlay.id === null ? null : routes.find((r) => r.id === overlay.id) ?? null}
          terminals={terminals ?? []}
          places={places ?? []}
          posts={posts}
          initialPlaceIds={overlay.id === null ? [] : placeLinks.filter((l) => l.route_coverage_id === overlay.id).map((l) => l.place_id)}
          initialPostIds={overlay.id === null ? [] : postLinks.filter((l) => l.route_coverage_id === overlay.id).map((l) => l.km_post_id)}
          onClose={closeOverlay}
          onSaved={() => {
            closeOverlay();
            void load();
          }}
        />
      ) : null}
    </View>
  );
}

/** One record row for both collections. No inline actions — the sheet owns them. */
function CoverageRecordRow({
  testID,
  title,
  value,
  active,
  onPress,
}: {
  testID: string;
  title: string;
  value: string;
  active: boolean;
  onPress: () => void;
}) {
  const { theme } = useKonduktTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <GlassCard
      onPress={onPress}
      testID={testID}
      cornerRadius={radius.glass}
      style={styles.row}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${value}. ${active ? 'Active' : 'Inactive'}. Opens the record.`}
    >
      <View style={styles.rowBody}>
        <Text style={styles.rowTitle} numberOfLines={1}>{title}</Text>
        <Text style={styles.rowValue} numberOfLines={1}>{value}</Text>
      </View>
      <View style={styles.rowEnd}>
        <View
          style={[styles.pill, active ? styles.pillActive : styles.pillInactive]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Text style={[styles.pillLabel, active ? styles.pillLabelActive : styles.pillLabelInactive]}>
            {active ? 'ACTIVE' : 'INACTIVE'}
          </Text>
        </View>
        <Icon name="chevron" size={18} color={theme.palette.onSurfaceVariant} />
      </View>
    </GlassCard>
  );
}

/** A glass selection row. The applied one is tinted AND says so. */
function GlassOption({
  label,
  sub,
  selected,
  onPress,
  testID,
}: {
  label: string;
  sub?: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const { theme } = useKonduktTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <GlassCard
      onPress={onPress}
      testID={testID}
      tint={selected ? theme.tintedGlass.accent : undefined}
      cornerRadius={radius.large}
      style={styles.pickRow}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={selected ? `${label}, currently applied` : label}
    >
      <View style={styles.pickBody}>
        <Text style={[styles.pickName, selected && styles.pickNameOn]} numberOfLines={1}>{label}</Text>
        {sub ? <Text style={[styles.pickSub, selected && styles.pickSubOn]}>{sub}</Text> : null}
      </View>
      <Icon
        name="check"
        size={18}
        color={selected ? onPrimarySolid : theme.palette.onSurfaceVariant}
      />
    </GlassCard>
  );
}

/** The three shapes of an empty registry, with the way out when one exists. */
function InlineEmpty({
  empty,
  onAction,
}: {
  empty: CoverageEmptyState;
  onAction: (action: 'clearQuery' | 'clearFilter') => void;
}) {
  const styles = useThemedStyles(makeStyles);
  return (
    <GlassCard
      testID="cov-empty"
      cornerRadius={radius.xlarge}
      style={styles.inlineEmpty}
      accessibilityLiveRegion="polite"
    >
      <Text style={styles.inlineEmptyTitle}>{empty.title}</Text>
      <Text style={styles.inlineEmptyBody}>{empty.body}</Text>
      {empty.action !== null ? (
        <View style={styles.cardActions}>
          <SheetAction
            label={empty.actionLabel ?? ''}
            onPress={() => onAction(empty.action!)}
            accessibilityLabel={empty.actionLabel ?? ''}
          />
        </View>
      ) : null}
    </GlassCard>
  );
}

/** The sheet's shared action shape: ghost, solid primary, or red glass. */
function SheetAction({
  label,
  onPress,
  variant = 'ghost',
  busy = false,
  disabled = false,
  testID,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  variant?: 'ghost' | 'primary' | 'destructive';
  busy?: boolean;
  disabled?: boolean;
  testID?: string;
  accessibilityLabel: string;
}) {
  const { theme } = useKonduktTheme();
  const styles = useThemedStyles(makeStyles);
  const off = disabled || busy;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: off, busy }}
      style={({ pressed }) => [
        variant === 'primary' ? styles.actionPrimary : styles.actionGhost,
        variant === 'destructive' && styles.actionDestructive,
        variant === 'destructive' && disabled && styles.actionOff,
        off && styles.actionBusy,
        pressed && !off && styles.pressed,
      ]}
    >
      {variant === 'ghost' ? (
        <GlassCard cornerRadius={radius.large} style={StyleSheet.absoluteFill} pointerEvents="none" />
      ) : null}
      {variant === 'destructive' && !disabled ? (
        <GlassCard
          tint={theme.tintedGlass.error}
          cornerRadius={radius.large}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
      ) : null}
      <Text
        style={[
          styles.actionLabel,
          variant === 'primary' && styles.actionLabelPrimary,
          variant === 'destructive' && styles.actionLabelDestructive,
          disabled && styles.actionLabelOff,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** Skeleton rows in the shape of the list that is loading. */
function LoadingState() {
  const styles = useThemedStyles(makeStyles);
  return (
    <View
      testID="cov-state"
      style={styles.stateBlock}
      accessibilityLiveRegion="polite"
      accessible
      accessibilityLabel="Loading coverage configuration"
    >
      {[0, 1, 2, 3].map((index) => (
        <GlassCard key={index} cornerRadius={radius.xlarge} style={styles.skRow}>
          <View style={styles.skBlock} />
          <View style={styles.skLines}>
            <View style={[styles.skLine, { width: '62%' }]} />
            <View style={[styles.skLineThin, { width: '38%' }]} />
          </View>
        </GlassCard>
      ))}
    </View>
  );
}

function KmPostSheet({
  place,
  post,
  onClose,
  onSaved,
  onDeactivate,
}: {
  place: TerminalRowRecord | null;
  post: PlaceKmPostRowRecord | null;
  onClose: () => void;
  onSaved: () => void;
  onDeactivate: (postId: number) => void;
}) {
  const { theme } = useKonduktTheme();
  const styles = useThemedStyles(makeStyles);
  const [label, setLabel] = useState(post?.label ?? '');
  const [km, setKm] = useState(post ? formatScaled(post.km_marker, SCALE_KM) : '');
  const [primary, setPrimary] = useState(post?.is_primary === 1 || post === null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!place || saving) return;
    const milli = Math.round(parseFloat(km.replace(/,/g, '')) * 1000);
    if (!label.trim()) {
      setError('Enter a KM post label.');
      return;
    }
    if (!Number.isFinite(milli) || milli < 0) {
      setError('Enter a valid KM marker.');
      return;
    }
    setSaving(true);
    const r = await saveKmPost({
      id: post?.id ?? null,
      place_id: place.id,
      label: label.trim(),
      km_marker: milli,
      is_primary: primary,
      is_active: post?.is_active === 0 ? 0 : 1,
    });
    setSaving(false);
    if (r.kind === 'saved') onSaved();
    else setError(r.kind === 'rejected' ? r.reason : 'Unable to save KM post.');
  };

  return (
    <Sheet
      kind="post-edit"
      title={post ? 'Edit KM post' : 'Add KM post'}
      subtitle={place?.name}
      onClose={onClose}
      closeTestID="cov-sheet-close"
      footer={
        <View style={styles.sheetActions}>
          {post !== null && post.is_active === 1 ? (
            <SheetAction
              label="DEACTIVATE"
              variant="destructive"
              onPress={() => onDeactivate(post.id)}
              accessibilityLabel="Deactivate KM post"
              testID="cov-post-deactivate-open"
            />
          ) : null}
          <SheetAction
            label={saving ? 'SAVING…' : 'SAVE'}
            variant="primary"
            busy={saving}
            onPress={() => void save()}
            accessibilityLabel="Save KM post"
            testID="cov-post-save"
          />
        </View>
      }
    >
      <View style={styles.sheetBody}>
        {error !== null ? <ErrorCard message={error} /> : null}
        <Text style={styles.fieldLabel}>LABEL</Text>
        <GlassCard cornerRadius={radius.large} style={styles.inputCard}>
          <TextInput
            style={styles.input}
            value={label}
            onChangeText={setLabel}
            placeholder="e.g. Market stop"
            placeholderTextColor={theme.palette.outline}
            accessibilityLabel="KM post label"
          />
        </GlassCard>
        <Text style={styles.fieldLabel}>KM MARKER</Text>
        <GlassCard cornerRadius={radius.large} style={styles.inputCard}>
          <TextInput
            style={styles.input}
            value={km}
            onChangeText={(v) => setKm(v.replace(/[^0-9.]/g, ''))}
            placeholder="233.8"
            placeholderTextColor={theme.palette.outline}
            keyboardType="decimal-pad"
            accessibilityLabel="KM marker"
          />
        </GlassCard>
        <GlassOption
          label="Primary (used for pricing)"
          sub={primary ? 'This post sets the registered KM' : undefined}
          selected={primary}
          onPress={() => setPrimary((v) => !v)}
          testID="cov-post-primary"
        />
      </View>
    </Sheet>
  );
}

function RouteCoverageSheet({
  route,
  terminals,
  places,
  posts,
  initialPlaceIds,
  initialPostIds,
  onClose,
  onSaved,
}: {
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
    const deselecting = placeIds.includes(id);
    setPlaceIds((cur) => (deselecting ? cur.filter((x) => x !== id) : [...cur, id]));
    if (deselecting) {
      setPostIds((cur) => cur.filter((pid) => posts.find((p) => p.id === pid)?.place_id !== id));
    }
  };
  const allPlacesOn = places.length > 0 && places.every((p) => placeIds.includes(p.id));
  const toggleAllPlaces = () => {
    setPlaceIds(allPlacesOn ? [] : places.map((p) => p.id));
    if (allPlacesOn) setPostIds([]);
  };
  const togglePost = (id: number) =>
    setPostIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const save = async () => {
    if (saving) return;
    if (!name.trim()) {
      setError('Enter a route name.');
      return;
    }
    if (originId === null || destId === null) {
      setError('Choose origin and destination terminals.');
      return;
    }
    setSaving(true);
    const r = await saveRouteCoverage({
      id: route?.id ?? null,
      name: name.trim(),
      route_type: type,
      origin_terminal_id: originId,
      destination_terminal_id: destId,
      is_active: route?.is_active === 0 ? 0 : 1,
      place_ids: placeIds,
      km_post_ids: postIds.filter(
        (pid) => placeIds.includes(posts.find((p) => p.id === pid)?.place_id ?? -1),
      ),
    });
    setSaving(false);
    if (r.kind === 'saved') onSaved();
    else setError(r.kind === 'rejected' ? r.reason : 'Unable to save route coverage.');
  };

  return (
    <Sheet
      kind="route-edit"
      title={route ? 'Edit route coverage' : 'Add route coverage'}
      subtitle="Name the trip's route, tag its type, then choose what it covers"
      onClose={onClose}
      closeTestID="cov-sheet-close"
      fill
      footer={
        <View style={styles.sheetActionsEnd}>
          <SheetAction
            label={saving ? 'SAVING…' : 'SAVE'}
            variant="primary"
            busy={saving}
            onPress={() => void save()}
            accessibilityLabel="Save route coverage"
            testID="cov-route-save"
          />
        </View>
      }
    >
      <ScrollView
        style={styles.sheetScroll}
        contentContainerStyle={styles.sheetBody}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {error !== null ? <ErrorCard message={error} /> : null}
        <Text style={styles.fieldLabel}>NAME</Text>
        <GlassCard cornerRadius={radius.large} style={styles.inputCard}>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="e.g. Sta. Cruz to Pasay"
            accessibilityLabel="Route name"
          />
        </GlassCard>

        <Text style={styles.fieldLabel}>TYPE</Text>
        <View style={styles.pickList}>
          {ROUTE_TYPES.map((t) => (
            <GlassOption
              key={t}
              label={routeTypeLabel(t)}
              selected={type === t}
              onPress={() => setType(t)}
              testID={`cov-type-${t}`}
            />
          ))}
        </View>

        <Text style={styles.fieldLabel}>ORIGIN TERMINAL</Text>
        {terminals.length > 0 ? (
          <View style={styles.pickList}>
            {terminals.map((t) => (
              <GlassOption
                key={t.id}
                label={coverageTitle(t.name)}
                sub={t.name === coverageTitle(t.name) ? undefined : t.name}
                selected={originId === t.id}
                onPress={() => setOriginId(t.id)}
                testID={`cov-origin-${t.id}`}
              />
            ))}
          </View>
        ) : (
          <Text style={styles.hint}>No terminals yet. Add them in Terminal Configuration.</Text>
        )}

        <Text style={styles.fieldLabel}>DESTINATION TERMINAL</Text>
        {terminals.length > 0 ? (
          <View style={styles.pickList}>
            {terminals.map((t) => (
              <GlassOption
                key={t.id}
                label={coverageTitle(t.name)}
                sub={t.name === coverageTitle(t.name) ? undefined : t.name}
                selected={destId === t.id}
                onPress={() => setDestId(t.id)}
                testID={`cov-dest-${t.id}`}
              />
            ))}
          </View>
        ) : null}

        <GlassOption
          label={`Cover all places · ${places.length}`}
          sub={allPlacesOn ? 'Every place is covered' : `${placeIds.length} selected`}
          selected={allPlacesOn}
          onPress={toggleAllPlaces}
          testID="cov-cover-all"
        />

        <Text style={styles.fieldLabel}>COVERED PLACES</Text>
        {places.length > 0 ? (
          <View style={styles.pickList}>
            {places.map((p) => (
              <GlassOption
                key={p.id}
                label={p.name}
                selected={placeIds.includes(p.id)}
                onPress={() => togglePlace(p.id)}
                testID={`cov-place-${p.id}`}
              />
            ))}
          </View>
        ) : (
          <Text style={styles.hint}>No places yet. Add one on the Places tab first.</Text>
        )}

        <Text style={styles.fieldLabel}>COVERED KM POSTS</Text>
        {posts.filter((p) => placeIds.includes(p.place_id)).length > 0 ? (
          <View style={styles.pickList}>
            {posts
              .filter((p) => placeIds.includes(p.place_id))
              .map((p) => (
                <GlassOption
                  key={p.id}
                  label={`${p.label} · ${fmtKm(p.km_marker)}`}
                  selected={postIds.includes(p.id)}
                  onPress={() => togglePost(p.id)}
                  testID={`cov-kmpost-${p.id}`}
                />
              ))}
          </View>
        ) : (
          <Text style={styles.hint}>Choose a place above to see its KM posts.</Text>
        )}
      </ScrollView>
    </Sheet>
  );
}

/** One error surface, inside the sheet rather than thrown at the screen. */
function ErrorCard({ message }: { message: string }) {
  const { theme } = useKonduktTheme();
  const styles = useThemedStyles(makeStyles);
  return (
    <GlassCard
      tint={theme.tintedGlass.error}
      cornerRadius={radius.large}
      style={styles.errorCard}
      accessibilityLiveRegion="polite"
    >
      <Text style={styles.errorText}>{message}</Text>
    </GlassCard>
  );
}

const makeStyles = (theme: KonduktTheme) =>
  StyleSheet.create({
    flex: { flex: 1 },
    pressed: { opacity: 0.88 },
    screen: { flex: 1, backgroundColor: theme.glass.backdrop },

    column: {
      width: '100%',
      maxWidth: maxContentWidth,
      alignSelf: 'center',
      paddingHorizontal: space(5),
      paddingTop: space(5),
    },
    rowGap: { height: space(3) },

    controlCard: { padding: 14 },
    segments: { flexDirection: 'row', gap: space(1), padding: space(1) },
    segment: {
      flex: 1,
      minWidth: 0,
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: space(2),
      borderRadius: radius.full,
    },
    segmentSelected: { backgroundColor: theme.palette.primarySolid },
    segmentLabel: { ...type.labelLarge, color: theme.palette.onSurfaceVariant },
    segmentLabelSelected: { fontFamily: 'Poppins_700Bold', color: onPrimarySolid },
    segmentCount: {
      ...type.bodySmall,
      color: theme.palette.onSurfaceVariant,
      opacity: 0.72,
      fontVariant: ['tabular-nums'],
    },
    segmentCountSelected: { color: onPrimarySolid },
    fields: { marginTop: space(3) },

    caption: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: space(2),
      marginTop: space(2.5),
    },
    captionDot: { width: 5, height: 5, borderRadius: 2, flexShrink: 0 },
    captionText: { ...type.bodySmall, color: theme.glass.onGlassVariant, flexShrink: 1 },
    captionValue: { fontFamily: 'Poppins_700Bold' },
    textAction: {
      minHeight: 48,
      paddingHorizontal: space(1),
      flexDirection: 'row',
      alignItems: 'center',
      gap: space(1),
      flexShrink: 0,
    },
    textActionLabel: {
      ...type.bodySmall,
      fontFamily: 'Poppins_600SemiBold',
      color: theme.glass.accentPrimary,
    },
    textActionLabelPressed: { textDecorationLine: 'underline' },

    caution: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space(3),
      marginTop: space(4),
      paddingVertical: space(3),
      paddingHorizontal: space(4),
    },
    cautionText: { ...type.bodySmall, color: theme.glass.onGlassVariant, flex: 1 },
    cautionClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },

    sectionHead: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: space(2),
      marginTop: space(5),
      marginBottom: space(3),
    },
    sectionLabel: { ...type.labelSmall, color: theme.glass.onGlassVariant },
    sectionEnd: { flexDirection: 'row', alignItems: 'center', gap: space(2), flexShrink: 0, marginLeft: 'auto' },
    addPill: {
      minHeight: 48,
      maxWidth: '100%',
      paddingHorizontal: 16,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space(2),
      borderRadius: radius.full,
      backgroundColor: theme.palette.primarySolid,
    },
    addPillCount: {
      fontFamily: 'Poppins_600SemiBold',
      fontSize: 14,
      lineHeight: 18,
      color: onPrimarySolid,
      fontVariant: ['tabular-nums'],
    },
    addPillCountStrong: { fontFamily: 'Poppins_700Bold' },
    addPillDiv: { width: 1, height: 14, backgroundColor: onPrimarySolid, opacity: 0.45 },
    addPillLabel: { ...type.labelSmall, color: onPrimarySolid },

    row: {
      minHeight: 90,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space(3),
      padding: space(5),
    },
    rowBody: { flex: 1, minWidth: 0 },
    rowTitle: { ...type.titleMedium, color: theme.palette.onSurface },
    rowValue: { ...type.bodyMedium, color: theme.palette.onSurfaceVariant, marginTop: 2 },
    rowEnd: { flexDirection: 'row', alignItems: 'center', gap: space(2), flexShrink: 0 },
    pill: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.full },
    pillActive: { backgroundColor: theme.accent.tertiary.container },
    pillInactive: { backgroundColor: theme.palette.surfaceContainer },
    pillLabel: { ...type.labelSmall },
    pillLabelActive: { color: theme.accent.tertiary.onContainer },
    pillLabelInactive: { color: theme.glass.onGlassVariant },

    inlineEmpty: { paddingVertical: space(4), paddingHorizontal: 18 },
    inlineEmptyTitle: { ...type.labelSmall, color: theme.glass.onGlass },
    inlineEmptyBody: { ...type.bodySmall, color: theme.glass.onGlassVariant, marginTop: space(2) },
    cardActions: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginTop: space(4) },

    secNote: { ...type.bodySmall, color: theme.glass.onGlassVariant, marginTop: space(3) },
    noteLock: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: space(3),
      marginTop: space(5),
      paddingVertical: space(4),
      paddingHorizontal: space(5),
    },
    noteLockBody: { flex: 1 },
    noteLockLabel: { ...type.labelSmall, color: theme.glass.onGlassVariant },
    noteLockText: { ...type.bodySmall, color: theme.glass.onGlassVariant, marginTop: space(1) },

    pickList: { gap: space(2) },
    pickRow: {
      minHeight: 56,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space(3),
      paddingVertical: space(2),
      paddingHorizontal: space(3),
    },
    pickBody: { flex: 1, minWidth: 0 },
    pickName: { ...type.bodyMedium, color: theme.palette.onSurface },
    pickNameOn: { color: onPrimarySolid, fontFamily: 'Poppins_600SemiBold' },
    pickSub: { ...type.bodySmall, color: theme.palette.onSurfaceVariant, marginTop: 2 },
    pickSubOn: { color: onPrimarySolid, opacity: 0.85 },

    sheetActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: space(3), marginTop: space(4) },
    sheetActionsEnd: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', marginTop: space(4) },
    actionGhost: {
      minHeight: 48,
      justifyContent: 'center',
      paddingHorizontal: space(3),
      overflow: 'hidden',
      borderRadius: radius.large,
    },
    actionPrimary: {
      minHeight: 48,
      justifyContent: 'center',
      paddingHorizontal: space(5),
      borderRadius: radius.large,
      backgroundColor: theme.palette.primarySolid,
    },
    actionDestructive: {
      minHeight: 48,
      justifyContent: 'center',
      paddingHorizontal: space(5),
      overflow: 'hidden',
      borderRadius: radius.large,
    },
    actionOff: { backgroundColor: theme.palette.surfaceContainer },
    actionBusy: { opacity: 0.65 },
    actionLabel: { ...type.labelLarge, color: theme.palette.onSurfaceVariant },
    actionLabelPrimary: { color: onPrimarySolid },
    actionLabelDestructive: { color: theme.palette.onError },
    actionLabelOff: { color: theme.palette.outline },

    sheetBody: { gap: space(2), paddingBottom: space(2) },
    sheetScroll: { maxHeight: 460 },
    sheetLabel: { ...type.labelLarge, color: theme.palette.onSurfaceVariant, marginTop: space(2) },
    sheetBodyText: { ...type.bodyMedium, color: theme.palette.onSurfaceVariant },
    fieldLabel: { ...type.labelLarge, color: theme.palette.onSurfaceVariant, marginTop: space(1) },
    hint: { ...type.bodySmall, color: theme.palette.onSurfaceVariant },
    inputCard: { paddingHorizontal: space(3) },
    input: { minHeight: 48, padding: 0, color: theme.palette.onSurface, ...type.bodyMedium },
    errorCard: { padding: space(3) },
    errorText: { ...type.bodyMedium, color: onPrimarySolid },

    stateBlock: { marginTop: space(5), marginHorizontal: space(5), gap: space(3) },
    skRow: {
      minHeight: 90,
      flexDirection: 'row',
      alignItems: 'center',
      gap: space(3),
      padding: space(5),
    },
    skBlock: { width: 48, height: 48, borderRadius: radius.medium, backgroundColor: theme.palette.surfaceContainerHigh },
    skLines: { flex: 1, minWidth: 0 },
    skLine: { height: 14, borderRadius: radius.small, backgroundColor: theme.palette.surfaceContainerHigh },
    skLineThin: { height: 12, marginTop: space(2), borderRadius: radius.small, backgroundColor: theme.palette.surfaceContainerHigh },
    stateError: { marginTop: space(5), marginHorizontal: space(5), padding: space(5), gap: space(2) },
    stateErrorTitle: { ...type.titleMedium, color: onPrimarySolid },
    stateErrorBody: { ...type.bodyMedium, color: onPrimarySolid, opacity: 0.92 },
    stateGoBack: {
      alignSelf: 'flex-start',
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: space(3),
      paddingHorizontal: space(6),
      borderRadius: radius.large,
      backgroundColor: theme.palette.primarySolid,
    },
    stateGoBackLabel: { ...type.labelLarge, color: onPrimarySolid, letterSpacing: 0.8 },
  });
