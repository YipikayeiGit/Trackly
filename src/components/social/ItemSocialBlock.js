import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, Image, StyleSheet, Linking, ScrollView } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { auth } from '../../config/firebase';
import { C } from '../../config/theme';
import { friendsRatingsFor } from '../../services/socialService';
import { getCommunityRatings } from '../../services/discoverService';
import { fetchFromTMDB } from '../../config/secureConfig';
import Avatar from './Avatar';
import RecommendModal from './RecommendModal';
import { tr, locale } from '../../i18n/tr';

// ---------- Puntuaciones de la gente (sin medias: cada nota cuenta) ----------
export function Ratings({ type, id, bare = false }) {
  const [friends, setFriends] = useState([]);
  const [counts, setCounts] = useState(null);

  useEffect(() => {
    let alive = true;
    if (id === undefined || id === null) return;
    friendsRatingsFor(type, id).then((f) => alive && setFriends(f)).catch(() => {});
    getCommunityRatings(type, id).then((c) => alive && setCounts(c)).catch(() => {});
    return () => { alive = false; };
  }, [type, id]);

  const rated = friends.filter((f) => f.rating);
  const others = friends.length - rated.length;
  const total = counts ? counts.reduce((a, b) => a + b, 0) : 0;
  const max = counts ? Math.max(...counts, 1) : 1;
  if (!rated.length && !others && !total) return null;

  return (
    <View style={bare ? null : styles.card}>
      {bare ? null : <Text style={styles.cardTitle}>{tr("Lo que opina la gente")}</Text>}
      {(rated.length > 0 || others > 0) && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingVertical: 6 }}>
          {rated.map((f) => (
            <View key={f.id} style={styles.friendChip}>
              <Avatar name={f.name} photo={f.photo} size={26} />
              <Text style={styles.friendName} numberOfLines={1}>{f.name}</Text>
              <View style={styles.scorePill}><Text style={styles.scoreText}>{f.rating}</Text></View>
            </View>
          ))}
          {others > 0 && (
            <View style={styles.friendChip}>
              <MaterialIcons name="group" size={18} color={C.muted} />
              <Text style={styles.friendName}>{tr("{0} sin nota", [others])}</Text>
            </View>
          )}
        </ScrollView>
      )}
      {total > 0 && (
        <View style={styles.histRow}>
          <View style={styles.hist}>
            {counts.map((n, i) => (
              <View key={i} style={styles.barCol}>
                <View style={[styles.bar, { height: 4 + (n / max) * 26, backgroundColor: n ? (i >= 7 ? C.gold : i >= 4 ? '#C9A46B' : C.faint) : C.border }]} />
                <Text style={styles.barLabel}>{i + 1}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.histNote}>{tr("{0} {1} en Trackly", [total, total === 1 ? tr('nota') : tr('notas')])}</Text>
        </View>
      )}
    </View>
  );
}

// ---------- Tráiler (se abre en YouTube) ----------
const pickTrailer = (videos) => {
  const yt = (videos || []).filter((v) => v && v.site === 'YouTube' && v.key);
  const score = (v) => (v.type === 'Trailer' ? 4 : v.type === 'Teaser' ? 2 : 0) + (v.official ? 1 : 0) + (v.iso_639_1 === 'es' ? 3 : 0);
  return yt.sort((a, b) => score(b) - score(a))[0] || null;
};

function Trailer({ type, id, videos }) {
  const [fetched, setFetched] = useState(null);
  const initial = useMemo(() => pickTrailer(videos), [videos]);

  useEffect(() => {
    let alive = true;
    if (initial || !id || (type !== 'movie' && type !== 'tv')) return;
    fetchFromTMDB(`/${type}/${id}/videos`, { language: locale(), include_video_language: 'es,en,null' })
      .then((d) => alive && setFetched(pickTrailer(d?.results)))
      .catch(() => {});
    return () => { alive = false; };
  }, [initial, type, id]);

  const video = initial || fetched;
  if (!video) return null;
  const open = () => Linking.openURL(`https://www.youtube.com/watch?v=${video.key}`).catch(() => {});
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{tr("Tráiler")}</Text>
      <TouchableOpacity activeOpacity={0.85} onPress={open} style={styles.trailer}>
        <Image source={{ uri: `https://img.youtube.com/vi/${video.key}/hqdefault.jpg` }} style={styles.trailerImg} />
        <View style={styles.play}><MaterialIcons name="play-arrow" size={40} color="#fff" /></View>
        <Text style={styles.trailerName} numberOfLines={1}>{video.name}</Text>
      </TouchableOpacity>
    </View>
  );
}

// Bloque que se añade al final de cada ficha
export default function ItemSocialBlock({ type, item, videos }) {
  const [showRecommend, setShowRecommend] = useState(false);
  const canRecommend = !!auth.currentUser && !auth.currentUser.isAnonymous;
  if (!item || item.id === undefined || item.id === null) return null;
  return (
    <View style={styles.wrap}>
      <Ratings type={type} id={item.id} />
      {canRecommend && (
        <TouchableOpacity style={styles.recommend} onPress={() => setShowRecommend(true)} activeOpacity={0.85}>
          <MaterialIcons name="send" size={20} color="#fff" />
          <Text style={styles.recommendText}>{tr("Recomendar a un amigo")}</Text>
        </TouchableOpacity>
      )}
      <Trailer type={type} id={item.id} videos={videos} />
      <RecommendModal visible={showRecommend} type={type} item={item} onClose={() => setShowRecommend(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingBottom: 24 },
  card: { backgroundColor: C.surface, borderRadius: 14, padding: 14, marginTop: 14 },
  cardTitle: { color: C.text, fontSize: 16, fontWeight: '700', marginBottom: 4 },
  friendChip: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface2, borderRadius: 20, paddingVertical: 4, paddingLeft: 4, paddingRight: 6, marginRight: 8 },
  friendName: { color: C.text, fontSize: 13, marginHorizontal: 6, maxWidth: 90 },
  scorePill: { backgroundColor: C.gold, borderRadius: 10, minWidth: 22, paddingHorizontal: 5, height: 20, alignItems: 'center', justifyContent: 'center' },
  scoreText: { color: '#1A1A1E', fontWeight: '800', fontSize: 12 },
  histRow: { flexDirection: 'row', alignItems: 'flex-end', marginTop: 10 },
  hist: { flexDirection: 'row', alignItems: 'flex-end', flex: 1 },
  barCol: { flex: 1, alignItems: 'center' },
  bar: { width: 12, borderRadius: 3 },
  barLabel: { color: C.faint, fontSize: 10, marginTop: 3 },
  histNote: { color: C.muted, fontSize: 11, marginLeft: 10, textAlign: 'right' },
  recommend: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: C.accent, borderRadius: 12, paddingVertical: 13, marginTop: 14 },
  recommendText: { color: '#fff', fontWeight: '700', fontSize: 15, marginLeft: 8 },
  trailer: { borderRadius: 10, overflow: 'hidden', marginTop: 6, aspectRatio: 16 / 9, backgroundColor: '#000' },
  trailerImg: { width: '100%', height: '100%' },
  play: { position: 'absolute', top: '50%', left: '50%', marginLeft: -32, marginTop: -32, width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(229,83,61,0.9)', alignItems: 'center', justifyContent: 'center' },
  trailerName: { position: 'absolute', left: 10, right: 10, bottom: 8, color: '#fff', fontSize: 12, textShadowColor: '#000', textShadowRadius: 4 },
});
