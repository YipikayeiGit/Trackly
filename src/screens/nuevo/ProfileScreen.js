import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { auth } from '../../config/firebase';
import { C, TYPE_META, imageOfItem, openItem } from '../../config/theme';
import { getMyGamification, clearDiscoverCache, getMyLocalData, getFollowedLists } from '../../services/discoverService';
import { getFriends, myDisplayName, getEnabledTypes } from '../../services/socialService';
import { FIELD_BY_TYPE, DONE_STATUS } from '../../shared/missionsEngine';
import customListsService from '../../services/customListsService';
import Avatar from '../../components/social/Avatar';
import RecommendationsStrip from '../../components/social/RecommendationsStrip';
import { SectionHeader, Poster } from '../../components/nuevo/UI';
import { ProgressBar } from './MissionsScreen';

const LEVEL_TITLES = ['Recién llegado', 'Curioso', 'Aficionado', 'Espectador habitual', 'Entusiasta', 'Devorador', 'Cinéfilo', 'Experto', 'Erudito', 'Leyenda'];
export const levelTitle = (n) => LEVEL_TITLES[Math.min(LEVEL_TITLES.length - 1, Math.max(0, n - 1))];
const fmt = (n) => Number(n || 0).toLocaleString('es-ES');

// Compatibilidad: cuánto se parecen vuestras notas en lo que tenéis en común
const compatibility = (mine, friendData, types) => {
  let common = 0;
  const perType = {};
  const diffs = [];
  for (const type of types) {
    const theirs = new Map((friendData?.[FIELD_BY_TYPE[type]] || []).filter((x) => x && x.status !== 'Watchlist').map((x) => [String(x.id), x]));
    for (const it of mine[FIELD_BY_TYPE[type]] || []) {
      if (!it || it.status === 'Watchlist') continue;
      const other = theirs.get(String(it.id));
      if (!other) continue;
      common++;
      perType[type] = (perType[type] || 0) + 1;
      const a = Number(it.userRating);
      const b = Number(other.userRating);
      if (a > 0 && b > 0) diffs.push(Math.abs(a - b));
    }
  }
  if (!common) return null;
  const topType = Object.entries(perType).sort((x, y) => y[1] - x[1])[0][0];
  const pct = diffs.length >= 2
    ? Math.max(5, Math.round(100 - (diffs.reduce((s, x) => s + x, 0) / diffs.length) * 12))
    : null;
  const label = TYPE_META[topType].plural.toLowerCase();
  const note = diffs.length >= 2
    ? `${common} en común · ${diffs.length} con nota de los dos`
    : `${perType[topType]} ${perType[topType] === 1 ? label.replace(/s$/, '') : label} en común`;
  return { pct, note, common };
};

