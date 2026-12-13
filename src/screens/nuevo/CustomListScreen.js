import React, { useCallback, useLayoutEffect, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, Image, StyleSheet, ActivityIndicator, Alert, useWindowDimensions } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { C, imageOfItem, openItem } from '../../config/theme';
import customListsService from '../../services/customListsService';
import { getMyLocalData } from '../../services/discoverService';
import { FIELD_BY_TYPE } from '../../shared/missionsEngine';
import { TypeTag, StatusBadge } from '../../components/nuevo/UI';
import ActionSheet from '../../components/nuevo/ActionSheet';
import { auth } from '../../config/firebase';
import { shareList } from '../../services/socialService';
import { tr } from '../../i18n/tr';

// Una de mis listas personalizadas, con el aspecto nuevo
export default function CustomListScreen({ route, navigation }) {
  const { listId } = route.params || {};
  const { width } = useWindowDimensions();
  const [list, setList] = useState(null);
  const [mine, setMine] = useState({});
  const [menuFor, setMenuFor] = useState(null);
  const [listMenu, setListMenu] = useState(false);
  const cols = 3;
  const cardW = (width - 32 - 10 * (cols - 1)) / cols;

  const load = useCallback(async () => {
    const [l, m] = await Promise.all([customListsService.getList(listId).catch(() => null), getMyLocalData()]);
    setList(l || { name: tr("Lista"), items: [] });
    setMine(m);
  }, [listId]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Si la lista es de un amigo (abierta desde Social) se ve en modo lectura
  const isOwner = !list?.userId || list.userId === auth.currentUser?.uid;
  useLayoutEffect(() => {
    navigation.setOptions({
      title: list?.name || '',
      headerRight: () => (isOwner ? (
        <TouchableOpacity onPress={() => setListMenu(true)} hitSlop={10}>
          <MaterialIcons name="more-vert" size={24} color="#fff" />
        </TouchableOpacity>
      ) : null),
    });
  }, [navigation, list?.name, isOwner]);

  // Lista de un amigo: guardar una copia en mis listas
  const [copied, setCopied] = useState(false);
  const saveCopy = async () => {
    if (!auth.currentUser || auth.currentUser.isAnonymous) { Alert.alert(tr("Necesitas una cuenta"), tr("Crea una cuenta para guardar listas.")); return; }
    try {
      const its = (list.items || []).map(({ addedAt, userId, ...it }) => it);
      const l = await customListsService.createListWithItems(list.name, its);
      setCopied(true);
      Alert.alert(tr("Guardada en tus listas"), tr("«{0}» ya está en tu Biblioteca, en Mis listas.", [list.name]), [
        { text: tr("Vale") },
        { text: tr("Verla"), onPress: () => navigation.push('CustomList', { listId: l.id }) },
      ]);
    } catch (e) {
      Alert.alert(tr("No se pudo guardar la lista"));
    }
  };

  const share = () => Alert.alert(tr("¿Compartir en Social?"), tr("Tus amigos verán «{0}» en su feed.", [list?.name]), [
    { text: tr("Cancelar"), style: 'cancel' },
    { text: tr("Compartir"), onPress: doShare },
  ]);
  const doShare = async () => {
    try {
      const its = list.items || [];
      const images = its.slice(0, 3).map((it) => imageOfItem({ ...(it.originalData || {}), ...it, poster_path: it.originalData?.poster_path || (typeof it.image === 'string' && it.image.startsWith('/') ? it.image : undefined) }, 'w185'));
      await shareList({ listId, source: 'custom', title: list.name, count: its.length, images });
      Alert.alert(tr("Compartida"), tr("Tus amigos la verán en Social."));
    } catch (e) {
      Alert.alert(tr("No se pudo compartir"), tr("Necesitas una cuenta para compartir listas."));
    }
  };

  if (!list) return <View style={styles.center}><ActivityIndicator color={C.accent} /></View>;

  const status = (it) => {
    const arr = mine[FIELD_BY_TYPE[it.type]] || [];
    return arr.find((x) => x && String(x.id) === String(it.id))?.status || null;
  };
  const items = list.items || [];
  const done = items.filter((it) => { const s = status(it); return s && s !== 'Watchlist' && s !== 'Abandoned'; }).length;

  const remove = async (it) => {
    try {
      await customListsService.removeItemFromList(listId, it.id, it.type);
      setList((l) => ({ ...l, items: (l.items || []).filter((x) => !(x.id === it.id && x.type === it.type)) }));
    } catch (e) {
      Alert.alert(tr("No se pudo quitar"));
    }
  };

  const deleteList = () => {
    Alert.alert(tr("¿Borrar «{0}»?", [list.name]), tr("Los títulos seguirán en tu biblioteca."), [
      { text: tr("Cancelar"), style: 'cancel' },
      { text: tr("Borrar"), style: 'destructive', onPress: async () => { await customListsService.deleteList(listId); navigation.goBack(); } },
    ]);
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={items}
        numColumns={cols}
        keyExtractor={(it) => `${it.type}-${it.id}`}
        columnWrapperStyle={{ gap: 10 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 90 }}
        ListHeaderComponent={(
          <View style={styles.head}>
            <Text style={styles.count}>{tr(
                "{0} {1} · has terminado {2}",
                [items.length, items.length === 1 ? tr("título") : tr("títulos"), done]
              )}</Text>
            <View style={styles.bar}><View style={{ width: `${items.length ? (done / items.length) * 100 : 0}%`, height: 6, borderRadius: 3, backgroundColor: C.accent }} /></View>
            {isOwner ? (
              <>
                <View style={{ flexDirection: 'row' }}>
                  <TouchableOpacity style={styles.addBtn} onPress={() => navigation.navigate('Search')}>
                    <MaterialIcons name="add" size={18} color={C.bg} />
                    <Text style={styles.addText}>{tr("Añadir títulos")}</Text>
                  </TouchableOpacity>
                  {items.length ? (
                    <TouchableOpacity style={[styles.addBtn, { backgroundColor: C.surface2, marginLeft: 8 }]} onPress={share}>
                      <MaterialIcons name="share" size={16} color={C.text} />
                      <Text style={[styles.addText, { color: C.text }]}>{tr("Compartir en Social")}</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
                <Text style={styles.hint}>{tr("Desde cualquier ficha, con el botón de lista de arriba.")}</Text>
              </>
            ) : (
              <TouchableOpacity style={[styles.addBtn, copied && { backgroundColor: C.surface2 }]} onPress={saveCopy} disabled={copied || !items.length}>
                <MaterialIcons name={copied ? 'check' : 'playlist-add'} size={18} color={copied ? C.text : C.bg} />
                <Text style={[styles.addText, copied && { color: C.text }]}>{copied ? tr("En tus listas") : tr("Guardar en mis listas")}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
        renderItem={({ item: it }) => {
          const s = status(it);
          const data = { ...(it.originalData || {}), ...it, poster_path: it.originalData?.poster_path || (typeof it.image === 'string' && it.image.startsWith('/') ? it.image : undefined) };
          const img = imageOfItem(data, 'w185');
          return (
            <TouchableOpacity style={{ width: cardW, marginBottom: 14 }} onPress={() => openItem(navigation, it.type, data)} onLongPress={() => isOwner && setMenuFor(it)} activeOpacity={0.85}>
              <View>
                {img ? <Image source={{ uri: img }} style={[styles.poster, { height: cardW * 1.5 }]} /> : <View style={[styles.poster, { height: cardW * 1.5 }]} />}
                <TypeTag type={it.type} style={{ position: 'absolute', top: 5, left: 5 }} />
                <StatusBadge status={s} size={24} style={{ position: 'absolute', right: 5, bottom: 5 }} />
                {isOwner ? (
                  <TouchableOpacity style={styles.more} onPress={() => setMenuFor(it)} hitSlop={6}>
                    <MaterialIcons name="more-horiz" size={16} color="#fff" />
                  </TouchableOpacity>
                ) : null}
              </View>
              <Text style={styles.title} numberOfLines={2}>{it.title || it.name}</Text>
            </TouchableOpacity>
          );
        }}
        ListEmptyComponent={<Text style={styles.empty}>{tr(
          "Esta lista está vacía. Abre cualquier ficha y pulsa el botón de lista para añadir."
        )}</Text>}
      />
      <ActionSheet
        visible={!!menuFor}
        title={menuFor?.title}
        onClose={() => setMenuFor(null)}
        options={menuFor ? [
          { label: tr("Ver ficha"), icon: 'info-outline', onPress: () => openItem(navigation, menuFor.type, { ...(menuFor.originalData || {}), ...menuFor }) },
          { label: tr("Quitar de la lista"), icon: 'remove-circle-outline', destructive: true, onPress: () => remove(menuFor) },
        ] : []}
      />
      <ActionSheet
        visible={listMenu}
        title={list.name}
        onClose={() => setListMenu(false)}
        options={[
          { label: tr("Compartir en Social"), icon: 'share', onPress: share },
          { label: tr("Borrar la lista"), icon: 'delete-outline', destructive: true, onPress: deleteList },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  center: { flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  head: { marginBottom: 14 },
  count: { color: C.muted, fontWeight: '600' },
  bar: { height: 6, borderRadius: 3, backgroundColor: C.surface2, marginTop: 8, overflow: 'hidden' },
  addBtn: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', backgroundColor: C.text, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7, marginTop: 12 },
  addText: { color: C.bg, fontWeight: '800', marginLeft: 4 },
  hint: { color: C.faint, fontSize: 11, marginTop: 6 },
  poster: { width: '100%', borderRadius: 8, backgroundColor: C.surface2 },
  badge: { position: 'absolute', right: 5, bottom: 5, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  more: { position: 'absolute', right: 4, top: 4, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  title: { color: C.text, fontSize: 12, fontWeight: '700', marginTop: 5 },
  empty: { color: C.muted, textAlign: 'center', marginTop: 30, lineHeight: 20 },
});
