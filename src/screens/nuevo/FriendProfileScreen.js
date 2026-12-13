import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator, Alert } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { auth } from '../../config/firebase';
import { C, TYPE_META, imageOfItem, openItem } from '../../config/theme';
import { getUserSnap } from '../../services/userDirectory';
import { buildActivity, getEnabledTypes, getFriends, sendFriendRequest, removeFriend } from '../../services/socialService';
import { getGamificationOf, getMissionsConfig } from '../../services/discoverService';
import { FIELD_BY_TYPE, DONE_STATUS, levelStart } from '../../shared/missionsEngine';
import Avatar from '../../components/social/Avatar';
import ActivityPosterCard from '../../components/social/ActivityPosterCard';
import { SectionHeader, Poster, StarsView } from '../../components/nuevo/UI';
import { ProgressBar } from './MissionsScreen';
import { levelTitle } from './ProfileScreen';
import { tr, locale, loc } from '../../i18n/tr';

// Perfil de otra persona: nivel, insignias, misiones, favoritos y lo último que ha visto
export default function FriendProfileScreen({ navigation, route }) {
  const insets = useSafeAreaInsets();
  const userId = route.params?.userId;
  const [data, setData] = useState(null);
  const [gam, setGam] = useState(null);
  const [missions, setMissions] = useState([]);
  const [isFriend, setIsFriend] = useState(false);
  const [types, setTypes] = useState(['movie', 'tv', 'game', 'book']);
  const [busy, setBusy] = useState(false);
  const isMe = userId === auth.currentUser?.uid;

  useEffect(() => {
    let alive = true;
    (async () => {
      const [snap, g, cfg, fr, t] = await Promise.all([
        getUserSnap(userId).catch(() => null),
        getGamificationOf(userId),
        getMissionsConfig(),
        getFriends().catch(() => []),
        getEnabledTypes(),
      ]);
      if (!alive) return;
      setData(snap?.exists?.() ? snap.data() : {});
      setGam(g);
      setIsFriend(fr.some((f) => f.id === userId));
      setTypes(t);
      const done = new Set(g?.completed || []);
      setMissions((cfg?.missions || []).filter((m) => done.has(m.id)));
    })();
    return () => { alive = false; };
  }, [userId]);

  if (!data) return <View style={styles.center}><ActivityIndicator color={C.accent} /></View>;

  const name = String(data.displayName || data.username || data.name || tr("Usuario")).split('@')[0];
  const full = !data.isPublicProfile;
  let done = 0; let rated = 0;
  const favs = [];
  if (full) {
    for (const [type, field] of Object.entries(FIELD_BY_TYPE)) {
      for (const it of data[field] || []) {
        if (!it) continue;
        if (it.status === DONE_STATUS[type]) done++;
        if (Number(it.userRating) > 0) { rated++; favs.push({ type, it }); }
      }
    }
    favs.sort((a, b) => Number(b.it.userRating) - Number(a.it.userRating));
  }
  const activity = full ? buildActivity([{ id: userId, name, photo: data.photoURL, data }], types, 12).filter((a) => a.kind !== 'mission') : [];
  const level = gam?.level || 1;
  const points = gam?.points || 0;

  const addFriend = async () => {
    setBusy(true);
    try {
      const r = await sendFriendRequest(userId);
      Alert.alert(r === 'sent' ? tr("Solicitud enviada") : r === 'pending' ? tr("Ya se la enviaste") : tr("¡Ya sois amigos!"));
    } catch (e) {
      Alert.alert(tr("No se pudo enviar"));
    }
    setBusy(false);
  };

  const confirmRemove = () => {
    Alert.alert(tr("¿Quitar a {0} de tus amigos?", [name]), tr("Dejaréis de ver vuestra actividad."), [
      { text: tr("Cancelar"), style: 'cancel' },
      { text: tr("Quitar"), style: 'destructive', onPress: async () => { await removeFriend(userId); navigation.goBack(); } },
    ]);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 + insets.bottom }}>
      <View style={[styles.top, { paddingTop: insets.top + 6 }]}>
        <TouchableOpacity style={styles.roundBtn} onPress={() => navigation.goBack()}>
          <MaterialIcons name="arrow-back" size={22} color={C.text} />
        </TouchableOpacity>
        {isFriend && !isMe ? (
          <TouchableOpacity style={styles.roundBtn} onPress={confirmRemove}>
            <MaterialIcons name="person-remove" size={20} color={C.muted} />
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={styles.header}>
        <Avatar name={name} photo={data.photoURL} size={84} />
        <Text style={styles.name}>{name}</Text>
        <Text style={styles.sub}>{tr("Nivel {0} · {1}", [level, levelTitle(level)])}</Text>
        {!isFriend && !isMe ? (
          <TouchableOpacity style={styles.addBtn} onPress={addFriend} disabled={busy}>
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.addText}>{tr("Añadir amigo")}</Text>}
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={styles.statsRow}>
        {[[done || data.publicStats?.movies || 0, 'terminados'], [rated, 'notas'], [points, 'puntos'], [(gam?.badges || []).length, 'insignias']].map(([n, l]) => (
          <View key={l} style={styles.stat}>
            <Text style={styles.statNum}>{Number(n).toLocaleString(locale())}</Text>
            <Text style={styles.statLabel}>{l}</Text>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={styles.levelBadge}><Text style={styles.levelNum}>{level}</Text></View>
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.cardTitle}>{tr("Nivel {0} · {1}", [level, levelTitle(level)])}</Text>
            <ProgressBar value={points - levelStart(level)} max={levelStart(level + 1) - levelStart(level)} color={C.gold} height={6} />
          </View>
        </View>
        {(gam?.badges || []).length ? (
          <View style={styles.badges}>
            {gam.badges.map((b) => (
              <View key={b.id} style={[styles.badge, { backgroundColor: `${b.color || C.gold}33` }]}>
                <MaterialIcons name={b.icon || 'military-tech'} size={14} color={b.color || C.gold} />
                <Text style={styles.badgeText}>{loc(b, 'name')}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>

      {missions.length ? (
        <>
          <SectionHeader title={tr("Misiones completadas")} />
          <View style={[styles.card, { marginTop: 0 }]}>
            {missions.map((m) => (
              <View key={m.id} style={styles.missionRow}>
                <MaterialIcons name={m.icon || 'flag'} size={20} color={m.badge?.color || C.gold} />
                <Text style={styles.missionTitle} numberOfLines={1}>{loc(m, 'title')}</Text>
                <Text style={styles.points}>+{m.points}</Text>
              </View>
            ))}
          </View>
        </>
      ) : null}

      {favs.length ? (
        <>
          <SectionHeader title={tr("Favoritos")} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
            {favs.slice(0, 10).map(({ type, it }) => (
              <TouchableOpacity key={`${type}-${it.id}`} style={{ marginRight: 10 }} onPress={() => openItem(navigation, type, it)}>
                <Poster uri={imageOfItem(it, 'w185')} type={type} width={84} height={122} radius={10} />
                <StarsView value={Number(it.userRating)} size={13} style={{ marginTop: 4 }} />
              </TouchableOpacity>
            ))}
          </ScrollView>
        </>
      ) : null}

      {activity.length ? (
        <>
          <SectionHeader title={tr("Lo último")} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
            {activity.map((a) => (
              <View key={a.aid} style={{ marginRight: 12 }}>
                <ActivityPosterCard a={a} width={120} onPress={() => openItem(navigation, a.type, a.item)} />
              </View>
            ))}
          </ScrollView>
        </>
      ) : null}

      {!full && !isMe ? (
        <Text style={styles.note}>
          {isFriend ? tr("Cuando {0} también te agregue, verás sus listas y su actividad.", [name]) : tr("Añade a {0} para ver sus listas y su actividad.", [name])}
        </Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  center: { flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  top: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 12 },
  roundBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' },
  header: { alignItems: 'center', marginTop: 4 },
  name: { color: C.text, fontSize: 26, fontWeight: '800', marginTop: 10 },
  sub: { color: C.gold, fontWeight: '700', marginTop: 2 },
  addBtn: { backgroundColor: C.accent, borderRadius: 18, paddingHorizontal: 22, height: 38, justifyContent: 'center', marginTop: 12 },
  addText: { color: '#fff', fontWeight: '800' },
  statsRow: { flexDirection: 'row', marginHorizontal: 16, marginTop: 18, backgroundColor: C.surface, borderRadius: 16, paddingVertical: 14 },
  stat: { flex: 1, alignItems: 'center' },
  statNum: { color: C.text, fontSize: 19, fontWeight: '800' },
  statLabel: { color: C.muted, fontSize: 12, marginTop: 2 },
  card: { backgroundColor: C.surface, borderRadius: 16, marginHorizontal: 16, marginTop: 12, padding: 14 },
  levelBadge: { width: 46, height: 46, borderRadius: 23, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center' },
  levelNum: { color: '#1A1A1E', fontSize: 20, fontWeight: '900' },
  cardTitle: { color: C.text, fontWeight: '800', marginBottom: 6 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 12 },
  badge: { flexDirection: 'row', alignItems: 'center', height: 28, borderRadius: 14, paddingHorizontal: 10, marginRight: 6, marginBottom: 6 },
  badgeText: { color: C.text, fontSize: 12, marginLeft: 4, fontWeight: '600' },
  missionRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  missionTitle: { color: C.text, flex: 1, marginLeft: 10, fontWeight: '600' },
  points: { color: C.gold, fontWeight: '800' },
  note: { color: C.muted, textAlign: 'center', marginTop: 24, marginHorizontal: 30, lineHeight: 20 },
});
