import React, { useCallback, useLayoutEffect, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, Image, StyleSheet, ActivityIndicator, Alert, useWindowDimensions } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { auth } from '../../config/firebase';
import { C, imageUrl, openItem, normalizeItem } from '../../config/theme';
import { getPublicLists, getFollowedLists, setFollowList, getMyLocalData, getMyGamification } from '../../services/discoverService';
import { saveItem, invalidateLocalListCache } from '../../services/storageService';
import { listProgress } from './PublicListsScreen';
import { ProgressBar, MissionCard } from './MissionsScreen';
import { StatusBadge } from '../../components/nuevo/UI';
import { useLibraryStatus } from '../../services/libraryStatus';
import { shareList } from '../../services/socialService';
import customListsService from '../../services/customListsService';
import { tr, loc } from '../../i18n/tr';

const LOCAL_KEYS = { movie: 'myMovies', tv: 'myTVShows', game: 'myGames', book: 'myBooks' };
const FIELD = { movie: 'watchedMovies', tv: 'watchedTVShows', game: 'playedGames', book: 'readBooks' };

export default function PublicListScreen({ route, navigation }) {
  const { listId, missionId } = route.params || {};
  const [list, setList] = useState(null);
  const [mine, setMine] = useState({});
  const [mission, setMission] = useState(null);
  const [followed, setFollowed] = useState(false);
  const [busy, setBusy] = useState(false);
  const { width } = useWindowDimensions();
  const statusOf = useLibraryStatus();
  const cols = missionId ? 1 : 3;
  const cardW = (width - 16 * 2 - 10 * (cols - 1)) / cols;
  const isGuest = !auth.currentUser || auth.currentUser.isAnonymous;

  const share = () => Alert.alert(tr("¿Compartir en Social?"), tr("Tus amigos verán «{0}» en su feed.", [loc(list)]), [
    { text: tr("Cancelar"), style: 'cancel' },
    { text: tr("Compartir"), onPress: doShare },
  ]);
  const doShare = async () => {
    try {
      const its = list?.items || [];
      await shareList({ listId, source: 'public', title: list.title, title_en: list.title_en, count: its.length, images: its.slice(0, 3).map((i) => imageUrl(i.image, 'w185')) });
      Alert.alert(tr("Compartida"), tr("Tus amigos la verán en Social."));
    } catch (e) {
      Alert.alert(tr("No se pudo compartir"), tr("Necesitas una cuenta para compartir listas."));
    }
  };
  useLayoutEffect(() => {
    navigation.setOptions({
      title: loc(list),
      headerRight: () => (!isGuest && list?.items?.length ? (
        <TouchableOpacity onPress={share} hitSlop={10}>
          <MaterialIcons name="share" size={22} color="#fff" />
        </TouchableOpacity>
      ) : null),
    });
  }, [navigation, list?.title, list?.items?.length]);

  const load = useCallback(async () => {
    const [lists, f, m] = await Promise.all([getPublicLists(), getFollowedLists(), getMyLocalData()]);
    setList(lists?.[listId] || { items: [] });
    setFollowed(f.includes(listId));
    setMine(m);
    if (missionId) {
      const g = await getMyGamification();
      setMission(g?.missions?.find((x) => x.id === missionId) || null);
    }
  }, [listId, missionId]);

  useFocusEffect(useCallback(() => { load().catch(() => setList({ items: [] })); }, [load]));

  if (!list) return <View style={styles.center}><ActivityIndicator color={C.accent} /></View>;

  const p = listProgress(list, mine);
  const inMyLists = new Set((mine[FIELD[list.type]] || []).map((x) => String(x?.id)));

  const toggleFollow = async () => {
    if (isGuest) { Alert.alert(tr("Necesitas una cuenta"), tr("Crea una cuenta para guardar listas.")); return; }
    setBusy(true);
    try {
      await setFollowList(listId, !followed);
      setFollowed(!followed);
    } catch (e) {
      Alert.alert(tr("No se pudo guardar"), tr("Inténtalo de nuevo."));
    } finally {
      setBusy(false);
    }
  };

  const addPending = async (it) => {
    try {
      await saveItem(list.type, normalizeItem(list.type, it), 'Watchlist');
      invalidateLocalListCache(LOCAL_KEYS[list.type]);
      setMine(await getMyLocalData());
    } catch (e) {
      Alert.alert(tr("No se pudo añadir"), tr("Ábrelo y añádelo desde su ficha."));
    }
  };

  // Copia privada y editable de la lista pública (no se actualiza si cambia la original)
  const copyAsMine = () => {
    if (isGuest) { Alert.alert(tr("Necesitas una cuenta"), tr("Crea una cuenta para crear listas.")); return; }
    Alert.alert(
      tr("Crear una copia tuya"),
      tr(
        "Se creará «{0} (mi copia)» en Mis listas. Es privada y puedes añadir o quitar títulos.\n\nOjo: es independiente de la lista pública, así que no recibirá sus cambios.",
        [loc(list)]
      ),
      [
        { text: tr("Cancelar"), style: 'cancel' },
        {
          text: tr("Crear copia"),
          onPress: async () => {
            try {
              const items = (list.items || []).map((i) => ({
                id: i.id,
                type: list.type,
                title: i.title,
                image: i.image || null,
                originalData: Object.fromEntries(Object.entries({
                  id: i.id, title: i.title, name: i.title,
                  poster_path: typeof i.image === 'string' && i.image.startsWith('/') ? i.image : undefined,
                  background_image: typeof i.image === 'string' && i.image.startsWith('http') ? i.image : undefined,
                  release_date: i.year ? `${i.year}-01-01` : undefined,
                }).filter(([, v]) => v !== undefined)),
              }));
              const l = await customListsService.createListWithItems(tr("{0} (mi copia)", [loc(list)]), items);
              Alert.alert(tr("Copia creada"), tr("Ya la tienes en Mis listas y puedes editarla."), [
                { text: tr("Vale") },
                { text: tr("Abrirla"), onPress: () => navigation.push('CustomList', { listId: l.id }) },
              ]);
            } catch (e) {
              Alert.alert(tr("No se pudo crear la copia"));
            }
          },
        },
      ],
    );
  };

  const Header = (
    <View style={{ paddingBottom: 10 }}>
      {mission ? <MissionCard m={mission} /> : null}
      {list.description ? <Text style={styles.desc}>{loc(list, 'description')}</Text> : null}
      <View style={styles.progressRow}>
        <View style={{ flex: 1 }}><ProgressBar value={p.seen} max={p.total} color={list.color || C.accent} height={8} /></View>
        <Text style={styles.count}>{tr("{0}/{1} vistas", [p.seen, p.total])}</Text>
      </View>
      <TouchableOpacity style={[styles.follow, followed && styles.followOn]} onPress={toggleFollow} disabled={busy}>
        <MaterialIcons name={followed ? 'bookmark' : 'bookmark-add'} size={18} color={followed ? C.accent : '#fff'} />
        <Text style={[styles.followText, followed && { color: C.accent }]}>{followed ? tr("En mis listas") : tr("Añadir a mis listas")}</Text>
      </TouchableOpacity>
      {!isGuest && (list.items || []).length ? (
        <TouchableOpacity style={styles.copyBtn} onPress={copyAsMine}>
          <MaterialIcons name="content-copy" size={16} color={C.text} />
          <Text style={styles.copyText}>{tr("Hacer una copia editable")}</Text>
        </TouchableOpacity>
      ) : null}
      {followed ? <Text style={styles.copyHint}>{tr("Siguiendo la lista pública: se actualiza sola, pero no se puede editar.")}</Text> : null}
    </View>
  );

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={{ padding: 16, paddingBottom: 90 }}
      data={list.items || []}
      numColumns={cols}
      keyExtractor={(i) => String(i.id)}
      key={cols}
      columnWrapperStyle={cols > 1 ? { gap: 10 } : undefined}
      ListHeaderComponent={Header}
      renderItem={({ item: it, index }) => {
        const seen = p.done.has(String(it.id));
        const saved = inMyLists.has(String(it.id));
        const img = imageUrl(it.image, 'w185');
        if (cols === 1) {
          return (
            <TouchableOpacity style={styles.row} activeOpacity={0.85} onPress={() => openItem(navigation, list.type, it)}>
              {img ? <Image source={{ uri: img }} style={styles.rowPoster} /> : <View style={[styles.rowPoster, styles.noImg]} />}
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.rowTitle} numberOfLines={2}>{it.title}</Text>
                <Text style={styles.itemYear}>{it.year}</Text>
              </View>
              <StatusBadge status={statusOf(list.type, it.id) || (p.isDone(it) ? ({ movie: 'Watched', tv: 'Watched', game: 'Played', book: 'Read' })[list.type] : null)} onAdd={() => addPending(it)} size={28} />
            </TouchableOpacity>
          );
        }
        return (
          <TouchableOpacity style={{ width: cardW, marginBottom: 12 }} activeOpacity={0.85} onPress={() => openItem(navigation, list.type, it)}>
            <View>
              {img ? <Image source={{ uri: img }} style={[styles.poster, { height: cardW * 1.5 }, seen && styles.posterSeen]} /> : (
                <View style={[styles.poster, styles.noImg, { height: cardW * 1.5 }]}><MaterialIcons name="movie" size={26} color={C.faint} /></View>
              )}
              <Text style={styles.rank}>{index + 1}</Text>
              <StatusBadge status={statusOf(list.type, it.id) || (p.isDone(it) ? ({ movie: 'Watched', tv: 'Watched', game: 'Played', book: 'Read' })[list.type] : null)} onAdd={() => addPending(it)} size={26} style={{ position: 'absolute', right: 5, bottom: 5 }} />
            </View>
            <Text style={styles.itemTitle} numberOfLines={2}>{it.title}</Text>
            {it.year ? <Text style={styles.itemYear}>{it.year}</Text> : null}
          </TouchableOpacity>
        );
      }}
      ListEmptyComponent={<Text style={styles.empty}>{tr("Esta lista se está preparando.")}</Text>}
    />
  );
}

