import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, Image, StyleSheet, ActivityIndicator, Linking, Alert, useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { WebView } from 'react-native-webview';
import { auth } from '../../config/firebase';
import { C, TYPE_META, openItem } from '../../config/theme';
import { getDetails, getSeasons, realId } from '../../services/catalogService';
import { saveItem, getItemStatus, invalidateLocalListCache } from '../../services/storageService';
import { friendsRatingsFor } from '../../services/socialService';
import { Ratings } from '../../components/social/ItemSocialBlock';
import RecommendModal from '../../components/social/RecommendModal';
import AddToCustomListsModal from '../../components/AddToCustomListsModal';
import Avatar from '../../components/social/Avatar';
import { Stars, SectionHeader, PosterCard, Poster } from '../../components/nuevo/UI';

const LOCAL_KEYS = { movie: 'myMovies', tv: 'myTVShows', game: 'myGames', book: 'myBooks' };

// Estados de cada tipo: [valor guardado, texto, icono]
const STATES = {
  movie: [['Watchlist', 'Pendiente', 'bookmark-border'], ['Watched', 'Vista', 'check']],
  tv: [['Watchlist', 'Pendiente', 'bookmark-border'], ['Watching', 'Viendo', 'play-arrow'], ['Watched', 'Vista', 'check']],
  game: [['Watchlist', 'Pendiente', 'bookmark-border'], ['Playing', 'Jugando', 'sports-esports'], ['Played', 'Jugado', 'check']],
  book: [['Watchlist', 'Pendiente', 'bookmark-border'], ['Reading', 'Leyendo', 'auto-stories'], ['Read', 'Leído', 'check']],
};
const DONE = { movie: 'Watched', tv: 'Watched', game: 'Played', book: 'Read' };

const trailerHtml = (key) => `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>html,body{margin:0;padding:0;background:#000;height:100%;overflow:hidden}iframe{border:0;width:100%;height:100%}</style></head>
<body><iframe src="https://www.youtube.com/embed/${key}?autoplay=1&playsinline=1&rel=0&modestbranding=1" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></body></html>`;

