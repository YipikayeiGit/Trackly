import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Image } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, imageUrl, TYPE_META } from '../../config/theme';
import { useZap, removeFromZapList } from '../../services/zapService';
import { Chips } from '../../components/nuevo/UI';
import ZapIcon from '../../components/zap/ZapIcon';
import { tr } from '../../i18n/tr';

export const srcText = (src) => {
  if (!src) return tr('Sin fuentes · te avisamos en Zap cuando llegue');
  const plex = src.includes('plex');
  const iptv = src.includes('iptv');
  if (plex && iptv) return tr('Disponible en Plex e IPTV');
  if (plex) return tr('Disponible en Plex');
  if (iptv) return tr('Disponible en IPTV');
  return tr('Disponible en Zap');
};

// Tu lista Zap: la misma "Mi lista" de la tele. Se cambia desde las dos apps.
export default function ZapListScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const z = useZap();
  const [filter, setFilter] = useState('all');
  const items = z.list.filter((x) => (filter === 'all' ? true : filter === 'on' ? !!x.src : !x.src));

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, paddingBottom: 40 + insets.bottom }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <ZapIcon size={36} />
        <Text style={styles.intro}>{tr('Es la misma «Mi lista» de la tele. Cambia en las dos.')}</Text>
      </View>
      <Chips
        style={{ marginTop: 14, marginBottom: 6, marginHorizontal: -16 }}
        items={[
          { id: 'all', label: tr('Todo · {0}', [z.list.length]) },
          { id: 'on', label: tr('Disponible') },
          { id: 'off', label: tr('Sin fuentes') },
        ]}
        value={filter}
        onChange={setFilter}
      />
      {!z.list.length ? (
        <Text style={styles.empty}>{tr('Todavía está vacía. Añade películas y series con el botón de Zap de cada ficha, o desde la tele.')}</Text>
      ) : items.map((x) => (
        <TouchableOpacity
          key={x.key}
          style={styles.row}
          activeOpacity={0.85}
          disabled={!x.tmdbId}
          onPress={() => navigation.navigate(TYPE_META[x.type]?.route || 'MovieDetails', { item: { id: x.tmdbId, title: x.title, name: x.title, poster_path: x.poster } })}
        >
          {x.poster ? <Image source={{ uri: imageUrl(x.poster, 'w154') }} style={styles.poster} /> : <View style={styles.poster} />}
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.title} numberOfLines={1}>{x.title}</Text>
            <Text style={styles.meta}>{[TYPE_META[x.type]?.label, x.year || null, x.from === 'trackly' ? tr('añadida desde Trackly') : tr('añadida en la tele')].filter(Boolean).join(' · ')}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
              <View style={[styles.dot, { backgroundColor: x.src ? C.green : C.gold }]} />
              <Text style={[styles.src, { color: x.src ? C.green : C.gold }]} numberOfLines={2}>{srcText(x.src)}</Text>
            </View>
          </View>
          <TouchableOpacity onPress={() => removeFromZapList(x.key).catch(() => {})} style={styles.remove} accessibilityLabel={tr('Quitar de Tu lista Zap')}>
            <MaterialIcons name="close" size={18} color={C.muted} />
          </TouchableOpacity>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  intro: { color: C.muted, fontSize: 13, marginLeft: 12, flex: 1 },
  empty: { color: C.muted, textAlign: 'center', marginTop: 40, lineHeight: 20 },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 16, padding: 10, marginTop: 10 },
  poster: { width: 48, height: 70, borderRadius: 8, backgroundColor: C.surface2 },
  title: { color: C.text, fontWeight: '800', fontSize: 15 },
  meta: { color: C.muted, fontSize: 12, marginTop: 3 },
  dot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  src: { fontSize: 12, fontWeight: '700', flex: 1 },
  remove: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.surface2, alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
});
