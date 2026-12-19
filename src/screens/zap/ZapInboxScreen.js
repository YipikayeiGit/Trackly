import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Image, Modal, TextInput, Alert, ActivityIndicator } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, imageUrl, relativeTime, TYPE_META } from '../../config/theme';
import { useZap, acceptGroup, dismissGroup, ignoreGroup, episodesOf } from '../../services/zapService';
import { Stars } from '../../components/nuevo/UI';
import ZapIcon from '../../components/zap/ZapIcon';
import { tr } from '../../i18n/tr';

// "T3 · E4 y E5", "T2 · E10 a E13", "T1 · E2, T2 · E1"
export const episodesText = (g) => {
  const eps = episodesOf(g);
  if (!eps.length) return '';
  const bySeason = new Map();
  eps.forEach((e) => bySeason.set(e.season, [...(bySeason.get(e.season) || []), e.episode]));
  const parts = [...bySeason.entries()].map(([s, list]) => {
    const u = [...new Set(list)].sort((a, b) => a - b);
    const consecutive = u.length > 2 && u[u.length - 1] - u[0] === u.length - 1;
    if (u.length === 1) return tr('T{0} · E{1}', [s, u[0]]);
    if (consecutive) return tr('T{0} · E{1} a E{2}', [s, u[0], u[u.length - 1]]);
    return tr('T{0} · E{1}', [s, u.slice(0, -1).join(', E') + tr(' y E') + u[u.length - 1]]);
  });
  return parts.join(', ');
};

const whatText = (g) => {
  if (g.type !== 'tv') return tr('Vista entera');
  const t = episodesText(g);
  const n = episodesOf(g).length;
  return t ? (n === 1 ? tr('{0} visto', [t]) : tr('{0} vistos', [t])) : tr('Capítulos vistos');
};

