import React, { useCallback, useState } from 'react';
import { View, Text, TouchableOpacity, Image, ScrollView, StyleSheet, Alert } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { C, TYPE_META, imageUrl, openItem, normalizeItem, relativeTime } from '../../config/theme';
import { getInbox, setRecommendationStatus } from '../../services/socialService';
import { saveItem } from '../../services/storageService';
import Avatar from './Avatar';
import { tr } from '../../i18n/tr';

// Recomendaciones que me han enviado mis amigos
export default function RecommendationsStrip({ navigation, title = tr("Te recomiendan"), onCount }) {
  const [list, setList] = useState([]);

  useFocusEffect(useCallback(() => {
    let alive = true;
    getInbox(true)
      .then((l) => {
        if (!alive) return;
        setList(l);
        onCount?.(l.filter((r) => r.status === 'new').length);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []));

  const update = (id, status) => {
    setList((prev) => {
      const next = prev.map((r) => (r.id === id ? { ...r, status } : r)).filter((r) => r.status !== 'dismissed');
      onCount?.(next.filter((r) => r.status === 'new').length);
      return next;
    });
    setRecommendationStatus(id, status).catch(() => {});
  };

  const addToWatchlist = async (r) => {
    try {
      await saveItem(r.item.type, normalizeItem(r.item.type, r.item), 'Watchlist');
      update(r.id, 'added');
    } catch (e) {
      Alert.alert(tr("No se pudo añadir"), tr("Ábrelo y añádelo desde su ficha."));
    }
  };

  if (!list.length) return null;
  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{title}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16 }}>
        {list.map((r) => {
          const meta = TYPE_META[r.item?.type] || TYPE_META.movie;
          const img = imageUrl(r.item?.image);
          return (
            <TouchableOpacity
              key={r.id}
              style={[styles.card, r.status === 'new' && { borderColor: C.accent }]}
              activeOpacity={0.85}
              onPress={() => {
                if (r.status === 'new') update(r.id, 'seen');
                openItem(navigation, r.item.type, r.item);
              }}
            >
              {img ? <Image source={{ uri: img }} style={styles.poster} /> : (
                <View style={[styles.poster, styles.noImg]}><MaterialIcons name={meta.icon} size={30} color={C.faint} /></View>
              )}
              <View style={styles.body}>
                <View style={styles.from}>
                  <Avatar name={r.fromName} photo={r.fromPhoto} size={18} />
                  <Text style={styles.fromText} numberOfLines={1}>{r.fromName}</Text>
                </View>
                <Text style={styles.itemTitle} numberOfLines={2}>{r.item?.title}</Text>
                {!!r.message && <Text style={styles.msg} numberOfLines={2}>«{r.message}»</Text>}
                <Text style={styles.time}>{meta.label} · {relativeTime(r.t)}</Text>
                <View style={styles.actions}>
                  {r.status === 'added' ? (
                    <Text style={styles.added}>{tr("En pendientes")}</Text>
                  ) : (
                    <TouchableOpacity style={styles.addBtn} onPress={() => addToWatchlist(r)}>
                      <MaterialIcons name="bookmark-add" size={15} color="#fff" />
                      <Text style={styles.addText}>{tr("Pendiente")}</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity onPress={() => update(r.id, 'dismissed')} hitSlop={8}>
                    <MaterialIcons name="close" size={18} color={C.faint} />
                  </TouchableOpacity>
                </View>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 14 },
  title: { color: C.text, fontSize: 17, fontWeight: '700', marginBottom: 8, paddingHorizontal: 16 },
  card: { width: 270, flexDirection: 'row', backgroundColor: C.surface, borderRadius: 14, marginRight: 10, overflow: 'hidden', borderWidth: 1, borderColor: 'transparent' },
  poster: { width: 82, height: 128, backgroundColor: C.surface2 },
  noImg: { alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, padding: 10 },
  from: { flexDirection: 'row', alignItems: 'center' },
  fromText: { color: C.muted, fontSize: 12, marginLeft: 6, flex: 1 },
  itemTitle: { color: C.text, fontWeight: '700', fontSize: 14, marginTop: 4 },
  msg: { color: C.text, fontSize: 12, fontStyle: 'italic', marginTop: 2, opacity: 0.85 },
  time: { color: C.faint, fontSize: 11, marginTop: 2 },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 'auto' },
  addBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.accent, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  addText: { color: '#fff', fontSize: 12, fontWeight: '700', marginLeft: 4 },
  added: { color: C.green, fontSize: 12, fontWeight: '700' },
});
