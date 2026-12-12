import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { auth } from '../../config/firebase';
import { C, TYPE_META } from '../../config/theme';
import { getMyGamification, clearDiscoverCache, getMyLocalData } from '../../services/discoverService';
import { getFriends, getInbox, myDisplayName } from '../../services/socialService';
import { completedOf } from '../../shared/missionsEngine';
import Avatar from '../../components/social/Avatar';
import RecommendationsStrip from '../../components/social/RecommendationsStrip';
import { ProgressBar } from './MissionsScreen';

export default function ProfileScreen({ navigation }) {
  const [g, setG] = useState(null);
  const [name, setName] = useState('');
  const [stats, setStats] = useState({});
  const [friends, setFriends] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const user = auth.currentUser;
  const isGuest = !user || user.isAnonymous;

  const load = useCallback(async () => {
    try {
      const [gam, mine] = await Promise.all([getMyGamification(), getMyLocalData()]);
      setG(gam);
      const s = {};
      for (const t of Object.keys(TYPE_META)) s[t] = completedOf(mine, t).length;
      setStats(s);
      if (!isGuest) {
        setName(await myDisplayName());
        setFriends((await getFriends()).length);
        getInbox().catch(() => {});
      }
    } finally {
      setRefreshing(false);
    }
  }, [isGuest]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const MenuRow = ({ icon, label, sub, onPress, color = C.text }) => (
    <TouchableOpacity style={styles.menuRow} onPress={onPress} activeOpacity={0.8}>
      <MaterialIcons name={icon} size={22} color={color} />
      <View style={{ flex: 1, marginLeft: 14 }}>
        <Text style={styles.menuLabel}>{label}</Text>
        {sub ? <Text style={styles.menuSub}>{sub}</Text> : null}
      </View>
      <MaterialIcons name="chevron-right" size={22} color={C.faint} />
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.accent} colors={[C.accent]} onRefresh={() => { setRefreshing(true); clearDiscoverCache(); load(); }} />}
      >
        <View style={styles.header}>
          <Avatar name={isGuest ? 'Invitado' : name} photo={user?.photoURL} size={64} />
          <View style={{ flex: 1, marginLeft: 14 }}>
            <Text style={styles.name}>{isGuest ? 'Invitado' : name || 'Usuario'}</Text>
            <Text style={styles.sub}>{isGuest ? 'Crea una cuenta para no perder tus listas' : `${friends} ${friends === 1 ? 'amigo' : 'amigos'}`}</Text>
          </View>
        </View>

        {isGuest ? (
          <TouchableOpacity style={styles.cta} onPress={() => navigation.navigate('Register', { isLinkingAnonymous: true })}>
            <Text style={styles.ctaText}>Crear cuenta</Text>
          </TouchableOpacity>
        ) : null}

        <View style={styles.statsRow}>
          {Object.entries(TYPE_META).map(([t, m]) => (
            <View key={t} style={styles.stat}>
              <MaterialIcons name={m.icon} size={18} color={m.color} />
              <Text style={styles.statNum}>{stats[t] ?? 0}</Text>
              <Text style={styles.statLabel}>{m.plural}</Text>
            </View>
          ))}
        </View>

        {g ? (
          <TouchableOpacity style={styles.levelCard} activeOpacity={0.85} onPress={() => navigation.navigate('Missions')}>
            <View style={styles.levelTop}>
              <View style={styles.levelBadge}><Text style={styles.levelNum}>{g.level}</Text></View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.levelTitle}>Nivel {g.level}</Text>
                <Text style={styles.levelPoints}>{g.points} puntos · {g.completedCount} misiones completadas</Text>
              </View>
              <MaterialIcons name="chevron-right" size={24} color={C.faint} />
            </View>
            <View style={{ marginTop: 10 }}>
              <ProgressBar value={g.points - g.levelStart} max={g.nextLevelAt - g.levelStart} color={C.gold} height={8} />
            </View>
            <Text style={styles.levelNext}>{g.nextLevelAt - g.points} puntos para el nivel {g.level + 1}</Text>
            {g.badges.length ? (
              <View style={styles.badges}>
                {g.badges.map((b) => (
                  <View key={`${b.id}-${b.from}`} style={[styles.badge, { borderColor: b.color || C.gold }]}>
                    <MaterialIcons name={b.icon || 'military-tech'} size={16} color={b.color || C.gold} />
                    <Text style={styles.badgeText}>{b.name}</Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.noBadges}>Completa misiones para ganar insignias.</Text>
            )}
          </TouchableOpacity>
        ) : null}

        {!isGuest ? <RecommendationsStrip navigation={navigation} title="Recomendaciones recibidas" /> : null}

        <View style={styles.menu}>
          <MenuRow icon="flag" label="Misiones" sub="Temporada, retos para siempre y puntos" onPress={() => navigation.navigate('Missions')} color={C.gold} />
          <MenuRow icon="playlist-play" label="Explorar listas" sub="Las 100 mejor valoradas, Óscar, directores…" onPress={() => navigation.navigate('PublicLists')} />
          <MenuRow icon="bookmarks" label="Mis listas personalizadas" onPress={() => navigation.navigate('MyCustomLists')} />
          {!isGuest ? <MenuRow icon="people" label="Amigos y solicitudes" onPress={() => navigation.navigate('Social')} /> : null}
        </View>
        <Text style={styles.foot}>Los ajustes de la cuenta siguen en el menú ☰ de Inicio.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16 },
  name: { color: C.text, fontSize: 22, fontWeight: '800' },
  sub: { color: C.muted, marginTop: 2 },
  cta: { backgroundColor: C.accent, marginHorizontal: 16, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  ctaText: { color: '#fff', fontWeight: '700' },
  statsRow: { flexDirection: 'row', marginHorizontal: 16, marginTop: 4, backgroundColor: C.surface, borderRadius: 14, paddingVertical: 12 },
  stat: { flex: 1, alignItems: 'center' },
  statNum: { color: C.text, fontSize: 18, fontWeight: '800', marginTop: 4 },
  statLabel: { color: C.muted, fontSize: 11 },
  levelCard: { backgroundColor: C.surface, borderRadius: 16, marginHorizontal: 16, marginTop: 14, padding: 14 },
  levelTop: { flexDirection: 'row', alignItems: 'center' },
  levelBadge: { width: 52, height: 52, borderRadius: 26, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center' },
  levelNum: { color: '#1A1A1E', fontSize: 22, fontWeight: '900' },
  levelTitle: { color: C.text, fontSize: 17, fontWeight: '800' },
  levelPoints: { color: C.muted, fontSize: 12, marginTop: 2 },
  levelNext: { color: C.faint, fontSize: 11, marginTop: 5 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 12 },
  badge: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 14, paddingHorizontal: 8, paddingVertical: 4, marginRight: 6, marginBottom: 6 },
  badgeText: { color: C.text, fontSize: 12, marginLeft: 4, fontWeight: '600' },
  noBadges: { color: C.faint, fontSize: 12, marginTop: 10 },
  menu: { backgroundColor: C.surface, borderRadius: 16, marginHorizontal: 16, marginTop: 16, paddingHorizontal: 14 },
  menuRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  menuLabel: { color: C.text, fontSize: 15, fontWeight: '600' },
  menuSub: { color: C.muted, fontSize: 12, marginTop: 2 },
  foot: { color: C.faint, fontSize: 11, textAlign: 'center', marginTop: 16 },
});
