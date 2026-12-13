import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, Image, StyleSheet, RefreshControl, ActivityIndicator, ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { useNavigation } from '@react-navigation/native';
import { C, TYPE_META, relativeTime } from '../../config/theme';
import { getEnabledTypes } from '../../services/socialService';
import { getNewsFor } from '../../services/discoverService';
import { tr } from '../../i18n/tr';

// La noticia se lee dentro de Trackly (con la mini ficha de lo que se habla)
export const openNews = (n, navigation) => {
  if (!n?.link) return;
  if (navigation) navigation.navigate('NewsReader', { news: n });
  else WebBrowser.openBrowserAsync(n.link, { toolbarColor: '#0F0F11', controlsColor: '#E5533D' }).catch(() => {});
};

const CAT_COLOR = { movie: '#7FB8E6', tv: '#D9A3E6', game: '#9AD1A0', book: '#F2C14E' };
const CAT_LABEL = { movie: 'CINE', tv: 'SERIES', game: 'JUEGOS', book: 'LIBROS' };

function Featured({ n }) {
  const navigation = useNavigation();
  return (
    <TouchableOpacity style={styles.featured} activeOpacity={0.9} onPress={() => openNews(n, navigation)}>
      {n.image ? <Image source={{ uri: n.image }} style={styles.featuredImg} /> : null}
      <View style={{ padding: 14 }}>
        <Text style={[styles.tag, { color: n.matched ? C.accent : CAT_COLOR[n.category] }]}>
          {n.matched ? tr("PARA TI · {0}", [CAT_LABEL[n.category]]) : CAT_LABEL[n.category]}
        </Text>
        <Text style={styles.featuredTitle} numberOfLines={3}>{n.title}</Text>
        <Text style={styles.meta}>
          {n.source} · {relativeTime(n.date)}{n.matched ? <Text>{tr(" · En tu biblioteca: ")}<Text style={{ color: C.accent }}>{n.matched}</Text></Text> : null}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

export function NewsCard({ n, compact = false }) {
  const navigation = useNavigation();
  const meta = TYPE_META[n.category] || TYPE_META.movie;
  return (
    <TouchableOpacity style={[styles.card, compact && styles.cardCompact]} activeOpacity={0.85} onPress={() => openNews(n, navigation)}>
      {n.image ? <Image source={{ uri: n.image }} style={compact ? styles.thumbCompact : styles.thumb} /> : (
        <View style={[compact ? styles.thumbCompact : styles.thumb, styles.noImg]}>
          <MaterialIcons name={meta.icon} size={26} color={C.faint} />
        </View>
      )}
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={[styles.tag, { color: n.matched ? C.accent : CAT_COLOR[n.category] }]} numberOfLines={1}>
          {n.matched ? tr("EN TU BIBLIOTECA: {0}", [String(n.matched).toUpperCase()]) : CAT_LABEL[n.category]}
        </Text>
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

  const data = useMemo(() => {
    if (filter === 'all') return news;
    if (filter === 'foryou') {
      // Primero lo relacionado con lo tuyo; después lo más reciente
      const mine = news.filter((n) => n.matched);
      return [...mine, ...news.filter((n) => !n.matched)];
    }
    return news.filter((n) => n.category === filter);
  }, [news, filter]);

  const CHIP = { movie: tr("Cine"), tv: tr("Series"), game: tr("Juegos"), book: tr("Libros") };
  const chips = [
    { id: 'foryou', label: tr("Para ti") },
    ...types.map((t) => ({ id: t, label: CHIP[t] })),
  ];

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Text style={styles.screenTitle}>{tr("Noticias")}</Text>
      <View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {chips.map((c) => (
            <TouchableOpacity key={c.id} style={[styles.chip, filter === c.id && styles.chipOn]} onPress={() => setFilter(c.id)}>
              <Text style={[styles.chipText, filter === c.id && styles.chipTextOn]}>{c.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
      <FlatList
        data={data}
        keyExtractor={(n, i) => `${n.link}-${i}`}
        renderItem={({ item, index }) => (index === 0 ? <Featured n={item} /> : <NewsCard n={item} />)}
        contentContainerStyle={{ paddingBottom: 30 }}
        ListEmptyComponent={loading ? <ActivityIndicator color={C.accent} style={{ marginTop: 40 }} /> : (
          <Text style={styles.empty}>{tr(
            "No hay noticias ahora mismo. Desliza hacia abajo para volver a intentarlo."
          )}</Text>
        )}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={C.accent} colors={[C.accent]} onRefresh={() => { setRefreshing(true); load(true); }} />}
      />
      <Text style={styles.credit}>{tr("Titulares de medios en español. Cada noticia se abre en su web.")}</Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  screenTitle: { color: C.text, fontSize: 28, fontWeight: '800', paddingHorizontal: 16, paddingTop: 8 },
  featured: { backgroundColor: C.surface, borderRadius: 18, marginHorizontal: 16, marginTop: 6, overflow: 'hidden' },
  featuredImg: { width: '100%', height: 180, backgroundColor: C.surface2 },
  featuredTitle: { color: C.text, fontSize: 19, fontWeight: '800', marginTop: 4, lineHeight: 24 },
  tag: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5, marginBottom: 3 },
  chips: { paddingHorizontal: 16, paddingVertical: 10 },
  chip: { backgroundColor: C.surface, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 7, marginRight: 8 },
  chipOn: { backgroundColor: C.text },
  chipText: { color: '#D8D3C8', fontWeight: '600' },
  chipTextOn: { color: C.bg },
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
