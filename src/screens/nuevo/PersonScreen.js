import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Image, StyleSheet, ActivityIndicator, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { C, imageUrl, openItem } from '../../config/theme';
import { fetchFromTMDB } from '../../config/secureConfig';
import { getMyLocalData } from '../../services/discoverService';
import { FIELD_BY_TYPE } from '../../shared/missionsEngine';
import { Chips, TypeTag, StatusBadge } from '../../components/nuevo/UI';
import { useLibraryStatus } from '../../services/libraryStatus';
import Avatar from '../../components/social/Avatar';
import FollowBar from '../../components/nuevo/FollowBar';
import { toCard } from '../../services/catalogService';
import { tr, locale } from '../../i18n/tr';

const JOB_GROUP = { Director: 'director', Screenplay: 'writer', Writer: 'writer', Story: 'writer', Novel: 'writer', Creator: 'writer' };

// Ficha de una persona (actor, directora, guionista…) con su filmografía en la misma página
export default function PersonScreen({ navigation, route }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const statusOf = useLibraryStatus();
  const person = route.params?.actor || {};
  const [info, setInfo] = useState(null);
  const [credits, setCredits] = useState(null);
  const [mine, setMine] = useState({});
  const [showBio, setShowBio] = useState(false);
  const [role, setRole] = useState(null);
  const [sort, setSort] = useState('popular');
  const [limit, setLimit] = useState(30);
  const cols = 3;
  const cardW = Math.floor((width - 32 - 10 * (cols - 1)) / cols) - 1;

  useEffect(() => {
    let alive = true;
    (async () => {
      const [es, cr, m] = await Promise.all([
        fetchFromTMDB(`/person/${person.id}`, { language: locale() }).catch(() => null),
        fetchFromTMDB(`/person/${person.id}/combined_credits`, { language: locale() }).catch(() => null),
        getMyLocalData(),
      ]);
      let bio = es?.biography;
      if (!bio) {
        const en = await fetchFromTMDB(`/person/${person.id}`, { language: 'en-US' }).catch(() => null);
        bio = en?.biography || '';
      }
      if (!alive) return;
      setInfo({ ...(es || person), biography: bio });
      setCredits(cr || { cast: [], crew: [] });
      setMine(m);
      const dept = es?.known_for_department;
      setRole(dept === 'Directing' ? 'director' : dept === 'Writing' ? 'writer' : 'actor');
    })();
    return () => { alive = false; };
  }, [person.id]);

  const groups = useMemo(() => {
    const out = { actor: new Map(), director: new Map(), writer: new Map() };
    for (const c of credits?.cast || []) if (c.media_type === 'movie' || c.media_type === 'tv') {
      // En series, quitar apariciones en programas de entrevistas y galas
      if (c.media_type === 'tv' && (c.genre_ids || []).some((g) => [10767, 10763, 10764].includes(g))) continue;
      out.actor.set(`${c.media_type}-${c.id}`, { ...c, role: c.character });
    }
    for (const c of credits?.crew || []) {
      const g = JOB_GROUP[c.job];
      if (g && (c.media_type === 'movie' || c.media_type === 'tv')) out[g].set(`${c.media_type}-${c.id}`, { ...c, role: c.job === 'Director' ? tr("Dirección") : tr("Guion") });
    }
    return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v.values()]]));
  }, [credits]);

  const seen = useMemo(() => {
    const s = new Set();
    for (const t of ['movie', 'tv']) for (const it of mine[FIELD_BY_TYPE[t]] || []) if (it && it.status !== 'Watchlist') s.add(`${t}-${it.id}`);
    return s;
  }, [mine]);

  if (!info || !credits) return <View style={styles.center}><ActivityIndicator color={C.accent} /></View>;

  const roles = [
    ['actor', tr("Como intérprete")],
    ['director', tr("Dirección")],
    ['writer', tr("Guion")],
  ].filter(([k]) => groups[k].length).map(([id, label]) => ({ id, label: `${label} · ${groups[id].length}` }));
  const current = role && groups[role]?.length ? role : roles[0]?.id;
  let list = [...(groups[current] || [])];
  if (sort === 'popular') list.sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0));
  else list.sort((a, b) => String(b.release_date || b.first_air_date || '').localeCompare(String(a.release_date || a.first_air_date || '')));
  const photo = imageUrl(info.profile_path, 'h632');
  const born = info.birthday ? new Date(info.birthday).getFullYear() : null;
  const seenCount = list.filter((c) => seen.has(`${c.media_type}-${c.id}`)).length;

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 + insets.bottom }}>
      <View style={[styles.top, { paddingTop: insets.top + 6 }]}>
        <TouchableOpacity style={styles.roundBtn} onPress={() => navigation.goBack()}>
          <MaterialIcons name="arrow-back" size={22} color={C.text} />
        </TouchableOpacity>
      </View>
      <View style={styles.header}>
        {photo ? <Image source={{ uri: photo }} style={styles.photo} /> : <Avatar name={info.name} size={120} />}
        <View style={{ flex: 1, marginLeft: 16 }}>
          <Text style={styles.name}>{info.name}</Text>
          <Text style={styles.sub}>
            {info.known_for_department === 'Directing' ? tr("Dirección") : info.known_for_department === 'Writing' ? tr("Guion") : tr("Interpretación")}
            {born ? ` · ${born}` : ''}{info.deathday ? `–${new Date(info.deathday).getFullYear()}` : ''}
          </Text>
          {info.place_of_birth ? <Text style={styles.place} numberOfLines={2}>{info.place_of_birth}</Text> : null}
          <Text style={styles.seenText}>{tr("Has visto {0} de {1}", [seenCount, list.length])}</Text>
        </View>
      </View>

      <FollowBar
        kind="person"
        id={info.id || person.id}
        name={info.name}
        navigation={navigation}
        listName={`${current === 'actor' ? tr("Filmografía de") : current === 'director' ? tr("Dirigidas por") : tr("Guiones de")} ${info.name}`}
        items={[...(groups[current] || [])]
          .filter((c) => c.release_date || c.first_air_date)
          .sort((a, b) => String(a.release_date || a.first_air_date).localeCompare(String(b.release_date || b.first_air_date)))
          .map((c) => toCard(c.media_type, c))}
      />

      {info.biography ? (
        <TouchableOpacity activeOpacity={0.8} onPress={() => setShowBio(!showBio)} style={{ marginHorizontal: 16, marginTop: 14 }}>
          <Text style={styles.bio} numberOfLines={showBio ? undefined : 4}>{info.biography}</Text>
          {info.biography.length > 200 ? <Text style={styles.link}>{showBio ? tr("Leer menos") : tr("Leer más")}</Text> : null}
        </TouchableOpacity>
      ) : null}

      <Text style={styles.section}>{tr("Filmografía")}</Text>
      {roles.length > 1 ? <Chips items={roles} value={current} onChange={(v) => { setRole(v); setLimit(30); }} style={{ marginBottom: 10 }} /> : null}
      <Chips items={[{ id: 'popular', label: tr("Más conocidas") }, { id: 'recent', label: tr("Más recientes") }]} value={sort} onChange={setSort} style={{ marginBottom: 14 }} />

      <View style={styles.grid}>
        {list.slice(0, limit).map((c) => {
          const type = c.media_type;
          const key = `${type}-${c.id}`;
          const img = imageUrl(c.poster_path, 'w185');
          return (
            <TouchableOpacity key={key} style={{ width: cardW, marginBottom: 14 }} onPress={() => openItem(navigation, type, c)} activeOpacity={0.85}>
              <View>
                {img ? <Image source={{ uri: img }} style={[styles.poster, { height: cardW * 1.5 }]} /> : <View style={[styles.poster, { height: cardW * 1.5 }]} />}
                <TypeTag type={type} style={{ position: 'absolute', top: 5, left: 5 }} />
                <StatusBadge status={statusOf(type, c.id)} size={22} style={{ position: 'absolute', right: 4, bottom: 4 }} />
              </View>
              <Text style={styles.itemTitle} numberOfLines={2}>{c.title || c.name}</Text>
              <Text style={styles.itemMeta} numberOfLines={1}>{String(c.release_date || c.first_air_date || '').slice(0, 4)}{c.role ? ` · ${c.role}` : ''}</Text>
            </TouchableOpacity>
          );
        })}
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
  photo: { width: 120, height: 170, borderRadius: 14, backgroundColor: C.surface2 },
  name: { color: C.text, fontSize: 26, fontWeight: '800' },
  sub: { color: C.accent, fontWeight: '700', marginTop: 4 },
  place: { color: C.muted, fontSize: 12, marginTop: 4 },
  seenText: { color: C.gold, fontWeight: '700', fontSize: 12, marginTop: 8 },
  bio: { color: '#D8D3C8', fontSize: 15, lineHeight: 22 },
  link: { color: C.accent, fontWeight: '700', marginTop: 6 },
  section: { color: C.text, fontSize: 20, fontWeight: '800', marginHorizontal: 16, marginTop: 24, marginBottom: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingHorizontal: 16 },
  poster: { width: '100%', borderRadius: 8, backgroundColor: C.surface2 },
  seen: { position: 'absolute', right: 5, bottom: 5, width: 24, height: 24, borderRadius: 12, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center' },
  itemTitle: { color: C.text, fontSize: 12, fontWeight: '700', marginTop: 5 },
  itemMeta: { color: C.muted, fontSize: 11 },
  more: { alignSelf: 'center', padding: 12 },
});
