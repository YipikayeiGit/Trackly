import React, { useCallback, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, useWindowDimensions } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { C, imageOfItem, openItem, TYPE_META } from '../../config/theme';
import { getMyGamification, getMyLocalData } from '../../services/discoverService';
import { FIELD_BY_TYPE } from '../../shared/missionsEngine';
import { PosterCard } from '../../components/nuevo/UI';
import { MissionCard } from './MissionsScreen';
import { tr, loc } from '../../i18n/tr';

// Misiones sin lista (p. ej. "Ve 50 películas"): enseña lo que ya cuenta
export default function MissionItemsScreen({ route, navigation }) {
  const { missionId } = route.params || {};
  const { width } = useWindowDimensions();
  const [m, setM] = useState(null);
  const [items, setItems] = useState([]);
  const cols = 3;
  const cardW = Math.floor((width - 32 - 10 * (cols - 1)) / cols) - 1;

  useFocusEffect(useCallback(() => {
    let alive = true;
    (async () => {
      const [g, mine] = await Promise.all([getMyGamification(), getMyLocalData()]);
      const mm = g?.missions?.find((x) => x.id === missionId) || null;
      if (!alive) return;
      setM(mm);
      navigation.setOptions({ title: loc(mm) || tr("Misión") });
      if (!mm) return;
      const ids = new Set(mm.matchedIds || []);
      const list = (mine[FIELD_BY_TYPE[mm.type]] || []).filter((it) => it && ids.has(String(it.id)));
      setItems(list);
    })();
    return () => { alive = false; };
  }, [missionId]));

  if (!m) return <View style={styles.center}><ActivityIndicator color={C.accent} /></View>;

  return (
    <FlatList
      style={styles.container}
      data={items}
      numColumns={cols}
      keyExtractor={(it) => String(it.id)}
      columnWrapperStyle={{ justifyContent: 'space-between' }}
      contentContainerStyle={{ padding: 16, paddingBottom: 90 }}
      ListHeaderComponent={(
        <View style={{ marginBottom: 14 }}>
          <MissionCard m={m} />
          <Text style={styles.hint}>
            {m.kind === 'season'
              ? tr('Cuentan {0} que termines durante la temporada. Estas ya cuentan:', [TYPE_META[m.type].plural.toLowerCase()])
              : tr(m.type === 'movie' || m.type === 'tv' ? 'Cuentan todas las {0} que tengas terminadas. Estas ya cuentan:' : 'Cuentan todos los {0} que tengas terminados. Estas ya cuentan:', [TYPE_META[m.type].plural.toLowerCase()])}
          </Text>
        </View>
      )}
      renderItem={({ item: it }) => (
        <View style={{ width: cardW, marginBottom: 14 }}>
          <PosterCard card={{ type: m.type, id: it.id, title: it.title || it.name, image: imageOfItem(it, 'w185'), year: String(it.release_date || it.first_air_date || it.released || '').slice(0, 4) }} width={cardW} style={{ marginRight: 0 }} onPress={() => openItem(navigation, m.type, it)} />
        </View>
      )}
      ListEmptyComponent={(
        <TouchableOpacity style={styles.empty} onPress={() => navigation.navigate('Search', { type: m.type })}>
          <Text style={styles.emptyText}>{tr(
              "Todavía no cuenta nada. Toca aquí para buscar {0}.",
              [TYPE_META[m.type].plural.toLowerCase()]
            )}</Text>
        </TouchableOpacity>
      )}
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  center: { flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  hint: { color: C.muted, marginTop: 14, lineHeight: 19 },
  empty: { backgroundColor: C.surface, borderRadius: 14, padding: 16 },
  emptyText: { color: C.text, textAlign: 'center', lineHeight: 20 },
});
