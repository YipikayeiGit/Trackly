import React, { useState } from 'react';
import { Modal, View, Text, TouchableOpacity, ScrollView, Image, StyleSheet, ActivityIndicator } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { C, imageUrl, openItem, normalizeItem } from '../../config/theme';
import { GENRES, GAME_GENRES, BOOK_GENRES, pickWhatToWatch, pickGame, pickBook } from '../../services/catalogService';
import { getPublicLists } from '../../services/discoverService';
import { saveItem } from '../../services/storageService';
import { useLibraryStatus } from '../../services/libraryStatus';
import { StatusBadge } from './UI';
import { tr } from '../../i18n/tr';

const DURATIONS = {
  movie: [[0, 'Me da igual'], [105, 'Menos de 1 h 45'], [135, 'Menos de 2 h 15']],
  tv: [[0, 'Me da igual'], [35, 'Episodios cortos']],
  game: [[0, 'Me da igual'], [10, 'Menos de 10 h'], [25, 'Menos de 25 h']],
  book: null,
};
const TYPE_LABEL = { movie: 'Película', tv: 'Serie', game: 'Juego', book: 'Libro' };
const TITLE = { movie: '¿Qué veo hoy?', tv: '¿Qué veo hoy?', game: '¿A qué juego hoy?', book: '¿Qué leo ahora?' };
// Géneros de cada tipo como { name, value }
const genresFor = (t) => (t === 'game' ? GAME_GENRES.map((g) => ({ name: g.name, value: g.id }))
  : t === 'book' ? BOOK_GENRES.map((g) => ({ name: g.name, value: g.q }))
    : GENRES.filter((g) => g[t]).map((g) => ({ name: g.name, value: g[t] })));
const SOURCES = [['any', 'Me da igual'], ['pending', 'De mis pendientes'], ['new', 'Algo nuevo']];

const Pill = ({ on, label, onPress }) => (
  <TouchableOpacity onPress={onPress} style={[styles.pill, on && styles.pillOn]} activeOpacity={0.8}>
    <Text style={[styles.pillText, on && { color: C.bg }]}>{label}</Text>
  </TouchableOpacity>
);

