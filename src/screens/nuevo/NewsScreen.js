import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, Image, StyleSheet, RefreshControl, ActivityIndicator, ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { C, TYPE_META, relativeTime } from '../../config/theme';
import { getEnabledTypes } from '../../services/socialService';
import { getNewsFor } from '../../services/discoverService';

export const openNews = (n) => {
  if (!n?.link) return;
  WebBrowser.openBrowserAsync(n.link, { toolbarColor: '#0F0F11', controlsColor: '#E5533D' }).catch(() => {});
};

export function NewsCard({ n, compact = false }) {
  const meta = TYPE_META[n.category] || TYPE_META.movie;
  return (
    <TouchableOpacity style={[styles.card, compact && styles.cardCompact]} activeOpacity={0.85} onPress={() => openNews(n)}>
      {n.image ? <Image source={{ uri: n.image }} style={compact ? styles.thumbCompact : styles.thumb} /> : (
        <View style={[compact ? styles.thumbCompact : styles.thumb, styles.noImg]}>
          <MaterialIcons name={meta.icon} size={26} color={C.faint} />
        </View>
      )}
      <View style={{ flex: 1, marginLeft: 12 }}>
        {n.matched ? (
          <View style={styles.matchTag}>
            <MaterialIcons name="bookmark" size={11} color={C.accent} />
            <Text style={styles.matchText} numberOfLines={1}>Por {n.matched}</Text>
          </View>
        ) : null}
        <Text style={styles.title} numberOfLines={3}>{n.title}</Text>
        <Text style={styles.meta}>{n.source} · {relativeTime(n.date)}</Text>
      </View>
    </TouchableOpacity>
  );
}

export default function NewsScreen() {
  const [news, setNews] = useState([]);
  const [types, setTypes] = useState([]);
  const [filter, setFilter] = useState('foryou');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (force = false) => {
    try {
      const t = await getEnabledTypes();
      setTypes(t);
      setNews(await getNewsFor(t, force));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(false); }, [load]);

  const matchedCount = news.filter((n) => n.matched).length;
  const data = useMemo(() => {
    if (filter === 'all') return news;
    if (filter === 'foryou') {
      // Primero lo relacionado con lo tuyo; después lo más reciente
      const mine = news.filter((n) => n.matched);
      return [...mine, ...news.filter((n) => !n.matched)];
    }
    return news.filter((n) => n.category === filter);
  }, [news, filter]);

  const chips = [
    { id: 'foryou', label: 'Para ti' },
    { id: 'all', label: 'Todo' },
    ...types.map((t) => ({ id: t, label: TYPE_META[t].plural })),
  ];

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Text style={styles.screenTitle}>Noticias</Text>
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {chips.map((c) => (
            <TouchableOpacity key={c.id} style={[styles.chip, filter === c.id && styles.chipOn]} onPress={() => setFilter(c.id)}>
              <Text style={[styles.chipText, filter === c.id && styles.chipTextOn]}>{c.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
      {filter === 'foryou' && !loading && (
        <Text style={styles.hint}>
          {matchedCount
            ? `${matchedCount} ${matchedCount === 1 ? 'noticia tiene' : 'noticias tienen'} que ver con tus listas.`
            : 'Cuando haya noticias de lo que ves, juegas o lees, saldrán aquí primero.'}
        </Text>
      )}
      <FlatList
        data={data}
        keyExtractor={(n, i) => `${n.link}-${i}`}
        renderItem={({ item }) => <NewsCard n={item} />}
        contentContainerStyle={{ paddingBottom: 30 }}
        ListEmptyComponent={loading ? <ActivityIndicator color={C.accent} style={{ marginTop: 40 }} /> : (
          <Text style={styles.empty}>No hay noticias ahora mismo. Desliza hacia abajo para volver a intentarlo.</Text>
        )}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.accent} colors={[C.accent]} onRefresh={() => { setRefreshing(true); load(true); }} />}
      />
      <Text style={styles.credit}>Titulares de medios en español. Cada noticia se abre en su web.</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  screenTitle: { color: C.text, fontSize: 26, fontWeight: '800', paddingHorizontal: 16, paddingTop: 8 },
  chips: { paddingHorizontal: 16, paddingVertical: 10 },
  chip: { backgroundColor: C.surface, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 7, marginRight: 8 },
  chipOn: { backgroundColor: C.accent },
  chipText: { color: C.muted, fontWeight: '600' },
  chipTextOn: { color: '#fff' },
  hint: { color: C.muted, fontSize: 12, paddingHorizontal: 16, marginBottom: 4 },
  card: { flexDirection: 'row', backgroundColor: C.surface, borderRadius: 14, marginHorizontal: 16, marginTop: 10, padding: 10 },
  cardCompact: { marginHorizontal: 0, marginTop: 8 },
  thumb: { width: 96, height: 72, borderRadius: 8, backgroundColor: C.surface2 },
  thumbCompact: { width: 72, height: 56, borderRadius: 8, backgroundColor: C.surface2 },
  noImg: { alignItems: 'center', justifyContent: 'center' },
  matchTag: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
  matchText: { color: C.accent, fontSize: 11, fontWeight: '700', marginLeft: 3 },
  title: { color: C.text, fontSize: 14, fontWeight: '600', lineHeight: 19 },
  meta: { color: C.faint, fontSize: 11, marginTop: 4 },
  empty: { color: C.muted, textAlign: 'center', marginTop: 40, paddingHorizontal: 30 },
  credit: { color: C.faint, fontSize: 10, textAlign: 'center', paddingVertical: 4 },
});
