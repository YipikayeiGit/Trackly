// Piezas visuales comunes del nuevo Trackly
import React from 'react';
import { PanResponder, View, Text, TouchableOpacity, Image, ScrollView, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { flyToLibrary } from '../../services/flyToLibrary';
import { C, TYPE_META } from '../../config/theme';
import { useLibraryStatus } from '../../services/libraryStatus';
import { saveItem } from '../../services/storageService';
import { normalizeItem } from '../../config/theme';
import { tr } from '../../i18n/tr';

export function Chips({ items, value, onChange, style }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[{ flexGrow: 0, flexShrink: 0 }, style]} contentContainerStyle={{ paddingHorizontal: 16, alignItems: 'center' }}>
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

export function TypeTag({ type, style }) {
  const m = TYPE_META[type];
  if (!m) return null;
  return (
    <View style={[ui.typeTag, { backgroundColor: m.color }, style]}>
      <MaterialIcons name={m.icon} size={10} color="#0F0F11" />
      <Text style={ui.typeTagText}>{m.label.toUpperCase()}</Text>
    </View>
  );
}

// Icono de estado en mi biblioteca: pendiente, en curso, terminado o abandonado
const STATUS_LOOK = {
  Watchlist: {
    icon: 'bookmark',
    bg: '#F2C14E',
    fg: '#1A1A1E',

    get label() {
      return tr("Pendiente");
    }
  },
  Watching: {
    icon: 'play-arrow',
    bg: '#5B8DEF',

    get label() {
      return tr("En curso");
    }
  },
  Playing: {
    icon: 'play-arrow',
    bg: '#5B8DEF',

    get label() {
      return tr("En curso");
    }
  },
  Reading: {
    icon: 'play-arrow',
    bg: '#5B8DEF',

    get label() {
      return tr("En curso");
    }
  },
  Watched: {
    icon: 'check',
    bg: '#4CAF50',

    get label() {
      return tr("Visto");
    }
  },
  Played: {
    icon: 'check',
    bg: '#4CAF50',

    get label() {
      return tr("Terminado");
    }
  },
  Read: {
    icon: 'check',
    bg: '#4CAF50',

    get label() {
      return tr("Leído");
    }
  },
  Abandoned: {
    icon: 'block',
    bg: '#6E6E78',

    get label() {
      return tr("Abandonado");
    }
  },
};
export const statusLook = (status) => STATUS_LOOK[status] || null;

export function StatusBadge({ status, size = 24, style, onAdd }) {
  const look = STATUS_LOOK[status];
  if (!look) {
    if (!onAdd) return null;
    return (
      <TouchableOpacity style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: 'rgba(0,0,0,0.7)', alignItems: 'center', justifyContent: 'center' }, style]} onPress={(e) => { flyToLibrary(e.nativeEvent.pageX, e.nativeEvent.pageY); onAdd(); }} hitSlop={6}>
        <MaterialIcons name="add" size={size * 0.7} color="#fff" />
      </TouchableOpacity>
    );
  }
  return (
    <View style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: look.bg, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#0F0F11' }, style]}>
      <MaterialIcons name={look.icon} size={size * 0.62} color={look.fg || '#fff'} />
    </View>
  );
}

export function PosterCard({ card, onPress, width = 108, meta, style, showType = false }) {
  const statusOf = useLibraryStatus();
  const st = statusOf(card.type, card.id);
  return (
    <TouchableOpacity style={[{ width, marginRight: 12 }, style]} onPress={onPress} activeOpacity={0.85}>
      <View>
        <Poster uri={card.image} type={card.type} width={width} height={width * 1.45} />
        {showType ? <TypeTag type={card.type} style={{ position: 'absolute', top: 6, left: 6 }} /> : null}
        <StatusBadge
          status={st}
          onAdd={() => saveItem(card.type, normalizeItem(card.type, card.raw || card), 'Watchlist').catch(() => {})}
          style={{ position: 'absolute', right: 5, bottom: 5 }}
        />
      </View>
      <Text style={ui.cardTitle} numberOfLines={2}>{card.title}</Text>
      <Text style={ui.cardMeta} numberOfLines={1}>{meta || [TYPE_META[card.type]?.label, card.year].filter(Boolean).join(' · ')}</Text>
    </TouchableOpacity>
  );
}