// "¿Qué veo hoy?": eliges tipo, género, duración y de dónde, y te da uno al azar a tu gusto
export default function WhatToWatch({ visible, onClose, navigation, userData, types }) {
  const avail = ['movie', 'tv', 'game', 'book'].filter((t) => !types || !types.length || types.includes(t));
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
      let r = null;
      if (type === 'game') r = await pickGame({ genre, maxHours: dur, source, exclude }, userData);
      else if (type === 'book') {
        let pool = [];
        if (!genre && source !== 'pending') {
          const lists = await getPublicLists().catch(() => ({}));
          pool = Object.values(lists || {}).filter((l) => l?.type === 'book').flatMap((l) => (l.items || []).map((item) => ({ item, list: l.title })));
        }
        r = await pickBook({ genre, source, exclude, pool }, userData);
      } else r = await pickWhatToWatch({ type, genre, maxRuntime: dur, source, exclude }, userData);
      if (r) { setResult(r); setShown([...exclude, r.raw.id]); } else { setResult(null); setEmpty(true); }
    } catch (e) {
      setEmpty(true);
    }
    setLoading(false);
  };
  const close = () => { setResult(null); setEmpty(false); setShown([]); onClose(); };
  const genres = genresFor(type);
  const d = result?.raw;
  const year = String(d?.release_date || d?.first_air_date || d?.released || '').slice(0, 4);
  const rt = result?.runtime ? (type === 'movie' ? tr("{0} h {1} min", [Math.floor(result.runtime / 60), result.runtime % 60]) : tr("{0} min por episodio", [result.runtime]))
    : result?.hours ? tr("Unas {0} h", [result.hours]) : null;
  const poster = result?.card?.image || (d?.poster_path ? imageUrl(d.poster_path, 'w342') : null);
  const score = d?.vote_average ? tr("★ {0} TMDB", [Number(d.vote_average).toFixed(1).replace('.', ',')]) : d?.rating && type === 'game' ? tr("★ {0} IGDB", [(Number(d.rating) / 10).toFixed(1).replace('.', ',')]) : null;
  const blurb = d?.overview || d?.summary || d?.description || '';

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <TouchableOpacity style={styles.bg} activeOpacity={1} onPress={close} />
      <View style={styles.sheet}>
        <View style={styles.headRow}>
          <MaterialIcons name="casino" size={22} color={C.accent} />
          <Text style={styles.title}>{tr(TITLE[type])}</Text>
          <TouchableOpacity onPress={close} hitSlop={10}><MaterialIcons name="close" size={22} color={C.muted} /></TouchableOpacity>
        </View>

        {result || loading || empty ? (
          <View style={{ minHeight: 260, justifyContent: 'center' }}>
            {loading ? <ActivityIndicator color={C.accent} size="large" /> : empty ? (
              <Text style={styles.empty}>{tr("No he encontrado nada con esos filtros. Prueba a quitar alguno.")}</Text>
            ) : (
              <View>
                <TouchableOpacity style={styles.result} activeOpacity={0.85} onPress={() => { close(); openItem(navigation, type, d); }}>
                  <View>
                    {poster ? <Image source={{ uri: poster }} style={styles.poster} /> : <View style={styles.poster} />}
                    <StatusBadge status={statusOf(type, d.id)} size={28} onAdd={() => saveItem(type, normalizeItem(type, d), 'Watchlist').catch(() => {})} style={{ position: 'absolute', right: 6, bottom: 6 }} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 14 }}>
                    <Text style={styles.rTitle} numberOfLines={3}>{d.title || d.name}</Text>
                    <Text style={styles.rMeta}>{[year, rt].filter(Boolean).join(' · ')}</Text>
                    {score ? <Text style={styles.rMeta}>{score}</Text> : null}
                    <View style={styles.reason}><MaterialIcons name="auto-awesome" size={14} color={C.gold} /><Text style={styles.reasonText}>{result.reason}</Text></View>
                    {blurb ? <Text style={styles.rOverview} numberOfLines={4}>{blurb}</Text> : null}
                  </View>
                </TouchableOpacity>
              </View>
            )}
            <View style={styles.btnRow}>
              <TouchableOpacity style={[styles.btn, styles.btnGhost]} onPress={() => { setResult(null); setEmpty(false); }}>
                <Text style={styles.btnGhostText}>{tr("Filtros")}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.btn} onPress={() => roll(true)} disabled={loading}>
                <MaterialIcons name="refresh" size={18} color="#fff" />
                <Text style={styles.btnText}>{tr("Otra")}</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View>
            {avail.length > 1 ? (
              <View style={[styles.wrap, { marginTop: 8 }]}>
                {avail.map((t) => <Pill key={t} on={type === t} label={tr(TYPE_LABEL[t])} onPress={() => { setType(t); setGenre(null); setDur(0); }} />)}
              </View>
            ) : null}
          <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
            <Text style={styles.label}>{tr("Género")}</Text>
            <View style={styles.wrap}>
              <Pill on={!genre} label={tr("A mi gusto")} onPress={() => setGenre(null)} />
              {genres.map((g) => <Pill key={g.name} on={genre === g.value} label={g.name} onPress={() => setGenre(g.value)} />)}
            </View>
            {DURATIONS[type] ? (
              <>
                <Text style={styles.label}>{tr("Duración")}</Text>
                <View style={styles.wrap}>
                  {DURATIONS[type].map(([v, l]) => <Pill key={v} on={dur === v} label={tr(l)} onPress={() => setDur(v)} />)}
                </View>
              </>
            ) : null}
            <Text style={styles.label}>{tr("De dónde")}</Text>
            <View style={styles.wrap}>
              {SOURCES.map(([v, l]) => <Pill key={v} on={source === v} label={tr(l)} onPress={() => setSource(v)} />)}
            </View>
          </ScrollView>
          </View>
        )}

        {!result && !loading && !empty ? (
          <TouchableOpacity style={[styles.btn, styles.btnMain]} onPress={() => roll(false)}>
            <MaterialIcons name="casino" size={18} color="#fff" />
            <Text style={styles.btnText}>{tr("Sorpréndeme")}</Text>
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
  btnMain: { flex: 0, alignSelf: 'stretch', marginTop: 14, minHeight: 48 },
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
