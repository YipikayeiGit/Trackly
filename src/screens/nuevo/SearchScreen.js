import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, TextInput, FlatList, Image, TouchableOpacity, StyleSheet, ActivityIndicator, useWindowDimensions, Modal, ScrollView, Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { C, TYPE_META, openItem } from '../../config/theme';
import { getEnabledTypes } from '../../services/socialService';
import { searchCatalog, searchAll, searchPeople, searchAuthors, getTrending, getByProviderMixed, STREAMING, GENRES, DECADES, discoverFiltered } from '../../services/catalogService';
import { getMyLocalData } from '../../services/discoverService';
import { FIELD_BY_TYPE } from '../../shared/missionsEngine';
import { Chips, PosterCard } from '../../components/nuevo/UI';
import { tr } from '../../i18n/tr';

// Buscador de todo el catálogo. Sin texto, enseña lo que está en tendencia.
export default function SearchScreen({ navigation, route }) {
  const { width } = useWindowDimensions();
  const [types, setTypes] = useState([]);
  const [cat, setCat] = useState(route.params?.type || 'all');
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [people, setPeople] = useState([]);
  const [authors, setAuthors] = useState([]);
  const [loading, setLoading] = useState(false);
  const [provider, setProvider] = useState('all');
  const [filters, setFilters] = useState({ genres: [], sort: 'popular', minRating: 0, decade: null, hideSeen: false });
  const [draft, setDraft] = useState(null);
  const [seenKeys, setSeenKeys] = useState(new Set());
  const filtersOn = filters.genres.length > 0 || filters.sort !== 'popular' || filters.minRating > 0 || !!filters.decade;
  const timer = useRef(null);
  const cols = 3;
  const cardW = (width - 32 - 12 * (cols - 1)) / cols;

  useEffect(() => {
    getMyLocalData().then((m) => {
      const set = new Set();
      for (const [type, field] of Object.entries(FIELD_BY_TYPE)) for (const it of m[field] || []) if (it && it.status !== 'Watchlist') set.add(`${type}-${it.id}`);
      setSeenKeys(set);
    });
    getEnabledTypes().then((t) => {
      setTypes(t);
    });
  }, []);

  useEffect(() => {
    clearTimeout(timer.current);
    const text = q.trim();
    let alive = true;
    setLoading(true);
    timer.current = setTimeout(async () => {
      const pool = cat === 'all' ? (types.length ? types : ['movie', 'tv']) : [cat];
      const screen = pool.filter((x) => x === 'movie' || x === 'tv');
      const byProvider = provider !== 'all' && screen.length > 0;
      let r;
      // Personas solo cuando se busca en Todo, Películas o Series
      const peopleP = text.length >= 2 && screen.length ? searchPeople(text) : Promise.resolve([]);
      // Autores de libros: sus libros primero, y fuera las personas de cine que solo son el mismo autor adaptado
      const authorsP = text.length >= 2 && pool.includes('book') ? searchAuthors(text) : Promise.resolve({ authors: [], books: [] });
      if (text.length < 2 && filtersOn && screen.length) r = await discoverFiltered(screen, filters);
      else if (text.length >= 2) r = cat === 'all' ? await searchAll(pool, text) : await searchCatalog(cat, text);
      else if (byProvider) r = await getByProviderMixed(provider, screen);
      else {
        const lists = await Promise.all(pool.map((x) => getTrending(x)));
        r = [];
        for (let i = 0; r.length < 60 && lists.some((l) => l[i]); i++) for (const l of lists) if (l[i]) r.push(l[i]);
      }
      let ppl = await peopleP;
      const au = await authorsP;
      if (au.authors.length) {
        const an = au.authors.map((a) => a.name.toLowerCase());
        ppl = ppl.filter((p) => !(p.raw?.known_for_department === 'Writing' && an.some((n) => n.includes(p.name.toLowerCase().split(' ').pop()))));
        const seenB = new Set();
        const rest = (r || []).filter(Boolean).filter((c) => !(c.type === 'book' && au.books.some((b) => b.id === c.id)));
        r = [...au.books.filter((b) => !seenB.has(b.id) && seenB.add(b.id)).slice(0, 12), ...rest];
      }
      if (alive) {
        setPeople(ppl);
        setAuthors(au.authors);
        setResults((r || []).filter(Boolean));
        setLoading(false);
      }
    }, text ? 400 : 0);
    return () => { alive = false; clearTimeout(timer.current); };
  }, [q, cat, provider, types.join(','), JSON.stringify(filters)]);

  const chips = [{ id: 'all', label: tr("Todo") }, ...(types.length ? types : ['movie', 'tv', 'game', 'book']).map((t) => ({ id: t, label: TYPE_META[t].plural }))];
  const screenCat = cat === 'all' || cat === 'movie' || cat === 'tv';

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.bar}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={8} style={{ padding: 4 }}>
          <MaterialIcons name="arrow-back" size={24} color={C.text} />
        </TouchableOpacity>
        <View style={styles.inputWrap}>
          <MaterialIcons name="search" size={20} color={C.muted} />
          <TextInput
            style={styles.input}
            value={q}
            onChangeText={setQ}
            autoFocus
            placeholder={cat === 'all' ? tr("Películas, series, juegos, libros…") : tr("Buscar {0}…", [TYPE_META[cat].plural.toLowerCase()])}
            placeholderTextColor={C.faint}
            returnKeyType="search"
          />
          {q ? (
            <TouchableOpacity onPress={() => setQ('')} hitSlop={8}><MaterialIcons name="close" size={18} color={C.muted} /></TouchableOpacity>
          ) : null}
        </View>
        {screenCat ? (
          <TouchableOpacity style={[styles.filterBtn, (filtersOn || filters.hideSeen) && { backgroundColor: C.accent }]} onPress={() => setDraft(filters)}>
            <MaterialIcons name="tune" size={22} color={filtersOn || filters.hideSeen ? '#fff' : C.text} />
          </TouchableOpacity>
        ) : null}
      </View>
      <Chips items={chips} value={cat} onChange={setCat} style={{ flexGrow: 0, marginBottom: 6 }} />
      {screenCat && q.trim().length < 2 && !filtersOn ? (
        <Chips
          items={[{ id: 'all', label: tr("Tendencia") }, ...STREAMING]}
          value={provider}
          onChange={setProvider}
          style={{ flexGrow: 0, marginBottom: 4 }}
        />
      ) : null}
      <Text style={styles.label}>
        {q.trim().length >= 2 ? tr("Resultados")
          : filtersOn ? tr("Filtrado: {0}", [
          [filters.genres.join(', '), DECADES.find((d) => d.id === filters.decade)?.label, filters.minRating ? tr('nota {0}+', [filters.minRating]) : '', { popular: '', rating: tr('mejor valoradas'), recent: tr('más recientes') }[filters.sort]].filter(Boolean).join(' · ')
        ])
          : provider !== 'all' && screenCat ? tr("Lo más visto en {0}", [STREAMING.find((p) => p.id === provider)?.label])
          : cat === 'all' ? tr("En tendencia") : tr("{0} en tendencia", [TYPE_META[cat].plural])}
      </Text>
      {loading && !results.length ? (
        <ActivityIndicator color={C.accent} style={{ marginTop: 30 }} />
      ) : (
        <FlatList
          data={filters.hideSeen ? results.filter((c) => !seenKeys.has(`${c.type}-${c.id}`)) : results}
          numColumns={cols}
          keyExtractor={(c, i) => `${c.type}-${c.id}-${i}`}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 30 }}
          columnWrapperStyle={{ gap: 12 }}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item: c }) => (
            <View style={{ width: cardW, marginBottom: 16 }}>
              <PosterCard card={c} width={cardW} style={{ marginRight: 0 }} showType={cat === 'all'} onPress={() => openItem(navigation, c.type, c.raw)} meta={c.year || ' '} />
            </View>
          )}
          ListHeaderComponent={q.trim().length >= 2 && (people.length || authors.length) ? (
            <View style={{ marginBottom: 14 }}>
              {authors.length ? (
                <>
                  <Text style={[styles.label, { paddingHorizontal: 0, marginTop: 0 }]}>{tr('Autores')}</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ marginBottom: 10 }}>
                    {authors.map((a) => (
                      <TouchableOpacity key={a.name} style={styles.person} onPress={() => navigation.navigate('Works', { kind: 'author', id: a.name, name: a.name })} activeOpacity={0.8}>
                        {a.image ? <Image source={{ uri: a.image }} style={[styles.personPhoto, { borderRadius: 10, width: 60, height: 84 }]} /> : (
                          <View style={[styles.personPhoto, { alignItems: 'center', justifyContent: 'center' }]}><MaterialIcons name="menu-book" size={30} color={C.faint} /></View>
                        )}
                        <Text style={styles.personName} numberOfLines={2}>{a.name}</Text>
                        <Text style={styles.personRole} numberOfLines={1}>{tr('Autor')}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </>
              ) : null}
              {people.length ? (
              <>
              <Text style={[styles.label, { paddingHorizontal: 0, marginTop: 0 }]}>{tr("Personas")}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                {people.map((p) => (
                  <TouchableOpacity key={p.id} style={styles.person} onPress={() => navigation.navigate('ActorDetails', { actor: p.raw })} activeOpacity={0.8}>
                    {p.photo ? <Image source={{ uri: p.photo }} style={styles.personPhoto} /> : (
                      <View style={[styles.personPhoto, { alignItems: 'center', justifyContent: 'center' }]}><MaterialIcons name="person" size={34} color={C.faint} /></View>
                    )}
                    <Text style={styles.personName} numberOfLines={2}>{p.name}</Text>
                    {p.role ? <Text style={styles.personRole} numberOfLines={1}>{p.role}</Text> : null}
                  </TouchableOpacity>
                ))}
              </ScrollView>
              </>
              ) : null}
            </View>
          ) : null}
          ListEmptyComponent={<Text style={styles.empty}>{q.trim().length >= 2 && !people.length ? tr("No hay resultados.") : ''}</Text>}
        />
      )}
      <Modal visible={!!draft} transparent animationType="slide" onRequestClose={() => setDraft(null)}>
        <View style={styles.sheetBg}>
          <TouchableOpacity style={{ flex: 1 }} onPress={() => setDraft(null)} />
          {draft ? (
            <View style={styles.sheet}>
              <View style={styles.sheetHead}>
                <Text style={styles.sheetTitle}>{tr("Filtros")}</Text>
                <TouchableOpacity onPress={() => setDraft({ genres: [], sort: 'popular', minRating: 0, decade: null, hideSeen: false })}>
                  <Text style={styles.reset}>{tr("Limpiar")}</Text>
                </TouchableOpacity>
              </View>
              <ScrollView style={{ maxHeight: 460 }}>
                <Text style={styles.fLabel}>{tr("ORDENAR POR")}</Text>
                <View style={styles.wrap}>
                  {[['popular', tr("Más populares")], ['rating', tr("Mejor valoradas")], ['recent', tr("Más recientes")]].map(([id, label]) => (
                    <TouchableOpacity key={id} style={[styles.pill, draft.sort === id && styles.pillOn]} onPress={() => setDraft({ ...draft, sort: id })}>
                      <Text style={[styles.pillText, draft.sort === id && styles.pillTextOn]}>{label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={styles.fLabel}>{tr("GÉNEROS")}</Text>
                <View style={styles.wrap}>
                  {GENRES.filter((g) => (cat === 'tv' ? g.tv : cat === 'movie' ? g.movie : true)).map((g) => {
                    const on = draft.genres.includes(g.name);
                    return (
                      <TouchableOpacity key={g.name} style={[styles.pill, on && styles.pillOn]} onPress={() => setDraft({ ...draft, genres: on ? draft.genres.filter((x) => x !== g.name) : [...draft.genres, g.name] })}>
                        <Text style={[styles.pillText, on && styles.pillTextOn]}>{g.name}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <Text style={styles.fLabel}>{tr("ÉPOCA")}</Text>
                <View style={styles.wrap}>
                  {DECADES.map((d) => (
                    <TouchableOpacity key={d.id} style={[styles.pill, draft.decade === d.id && styles.pillOn]} onPress={() => setDraft({ ...draft, decade: draft.decade === d.id ? null : d.id })}>
                      <Text style={[styles.pillText, draft.decade === d.id && styles.pillTextOn]}>{d.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={styles.fLabel}>{tr("NOTA MÍNIMA (TMDB)")}</Text>
                <View style={styles.wrap}>
                  {[0, 6, 7, 8].map((n) => (
                    <TouchableOpacity key={n} style={[styles.pill, draft.minRating === n && styles.pillOn]} onPress={() => setDraft({ ...draft, minRating: n })}>
                      <Text style={[styles.pillText, draft.minRating === n && styles.pillTextOn]}>{n ? `${n}+` : tr("Cualquiera")}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <View style={styles.switchRow}>
                  <Text style={styles.switchText}>{tr("Ocultar lo que ya he visto")}</Text>
                  <Switch value={draft.hideSeen} onValueChange={(v) => setDraft({ ...draft, hideSeen: v })} trackColor={{ true: C.accent, false: C.surface2 }} thumbColor="#fff" />
                </View>
              </ScrollView>
              <TouchableOpacity style={styles.apply} onPress={() => { setFilters(draft); setDraft(null); }}>
                <Text style={styles.applyText}>{tr("Ver resultados")}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  person: { width: 84, marginRight: 12, alignItems: 'center' },
  personPhoto: { width: 76, height: 76, borderRadius: 38, backgroundColor: C.surface2 },
  personName: { color: C.text, fontSize: 12, fontWeight: '700', textAlign: 'center', marginTop: 6 },
  personRole: { color: C.muted, fontSize: 11, textAlign: 'center' },
  container: { flex: 1, backgroundColor: C.bg },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10 },
  inputWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 22, paddingHorizontal: 14, marginLeft: 8, height: 44 },
  input: { flex: 1, color: C.text, fontSize: 15, marginLeft: 8 },
  filterBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
  sheetBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, paddingBottom: 28 },
  sheetHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  sheetTitle: { color: C.text, fontSize: 19, fontWeight: '800' },
  reset: { color: C.accent, fontWeight: '700' },
  fLabel: { color: C.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1, marginTop: 16, marginBottom: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { backgroundColor: C.bg, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7 },
  pillOn: { backgroundColor: C.text },
  pillText: { color: '#D8D3C8', fontWeight: '600', fontSize: 13 },
  pillTextOn: { color: C.bg },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18 },
  switchText: { color: C.text, fontSize: 15 },
  apply: { backgroundColor: C.accent, borderRadius: 14, paddingVertical: 14, alignItems: 'center', marginTop: 14 },
  applyText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  label: { color: C.muted, fontSize: 13, fontWeight: '600', paddingHorizontal: 16, marginVertical: 8 },
  empty: { color: C.muted, textAlign: 'center', marginTop: 30 },
});
