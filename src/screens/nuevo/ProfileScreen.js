import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, RefreshControl, Modal, FlatList, Image, useWindowDimensions, Alert } from 'react-native';
import { updateProfile } from 'firebase/auth';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../../config/firebase';
import { syncMyPublicProfile } from '../../services/userDirectory';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from '@react-navigation/native';
import { auth } from '../../config/firebase';
import { C, imageOfItem, openItem } from '../../config/theme';
import { getMyGamification, clearDiscoverCache, getMyLocalData, getFollowedLists } from '../../services/discoverService';
import { getFriends, myDisplayName, invalidateFriends } from '../../services/socialService';
import { FIELD_BY_TYPE, DONE_STATUS } from '../../shared/missionsEngine';
import customListsService from '../../services/customListsService';
import Avatar from '../../components/social/Avatar';
import RecommendationsStrip from '../../components/social/RecommendationsStrip';
import { SectionHeader, Poster, StarsView } from '../../components/nuevo/UI';
import { ProgressBar } from './MissionsScreen';
import { tr, locale, loc } from '../../i18n/tr';

const LEVEL_TITLES = ['Recién llegado', 'Curioso', 'Aficionado', 'Espectador habitual', 'Entusiasta', 'Devorador', 'Cinéfilo', 'Experto', 'Erudito', 'Leyenda'];
export const levelTitle = (n) => tr(LEVEL_TITLES[Math.min(LEVEL_TITLES.length - 1, Math.max(0, n - 1))]);
const fmt = (n) => Number(n || 0).toLocaleString(locale());

