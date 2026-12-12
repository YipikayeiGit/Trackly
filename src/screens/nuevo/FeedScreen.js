import React, { useCallback, useState } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet, RefreshControl, ActivityIndicator, Alert, ScrollView, useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import { auth } from '../../config/firebase';
import { C, TYPE_META, openItem, normalizeItem } from '../../config/theme';
import {
  getFriends, getEnabledTypes, buildActivity, loadReactions, toggleLike, report,
} from '../../services/socialService';
import { saveItem } from '../../services/storageService';
import Avatar from '../../components/social/Avatar';
import CommentsModal from '../../components/social/CommentsModal';
import RecommendationsStrip from '../../components/social/RecommendationsStrip';
import ActivityPosterCard from '../../components/social/ActivityPosterCard';
import { Chips } from '../../components/nuevo/UI';

const HIDDEN_KEY = 'feedHidden.v1';
const PAGE = 24;

export default function FeedScreen({ navigation }) {
  const { width } = useWindowDimensions();
  const [activity, setActivity] = useState([]);
  const [shown, setShown] = useState(PAGE);
  const [reactions, setReactions] = useState({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [friends, setFriends] = useState([]);
  const [types, setTypes] = useState([]);
  const [filter, setFilter] = useState('all');
  const [commentsFor, setCommentsFor] = useState(null);
  const [hidden, setHidden] = useState({});
  const [added, setAdded] = useState({});
  const user = auth.currentUser;
  const isGuest = !user || user.isAnonymous;
  const cardW = (width - 16 * 2 - 12) / 2;

  const load = useCallback(async (force = false) => {
    if (isGuest) { setLoading(false); return; }
    try {
      const [fr, t, hiddenRaw] = await Promise.all([getFriends(force), getEnabledTypes(force), AsyncStorage.getItem(HIDDEN_KEY)]);
      const hid = hiddenRaw ? JSON.parse(hiddenRaw) : {};
      setHidden(hid);
      setFriends(fr);
      setTypes(t);
      const act = buildActivity(fr, t, 120).filter((a) => !hid[a.aid]);
      setActivity(act);
      setShown(PAGE);
      setReactions(await loadReactions(act.slice(0, PAGE).map((a) => a.aid)));
    } catch (e) {
      console.error('Feed:', e?.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isGuest]);

  useFocusEffect(useCallback(() => { load(false); }, [load]));

  const data = activity.filter((a) => filter === 'all' || a.type === filter);

  const loadMore = async () => {
    if (shown >= data.length) return;
    const next = data.slice(shown, shown + PAGE);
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

  const more = (a) => {
    Alert.alert(a.title, undefined, [
      {
        text: added[a.aid] ? 'Ya está en tu lista' : 'Añadir a mis pendientes',
        onPress: async () => {
          if (added[a.aid]) return;
          try { await saveItem(a.type, normalizeItem(a.type, a.item), 'Watchlist'); setAdded((x) => ({ ...x, [a.aid]: true })); } catch (e) { /* nada */ }
        },
      },
      {
        text: 'Ocultar',
        onPress: () => {
          const next = { ...hidden, [a.aid]: 1 };
          setHidden(next);
          setActivity((prev) => prev.filter((x) => x.aid !== a.aid));
          AsyncStorage.setItem(HIDDEN_KEY, JSON.stringify(next)).catch(() => {});
        },
      },
      {
        text: 'Denunciar',
        onPress: () => report('user', `users/${a.ownerId}#${a.aid}`, 'Actividad inapropiada').then(() => Alert.alert('Gracias', 'Lo revisaremos.')).catch(() => {}),
      },
      { text: 'Cancelar', style: 'cancel' },
    ]);
  };

  const renderItem = ({ item: a, index }) => {
    const r = reactions[a.aid] || {};
    const likes = r.likes || [];
    const liked = likes.includes(auth.currentUser?.uid);
    return (
      <View style={{ width: cardW, marginRight: index % 2 === 0 ? 12 : 0, marginBottom: 18 }}>
        <ActivityPosterCard
          a={a}
          width={cardW}
          onPress={() => openItem(navigation, a.type, a.item)}
          onAvatar={() => navigation.navigate('UserProfile', { userId: a.ownerId })}
          footer={(
            <View style={styles.actions}>
              <TouchableOpacity style={styles.action} onPress={() => like(a)} hitSlop={6}>
                <MaterialIcons name={liked ? 'favorite' : 'favorite-border'} size={19} color={liked ? C.accent : C.muted} />
                {likes.length ? <Text style={[styles.actionText, liked && { color: C.accent }]}>{likes.length}</Text> : null}
              </TouchableOpacity>
              <TouchableOpacity style={styles.action} onPress={() => setCommentsFor(a)} hitSlop={6}>
                <MaterialIcons name="chat-bubble-outline" size={17} color={C.muted} />
                {r.commentCount ? <Text style={styles.actionText}>{r.commentCount}</Text> : null}
              </TouchableOpacity>
              <TouchableOpacity style={{ marginLeft: 'auto' }} onPress={() => more(a)} hitSlop={8}>
                <MaterialIcons name={added[a.aid] ? 'bookmark' : 'more-horiz'} size={19} color={added[a.aid] ? C.accent : C.faint} />
              </TouchableOpacity>
            </View>
          )}
        />
      </View>
    );
  };

  const recent = (f) => activity.some((a) => a.ownerId === f.id && Date.now() - a.t < 3 * 86400000);
  const Header = (
    <View>
      {friends.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 6 }}>
          {friends.map((f) => (
            <TouchableOpacity key={f.id} style={styles.story} onPress={() => navigation.navigate('UserProfile', { userId: f.id })}>
              <View style={[styles.ring, recent(f) && styles.ringOn]}><Avatar name={f.name} photo={f.photo} size={48} /></View>
              <Text style={styles.storyName} numberOfLines={1}>{f.name}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      ) : null}
      <Chips items={[{ id: 'all', label: 'Todo' }, ...types.map((t) => ({ id: t, label: TYPE_META[t].plural }))]} value={filter} onChange={setFilter} style={{ marginTop: 4 }} />
      <RecommendationsStrip navigation={navigation} />
      <View style={{ height: 14 }} />
    </View>
  );

  const Empty = loading ? (
    <ActivityIndicator color={C.accent} style={{ marginTop: 40 }} />
  ) : isGuest ? (
    <View style={styles.empty}>
      <MaterialIcons name="group" size={48} color={C.faint} />
      <Text style={styles.emptyTitle}>Crea una cuenta para la parte social</Text>
      <TouchableOpacity style={styles.emptyBtn} onPress={() => navigation.navigate('Register', { isLinkingAnonymous: true })}>
        <Text style={styles.emptyBtnText}>Crear cuenta</Text>
      </TouchableOpacity>
    </View>
  ) : (
    <View style={styles.empty}>
      <MaterialIcons name="person-add" size={48} color={C.faint} />
      <Text style={styles.emptyTitle}>{friends.length ? 'Aún no hay actividad' : 'Añade a tus amigos'}</Text>
      <TouchableOpacity style={styles.emptyBtn} onPress={() => navigation.navigate('Social')}>
        <Text style={styles.emptyBtnText}>{friends.length ? 'Ver amigos' : 'Buscar amigos'}</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.topBar}>
        <Text style={styles.screenTitle}>Social</Text>
        {!isGuest && (
          <TouchableOpacity style={styles.addBtn} onPress={() => navigation.navigate('Social')}>
            <MaterialIcons name="person-add" size={18} color={C.text} />
            <Text style={styles.addText}>Añadir</Text>
          </TouchableOpacity>
        )}
      </View>
      <FlatList
        data={isGuest ? [] : data.slice(0, shown)}
        keyExtractor={(a) => a.aid}
        renderItem={renderItem}
        numColumns={2}
        columnWrapperStyle={{ paddingHorizontal: 16 }}
        ListHeaderComponent={isGuest ? null : Header}
        ListEmptyComponent={Empty}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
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
  addBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7 },
  addText: { color: C.text, marginLeft: 6, fontWeight: '600' },
  story: { width: 60, alignItems: 'center', marginRight: 10 },
  ring: { padding: 2, borderRadius: 28, borderWidth: 2, borderColor: C.border },
  ringOn: { borderColor: C.accent },
  storyName: { color: C.text, fontSize: 11, marginTop: 3 },
  actions: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  action: { flexDirection: 'row', alignItems: 'center', marginRight: 14 },
  actionText: { color: C.muted, marginLeft: 4, fontSize: 12, fontWeight: '600' },
  empty: { alignItems: 'center', paddingHorizontal: 30, marginTop: 40 },
  emptyTitle: { color: C.text, fontSize: 17, fontWeight: '700', marginTop: 12, textAlign: 'center' },
  emptyBtn: { backgroundColor: C.accent, borderRadius: 12, paddingHorizontal: 20, paddingVertical: 12, marginTop: 16 },
  emptyBtnText: { color: '#fff', fontWeight: '700' },
});
