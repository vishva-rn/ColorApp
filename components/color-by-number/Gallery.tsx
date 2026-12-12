import CategorySelectedBackground from '@/assets/images/svgicons/category-selected-bg.svg';
import { InternetConnectionContext } from '@/hooks/use-network-connectivity';
import { cachedDrawings, warmDrawingCache } from '@/lib/catalog-drawing';
import { usePagedDrawings, type CatalogListItem } from '@/lib/catalog-pages';
import { useColorCatalog } from '@/lib/color-catalog';
import { loadDailyStreak, localDateKey } from '@/lib/daily-streak';
import { setDrawingPreview } from '@/lib/drawing-preview';
import type { NumberArt } from '@/lib/number-art';
import { loadProgress, type ArtProgress } from '@/lib/number-progress';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Artwork from './Artwork';
import DailyChallengeCard from './DailyChallengeCard';
import AdBanner from './AdBanner';
import EventCard from './EventCard';
import FeaturedCarousel from './FeaturedCarousel';
import { useColoringEvents } from '@/lib/coloring-events';
import { fetchDrawingAdMode, useDrawingAdMode } from '@/lib/ad-placements';
import { initializeAds, showDrawingCardInterstitial, showHintReward } from '@/lib/ads';
import type { DrawingAdPlacement } from '@/lib/drawing-ad-mode';
import { trackClick, trackEvent } from '@/lib/rybbit';

const CANVAS_TILE_GAP = 10;
const CANVAS_TILE_RADIUS = 20;
const CANVAS_TILE_PADDING = 6;
const PAGINATION_GAP = 8;
const canvasScreenStyle = { backgroundColor: '#F7F2EF' };
const HISTORY_PADDING = 20;
const HISTORY_GAP = 12;
const HISTORY_MAX_WIDTH = 800;
const HISTORY_PAGE_SIZE = 6;
const HISTORY_FILTERS = [
  { id: 'in-progress', label: 'In Progress' },
  { id: 'completed', label: 'Completed' },
] as const;
type HistoryFilter = (typeof HISTORY_FILTERS)[number]['id'];

