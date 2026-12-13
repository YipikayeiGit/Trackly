import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Image, StyleSheet, ActivityIndicator } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { C, imageUrl } from '../../config/theme';
import { getPublicLists, getFollowedLists, getMyLocalData, getCommunity } from '../../services/discoverService';
import { Chips } from '../../components/nuevo/UI';
import { completedOf, normTitle } from '../../shared/missionsEngine';
import { ProgressBar } from './MissionsScreen';
import { tr, loc } from '../../i18n/tr';

// Cuántos elementos de cada lista he terminado ya
export const listProgress = (list, mine) => {
  const done = new Set();
  for (const x of completedOf(mine, list.type)) { done.add(x.id); if (list.type === 'book' && x.n) done.add(`t:${x.n}`); }
  const isDone = (i) => done.has(String(i.id)) || (list.type === 'book' && done.has(`t:${normTitle(i.title)}`));
  const seen = (list.items || []).filter(isDone).length;
  return { seen, total: (list.items || []).length, done, isDone };
};

export default function PublicListsScreen({ navigation }) {
  const [lists, setLists] = useState(null);
  const [followed, setFollowed] = useState([]);
  const [mine, setMine] = useState({});
  const [followers, setFollowers] = useState({});
  const [cat, setCat] = useState('all');

  useFocusEffect(useCallback(() => {
    let alive = true;
    Promise.all([getPublicLists(), getFollowedLists(), getMyLocalData(), getCommunity().catch(() => ({}))]).then(([l, f, m, com]) => {
      if (!alive) return;
      setFollowers(com?.listFollowers || {});
      setLists(Object.values(l || {}));
      setFollowed(f);
      setMine(m);
    }).catch(() => alive && setLists([]));
    return () => { alive = false; };
  }, []));

  if (!lists) return <View style={styles.center}><ActivityIndicator color={C.accent} /></View>;
  if (!lists.length) {
    return (
      <View style={styles.center}>
        <MaterialIcons name="playlist-play" size={44} color={C.faint} />
        <Text style={styles.empty}>{tr("Las listas públicas se están preparando. Vuelve en un rato.")}</Text>
      </View>
    );
  }

  const featured = lists.find((l) => l.featured) || lists[0];
  const cats = [...new Set(lists.map((l) => l.category).filter(Boolean))];
  const catLabel = (c) => loc(lists.find((l) => l.category === c), 'category') || c;
  const people = () => '';
  const mineFirst = [...lists].filter((l) => cat === 'all' || l.category === cat).sort((a, b) => (followed.includes(b.id) ? 1 : 0) - (followed.includes(a.id) ? 1 : 0));
  const covers = (l, n) => (l.items || []).slice(0, n).map((i) => imageUrl(i.image, 'w185')).filter(Boolean);

  const open = (l) => navigation.navigate('PublicList', { listId: l.id });

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, paddingBottom: 90 }}>
      <Chips items={[{ id: 'all', label: tr("Destacadas") }, ...cats.map((c) => ({ id: c, label: catLabel(c) }))]} value={cat} onChange={setCat} style={{ marginHorizontal: -16, marginBottom: 14 }} />
      {cat === 'all' ? (
      <TouchableOpacity style={[styles.featured, { borderColor: featured.color || C.accent }]} activeOpacity={0.85} onPress={() => open(featured)}>
        <View style={styles.featuredCovers}>
          {covers(featured, 5).map((u, i) => (
            <Image key={i} source={{ uri: u }} style={[styles.featuredCover, { marginLeft: i ? -26 : 0, zIndex: 10 - i }]} />
          ))}
        </View>
        <Text style={styles.featuredLabel}>{tr(
            "DESTACADA{0}",
            [featured.category ? ` · ${loc(featured, 'category').toUpperCase()}` : '']
          )}</Text>
        <Text style={styles.featuredTitle}>{loc(featured, 'title')}</Text>
        <Text style={styles.desc}>{(featured.items || []).length} {featured.type === 'tv' ? 'series' : tr("películas")}{people(featured)}</Text>
        {(() => {
          const p = listProgress(featured, mine);
          return (
            <View style={styles.progressRow}>
              <View style={{ flex: 1 }}><ProgressBar value={p.seen} max={p.total} color={featured.color || C.accent} /></View>
              <Text style={styles.count}>{tr("Has visto {0} de {1}", [p.seen, p.total])}</Text>
            </View>
          );
        })()}
      </TouchableOpacity>
      ) : null}

      <Text style={styles.section}>{cat === 'all' ? tr("Todas las listas") : cat}</Text>
      {mineFirst.map((l) => {
        const p = listProgress(l, mine);
        const isFollowed = followed.includes(l.id);
        return (
          <TouchableOpacity key={l.id} style={styles.row} activeOpacity={0.85} onPress={() => open(l)}>
            <View style={styles.rowCovers}>
              {covers(l, 3).map((u, i) => (
                <Image key={i} source={{ uri: u }} style={[styles.rowCover, { marginLeft: i ? -30 : 0, zIndex: 5 - i }]} />
              ))}
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={styles.rowTitle} numberOfLines={1}>{loc(l, 'title')}</Text>
                {isFollowed ? <MaterialIcons name="bookmark" size={16} color={C.accent} style={{ marginLeft: 4 }} /> : null}
              </View>
              <Text style={styles.rowMeta}>{l.category ? `${loc(l, 'category')} · ` : ''}{p.total} {l.type === 'tv' ? 'series' : tr("películas")}{people(l)}</Text>
              <Text style={styles.rowSeen}>{tr("Has visto {0}/{1}", [p.seen, p.total])}</Text>
              <View style={{ marginTop: 6 }}><ProgressBar value={p.seen} max={p.total} color={l.color || C.accent} height={4} /></View>
            </View>
          </TouchableOpacity>
        );
      })}
      <Text style={styles.foot}>{tr("Datos y carteles de TMDB.")}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  center: { flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', padding: 30 },
  empty: { color: C.muted, textAlign: 'center', marginTop: 10 },
  featured: { backgroundColor: C.surface, borderRadius: 16, padding: 16, borderWidth: 1 },
  featuredCovers: { flexDirection: 'row', marginBottom: 12 },
  featuredCover: { width: 70, height: 104, borderRadius: 8, borderWidth: 2, borderColor: C.surface },
  featuredLabel: { color: C.accent, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  featuredTitle: { color: C.text, fontSize: 20, fontWeight: '800', marginTop: 2 },
  desc: { color: C.muted, marginTop: 4, lineHeight: 19 },
  progressRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },
  count: { color: C.muted, fontSize: 12, marginLeft: 10 },
  section: { color: C.text, fontSize: 17, fontWeight: '700', marginTop: 22, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 14, padding: 10, marginTop: 10 },
  rowCovers: { flexDirection: 'row', width: 100 },
  rowCover: { width: 46, height: 68, borderRadius: 6, borderWidth: 2, borderColor: C.surface },
  rowTitle: { color: C.text, fontWeight: '700', fontSize: 15, flexShrink: 1 },
  rowMeta: { color: C.muted, fontSize: 12, marginTop: 2 },
  rowSeen: { color: C.accent, fontSize: 12, fontWeight: '700', marginTop: 2 },
  foot: { color: C.faint, fontSize: 10, textAlign: 'center', marginTop: 20 },
});
