import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, Image, StyleSheet, ActivityIndicator, Linking, Alert, useWindowDimensions,
  Modal, TextInput, Platform, Animated, Easing, AccessibilityInfo,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { flyToLibrary } from '../../services/flyToLibrary';
import { MaterialIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { WebView } from 'react-native-webview';
import { auth } from '../../config/firebase';
import { C, TYPE_META, openItem } from '../../config/theme';
import { getDetails, getSeasons, realId, steamUrlFor } from '../../services/catalogService';
import { saveItem, getItemStatus, invalidateLocalListCache, getCachedLocalList } from '../../services/storageService';
import { friendsRatingsFor } from '../../services/socialService';
import { getImdbRating } from '../../services/discoverService';
import { checkProgress } from '../../services/progressService';
import { POINTS_PER_ITEM } from '../../shared/missionsEngine';
import RecommendModal from '../../components/social/RecommendModal';
import AddToCustomListsModal from '../../components/AddToCustomListsModal';
import Avatar from '../../components/social/Avatar';
import { Stars, StarsView, SectionHeader, PosterCard, Poster } from '../../components/nuevo/UI';
import { tr, locale } from '../../i18n/tr';
import { useZap, addToZapList, removeFromZapList, zapKey, useZapAvailability, playOnTv } from '../../services/zapService';
import ZapIcon from '../../components/zap/ZapIcon';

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
        <Text style={styles.trailerName} numberOfLines={1}>{tr("{0} · en la app", [video.name || tr("Tráiler")])}</Text>
        <TouchableOpacity onPress={() => Linking.openURL(`https://www.youtube.com/watch?v=${video.key}`).catch(() => {})}>
          <Text style={styles.link}>{tr("Abrir en YouTube")}</Text>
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
                <Text style={styles.seasonTitle}>{s.name || tr("Temporada {0}", [s.season_number])}</Text>
                <Text style={styles.seasonMeta}>{tr("{0}/{1} episodios", [seen, ids.length])}</Text>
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
  const [ratePreview, setRatePreview] = useState(null);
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
  const [watchedAt, setWatchedAt] = useState(null);
  const [comment, setComment] = useState('');
  const [commentDraft, setCommentDraft] = useState('');
  const [editingComment, setEditingComment] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [imdb, setImdb] = useState(null);
  const fly = useRef(new Animated.Value(0)).current;
  const [flyOn, setFlyOn] = useState(false);
  const flyPoints = () => {
    setFlyOn(true);
    fly.setValue(0);
    Animated.timing(fly, { toValue: 1, duration: 1100, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(() => setFlyOn(false));
  };
  const isGuest = !auth.currentUser || auth.currentUser.isAnonymous;
  const id = realId(base.id);

  // ---------- Tu lista Zap (solo con Zap TV conectado) ----------
  const zap = useZap();
  const { height: winH } = useWindowDimensions();
  const zapOk = !isGuest && (type === 'movie' || type === 'tv') && zap.links.length > 0;
  const zapItem = zap.list.find((x) => x.key === zapKey(type, id)) || null;
  const zapBtnRef = useRef(null);
  const zapFlight = useRef(new Animated.Value(0)).current;
  const zapBanner = useRef(new Animated.Value(0)).current;
  const zapPop = useRef(new Animated.Value(1)).current;
  const [zapFly, setZapFly] = useState(null);
  const [zapMsg, setZapMsg] = useState(null);
  const zapBusy = useRef(false);
  const zapAvail = useZapAvailability(zapOk ? type : null, zapOk ? id : null);
  const [zapSheet, setZapSheet] = useState(false);
  const [zapPlaying, setZapPlaying] = useState(null);
  const zapSources = (a) => [
    a.plex !== undefined ? `Plex${a.plex ? ` · ${a.plex}` : ''}` : null,
    a.iptv !== undefined ? `IPTV${a.iptv ? ` · ${a.iptv}` : ''}` : null,
  ].filter(Boolean);
  const playZap = async (a) => {
    setZapPlaying(a.linkId);
    try {
      const r = await playOnTv(a.linkId, type, { ...itemToSave(), title: d?.title || base.title, name: d?.title || base.name });
      if (r.acked && r.ok) {
        setZapSheet(false);
        Alert.alert(tr("Reproduciendo en la tele"), tr("{0} se está abriendo en {1}.", [d?.title || base.title || base.name, a.deviceName]));
      } else if (r.acked) {
        Alert.alert(tr("La tele no ha podido"), r.msg || tr("No lo encuentra en sus fuentes."));
      } else {
        Alert.alert(tr("La tele no responde"), tr("Abre Zap en la tele y vuelve a intentarlo."));
      }
    } catch (e) {
      Alert.alert(tr("No se pudo enviar"), tr("Comprueba tu conexión e inténtalo de nuevo."));
    } finally {
      setZapPlaying(null);
    }
  };
  const bannerBottom = 24 + insets.bottom;
  const zapTarget = () => ({ x: 16 + 14 + 22, y: winH - bannerBottom - 32 });

  const showZapBanner = (msg, keep = 1400) => new Promise((done) => {
    setZapMsg(msg);
    zapBanner.setValue(0);
    Animated.timing(zapBanner, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    setTimeout(() => {
      Animated.timing(zapBanner, { toValue: 0, duration: 280, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => { setZapMsg(null); done(); });
    }, keep);
  });

  const toggleZap = async () => {
    if (zapBusy.current || !d) return;
    zapBusy.current = true;
    const title = d?.title || base.title || base.name || '';
    try {
      if (zapItem) {
        removeFromZapList(zapKey(type, id)).catch(() => Alert.alert(tr("No se pudo guardar"), tr("Comprueba tu conexión e inténtalo de nuevo.")));
        await showZapBanner({ title: tr("Quitada de Tu lista Zap"), sub: title }, 1100);
        return;
      }
      const saving = addToZapList(type, { ...itemToSave(), title: d?.title || base.title, name: d?.title || base.name });
      saving.catch(() => Alert.alert(tr("No se pudo guardar"), tr("Comprueba tu conexión e inténtalo de nuevo.")));
      const calm = await AccessibilityInfo.isReduceMotionEnabled().catch(() => false);
      const from = await new Promise((res) => {
        if (!zapBtnRef.current) { res(null); return; }
        zapBtnRef.current.measureInWindow((x, y, w, h) => res(w ? { x: x + w / 2, y: y + h / 2 } : null));
      });
      if (calm || !from) {
        await showZapBanner({ title: tr("Tu lista Zap"), sub: tr("{0} · añadida", [title]) }, 1400);
        return;
      }
      setZapMsg({ title: tr("Tu lista Zap"), sub: title });
      zapBanner.setValue(0);
      zapFlight.setValue(0);
      setZapFly(from);
      Animated.timing(zapBanner, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
      await new Promise((r) => Animated.timing(zapFlight, { toValue: 1, duration: 850, delay: 150, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }).start(r));
      setZapFly(null);
      setZapMsg({ title: tr("Tu lista Zap"), sub: tr("{0} · añadida", [title]) });
      zapPop.setValue(1);
      Animated.sequence([
        Animated.timing(zapPop, { toValue: 1.3, duration: 140, useNativeDriver: true }),
        Animated.spring(zapPop, { toValue: 1, friction: 3, tension: 120, useNativeDriver: true }),
      ]).start();
      await new Promise((r) => setTimeout(r, 1000));
      await new Promise((r) => Animated.timing(zapBanner, { toValue: 0, duration: 280, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(r));
      setZapMsg(null);
    } finally {
      zapBusy.current = false;
    }
  };

  useEffect(() => {
    let alive = true;
    getDetails(type, base).then((x) => {
      if (!alive) return;
      setD(x);
      if (x?.imdbId) getImdbRating(x.imdbId).then((r) => alive && setImdb(r)).catch(() => {});
    }).catch(() => alive && setD({ type, id, raw: base, title: base.title || base.name || '', cast: [], crew: [], providers: [], videos: [], similar: [] }));
    // Primero lo guardado en el móvil (al momento); si no está, lo de la cuenta
    getCachedLocalList(LOCAL_KEYS[type]).then(async (local) => {
      let it = (local || []).find((x) => x && String(x.id) === String(id));
      if (!it) {
        const s = await getItemStatus(type, id).catch(() => null);
        it = s?.status ? { ...(s.item || {}), status: s.status, userRating: s.userRating, additionalInfo: { watchedEpisodes: s.watchedEpisodes } } : null;
      }
      if (!alive || !it) return;
      setStatus(it.status || null);
      setRating(Number(it.userRating) || 0);
      setWatched(Array.isArray(it.additionalInfo?.watchedEpisodes) ? it.additionalInfo.watchedEpisodes : []);
      setWatchedAt(it.watchedAt || null);
      setComment(typeof it.comment === 'string' ? it.comment : '');
    }).catch(() => {});
    friendsRatingsFor(type, id).then((f) => alive && setFriends(f)).catch(() => {});
    if (type === 'tv') getSeasons(id).then((s) => alive && setSeasons(s || []));
    return () => { alive = false; };
  }, [type, id]);

  const itemToSave = useCallback(() => ({ ...(d?.raw || base), id }), [d, base, id]);

  const persist = async (newStatus, newRating = rating, newWatched = watched, extra = {}) => {
    setSaving(true);
    try {
      const base = { ...itemToSave(), comment, ...extra };
      // Si deja de estar terminado, se olvida la fecha
      if (newStatus !== DONE[type] && extra.watchedAt === undefined) base.watchedAt = null;
      else if (extra.watchedAt === undefined && watchedAt) base.watchedAt = watchedAt;
      await saveItem(type, base, newStatus, newStatus ? (Number(newRating) > 0 ? Number(newRating) : 0) : null, type === 'tv' ? (newStatus ? newWatched : []) : []);
      invalidateLocalListCache(LOCAL_KEYS[type]);
      checkProgress();
    } catch (e) {
      Alert.alert(tr("No se pudo guardar"), tr("Comprueba tu conexión e inténtalo de nuevo."));
    } finally {
      setSaving(false);
    }
  };

  const allEpisodeIds = () => seasons.flatMap((s) => s.episodes.map((e) => e.id));
  // Temporada y episodio por los que va (para que lo vean los amigos en Social)
  const tvProgressFor = (w) => {
    if (type !== 'tv' || !seasons.length) return undefined;
    const set = new Set(w);
    let season = 0; let episode = 0;
    for (const s of seasons) {
      const eps = s.episodes.filter((e) => set.has(e.id));
      if (eps.length && s.season_number >= season) { season = s.season_number; episode = Math.max(...eps.map((e) => e.episode_number)); }
    }
    return { season, episode, seasons: seasons.filter((s) => s.season_number > 0).length };
  };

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
    const tvProgress = tvProgressFor(w);
    if (value === DONE[type]) {
      const when = watchedAt || new Date().toISOString();
      setWatchedAt(when);
      if (status !== DONE[type]) flyPoints();
      await persist(value, rating, w, { watchedAt: when, ...(tvProgress ? { tvProgress } : {}) });
    } else {
      setWatchedAt(null);
      await persist(value, rating, w, tvProgress ? { tvProgress } : {});
    }
  };

  const changeDate = async (when) => {
    setDateOpen(false);
    setPickerOpen(false);
    setWatchedAt(when);
    const st = DONE[type];
    setStatus(st);
    await persist(st, rating, type === 'tv' && seasons.length ? allEpisodeIds() : watched, { watchedAt: when });
  };

  const saveComment = async () => {
    const text = commentDraft.trim().slice(0, 140);
    setComment(text);
    setEditingComment(false);
    if (status) await persist(status, rating, watched, { comment: text });
  };

  const toggleAbandoned = async () => {
    if (status === 'Abandoned') {
      setStatus('Watchlist');
      await persist('Watchlist');
    } else {
      setStatus('Abandoned');
      setWatchedAt(null);
      await persist('Abandoned');
    }
  };

  const fmtDate = (v) => {
    if (!v) return '';
    if (v === 'long_ago') return tr("hace tiempo");
    const d = new Date(v);
    return isNaN(d) ? '' : tr('el {0}', [d.toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' })]);
  };

  // Quitar la nota sin cambiar el estado (sigue vista, en curso…)
  const clearRating = async () => {
    setRating(0);
    await persist(status, 0);
  };

  const onRate = async (r) => {
    if (!r) { clearRating(); return; }
    let st = status;
    // Puntuar algo que no estaba empezado lo marca como terminado
    if (!st || st === 'Watchlist' || st === 'Abandoned') st = DONE[type];
    setRating(r);
    setStatus(st);
    if (st === DONE[type] && status !== DONE[type]) flyPoints();
    if (st === DONE[type] && !watchedAt) {
      const when = new Date().toISOString();
      setWatchedAt(when);
      await persist(st, r, watched, { watchedAt: when });
    } else {
      await persist(st, r);
    }
  };

  const toggleEpisodes = async (ids, on) => {
    const set = new Set(watched);
    ids.forEach((x) => (on ? set.add(x) : set.delete(x)));
    const w = [...set];
    const total = allEpisodeIds().length;
    const st = total && w.length === total ? 'Watched' : w.length ? 'Watching' : status === 'Watchlist' ? 'Watchlist' : (status || 'Watching');
    setWatched(w);
    setStatus(st);
    if (st === 'Watched' && status !== 'Watched') flyPoints();
    const tvProgress = tvProgressFor(w);
    await persist(st, rating, w, tvProgress ? { tvProgress } : {});
  };

  const meta = TYPE_META[type];
  const heroH = 300;
  const rated = friends.filter((f) => f.status && f.status !== 'Watchlist');
  const steamUrl = type === 'game' && d ? (steamUrlFor(d) || `https://store.steampowered.com/search/?term=${encodeURIComponent(d.title || '')}`) : null;
  const doneVerb = type === 'game' ? tr("Terminado") : type === 'book' ? tr("Leído") : tr("Vista");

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
              <View style={{ marginLeft: 8 }}>
                <TouchableOpacity style={styles.roundBtn} onPress={() => setListsOpen(true)}>
                  <MaterialIcons name="playlist-add" size={22} color="#fff" />
                </TouchableOpacity>
                {zapOk ? (
                  <TouchableOpacity
                    ref={zapBtnRef}
                    collapsable={false}
                    style={[styles.roundBtn, { marginTop: 8 }]}
                    onPress={toggleZap}
                    accessibilityLabel={zapItem ? tr("Quitar de Tu lista Zap") : tr("Añadir a Tu lista Zap")}
                  >
                    <ZapIcon size={28} radius={7} />
                    <View style={[styles.zapBadge, { backgroundColor: zapItem ? C.green : C.accent }]}>
                      <MaterialIcons name={zapItem ? 'check' : 'add'} size={11} color="#fff" />
                    </View>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          </View>
          <View style={styles.heroBottom}>
            <Poster uri={d?.poster} type={type} width={96} height={140} radius={12} style={styles.heroPoster} />
            <View style={{ flex: 1, marginLeft: 14 }}>
              <Text style={styles.kicker}>{meta.label.toUpperCase()}</Text>
              <Text style={styles.title} numberOfLines={3}>{d?.title || base.title || base.name}</Text>
              {d?.meta ? <Text style={styles.meta} numberOfLines={2}>{d.meta}</Text> : null}
              <View style={styles.extRating}>
                {imdb ? (
                  <View style={styles.imdbBox}>
                    <Text style={styles.imdbLogo}>IMDb</Text>
                    <Text style={styles.imdbNum}>{imdb.rating.toFixed(1).replace('.', ',')}</Text>
                  </View>
                ) : null}
                {d?.rating ? (
                  <>
                    <Text style={styles.extStar}>★ {d.rating.toFixed(1).replace('.', ',')}</Text>
                    <Text style={styles.extSrc}>{d.ratingSource}</Text>
                  </>
                ) : null}
              </View>
            </View>
          </View>
        </View>

        {!d ? <ActivityIndicator color={C.accent} style={{ marginTop: 20 }} /> : null}

        {/* Estados */}
        <View style={styles.states}>
          {flyOn ? (
            <Animated.Text
              pointerEvents="none"
              style={[styles.fly, {
                opacity: fly.interpolate({ inputRange: [0, 0.15, 0.75, 1], outputRange: [0, 1, 1, 0] }),
                transform: [
                  { translateY: fly.interpolate({ inputRange: [0, 1], outputRange: [0, -120] }) },
                  { scale: fly.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0.5, 1.4, 1] }) },
                ],
              }]}
            >+{POINTS_PER_ITEM[type]} ★</Animated.Text>
          ) : null}
          {STATES[type].map(([value, label, icon]) => {
            const on = status === value;
            return (
              <TouchableOpacity key={value} style={[styles.state, on && styles.stateOn]} onPress={(e) => { if (value === 'Watchlist' && status !== 'Watchlist') flyToLibrary(e.nativeEvent.pageX, e.nativeEvent.pageY); onState(value); }} disabled={saving} activeOpacity={0.85}>
                <MaterialIcons name={icon} size={20} color={on ? C.bg : '#D8D3C8'} />
                <Text style={[styles.stateText, on && { color: C.bg }]}>{tr(label)}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Abandonado (discreto) y fecha */}
        <View style={styles.subRow}>
          {status === DONE[type] ? (
            <TouchableOpacity onPress={() => setDateOpen(true)} style={styles.subBtn}>
              <MaterialIcons name="event" size={15} color={C.muted} />
              <Text style={styles.subText}>{doneVerb} {fmtDate(watchedAt) || tr("sin fecha")} · <Text style={styles.subLink}>{tr("Cambiar")}</Text></Text>
            </TouchableOpacity>
          ) : status === 'Abandoned' ? (
            <View style={styles.abandonPill}><Text style={styles.abandonText}>{tr("Abandonado")}</Text></View>
          ) : <View />}
          {status !== DONE[type] ? (
            <TouchableOpacity onPress={toggleAbandoned} hitSlop={8}>
              <Text style={styles.subLinkMuted}>{status === 'Abandoned' ? tr("Deshacer") : tr("Lo he dejado")}</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity onPress={() => changeDate('long_ago')} hitSlop={8}>
              <Text style={styles.subLinkMuted}>{watchedAt === 'long_ago' ? '' : (type === 'movie' || type === 'tv' ? tr('La vi hace tiempo') : type === 'book' ? tr('Lo leí hace tiempo') : tr('Lo jugué hace tiempo'))}</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Tu nota y tu comentario corto */}
        <View style={styles.rateRow}>
          <Text style={styles.rateLabel}>{tr("Tu nota")}</Text>
          <Stars value={rating} onChange={onRate} onPreview={setRatePreview} size={36} />
          <Text style={styles.rateNum}>{(ratePreview ?? rating) ? `${ratePreview ?? rating}/10` : ''}</Text>
          {rating > 0 && ratePreview === null ? (
            <TouchableOpacity onPress={clearRating} hitSlop={10} style={{ marginLeft: 10 }} accessibilityLabel={tr('Quitar nota')}>
              <MaterialIcons name="close" size={18} color={C.faint} />
            </TouchableOpacity>
          ) : null}
        </View>
        {status ? (
          editingComment ? (
            <View style={styles.commentEdit}>
              <TextInput
                style={styles.commentInput}
                value={commentDraft}
                onChangeText={(v) => setCommentDraft(v.slice(0, 140))}
                placeholder={tr("Una frase para tus amigos (opcional)")}
                placeholderTextColor={C.faint}
                autoFocus
                multiline
              />
              <View style={styles.commentActions}>
                <Text style={styles.commentCount}>{commentDraft.length}/140</Text>
                <TouchableOpacity onPress={() => setEditingComment(false)} style={{ padding: 6 }}><Text style={styles.subLinkMuted}>{tr("Cancelar")}</Text></TouchableOpacity>
                <TouchableOpacity onPress={saveComment} style={{ padding: 6, marginLeft: 8 }}><Text style={styles.subLink}>{tr("Guardar")}</Text></TouchableOpacity>
              </View>
            </View>
          ) : (
            <TouchableOpacity style={styles.myComment} onPress={() => { setCommentDraft(comment); setEditingComment(true); }} activeOpacity={0.85}>
              <MaterialIcons name="chat-bubble-outline" size={16} color={comment ? C.text : C.muted} />
              <Text style={[styles.myCommentText, !comment && { color: C.muted }]} numberOfLines={3}>
                {comment ? `«${comment}»` : tr("Añade un comentario corto para tus amigos")}
              </Text>
            </TouchableOpacity>
          )
        ) : null}

        {/* Lo que opinan tus amigos */}
        {rated.length ? (
          <>
            <SectionHeader title={tr("Tus amigos")} />
            <View style={{ marginHorizontal: 16 }}>
              {rated.map((f) => (
                <View key={f.id} style={styles.friendRow}>
                  <Avatar name={f.name} photo={f.photo} size={36} />
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Text style={styles.friendName}>{f.name}</Text>
                      {f.rating ? <StarsView value={f.rating} size={15} style={{ marginLeft: 8 }} /> : null}
                      <Text style={styles.friendStatus}>{f.status === 'Abandoned' ? tr("lo dejó") : f.status === DONE[type] ? (type === 'game' ? tr("lo terminó") : type === 'book' ? tr("lo leyó") : tr("la vio")) : tr("en curso")}</Text>
                    </View>
                    {f.comment ? (
                      <View style={styles.bubble}>
                        <View style={styles.bubbleTip} />
                        <Text style={styles.bubbleText}>{f.comment}</Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          </>
        ) : null}

        {/* Episodios */}
        {type === 'tv' && seasons.length ? (
          <>
            <SectionHeader title={tr("Episodios")} action={`${watched.length}/${allEpisodeIds().length}`} />
            <Episodes seasons={seasons} watched={watched} onToggle={(eid) => toggleEpisodes([eid], !watched.includes(eid))} onToggleSeason={toggleEpisodes} />
          </>
        ) : null}

        {/* Dónde verla / Steam */}
        {d && (d.providers?.length || steamUrl) ? (
          <>
            <SectionHeader title={type === 'game' ? tr("Dónde conseguirlo") : tr("Dónde verla")} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
              {zapAvail.length ? (
                <TouchableOpacity style={[styles.provider, styles.zapProvider]} onPress={() => setZapSheet(true)}>
                  <ZapIcon size={26} radius={6} />
                  <View style={{ marginLeft: 8 }}>
                    <Text style={[styles.providerText, { marginLeft: 0 }]}>Zap TV</Text>
                    <Text style={styles.zapProviderSub}>{zapSources(zapAvail[0]).join('  ·  ')}</Text>
                  </View>
                  <MaterialIcons name="play-circle-filled" size={22} color={C.accent} style={{ marginLeft: 8 }} />
                </TouchableOpacity>
              ) : null}
              {(d.providers || []).map((p) => (
                <TouchableOpacity key={p.id} style={styles.provider} onPress={() => p.url && Linking.openURL(p.url).catch(() => {})}>
                  <Image source={{ uri: p.logo }} style={styles.providerLogo} />
                  <View style={{ marginLeft: 8 }}>
                    <Text style={[styles.providerText, { marginLeft: 0 }]}>{p.name}</Text>
                    {p.kind && p.kind !== 'sub' ? (
                      <Text style={styles.zapProviderSub}>{p.kind === 'rent' ? tr("Alquiler") : p.kind === 'buy' ? tr("Compra") : tr("Alquiler o compra")}</Text>
                    ) : null}
                  </View>
                </TouchableOpacity>
              ))}
              {steamUrl ? (
                <TouchableOpacity style={styles.provider} onPress={() => Linking.openURL(steamUrl).catch(() => {})}>
                  <MaterialIcons name="favorite-border" size={20} color="#66C0F4" />
                  <Text style={styles.providerText}>{steamUrlFor(d) ? tr("Añadir a deseados en Steam") : tr("Buscar en Steam")}</Text>
                </TouchableOpacity>
              ) : null}
            </ScrollView>
          </>
        ) : d && (type === 'movie' || type === 'tv') ? (
          <>
            <SectionHeader title={tr("Dónde verla")} />
            {zapAvail.length ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 10 }}>
                {zapAvail.length ? (
                <TouchableOpacity style={[styles.provider, styles.zapProvider]} onPress={() => setZapSheet(true)}>
                  <ZapIcon size={26} radius={6} />
                  <View style={{ marginLeft: 8 }}>
                    <Text style={[styles.providerText, { marginLeft: 0 }]}>Zap TV</Text>
                    <Text style={styles.zapProviderSub}>{zapSources(zapAvail[0]).join('  ·  ')}</Text>
                  </View>
                  <MaterialIcons name="play-circle-filled" size={22} color={C.accent} style={{ marginLeft: 8 }} />
                </TouchableOpacity>
              ) : null}
              </ScrollView>
            ) : null}
            <Text style={[styles.subText, { marginHorizontal: 16 }]}>{zapAvail.length
              ? tr("No está en ninguna plataforma en España, pero la tienes en Zap.")
              : tr("Ahora mismo no se puede ver en ninguna plataforma en España.")}</Text>
          </>
        ) : null}

        {/* Sinopsis */}
        {d?.overview ? (
          <>
            <SectionHeader title={tr("Sinopsis")} />
            <TouchableOpacity activeOpacity={0.8} onPress={() => setShowFull(!showFull)} style={{ marginHorizontal: 16 }}>
              <Text style={styles.overview} numberOfLines={showFull ? undefined : 4}>{d.overview}</Text>
              {d.overview.length > 220 ? <Text style={styles.link}>{showFull ? tr("Leer menos") : tr("Leer más")}</Text> : null}
            </TouchableOpacity>
          </>
        ) : null}

        {/* Reparto */}
        {d?.cast?.length ? (
          <>
            <SectionHeader title={tr("Reparto")} />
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
                {c.people?.length ? c.people.map((p) => (
                  <TouchableOpacity key={p.id} onPress={() => (p.nav ? navigation.push(p.nav.screen, p.nav.params) : navigation.push('ActorDetails', { actor: { ...p.raw, id: p.id, name: p.name } }))} hitSlop={4}>
                    <Text style={[styles.crewName, styles.crewLink]} numberOfLines={2}>{p.name}</Text>
                  </TouchableOpacity>
                )) : <Text style={styles.crewName} numberOfLines={3}>{c.name}</Text>}
              </View>
            ))}
          </View>
        ) : null}

        {/* Capturas (juegos) */}
        {d?.screenshots?.length ? (
          <>
            <SectionHeader title={tr("Capturas")} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
              {d.screenshots.slice(0, 8).map((u) => <Image key={u} source={{ uri: u }} style={styles.shot} />)}
            </ScrollView>
          </>
        ) : null}

        {/* Tráiler */}
        {d?.videos?.length ? (
          <>
            <SectionHeader title={tr("Tráiler")} />
            <View style={{ marginHorizontal: 16 }}><Trailer video={d.videos[0]} /></View>
          </>
        ) : null}

        {/* Similares */}
        {d?.similar?.length ? (
          <>
            <SectionHeader title={d.similarTitle || tr("Si te gusta, prueba")} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
              {d.similar.map((c) => <PosterCard key={`${c.type}-${c.id}`} card={c} width={100} meta={c.year} onPress={() => openItem({ navigate: (r, p) => navigation.push(r, p) }, c.type, c.raw)} />)}
            </ScrollView>
          </>
        ) : null}

      </ScrollView>

      <Modal visible={dateOpen} transparent animationType="fade" onRequestClose={() => setDateOpen(false)}>
        <TouchableOpacity style={styles.modalBg} activeOpacity={1} onPress={() => setDateOpen(false)}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>{(type === 'movie' || type === 'tv' ? tr('¿Cuándo la viste?') : type === 'book' ? tr('¿Cuándo lo leíste?') : tr('¿Cuándo lo terminaste?'))}</Text>
            <TouchableOpacity style={styles.modalOpt} onPress={() => changeDate(new Date().toISOString())}><Text style={styles.modalOptText}>{tr("Hoy")}</Text></TouchableOpacity>
            <TouchableOpacity style={styles.modalOpt} onPress={() => changeDate(new Date(Date.now() - 86400000).toISOString())}><Text style={styles.modalOptText}>{tr("Ayer")}</Text></TouchableOpacity>
            <TouchableOpacity style={styles.modalOpt} onPress={() => setPickerOpen(true)}><Text style={styles.modalOptText}>{tr("Elegir fecha…")}</Text></TouchableOpacity>
            <TouchableOpacity style={styles.modalOpt} onPress={() => changeDate('long_ago')}><Text style={styles.modalOptText}>{tr("Hace tiempo (sin fecha)")}</Text></TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
      {pickerOpen ? (
        <DateTimePicker
          value={watchedAt && watchedAt !== 'long_ago' && !isNaN(new Date(watchedAt)) ? new Date(watchedAt) : new Date()}
          mode="date"
          maximumDate={new Date()}
          display={Platform.OS === 'ios' ? 'inline' : 'default'}
          onChange={(e, date) => {
            setPickerOpen(false);
            if (e?.type === 'set' && date) {
              const noon = new Date(date); noon.setHours(12, 0, 0, 0);
              changeDate(noon.toISOString());
            }
          }}
        />
      ) : null}
      {d ? <RecommendModal visible={recommendOpen} type={type} item={{ ...d.raw, id, title: d.title }} onClose={() => setRecommendOpen(false)} /> : null}
      <AddToCustomListsModal visible={listsOpen} onClose={() => setListsOpen(false)} item={itemToSave()} itemType={type} />

      <Modal visible={zapSheet} transparent animationType="slide" onRequestClose={() => setZapSheet(false)}>
        <TouchableOpacity style={styles.zapSheetBg} activeOpacity={1} onPress={() => setZapSheet(false)}>
          <TouchableOpacity activeOpacity={1} style={[styles.zapSheet, { paddingBottom: 24 + insets.bottom }]}>
            <View style={styles.zapGrip} />
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <ZapIcon size={44} />
              <View style={{ marginLeft: 12, flex: 1 }}>
                <Text style={styles.zapSheetTitle}>{tr("En tu Zap TV")}</Text>
                <Text style={styles.zapBannerSub} numberOfLines={1}>{d?.title || base.title || base.name}</Text>
              </View>
            </View>
            {zapAvail.map((a) => (
              <View key={a.linkId} style={styles.zapTv}>
                {zapAvail.length > 1 ? <Text style={styles.zapTvName}>{a.deviceName}</Text> : null}
                {zapSources(a).map((t) => (
                  <View key={t} style={styles.zapSrcRow}>
                    <MaterialIcons name="check-circle" size={18} color={C.green} />
                    <Text style={styles.zapSrcText}>{t}</Text>
                  </View>
                ))}
                <TouchableOpacity style={styles.zapPlay} disabled={!!zapPlaying} onPress={() => playZap(a)}>
                  {zapPlaying === a.linkId ? <ActivityIndicator color="#fff" /> : (
                    <>
                      <MaterialIcons name="play-arrow" size={24} color="#fff" />
                      <Text style={styles.zapPlayText}>{zapAvail.length > 1 ? tr("Ver en {0}", [a.deviceName]) : tr("Ver en la tele")}</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            ))}
            <Text style={styles.zapHint}>{tr("Zap tiene que estar abierto en la tele. Si ya la empezaste, sigue por donde ibas.")}</Text>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {zapMsg ? (
        <Animated.View pointerEvents="none" style={[styles.zapBanner, {
          bottom: bannerBottom,
          opacity: zapBanner,
          transform: [{ translateY: zapBanner.interpolate({ inputRange: [0, 1], outputRange: [120, 0] }) }],
        }]}>
          <Animated.View style={{ transform: [{ scale: zapPop }] }}><ZapIcon size={44} /></Animated.View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.zapBannerTitle}>{zapMsg.title}</Text>
            <Text style={styles.zapBannerSub} numberOfLines={1}>{zapMsg.sub}</Text>
          </View>
        </Animated.View>
      ) : null}
      {zapFly ? (() => {
        const to = zapTarget();
        const dx = to.x - zapFly.x;
        const dy = to.y - zapFly.y;
        return (
          <Animated.View pointerEvents="none" style={[styles.zapFlyer, {
            left: zapFly.x - 19,
            top: zapFly.y - 19,
            transform: [
              { translateX: zapFlight.interpolate({ inputRange: [0, 0.45, 1], outputRange: [0, dx * 0.45, dx] }) },
              { translateY: zapFlight.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, dy * 0.12 - 60, dy] }) },
              { scale: zapFlight.interpolate({ inputRange: [0, 0.4, 1], outputRange: [1, 1.25, 0.7] }) },
            ],
          }]}>
            <ZapIcon size={38} radius={10} />
          </Animated.View>
        );
      })() : null}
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
  zapBadge: { position: 'absolute', right: 1, top: 1, width: 15, height: 15, borderRadius: 8, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#0F0F11' },
  zapProvider: { borderWidth: 1, borderColor: C.gold, height: 52 },
  zapProviderSub: { color: C.muted, fontSize: 11, marginTop: 1 },
  zapSheetBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  zapSheet: { backgroundColor: C.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20 },
  zapGrip: { width: 40, height: 5, borderRadius: 3, backgroundColor: '#3A3A42', alignSelf: 'center', marginBottom: 16 },
  zapSheetTitle: { color: C.text, fontWeight: '800', fontSize: 18 },
  zapTv: { marginTop: 16 },
  zapTvName: { color: C.muted, fontWeight: '800', fontSize: 12, letterSpacing: 0.8, marginBottom: 6 },
  zapSrcRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
  zapSrcText: { color: C.text, fontSize: 15, marginLeft: 8, fontWeight: '600' },
  zapPlay: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: C.accent, borderRadius: 26, height: 52, marginTop: 12 },
  zapPlayText: { color: '#fff', fontWeight: '800', fontSize: 16, marginLeft: 6 },
  zapHint: { color: C.faint, fontSize: 12, marginTop: 14, lineHeight: 17 },
  zapBanner: { position: 'absolute', left: 16, right: 16, height: 64, borderRadius: 18, backgroundColor: C.surface, borderWidth: 1, borderColor: C.gold, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, elevation: 12, shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
  zapBannerTitle: { color: C.text, fontWeight: '800', fontSize: 15 },
  zapBannerSub: { color: C.muted, fontSize: 12, marginTop: 2 },
  zapFlyer: { position: 'absolute', width: 38, height: 38, borderRadius: 10, elevation: 14, shadowColor: '#F27828', shadowOpacity: 0.6, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  heroBottom: { position: 'absolute', left: 16, right: 16, bottom: 6, flexDirection: 'row', alignItems: 'flex-end' },
  heroPoster: { borderWidth: 2, borderColor: 'rgba(255,255,255,0.12)' },
  kicker: { color: C.accent, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  title: { color: C.text, fontSize: 26, fontWeight: '800', marginTop: 2, lineHeight: 30 },
  meta: { color: '#D8D3C8', fontSize: 13, marginTop: 4 },
  extRating: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  extStar: { color: C.gold, fontWeight: '800', fontSize: 15 },
  extSrc: { color: C.muted, fontSize: 11, marginLeft: 6, fontWeight: '700' },
  fly: { position: 'absolute', right: 20, top: -6, zIndex: 10, color: C.gold, fontSize: 26, fontWeight: '900', textShadowColor: '#000', textShadowRadius: 6 },
  states: { flexDirection: 'row', gap: 8, marginHorizontal: 16, marginTop: 18 },
  state: { flex: 1, height: 56, borderRadius: 14, backgroundColor: C.surface, borderWidth: 1, borderColor: '#2E2E34', alignItems: 'center', justifyContent: 'center' },
  stateOn: { backgroundColor: C.accent, borderColor: C.accent },
  stateText: { color: '#D8D3C8', fontSize: 13, fontWeight: '700', marginTop: 2 },
  rateRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 14, marginHorizontal: 16, marginTop: 10, paddingHorizontal: 14, paddingVertical: 10 },
  rateLabel: { color: C.text, fontWeight: '700', fontSize: 15, marginRight: 12 },
  rateNum: { color: C.gold, fontWeight: '800', marginLeft: 'auto' },
  subRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 16, marginTop: 8, minHeight: 24 },
  subBtn: { flexDirection: 'row', alignItems: 'center' },
  subText: { color: C.muted, fontSize: 13, marginLeft: 5 },
  subLink: { color: C.accent, fontWeight: '700' },
  subLinkMuted: { color: C.faint, fontSize: 12, fontWeight: '600' },
  abandonPill: { backgroundColor: C.surface2, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  abandonText: { color: C.muted, fontSize: 12, fontWeight: '700' },
  myComment: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: C.border, borderStyle: 'dashed' },
  myCommentText: { color: C.text, marginLeft: 8, flex: 1, fontStyle: 'italic' },
  commentEdit: { backgroundColor: C.surface, borderRadius: 12, marginHorizontal: 16, marginTop: 8, padding: 10 },
  commentInput: { color: C.text, minHeight: 44, fontSize: 14 },
  commentActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  commentCount: { color: C.faint, fontSize: 11, marginRight: 'auto' },
  friendRow: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12 },
  friendName: { color: C.text, fontWeight: '700', fontSize: 14 },
  friendStars: { color: C.gold, marginLeft: 8, fontSize: 14 },
  friendStatus: { color: C.faint, fontSize: 12, marginLeft: 8 },
  bubble: { alignSelf: 'flex-start', backgroundColor: C.surface, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 7, marginTop: 7, maxWidth: '100%' },
  bubbleTip: { position: 'absolute', top: -5, left: 12, width: 10, height: 10, backgroundColor: C.surface, transform: [{ rotate: '45deg' }] },
  bubbleText: { color: C.text, fontSize: 13, lineHeight: 18 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 24 },
  modal: { backgroundColor: C.surface, borderRadius: 16, padding: 16 },
  modalTitle: { color: C.text, fontSize: 17, fontWeight: '800', marginBottom: 8 },
  modalOpt: { paddingVertical: 13, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  modalOptText: { color: C.text, fontSize: 15 },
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
  crewLink: { textDecorationLine: 'underline', textDecorationColor: C.faint },
  imdbBox: { flexDirection: 'row', alignItems: 'center', marginRight: 12 },
  imdbLogo: { backgroundColor: '#F5C518', color: '#000', fontWeight: '900', fontSize: 11, paddingHorizontal: 4, borderRadius: 3, overflow: 'hidden' },
  imdbNum: { color: C.text, fontWeight: '800', fontSize: 15, marginLeft: 5 },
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
