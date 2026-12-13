import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Image, StyleSheet, ActivityIndicator, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { C, openItem, normalizeItem } from '../../config/theme';
import { getWorks } from '../../services/catalogService';
import { Chips, TypeTag, StatusBadge } from '../../components/nuevo/UI';
import { useLibraryStatus } from '../../services/libraryStatus';
import { saveItem } from '../../services/storageService';
import FollowBar from '../../components/nuevo/FollowBar';
import { tr } from '../../i18n/tr';

const KIND_LABEL = { company: 'Compañía de videojuegos', studio: 'Estudio', author: 'Autor' };
const WORK_WORD = { company: 'juegos', studio: 'títulos', author: 'libros' };

// Obras de una compañía de juegos (desarrollo y edición), un estudio de cine o un autor
export default function WorksScreen({ navigation, route }) {
  const { kind, id, name } = route.params || {};
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const statusOf = useLibraryStatus();
  const [data, setData] = useState(null);
  const [role, setRole] = useState('all');
  const [sort, setSort] = useState('popular');
  const [limit, setLimit] = useState(30);
  const [showDesc, setShowDesc] = useState(false);
  const cols = 3;
  const cardW = Math.floor((width - 32 - 10 * (cols - 1)) / cols) - 1;

  useEffect(() => {
    let alive = true;
    getWorks(kind, id, name).then((d) => alive && setData(d || { title: name, items: [] })).catch(() => alive && setData({ title: name, items: [] }));
    return () => { alive = false; };
  }, [kind, id, name]);

  const all = data?.items || [];
  const list = useMemo(() => {
    let l = all.filter((c) => role === 'all' || (role === 'dev' ? c.dev : c.pub));
    l = sort === 'popular' ? [...l].sort((a, b) => (b.pop || 0) - (a.pop || 0)) : [...l].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    return l;
  }, [all, role, sort]);

  if (!data) return <View style={styles.center}><ActivityIndicator color={C.accent} /></View>;

  const done = list.filter((c) => ['Watched', 'Played', 'Read'].includes(statusOf(c.type, c.id))).length;
  const roles = kind === 'company' ? [
    { id: 'all', label: tr("Todos · {0}", [all.length]) },
    { id: 'dev', label: tr("Desarrollados · {0}", [all.filter((c) => c.dev).length]) },
    { id: 'pub', label: tr("Editados · {0}", [all.filter((c) => c.pub).length]) },
  ].filter((r) => r.id === 'all' || !r.label.endsWith(' 0')) : null;
  const listName = kind === 'author' ? tr("Libros de {0}", [data.title]) : kind === 'company' ? tr("Juegos de {0}", [data.title]) : tr("Filmografía de {0}", [data.title]);
  const chrono = [...list].filter((c) => c.date).sort((a, b) => String(a.date).localeCompare(String(b.date)));

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 + insets.bottom }}>
      <View style={[styles.top, { paddingTop: insets.top + 6 }]}>
        <TouchableOpacity style={styles.roundBtn} onPress={() => navigation.goBack()}>
          <MaterialIcons name="arrow-back" size={22} color={C.text} />
        </TouchableOpacity>
      </View>
      <View style={styles.header}>
        <View style={styles.logoBox}>
          {data.image ? <Image source={{ uri: data.image }} style={styles.logo} resizeMode="contain" />
            : <MaterialIcons name={kind === 'author' ? 'menu-book' : kind === 'company' ? 'sports-esports' : 'movie'} size={44} color={C.muted} />}
        </View>
        <View style={{ flex: 1, marginLeft: 16 }}>
          <Text style={styles.name}>{data.title}</Text>
          <Text style={styles.sub}>{tr(KIND_LABEL[kind])}</Text>
          <Text style={styles.seenText}>{tr("Has terminado {0} de {1} {2}", [done, list.length, tr(WORK_WORD[kind])])}</Text>
        </View>
      </View>

      <FollowBar kind={kind} id={id} name={data.title} navigation={navigation} listName={listName} items={chrono} />

      {data.description ? (
        <TouchableOpacity activeOpacity={0.8} onPress={() => setShowDesc(!showDesc)} style={{ marginHorizontal: 16, marginTop: 14 }}>
          <Text style={styles.bio} numberOfLines={showDesc ? undefined : 4}>{data.description}</Text>
          {data.description.length > 200 ? <Text style={styles.link}>{showDesc ? tr("Leer menos") : tr("Leer más")}</Text> : null}
        </TouchableOpacity>
      ) : null}

      <Text style={styles.section}>{kind === 'author' ? tr("Libros") : kind === 'company' ? tr("Juegos") : tr("Películas y series")}</Text>
      {roles && roles.length > 1 ? <Chips items={roles} value={role} onChange={(v) => { setRole(v); setLimit(30); }} style={{ marginBottom: 10 }} /> : null}
      <Chips items={[{ id: 'popular', label: tr("Más conocidos") }, { id: 'recent', label: tr("Más recientes") }]} value={sort} onChange={setSort} style={{ marginBottom: 14 }} />

      {!list.length ? <Text style={[styles.bio, { marginHorizontal: 16, color: C.muted }]}>{tr("No he encontrado obras.")}</Text> : null}
      <View style={styles.grid}>
        {list.slice(0, limit).map((c) => (
          <TouchableOpacity key={`${c.type}-${c.id}`} style={{ width: cardW, marginBottom: 14 }} onPress={() => openItem(navigation, c.type, c.raw)} activeOpacity={0.85}>
            <View>
              <Image source={{ uri: c.image }} style={[styles.poster, { height: cardW * 1.5 }]} />
              {kind === 'studio' ? <TypeTag type={c.type} style={{ position: 'absolute', top: 5, left: 5 }} /> : null}
              <StatusBadge
                status={statusOf(c.type, c.id)}
                size={22}
                onAdd={() => saveItem(c.type, normalizeItem(c.type, c.raw), 'Watchlist').catch(() => {})}
                style={{ position: 'absolute', right: 4, bottom: 4 }}
              />
            </View>
            <Text style={styles.itemTitle} numberOfLines={2}>{c.title}</Text>
            <Text style={styles.itemMeta} numberOfLines={1}>{String(c.date || '').slice(0, 4)}{kind === 'company' && role === 'all' && c.role ? ` · ${c.role}` : ''}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {list.length > limit ? (
        <TouchableOpacity style={styles.more} onPress={() => setLimit(limit + 30)}>
          <Text style={styles.link}>{tr("Ver más ({0})", [list.length - limit])}</Text>
        </TouchableOpacity>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  center: { flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  top: { paddingHorizontal: 12 },
  roundBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, marginTop: 10 },
  logoBox: { width: 100, height: 100, borderRadius: 16, backgroundColor: '#F4F1EA', alignItems: 'center', justifyContent: 'center', padding: 10 },
  logo: { width: '100%', height: '100%' },
  name: { color: C.text, fontSize: 24, fontWeight: '800' },
  sub: { color: C.accent, fontWeight: '700', marginTop: 4 },
  seenText: { color: C.gold, fontWeight: '700', fontSize: 12, marginTop: 8 },
  bio: { color: '#D8D3C8', fontSize: 15, lineHeight: 22 },
  link: { color: C.accent, fontWeight: '700', marginTop: 6 },
  section: { color: C.text, fontSize: 20, fontWeight: '800', marginHorizontal: 16, marginTop: 24, marginBottom: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingHorizontal: 16 },
  poster: { width: '100%', borderRadius: 8, backgroundColor: C.surface2 },
  itemTitle: { color: C.text, fontSize: 12, fontWeight: '700', marginTop: 5 },
  itemMeta: { color: C.muted, fontSize: 11 },
  more: { alignSelf: 'center', padding: 12 },
});
