import React, { useState } from 'react';
import { Modal, View, Text, TouchableOpacity, ScrollView, Image, StyleSheet, ActivityIndicator } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { C, imageUrl, openItem, normalizeItem } from '../../config/theme';
import { GENRES, pickWhatToWatch } from '../../services/catalogService';
import { saveItem } from '../../services/storageService';
import { useLibraryStatus } from '../../services/libraryStatus';
import { StatusBadge } from './UI';

const DURATIONS = {
  movie: [[0, 'Me da igual'], [105, 'Menos de 1 h 45'], [135, 'Menos de 2 h 15']],
  tv: [[0, 'Me da igual'], [35, 'Episodios cortos']],
};
const SOURCES = [['any', 'Me da igual'], ['pending', 'De mis pendientes'], ['new', 'Algo nuevo']];

const Pill = ({ on, label, onPress }) => (
  <TouchableOpacity onPress={onPress} style={[styles.pill, on && styles.pillOn]} activeOpacity={0.8}>
    <Text style={[styles.pillText, on && { color: C.bg }]}>{label}</Text>
  </TouchableOpacity>
);

// "¿Qué veo hoy?": eliges tipo, género, duración y de dónde, y te da uno al azar a tu gusto
export default function WhatToWatch({ visible, onClose, navigation, userData, types }) {
  const avail = ['movie', 'tv'].filter((t) => !types || !types.length || types.includes(t));
  const [type, setType] = useState(avail[0] || 'movie');
  const [genre, setGenre] = useState(null);
  const [dur, setDur] = useState(0);
  const [source, setSource] = useState('any');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [shown, setShown] = useState([]);
  const [empty, setEmpty] = useState(false);
  const statusOf = useLibraryStatus();

  const roll = async (again) => {
    setLoading(true);
    setEmpty(false);
    const exclude = again ? shown : [];
    try {
      const r = await pickWhatToWatch({ type, genre, maxRuntime: dur, source, exclude }, userData);
      if (r) { setResult(r); setShown([...exclude, r.raw.id]); } else { setResult(null); setEmpty(true); }
    } catch (e) {
      setEmpty(true);
    }
    setLoading(false);
  };
  const close = () => { setResult(null); setEmpty(false); setShown([]); onClose(); };
  const genres = GENRES.filter((g) => g[type]);
  const d = result?.raw;
  const year = (d?.release_date || d?.first_air_date || '').slice(0, 4);
  const rt = result?.runtime ? (type === 'movie' ? `${Math.floor(result.runtime / 60)} h ${result.runtime % 60} min` : `${result.runtime} min por episodio`) : null;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <TouchableOpacity style={styles.bg} activeOpacity={1} onPress={close} />
      <View style={styles.sheet}>
        <View style={styles.headRow}>
          <MaterialIcons name="casino" size={22} color={C.accent} />
          <Text style={styles.title}>¿Qué veo hoy?</Text>
          <TouchableOpacity onPress={close} hitSlop={10}><MaterialIcons name="close" size={22} color={C.muted} /></TouchableOpacity>
        </View>

        {result || loading || empty ? (
          <View style={{ minHeight: 260, justifyContent: 'center' }}>
            {loading ? <ActivityIndicator color={C.accent} size="large" /> : empty ? (
              <Text style={styles.empty}>No he encontrado nada con esos filtros. Prueba a quitar alguno.</Text>
            ) : (
              <View>
                <TouchableOpacity style={styles.result} activeOpacity={0.85} onPress={() => { close(); openItem(navigation, type, d); }}>
                  <View>
                    <Image source={{ uri: imageUrl(d.poster_path, 'w342') }} style={styles.poster} />
                    <StatusBadge status={statusOf(type, d.id)} size={28} onAdd={() => saveItem(type, normalizeItem(type, d), 'Watchlist').catch(() => {})} style={{ position: 'absolute', right: 6, bottom: 6 }} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 14 }}>
                    <Text style={styles.rTitle} numberOfLines={3}>{d.title || d.name}</Text>
                    <Text style={styles.rMeta}>{[year, rt].filter(Boolean).join(' · ')}</Text>
                    {d.vote_average ? <Text style={styles.rMeta}>★ {Number(d.vote_average).toFixed(1).replace('.', ',')} TMDB</Text> : null}
                    <View style={styles.reason}><MaterialIcons name="auto-awesome" size={14} color={C.gold} /><Text style={styles.reasonText}>{result.reason}</Text></View>
                    <Text style={styles.rOverview} numberOfLines={4}>{d.overview}</Text>
                  </View>
                </TouchableOpacity>
              </View>
            )}
            <View style={styles.btnRow}>
              <TouchableOpacity style={[styles.btn, styles.btnGhost]} onPress={() => { setResult(null); setEmpty(false); }}>
                <Text style={styles.btnGhostText}>Filtros</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.btn} onPress={() => roll(true)} disabled={loading}>
                <MaterialIcons name="refresh" size={18} color="#fff" />
                <Text style={styles.btnText}>Otra</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
            {avail.length > 1 ? (
              <>
                <Text style={styles.label}>Qué</Text>
                <View style={styles.wrap}>
                  {avail.map((t) => <Pill key={t} on={type === t} label={t === 'movie' ? 'Película' : 'Serie'} onPress={() => { setType(t); setGenre(null); setDur(0); }} />)}
                </View>
              </>
            ) : null}
            <Text style={styles.label}>Género</Text>
            <View style={styles.wrap}>
              <Pill on={!genre} label="A mi gusto" onPress={() => setGenre(null)} />
              {genres.map((g) => <Pill key={g.name} on={genre === g[type]} label={g.name} onPress={() => setGenre(g[type])} />)}
            </View>
            <Text style={styles.label}>Duración</Text>
            <View style={styles.wrap}>
              {DURATIONS[type].map(([v, l]) => <Pill key={v} on={dur === v} label={l} onPress={() => setDur(v)} />)}
            </View>
            <Text style={styles.label}>De dónde</Text>
            <View style={styles.wrap}>
              {SOURCES.map(([v, l]) => <Pill key={v} on={source === v} label={l} onPress={() => setSource(v)} />)}
            </View>
          </ScrollView>
        )}

        {!result && !loading && !empty ? (
          <TouchableOpacity style={[styles.btn, { marginTop: 14 }]} onPress={() => roll(false)}>
            <MaterialIcons name="casino" size={18} color="#fff" />
            <Text style={styles.btnText}>Sorpréndeme</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, paddingBottom: 60 },
  headRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  title: { color: C.text, fontSize: 20, fontWeight: '800', flex: 1, marginLeft: 8 },
  label: { color: C.muted, fontWeight: '700', fontSize: 13, marginTop: 14, marginBottom: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  pill: { backgroundColor: C.surface2, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7, marginRight: 8, marginBottom: 8 },
  pillOn: { backgroundColor: C.text },
  pillText: { color: C.text, fontWeight: '600', fontSize: 13 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: C.accent, borderRadius: 12, paddingVertical: 13, flex: 1 },
  btnText: { color: '#fff', fontWeight: '800', marginLeft: 6, fontSize: 15 },
  btnGhost: { backgroundColor: C.surface2, marginRight: 10 },
  btnGhostText: { color: C.text, fontWeight: '700' },
  btnRow: { flexDirection: 'row', marginTop: 16 },
  result: { flexDirection: 'row', marginTop: 8 },
  poster: { width: 120, height: 180, borderRadius: 12, backgroundColor: C.surface2 },
  rTitle: { color: C.text, fontSize: 18, fontWeight: '800' },
  rMeta: { color: C.muted, marginTop: 3, fontSize: 13 },
  reason: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  reasonText: { color: C.gold, fontSize: 12, fontWeight: '700', marginLeft: 4, flexShrink: 1 },
  rOverview: { color: C.muted, fontSize: 12, marginTop: 8, lineHeight: 17 },
  empty: { color: C.muted, textAlign: 'center', paddingHorizontal: 20 },
});