function Trailer({ video }) {
  const [playing, setPlaying] = useState(false);
  if (!video) return null;
  return (
    <View>
      <View style={styles.trailerBox}>
        {playing ? (
          <WebView
            source={{ html: trailerHtml(video.key), baseUrl: 'https://trackly.app' }}
            style={{ flex: 1, backgroundColor: '#000' }}
            allowsFullscreenVideo
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            javaScriptEnabled
            domStorageEnabled
          />
        ) : (
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={0.9} onPress={() => setPlaying(true)}>
            <Image source={{ uri: `https://img.youtube.com/vi/${video.key}/hqdefault.jpg` }} style={StyleSheet.absoluteFill} />
            <View style={styles.playBtn}><MaterialIcons name="play-arrow" size={42} color="#fff" /></View>
          </TouchableOpacity>
        )}
      </View>
      <View style={styles.trailerFoot}>
        <Text style={styles.trailerName} numberOfLines={1}>{video.name || 'Tráiler'} · en la app</Text>
        <TouchableOpacity onPress={() => Linking.openURL(`https://www.youtube.com/watch?v=${video.key}`).catch(() => {})}>
          <Text style={styles.link}>Abrir en YouTube</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function Episodes({ seasons, watched, onToggle, onToggleSeason }) {
  const [open, setOpen] = useState(null);
  if (!seasons?.length) return null;
  return (
    <View style={{ marginHorizontal: 16 }}>
      {seasons.map((s) => {
        const ids = s.episodes.map((e) => e.id);
        const seen = ids.filter((id) => watched.includes(id)).length;
        const isOpen = open === s.season_number;
        return (
          <View key={s.id || s.season_number} style={styles.season}>
            <TouchableOpacity style={styles.seasonHead} onPress={() => setOpen(isOpen ? null : s.season_number)} activeOpacity={0.8}>
              <View style={{ flex: 1 }}>
                <Text style={styles.seasonTitle}>{s.name || `Temporada ${s.season_number}`}</Text>
                <Text style={styles.seasonMeta}>{seen}/{ids.length} episodios</Text>
              </View>
              <TouchableOpacity onPress={() => onToggleSeason(ids, seen < ids.length)} hitSlop={8} style={{ marginRight: 10 }}>
                <MaterialIcons name={seen === ids.length && ids.length ? 'check-circle' : 'radio-button-unchecked'} size={24} color={seen === ids.length && ids.length ? C.green : C.faint} />
              </TouchableOpacity>
              <MaterialIcons name={isOpen ? 'expand-less' : 'expand-more'} size={24} color={C.muted} />
            </TouchableOpacity>
            <View style={styles.seasonBar}><View style={{ width: `${ids.length ? (seen / ids.length) * 100 : 0}%`, height: 3, backgroundColor: C.accent }} /></View>
            {isOpen ? s.episodes.map((e) => {
              const on = watched.includes(e.id);
              return (
                <TouchableOpacity key={e.id} style={styles.episode} onPress={() => onToggle(e.id)} activeOpacity={0.8}>
                  <Text style={styles.epNum}>{e.episode_number}</Text>
                  <Text style={[styles.epName, on && { color: C.muted }]} numberOfLines={1}>{e.name}</Text>
                  <MaterialIcons name={on ? 'check-circle' : 'radio-button-unchecked'} size={22} color={on ? C.green : C.faint} />
                </TouchableOpacity>
              );
            }) : null}
          </View>
        );
      })}
    </View>
  );
}

export default function FichaScreen({ navigation, route, type }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const base = route.params?.item || {};
  const [d, setD] = useState(null);
  const [status, setStatus] = useState(null);
  const [rating, setRating] = useState(0);
  const [watched, setWatched] = useState([]);
  const [seasons, setSeasons] = useState([]);
  const [friends, setFriends] = useState([]);
  const [showFull, setShowFull] = useState(false);
  const [recommendOpen, setRecommendOpen] = useState(false);
  const [listsOpen, setListsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const isGuest = !auth.currentUser || auth.currentUser.isAnonymous;
  const id = realId(base.id);

  useEffect(() => {
    let alive = true;
    getDetails(type, base).then((x) => alive && setD(x)).catch(() => alive && setD({ type, id, raw: base, title: base.title || base.name || '', cast: [], crew: [], providers: [], videos: [], similar: [] }));
    getItemStatus(type, id).then((s) => {
      if (!alive || !s) return;
      setStatus(s.status || null);
      setRating(Number(s.userRating) || 0);
      setWatched(Array.isArray(s.watchedEpisodes) ? s.watchedEpisodes : []);
    }).catch(() => {});
    friendsRatingsFor(type, id).then((f) => alive && setFriends(f)).catch(() => {});
    if (type === 'tv') getSeasons(id).then((s) => alive && setSeasons(s || []));
    return () => { alive = false; };
  }, [type, id]);

  const itemToSave = useCallback(() => ({ ...(d?.raw || base), id }), [d, base, id]);

  const persist = async (newStatus, newRating = rating, newWatched = watched) => {
    setSaving(true);
    try {
      await saveItem(type, itemToSave(), newStatus, newStatus ? newRating || null : null, type === 'tv' ? (newStatus ? newWatched : []) : []);
      invalidateLocalListCache(LOCAL_KEYS[type]);
    } catch (e) {
      Alert.alert('No se pudo guardar', 'Comprueba tu conexión e inténtalo de nuevo.');
    } finally {
      setSaving(false);
    }
  };

  const allEpisodeIds = () => seasons.flatMap((s) => s.episodes.map((e) => e.id));

  const onState = async (value) => {
    if (status === value) {
      // Volver a tocar el estado activo lo quita de la biblioteca
      setStatus(null); setRating(0); setWatched([]);
      await persist(null, 0, []);
      return;
    }
    let w = watched;
    if (type === 'tv' && value === 'Watched' && seasons.length) w = allEpisodeIds();
    setStatus(value);
    setWatched(w);
    await persist(value, rating, w);
  };

  const onRate = async (r) => {
    let st = status;
    // Puntuar algo que no estaba empezado lo marca como terminado
    if (!st || st === 'Watchlist') st = DONE[type];
    setRating(r);
    setStatus(st);
    await persist(st, r);
  };

  const toggleEpisodes = async (ids, on) => {
    const set = new Set(watched);
    ids.forEach((x) => (on ? set.add(x) : set.delete(x)));
    const w = [...set];
    const total = allEpisodeIds().length;
    const st = total && w.length === total ? 'Watched' : w.length ? 'Watching' : status === 'Watchlist' ? 'Watchlist' : (status || 'Watching');
    setWatched(w);
    setStatus(st);
    await persist(st, rating, w);
  };

  const meta = TYPE_META[type];
  const heroH = 300;
  const rated = friends.filter((f) => f.status && f.status !== 'Watchlist');
  const amazonUrl = type === 'movie' || type === 'tv'
    ? `https://www.primevideo.com/search/ref=atv_nb_sr?phrase=${encodeURIComponent(d?.title || '')}&tag=trackly-21`
    : `https://www.amazon.es/s?k=${encodeURIComponent(`${d?.title || ''} ${type === 'game' ? 'juego' : 'libro'}`)}&tag=trackly-21`;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 + insets.bottom }}>
        {/* Cabecera */}
        <View style={{ height: heroH + insets.top }}>
          {d?.backdrop || d?.poster ? (
            <Image source={{ uri: d.backdrop || d.poster }} style={StyleSheet.absoluteFill} blurRadius={d?.backdrop ? 0 : 12} />
          ) : null}
          <LinearGradient colors={['rgba(15,15,17,0.35)', 'rgba(15,15,17,0.2)', 'rgba(15,15,17,0.85)', C.bg]} style={StyleSheet.absoluteFill} />
          <View style={[styles.heroTop, { paddingTop: insets.top + 6 }]}>
            <TouchableOpacity style={styles.roundBtn} onPress={() => navigation.goBack()}>
              <MaterialIcons name="arrow-back" size={22} color="#fff" />
            </TouchableOpacity>
            <View style={{ flexDirection: 'row' }}>
              {!isGuest ? (
                <TouchableOpacity style={styles.roundBtn} onPress={() => setRecommendOpen(true)}>
                  <MaterialIcons name="send" size={20} color="#fff" />
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity style={[styles.roundBtn, { marginLeft: 8 }]} onPress={() => setListsOpen(true)}>
                <MaterialIcons name="playlist-add" size={22} color="#fff" />
              </TouchableOpacity>
            </View>
          </View>
          <View style={styles.heroBottom}>
            <Poster uri={d?.poster} type={type} width={96} height={140} radius={12} style={styles.heroPoster} />
            <View style={{ flex: 1, marginLeft: 14 }}>
              <Text style={styles.kicker}>{meta.label.toUpperCase()}</Text>
              <Text style={styles.title} numberOfLines={3}>{d?.title || base.title || base.name}</Text>
              {d?.meta ? <Text style={styles.meta} numberOfLines={2}>{d.meta}</Text> : null}
              {d?.rating ? (
                <View style={styles.extRating}>
                  <Text style={styles.extStar}>★ {d.rating.toFixed(1).replace('.', ',')}</Text>
                  <Text style={styles.extSrc}>{d.ratingSource}</Text>
                </View>
              ) : null}
            </View>
          </View>
        </View>

        {!d ? <ActivityIndicator color={C.accent} style={{ marginTop: 20 }} /> : null}

        {/* Estados */}
        <View style={styles.states}>
          {STATES[type].map(([value, label, icon]) => {
            const on = status === value;
            return (
              <TouchableOpacity key={value} style={[styles.state, on && styles.stateOn]} onPress={() => onState(value)} disabled={saving} activeOpacity={0.85}>
                <MaterialIcons name={icon} size={20} color={on ? C.bg : '#D8D3C8'} />
                <Text style={[styles.stateText, on && { color: C.bg }]}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Tu nota */}
        <View style={styles.rateRow}>
          <Text style={styles.rateLabel}>Tu nota</Text>
          <Stars value={rating} onChange={onRate} size={30} />
          <Text style={styles.rateNum}>{rating ? `${rating}/10` : ''}</Text>
        </View>

        {/* Amigos y comunidad */}
        {rated.length ? (
          <View style={styles.friendsBox}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <View style={{ flexDirection: 'row' }}>
                {rated.slice(0, 3).map((f, i) => (
                  <Avatar key={f.id} name={f.name} photo={f.photo} size={30} style={{ marginLeft: i ? -8 : 0, borderWidth: 2, borderColor: C.surface }} />
                ))}
              </View>
              <Text style={styles.friendsText} numberOfLines={2}>
                <Text style={styles.bold}>{rated.slice(0, 2).map((f) => f.name).join(', ')}{rated.length > 2 ? ` y ${rated.length - 2} más` : ''}</Text>
                {' '}{rated.length === 1 ? 'lo ha' : 'lo han'} {type === 'game' ? 'jugado' : type === 'book' ? 'leído' : 'visto'}
              </Text>
            </View>
          </View>
        ) : null}
        <View style={{ marginHorizontal: 16 }}>
          <Ratings type={type} id={id} />
        </View>

        {/* Episodios */}
        {type === 'tv' && seasons.length ? (
          <>
            <SectionHeader title="Episodios" action={`${watched.length}/${allEpisodeIds().length}`} />
            <Episodes seasons={seasons} watched={watched} onToggle={(eid) => toggleEpisodes([eid], !watched.includes(eid))} onToggleSeason={toggleEpisodes} />
          </>
        ) : null}

        {/* Dónde verla */}
        {d ? (
          <>
            <SectionHeader title={type === 'movie' || type === 'tv' ? 'Dónde verla' : type === 'game' ? 'Dónde conseguirlo' : 'Dónde conseguirlo'} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
              {(d.providers || []).map((p) => (
                <TouchableOpacity key={p.id} style={styles.provider} onPress={() => p.url && Linking.openURL(p.url).catch(() => {})}>
                  <Image source={{ uri: p.logo }} style={styles.providerLogo} />
                  <Text style={styles.providerText}>{p.name}</Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity style={styles.provider} onPress={() => Linking.openURL(amazonUrl).catch(() => {})}>
                <MaterialIcons name={type === 'movie' || type === 'tv' ? 'play-circle-filled' : 'shopping-cart'} size={22} color="#00A8E1" />
                <Text style={styles.providerText}>{type === 'movie' || type === 'tv' ? 'Alquilar en Prime Video' : 'Comprar en Amazon'}</Text>
              </TouchableOpacity>
            </ScrollView>
          </>
        ) : null}

        {/* Sinopsis */}
        {d?.overview ? (
          <>
            <SectionHeader title="Sinopsis" />
            <TouchableOpacity activeOpacity={0.8} onPress={() => setShowFull(!showFull)} style={{ marginHorizontal: 16 }}>
              <Text style={styles.overview} numberOfLines={showFull ? undefined : 4}>{d.overview}</Text>
              {d.overview.length > 220 ? <Text style={styles.link}>{showFull ? 'Leer menos' : 'Leer más'}</Text> : null}
            </TouchableOpacity>
          </>
        ) : null}

        {/* Reparto */}
        {d?.cast?.length ? (
          <>
            <SectionHeader title="Reparto" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
              {d.cast.map((c) => (
                <TouchableOpacity key={`${c.id}-${c.role}`} style={styles.castItem} onPress={() => navigation.push('ActorDetails', { actor: c.raw })} activeOpacity={0.85}>
                  {c.photo ? <Image source={{ uri: c.photo }} style={styles.castPhoto} /> : (
                    <Avatar name={c.name} size={64} />
                  )}
                  <Text style={styles.castName} numberOfLines={2}>{c.name}</Text>
                  <Text style={styles.castRole} numberOfLines={1}>{c.role}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </>
        ) : null}

        {/* Dirección, guion, estudio, autor… */}
        {d?.crew?.length ? (
          <View style={styles.crewRow}>
            {d.crew.map((c) => (
              <View key={c.job} style={[styles.crewCard, { width: d.crew.length > 1 ? (width - 32 - 10) / 2 : width - 32 }]}>
                <Text style={styles.crewJob}>{c.job}</Text>
                <Text style={styles.crewName} numberOfLines={3}>{c.name}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {/* Capturas (juegos) */}
        {d?.screenshots?.length ? (
          <>
            <SectionHeader title="Capturas" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
              {d.screenshots.slice(0, 8).map((u) => <Image key={u} source={{ uri: u }} style={styles.shot} />)}
            </ScrollView>
          </>
        ) : null}

        {/* Tráiler */}
        {d?.videos?.length ? (
          <>
            <SectionHeader title="Tráiler" />
            <View style={{ marginHorizontal: 16 }}><Trailer video={d.videos[0]} /></View>
          </>
        ) : null}

        {/* Similares */}
        {d?.similar?.length ? (
          <>
            <SectionHeader title={d.similarTitle || 'Si te gusta, prueba'} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
              {d.similar.map((c) => <PosterCard key={`${c.type}-${c.id}`} card={c} width={100} meta={c.year} onPress={() => openItem({ navigate: (r, p) => navigation.push(r, p) }, c.type, c.raw)} />)}
            </ScrollView>
          </>
        ) : null}

        {!isGuest ? (
          <TouchableOpacity style={styles.recommend} onPress={() => setRecommendOpen(true)} activeOpacity={0.85}>
            <MaterialIcons name="send" size={18} color="#fff" />
            <Text style={styles.recommendText}>Recomendar a un amigo</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>

      {d ? <RecommendModal visible={recommendOpen} type={type} item={{ ...d.raw, id, title: d.title }} onClose={() => setRecommendOpen(false)} /> : null}
      <AddToCustomListsModal visible={listsOpen} onClose={() => setListsOpen(false)} item={itemToSave()} itemType={type} />
    </View>
  );
}

export const FichaMovie = (p) => <FichaScreen {...p} type="movie" />;
export const FichaTV = (p) => <FichaScreen {...p} type="tv" />;
export const FichaGame = (p) => <FichaScreen {...p} type="game" />;
export const FichaBook = (p) => <FichaScreen {...p} type="book" />;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 12 },
  roundBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  heroBottom: { position: 'absolute', left: 16, right: 16, bottom: 6, flexDirection: 'row', alignItems: 'flex-end' },
  heroPoster: { borderWidth: 2, borderColor: 'rgba(255,255,255,0.12)' },
  kicker: { color: C.accent, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  title: { color: C.text, fontSize: 26, fontWeight: '800', marginTop: 2, lineHeight: 30 },
  meta: { color: '#D8D3C8', fontSize: 13, marginTop: 4 },
  extRating: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  extStar: { color: C.gold, fontWeight: '800', fontSize: 15 },
  extSrc: { color: C.muted, fontSize: 11, marginLeft: 6, fontWeight: '700' },
  states: { flexDirection: 'row', gap: 8, marginHorizontal: 16, marginTop: 18 },
  state: { flex: 1, height: 56, borderRadius: 14, backgroundColor: C.surface, borderWidth: 1, borderColor: '#2E2E34', alignItems: 'center', justifyContent: 'center' },
  stateOn: { backgroundColor: C.accent, borderColor: C.accent },
  stateText: { color: '#D8D3C8', fontSize: 13, fontWeight: '700', marginTop: 2 },
  rateRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 14, marginHorizontal: 16, marginTop: 10, paddingHorizontal: 14, paddingVertical: 10 },
  rateLabel: { color: C.text, fontWeight: '700', fontSize: 15, marginRight: 12 },
  rateNum: { color: C.gold, fontWeight: '800', marginLeft: 'auto' },
  friendsBox: { backgroundColor: C.surface, borderRadius: 14, marginHorizontal: 16, marginTop: 10, padding: 12 },
  friendsText: { color: C.muted, fontSize: 13, marginLeft: 10, flex: 1 },
  bold: { color: C.text, fontWeight: '700' },
  provider: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 12, paddingHorizontal: 12, height: 46, marginRight: 8 },
  providerLogo: { width: 26, height: 26, borderRadius: 6 },
  providerText: { color: C.text, fontWeight: '600', marginLeft: 8 },
  overview: { color: '#D8D3C8', fontSize: 15, lineHeight: 22 },
  link: { color: C.accent, fontWeight: '700', marginTop: 6 },
  castItem: { width: 84, marginRight: 10, alignItems: 'center' },
  castPhoto: { width: 64, height: 64, borderRadius: 32, backgroundColor: C.surface2 },
  castName: { color: C.text, fontSize: 12, fontWeight: '700', textAlign: 'center', marginTop: 6 },
  castRole: { color: C.muted, fontSize: 11, textAlign: 'center' },
  crewRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginHorizontal: 16, marginTop: 16 },
  crewCard: { backgroundColor: C.surface, borderRadius: 14, padding: 12 },
  crewJob: { color: C.muted, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  crewName: { color: C.text, fontSize: 14, fontWeight: '700', marginTop: 4 },
  shot: { width: 240, height: 135, borderRadius: 10, marginRight: 10, backgroundColor: C.surface2 },
  trailerBox: { aspectRatio: 16 / 9, borderRadius: 14, overflow: 'hidden', backgroundColor: '#000' },
  playBtn: { position: 'absolute', top: '50%', left: '50%', marginLeft: -34, marginTop: -34, width: 68, height: 68, borderRadius: 34, backgroundColor: 'rgba(229,83,61,0.92)', alignItems: 'center', justifyContent: 'center' },
  trailerFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  trailerName: { color: C.muted, fontSize: 12, flex: 1, marginRight: 10 },
  season: { backgroundColor: C.surface, borderRadius: 12, marginBottom: 8, overflow: 'hidden' },
  seasonHead: { flexDirection: 'row', alignItems: 'center', padding: 12 },
  seasonTitle: { color: C.text, fontWeight: '700', fontSize: 15 },
  seasonMeta: { color: C.muted, fontSize: 12, marginTop: 2 },
  seasonBar: { height: 3, backgroundColor: C.surface2 },
  episode: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  epNum: { color: C.muted, width: 28, fontWeight: '700' },
  epName: { color: C.text, flex: 1, marginRight: 8 },
  recommend: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: C.accent, borderRadius: 14, paddingVertical: 14, marginHorizontal: 16, marginTop: 26 },
  recommendText: { color: '#fff', fontWeight: '800', fontSize: 15, marginLeft: 8 },
});
