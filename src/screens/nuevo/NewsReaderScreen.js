import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, Image, StyleSheet, ActivityIndicator, Linking } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import { C, TYPE_META, imageOfItem, titleOfItem, openItem, normalizeItem } from '../../config/theme';
import { getMyLocalData } from '../../services/discoverService';
import { friendsRatingsFor } from '../../services/socialService';
import { searchCatalog } from '../../services/catalogService';
import { saveItem } from '../../services/storageService';
import { FIELD_BY_TYPE } from '../../shared/missionsEngine';
import { StarsView } from '../../components/nuevo/UI';
import Avatar from '../../components/social/Avatar';
import { tr } from '../../i18n/tr';

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ]+/g, ' ').trim();

// Busca de qué título habla la noticia: primero en tus listas, después por el título entre comillas
const findSubject = async (n, mine) => {
  if (n.matched && n.matchedType) {
    const it = (mine[FIELD_BY_TYPE[n.matchedType]] || []).find((x) => norm(x?.title || x?.name) === norm(n.matched) || norm(x?.original_title) === norm(n.matched));
    if (it) return { type: n.matchedType, item: it };
  }
  const m = /['‘’"“”«»]([^'‘’"“”«»]{2,60})['‘’"“”«»]/.exec(n.title || '');
  if (!m) return null;
  const types = n.category === 'game' ? ['game'] : n.category === 'book' ? ['book'] : ['movie', 'tv'];
  for (const t of types) {
    const r = await searchCatalog(t, m[1]).catch(() => []);
    const hit = r.find((c) => norm(c.title) === norm(m[1])) || null;
    if (hit) {
      const saved = (mine[FIELD_BY_TYPE[t]] || []).find((x) => String(x?.id) === String(hit.id));
      return { type: t, item: saved || hit.raw };
    }
  }
  return null;
};

// La noticia dentro de la app, con una mini ficha de lo que se habla
export default function NewsReaderScreen({ navigation, route }) {
  const insets = useSafeAreaInsets();
  const n = route.params?.news || {};
  const [loading, setLoading] = useState(true);
  const [subject, setSubject] = useState(null);
  const [friends, setFriends] = useState([]);
  const [mine, setMine] = useState({});
  const [added, setAdded] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const m = await getMyLocalData();
      if (!alive) return;
      setMine(m);
      const s = await findSubject(n, m);
      if (!alive || !s) return;
      setSubject(s);
      friendsRatingsFor(s.type, s.item.id).then((f) => alive && setFriends(f.filter((x) => x.status !== 'Watchlist'))).catch(() => {});
    })();
    return () => { alive = false; };
  }, []);

  const saved = subject ? (mine[FIELD_BY_TYPE[subject.type]] || []).find((x) => String(x?.id) === String(subject.item.id)) : null;
  const add = async () => {
    try { await saveItem(subject.type, normalizeItem(subject.type, subject.item), 'Watchlist'); setAdded(true); } catch (e) { /* nada */ }
  };

  return (
    <View style={styles.container}>
      <View style={[styles.bar, { paddingTop: insets.top + 4 }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.iconBtn}><MaterialIcons name="close" size={24} color={C.text} /></TouchableOpacity>
        <View style={{ flex: 1, marginHorizontal: 8 }}>
          <Text style={styles.source} numberOfLines={1}>{n.source}</Text>
          <Text style={styles.title} numberOfLines={1}>{n.title}</Text>
        </View>
        <TouchableOpacity onPress={() => Linking.openURL(n.link).catch(() => {})} style={styles.iconBtn}><MaterialIcons name="open-in-browser" size={22} color={C.muted} /></TouchableOpacity>
      </View>
      <View style={{ flex: 1 }}>
        <WebView source={{ uri: n.link }} onLoadEnd={() => setLoading(false)} style={{ flex: 1, backgroundColor: C.bg }} javaScriptEnabled domStorageEnabled />
        {loading ? <ActivityIndicator color={C.accent} style={StyleSheet.absoluteFill} /> : null}
      </View>
      {subject ? (
        <View style={[styles.card, { paddingBottom: 10 + insets.bottom }]}>
          <TouchableOpacity style={{ flexDirection: 'row', alignItems: 'center' }} onPress={() => openItem(navigation, subject.type, subject.item)} activeOpacity={0.85}>
            {imageOfItem(subject.item, 'w154') ? <Image source={{ uri: imageOfItem(subject.item, 'w154') }} style={styles.poster} /> : null}
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.kicker}>{tr("{0} DE LA NOTICIA", [TYPE_META[subject.type].label.toUpperCase()])}</Text>
              <Text style={styles.itemTitle} numberOfLines={1}>{titleOfItem(subject.item)}</Text>
              {Number(saved?.userRating) > 0 ? (
                <View style={styles.line}><Text style={styles.you}>{tr("Tu nota")}</Text><StarsView value={Number(saved.userRating)} size={13} style={{ marginLeft: 6 }} /></View>
              ) : saved ? <Text style={styles.status}>{saved.status === 'Watchlist' ? tr("En tu lista de pendientes") : tr("En tu biblioteca")}</Text> : null}
              {friends.length ? (
                <View style={styles.line}>
                  {friends.slice(0, 3).map((f, i) => <Avatar key={f.id} name={f.name} photo={f.photo} size={18} style={{ marginLeft: i ? -5 : 0 }} />)}
                  <Text style={styles.friends} numberOfLines={1}>
                    {friends[0].name}{friends.length > 1 ? tr(" y {0} más", [friends.length - 1]) : ''}{friends[0].rating ? ` · ${friends[0].rating}/10` : ''}
                  </Text>
                </View>
              ) : null}
            </View>
          </TouchableOpacity>
          {!saved && !added ? (
            <TouchableOpacity style={styles.addBtn} onPress={add}>
              <MaterialIcons name="bookmark-add" size={18} color={C.bg} />
            </TouchableOpacity>
          ) : added ? <MaterialIcons name="check-circle" size={26} color={C.green} style={{ marginLeft: 8 }} /> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  bar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingBottom: 8, backgroundColor: C.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  iconBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  source: { color: C.accent, fontSize: 11, fontWeight: '800' },
  title: { color: C.text, fontSize: 13, fontWeight: '600' },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 12 },
  poster: { width: 44, height: 66, borderRadius: 6, backgroundColor: C.surface2 },
  kicker: { color: C.muted, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  itemTitle: { color: C.text, fontWeight: '800', fontSize: 15, marginTop: 1 },
  line: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  you: { color: '#7FB8E6', fontSize: 12, fontWeight: '700' },
  status: { color: C.green, fontSize: 12, marginTop: 3 },
  friends: { color: C.muted, fontSize: 12, marginLeft: 6, flex: 1 },
  addBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.text, alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
});