export default function Gallery({myArt=false}: {myArt?:boolean}) {
  const router=useRouter();
  const {width}=useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  const [viewportWidth, setViewportWidth] = useState(width - left - right);
  const isFocused = useIsFocused();
  const { events, refresh: refreshEvents } = useColoringEvents(!myArt && isFocused);
  const reduceMotion = useReducedMotion();
  const listScroll = useRef<ScrollView>(null);
  const rewardPending = useRef(false);
  const [rewardDrawingId, setRewardDrawingId] = useState<string | null>(null);
  const newDrawingAdMode = useDrawingAdMode('new_drawing_reward', !myArt);
  const mysteryAdMode = useDrawingAdMode('mystery_drawing_reward', !myArt);
  const isConnected = useContext(InternetConnectionContext);
  const wasOffline = useRef(false);
  const { status, categories, dailyChallenges, history } = useColorCatalog();
  const [selectedFilter, setSelectedFilter] = useState<string | null>(null);
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('in-progress');
  const [historyVisibleCount, setHistoryVisibleCount] = useState(HISTORY_PAGE_SIZE);
  const [progress, setProgress] = useState<ArtProgress>({});
  const [refreshing, setRefreshing] = useState(false);
  const [today, setToday] = useState(localDateKey);
  const [streak, setStreak] = useState(loadDailyStreak);

  useFocusEffect(useCallback(() => {
    warmDrawingCache();
    setProgress(loadProgress());
    if (myArt) return;

    let midnight: ReturnType<typeof setTimeout>;
    function updateDay() {
      clearTimeout(midnight);
      const now = new Date();
      setToday(localDateKey(now));
      setStreak(loadDailyStreak(now));
      const tomorrow = new Date(now);
      tomorrow.setHours(24, 0, 0, 0);
      midnight = setTimeout(() => {
        updateDay();
      }, tomorrow.getTime() - now.getTime() + 100);
    }
    updateDay();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') updateDay();
    });
    return () => {
      clearTimeout(midnight);
      subscription.remove();
    };
  }, [myArt]));

  const activeFilter = categories.some(({ id }) => id === selectedFilter) ? selectedFilter : null;
  const labels = useMemo(() => new Map(categories.map(({ id, label }) => [id, label])), [categories]);
  const paged = usePagedDrawings(activeFilter, labels, !myArt);
  const { retry: retryPage } = paged;

  useEffect(() => {
    if (myArt || isConnected === null) return;
    if (isConnected && wasOffline.current) {
      void retryPage();
    }
    wasOffline.current = !isConnected;
  }, [isConnected, myArt, retryPage]);

  const gridStatus = myArt ? 'ready' : paged.loading ? 'loading' : paged.error ? 'unavailable' : 'ready';
  const historyEmptyTitle = historyFilter === 'completed' ? 'No completed pictures yet' : 'No pictures in progress';
  const todayChallenge = dailyChallenges.find(({ challengeDate }) => challengeDate === today);

  function openDrawing(art: NumberArt, skipOpenAd = false) {
    setDrawingPreview(art);
    router.push({ pathname: '/drawing', params: { artId: art.id, skipOpenAd: skipOpenAd ? '1' : '0' } });
  }

  function openGalleryDrawing(art: NumberArt, isNew: boolean) {
    if (rewardPending.current) return;
    if (art.id.startsWith('mystery_')) {
      void unlockDrawing(art, 'mystery_drawing_reward');
      return;
    }
    if (!isNew) { openDrawing(art); return; }
    trackClick('new_drawing', { drawing_id: art.id, placement: 'new_drawing_reward', reward_enabled: newDrawingAdMode === 'rewarded', ad_format: newDrawingAdMode });
    void unlockDrawing(art);
  }

  async function unlockDrawing(art: NumberArt, placement: DrawingAdPlacement = 'new_drawing_reward') {
    if (rewardPending.current) return;
    rewardPending.current = true;
    setRewardDrawingId(art.id);
    try {
      const mode = await fetchDrawingAdMode(placement);
      if (mode === 'none') { openDrawing(art, true); return; }
      if (mode === 'interstitial') {
        await showDrawingCardInterstitial(placement).catch(() => undefined);
        openDrawing(art, true);
        return;
      }
      await initializeAds();
      trackEvent('reward_ad_requested', { drawing_id: art.id, placement });
      const result = await showHintReward(placement);
      trackEvent('reward_ad_result', { drawing_id: art.id, placement, result });
      if (result === 'earned') openDrawing(art, true);
      else if (result === 'unavailable') Alert.alert('Ad not ready', 'Please try again in a moment.');
    } catch {
      trackEvent('reward_ad_result', { drawing_id: art.id, placement, result: 'error' });
      Alert.alert('Ad not ready', 'Please try again in a moment.');
    } finally {
      rewardPending.current = false;
      setRewardDrawingId(null);
    }
  }

  function startDailyChallenge() {
    if (todayChallenge) {
      openDrawing(todayChallenge);
    } else {
      Alert.alert('Daily Challenge', status === 'loading' ? 'Today’s picture is loading.' : 'There’s no daily picture available right now.');
    }
  }

  const startedDrawings = useMemo(() => {
    const byId = new Map<string, NumberArt>();
    for (const art of [...history, ...cachedDrawings()]) {
      if (progress[art.id]?.length && !byId.has(art.id)) byId.set(art.id, art);
    }
    return byId;
  }, [history, progress]);
  const artwork: (NumberArt | CatalogListItem)[] = myArt
    ? [...startedDrawings.values()].filter((art) => {
        const count = art.regions.filter((region) => progress[art.id]?.includes(region.id)).length;
        if (count === 0) return false;
        const complete = count === art.regions.length;
        return historyFilter === 'completed' ? complete : !complete;
      })
    : paged.items;
  const visibleArtwork = myArt ? artwork.slice(0, historyVisibleCount) : artwork;
  const canShowPrevious = paged.page > 1 && !paged.loading;
  const canShowNext = paged.hasMore && artwork.length > 0;

  function changePage(move: () => void) {
    move();
    listScroll.current?.scrollTo({ y: 0, animated: !reduceMotion });
  }

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([refreshEvents(), paged.refresh()]);
      setProgress(loadProgress());
      const now = new Date();
      setToday(localDateKey(now));
      setStreak(loadDailyStreak(now));
    } finally {
      setRefreshing(false);
    }
  }

  const contentWidth = Math.min(viewportWidth, myArt ? HISTORY_MAX_WIDTH : 1000);
  const columns=contentWidth>=700?3:2;
  const gridGap = myArt ? HISTORY_GAP : CANVAS_TILE_GAP;
  const cardWidth = myArt
    ? (contentWidth - 2 * HISTORY_PADDING - HISTORY_GAP) / 2
    : (contentWidth - 48 - (columns - 1) * gridGap) / columns;
  const bannerWidth = contentWidth - 48;
  const showCanvasAds = isFocused && isConnected !== false;

  return <SafeAreaView
    style={[s.screen, canvasScreenStyle]}
    edges={['top','left','right']}
    onLayout={({ nativeEvent }) => setViewportWidth(nativeEvent.layout.width - left - right)}
  >
    <ScrollView
      ref={listScroll}
      style={{ flex: 1, width: '100%' }}
      contentContainerStyle={{ width: '100%', alignItems: 'center' }}
      horizontal={false}
      directionalLockEnabled
      alwaysBounceHorizontal={false}
      pinchGestureEnabled={false}
      contentInsetAdjustmentBehavior="never"
      bounces={!myArt}
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={!myArt}
      refreshControl={myArt ? undefined : <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
    >
      <View style={[
        myArt ? historyStyles.content : [s.content, canvasHeader.content],
        { width: contentWidth, overflow: 'hidden' },
      ]}>
      {myArt ? (
        <View>
          <Text style={canvasHeader.subtitle}>Your Art</Text>
          <Text accessibilityRole="header" style={canvasHeader.title}>History</Text>
        </View>
      ) : (
        <View style={canvasHeader.container}>
          <View style={canvasHeader.copy}>
            <Text style={canvasHeader.subtitle}>Your Creative</Text>
            <Text accessibilityRole="header" style={canvasHeader.title}>Canvas</Text>
          </View>
          <View style={canvasHeader.actions}>
            <Pressable accessibilityRole="button" accessibilityLabel="Open achievements" onPress={() => router.push('/achievements')} hitSlop={4}>
              <Image source={require('@/assets/images/canvas/daily-trophy.png')} style={canvasHeader.icon} accessible={false} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Open drawing calendar" onPress={() => router.push('/daily-calendar')} hitSlop={4}>
              <Image source={require('@/assets/images/canvas/daily-calendar.png')} style={canvasHeader.icon} accessible={false} />
            </Pressable>
          </View>
        </View>
      )}
      {!myArt && (todayChallenge || events.length > 0) && (
        <View style={canvasHeader.banners}>
          <FeaturedCarousel width={bannerWidth}>
            {[
              ...events.map((event) => (
                <EventCard key={event.id} event={event} onPress={() => router.push({ pathname: '/event', params: { eventId: event.id } })} />
              )),
              ...(todayChallenge ? [
                <DailyChallengeCard
                  key="daily-challenge"
                  challenge={todayChallenge}
                  filled={progress[todayChallenge.id]}
                  streak={streak}
                  width={bannerWidth}
                  onPress={startDailyChallenge}
                />,
              ] : []),
            ]}
          </FeaturedCarousel>
        </View>
      )}
      {myArt ? (
        <View accessibilityRole="tablist" style={historyStyles.filters}>
          {HISTORY_FILTERS.map(({ id, label }) => {
            const selected = id === historyFilter;
            return (
              <Pressable
                key={id}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => {
                  if (id === historyFilter) return;
                  setHistoryFilter(id);
                  setHistoryVisibleCount(HISTORY_PAGE_SIZE);
                  listScroll.current?.scrollTo({ y: 0, animated: !reduceMotion });
                }}
                style={[historyStyles.segment, selected && historyStyles.selectedSegment]}
              >
                <Text style={[historyStyles.segmentLabel, selected && historyStyles.selectedLabel]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filters}>
        {[{ id: null, label: 'All' }, ...categories].map(({ id, label }) => {
          const selected = id === activeFilter;
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected }}
              key={id === null ? 'all-filter' : `category-${id}`}
              onPress={() => setSelectedFilter(id)}
              style={[s.chip, selected && { backgroundColor: 'transparent' }]}
            >
              {selected && <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                <CategorySelectedBackground width="100%" height="100%" preserveAspectRatio="none" />
              </View>}
              <Text style={[s.chipText, selected && { color: '#3A3A3A' }]}>{label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>}
      {!myArt && (
        <View style={s.section}>
          <Text style={s.sectionTitle}>Find your next happy moment</Text>
        </View>
      )}
      <View style={[s.grid, { gap: gridGap }, myArt && historyStyles.grid]}>{visibleArtwork.flatMap((art, index) => {
        const filled = progress[art.id] ?? [];
        if (!myArt) {
          const isNew = 'addedAt' in art && art.addedAt !== null && localDateKey(new Date(art.addedAt)) === today;
          const thumbnail = startedDrawings.get(art.id) ?? art;
          const painted = new Set(filled);
          const paintedCount = filled.length ? thumbnail.regions.filter(({ id }) => painted.has(id)).length : 0;
          const progressLabel = paintedCount ? `, ${Math.round(paintedCount / thumbnail.regions.length * 100)}% painted` : '';
          const newLabel = isNew ? ', added today' : '';
          const isMystery = art.id.startsWith('mystery_') && 'mysteryDate' in art && !!art.mysteryDate;
          const mysteryHidden = isMystery && (thumbnail.regions.length === 0 || paintedCount < thumbnail.regions.length);
          const showAdBadge = isMystery ? mysteryAdMode !== 'none' : isNew && newDrawingAdMode !== 'none';
          const card = (
            <Pressable
              key={art.id}
              accessibilityRole="button"
              accessibilityLabel={`${mysteryHidden ? 'Mystery drawing' : art.title}${newLabel}${progressLabel}${showAdBadge ? ', watch ad to open' : ''}`}
              disabled={rewardDrawingId !== null}
              accessibilityState={{ disabled: rewardDrawingId !== null, busy: rewardDrawingId === art.id }}
              onPress={() => openGalleryDrawing(paintedCount ? thumbnail : art, isNew)}
              style={[canvasTile.card, { width: cardWidth, height: cardWidth }]}
            >
              <View pointerEvents="none" style={canvasTile.art}>
                {mysteryHidden ? <Image source={require('@/assets/images/canvas/mystery-question-marks.png')} style={StyleSheet.absoluteFill} contentFit="contain" accessible={false} /> : <Artwork art={paintedCount ? thumbnail : art} filled={filled} outlineOnly={!paintedCount} hideNumbers />}
              </View>
              {isMystery && (
                <View pointerEvents="none" style={canvasTile.mysteryBadge}>
                  <Text style={canvasTile.mysteryLabel}>Mystery</Text>
                </View>
              )}
              {isNew && (
                <View pointerEvents="none" style={canvasTile.ribbon}>
                  <Image
                    source={require('@/assets/images/canvas/new-drawing-ribbon.png')}
                    style={StyleSheet.absoluteFill}
                    contentFit="contain"
                    accessible={false}
                  />
                </View>
              )}
              {(showAdBadge || rewardDrawingId === art.id) && (
                <View pointerEvents="none" style={canvasTile.playBadge}>
                  {rewardDrawingId === art.id ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="play" size={18} color="#FFFFFF" accessible={false} />}
                </View>
              )}
            </Pressable>
          );
          if (showCanvasAds) {
            const completedRows = (index + 1) / columns;
            if (completedRows === 2) {
              return [card, <AdBanner key="canvas_grid" placement="canvas_grid" />];
            }
            if (completedRows === 4) {
              return [card, <AdBanner key="canvas_grid_middle" placement="canvas_grid_middle" />];
            }
          }
          return card;
        }

        return (
          <Pressable
            key={art.id}
            accessibilityRole="button"
            accessibilityLabel={art.title}
            onPress={() => openGalleryDrawing(art, false)}
            style={[historyStyles.card, { width: cardWidth }]}
          >
            <View pointerEvents="none" style={historyStyles.preview}>
              <Artwork art={art} filled={filled} hideNumbers />
            </View>
          </Pressable>
        );
      })}</View>
      {myArt && historyVisibleCount < artwork.length && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Load more history pictures"
          onPress={() => setHistoryVisibleCount((count) => count + HISTORY_PAGE_SIZE)}
          style={historyStyles.loadMore}
        >
          <Text style={[historyStyles.segmentLabel, historyStyles.selectedLabel]}>Load more</Text>
        </Pressable>
      )}
      {artwork.length === 0 && gridStatus === 'loading' && (
        <View style={s.empty}><ActivityIndicator accessibilityLabel="Loading pictures" /></View>
      )}
      {artwork.length === 0 && gridStatus === 'unavailable' && (
        <View style={s.empty}>
          <Text style={s.heroTitle}>Couldn’t load pictures</Text>
          <Pressable onPress={() => void paged.retry()} style={s.activeChip}>
            <Text style={{ color: 'white', padding: 14 }}>Try again</Text>
          </Pressable>
        </View>
      )}
      {artwork.length === 0 && gridStatus === 'ready' && <View style={s.empty}>
        <Text style={[s.heroTitle, myArt && historyStyles.emptyTitle]}>
          {myArt ? historyEmptyTitle : 'No pictures available'}
        </Text>
        {myArt && historyFilter === 'in-progress' && (
          <Pressable accessibilityRole="button" onPress={() => router.navigate('/(tabs)')} style={historyStyles.emptyAction}>
            <Text style={[historyStyles.segmentLabel, historyStyles.selectedLabel]}>Explore Canvas</Text>
          </Pressable>
        )}
      </View>}
      {!myArt && artwork.length > 0 && paged.loading && (
        <View style={s.more}><ActivityIndicator accessibilityLabel="Loading more pictures" /></View>
      )}
      {!myArt && artwork.length > 0 && paged.error && (
        <Pressable accessibilityRole="button" onPress={() => void paged.retry()} style={s.more}>
          <Text style={s.count}>Couldn’t load pictures. Tap to try again.</Text>
        </Pressable>
      )}
    {!myArt && (canShowPrevious || canShowNext) && (
      <View style={pagination.controls}>
        {canShowPrevious && (
          <PaginationButton direction="previous" disabled={paged.loading} onPress={() => changePage(paged.previous)} />
        )}
        {canShowNext && (
          <PaginationButton direction="next" disabled={paged.loading || paged.error} onPress={() => changePage(paged.next)} />
        )}
      </View>
    )}
      {!myArt && <Text style={s.footer}>Made for a slower, more colorful moment.</Text>}
      </View>
    </ScrollView>
  </SafeAreaView>;
}

function PaginationButton({ direction, disabled, onPress }: {
  direction: 'previous' | 'next';
  disabled: boolean;
  onPress: () => void;
}) {
  const isPrevious = direction === 'previous';
  const label = isPrevious ? 'Previous' : 'Next';
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={`${label} page`}
      accessibilityState={{ disabled }}
      activeOpacity={0.8}
      disabled={disabled}
      hitSlop={{ left: 4, right: 4 }}
      onPress={onPress}
      style={[pagination.button, pagination[direction], disabled && pagination.disabled]}
    >
      {isPrevious && <Ionicons name="chevron-back" size={22} color="#FFFFFF" accessible={false} />}
      <Text numberOfLines={1} adjustsFontSizeToFit style={pagination.label}>{label}</Text>
      {!isPrevious && <Ionicons name="chevron-forward" size={22} color="#FFFFFF" accessible={false} />}
    </TouchableOpacity>
  );
}

const pagination = StyleSheet.create({
  controls: { marginTop: 24, flexDirection: 'row', alignItems: 'center', gap: PAGINATION_GAP },
  button: {
    width: 108,
    backgroundColor: '#3A3A3A',
    minHeight: 48,
    flexDirection: 'row',
    flexShrink: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderRadius: 28,
    paddingHorizontal: 4,
  },
  label: { flexShrink: 1, color: '#FFFFFF', fontFamily: 'Poppins-SemiBold', fontSize: 15 },
  previous: {},
  next: { marginLeft: 'auto' },
  disabled: { opacity: 0.45, boxShadow: 'none' },
});

const canvasTile = StyleSheet.create({
  mysteryBadge: { position: 'absolute', left: 10, bottom: 10, backgroundColor: '#3A3A3A', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  mysteryLabel: { color: '#FFFFFF', fontFamily: 'Poppins-SemiBold', fontSize: 11 },
  playBadge: { position: 'absolute', right: 12, bottom: 12, width: 34, height: 34, borderRadius: 17, backgroundColor: '#3A3A3A', alignItems: 'center', justifyContent: 'center' },
  card: {
    borderRadius: CANVAS_TILE_RADIUS,
    padding: CANVAS_TILE_PADDING,
    backgroundColor: '#FFFFFF',
    boxShadow: '0 2px 10px rgba(58, 42, 36, 0.07)',
  },
  art: {
    flex: 1,
    borderRadius: CANVAS_TILE_RADIUS - CANVAS_TILE_PADDING,
    overflow: 'hidden',
  },
  ribbon: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 60,
    aspectRatio: 120 / 64,
    borderTopLeftRadius: CANVAS_TILE_RADIUS,
    overflow: 'hidden',
  },
});

const canvasHeader = StyleSheet.create({
  content: { paddingTop: 8 },
  container: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  copy: { flexShrink: 1 },
  subtitle: { color: '#838383', fontFamily: 'Poppins-Regular', fontSize: 12 },
  title: { color: '#3A3A3A', fontFamily: 'Fraunces-Regular', fontSize: 32, lineHeight: 36 },
  actions: { flexDirection: 'row', gap: 6 },
  icon: { width: 39, height: 39 },
  banners: { paddingTop: 23 },
});

const historyStyles = StyleSheet.create({
  content: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: HISTORY_MAX_WIDTH,
    paddingHorizontal: HISTORY_PADDING,
    paddingTop: 14,
    paddingBottom: 20,
  },
  filters: {
    flexDirection: 'row',
    marginTop: 14,
    padding: 4,
    borderRadius: 32,
    backgroundColor: '#E2DEDB',
  },
  segment: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 8,
    paddingVertical: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 28,
  },
  selectedSegment: { backgroundColor: '#3A3A3A' },
  segmentLabel: {
    color: '#3A3A3A',
    fontFamily: 'Poppins-Medium',
    fontSize: 15,
    textAlign: 'center',
  },
  selectedLabel: { color: '#FFFFFF' },
  grid: { marginTop: 20 },
  loadMore: {
    alignSelf: 'center',
    marginTop: 24,
    minHeight: 48,
    justifyContent: 'center',
    backgroundColor: '#3A3A3A',
    borderRadius: 24,
    paddingVertical: 12,
    paddingHorizontal: 28,
  },
  card: {
    aspectRatio: 1,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    boxShadow: '0 2px 10px rgba(58, 42, 36, 0.08)',
  },
  preview: { flex: 1, borderRadius: 20, overflow: 'hidden' },
  emptyTitle: { color: '#3A3A3A', textAlign: 'center' },
  emptyAction: {
    backgroundColor: '#3A3A3A',
    borderRadius: 24,
    paddingVertical: 12,
    paddingHorizontal: 18,
  },
});

const s=StyleSheet.create({screen:{flex:1,backgroundColor:'#FAF8F5'},content:{padding:24,paddingBottom:115,maxWidth:1000,width:'100%',alignSelf:'center'},heroTitle:{fontFamily:'Fraunces-Regular',fontSize:25,color:'#45435A',marginVertical:9},filters:{gap:4,paddingVertical:24},chip:{paddingHorizontal:12,paddingVertical:10,borderRadius:24},activeChip:{backgroundColor:'#77718F',borderRadius:24},chipText:{fontSize:14,color:'#838383',fontFamily:'Poppins-Medium'},section:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},sectionTitle:{fontFamily:'Poppins-SemiBold',fontSize:13,color:'#494554'},count:{fontSize:10,color:'#99909A'},grid:{flexDirection:'row',flexWrap:'wrap',gap:14,marginTop:18},empty:{paddingVertical:45,alignItems:'center',gap:15},more:{paddingVertical:22,alignItems:'center'},footer:{textAlign:'center',color:'#ADA5AF',fontSize:10,marginTop:35}});