export default function ProfileScreen({ navigation }) {
  const [g, setG] = useState(null);
  const [name, setName] = useState('');
  const [stats, setStats] = useState({ done: 0, doing: 0, rated: 0, lists: 0 });
  const [favs, setFavs] = useState([]);
  const [friends, setFriends] = useState([]);
  const [compat, setCompat] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const user = auth.currentUser;
  const isGuest = !user || user.isAnonymous;
  const since = user?.metadata?.creationTime ? new Date(user.metadata.creationTime).getFullYear() : null;

  const load = useCallback(async () => {
    try {
      const [gam, mine, types, followed, custom] = await Promise.all([
        getMyGamification(), getMyLocalData(), getEnabledTypes(), getFollowedLists(), customListsService.getLists().catch(() => []),
      ]);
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
        const fr = await getFriends();
        setFriends(fr);
        setCompat(fr.map((f) => ({ f, c: compatibility(mine, f.data, types) }))
          .filter((x) => x.c)
          .sort((a, b) => (b.c.pct ?? b.c.common) - (a.c.pct ?? a.c.common))
          .slice(0, 5));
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

  const displayName = isGuest ? 'Invitado' : name || user?.displayName || 'Usuario';

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.accent} colors={[C.accent]} onRefresh={() => { setRefreshing(true); clearDiscoverCache(); load(); }} />}
      >
        <View style={styles.header}>
          <Avatar name={displayName} photo={user?.photoURL} size={68} />
          <View style={{ flex: 1, marginLeft: 14 }}>
            <Text style={styles.name} numberOfLines={1}>{displayName}</Text>
            <Text style={styles.sub}>
              {isGuest ? 'Sin cuenta' : `${friends.length} ${friends.length === 1 ? 'amigo' : 'amigos'}`}{since ? ` · en Trackly desde ${since}` : ''}
            </Text>
          </View>
          <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.navigate('Settings')}>
            <MaterialIcons name="settings" size={22} color={C.text} />
          </TouchableOpacity>
        </View>

        {isGuest ? (
          <TouchableOpacity style={styles.cta} onPress={() => navigation.navigate('Register', { isLinkingAnonymous: true })}>
            <Text style={styles.ctaText}>Crear cuenta para no perder tus listas</Text>
          </TouchableOpacity>
        ) : null}

        <View style={styles.statsRow}>
          {[[stats.done, 'terminados'], [stats.doing, 'en curso'], [stats.rated, 'notas'], [stats.lists, 'listas']].map(([n, l]) => (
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
                <Text style={styles.levelTitle}>Nivel {g.level} · {levelTitle(g.level)}</Text>
                <Text style={styles.levelPoints}>{fmt(g.points)} puntos · {fmt(g.nextLevelAt - g.points)} para el nivel {g.level + 1}</Text>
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
                    <Text style={styles.badgeText}>{b.name}</Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.noBadges}>Completa misiones para ganar insignias →</Text>
            )}
          </TouchableOpacity>
        ) : null}

        {favs.length ? (
          <>
            <SectionHeader title="Favoritos" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
              {favs.map(({ type, it }) => (
                <TouchableOpacity key={`${type}-${it.id}`} style={{ marginRight: 10 }} onPress={() => openItem(navigation, type, it)} activeOpacity={0.85}>
                  <Poster uri={imageOfItem(it, 'w185')} type={type} width={76} height={108} radius={10} />
                  <Text style={styles.favRating}>★ {it.userRating}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </>
        ) : null}

        {compat.length ? (
          <>
            <SectionHeader title="Compatibilidad con tus amigos" />
            <View style={styles.card}>
              {compat.map(({ f, c }, i) => (
                <TouchableOpacity key={f.id} style={[styles.compatRow, i > 0 && styles.border]} onPress={() => navigation.navigate('UserProfile', { userId: f.id })} activeOpacity={0.85}>
                  <Avatar name={f.name} photo={f.photo} size={40} />
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={styles.compatName}>{f.name}</Text>
                      {c.pct !== null ? <Text style={styles.compatPct}>{c.pct}%</Text> : null}
                    </View>
                    {c.pct !== null ? <View style={{ marginVertical: 5 }}><ProgressBar value={c.pct} max={100} color={C.accent} height={5} /></View> : null}
                    <Text style={styles.compatNote}>{c.note}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          </>
        ) : null}

        {!isGuest ? <RecommendationsStrip navigation={navigation} title="Recomendaciones recibidas" /> : null}

        <View style={[styles.card, { marginTop: 22, paddingVertical: 0 }]}>
          <MenuRow icon="flag" label="Misiones" onPress={() => navigation.navigate('Missions')} color={C.gold} />
          <MenuRow icon="explore" label="Explorar listas" onPress={() => navigation.navigate('PublicLists')} />
          {!isGuest ? <MenuRow icon="people" label="Amigos y solicitudes" onPress={() => navigation.navigate('Social')} /> : null}
          <MenuRow icon="settings" label="Ajustes" onPress={() => navigation.navigate('Settings')} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16 },
  name: { color: C.text, fontSize: 24, fontWeight: '800' },
  sub: { color: C.muted, marginTop: 2, fontSize: 13 },
  iconBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' },
  cta: { backgroundColor: C.accent, marginHorizontal: 16, borderRadius: 12, paddingVertical: 12, alignItems: 'center', marginBottom: 10 },
  ctaText: { color: '#fff', fontWeight: '700' },
  statsRow: { flexDirection: 'row', marginHorizontal: 16, backgroundColor: C.surface, borderRadius: 16, paddingVertical: 14 },
  stat: { flex: 1, alignItems: 'center' },
  statNum: { color: C.text, fontSize: 20, fontWeight: '800' },
  statLabel: { color: C.muted, fontSize: 12, marginTop: 2 },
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
  compatRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  border: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  compatName: { color: C.text, fontWeight: '700', fontSize: 15 },
  compatPct: { color: C.accent, fontWeight: '800' },
  compatNote: { color: C.muted, fontSize: 12 },
  menuRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 15, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  menuLabel: { color: C.text, fontSize: 15, fontWeight: '600', flex: 1, marginLeft: 14 },
});