// Bandeja "Visto en Zap TV": nada entra en la biblioteca hasta que dices que lo has visto tú
export default function ZapInboxScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const z = useZap();
  const [rateFor, setRateFor] = useState(null);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(null);
  const [toast, setToast] = useState(null);

  const flash = (text) => { setToast(text); setTimeout(() => setToast(null), 2600); };

  const run = async (g, fn, okText) => {
    setBusy(g.key);
    try { await fn(); if (okText) flash(okText); } catch (e) {
      Alert.alert(tr('No se pudo guardar'), e.message === 'noid'
        ? tr('No encontramos este título en el catálogo. Búscalo y márcalo a mano.')
        : tr('Comprueba tu conexión e inténtalo de nuevo.'));
    } finally { setBusy(null); }
  };

  const mine = (g) => {
    if (g.type === 'movie') { setRateFor(g); setRating(0); setComment(''); return; }
    run(g, () => acceptGroup(g), tr('{0} → Viendo. {1} marcados como vistos.', [g.title, episodesText(g) || tr('Capítulos')]));
  };

  const saveRating = async () => {
    const g = rateFor;
    setRateFor(null);
    await run(g, () => acceptGroup(g, { rating, comment }), tr('{0} añadida a Vistas', [g.title]));
  };

  const ignoredCount = (z.prefs?.ignored || []).length;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 + insets.bottom }}>
        <Text style={styles.intro}>{tr('Nada se añade a tu biblioteca hasta que digas que lo has visto tú.')}</Text>
        {!z.inbox.length ? (
          <View style={styles.empty}>
            <ZapIcon size={56} />
            <Text style={styles.emptyTitle}>{tr('Todo revisado')}</Text>
            <Text style={styles.emptyText}>{tr('Cuando termines algo en Zap TV aparecerá aquí.')}</Text>
          </View>
        ) : z.inbox.map((g) => (
          <View key={g.key} style={styles.card}>
            <TouchableOpacity style={{ flexDirection: 'row' }} activeOpacity={0.85} disabled={!g.tmdbId}
              onPress={() => navigation.navigate(TYPE_META[g.type].route, { item: { id: g.tmdbId, title: g.title, name: g.title, poster_path: g.poster } })}>
              {g.poster ? <Image source={{ uri: imageUrl(g.poster, 'w154') }} style={styles.poster} /> : <View style={styles.poster} />}
              <View style={{ flex: 1, marginLeft: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text style={[styles.tag, { color: TYPE_META[g.type].color }]}>{TYPE_META[g.type].label}</Text>
                  {g.year ? <Text style={styles.year}>{g.year}</Text> : null}
                </View>
                <Text style={styles.title} numberOfLines={2}>{g.title}</Text>
                <Text style={styles.what}>{whatText(g)}</Text>
                <Text style={styles.when}>{relativeTime(g.at)} · {g.events[0] && (z.links.find((l) => l.id === g.events[0].linkId)?.deviceName || 'Zap TV')}</Text>
              </View>
            </TouchableOpacity>
            {busy === g.key ? <ActivityIndicator color={C.accent} style={{ marginTop: 14 }} /> : (
              <>
                <TouchableOpacity style={styles.yes} onPress={() => mine(g)}>
                  <MaterialIcons name="check" size={19} color="#fff" />
                  <Text style={styles.yesText}>{tr('Lo he visto yo')}</Text>
                </TouchableOpacity>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                  <TouchableOpacity style={styles.no} onPress={() => run(g, () => dismissGroup(g), tr('Quitado de la bandeja. No se apunta nada.'))}>
                    <MaterialIcons name="close" size={17} color={C.text} />
                    <Text style={styles.noText}>{tr('No es mío')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.no} onPress={() => run(g, () => ignoreGroup(g), tr('Ignorado: no volverá a aparecer.'))}>
                    <MaterialIcons name="block" size={17} color={C.text} />
                    <Text style={styles.noText}>{tr('Ignorar siempre')}</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        ))}
        <TouchableOpacity style={styles.footRow} onPress={() => navigation.navigate('ZapSettings')}>
          <MaterialIcons name="settings" size={16} color={C.faint} />
          <Text style={styles.foot}>{ignoredCount
            ? tr('{0} ignorados · gestiónalos en Ajustes de Zap TV', [ignoredCount])
            : tr('Ajustes de Zap TV')}</Text>
        </TouchableOpacity>
      </ScrollView>

      {toast ? <View style={[styles.toast, { bottom: 24 + insets.bottom }]}><Text style={styles.toastText}>{toast}</Text></View> : null}

      <Modal visible={!!rateFor} transparent animationType="slide" onRequestClose={() => setRateFor(null)}>
        <View style={styles.sheetBg}>
          <View style={[styles.sheet, { paddingBottom: 24 + insets.bottom }]}>
            <View style={styles.grip} />
            {rateFor ? (
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                {rateFor.poster ? <Image source={{ uri: imageUrl(rateFor.poster, 'w154') }} style={styles.sheetPoster} /> : <View style={styles.sheetPoster} />}
                <View style={{ flex: 1, marginLeft: 14 }}>
                  <Text style={styles.sheetKicker}>{tr('SE AÑADIRÁ A VISTAS')}</Text>
                  <Text style={styles.sheetTitle} numberOfLines={2}>{rateFor.title}</Text>
                  <Text style={styles.when}>{tr('Vista {0} en Zap TV', [relativeTime(rateFor.at)])}</Text>
                </View>
              </View>
            ) : null}
            <Text style={styles.sheetLabel}>{tr('¿Qué te ha parecido?')}</Text>
            <Stars value={rating} onChange={setRating} size={40} />
            <Text style={styles.sheetLabel}>{tr('Comentario')} <Text style={{ color: C.faint, fontWeight: '400' }}>{tr('(opcional)')}</Text></Text>
            <TextInput
              style={styles.input}
              value={comment}
              onChangeText={setComment}
              placeholder={tr('Añade un comentario corto para tus amigos')}
              placeholderTextColor={C.faint}
              maxLength={140}
              multiline
            />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
              <TouchableOpacity style={[styles.no, { height: 50 }]} onPress={() => setRateFor(null)}>
                <Text style={styles.noText}>{tr('Más tarde')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.yes, { flex: 2, marginTop: 0, height: 50 }]} onPress={saveRating}>
                <Text style={styles.yesText}>{tr('Guardar')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  intro: { color: C.muted, fontSize: 13, lineHeight: 19, marginBottom: 12 },
  empty: { alignItems: 'center', paddingVertical: 50 },
  emptyTitle: { color: C.text, fontWeight: '800', fontSize: 17, marginTop: 14 },
  emptyText: { color: C.muted, marginTop: 6, textAlign: 'center' },
  card: { backgroundColor: C.surface, borderRadius: 18, borderWidth: 1, borderColor: C.border, padding: 14, marginBottom: 12 },
  poster: { width: 64, height: 94, borderRadius: 10, backgroundColor: C.surface2 },
  tag: { fontSize: 11, fontWeight: '800', marginRight: 8 },
  year: { color: C.muted, fontSize: 12 },
  title: { color: C.text, fontSize: 16, fontWeight: '800', marginTop: 3 },
  what: { color: '#C9C6BF', fontSize: 13, marginTop: 4 },
  when: { color: C.faint, fontSize: 12, marginTop: 3 },
  yes: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: C.accent, borderRadius: 22, height: 44, marginTop: 14 },
  yesText: { color: '#fff', fontWeight: '800', fontSize: 15, marginLeft: 6 },
  no: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: C.surface2, borderRadius: 22, height: 44, borderWidth: 1, borderColor: C.border },
  noText: { color: C.text, fontWeight: '700', fontSize: 14, marginLeft: 5 },
  footRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  foot: { color: C.faint, fontSize: 13, marginLeft: 8 },
  toast: { position: 'absolute', left: 16, right: 16, backgroundColor: C.text, borderRadius: 14, padding: 14 },
  toastText: { color: C.bg, fontWeight: '700' },
  sheetBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20 },
  grip: { width: 40, height: 5, borderRadius: 3, backgroundColor: '#3A3A42', alignSelf: 'center', marginBottom: 16 },
  sheetPoster: { width: 60, height: 88, borderRadius: 10, backgroundColor: C.surface2 },
  sheetKicker: { color: C.green, fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  sheetTitle: { color: C.text, fontSize: 19, fontWeight: '800', marginTop: 3 },
  sheetLabel: { color: C.text, fontWeight: '700', fontSize: 15, marginTop: 18, marginBottom: 8 },
  input: { backgroundColor: C.surface2, borderRadius: 14, borderWidth: 1, borderColor: C.border, color: C.text, minHeight: 80, padding: 12, textAlignVertical: 'top' },
});