export default function ProfileScreen({ navigation }) {
  const [g, setG] = useState(null);
  const [name, setName] = useState('');
  const [stats, setStats] = useState({ done: 0, doing: 0, rated: 0, lists: 0 });
  const [favs, setFavs] = useState([]);
  const [friends, setFriends] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [photo, setPhoto] = useState(null);
  const [picker, setPicker] = useState(false);
  const [posters, setPosters] = useState([]);
  const { width } = useWindowDimensions();
  const user = auth.currentUser;
  const isGuest = !user || user.isAnonymous;
  const since = user?.metadata?.creationTime ? new Date(user.metadata.creationTime).getFullYear() : null;

  const load = useCallback(async () => {
    try {
      const [gam, mine, followed, custom] = await Promise.all([
        getMyGamification(), getMyLocalData(), getFollowedLists(), customListsService.getLists().catch(() => []),
      ]);
      // Carteles de lo que he terminado, para elegir foto de perfil
      const ps = [];
      for (const [type, field] of Object.entries(FIELD_BY_TYPE)) {
        for (const it of mine[field] || []) {
          const u = it && it.status === DONE_STATUS[type] ? imageOfItem(it, 'w342') : null;
          if (u && !ps.includes(u)) ps.push(u);
        }
      }
      setPosters(ps);
      setG(gam);
      let done = 0; let doing = 0; let rated = 0;
      const ratedItems = [];
      for (const [type, field] of Object.entries(FIELD_BY_TYPE)) {
        for (const it of mine[field] || []) {
          if (!it) continue;
          if (it.status === DONE_STATUS[type]) done++;
          else if (it.status && it.status !== 'Watchlist') doing++;
          if (Number(it.userRating) > 0) { rated++; ratedItems.push({ type, it }); }
        }
      }
      setStats({ done, doing, rated, lists: followed.length + (Array.isArray(custom) ? custom.length : 0) });
      setFavs(ratedItems.sort((a, b) => Number(b.it.userRating) - Number(a.it.userRating)).slice(0, 10));
      if (!isGuest) {
        setName(await myDisplayName());
        setPhoto(user?.photoURL || null);
        const fr = await getFriends();
        setFriends(fr);
      }
    } finally {
      setRefreshing(false);
    }
  }, [isGuest]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const MenuRow = ({ icon, label, onPress, color = C.text }) => (
    <TouchableOpacity style={styles.menuRow} onPress={onPress} activeOpacity={0.8}>
      <MaterialIcons name={icon} size={22} color={color} />
      <Text style={styles.menuLabel}>{label}</Text>
      <MaterialIcons name="chevron-right" size={22} color={C.faint} />
    </TouchableOpacity>
  );

  const displayName = isGuest ? tr("Invitado") : name || user?.displayName || tr("Usuario");

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.accent} colors={[C.accent]} onRefresh={() => { setRefreshing(true); clearDiscoverCache(); load(); }} />}
      >
        {/* Rebobinado del año: arriba del todo mientras dure (diciembre y enero) */}
        {!isGuest && (new Date().getMonth() === 11 || new Date().getMonth() === 0) ? (
          <TouchableOpacity activeOpacity={0.9} onPress={() => navigation.navigate('Rewind')} style={styles.rewind}>
            <LinearGradient colors={['#E5533D', '#7A1E4D', '#1A0B2E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
            <MaterialIcons name="replay" size={30} color="#fff" />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.rewindTitle}>{tr('Tu Rebobinado {0}', [2026])}</Text>
              <Text style={styles.rewindSub}>{tr('Tu año en Trackly y todas las novedades de la app')}</Text>
            </View>
            <MaterialIcons name="chevron-right" size={26} color="#fff" />
          </TouchableOpacity>
        ) : null}

        <View style={styles.header}>
          <TouchableOpacity onPress={() => !isGuest && setPicker(true)} activeOpacity={0.85}>
            <Avatar name={displayName} photo={photo || user?.photoURL} size={68} />
            {!isGuest ? <View style={styles.editDot}><MaterialIcons name="edit" size={12} color={C.bg} /></View> : null}
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: 14 }}>
            <Text style={styles.name} numberOfLines={1}>{displayName}</Text>
            <Text style={styles.sub}>
              {isGuest ? tr("Sin cuenta") : `${friends.length} ${friends.length === 1 ? tr('amigo') : tr('amigos')}`}{since ? tr(" · en Trackly desde {0}", [since]) : ''}
            </Text>
          </View>
          <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.navigate('Settings')}>
            <MaterialIcons name="settings" size={22} color={C.text} />
          </TouchableOpacity>
        </View>

        {isGuest ? (
          <TouchableOpacity style={styles.cta} onPress={() => navigation.navigate('Register', { isLinkingAnonymous: true })}>
            <Text style={styles.ctaText}>{tr("Crear cuenta para no perder tus listas")}</Text>
          </TouchableOpacity>
        ) : null}

        <View style={styles.statsRow}>
          {[[stats.done, tr('terminados')], [stats.doing, tr("en curso")], [stats.rated, tr('notas')], [stats.lists, tr('listas')]].map(([n, l]) => (
            <View key={l} style={styles.stat}>
              <Text style={styles.statNum}>{fmt(n)}</Text>
              <Text style={styles.statLabel}>{l}</Text>
            </View>
          ))}
        </View>

        {g ? (
          <TouchableOpacity style={styles.levelCard} activeOpacity={0.85} onPress={() => navigation.navigate('Missions')}>
            <View style={styles.levelTop}>
              <View style={styles.levelBadge}><Text style={styles.levelNum}>{g.level}</Text></View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.levelTitle}>{tr("Nivel {0} · {1}", [g.level, levelTitle(g.level)])}</Text>
                <Text style={styles.levelPoints}>{tr(
                    "{0} puntos · {1} para el nivel {2}",
                    [fmt(g.points), fmt(g.nextLevelAt - g.points), g.level + 1]
                  )}</Text>
              </View>
              <MaterialIcons name="chevron-right" size={24} color={C.faint} />
            </View>
            <View style={{ marginTop: 12 }}>
              <ProgressBar value={g.points - g.levelStart} max={g.nextLevelAt - g.levelStart} color={C.gold} height={8} />
            </View>
            {g.badges.length ? (
              <View style={styles.badges}>
                {g.badges.map((b) => (
                  <View key={`${b.id}-${b.from}`} style={[styles.badge, { backgroundColor: `${b.color || C.gold}33` }]}>
                    <MaterialIcons name={b.icon || 'military-tech'} size={14} color={b.color || C.gold} />
                    <Text style={styles.badgeText}>{loc(b, 'name')}</Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.noBadges}>{tr("Completa misiones para ganar insignias →")}</Text>
            )}
          </TouchableOpacity>
        ) : null}

        {favs.length ? (
          <>
            <SectionHeader title={tr("Favoritos")} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
              {favs.map(({ type, it }) => (
                <TouchableOpacity key={`${type}-${it.id}`} style={{ marginRight: 10 }} onPress={() => openItem(navigation, type, it)} activeOpacity={0.85}>
                  <Poster uri={imageOfItem(it, 'w185')} type={type} width={76} height={108} radius={10} />
                  <StarsView value={Number(it.userRating)} size={12} style={{ marginTop: 4 }} />
                </TouchableOpacity>
              ))}
            </ScrollView>
          </>
        ) : null}

        {g ? (() => {
          const season = g.seasons.find((x) => x.active);
          const active = g.missions
            .filter((m) => !m.completed && (m.kind === 'permanent' || m.active))
            .sort((a, b) => (b.progress / (b.target || 1)) - (a.progress / (a.target || 1)))
            .slice(0, 4);
          return (
            <>
              <SectionHeader title={tr("Misiones")} action={tr("Ver todas")} onAction={() => navigation.navigate('Missions')} />
              {season ? (
                <TouchableOpacity style={[styles.seasonCard, { borderColor: season.color || C.accent }]} onPress={() => navigation.navigate('Missions')} activeOpacity={0.85}>
                  <MaterialIcons name={season.badge?.icon || 'celebration'} size={26} color={season.color || C.accent} />
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={styles.seasonTitle}>{loc(season, 'title')}</Text>
                    <Text style={styles.seasonSub}>{tr("{0}/{1} misiones · quedan {2} días", [
                        Math.min(season.completedMissions, season.required),
                        season.required,
                        season.daysLeft
                      ])}</Text>
                  </View>
                  {season.done ? <MaterialIcons name="verified" size={24} color={C.green} /> : null}
                </TouchableOpacity>
              ) : null}
              <View style={[styles.card, { marginTop: 10 }]}>
                {active.map((m, i) => (
                  <TouchableOpacity key={m.id} style={[styles.missionRow, i > 0 && styles.border]} onPress={() => (m.listId ? navigation.navigate('PublicList', { listId: m.listId, missionId: m.id }) : navigation.navigate('MissionItems', { missionId: m.id }))} activeOpacity={0.85}>
                    <MaterialIcons name={m.icon || 'flag'} size={22} color={m.badge?.color || C.accent} />
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={styles.missionTitle} numberOfLines={1}>{loc(m, 'title')}</Text>
                        <Text style={styles.missionPts}>+{m.points}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
                        <View style={{ flex: 1 }}><ProgressBar value={m.progress} max={m.target} color={m.badge?.color || C.accent} height={5} /></View>
                        <Text style={styles.missionCount}>{m.progress}/{m.target}</Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          );
        })() : null}

        {!isGuest ? <RecommendationsStrip navigation={navigation} title={tr("Recomendaciones recibidas")} /> : null}

        <View style={[styles.card, { marginTop: 22, paddingVertical: 0 }]}>
          <MenuRow icon="flag" label={tr("Misiones")} onPress={() => navigation.navigate('Missions')} color={C.gold} />
          <MenuRow icon="explore" label={tr("Explorar listas")} onPress={() => navigation.navigate('PublicLists')} />
          {!isGuest ? <MenuRow icon="person-add-alt" label={tr("Siguiendo")} onPress={() => navigation.navigate('Following')} /> : null}
          {!isGuest ? <MenuRow icon="people" label={tr("Amigos y solicitudes")} onPress={() => navigation.navigate('Social')} /> : null}
          <MenuRow icon="settings" label={tr("Ajustes")} onPress={() => navigation.navigate('Settings')} />
        </View>
      </ScrollView>
      <Modal visible={picker} animationType="slide" onRequestClose={() => setPicker(false)}>
        <SafeAreaView style={styles.container}>
          <View style={styles.pickHead}>
            <Text style={styles.pickTitle}>{tr("Elige tu foto")}</Text>
            <TouchableOpacity onPress={() => setPicker(false)}><MaterialIcons name="close" size={26} color={C.text} /></TouchableOpacity>
          </View>
          <Text style={styles.pickSub}>{tr("Usa el cartel de algo que hayas visto, jugado o leído.")}</Text>
          <FlatList
            data={posters}
            numColumns={4}
            keyExtractor={(u) => u}
            contentContainerStyle={{ padding: 12 }}
            renderItem={({ item: u }) => (
              <TouchableOpacity
                style={{ width: (width - 24) / 4, padding: 4 }}
                onPress={async () => {
                  try {
                    setPhoto(u);
                    setPicker(false);
                    await updateDoc(doc(db, 'users', user.uid), { photoURL: u });
                    await updateProfile(user, { photoURL: u }).catch(() => {});
                    invalidateFriends();
                    syncMyPublicProfile();
                  } catch (e) {
                    Alert.alert(tr("No se pudo cambiar la foto"));
                  }
                }}
              >
                <Image source={{ uri: u }} style={{ width: '100%', aspectRatio: 2 / 3, borderRadius: 8, backgroundColor: C.surface2 }} />
              </TouchableOpacity>
            )}
            ListEmptyComponent={<Text style={styles.pickSub}>{tr("Marca algo como visto y podrás usar su cartel.")}</Text>}
          />
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16 },
  name: { color: C.text, fontSize: 24, fontWeight: '800' },
  sub: { color: C.muted, marginTop: 2, fontSize: 13 },
  editDot: { position: 'absolute', right: 0, bottom: 0, width: 22, height: 22, borderRadius: 11, backgroundColor: C.text, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.bg },
  pickHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 },
  pickTitle: { color: C.text, fontSize: 22, fontWeight: '800' },
  pickSub: { color: C.muted, paddingHorizontal: 16, marginBottom: 4 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' },
  cta: { backgroundColor: C.accent, marginHorizontal: 16, borderRadius: 12, paddingVertical: 12, alignItems: 'center', marginBottom: 10 },
  ctaText: { color: '#fff', fontWeight: '700' },
  statsRow: { flexDirection: 'row', marginHorizontal: 16, backgroundColor: C.surface, borderRadius: 16, paddingVertical: 14 },
  stat: { flex: 1, alignItems: 'center' },
  statNum: { color: C.text, fontSize: 20, fontWeight: '800' },
  statLabel: { color: C.muted, fontSize: 12, marginTop: 2 },
  rewind: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginTop: 8, marginBottom: 6, borderRadius: 16, overflow: 'hidden', padding: 14 },
  rewindTitle: { color: '#fff', fontWeight: '900', fontSize: 16 },
  rewindSub: { color: 'rgba(255,255,255,0.85)', fontSize: 12, marginTop: 2 },
  yearLine: { color: C.muted, fontSize: 13, fontWeight: '600', marginHorizontal: 16, marginTop: 10, textAlign: 'center' },
  levelCard: { backgroundColor: C.surface, borderRadius: 16, marginHorizontal: 16, marginTop: 12, padding: 14 },
  levelTop: { flexDirection: 'row', alignItems: 'center' },
  levelBadge: { width: 52, height: 52, borderRadius: 26, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center' },
  levelNum: { color: '#1A1A1E', fontSize: 22, fontWeight: '900' },
  levelTitle: { color: C.text, fontSize: 16, fontWeight: '800' },
  levelPoints: { color: C.muted, fontSize: 12, marginTop: 2 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 12 },
  badge: { flexDirection: 'row', alignItems: 'center', height: 28, borderRadius: 14, paddingHorizontal: 10, marginRight: 6, marginBottom: 6 },
  badgeText: { color: C.text, fontSize: 12, marginLeft: 4, fontWeight: '600' },
  noBadges: { color: C.faint, fontSize: 12, marginTop: 10 },
  favRating: { color: C.gold, fontSize: 12, fontWeight: '700', marginTop: 4 },
  card: { backgroundColor: C.surface, borderRadius: 16, marginHorizontal: 16, paddingHorizontal: 14, paddingVertical: 4 },
  seasonCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 16, marginHorizontal: 16, padding: 14, borderWidth: 1 },
  seasonTitle: { color: C.text, fontSize: 16, fontWeight: '800' },
  seasonSub: { color: C.muted, fontSize: 12, marginTop: 2 },
  missionRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  missionTitle: { color: C.text, fontWeight: '700', flex: 1, marginRight: 8 },
  missionPts: { color: C.gold, fontWeight: '800' },
  missionCount: { color: C.muted, fontSize: 12, marginLeft: 8 },
  compatRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  border: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  compatName: { color: C.text, fontWeight: '700', fontSize: 15 },
  compatPct: { color: C.accent, fontWeight: '800' },
  compatNote: { color: C.muted, fontSize: 12 },
  menuRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 15, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  menuLabel: { color: C.text, fontSize: 15, fontWeight: '600', flex: 1, marginLeft: 14 },
});