// Una estrella rellena entera, a medias o vacía (la mitad se ve recortada de verdad)
function StarIcon({ fill, size, color }) {
  return (
    <View style={{ width: size, height: size }}>
      <MaterialIcons name="star" size={size} color={C.surface2} style={{ position: 'absolute' }} />
      {fill > 0 ? (
        <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: size * fill, overflow: 'hidden' }}>
          <MaterialIcons name="star" size={size} color={color} />
        </View>
      ) : null}
    </View>
  );
}

// Nota de 1 a 10 como 5 estrellas con medias. Se desliza el dedo por encima y cambia en directo;
// tocar la nota que ya tienes la quita.
export function Stars({ value = 0, onChange, onPreview, size = 38, color = C.gold }) {
  const [preview, setPreviewState] = React.useState(null);
  const pv = React.useRef(onPreview);
  pv.current = onPreview;
  const setPreview = (v) => { setPreviewState(v); if (pv.current) pv.current(v); };
  const origin = React.useRef(0);
  const moved = React.useRef(false);
  const last = React.useRef(null);
  const valueRef = React.useRef(value);
  valueRef.current = value;
  const cb = React.useRef(onChange);
  cb.current = onChange;
  const step = size + 2;
  const at = (pageX) => Math.max(1, Math.min(10, Math.ceil((pageX - origin.current) / (step / 2))));
  const pan = React.useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      origin.current = e.nativeEvent.pageX - e.nativeEvent.locationX;
      moved.current = false;
      last.current = at(e.nativeEvent.pageX);
      setPreview(last.current);
    },
    onPanResponderMove: (e, g) => {
      if (Math.abs(g.dx) > 4) moved.current = true;
      last.current = at(e.nativeEvent.pageX);
      setPreview(last.current);
    },
    onPanResponderRelease: () => {
      const v = last.current;
      setPreview(null);
      if (!cb.current || !v) return;
      cb.current(!moved.current && v === valueRef.current ? 0 : v);
    },
    onPanResponderTerminate: () => setPreview(null),
  }), [step]);
  const shown = preview ?? value;
  const row = (
    <View style={{ flexDirection: 'row' }} pointerEvents="none">
      {[1, 2, 3, 4, 5].map((i) => (
        <View key={i} style={{ marginRight: 2 }}>
          <StarIcon fill={shown >= i * 2 ? 1 : shown === i * 2 - 1 ? 0.5 : 0} size={size} color={color} />
        </View>
      ))}
    </View>
  );
  if (!onChange) return row;
  return <View {...pan.panHandlers} style={{ paddingVertical: 6 }}>{row}</View>;
}

// Estrellas de solo lectura, siempre con el número al lado
export function StarsView({ value = 0, size = 14, color = C.gold, style, number = true }) {
  if (!value) return null;
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center' }, style]}>
      {number ? <Text style={{ color, fontWeight: '800', fontSize: Math.max(11, size * 0.85), marginRight: 4 }}>{value}</Text> : null}
      {[1, 2, 3, 4, 5].map((i) => (
        <View key={i} style={{ marginRight: 1 }}>
          <StarIcon fill={value >= i * 2 ? 1 : value === i * 2 - 1 ? 0.5 : 0} size={size} color={color} />
        </View>
      ))}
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
  typeTag: { flexDirection: 'row', alignItems: 'center', borderRadius: 6, paddingHorizontal: 5, paddingVertical: 2 },
  typeTagText: { color: '#0F0F11', fontSize: 9, fontWeight: '900', marginLeft: 3 },
  cardTitle: { color: C.text, fontSize: 13, fontWeight: '700', marginTop: 6 },
  cardMeta: { color: C.muted, fontSize: 12, marginTop: 1 },
});
