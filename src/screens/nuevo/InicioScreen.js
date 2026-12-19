import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, Image, StyleSheet, FlatList, useWindowDimensions, RefreshControl, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from '@react-navigation/native';
import { auth } from '../../config/firebase';
import { C, TYPE_META, relativeTime, openItem, normalizeItem, imageUrl } from '../../config/theme';
import { getEnabledTypes, getFriends, buildActivity } from '../../services/socialService';
import { getNewsFor, getMyLocalData, getPublicLists, getFollowedLists, setFollowList } from '../../services/discoverService';
import {
  getTrending, getBecauseYouWatched, getByProviderMixed, STREAMING, getDigitalReleases, seasonalTheme, getSeasonal, activeHomeSections, getHomeSection, getReleaseAlerts, getTrendingTrailers,
  pickGenreRows, getGenreRow, GAME_ROWS, BOOK_ROWS, getGameRow, getBookRow, pickRows,
} from '../../services/catalogService';
import { getMyGamification, getHomeConfig, getFollowing } from '../../services/discoverService';
import { flyToLibrary } from '../../services/flyToLibrary';
import WhatToWatch from '../../components/nuevo/WhatToWatch';
import TrailersRow from '../../components/nuevo/TrailersRow';
import { useIsFocused } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { REWIND_SEEN_KEY } from '../../services/rewindService';
import { ProgressBar } from './MissionsScreen';
import { saveItem, invalidateLocalListCache } from '../../services/storageService';
import { checkForNewVersion } from '../../services/versionService';
import { completedOf, FIELD_BY_TYPE } from '../../shared/missionsEngine';
import VersionUpdateModal from '../../components/VersionUpdateModal';
import RecommendationsStrip from '../../components/social/RecommendationsStrip';
import ActivityPosterCard from '../../components/social/ActivityPosterCard';
import { Chips, SectionHeader, PosterCard, StatusBadge, statusLook } from '../../components/nuevo/UI';
import { useLibraryStatus } from '../../services/libraryStatus';
import { openNews } from './NewsScreen';
import { tr, locale, loc } from '../../i18n/tr';
import ZapInboxBanner from '../../components/zap/ZapInboxBanner';

const LOCAL_KEYS = { movie: 'myMovies', tv: 'myTVShows', game: 'myGames', book: 'myBooks' };
const CAT_COLOR = { movie: '#7FB8E6', tv: '#D9A3E6', game: '#9AD1A0', book: '#F2C14E' };
const CAT_LABEL = { movie: 'CINE', tv: 'SERIES', game: 'JUEGOS', book: 'LIBROS' };

const interleave = (lists, max) => {
  const out = [];
  for (let i = 0; out.length < max && lists.some((l) => l[i]); i++) {
    for (const l of lists) if (l[i] && out.length < max) out.push(l[i]);
  }
  return out;
};

// Fila horizontal de carteles
function Row({ title, items, navigation, action, onAction }) {
  if (!items?.length) return null;
  return (
    <>
      <SectionHeader title={title} action={action} onAction={onAction} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
        {items.map((c) => <PosterCard key={`${c.type}-${c.id}`} card={c} onPress={() => openItem(navigation, c.type, c.raw)} />)}
      </ScrollView>
    </>
  );
}

