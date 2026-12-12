import React, { useCallback, useState } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, Image, StyleSheet, RefreshControl, ActivityIndicator, Alert, ScrollView, TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import { auth } from '../../config/firebase';
import { C, TYPE_META, relativeTime, openItem, normalizeItem } from '../../config/theme';
import {
  getFriends, getEnabledTypes, buildActivity, loadReactions, toggleLike, report, addComment,
} from '../../services/socialService';
import { saveItem } from '../../services/storageService';
import { Chips, starsText } from '../../components/nuevo/UI';
import Avatar from '../../components/social/Avatar';
import CommentsModal from '../../components/social/CommentsModal';
import RecommendationsStrip from '../../components/social/RecommendationsStrip';

const HIDDEN_KEY = 'feedHidden.v1';
const PAGE = 20;

export default function FeedScreen({ navigation }) {
  const [activity, setActivity] = useState([]);
  const [shown, setShown] = useState(PAGE);
  const [reactions, setReactions] = useState({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [friendsCount, setFriendsCount] = useState(0);
  const [commentsFor, setCommentsFor] = useState(null);
  const [hidden, setHidden] = useState({});
  const [friends, setFriends] = useState([]);
  const [types, setTypes] = useState([]);
  const [filter, setFilter] = useState('all');
  const [drafts, setDrafts] = useState({});
  const [added, setAdded] = useState({});
  const user = auth.currentUser;
  const isGuest = !user || user.isAnonymous;

  const load = useCallback(async (force = false) => {
    if (isGuest) { setLoading(false); return; }
    try {
      const [friends, types, hiddenRaw] = await Promise.all([
        getFriends(force), getEnabledTypes(force), AsyncStorage.getItem(HIDDEN_KEY),
      ]);
      const hid = hiddenRaw ? JSON.parse(hiddenRaw) : {};
      setHidden(hid);
      setFriends(friends);
      setTypes(types);
      setFriendsCount(friends.length);
      const act = buildActivity(friends, types).filter((a) => !hid[a.aid]);
      setActivity(act);
      setShown(PAGE);
      const r = await loadReactions(act.slice(0, PAGE).map((a) => a.aid));
      setReactions(r);
    } catch (e) {
      console.error('Feed:', e?.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isGuest]);

  // Al volver a la pestaña se recarga (con caché de unos minutos para los amigos)
  useFocusEffect(useCallback(() => { load(false); }, [load]));

  const loadMore = async () => {
    if (shown >= activity.length) return;
    const next = activity.slice(shown, shown + PAGE);
    setShown(shown + PAGE);
    const r = await loadReactions(next.map((a) => a.aid));
    setReactions((prev) => ({ ...prev, ...r }));
  };

  const like = async (a) => {
    const uid = auth.currentUser?.uid;
    const cur = reactions[a.aid] || { likes: [], commentCount: 0 };
    const liked = (cur.likes || []).includes(uid);
    const likes = liked ? cur.likes.filter((x) => x !== uid) : [...(cur.likes || []), uid];
    setReactions((prev) => ({ ...prev, [a.aid]: { ...cur, likes } }));
    try {
      await toggleLike(a.aid, a.ownerId, !liked);
    } catch (e) {
      setReactions((prev) => ({ ...prev, [a.aid]: cur }));
    }
  };

  const sendInline = async (a) => {
    const text = (drafts[a.aid] || '').trim();
    if (!text) return;
    setDrafts((d) => ({ ...d, [a.aid]: '' }));
    try {
      const c = await addComment(a.aid, a.ownerId, text);
      setReactions((prev) => {
        const cur = prev[a.aid] || { likes: [], commentCount: 0 };
        return { ...prev, [a.aid]: { ...cur, commentCount: (cur.commentCount || 0) + 1, lastComment: { authorName: c.authorName, text: c.text } } };
      });
    } catch (e) {
      setDrafts((d) => ({ ...d, [a.aid]: text }));
      Alert.alert('No se pudo comentar', 'Comprueba tu conexión.');
    }
  };

  const addMine = async (a) => {
    try {
      await saveItem(a.type, normalizeItem(a.type, a.item), 'Watchlist');
      setAdded((x) => ({ ...x, [a.aid]: true }));
    } catch (e) {
      Alert.alert('No se pudo añadir');
    }
  };

  const ACTION = {
    movie: ['ha visto una película', 'está viendo una película'],
    tv: ['ha terminado una serie', 'ha empezado una serie'],
    game: ['ha terminado un juego', 'está jugando a un juego'],
    book: ['ha leído un libro', 'ha empezado un libro'],
  };

  const menu = (a) => {
    Alert.alert(a.title, undefined, [
      {
        text: 'Ocultar de mi inicio',
        onPress: async () => {
          const next = { ...hidden, [a.aid]: 1 };
          setHidden(next);
          setActivity((prev) => prev.filter((x) => x.aid !== a.aid));
          AsyncStorage.setItem(HIDDEN_KEY, JSON.stringify(next)).catch(() => {});
        },
      },
      {
        text: 'Denunciar',
        onPress: async () => {
          try {
            await report('user', `users/${a.ownerId}#${a.aid}`, 'Actividad inapropiada');
            Alert.alert('Gracias', 'Lo revisaremos.');
          } catch (e) { /* nada */ }
        },
      },
      { text: 'Cancelar', style: 'cancel' },
    ]);
  };

  const renderItem = ({ item: a }) => {
    const meta = TYPE_META[a.type];
    const r = reactions[a.aid] || {};
    const likes = r.likes || [];
    const liked = likes.includes(auth.currentUser?.uid);
    return (
      <View style={styles.card}>
        <View style={styles.cardHead}>
          <TouchableOpacity onPress={() => navigation.navigate('UserProfile', { userId: a.ownerId })}>
            <Avatar name={a.ownerName} photo={a.ownerPhoto} size={40} />
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text style={styles.headText} numberOfLines={1}>
              <Text style={styles.bold}>{a.ownerName}</Text> {ACTION[a.type][a.done ? 0 : 1]}
            </Text>
            <Text style={styles.time}>{relativeTime(a.t)}</Text>
          </View>
          <TouchableOpacity onPress={() => menu(a)} hitSlop={10}>
            <MaterialIcons name="more-horiz" size={22} color={C.faint} />
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.itemRow} activeOpacity={0.85} onPress={() => openItem(navigation, a.type, a.item)}>
          {a.image ? <Image source={{ uri: a.image }} style={styles.poster} /> : (
            <View style={[styles.poster, styles.noImg]}><MaterialIcons name={meta.icon} size={28} color={C.faint} /></View>
          )}
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.itemTitle} numberOfLines={2}>{a.title}</Text>
            <Text style={styles.itemMeta} numberOfLines={1}>{[meta.label, a.year].filter(Boolean).join(' · ')}</Text>
            {a.rating ? <Text style={styles.stars}>{starsText(a.rating)} <Text style={styles.ratingNum}>{a.rating}/10</Text></Text> : null}
          </View>
        </TouchableOpacity>

        <View style={styles.actions}>
          <TouchableOpacity style={styles.action} onPress={() => like(a)} hitSlop={6}>
            <MaterialIcons name={liked ? 'favorite' : 'favorite-border'} size={22} color={liked ? C.accent : C.muted} />
            <Text style={[styles.actionText, liked && { color: C.accent }]}>{likes.length}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.action} onPress={() => setCommentsFor(a)} hitSlop={6}>
            <MaterialIcons name="chat-bubble-outline" size={20} color={C.muted} />
            <Text style={styles.actionText}>{r.commentCount || 0}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.mineBtn, added[a.aid] && { backgroundColor: C.surface2 }]} onPress={() => !added[a.aid] && addMine(a)}>
            <Text style={[styles.mineText, added[a.aid] && { color: C.green }]}>{added[a.aid] ? '✓ En tu lista' : '+ Mi lista'}</Text>
          </TouchableOpacity>
        </View>

        {r.lastComment?.text ? (
          <TouchableOpacity onPress={() => setCommentsFor(a)} style={{ marginTop: 8 }}>
            <Text style={styles.lastComment} numberOfLines={2}>
              <Text style={styles.bold}>{r.lastComment.authorName}</Text> {r.lastComment.text}
            </Text>
            {r.commentCount > 1 && <Text style={styles.moreComments}>Ver los {r.commentCount} comentarios</Text>}
          </TouchableOpacity>
        ) : null}

        <View style={styles.inlineRow}>
          <Avatar name={auth.currentUser?.displayName || 'Yo'} photo={auth.currentUser?.photoURL} size={28} />
          <TextInput
            style={styles.inlineInput}
            value={drafts[a.aid] || ''}
            onChangeText={(v) => setDrafts((d) => ({ ...d, [a.aid]: v.slice(0, 280) }))}
            placeholder="Escribe un comentario…"
            placeholderTextColor={C.faint}
            onSubmitEditing={() => sendInline(a)}
            returnKeyType="send"
          />
          {(drafts[a.aid] || '').trim() ? (
            <TouchableOpacity onPress={() => sendInline(a)} hitSlop={8}><MaterialIcons name="send" size={20} color={C.accent} /></TouchableOpacity>
          ) : null}
        </View>
      </View>
    );
  };

  const recent = (f) => activity.some((a) => a.ownerId === f.id && Date.now() - a.t < 3 * 86400000);
  const Header = (
    <View>
      {friends.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 8 }}>
          {friends.map((f) => (
            <TouchableOpacity key={f.id} style={styles.story} onPress={() => navigation.navigate('UserProfile', { userId: f.id })}>
              <View style={[styles.ring, recent(f) && styles.ringOn]}><Avatar name={f.name} photo={f.photo} size={50} /></View>
              <Text style={styles.storyName} numberOfLines={1}>{f.name}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      ) : null}
      <Chips items={[{ id: 'all', label: 'Todo' }, ...types.map((t) => ({ id: t, label: TYPE_META[t].plural }))]} value={filter} onChange={setFilter} style={{ marginTop: 6 }} />
      <Text style={styles.note}>
        Ves la actividad de las categorías que sigues: {types.map((t) => TYPE_META[t].plural).join(', ')}.{' '}
        <Text style={styles.link} onPress={() => navigation.navigate('Settings')}>Cambiar</Text>
      </Text>
      <RecommendationsStrip navigation={navigation} />
    </View>
  );

  const Empty = loading ? (
    <ActivityIndicator color={C.accent} style={{ marginTop: 40 }} />
  ) : isGuest ? (
    <View style={styles.empty}>
      <MaterialIcons name="group" size={48} color={C.faint} />
      <Text style={styles.emptyTitle}>Crea una cuenta para la parte social</Text>
      <Text style={styles.emptyText}>Con una cuenta puedes añadir amigos, ver lo que ven y recomendarles cosas.</Text>
      <TouchableOpacity style={styles.emptyBtn} onPress={() => navigation.navigate('Register', { isLinkingAnonymous: true })}>
        <Text style={styles.emptyBtnText}>Crear cuenta</Text>
      </TouchableOpacity>
    </View>
  ) : (
    <View style={styles.empty}>
      <MaterialIcons name="person-add" size={48} color={C.faint} />
      <Text style={styles.emptyTitle}>{friendsCount ? 'Tus amigos aún no tienen actividad' : 'Añade a tus amigos'}</Text>
      <Text style={styles.emptyText}>
        {friendsCount
          ? 'Aquí verás lo que ven, juegan y leen en las categorías que tienes activadas.'
          : 'Busca a tus amigos por su nombre y envíales una solicitud.'}
      </Text>
      <TouchableOpacity style={styles.emptyBtn} onPress={() => navigation.navigate('Social')}>
        <Text style={styles.emptyBtnText}>{friendsCount ? 'Ver amigos' : 'Buscar amigos'}</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.topBar}>
        <Text style={styles.screenTitle}>Social</Text>
        {!isGuest && (
          <TouchableOpacity style={styles.friendsBtn} onPress={() => navigation.navigate('Social')}>
            <MaterialIcons name="person-add" size={18} color={C.text} />
            <Text style={styles.friendsText}>Añadir</Text>
          </TouchableOpacity>
        )}
      </View>
      <FlatList
        data={activity.filter((a) => filter === 'all' || a.type === filter).slice(0, shown)}
        keyExtractor={(a) => a.aid}
        renderItem={renderItem}
        ListHeaderComponent={isGuest ? null : Header}
        ListEmptyComponent={Empty}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        contentContainerStyle={{ paddingBottom: 30 }}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.accent} colors={[C.accent]} onRefresh={() => { setRefreshing(true); load(true); }} />}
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
  friendsBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7 },
  friendsText: { color: C.text, marginLeft: 6, fontWeight: '600' },
  section: { color: C.text, fontSize: 17, fontWeight: '700', marginTop: 18, marginBottom: 6, paddingHorizontal: 16 },
  card: { backgroundColor: C.surface, borderRadius: 16, marginHorizontal: 16, marginTop: 10, padding: 12 },
  cardHead: { flexDirection: 'row', alignItems: 'center' },
  headText: { color: C.text, fontSize: 14, lineHeight: 19 },
  bold: { fontWeight: '700' },
  time: { color: C.faint, fontSize: 12, marginTop: 1 },
  itemRow: { flexDirection: 'row', marginTop: 10, backgroundColor: C.bg, borderRadius: 12, padding: 8 },
  poster: { width: 64, height: 96, borderRadius: 8, backgroundColor: C.surface2 },
  noImg: { alignItems: 'center', justifyContent: 'center' },
  typeTag: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  typeText: { fontSize: 11, fontWeight: '700', marginLeft: 4 },
  itemTitle: { color: C.text, fontSize: 16, fontWeight: '800' },
  itemMeta: { color: C.muted, fontSize: 12, marginTop: 3 },
  stars: { color: C.gold, fontSize: 15, marginTop: 6 },
  ratingNum: { color: C.muted, fontSize: 12 },
  mineBtn: { marginLeft: 'auto', backgroundColor: C.text, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  mineText: { color: C.bg, fontWeight: '800', fontSize: 13 },
  inlineRow: { flexDirection: 'row', alignItems: 'center', marginTop: 10, backgroundColor: C.bg, borderRadius: 18, paddingLeft: 4, paddingRight: 12 },
  inlineInput: { flex: 1, color: C.text, height: 40, marginLeft: 8, fontSize: 13 },
  story: { width: 64, alignItems: 'center', marginRight: 10 },
  ring: { padding: 2, borderRadius: 30, borderWidth: 2, borderColor: C.border },
  ringOn: { borderColor: C.accent },
  storyName: { color: C.text, fontSize: 12, marginTop: 4 },
  note: { color: C.muted, fontSize: 12, paddingHorizontal: 16, marginTop: 10, lineHeight: 17 },
  link: { color: C.accent, fontWeight: '700' },
  ratingRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  ratingText: { color: C.gold, fontWeight: '700', marginLeft: 4 },
  lastComment: { color: C.text, fontSize: 13, marginTop: 10, opacity: 0.9 },
  moreComments: { color: C.muted, fontSize: 12, marginTop: 3 },
  actions: { flexDirection: 'row', marginTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border, paddingTop: 8 },
  action: { flexDirection: 'row', alignItems: 'center', marginRight: 22 },
  actionText: { color: C.muted, marginLeft: 6, fontSize: 13, fontWeight: '600' },
  empty: { alignItems: 'center', paddingHorizontal: 30, marginTop: 40 },
  emptyTitle: { color: C.text, fontSize: 17, fontWeight: '700', marginTop: 12, textAlign: 'center' },
  emptyText: { color: C.muted, textAlign: 'center', marginTop: 6, lineHeight: 20 },
  emptyBtn: { backgroundColor: C.accent, borderRadius: 12, paddingHorizontal: 20, paddingVertical: 12, marginTop: 16 },
  emptyBtnText: { color: '#fff', fontWeight: '700' },
});
