import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getTvShape, tvProgressFromCount } from '../../services/catalogService';
import {
  View, Text, FlatList, TouchableOpacity, Image, StyleSheet, RefreshControl, ActivityIndicator, ScrollView, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import { auth } from '../../config/firebase';
import { C, TYPE_META, openItem, normalizeItem, relativeTime } from '../../config/theme';
import {
  getFriends, getEnabledTypes, buildActivity, loadReactions, toggleLike, sortFriendsByActivity, getMyDoc,
  getMyNotifications, getComments, countPendingRequests, syncFriendships, isNotFriendYet,
} from '../../services/socialService';
import { getMyLocalData, getMissionsConfig } from '../../services/discoverService';
import { saveItem, invalidateLocalListCache } from '../../services/storageService';
import { FIELD_BY_TYPE } from '../../shared/missionsEngine';
import Avatar from '../../components/social/Avatar';
import CommentsModal from '../../components/social/CommentsModal';
import RecommendationsStrip from '../../components/social/RecommendationsStrip';
import ActionSheet from '../../components/nuevo/ActionSheet';
import { Chips, StarsView, StatusBadge } from '../../components/nuevo/UI';
import { useLibraryStatus } from '../../services/libraryStatus';
import { tr, loc } from '../../i18n/tr';

const HIDDEN_KEY = 'feedHidden.v1';
const PAGE = 20;
const LOCAL_KEYS = { movie: 'myMovies', tv: 'myTVShows', game: 'myGames', book: 'myBooks' };
const ACTION = {
  movie: ['ha visto', 'está viendo'],
  tv: ['ha terminado', 'está viendo'],
  game: ['ha terminado', 'está jugando a'],
  book: ['ha leído', 'está leyendo'],
};
// Lo tuyo, en segunda persona
const ACTION_ME = {
  movie: ['has visto', 'estás viendo'],
  tv: ['has terminado', 'estás viendo'],
  game: ['has terminado', 'estás jugando a'],
  book: ['has leído', 'estás leyendo'],
};
const tvLine = (p, done) => {
  if (!p || !p.season) return null;
  if (done) return p.seasons ? tr(
    "Completa · {0} {1}",
    [p.seasons, p.seasons === 1 ? tr('temporada') : tr('temporadas')]
  ) : tr("Completa");
  return tr("Temporada {0}{1}", [p.season, p.episode ? tr(', episodio {0}', [p.episode]) : '']);
};

export default function FeedScreen({ navigation }) {
  const [activity, setActivity] = useState([]);
  const [shown, setShown] = useState(PAGE);
  const [reactions, setReactions] = useState({});
  // Comentarios de cada publicación visible (en orden), para enseñarlos bajo el post
  const [commentsMap, setCommentsMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  // Si la carga falla (p. ej. sin red al abrir), se avisa y se reintenta sola una vez
  const [loadError, setLoadError] = useState(false);
  const retried = useRef(false);
  const [friends, setFriends] = useState([]);
  const [types, setTypes] = useState([]);
  const [filter, setFilter] = useState('all');
  const [commentsFor, setCommentsFor] = useState(null);
  const [menuFor, setMenuFor] = useState(null);
  // Temporada de las series que no la tienen guardada (se calcula con los episodios marcados)
  const [tvFix, setTvFix] = useState({});
  const statusOf = useLibraryStatus();
  useEffect(() => {
    const need = activity.slice(0, shown).filter((a) => a.type === 'tv' && !(a.tvProgress && a.tvProgress.season && (!a.done || a.tvProgress.seasons)) && !tvFix[a.aid]);
    need.forEach((a) => {
      getTvShape(a.item.id).then((shape) => {
        if (!shape?.seasons?.length) return;
        const n = Array.isArray(a.item.additionalInfo?.watchedEpisodes) ? a.item.additionalInfo.watchedEpisodes.length : 0;
        const last = shape.seasons[shape.seasons.length - 1];
        const p = a.done ? { season: last.n, seasons: shape.seasons.length } : tvProgressFromCount(shape, n);
        if (p) setTvFix((prev) => ({ ...prev, [a.aid]: p }));
      }).catch(() => {});
    });
  }, [activity, shown]);
  const [hidden, setHidden] = useState({});
  const [mine, setMine] = useState({});
  const [unread, setUnread] = useState(0);
  const [pendingReq, setPendingReq] = useState(0);
  const user = auth.currentUser;
  const isGuest = !user || user.isAnonymous;

  const load = useCallback(async (force = false) => {
    if (isGuest) { setLoading(false); return; }
    try {
      countPendingRequests().then(setPendingReq).catch(() => {});
      // Si alguien aceptó mi solicitud, lo añado ya a mis amigos
      const added = await syncFriendships(force).catch(() => 0);
      if (added > 0) force = true;
      const [fr, t, hiddenRaw, m] = await Promise.all([getFriends(force), getEnabledTypes(force), AsyncStorage.getItem(HIDDEN_KEY), getMyLocalData()]);
      const hid = hiddenRaw ? JSON.parse(hiddenRaw) : {};
      setHidden(hid);
      setTypes(t);
      setMine(m);
      // Lo mío también sale, para ver los me gusta y comentarios que me dejan
      const myDoc = await getMyDoc().catch(() => null);
      const meEntry = { id: user.uid, name: tr("Tú"), photo: myDoc?.photoURL || user.photoURL || null, data: { ...m, sharedAchievements: myDoc?.sharedAchievements || [] } };
      const act = buildActivity([...fr, meEntry], t, 120).filter((a) => !hid[a.aid]);
      getMyNotifications(m).then((n) => setUnread(n.unread)).catch(() => {});
      setFriends(sortFriendsByActivity(fr, act));
      setActivity(act);
      setShown(PAGE);
      setLoadError(false);
      retried.current = false;
      setReactions(await loadReactions(act.slice(0, PAGE).map((a) => a.aid)).catch(() => ({})));
    } catch (e) {
      console.error('Feed:', e?.message);
      setLoadError(true);
      if (!retried.current) {
        retried.current = true;
        setTimeout(() => load(true), 3000);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isGuest]);

  useFocusEffect(useCallback(() => { load(false); }, [load]));

  const isMine = (a) => a.ownerId === user?.uid;
  const myItem = (a) => (a.kind === 'mission' || a.kind === 'list' ? null : (mine[FIELD_BY_TYPE[a.type]] || []).find((x) => x && String(x.id) === String(a.item?.id)));
  const data = activity.filter((a) => filter === 'all' || a.type === filter);
  const visibleData = isGuest ? [] : data.slice(0, shown);

  const loadMore = async () => {
    if (shown >= data.length) return;
    const next = data.slice(shown, shown + PAGE);
    setShown(shown + PAGE);
    const r = await loadReactions(next.map((a) => a.aid));
    setReactions((prev) => ({ ...prev, ...r }));
  };

  const notFriendYetAlert = (a, e) => {
    if (!isNotFriendYet(e)) return;
    Alert.alert(tr('No se pudo guardar'), tr('No sois amigos con {0} en este momento. Revisa la solicitud en Amigos.', [a.ownerName || tr('Tu amigo')]));
  };

  const like = async (a) => {
    const uid = auth.currentUser?.uid;
    const cur = reactions[a.aid] || { likes: [], commentCount: 0 };
    const liked = (cur.likes || []).includes(uid);
    const likes = liked ? cur.likes.filter((x) => x !== uid) : [...(cur.likes || []), uid];
    setReactions((prev) => ({ ...prev, [a.aid]: { ...cur, likes } }));
    try {
      try {
        await toggleLike(a.aid, a.ownerId, !liked);
      } catch (e) {
        // Amistad aceptada con una versión anterior: se completa ahora y se reintenta
        if (!isNotFriendYet(e)) throw e;
        await syncFriendships(true);
        await toggleLike(a.aid, a.ownerId, !liked);
      }
    } catch (e) {
      setReactions((prev) => ({ ...prev, [a.aid]: cur }));
      notFriendYetAlert(a, e);
    }
  };

  const addToMine = async (a) => {
    try {
      await saveItem(a.type, normalizeItem(a.type, a.item), 'Watchlist');
      invalidateLocalListCache(LOCAL_KEYS[a.type]);
      setMine(await getMyLocalData());
    } catch (e) { /* nada */ }
  };

  const hide = (a) => {
    const next = { ...hidden, [a.aid]: 1 };
    setHidden(next);
    setActivity((prev) => prev.filter((x) => x.aid !== a.aid));
    AsyncStorage.setItem(HIDDEN_KEY, JSON.stringify(next)).catch(() => {});
  };

  const Actions = ({ a }) => {
    const r = reactions[a.aid] || {};
    const likes = r.likes || [];
    const liked = likes.includes(auth.currentUser?.uid);
    return (
      <View style={styles.actions}>
        <TouchableOpacity style={styles.action} onPress={() => like(a)} hitSlop={6}>
          <MaterialIcons name={liked ? 'favorite' : 'favorite-border'} size={22} color={liked ? C.accent : C.muted} />
          {likes.length ? <Text style={[styles.actionText, liked && { color: C.accent }]}>{likes.length}</Text> : null}
        </TouchableOpacity>
        <TouchableOpacity style={styles.action} onPress={() => setCommentsFor(a)} hitSlop={6}>
          <MaterialIcons name="chat-bubble-outline" size={20} color={C.muted} />
          {r.commentCount ? <Text style={styles.actionText}>{r.commentCount}</Text> : null}
        </TouchableOpacity>
      </View>
    );
  };

  const LastComment = ({ a }) => {
    const r = reactions[a.aid] || {};
    if (!(r.commentCount > 0)) return null;
    const list = commentsMap[a.aid]?.list;
    if (!list) {
      // Mientras cargan, el último comentario que ya traía el resumen
      const c = r.lastComment;
      return c?.text ? (
        <TouchableOpacity onPress={() => setCommentsFor(a)} style={{ marginTop: 6 }}>
          <Text style={styles.lastComment} numberOfLines={2}><Text style={styles.bold}>{c.authorName}</Text> {c.text}</Text>
        </TouchableOpacity>
      ) : null;
    }
    const hidden = Math.max(0, list.length - 5);
    const shown = list.slice(hidden);
    return (
      <TouchableOpacity onPress={() => setCommentsFor(a)} style={{ marginTop: 6 }} activeOpacity={0.8}>
        {hidden ? <Text style={[styles.moreComments, { marginTop: 0, marginBottom: 3 }]}>{hidden === 1 ? tr('Ver 1 comentario anterior') : tr('Ver {0} comentarios anteriores', [hidden])}</Text> : null}
        {shown.map((c) => (
          <Text key={c.id} style={[styles.lastComment, { marginTop: 2 }]} numberOfLines={3}><Text style={styles.bold}>{c.authorName}</Text> {c.text}</Text>
        ))}
      </TouchableOpacity>
    );
  };

  // Carga los comentarios de las publicaciones visibles que tienen (y vuelve a cargar si cambia el número)
  const loadingComments = useRef({});
  useEffect(() => {
    visibleData.forEach((a) => {
      const n = reactions[a.aid]?.commentCount || 0;
      const key = `${a.aid}:${n}`;
      if (!n || commentsMap[a.aid]?.count === n || loadingComments.current[key]) return;
      loadingComments.current[key] = true;
      getComments(a.aid)
        .then((list) => setCommentsMap((prev) => ({ ...prev, [a.aid]: { count: n, list: [...list].sort((x, y) => (x.t || 0) - (y.t || 0)) } })))
        .catch(() => {})
        .finally(() => { delete loadingComments.current[key]; });
    });
  }, [shown, data, reactions]);

  // Posts seguidos de la misma persona: sin repetir nombre, con una línea y un punto por entrada
  const Head = ({ a, verb, cont }) => (cont ? (
    <View style={styles.head}>
      <View style={styles.dotCol}><View style={styles.dot} /></View>
      <Text style={styles.headText} numberOfLines={1}>{verb.charAt(0).toUpperCase() + verb.slice(1)}</Text>
      <Text style={styles.time}>{relativeTime(a.t)}</Text>
      <TouchableOpacity onPress={() => setMenuFor(a)} hitSlop={10} style={{ marginLeft: 8 }}>
        <MaterialIcons name="more-horiz" size={20} color={C.faint} />
      </TouchableOpacity>
    </View>
  ) : (
    <View style={styles.head}>
      <TouchableOpacity onPress={() => navigation.navigate('UserProfile', { userId: a.ownerId })}>
        <Avatar name={a.ownerName} photo={a.ownerPhoto} size={34} />
      </TouchableOpacity>
      <Text style={styles.headText} numberOfLines={1}>
        <Text style={styles.bold}>{a.ownerName}</Text> {verb}
      </Text>
      <Text style={styles.time}>{relativeTime(a.t)}</Text>
      <TouchableOpacity onPress={() => setMenuFor(a)} hitSlop={10} style={{ marginLeft: 8 }}>
        <MaterialIcons name="more-horiz" size={20} color={C.faint} />
      </TouchableOpacity>
    </View>
  ));

  const Post = ({ g, children }) => (
    <View style={[styles.post, g.next && { borderBottomWidth: 0 }]}>
      {g.prev || g.next ? (
        <View pointerEvents="none" style={[styles.rail, { top: g.prev ? 0 : 50, bottom: g.next ? 0 : undefined, height: g.next ? undefined : 31 }]} />
      ) : null}
      {children}
    </View>
  );

  const renderItem = ({ item: a, index }) => {
    const prevA = index > 0 ? visibleData[index - 1] : null;
    const nextA = visibleData[index + 1];
    const g = { prev: !!prevA && prevA.ownerId === a.ownerId, next: !!nextA && nextA.ownerId === a.ownerId };
    // Todas las publicaciones con el mismo sangrado; las seguidas solo añaden la línea y el punto
    const indent = { marginLeft: 44 };
    if (a.kind === 'list') {
      const L = a.list;
      return (
        <Post g={g}>
          <Head a={a} cont={g.prev} verb={isMine(a) ? tr("has compartido una lista") : tr("ha compartido una lista")} />
          <View style={indent}>
            <TouchableOpacity
              activeOpacity={0.85}
              style={styles.listCard}
              onPress={() => (L.source === 'public'
                ? navigation.navigate('PublicList', { listId: L.listId })
                : navigation.navigate('CustomList', { listId: L.listId }))}
            >
              <View style={styles.listTiles}>
                {[0, 1, 2].map((k) => (L.images?.[k]
                  ? <Image key={k} source={{ uri: L.images[k] }} style={[styles.listTile, { marginLeft: k ? -26 : 0, zIndex: 3 - k }]} />
                  : <View key={k} style={[styles.listTile, { marginLeft: k ? -26 : 0, zIndex: 3 - k, backgroundColor: C.surface2 }]} />))}
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.missionTitle} numberOfLines={2}>{loc(L, 'title')}</Text>
                <Text style={styles.missionSub}>{L.count} {L.count === 1 ? tr("título") : tr("títulos")}</Text>
                <Text style={styles.missionLink}>{tr("Ver la lista ›")}</Text>
              </View>
            </TouchableOpacity>
            <Actions a={a} />
            <LastComment a={a} />
          </View>
        </Post>
      );
    }
    if (a.kind === 'mission') {
      const color = a.mission.badge?.color || C.gold;
      return (
        <Post g={g}>
          <Head a={a} cont={g.prev} verb={isMine(a) ? tr("has completado una misión") : tr("ha completado una misión")} />
          <View style={indent}>
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={async () => {
              // Abre la misión: su lista si tiene, o lo que cuenta para ella
              let listId = a.mission.listId;
              if (!listId) {
                const cfg = await getMissionsConfig().catch(() => null);
                listId = (cfg?.missions || []).find((x) => x.id === a.mission.id)?.listId;
              }
              if (listId) navigation.navigate('PublicList', { listId, missionId: a.mission.id });
              else if (a.mission.kind === 'season') navigation.navigate('Missions');
              else navigation.navigate('MissionItems', { missionId: a.mission.id });
            }}
            style={[styles.missionCard, { borderColor: color }]}
          >
            <View style={[styles.missionIcon, { backgroundColor: `${color}33` }]}>
              <MaterialIcons name={a.mission.badge?.icon || 'emoji-events'} size={30} color={color} />
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.missionTitle}>{loc(a.mission, 'title')}</Text>
              <Text style={styles.missionSub}>{tr("+{0} puntos{1}", [
                  a.mission.points,
                  a.mission.badge ? tr(" · insignia «{0}»", [loc(a.mission.badge, 'name')]) : ''
                ])}</Text>
              <Text style={styles.missionLink}>{tr("Ver la misión ›")}</Text>
            </View>
          </TouchableOpacity>
          <Actions a={a} />
          <LastComment a={a} />
          </View>
        </Post>
      );
    }
    const meta = TYPE_META[a.type];
    const mineIt = myItem(a);
    const myRating = Number(mineIt?.userRating) || 0;
    return (
      <Post g={g}>
        <Head a={a} cont={g.prev} verb={tr((isMine(a) ? ACTION_ME : ACTION)[a.type][a.done ? 0 : 1])} />
        <View style={indent}>
        <TouchableOpacity activeOpacity={0.9} onPress={() => openItem(navigation, a.type, a.item)} style={styles.body}>
          {a.image ? <Image source={{ uri: a.image }} style={StyleSheet.absoluteFill} blurRadius={25} /> : null}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(15,15,17,0.72)' }]} />
          {a.image ? <Image source={{ uri: a.image }} style={styles.poster} /> : (
            <View style={[styles.poster, styles.noImg]}><MaterialIcons name={meta.icon} size={28} color={C.faint} /></View>
          )}
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.title} numberOfLines={2}>{a.title}</Text>
            <Text style={styles.meta}>{[meta.label, a.year].filter(Boolean).join(' · ')}</Text>
            {a.type === 'tv' && tvLine(a.tvProgress?.season && (!a.done || a.tvProgress.seasons) ? a.tvProgress : tvFix[a.aid], a.done) ? <Text style={styles.tvLine}>{tvLine(a.tvProgress?.season && (!a.done || a.tvProgress.seasons) ? a.tvProgress : tvFix[a.aid], a.done)}</Text> : null}
            {a.rating ? (
              <View style={styles.rateLine}>
                <Avatar name={a.ownerName} photo={a.ownerPhoto} size={18} />
                <StarsView value={a.rating} size={16} style={{ marginLeft: 6 }} />
              </View>
            ) : null}
            {/* El comentario es de quien publica: va pegado a su nota */}
            {a.comment ? (
              <View style={[styles.bubble, !isMine(a) && { marginRight: 34 }]}>
                <View style={styles.bubbleTip} />
                <Text style={styles.bubbleText} numberOfLines={3}>{a.comment}</Text>
              </View>
            ) : null}
            {myRating && !isMine(a) ? (
              <View style={styles.rateLine}>
                <View style={styles.youTag}><Text style={styles.youText}>{tr("TÚ")}</Text></View>
                <StarsView value={myRating} size={16} color="#7FB8E6" style={{ marginLeft: 6 }} />
              </View>
            ) : null}
          </View>
          {!isMine(a) ? (
            <StatusBadge status={statusOf(a.type, a.item?.id)} size={28} onAdd={() => addToMine(a)} style={{ position: 'absolute', right: 10, bottom: 10 }} />
          ) : null}
        </TouchableOpacity>
        <Actions a={a} />
        <LastComment a={a} />
        </View>
      </Post>
    );
  };

  const Header = (
    <View>
      {pendingReq ? (
        <TouchableOpacity style={styles.reqBanner} activeOpacity={0.85} onPress={() => navigation.navigate('Friends')}>
          <View style={styles.reqIcon}><MaterialIcons name="person-add" size={20} color="#fff" /></View>
          <Text style={styles.reqText}>{pendingReq === 1 ? tr('Tienes 1 solicitud de amistad') : tr('Tienes {0} solicitudes de amistad', [pendingReq])}</Text>
          <Text style={styles.reqLink}>{tr('Ver')}</Text>
        </TouchableOpacity>
      ) : null}
      {friends.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 6 }}>
          {friends.map((f) => {
            const fresh = activity.some((a) => a.ownerId === f.id && Date.now() - a.t < 3 * 86400000);
            return (
              <TouchableOpacity key={f.id} style={styles.story} onPress={() => navigation.navigate('UserProfile', { userId: f.id })}>
                <View style={[styles.ring, fresh && styles.ringOn]}><Avatar name={f.name} photo={f.photo} size={48} /></View>
                <Text style={styles.storyName} numberOfLines={1}>{f.name}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}
      <Chips items={[{ id: 'all', label: tr("Todo") }, ...types.map((t) => ({ id: t, label: TYPE_META[t].plural }))]} value={filter} onChange={setFilter} style={{ marginTop: 4 }} />
      <RecommendationsStrip navigation={navigation} />
      <View style={{ height: 8 }} />
    </View>
  );

  const Empty = loading ? (
    <ActivityIndicator color={C.accent} style={{ marginTop: 40 }} />
  ) : isGuest ? (
    <View style={styles.empty}>
      <MaterialIcons name="group" size={48} color={C.faint} />
      <Text style={styles.emptyTitle}>{tr("Crea una cuenta para la parte social")}</Text>
      <TouchableOpacity style={styles.emptyBtn} onPress={() => navigation.navigate('Register', { isLinkingAnonymous: true })}>
        <Text style={styles.emptyBtnText}>{tr("Crear cuenta")}</Text>
      </TouchableOpacity>
    </View>
  ) : loadError && !friends.length ? (
    <View style={styles.empty}>
      <MaterialIcons name="cloud-off" size={48} color={C.faint} />
      <Text style={styles.emptyTitle}>{tr("No se pudo cargar Social")}</Text>
      <TouchableOpacity style={styles.emptyBtn} onPress={() => { setLoading(true); retried.current = false; load(true); }}>
        <Text style={styles.emptyBtnText}>{tr("Reintentar")}</Text>
      </TouchableOpacity>
    </View>
  ) : (
    <View style={styles.empty}>
      <MaterialIcons name="person-add" size={48} color={C.faint} />
      <Text style={styles.emptyTitle}>{friends.length ? tr("Aún no hay actividad") : tr("Añade a tus amigos")}</Text>
      <TouchableOpacity style={styles.emptyBtn} onPress={() => navigation.navigate('Friends')}>
        <Text style={styles.emptyBtnText}>{friends.length ? tr("Ver amigos") : tr("Buscar amigos")}</Text>
      </TouchableOpacity>
    </View>
  );

  const menuItem = menuFor && menuFor.kind !== 'mission' && menuFor.kind !== 'list' ? myItem(menuFor) : null;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.topBar}>
        <Text style={styles.screenTitle}>{tr("Social")}</Text>
        {!isGuest && (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <TouchableOpacity style={styles.bell} onPress={() => { setUnread(0); navigation.navigate('Notifications'); }}>
            <MaterialIcons name={unread ? 'notifications-active' : 'notifications-none'} size={22} color={unread ? C.accent : C.text} />
            {unread ? <View style={styles.bellBadge}><Text style={styles.bellText}>{unread > 9 ? '9+' : unread}</Text></View> : null}
          </TouchableOpacity>
          <TouchableOpacity style={styles.topBtn} onPress={() => navigation.navigate('Friends')}>
            <MaterialIcons name="person-add" size={18} color={C.text} />
            <Text style={styles.topBtnText}>{tr("Añadir")}</Text>
            {pendingReq ? <View style={styles.bellBadge}><Text style={styles.bellText}>{pendingReq > 9 ? '9+' : pendingReq}</Text></View> : null}
          </TouchableOpacity>
          </View>
        )}
      </View>
      <FlatList
        data={visibleData}
        keyExtractor={(a) => a.aid}
        renderItem={renderItem}
        ListHeaderComponent={isGuest ? null : Header}
        ListEmptyComponent={Empty}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        contentContainerStyle={{ paddingBottom: 30 }}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.accent} colors={[C.accent]} onRefresh={() => { setRefreshing(true); load(true); }} />}
      />
      <ActionSheet
        visible={!!menuFor}
        title={menuFor?.title}
        onClose={() => setMenuFor(null)}
        options={menuFor ? [
          ...(menuFor.kind !== 'mission' && menuFor.kind !== 'list' ? [
            { label: tr("Ver ficha"), icon: 'info-outline', onPress: () => openItem(navigation, menuFor.type, menuFor.item) },
            menuItem
              ? { label: tr("Ya la tienes en tu biblioteca"), icon: 'check', disabled: true }
              : { label: tr("Añadir a mis pendientes"), icon: 'bookmark-add', onPress: () => addToMine(menuFor) },
          ] : []),
          ...(isMine(menuFor) ? [] : [
            { label: tr("Ver perfil de {0}", [menuFor.ownerName]), icon: 'person', onPress: () => navigation.navigate('UserProfile', { userId: menuFor.ownerId }) },
            { label: tr("Ocultar de Social"), icon: 'visibility-off', onPress: () => hide(menuFor) },
          ]),
        ] : []}
      />
      <CommentsModal
        visible={!!commentsFor}
        activity={commentsFor}
        onClose={() => setCommentsFor(null)}
        onChanged={(delta, c) => {
          if (!commentsFor) return;
          setReactions((prev) => {
            const cur = prev[commentsFor.aid] || { likes: [], commentCount: 0 };
            return {
              ...prev,
              [commentsFor.aid]: {
                ...cur,
                commentCount: Math.max(0, (cur.commentCount || 0) + delta),
                lastComment: delta > 0 && c ? { authorName: c.authorName, text: c.text } : cur.lastComment,
              },
            };
          });
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 },
  screenTitle: { color: C.text, fontSize: 28, fontWeight: '800' },
  topBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7 },
  topBtnText: { color: C.text, marginLeft: 6, fontWeight: '600' },
  reqBanner: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 6, marginBottom: 4, padding: 12, borderRadius: 14, backgroundColor: C.surface, borderWidth: 1, borderColor: C.accent },
  reqIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  reqText: { flex: 1, color: C.text, fontWeight: '700', marginLeft: 10 },
  reqLink: { color: C.accent, fontWeight: '800' },
  bell: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center', marginRight: 8 },
  bellBadge: { position: 'absolute', top: -2, right: -2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  bellText: { color: '#fff', fontSize: 10, fontWeight: '900' },
  tvLine: { color: '#D9A3E6', fontSize: 12, fontWeight: '700', marginTop: 3 },
  story: { width: 60, alignItems: 'center', marginRight: 10 },
  ring: { padding: 2, borderRadius: 28, borderWidth: 2, borderColor: C.border },
  ringOn: { borderColor: C.accent },
  storyName: { color: C.text, fontSize: 11, marginTop: 3 },
  post: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  dotCol: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.accent, borderWidth: 2, borderColor: C.bg },
  listCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 16, padding: 12 },
  listTiles: { flexDirection: 'row' },
  listTile: { width: 54, height: 80, borderRadius: 8, borderWidth: 2, borderColor: C.surface },
  rail: { position: 'absolute', left: 32, width: 2, backgroundColor: C.border },
  headText: { color: C.muted, fontSize: 14, flex: 1, marginLeft: 10 },
  bold: { color: C.text, fontWeight: '700' },
  time: { color: C.faint, fontSize: 12 },
  body: { flexDirection: 'row', borderRadius: 14, overflow: 'hidden', padding: 10, backgroundColor: C.surface },
  poster: { width: 84, height: 126, borderRadius: 8, backgroundColor: C.surface2 },
  noImg: { alignItems: 'center', justifyContent: 'center' },
  title: { color: C.text, fontSize: 17, fontWeight: '800' },
  meta: { color: C.muted, fontSize: 12, marginTop: 2 },
  rateLine: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  youTag: { width: 18, height: 18, borderRadius: 9, backgroundColor: '#7FB8E6', alignItems: 'center', justifyContent: 'center' },
  youText: { color: C.bg, fontSize: 7, fontWeight: '900' },
  bubble: { alignSelf: 'flex-start', backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 10, paddingHorizontal: 9, paddingVertical: 6, marginTop: 8 },
  bubbleTip: { position: 'absolute', top: -4, left: 10, width: 8, height: 8, backgroundColor: 'rgba(255,255,255,0.1)', transform: [{ rotate: '45deg' }] },
  bubbleText: { color: C.text, fontSize: 13, fontStyle: 'italic', lineHeight: 18 },
  actions: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
  action: { flexDirection: 'row', alignItems: 'center', marginRight: 18 },
  actionText: { color: C.muted, marginLeft: 5, fontSize: 13, fontWeight: '600' },
  addBtn: { flexDirection: 'row', alignItems: 'center', marginLeft: 'auto', backgroundColor: C.text, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  addText: { color: C.bg, fontWeight: '800', fontSize: 13, marginLeft: 4 },
  haveTag: { flexDirection: 'row', alignItems: 'center', marginLeft: 'auto' },
  haveText: { color: C.green, fontWeight: '700', fontSize: 12, marginLeft: 4 },
  lastComment: { color: C.text, fontSize: 13, opacity: 0.9 },
  moreComments: { color: C.muted, fontSize: 12, marginTop: 2 },
  missionCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 14, padding: 14, borderWidth: 1 },
  missionIcon: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
  missionTitle: { color: C.text, fontSize: 17, fontWeight: '800' },
  missionLink: { color: C.accent, fontWeight: '700', fontSize: 12, marginTop: 4 },
  missionSub: { color: C.gold, fontSize: 12, fontWeight: '700', marginTop: 3 },
  empty: { alignItems: 'center', paddingHorizontal: 30, marginTop: 40 },
  emptyTitle: { color: C.text, fontSize: 17, fontWeight: '700', marginTop: 12, textAlign: 'center' },
  emptyBtn: { backgroundColor: C.accent, borderRadius: 12, paddingHorizontal: 20, paddingVertical: 12, marginTop: 16 },
  emptyBtnText: { color: '#fff', fontWeight: '700' },
});