export default function InicioScreen({ navigation }) {
  const { width } = useWindowDimensions();
  const [types, setTypes] = useState([]);
  const [cat, setCat] = useState('all');
  const [trending, setTrending] = useState({});
  const [mine, setMine] = useState({});
  const [releases, setReleases] = useState([]);
  // Tráilers: el vídeo solo se reproduce si la sección está a la vista y la pantalla activa
  const [trailers, setTrailers] = useState([]);
  const [trailersY, setTrailersY] = useState(null);
  const [scrollY, setScrollY] = useState(0);
  const focused = useIsFocused();
  const { height: winH } = useWindowDimensions();
  const [wtwOpen, setWtwOpen] = useState(false);
  // Rebobinado: del 1 de diciembre al 31 de enero; se abre solo la primera vez
  const rewindOn = (() => { const d = new Date(); return d.getMonth() === 11 || d.getMonth() === 0; })();
  useEffect(() => {
    if (!rewindOn || isGuest) return;
    AsyncStorage.getItem(REWIND_SEEN_KEY).then((v) => { if (!v) setTimeout(() => navigation.navigate('Rewind'), 250); }).catch(() => {});
  }, []);
  const [because, setBecause] = useState({ source: null, items: [] });
  const [news, setNews] = useState([]);
  const [friendsAct, setFriendsAct] = useState([]);
  const [provider, setProvider] = useState(STREAMING[0].id);
  const [providerItems, setProviderItems] = useState({});
  const [deadProviders, setDeadProviders] = useState([]);
  const [digital, setDigital] = useState([]);
  // Secciones especiales: vienen de content/home.json; si no se pueden leer, las de siempre
  const [specials, setSpecials] = useState([]);
  const [genreRows] = useState(() => pickGenreRows(['movie', 'tv'], 3));
  const [genreItems, setGenreItems] = useState({});
  const [gameRows] = useState(() => pickRows(GAME_ROWS, 3));
  const [bookRows] = useState(() => pickRows(BOOK_ROWS, 2));
  const [extraItems, setExtraItems] = useState({});
  const [seasonMission, setSeasonMission] = useState(null);
  const [lists, setLists] = useState([]);
  const [followed, setFollowed] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [version, setVersion] = useState(null);
  const isGuest = !auth.currentUser || auth.currentUser.isAnonymous;
  const heroRef = useRef(null);
  const heroTouched = useRef(false);
  const heroPos = useRef(0);
  const statusOf = useLibraryStatus();

  useEffect(() => {
    const t = setTimeout(() => { checkForNewVersion().then((v) => v && setVersion(v)).catch(() => {}); }, 2500);
    return () => clearTimeout(t);
  }, []);

  const loadBase = useCallback(async (force = false) => {
    const t = await getEnabledTypes(force);
    setTypes(t);
    const [m, n, friends, pl, f] = await Promise.all([
      getMyLocalData(),
      getNewsFor(t, force).catch(() => []),
      isGuest ? [] : getFriends(force).catch(() => []),
      getPublicLists().catch(() => ({})),
      getFollowedLists().catch(() => []),
    ]);
    setMine(m);
    setNews(n);
    getTrendingTrailers(t && t.length ? t : ['movie', 'tv', 'game']).then(setTrailers).catch(() => {});
    (isGuest ? Promise.resolve([]) : getFollowing()).then((fol) => getReleaseAlerts(m, auth.currentUser?.uid, fol)).then(setReleases).catch(() => {});
    // En la tira de Inicio solo van títulos (no misiones ni listas compartidas)
    setFriendsAct(buildActivity(friends, t, 40).filter((a) => a && a.item && TYPE_META[a.type]).slice(0, 30));
    setFollowed(f);
    // Dos listas sugeridas al azar (primero las que no sigues)
    const all = Object.values(pl || {}).filter((l) => t.includes(l.type));
    // Orden al azar (estable mientras la pantalla está abierta); se eligen por categoría al pintar
    setLists([...all.filter((l) => !f.includes(l.id)).sort(() => Math.random() - 0.5), ...all.filter((l) => f.includes(l.id))]);
    t.forEach((type) => getTrending(type).then((list) => setTrending((prev) => ({ ...prev, [type]: list }))));
    if (t.includes('game')) gameRows.forEach((r) => getGameRow(r).then((items) => setExtraItems((p) => ({ ...p, [r.title]: items }))));
    if (t.includes('book')) bookRows.forEach((r) => getBookRow(r).then((items) => setExtraItems((p) => ({ ...p, [r.title]: items }))));
    // Una misión de temporada al azar, con su lista
    getMyGamification().then((g) => {
      // Misiones pendientes con lista: primero las de temporada, luego las permanentes (al azar)
      const withList = (g?.missions || []).filter((mm) => !mm.completed && mm.listId && g.lists?.[mm.listId] && (mm.kind === 'permanent' || mm.active));
      const shuffled = withList.sort(() => Math.random() - 0.5).sort((a, b) => (a.kind === 'season' ? 0 : 1) - (b.kind === 'season' ? 0 : 1));
      setSeasonMission(shuffled.map((mm) => ({ mission: mm, list: g.lists[mm.listId] })));
    }).catch(() => {});
    const screen = t.filter((x) => x === 'movie' || x === 'tv');
    if (screen.length) {
      getDigitalReleases().then(setDigital);
      (async () => {
        let secs = null;
        try {
          const cfg = await getHomeConfig();
          if (cfg?.sections) secs = activeHomeSections(cfg);
        } catch (e) { /* sin conexión */ }
        if (!secs) {
          const theme = seasonalTheme();
          secs = theme ? [{ id: theme.id, title: theme.title, source: theme.keyword ? { kind: 'keyword', keyword: theme.keyword } : { kind: 'discover', type: 'movie', params: theme.params } }] : [];
        }
        const lists = secs.some((x) => x.source?.kind === 'list') ? await getPublicLists().catch(() => ({})) : {};
        const out = await Promise.all(secs.map(async (x) => ({ ...x, items: await getHomeSection(x, lists).catch(() => []) })));
        setSpecials(out.filter((x) => x.items.length));
      })();
      genreRows.filter((g) => screen.includes(g.type)).forEach((g) => getGenreRow(g).then((items) => setGenreItems((prev) => ({ ...prev, [g.title]: items }))));
    }
  }, [isGuest]);

  useEffect(() => { loadBase(false); }, [loadBase]);
  useFocusEffect(useCallback(() => { getMyLocalData().then(setMine).catch(() => {}); }, []));

  const screenTypes = types.filter((x) => x === 'movie' || x === 'tv');
  const visibleTypes = cat === 'all' ? types : [cat];
  const showScreenRows = cat === 'all' ? screenTypes.length > 0 : cat === 'movie' || cat === 'tv';
  const byCat = (items) => (cat === 'all' ? items : items.filter((c) => c.type === cat));

  // Lo más visto en la plataforma elegida
  useEffect(() => {
    if (!showScreenRows) return;
    const key = `${provider}-${cat}`;
    if (providerItems[key]) return;
    getByProviderMixed(provider, cat === 'all' ? screenTypes : [cat]).then((items) => {
      setProviderItems((prev) => ({ ...prev, [key]: items }));
      // Si una plataforma no devuelve nada, se quita de la lista
      if (!items.length) {
        setDeadProviders((d) => [...d, provider]);
        const next = STREAMING.find((p) => p.id !== provider && !deadProviders.includes(p.id));
        if (next) setProvider(next.id);
      }
    });
  }, [provider, cat, screenTypes.join(',')]);

  // "Porque te gustó…": algo que terminaste y puntuaste alto
  useEffect(() => {
    const candidates = [];
    for (const type of visibleTypes.filter((x) => x === 'movie' || x === 'tv')) {
      const done = new Set(completedOf(mine, type).map((x) => x.id));
      for (const it of mine[FIELD_BY_TYPE[type]] || []) {
        if (it && done.has(String(it.id)) && (Number(it.userRating) || 0) >= 7) candidates.push({ type, it });
      }
    }
    const pick = candidates.sort(() => Math.random() - 0.5)[0];
    if (!pick) { setBecause({ source: null, items: [] }); return undefined; }
    let alive = true;
    getBecauseYouWatched(pick.type, pick.it.id).then((items) => {
      if (!alive) return;
      const saved = new Set((mine[FIELD_BY_TYPE[pick.type]] || []).map((x) => String(x?.id)));
      setBecause({ source: { type: pick.type, title: pick.it.title || pick.it.name }, items: items.filter((c) => !saved.has(String(c.id))).slice(0, 12) });
    });
    return () => { alive = false; };
  }, [cat, types.join(','), Object.keys(mine).length]);

  const savedKeys = useMemo(() => {
    const s = new Set();
    for (const [type, field] of Object.entries(FIELD_BY_TYPE)) for (const it of mine[field] || []) if (it) s.add(`${type}-${it.id}`);
    return s;
  }, [mine]);

  // Avance automático de las tendencias (se para cuando el usuario las mueve)
  useEffect(() => {
    heroTouched.current = false;
    heroPos.current = 0;
    const timer = setInterval(() => {
      if (heroTouched.current || !heroRef.current) return;
      heroPos.current = (heroPos.current + 1) % Math.max(1, Math.min(16, Object.values(trending).reduce((n, l) => n + l.length, 0)));
      try { heroRef.current.scrollToIndex({ index: heroPos.current, animated: true, viewPosition: 0 }); } catch (e) { /* aún no está */ }
    }, 4500);
    return () => clearInterval(timer);
  }, [cat, Object.keys(trending).length]);

  const hero = useMemo(() => interleave(visibleTypes.map((t) => trending[t] || []), 16), [trending, cat, types.join(',')]);
  const newsShown = useMemo(() => {
    const list = news.filter((n) => cat === 'all' || n.category === cat);
    return [...list.filter((n) => n.matched), ...list.filter((n) => !n.matched)].slice(0, 3);
  }, [news, cat]);
  const friendsShown = friendsAct.filter((a) => a.kind !== 'mission' && (cat === 'all' || a.type === cat)).slice(0, 10);
  // Una misión y una lista de la categoría elegida (en Todo, de cualquiera)
  const missionShown = (seasonMission || []).find((x) => cat === 'all' || x.list.type === cat) || null;
  const listsShown = lists.filter((l) => (cat === 'all' || l.type === cat) && l.id !== missionShown?.list?.id).slice(0, cat === 'all' ? 2 : 1);

  const refreshMine = async (type) => {
    invalidateLocalListCache(LOCAL_KEYS[type]);
    setMine(await getMyLocalData());
  };

  const addToList = async (card) => {
    try {
      await saveItem(card.type, normalizeItem(card.type, card.raw || card), 'Watchlist');
      await refreshMine(card.type);
    } catch (e) {
      Alert.alert(tr("No se pudo añadir"), tr("Inténtalo desde su ficha."));
    }
  };

  // "Añadir la lista" la guarda en Mis listas (Biblioteca); no toca tus pendientes
  const addWholeList = async (l) => {
    if (isGuest) { Alert.alert(tr("Necesitas una cuenta"), tr("Crea una cuenta para guardar listas.")); return; }
    try {
      const on = followed.includes(l.id);
      await setFollowList(l.id, !on);
      setFollowed((f) => (on ? f.filter((x) => x !== l.id) : [...f, l.id]));
    } catch (e) {
      Alert.alert(tr("No se pudo guardar la lista"));
    }
  };

  const chips = [{ id: 'all', label: tr("Todo") }, ...types.map((t) => ({ id: t, label: TYPE_META[t].plural }))];
  const heroW = Math.round(width * 0.8);
  const providerKey = `${provider}-${cat}`;
  const releasesShown = releases.filter((x) => cat === 'all' || x.type === cat);
  const trailersShown = trailers.filter((x) => cat === 'all' || x.type === cat);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.topBar}>
        <View style={styles.logoRow}>
          <Image source={require('../../../assets/logo-small.png')} style={styles.logo} />
          <Text style={styles.logoText}>Trackly</Text>
        </View>
        <View style={{ flexDirection: 'row' }}>
          <TouchableOpacity style={[styles.iconBtn, { marginRight: 10 }]} onPress={() => setWtwOpen(true)} hitSlop={6}>
            <MaterialIcons name="casino" size={22} color={C.text} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.navigate('Search')} hitSlop={6}>
            <MaterialIcons name="search" size={24} color={C.text} />
          </TouchableOpacity>
        </View>
      </View>
      <WhatToWatch visible={wtwOpen} onClose={() => setWtwOpen(false)} navigation={navigation} userData={mine} types={types} />

      <ScrollView
        contentContainerStyle={{ paddingBottom: 30 }}
        scrollEventThrottle={250}
        onScroll={(e) => setScrollY(e.nativeEvent.contentOffset.y)}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.accent} colors={[C.accent]} onRefresh={async () => { setRefreshing(true); setTrending({}); setProviderItems({}); await loadBase(true); setRefreshing(false); }} />}
      >
        <Chips items={chips} value={cat} onChange={(v) => { setCat(v); heroRef.current?.scrollToOffset?.({ offset: 0, animated: false }); }} style={{ marginTop: 4 }} />

        {!isGuest ? <ZapInboxBanner navigation={navigation} /> : null}

        {/* Tendencias: scroll horizontal de tarjetas grandes que avanza sola hasta que lo tocas */}
        <SectionHeader title={tr("Tendencia esta semana")} />
        {hero.length ? (
          <FlatList
            ref={heroRef}
            data={hero}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16 }}
            keyExtractor={(c) => `${c.type}-${c.id}`}
            onScrollBeginDrag={() => { heroTouched.current = true; }}
            getItemLayout={(_, index) => ({ length: heroW + 12, offset: (heroW + 12) * index, index })}
            renderItem={({ item: c, index }) => {
              const st = statusOf(c.type, c.id);
              const look = statusLook(st);
              const overview = c.raw?.overview || c.raw?.description || '';
              return (
                <TouchableOpacity activeOpacity={0.9} onPress={() => openItem(navigation, c.type, c.raw)} style={[styles.hero, { width: heroW, marginRight: 12 }]}>
                  <Image source={{ uri: c.backdrop || c.image }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                  <LinearGradient colors={['rgba(15,15,17,0.1)', 'rgba(15,15,17,0.6)', 'rgba(15,15,17,0.97)']} style={StyleSheet.absoluteFill} />
                  <View style={styles.heroBody}>
                    <Text style={styles.heroKicker}>#{index + 1} · {TYPE_META[c.type].label.toUpperCase()}</Text>
                    <Text style={styles.heroTitle} numberOfLines={2}>{c.title}</Text>
                    <Text style={styles.heroMeta}>{[c.year, c.rating ? `★ ${c.rating.toFixed(1).replace('.', ',')}` : null].filter(Boolean).join(' · ')}</Text>
                    {overview ? <Text style={styles.heroOverview} numberOfLines={2}>{overview}</Text> : null}
                    <TouchableOpacity style={[styles.heroBtn, look && { backgroundColor: look.bg }]} onPress={(e) => { if (st) return; flyToLibrary(e.nativeEvent.pageX, e.nativeEvent.pageY); addToList(c); }} activeOpacity={0.85}>
                      <Text style={[styles.heroBtnText, look && { color: look.fg || '#fff' }]}>{look ? `✓ ${look.label}` : tr("+ Mi lista")}</Text>
                    </TouchableOpacity>
                  </View>
                </TouchableOpacity>
              );
            }}
          />
        ) : (
          <View style={[styles.hero, styles.heroEmpty, { marginHorizontal: 16, width: heroW }]}><Text style={styles.muted}>{tr("Cargando tendencias…")}</Text></View>
        )}

        {/* Estrenos de lo tuyo: temporadas nuevas de tus series y pendientes que llegan a plataformas */}
        {releasesShown.length ? (
          <>
            <SectionHeader title={tr("Estrenos de lo tuyo")} />
            <FlatList
              horizontal
              data={releasesShown}
              keyExtractor={(x) => `${x.type}-${x.id}`}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 16 }}
              renderItem={({ item: x }) => (
                <TouchableOpacity style={styles.relCard} activeOpacity={0.85} onPress={() => openItem(navigation, x.type, x.raw)}>
                  <View>
                    {x.poster ? <Image source={{ uri: x.poster }} style={styles.relPoster} /> : <View style={[styles.relPoster, { backgroundColor: C.surface2 }]} />}
                    <StatusBadge status={statusOf(x.type, x.id)} onAdd={() => addToList({ type: x.type, raw: x.raw })} size={26} style={{ position: 'absolute', right: 6, bottom: 6 }} />
                    <View style={[styles.relTag, { backgroundColor: x.upcoming ? C.surface : C.accent }]}>
                      <Text style={styles.relTagText} numberOfLines={1}>{x.upcoming ? tr("PRÓXIMAMENTE") : tr("NUEVO")}</Text>
                    </View>
                  </View>
                  <Text style={styles.relTitle} numberOfLines={1}>{x.title}</Text>
                  <Text style={styles.relLabel} numberOfLines={1}>{x.label}</Text>
                  <Text style={styles.relWhen} numberOfLines={1}>{x.upcoming ? new Date(x.when).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) : tr("Ya disponible")}</Text>
                </TouchableOpacity>
              )}
            />
          </>
        ) : null}

        {!isGuest ? <RecommendationsStrip navigation={navigation} /> : null}

        {/* Amigos, en carteles */}
        {friendsShown.length ? (
          <>
            <SectionHeader title={tr("Tus amigos")} action={tr("Ver todo")} onAction={() => navigation.navigate('SocialTab')} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
              {friendsShown.map((a) => (
                <View key={a.aid} style={{ marginRight: 12 }}>
                  <ActivityPosterCard
                    a={a}
                    width={128}
                    onPress={() => openItem(navigation, a.type, a.item)}
                    onAvatar={() => navigation.navigate('UserProfile', { userId: a.ownerId })}
                  />
                </View>
              ))}
            </ScrollView>
          </>
        ) : null}

        {/* Tráilers del momento (películas, series y juegos; los libros no tienen) */}
        {trailersShown.length ? (
          <View onLayout={(e) => setTrailersY(e.nativeEvent.layout.y)}>
            <SectionHeader title={tr('Tráilers del momento')} />
            <TrailersRow
              items={trailersShown}
              navigation={navigation}
              active={focused && trailersY !== null && trailersY < scrollY + winH - 160 && trailersY + 260 > scrollY + 80}
            />
          </View>
        ) : null}

        {/* Temporada (Navidad, Halloween…) */}
        {showScreenRows ? specials.map((x) => <Row key={x.id} title={loc(x)} items={byCat(x.items)} navigation={navigation} />) : null}

        {/* Plataformas */}
        {showScreenRows ? (
          <>
            <SectionHeader title={tr("Lo más visto en")} />
            <Chips items={STREAMING.filter((p) => !deadProviders.includes(p.id))} value={provider} onChange={setProvider} style={{ marginBottom: 12 }} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
              {(providerItems[providerKey] || []).map((c) => <PosterCard key={`${c.type}-${c.id}`} card={c} onPress={() => openItem(navigation, c.type, c.raw)} />)}
            </ScrollView>
          </>
        ) : null}

        {(cat === 'all' || cat === 'movie') && screenTypes.includes('movie') ? (
          <Row title={tr("Estrenos en plataformas digitales")} items={digital} navigation={navigation} />
        ) : null}

        {/* Misión de temporada con su lista */}
        {missionShown ? (() => {
          const { mission: mm, list: l } = missionShown;
          return (
            <View style={[styles.listCard, { borderWidth: 1, borderColor: mm.badge?.color || C.gold }]}>
              <TouchableOpacity onPress={() => navigation.navigate('PublicList', { listId: l.id, missionId: mm.id })} activeOpacity={0.85}>
                <Text style={[styles.listKicker, { color: C.gold }]}>{tr(
                    "{0} · +{1} PUNTOS",
                    [mm.kind === 'season' ? tr("MISIÓN DE TEMPORADA") : tr("MISIÓN"), mm.points]
                  )}</Text>
                <Text style={styles.listTitle}>{loc(mm, 'title')}</Text>
                <Text style={styles.muted}>{loc(mm, 'description')}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
                  <View style={{ flex: 1 }}><ProgressBar value={mm.progress} max={mm.target} color={C.gold} height={6} /></View>
                  <Text style={[styles.muted, { marginLeft: 8 }]}>{mm.progress}/{mm.target}</Text>
                </View>
              </TouchableOpacity>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12, marginHorizontal: -14 }} contentContainerStyle={{ paddingHorizontal: 14 }}>
                {(l.items || []).slice(0, 15).map((i) => {
                  const done = (mm.matchedIds || []).includes(String(i.id));
                  const inList = savedKeys.has(`${l.type}-${i.id}`);
                  return (
                    <TouchableOpacity key={i.id} style={{ width: 84, marginRight: 8 }} onPress={() => openItem(navigation, l.type, i)} activeOpacity={0.85}>
                      <Image source={{ uri: imageUrl(i.image, 'w185') }} style={[styles.listPoster, done && { opacity: 0.5 }]} />
                      <StatusBadge status={statusOf(l.type, i.id)} onAdd={() => addToList({ type: l.type, raw: i })} size={24} style={styles.addDot} />
                      <Text style={styles.listItemTitle} numberOfLines={1}>{i.title}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
              <View style={styles.listFoot}>
                <Text style={[styles.muted, { flex: 1, marginRight: 8 }]}>{mm.kind === 'season' ? tr("Cuenta lo que termines durante la temporada") : tr("Llevas {0} de {1}", [mm.progress, mm.target])}</Text>
                <TouchableOpacity style={[styles.listBtn, followed.includes(l.id) && styles.listBtnOn]} onPress={() => addWholeList(l)}>
                  <Text style={[styles.listBtnText, followed.includes(l.id) && { color: C.green }]}>{followed.includes(l.id) ? tr("✓ En mis listas") : tr("Añadir a mis listas")}</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })() : null}

        {/* Listas sugeridas */}
        {listsShown.map((l) => {
          const seen = (l.items || []).filter((i) => savedKeys.has(`${l.type}-${i.id}`)).length;
          return (
            <View key={l.id} style={styles.listCard}>
              <TouchableOpacity onPress={() => navigation.navigate('PublicList', { listId: l.id })} activeOpacity={0.85}>
                <Text style={styles.listKicker}>{tr("LISTA SUGERIDA{0}", [l.category ? ` · ${loc(l, 'category').toUpperCase()}` : ''])}</Text>
                <Text style={styles.listTitle}>{loc(l, 'title')}</Text>
                <Text style={styles.muted}>{loc(l, 'description')}</Text>
              </TouchableOpacity>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12, marginHorizontal: -14 }} contentContainerStyle={{ paddingHorizontal: 14 }}>
                {(l.items || []).slice(0, 15).map((i) => {
                  const inList = savedKeys.has(`${l.type}-${i.id}`);
                  return (
                    <TouchableOpacity key={i.id} style={{ width: 84, marginRight: 8 }} onPress={() => openItem(navigation, l.type, i)} activeOpacity={0.85}>
                      <Image source={{ uri: imageUrl(i.image, 'w185') }} style={styles.listPoster} />
                      <StatusBadge status={statusOf(l.type, i.id)} onAdd={() => addToList({ type: l.type, raw: i })} size={24} style={styles.addDot} />
                      <Text style={styles.listItemTitle} numberOfLines={1}>{i.title}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
              <View style={styles.listFoot}>
                <Text style={styles.muted}>{tr("Tienes {0} de {1}", [seen, (l.items || []).length])}</Text>
                <TouchableOpacity style={[styles.listBtn, followed.includes(l.id) && styles.listBtnOn]} onPress={() => addWholeList(l)}>
                  <Text style={[styles.listBtnText, followed.includes(l.id) && { color: C.green }]}>{followed.includes(l.id) ? tr("✓ En mis listas") : tr("Añadir a mis listas")}</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })}

        {/* Géneros al azar */}
        {showScreenRows ? genreRows
          .filter((g) => (cat === 'all' ? screenTypes.includes(g.type) : g.type === cat))
          .map((g) => <Row key={g.title} title={g.title} items={genreItems[g.title]} navigation={navigation} />) : null}

        {/* Juegos y libros */}
        {(cat === 'all' || cat === 'game') && types.includes('game')
          ? (cat === 'all' ? gameRows.slice(0, 1) : gameRows).map((r) => <Row key={r.title} title={r.title} items={extraItems[r.title]} navigation={navigation} />)
          : null}
        {(cat === 'all' || cat === 'book') && types.includes('book')
          ? (cat === 'all' ? bookRows.slice(0, 1) : bookRows).map((r) => <Row key={r.title} title={r.title} items={extraItems[r.title]} navigation={navigation} />)
          : null}

        {/* Noticias para ti */}
        {newsShown.length ? (
          <>
            <SectionHeader title={tr("Noticias para ti")} action={tr("Ver todas")} onAction={() => navigation.navigate('Noticias')} />
            {newsShown.map((n) => (
              <TouchableOpacity key={n.link} style={styles.newsRow} onPress={() => openNews(n, navigation)} activeOpacity={0.85}>
                {n.image ? <Image source={{ uri: n.image }} style={styles.newsThumb} /> : <View style={styles.newsThumb} />}
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={[styles.newsWhy, { color: n.matched ? C.accent : CAT_COLOR[n.category] }]} numberOfLines={1}>
                    {n.matched ? tr("EN TU BIBLIOTECA: {0}", [String(n.matched).toUpperCase()]) : CAT_LABEL[n.category]}
                  </Text>
                  <Text style={styles.newsTitle} numberOfLines={2}>{n.title}</Text>
                  <Text style={styles.newsSrc}>{n.source} · {relativeTime(n.date)}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </>
        ) : null}

        {/* Porque te gustó… (al final) */}
        {because.source && because.items.length ? (
          <>
            <SectionHeader title={tr("Porque te gustó ")}>
              <Text style={{ color: C.accent }}>{because.source.title}</Text>
            </SectionHeader>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
              {because.items.map((c) => <PosterCard key={`${c.type}-${c.id}`} card={c} onPress={() => openItem(navigation, c.type, c.raw)} />)}
            </ScrollView>
          </>
        ) : null}

        {isGuest ? (
          <TouchableOpacity style={styles.guest} onPress={() => navigation.navigate('Register', { isLinkingAnonymous: true })}>
            <Text style={styles.guestTitle}>{tr("Estás como invitado")}</Text>
            <Text style={styles.muted}>{tr("Crea una cuenta para no perder tus listas y usar la parte social.")}</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>

      <VersionUpdateModal visible={!!version} versionData={version} onDownload={() => setVersion(null)} onDismiss={() => setVersion(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10 },
  rewind: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 12, borderRadius: 16, overflow: 'hidden', padding: 14 },
  rewindTitle: { color: '#fff', fontWeight: '900', fontSize: 16 },
  rewindSub: { color: 'rgba(255,255,255,0.85)', fontSize: 12, marginTop: 2 },
  relCard: { width: 120, marginRight: 12 },
  relPoster: { width: 120, height: 180, borderRadius: 12 },
  relTag: { position: 'absolute', left: 6, top: 6, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  relTagText: { color: '#fff', fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  relTitle: { color: C.text, fontWeight: '700', marginTop: 6 },
  relLabel: { color: C.gold, fontSize: 12, fontWeight: '700', marginTop: 1 },
  relWhen: { color: C.muted, fontSize: 12 },
  logoRow: { flexDirection: 'row', alignItems: 'center' },
  logo: { width: 34, height: 34, borderRadius: 9 },
  logoText: { color: C.text, fontSize: 24, fontWeight: '800', marginLeft: 10, letterSpacing: -0.5 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' },
  hero: { height: 260, borderRadius: 18, overflow: 'hidden', backgroundColor: C.surface },
  heroEmpty: { alignItems: 'center', justifyContent: 'center' },
  heroBody: { position: 'absolute', left: 16, right: 16, bottom: 16 },
  heroKicker: { color: C.accent, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  heroTitle: { color: C.text, fontSize: 24, fontWeight: '800', marginTop: 4 },
  heroMeta: { color: '#D8D3C8', fontSize: 13, marginTop: 4 },
  heroOverview: { color: '#C9C4BA', fontSize: 12, marginTop: 6, lineHeight: 16 },
  heroBtn: { alignSelf: 'flex-start', backgroundColor: C.text, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 9, marginTop: 12 },
  heroBtnOn: { backgroundColor: 'rgba(255,255,255,0.15)' },
  heroBtnText: { color: C.bg, fontWeight: '800', fontSize: 14 },
  muted: { color: C.muted, fontSize: 12 },
  listCard: { backgroundColor: C.surface, borderRadius: 18, marginHorizontal: 16, marginTop: 26, padding: 14, overflow: 'hidden' },
  listKicker: { color: C.accent, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  listTitle: { color: C.text, fontSize: 19, fontWeight: '800', marginTop: 3, marginBottom: 3 },
  listPoster: { width: 84, height: 124, borderRadius: 8, backgroundColor: C.surface2 },
  listItemTitle: { color: C.text, fontSize: 11, marginTop: 4 },
  addDot: { position: 'absolute', right: 4, top: 96 },
  listFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 },
  listBtn: { backgroundColor: C.text, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 8 },
  listBtnOn: { backgroundColor: C.surface2 },
  listBtnText: { color: C.bg, fontWeight: '800', fontSize: 13 },
  newsRow: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginBottom: 14 },
  newsThumb: { width: 64, height: 64, borderRadius: 10, backgroundColor: C.surface2 },
  newsWhy: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  newsTitle: { color: C.text, fontSize: 14, fontWeight: '700', marginTop: 3, lineHeight: 19 },
  newsSrc: { color: C.faint, fontSize: 11, marginTop: 3 },
  guest: { backgroundColor: C.surface, borderRadius: 14, padding: 14, margin: 16, borderWidth: 1, borderColor: C.accent },
  guestTitle: { color: C.text, fontWeight: '800', fontSize: 15, marginBottom: 4 },
});