const styles = StyleSheet.create({
  copyBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: C.surface, borderRadius: 12, paddingVertical: 10, marginTop: 8 },
  copyText: { color: C.text, fontWeight: '700', marginLeft: 6 },
  copyHint: { color: C.faint, fontSize: 11, marginTop: 6, textAlign: 'center' },
  container: { flex: 1, backgroundColor: C.bg },
  center: { flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  desc: { color: C.muted, lineHeight: 20, marginTop: 6 },
  progressRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },
  count: { color: C.muted, fontSize: 12, marginLeft: 10 },
  follow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: C.accent, borderRadius: 12, paddingVertical: 12, marginTop: 14 },
  followOn: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.accent },
  followText: { color: '#fff', fontWeight: '700', marginLeft: 6 },
  poster: { width: '100%', borderRadius: 8, backgroundColor: C.surface2 },
  posterSeen: { opacity: 0.55 },
  noImg: { alignItems: 'center', justifyContent: 'center' },
  rank: { position: 'absolute', left: 6, top: 4, color: '#fff', fontWeight: '900', fontSize: 14, textShadowColor: '#000', textShadowRadius: 4 },
  seenBadge: { position: 'absolute', right: 5, bottom: 5, width: 26, height: 26, borderRadius: 13, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center' },
  itemTitle: { color: C.text, fontSize: 12, fontWeight: '600', marginTop: 5 },
  itemYear: { color: C.faint, fontSize: 11 },
  empty: { color: C.muted, textAlign: 'center', marginTop: 30 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.border },
  rowPoster: { width: 46, height: 68, borderRadius: 8, backgroundColor: C.surface2 },
  rowTitle: { color: C.text, fontSize: 15, fontWeight: '700' },
});
