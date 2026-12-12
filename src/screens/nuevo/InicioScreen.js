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
import { getNewsFor, getMyLocalData, getCommunity } from '../../services/discoverService';
import { getTrending, getBecauseYouWatched } from '../../services/catalogService';
import { saveItem, invalidateLocalListCache } from '../../services/storageService';
import { checkForNewVersion } from '../../services/versionService';
import { completedOf, FIELD_BY_TYPE } from '../../shared/missionsEngine';
import VersionUpdateModal from '../../components/VersionUpdateModal';
import Avatar from '../../components/social/Avatar';
import RecommendationsStrip from '../../components/social/RecommendationsStrip';
import { Chips, SectionHeader, PosterCard, Poster } from '../../components/nuevo/UI';
import { openNews } from './NewsScreen';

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

export default function InicioScreen({ navigation }) {
  const { width } = useWindowDimensions();
  const [types, setTypes] = useState([]);
  const [cat, setCat] = useState('all');
  const [trending, setTrending] = useState({});
  const [heroIndex, setHeroIndex] = useState(0);
  const [mine, setMine] = useState({});
  const [because, setBecause] = useState({ source: null, items: [] });
  const [news, setNews] = useState([]);
  const [friendsAct, setFriendsAct] = useState([]);
  const [top, setTop] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [version, setVersion] = useState(null);
  const isGuest = !auth.currentUser || auth.currentUser.isAnonymous;
  const heroRef = useRef(null);

  // Aviso de nueva versión (como antes)
  useEffect(() => {
    const t = setTimeout(() => {
      checkForNewVersion().then((v) => v && setVersion(v)).catch(() => {});
    }, 2500);
    return () => clearTimeout(t);
  }, []);

  const loadBase = useCallback(async (force = false) => {
    const t = await getEnabledTypes(force);
    setTypes(t);
    const [m, n, friends, community] = await Promise.all([
      getMyLocalData(),
      getNewsFor(t, force).catch(() => []),
      isGuest ? [] : getFriends(force).catch(() => []),
      getCommunity().catch(() => ({ topAdded: [] })),
    ]);
    setMine(m);
    setNews(n);
    setFriendsAct(buildActivity(friends, t, 30));
    setTop(community.topAdded || []);
    // Tendencias de cada categoría activada (en paralelo, cada una por su lado)
    t.forEach((type) => {
      getTrending(type).then((list) => setTrending((prev) => ({ ...prev, [type]: list })));
    });
  }, [isGuest]);

  useEffect(() => { loadBase(false); }, [loadBase]);
  useFocusEffect(useCallback(() => { getMyLocalData().then(setMine).catch(() => {}); }, []));

  const visibleTypes = cat === 'all' ? types : [cat];

  // "Porque viste…": lo último que terminaste (mejor si lo puntuaste alto) de cine o series
  useEffect(() => {
    const candidates = [];
    for (const type of visibleTypes.filter((x) => x === 'movie' || x === 'tv')) {
      const arr = mine[FIELD_BY_TYPE[type]] || [];
      const done = new Set(completedOf(mine, type).map((x) => x.id));
      for (const it of arr) {
        if (it && done.has(String(it.id))) candidates.push({ type, it, score: (Number(it.userRating) || 6) * 1e13 + (Date.parse(it.updatedAt || it.timestamp || 0) || 0) });
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    const pick = candidates.slice(0, 5)[Math.floor(Math.random() * Math.min(3, candidates.length))];
    if (!pick) { setBecause({ source: null, items: [] }); return; }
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

  const hero = useMemo(() => interleave(visibleTypes.map((t) => trending[t] || []), 8), [trending, cat, types.join(',')]);
  const newsShown = useMemo(() => {
    const list = news.filter((n) => cat === 'all' || n.category === cat);
    return [...list.filter((n) => n.matched), ...list.filter((n) => !n.matched)].slice(0, 3);
  }, [news, cat]);
  const friendsShown = friendsAct.filter((a) => cat === 'all' || a.type === cat).slice(0, 3);
  const topShown = top.filter((x) => visibleTypes.includes(x.type)).slice(0, 5);

  const addToList = async (card) => {
    try {
      await saveItem(card.type, normalizeItem(card.type, card.raw || card), 'Watchlist');
      invalidateLocalListCache(LOCAL_KEYS[card.type]);
      setMine(await getMyLocalData());
    } catch (e) {
      Alert.alert('No se pudo añadir', 'Inténtalo desde su ficha.');
    }
  };

  const chips = [{ id: 'all', label: 'Todo' }, ...types.map((t) => ({ id: t, label: TYPE_META[t].plural }))];
  const heroW = width - 32;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.topBar}>
        <View style={styles.logoRow}>
          <View style={styles.logo}><Text style={styles.logoT}>T</Text></View>
          <Text style={styles.logoText}>Trackly</Text>
        </View>
        <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.navigate('Search')} hitSlop={6}>
          <MaterialIcons name="search" size={24} color={C.text} />
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: 30 }}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.accent} colors={[C.accent]} onRefresh={async () => { setRefreshing(true); setTrending({}); await loadBase(true); setRefreshing(false); }} />}
      >
        <Chips items={chips} value={cat} onChange={(v) => { setCat(v); setHeroIndex(0); heroRef.current?.scrollToOffset?.({ offset: 0, animated: false }); }} style={{ marginTop: 4 }} />

        {/* Tendencias */}
        <SectionHeader title="Tendencia esta semana" action={hero.length ? `${heroIndex + 1} / ${hero.length}` : null} />
        {hero.length ? (
          <FlatList
            ref={heroRef}
            data={hero}
            horizontal
            pagingEnabled={false}
            snapToInterval={heroW + 12}
            decelerationRate="fast"
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16 }}
            keyExtractor={(c) => `${c.type}-${c.id}`}
            onMomentumScrollEnd={(e) => setHeroIndex(Math.round(e.nativeEvent.contentOffset.x / (heroW + 12)))}
            renderItem={({ item: c, index }) => {
              const inList = savedKeys.has(`${c.type}-${c.id}`);
              const genreYear = [TYPE_META[c.type].label, c.year].filter(Boolean).join(' · ');
              return (
                <TouchableOpacity activeOpacity={0.9} onPress={() => openItem(navigation, c.type, c.raw)} style={[styles.hero, { width: heroW, marginRight: 12 }]}>
                  <Image source={{ uri: c.backdrop || c.image }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                  <LinearGradient colors={['rgba(15,15,17,0)', 'rgba(15,15,17,0.55)', 'rgba(15,15,17,0.96)']} style={StyleSheet.absoluteFill} />
                  <View style={styles.heroBody}>
                    <Text style={styles.heroKicker}>#{index + 1} {TYPE_META[c.type].plural.toUpperCase()}</Text>
                    <Text style={styles.heroTitle} numberOfLines={2}>{c.title}</Text>
                    <Text style={styles.heroMeta}>{genreYear}{c.rating ? ` · ★ ${c.rating.toFixed(1).replace('.', ',')}` : ''}</Text>
                    <TouchableOpacity style={[styles.heroBtn, inList && styles.heroBtnOn]} onPress={() => !inList && addToList(c)} activeOpacity={0.85}>
                      <Text style={[styles.heroBtnText, inList && { color: C.text }]}>{inList ? '✓ En tu biblioteca' : '+ Mi lista'}</Text>
                    </TouchableOpacity>
                  </View>
                </TouchableOpacity>
              );
            }}
          />
        ) : (
          <View style={[styles.hero, styles.heroEmpty, { marginHorizontal: 16 }]}><Text style={styles.muted}>Cargando tendencias…</Text></View>
        )}

        {!isGuest ? <RecommendationsStrip navigation={navigation} /> : null}

        {/* Porque viste… */}
        {because.source && because.items.length ? (
          <>
            <SectionHeader title="Porque viste ">
              <Text style={{ color: C.accent }}>{because.source.title}</Text>
            </SectionHeader>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
              {because.items.map((c) => <PosterCard key={`${c.type}-${c.id}`} card={c} onPress={() => openItem(navigation, c.type, c.raw)} />)}
            </ScrollView>
          </>
        ) : null}

        {/* Noticias para ti */}
        {newsShown.length ? (
          <>
            <SectionHeader title="Noticias para ti" action="Ver todas" onAction={() => navigation.navigate('Noticias')} />
            {newsShown.map((n) => (
              <TouchableOpacity key={n.link} style={styles.newsRow} onPress={() => openNews(n)} activeOpacity={0.85}>
                {n.image ? <Image source={{ uri: n.image }} style={styles.newsThumb} /> : <View style={styles.newsThumb} />}
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={[styles.newsWhy, { color: n.matched ? C.accent : CAT_COLOR[n.category] }]} numberOfLines={1}>
                    {n.matched ? `PORQUE SIGUES ${String(n.matched).toUpperCase()}` : `${CAT_LABEL[n.category]} · CATEGORÍA QUE SIGUES`}
                  </Text>
                  <Text style={styles.newsTitle} numberOfLines={2}>{n.title}</Text>
                  <Text style={styles.newsSrc}>{n.source} · {relativeTime(n.date)}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </>
        ) : null}

        {/* Amigos */}
        {!isGuest ? (
          <>
            <SectionHeader title="Tus amigos están viendo" action={friendsShown.length ? 'Ver todo' : null} onAction={() => navigation.navigate('SocialTab')} />
            {friendsShown.length ? friendsShown.map((a) => (
              <TouchableOpacity key={a.aid} style={styles.friendRow} onPress={() => openItem(navigation, a.type, a.item)} activeOpacity={0.85}>
                <Avatar name={a.ownerName} photo={a.ownerPhoto} size={40} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={styles.friendText} numberOfLines={1}><Text style={styles.bold}>{a.ownerName}</Text> {a.done ? 'ha terminado' : 'ha empezado'}</Text>
                  <Text style={styles.friendTitle} numberOfLines={1}>{a.title}{a.rating ? ` · ★ ${a.rating}` : ''}</Text>
                </View>
                <Text style={styles.when}>{relativeTime(a.t)}</Text>
              </TouchableOpacity>
            )) : (
              <TouchableOpacity style={styles.emptyCard} onPress={() => navigation.navigate('Social')}>
                <MaterialIcons name="person-add" size={22} color={C.muted} />
                <Text style={styles.emptyText}>Añade amigos para ver qué están viendo.</Text>
              </TouchableOpacity>
            )}
          </>
        ) : null}

        {/* Lo más añadido */}
        {topShown.length ? (
          <>
            <SectionHeader title="Lo más añadido en Trackly" />
            <View style={styles.topCard}>
              {topShown.map((x, i) => (
                <TouchableOpacity key={`${x.type}-${x.id}`} style={[styles.topRow, i > 0 && styles.topRowBorder]} onPress={() => openItem(navigation, x.type, x)} activeOpacity={0.85}>
                  <Text style={styles.rank}>{i + 1}</Text>
                  <Poster uri={imageUrl(x.image, 'w154')} type={x.type} width={36} height={52} radius={6} />
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={styles.topTitle} numberOfLines={1}>{x.title}</Text>
                    <Text style={styles.muted}>{TYPE_META[x.type].label}</Text>
                  </View>
                  <Text style={styles.topCount}>{x.count} {x.count === 1 ? 'persona' : 'personas'}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        ) : null}

        {isGuest ? (
          <TouchableOpacity style={styles.guest} onPress={() => navigation.navigate('Register', { isLinkingAnonymous: true })}>
            <Text style={styles.guestTitle}>Estás como invitado</Text>
            <Text style={styles.muted}>Crea una cuenta para no perder tus listas y usar la parte social.</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>

      <VersionUpdateModal
        visible={!!version}
        versionData={version}
        onDownload={() => setVersion(null)}
        onDismiss={() => setVersion(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10 },
  logoRow: { flexDirection: 'row', alignItems: 'center' },
  logo: { width: 32, height: 32, borderRadius: 9, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  logoT: { color: C.bg, fontWeight: '900', fontSize: 18 },
  logoText: { color: C.text, fontSize: 24, fontWeight: '800', marginLeft: 10, letterSpacing: -0.5 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' },
  hero: { height: 230, borderRadius: 18, overflow: 'hidden', backgroundColor: C.surface },
  heroEmpty: { alignItems: 'center', justifyContent: 'center' },
  heroBody: { position: 'absolute', left: 16, right: 16, bottom: 16 },
  heroKicker: { color: C.accent, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  heroTitle: { color: C.text, fontSize: 24, fontWeight: '800', marginTop: 4 },
  heroMeta: { color: '#D8D3C8', fontSize: 13, marginTop: 4 },
  heroBtn: { alignSelf: 'flex-start', backgroundColor: C.text, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 9, marginTop: 12 },
  heroBtnOn: { backgroundColor: 'rgba(255,255,255,0.15)' },
  heroBtnText: { color: C.bg, fontWeight: '800', fontSize: 14 },
  muted: { color: C.muted, fontSize: 12 },
  newsRow: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginBottom: 14 },
  newsThumb: { width: 64, height: 64, borderRadius: 10, backgroundColor: C.surface2 },
  newsWhy: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  newsTitle: { color: C.text, fontSize: 14, fontWeight: '700', marginTop: 3, lineHeight: 19 },
  newsSrc: { color: C.faint, fontSize: 11, marginTop: 3 },
  friendRow: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginBottom: 14 },
  friendText: { color: C.muted, fontSize: 13 },
  friendTitle: { color: C.text, fontSize: 14, fontWeight: '700', marginTop: 2 },
  bold: { color: C.text, fontWeight: '700' },
  when: { color: C.faint, fontSize: 12, marginLeft: 8 },
  emptyCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 14, padding: 14, marginHorizontal: 16 },
  emptyText: { color: C.muted, marginLeft: 10, flex: 1 },
  topCard: { backgroundColor: C.surface, borderRadius: 16, marginHorizontal: 16, paddingHorizontal: 12 },
  topRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10 },
  topRowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  rank: { color: C.accent, fontSize: 20, fontWeight: '900', width: 28 },
  topTitle: { color: C.text, fontWeight: '700', fontSize: 14 },
  topCount: { color: C.muted, fontSize: 12, marginLeft: 8 },
  guest: { backgroundColor: C.surface, borderRadius: 14, padding: 14, margin: 16, borderWidth: 1, borderColor: C.accent },
  guestTitle: { color: C.text, fontWeight: '800', fontSize: 15, marginBottom: 4 },
});
