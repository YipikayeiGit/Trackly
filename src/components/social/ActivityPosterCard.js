import React from 'react';
import { View, Text, TouchableOpacity, Image, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { C, TYPE_META, relativeTime } from '../../config/theme';
import { StarsView, StatusBadge } from '../nuevo/UI';
import { tr } from '../../i18n/tr';
import { useLibraryStatus } from '../../services/libraryStatus';
import { saveItem } from '../../services/storageService';
import { normalizeItem } from '../../config/theme';
import Avatar from './Avatar';

const VERB = {
  movie: ['vio', 'está viendo'],
  tv: ['terminó', 'está viendo'],
  game: ['terminó', 'juega a'],
  book: ['leyó', 'está leyendo'],
};

// Actividad de un amigo como cartel: lo que ha visto, su nota y su comentario
export default function ActivityPosterCard({ a, width, onPress, onAvatar, footer }) {
  const h = width * 1.5;
  const statusOf = useLibraryStatus();
  const st = statusOf(a.type, a.item?.id);
  return (
    <View style={{ width }}>
      <TouchableOpacity activeOpacity={0.9} onPress={onPress} style={[styles.poster, { height: h }]}>
        {a.image ? <Image source={{ uri: a.image }} style={StyleSheet.absoluteFill} /> : (
          <View style={[StyleSheet.absoluteFill, styles.noImg]}><MaterialIcons name={TYPE_META[a.type]?.icon || 'image'} size={34} color={C.faint} /></View>
        )}
        <LinearGradient colors={['rgba(0,0,0,0.55)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.85)']} locations={[0, 0.25, 0.55, 1]} style={StyleSheet.absoluteFill} />
        <TouchableOpacity style={styles.who} onPress={onAvatar} activeOpacity={0.8}>
          <Avatar name={a.ownerName} photo={a.ownerPhoto} size={24} style={styles.avatar} />
          <Text style={styles.whoText} numberOfLines={1}>{a.ownerName}</Text>
        </TouchableOpacity>
        {/* Comentario dentro de la carátula, bajo el nombre (así todas las tarjetas miden igual) */}
        {a.comment ? (
          <View style={styles.bubble}>
            <View style={styles.bubbleTip} />
            <Text style={styles.bubbleText} numberOfLines={3}>«{a.comment}»</Text>
          </View>
        ) : null}
        <View style={styles.bottom}>
          <Text style={styles.verb} numberOfLines={1}>{VERB[a.type] ? tr(VERB[a.type][a.done ? 0 : 1]) : ''} · {relativeTime(a.t)}</Text>
          {a.rating ? <StarsView value={a.rating} size={14} style={{ marginTop: 2 }} /> : null}
        </View>
        {a.item ? (
          <StatusBadge
            status={st}
            size={26}
            onAdd={() => saveItem(a.type, normalizeItem(a.type, a.item), 'Watchlist').catch(() => {})}
            style={{ position: 'absolute', right: 6, bottom: 6 }}
          />
        ) : null}
      </TouchableOpacity>
      <Text style={styles.title} numberOfLines={1}>{a.title}</Text>
      {footer}
    </View>
  );
}

const styles = StyleSheet.create({
  poster: { borderRadius: 12, overflow: 'hidden', backgroundColor: C.surface2 },
  noImg: { alignItems: 'center', justifyContent: 'center' },
  who: { position: 'absolute', top: 6, left: 6, right: 6, flexDirection: 'row', alignItems: 'center' },
  avatar: { borderWidth: 1.5, borderColor: '#fff' },
  whoText: { color: '#fff', fontWeight: '700', fontSize: 12, marginLeft: 6, flexShrink: 1, textShadowColor: '#000', textShadowRadius: 3 },
  bottom: { position: 'absolute', left: 8, right: 36, bottom: 7 },
  verb: { color: '#E8E4DC', fontSize: 11, fontWeight: '600' },
  stars: { color: C.gold, fontSize: 14, marginTop: 1 },
  bubble: { position: 'absolute', top: 38, left: 6, right: 6, backgroundColor: 'rgba(15,15,17,0.8)', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 6 },
  bubbleTip: { position: 'absolute', top: -5, left: 10, width: 10, height: 10, backgroundColor: 'rgba(15,15,17,0.8)', transform: [{ rotate: '45deg' }] },
  bubbleText: { color: C.text, fontSize: 12, lineHeight: 16, fontStyle: 'italic' },
  title: { color: C.text, fontSize: 13, fontWeight: '700', marginTop: 6 },
});
