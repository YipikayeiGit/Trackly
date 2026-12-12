import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, TextInput, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { C, TYPE_META, openItem } from '../../config/theme';
import { getEnabledTypes } from '../../services/socialService';
import { searchCatalog, searchAll, getTrending, getByProviderMixed, STREAMING } from '../../services/catalogService';
import { Chips, PosterCard } from '../../components/nuevo/UI';

// Buscador de todo el catálogo. Sin texto, enseña lo que está en tendencia.
export default function SearchScreen({ navigation, route }) {
  const { width } = useWindowDimensions();
  const [types, setTypes] = useState([]);
  const [cat, setCat] = useState(route.params?.type || 'all');
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [provider, setProvider] = useState('all');
  const timer = useRef(null);
  const cols = 3;
  const cardW = (width - 32 - 12 * (cols - 1)) / cols;

  useEffect(() => {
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
      if (text.length >= 2) r = cat === 'all' ? await searchAll(pool, text) : await searchCatalog(cat, text);
      else if (byProvider) r = await getByProviderMixed(provider, screen);
      else {
        const lists = await Promise.all(pool.map((x) => getTrending(x)));
        r = [];
        for (let i = 0; r.length < 60 && lists.some((l) => l[i]); i++) for (const l of lists) if (l[i]) r.push(l[i]);
      }
      if (alive) {
        setResults((r || []).filter(Boolean));
        setLoading(false);
      }
    }, text ? 400 : 0);
    return () => { alive = false; clearTimeout(timer.current); };
  }, [q, cat, provider, types.join(',')]);

  const chips = [{ id: 'all', label: 'Todo' }, ...(types.length ? types : ['movie', 'tv', 'game', 'book']).map((t) => ({ id: t, label: TYPE_META[t].plural }))];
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
            placeholder={cat === 'all' ? 'Películas, series, juegos, libros…' : `Buscar ${TYPE_META[cat].plural.toLowerCase()}…`}
            placeholderTextColor={C.faint}
            returnKeyType="search"
          />
          {q ? (
            <TouchableOpacity onPress={() => setQ('')} hitSlop={8}><MaterialIcons name="close" size={18} color={C.muted} /></TouchableOpacity>
          ) : null}
        </View>
      </View>
      <Chips items={chips} value={cat} onChange={setCat} style={{ flexGrow: 0, marginBottom: 6 }} />
      {screenCat && q.trim().length < 2 ? (
        <Chips
          items={[{ id: 'all', label: 'Tendencia' }, ...STREAMING]}
          value={provider}
          onChange={setProvider}
          style={{ flexGrow: 0, marginBottom: 4 }}
        />
      ) : null}
      <Text style={styles.label}>
        {q.trim().length >= 2 ? 'Resultados'
          : provider !== 'all' && screenCat ? `Lo más visto en ${STREAMING.find((p) => p.id === provider)?.label}`
          : cat === 'all' ? 'En tendencia' : `${TYPE_META[cat].plural} en tendencia`}
      </Text>
      {loading && !results.length ? (
        <ActivityIndicator color={C.accent} style={{ marginTop: 30 }} />
      ) : (
        <FlatList
          data={results}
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
          ListEmptyComponent={<Text style={styles.empty}>{q.trim().length >= 2 ? 'No hay resultados.' : ''}</Text>}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10 },
  inputWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 22, paddingHorizontal: 14, marginLeft: 8, height: 44 },
  input: { flex: 1, color: C.text, fontSize: 15, marginLeft: 8 },
  label: { color: C.muted, fontSize: 13, fontWeight: '600', paddingHorizontal: 16, marginVertical: 8 },
  empty: { color: C.muted, textAlign: 'center', marginTop: 30 },
});
