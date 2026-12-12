// Piezas visuales comunes del nuevo Trackly
import React from 'react';
import { View, Text, TouchableOpacity, Image, ScrollView, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { C, TYPE_META } from '../../config/theme';

export function Chips({ items, value, onChange, style }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={style} contentContainerStyle={{ paddingHorizontal: 16 }}>
      {items.map((it) => {
        const on = it.id === value;
        return (
          <TouchableOpacity key={it.id} onPress={() => onChange(it.id)} style={[ui.chip, on && ui.chipOn]} activeOpacity={0.8}>
            <Text style={[ui.chipText, on && ui.chipTextOn]}>{it.label}</Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

export function SectionHeader({ title, action, onAction, children }) {
  return (
    <View style={ui.secHead}>
      <Text style={ui.secTitle} numberOfLines={1}>{title}{children}</Text>
      {action ? (
        <TouchableOpacity onPress={onAction} hitSlop={8}><Text style={ui.secAction}>{action}</Text></TouchableOpacity>
      ) : null}
    </View>
  );
}

export function Poster({ uri, type, width = 108, height = 156, radius = 12, style }) {
  if (uri) return <Image source={{ uri }} style={[{ width, height, borderRadius: radius, backgroundColor: C.surface2 }, style]} />;
  return (
    <View style={[{ width, height, borderRadius: radius, backgroundColor: C.surface2, alignItems: 'center', justifyContent: 'center' }, style]}>
      <MaterialIcons name={TYPE_META[type]?.icon || 'image'} size={Math.min(width, height) / 3} color={C.faint} />
    </View>
  );
}

export function PosterCard({ card, onPress, width = 108, meta, style }) {
  return (
    <TouchableOpacity style={[{ width, marginRight: 12 }, style]} onPress={onPress} activeOpacity={0.85}>
      <Poster uri={card.image} type={card.type} width={width} height={width * 1.45} />
      <Text style={ui.cardTitle} numberOfLines={2}>{card.title}</Text>
      <Text style={ui.cardMeta} numberOfLines={1}>{meta || [TYPE_META[card.type]?.label, card.year].filter(Boolean).join(' · ')}</Text>
    </TouchableOpacity>
  );
}

// Nota de 1 a 10 mostrada como 5 estrellas con medias (toca la mitad izquierda para media estrella)
export function Stars({ value = 0, onChange, size = 30, color = C.gold }) {
  return (
    <View style={{ flexDirection: 'row' }}>
      {[1, 2, 3, 4, 5].map((i) => {
        const full = value >= i * 2;
        const half = !full && value === i * 2 - 1;
        return (
          <View key={i} style={{ width: size + 4, height: size }}>
            <MaterialIcons name={full ? 'star' : half ? 'star-half' : 'star-border'} size={size} color={full || half ? color : C.faint} />
            {onChange ? (
              <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
                <View style={{ flexDirection: 'row', flex: 1 }}>
                  <TouchableOpacity style={{ flex: 1 }} onPress={() => onChange(value === i * 2 - 1 ? 0 : i * 2 - 1)} />
                  <TouchableOpacity style={{ flex: 1 }} onPress={() => onChange(value === i * 2 ? 0 : i * 2)} />
                </View>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

export const starsText = (r) => {
  if (!r) return '';
  const full = Math.floor(r / 2);
  return '★'.repeat(full) + (r % 2 ? '½' : '');
};

export const ui = StyleSheet.create({
  chip: { height: 36, paddingHorizontal: 16, borderRadius: 18, backgroundColor: C.surface, justifyContent: 'center', marginRight: 8 },
  chipOn: { backgroundColor: C.text },
  chipText: { color: '#D8D3C8', fontWeight: '600', fontSize: 14 },
  chipTextOn: { color: C.bg },
  secHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, marginTop: 26, marginBottom: 12 },
  secTitle: { color: C.text, fontSize: 19, fontWeight: '800', flex: 1, marginRight: 10 },
  secAction: { color: C.accent, fontWeight: '700', fontSize: 14 },
  cardTitle: { color: C.text, fontSize: 13, fontWeight: '700', marginTop: 6 },
  cardMeta: { color: C.muted, fontSize: 12, marginTop: 1 },
});
