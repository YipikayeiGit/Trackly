import React, { useCallback, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, Image, StyleSheet, ActivityIndicator, RefreshControl } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { C, relativeTime } from '../../config/theme';
import { getMyNotifications, markNotificationsSeen, countPendingRequests } from '../../services/socialService';
import { getMyLocalData } from '../../services/discoverService';
import Avatar from '../../components/social/Avatar';
import CommentsModal from '../../components/social/CommentsModal';
import { tr } from '../../i18n/tr';

// Me gusta y comentarios que han dejado en lo tuyo
export default function NotificationsScreen({ navigation }) {
  const [data, setData] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState(null);
  const [pendingReq, setPendingReq] = useState(0);

  const load = useCallback(async () => {
    countPendingRequests().then(setPendingReq).catch(() => {});
    const r = await getMyNotifications(await getMyLocalData()).catch(() => ({ items: [], seen: 0 }));
    setData(r);
    setRefreshing(false);
    markNotificationsSeen();
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (!data) return <View style={styles.center}><ActivityIndicator color={C.accent} /></View>;

  const likeText = (likers) => {
    if (!likers.length) return '';
    const names = likers.slice(0, 2).map((l) => l.name).join(' y ');
    return likers.length > 2 ? tr("{0} y {1} más", [likers[0].name, likers.length - 1]) : names;
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={data.items}
        keyExtractor={(x) => x.activity.aid}
        contentContainerStyle={{ padding: 16, paddingBottom: 90 }}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.accent} colors={[C.accent]} onRefresh={() => { setRefreshing(true); load(); }} />}
        ListHeaderComponent={pendingReq ? (
          <TouchableOpacity style={[styles.row, styles.unread]} onPress={() => navigation.navigate('Friends')} activeOpacity={0.85}>
            <View style={styles.iconCircle}><MaterialIcons name="person-add" size={18} color={C.accent} /></View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={{ color: C.text, fontWeight: '700' }}>{pendingReq === 1 ? tr('Tienes 1 solicitud de amistad') : tr('Tienes {0} solicitudes de amistad', [pendingReq])}</Text>
              <Text style={{ color: C.muted, marginTop: 2 }}>{tr('Toca para aceptarla o rechazarla')}</Text>
            </View>
            <MaterialIcons name="chevron-right" size={22} color={C.muted} />
          </TouchableOpacity>
        ) : null}
        ListEmptyComponent={(
          <View style={styles.empty}>
            <MaterialIcons name="notifications-none" size={48} color={C.faint} />
            <Text style={styles.emptyText}>{tr("Cuando tus amigos den «me gusta» o comenten lo que ves, aparecerá aquí.")}</Text>
          </View>
        )}
        renderItem={({ item: n }) => {
          const unread = n.t > (data.seen || 0);
          const a = n.activity;
          return (
            <TouchableOpacity style={[styles.row, unread && styles.unread]} onPress={() => setOpen(a)} activeOpacity={0.85}>
              <View style={{ width: 44 }}>
                {n.likers[0] ? <Avatar name={n.likers[0].name} photo={n.likers[0].photo} size={40} /> : <View style={styles.iconCircle}><MaterialIcons name="chat-bubble" size={18} color={C.text} /></View>}
                <View style={[styles.kind, { backgroundColor: n.likers.length ? C.accent : C.blue }]}>
                  <MaterialIcons name={n.likers.length ? 'favorite' : 'chat-bubble'} size={10} color="#fff" />
                </View>
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                {n.likers.length ? (
                  <Text style={styles.text}><Text style={styles.bold}>{likeText(n.likers)}</Text> {n.likers.length === 1 ? tr("le ha dado") : tr("han dado")}{tr(" me gusta a ")}<Text style={styles.bold}>{a.title}</Text></Text>
                ) : null}
                {n.reply ? (
                  <Text style={styles.text} numberOfLines={3}>
                    <Text style={styles.bold}>{n.lastComment.authorName}</Text>{tr(' ha respondido en la publicación de {0} sobre ', [a.ownerName])}<Text style={styles.bold}>{a.title}</Text>: «{n.lastComment.text}»
                  </Text>
                ) : n.commentCount ? (
                  <Text style={styles.text} numberOfLines={2}>
                    <MaterialIcons name="chat-bubble-outline" size={12} color={C.muted} /> {n.commentCount} {n.commentCount === 1 ? tr('comentario') : tr('comentarios')}
                    {n.lastComment ? <Text>: <Text style={styles.bold}>{n.lastComment.authorName}</Text> «{n.lastComment.text}»</Text> : null}
                  </Text>
                ) : null}
                <Text style={styles.time}>{relativeTime(n.t)}</Text>
              </View>
              {a.image ? <Image source={{ uri: a.image }} style={styles.thumb} /> : null}
            </TouchableOpacity>
          );
        }}
      />
      <CommentsModal visible={!!open} activity={open} onClose={() => setOpen(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  center: { flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 10, borderRadius: 14, marginBottom: 6 },
  unread: { backgroundColor: C.surface },
  iconCircle: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.surface2, alignItems: 'center', justifyContent: 'center' },
  kind: { position: 'absolute', right: 0, bottom: -2, width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.bg },
  text: { color: C.muted, fontSize: 14, lineHeight: 19 },
  bold: { color: C.text, fontWeight: '700' },
  time: { color: C.faint, fontSize: 12, marginTop: 3 },
  thumb: { width: 40, height: 60, borderRadius: 6, marginLeft: 10, backgroundColor: C.surface2 },
  empty: { alignItems: 'center', marginTop: 60, paddingHorizontal: 30 },
  emptyText: { color: C.muted, textAlign: 'center', marginTop: 12, lineHeight: 20 },
});
