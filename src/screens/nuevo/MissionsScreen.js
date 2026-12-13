import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator, RefreshControl } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { C } from '../../config/theme';
import { getMyGamification, clearDiscoverCache } from '../../services/discoverService';
import { tr, loc } from '../../i18n/tr';

export const ProgressBar = ({ value, max, color = C.accent, height = 6 }) => (
  <View style={[styles.barBg, { height, borderRadius: height / 2 }]}>
    <View style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%`, height, borderRadius: height / 2, backgroundColor: color }} />
  </View>
);

export function MissionCard({ m, onPress }) {
  const color = m.badge?.color || (m.completed ? C.green : C.accent);
  return (
    <TouchableOpacity style={[styles.mission, m.completed && styles.missionDone]} activeOpacity={0.85} onPress={onPress} disabled={!onPress}>
      <View style={[styles.mIcon, { backgroundColor: `${color}22` }]}>
        <MaterialIcons name={m.completed ? 'check' : (m.icon || 'flag')} size={22} color={m.completed ? C.green : color} />
      </View>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <View style={styles.mHead}>
          <Text style={styles.mTitle} numberOfLines={1}>{loc(m, 'title')}</Text>
          <Text style={styles.points}>+{m.points}</Text>
        </View>
        <Text style={styles.mDesc} numberOfLines={2}>{loc(m, 'description')}</Text>
        {m.badge ? (
          <View style={styles.badgeHint}>
            <MaterialIcons name="military-tech" size={13} color={m.badge.color || C.gold} />
            <Text style={[styles.badgeHintText, { color: m.badge.color || C.gold }]}>{tr("Insignia: {0}", [loc(m.badge, 'name')])}</Text>
          </View>
        ) : null}
        <View style={styles.mProgress}>
          <View style={{ flex: 1 }}><ProgressBar value={m.progress} max={m.target} color={m.completed ? C.green : color} /></View>
          <Text style={styles.mCount}>{m.progress}/{m.target}</Text>
        </View>
      </View>
      {onPress ? <MaterialIcons name="chevron-right" size={22} color={C.faint} /> : null}
    </TouchableOpacity>
  );
}

// Las de temporada ya salen dentro de su tarjeta
const TABS = [
  {
    id: 'permanent',

    get label() {
      return tr("Permanentes");
    }
  },
  {
    id: 'done',

    get label() {
      return tr("Completadas");
    }
  },
];

export default function MissionsScreen({ navigation }) {
  const [g, setG] = useState(null);
  const [tab, setTab] = useState('permanent');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setG(await getMyGamification());
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (loading) return <View style={styles.center}><ActivityIndicator color={C.accent} /></View>;
  if (!g) {
    return (
      <View style={styles.center}>
        <MaterialIcons name="flag" size={44} color={C.faint} />
        <Text style={styles.emptyText}>{tr("Las misiones se están preparando. Vuelve en un rato.")}</Text>
      </View>
    );
  }

  const activeSeasons = g.seasons.filter((s) => s.active);
  let missions;
  if (tab === 'season') missions = g.missions.filter((m) => m.kind === 'season' && m.active);
  else if (tab === 'permanent') missions = g.missions.filter((m) => m.kind === 'permanent' && !m.completed);
  else missions = g.missions.filter((m) => m.completed);
  if (tab === 'permanent') missions.sort((a, b) => (b.progress / (b.target || 1)) - (a.progress / (a.target || 1)));

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: 16, paddingBottom: 90 }}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.accent} colors={[C.accent]} onRefresh={() => { setRefreshing(true); clearDiscoverCache(); load(); }} />}
    >
      <View style={styles.levelRow}>
        <View style={styles.levelBadge}><Text style={styles.levelNum}>{g.level}</Text></View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.levelTitle}>{tr("Nivel {0} · {1} puntos", [g.level, g.points])}</Text>
          <ProgressBar value={g.points - g.levelStart} max={g.nextLevelAt - g.levelStart} color={C.gold} />
          <Text style={styles.levelNext}>{tr("{0} puntos para el nivel {1}", [g.nextLevelAt - g.points, g.level + 1])}</Text>
        </View>
      </View>

      {activeSeasons.map((season) => (() => {
        const own = g.missions.filter((m) => m.season === season.id);
        const pts = own.reduce((n, m) => n + (Number(m.points) || 0), 0) + (Number(season.bonus) || 0);
        return (
          <View key={season.id} style={[styles.season, { borderColor: season.color || C.accent }]}>
            <View style={styles.seasonHead}>
              <Text style={[styles.seasonKicker, { color: season.color || C.accent }]}>{tr(
                  "TEMPORADA · QUEDAN {0} {1}",
                  [season.daysLeft, season.daysLeft === 1 ? tr("DÍA") : tr("DÍAS")]
                )}</Text>
              <Text style={styles.seasonPts}>{tr("+{0} pts", [pts])}</Text>
            </View>
            <Text style={styles.seasonTitle}>{loc(season, 'title')}</Text>
            <Text style={styles.seasonDesc}>{loc(season, 'description')}</Text>
            <View style={styles.mProgress}>
              <View style={{ flex: 1 }}><ProgressBar value={Math.min(season.completedMissions, season.required)} max={season.required} color={season.color || C.accent} height={8} /></View>
              <Text style={styles.mCount}>{Math.min(season.completedMissions, season.required)}/{season.required}</Text>
            </View>
            <Text style={styles.dotsText}>
              {season.done ? tr("¡Insignia conseguida!") : tr(
                "Completa {0} de estas {1} misiones para la insignia{2}:",
                [season.required, own.length, season.badge ? ` «${loc(season.badge, 'name')}»` : '']
              )}
            </Text>
            {/* Las misiones que forman la temporada */}
            {own.map((m) => (
              <TouchableOpacity
                key={m.id}
                style={styles.seasonMission}
                onPress={() => (m.listId ? navigation.navigate('PublicList', { listId: m.listId, missionId: m.id }) : navigation.navigate('MissionItems', { missionId: m.id }))}
                activeOpacity={0.8}
              >
                <MaterialIcons name={m.completed ? 'check-circle' : 'radio-button-unchecked'} size={20} color={m.completed ? C.green : C.faint} />
                <Text style={[styles.seasonMissionTitle, m.completed && { color: C.muted }]} numberOfLines={1}>{loc(m, 'title')}</Text>
                <Text style={styles.seasonMissionCount}>{m.progress}/{m.target}</Text>
                <MaterialIcons name="chevron-right" size={18} color={C.faint} />
              </TouchableOpacity>
            ))}
          </View>
        );
      })())}

      <View style={styles.tabs}>
        {TABS.map((t) => (
          <TouchableOpacity key={t.id} style={[styles.tab, tab === t.id && styles.tabOn]} onPress={() => setTab(t.id)}>
            <Text style={[styles.tabText, tab === t.id && styles.tabTextOn]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {missions.length === 0 ? (
        <Text style={styles.emptyText}>
          {tab === 'done' ? tr("Aún no has completado ninguna misión. ¡A por la primera!") : tab === 'season' ? tr("No hay ninguna temporada activa ahora mismo.") : tr("¡Las has completado todas!")}
        </Text>
      ) : missions.map((m) => (
        <MissionCard
          key={m.id}
          m={m}
          onPress={() => (m.listId ? navigation.navigate('PublicList', { listId: m.listId, missionId: m.id }) : navigation.navigate('MissionItems', { missionId: m.id }))}
        />
      ))}
      <Text style={styles.footnote}>{tr(
        "Cuenta lo que marcas como visto, terminado o leído. En las misiones de temporada solo cuenta lo que termines durante la temporada."
      )}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  center: { flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', padding: 30 },
  barBg: { backgroundColor: C.surface2, overflow: 'hidden', width: '100%' },
  levelRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 14, padding: 14 },
  levelBadge: { width: 48, height: 48, borderRadius: 24, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center' },
  levelNum: { color: '#1A1A1E', fontSize: 20, fontWeight: '900' },
  levelTitle: { color: C.text, fontWeight: '700', fontSize: 15, marginBottom: 6 },
  levelNext: { color: C.faint, fontSize: 11, marginTop: 4 },
  season: { backgroundColor: C.surface, borderRadius: 14, padding: 14, marginTop: 14, borderWidth: 1 },
  seasonHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  seasonKicker: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8, flex: 1 },
  seasonPts: { color: C.gold, fontWeight: '800' },
  seasonMission: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border, marginTop: 4 },
  seasonMissionTitle: { color: C.text, flex: 1, marginLeft: 10, fontWeight: '600' },
  seasonMissionCount: { color: C.muted, fontSize: 12, marginHorizontal: 6 },
  dots: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },
  dot: { width: 22, height: 6, borderRadius: 3, backgroundColor: C.surface2, marginRight: 6 },
  dotsText: { color: C.muted, fontSize: 12, marginTop: 6 },
  seasonTitle: { color: C.text, fontSize: 22, fontWeight: '800', marginTop: 6 },
  seasonDays: { color: C.muted, fontSize: 12 },
  seasonDesc: { color: C.muted, marginTop: 8, lineHeight: 19 },
  seasonReward: { color: C.gold, fontSize: 12, marginTop: 8, fontWeight: '600' },
  tabs: { flexDirection: 'row', backgroundColor: C.surface, borderRadius: 12, padding: 4, marginTop: 16, marginBottom: 6 },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 9, alignItems: 'center' },
  tabOn: { backgroundColor: C.surface2 },
  tabText: { color: C.muted, fontWeight: '600' },
  tabTextOn: { color: C.text },
  mission: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 14, padding: 12, marginTop: 10 },
  missionDone: { opacity: 0.85 },
  mIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  mHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  mTitle: { color: C.text, fontWeight: '700', fontSize: 15, flex: 1, marginRight: 8 },
  points: { color: C.gold, fontWeight: '800' },
  mDesc: { color: C.muted, fontSize: 13, marginTop: 2 },
  badgeHint: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  badgeHintText: { fontSize: 11, fontWeight: '700', marginLeft: 3 },
  mProgress: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  mCount: { color: C.muted, fontSize: 12, marginLeft: 8, minWidth: 40, textAlign: 'right' },
  emptyText: { color: C.muted, textAlign: 'center', marginTop: 20, lineHeight: 20 },
  footnote: { color: C.faint, fontSize: 11, marginTop: 18, lineHeight: 16 },
});
