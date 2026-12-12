import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, Image, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { auth } from '../../config/firebase';
import { C, TYPE_META, relativeTime, openItem } from '../../config/theme';
import { getEnabledTypes, getFriends, buildActivity } from '../../services/socialService';
import { getMyGamification, getNewsFor } from '../../services/discoverService';
import { openNews } from '../../screens/nuevo/NewsScreen';
import Avatar from './Avatar';
import RecommendationsStrip from './RecommendationsStrip';

// Franja "Para ti" de Inicio: recomendaciones, misión de temporada,
// noticias de lo que sigues y lo último de tus amigos. Ocupa poco: es una fila.
export default function HomeForYou({ navigation }) {
  const [season, setSeason] = useState(null);
  const [news, setNews] = useState([]);
  const [activity, setActivity] = useState([]);
  const isGuest = !auth.currentUser || auth.currentUser.isAnonymous;

  useFocusEffect(useCallback(() => {
    let alive = true;
    (async () => {
      try {
        const types = await getEnabledTypes();
        const [g, n, friends] = await Promise.all([
          getMyGamification().catch(() => null),
          getNewsFor(types).catch(() => []),
          isGuest ? [] : getFriends().catch(() => []),
        ]);
        if (!alive) return;
        const s = g?.seasons?.find((x) => x.active) || null;
        setSeason(s ? { ...s, next: g.missions.find((m) => m.season === s.id && !m.completed) } : null);
        const matched = n.filter((x) => x.matched);
        setNews((matched.length ? matched : n).slice(0, 3));
        setActivity(buildActivity(friends, types, 4));
      } catch (e) { /* la franja es opcional */ }
    })();
    return () => { alive = false; };
  }, [isGuest]));

  const hasRow = season || news.length || activity.length;
  return (
    <View style={styles.wrap}>
      {!isGuest ? <RecommendationsStrip navigation={navigation} /> : null}
      {hasRow ? (
        <>
          <Text style={styles.title}>Para ti</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
            {season ? (
              <TouchableOpacity style={[styles.card, { borderColor: season.color || C.accent }]} onPress={() => navigation.navigate('Missions')} activeOpacity={0.85}>
                <View style={styles.cardTop}>
                  <MaterialIcons name={season.badge?.icon || 'flag'} size={18} color={season.color || C.accent} />
                  <Text style={[styles.kicker, { color: season.color || C.accent }]}>MISIÓN · {season.daysLeft} DÍAS</Text>
                </View>
                <Text style={styles.cardTitle} numberOfLines={2}>{season.title}</Text>
                <Text style={styles.cardText} numberOfLines={2}>
                  {season.done ? '¡Temporada completada!' : season.next ? season.next.description : season.description}
                </Text>
                <Text style={styles.cardFoot}>{Math.min(season.completedMissions, season.required)}/{season.required} misiones</Text>
              </TouchableOpacity>
            ) : null}
            {news.map((n) => (
              <TouchableOpacity key={n.link} style={styles.card} onPress={() => openNews(n)} activeOpacity={0.85}>
                {n.image ? <Image source={{ uri: n.image }} style={styles.newsImg} /> : null}
                <Text style={[styles.kicker, { color: C.blue }]} numberOfLines={1}>{n.matched ? `NOTICIA · ${n.matched.toUpperCase()}` : `NOTICIA · ${n.source.toUpperCase()}`}</Text>
                <Text style={styles.cardTitle} numberOfLines={n.image ? 2 : 4}>{n.title}</Text>
              </TouchableOpacity>
            ))}
            {activity.map((a) => (
              <TouchableOpacity key={a.aid} style={styles.card} onPress={() => openItem(navigation, a.type, a.item)} activeOpacity={0.85}>
                <View style={styles.cardTop}>
                  <Avatar name={a.ownerName} photo={a.ownerPhoto} size={20} />
                  <Text style={styles.who} numberOfLines={1}>{a.ownerName} · {relativeTime(a.t)}</Text>
                </View>
                <View style={{ flexDirection: 'row', marginTop: 8 }}>
                  {a.image ? <Image source={{ uri: a.image }} style={styles.miniPoster} /> : null}
                  <View style={{ flex: 1, marginLeft: a.image ? 8 : 0 }}>
                    <Text style={styles.cardText}>{a.done ? TYPE_META[a.type].done : TYPE_META[a.type].doing}</Text>
                    <Text style={styles.cardTitle} numberOfLines={3}>{a.title}</Text>
                    {a.rating ? <Text style={styles.rating}>★ {a.rating}/10</Text> : null}
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </>
      ) : null}
      <Text style={styles.explore}>Explorar</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: -16, paddingBottom: 4 },
  title: { color: C.text, fontSize: 17, fontWeight: '700', marginTop: 14, marginBottom: 8, paddingHorizontal: 16 },
  card: { width: 200, minHeight: 150, backgroundColor: C.surface, borderRadius: 14, padding: 12, marginRight: 10, borderWidth: 1, borderColor: 'transparent' },
  cardTop: { flexDirection: 'row', alignItems: 'center' },
  kicker: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6, marginLeft: 6, flexShrink: 1 },
  cardTitle: { color: C.text, fontWeight: '700', fontSize: 14, marginTop: 6, lineHeight: 18 },
  cardText: { color: C.muted, fontSize: 12, marginTop: 4, lineHeight: 16 },
  cardFoot: { color: C.faint, fontSize: 11, marginTop: 'auto', paddingTop: 6 },
  newsImg: { width: '100%', height: 70, borderRadius: 8, marginBottom: 8, backgroundColor: C.surface2 },
  who: { color: C.muted, fontSize: 11, marginLeft: 6, flex: 1 },
  miniPoster: { width: 46, height: 68, borderRadius: 6, backgroundColor: C.surface2 },
  rating: { color: C.gold, fontSize: 12, fontWeight: '700', marginTop: 4 },
  explore: { color: C.text, fontSize: 17, fontWeight: '700', marginTop: 16, marginBottom: 4, paddingHorizontal: 16 },
});
