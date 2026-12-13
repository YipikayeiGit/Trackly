import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert, ActivityIndicator } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { C } from '../../config/theme';
import { getFollowing, setFollowing } from '../../services/discoverService';
import customListsService from '../../services/customListsService';
import { auth } from '../../config/firebase';
import { tr } from '../../i18n/tr';

// Elemento de una lista propia a partir de una tarjeta (película, serie, juego o libro)
export const listItemFromCard = (c) => {
  const r = c.raw || {};
  return {
    id: c.id,
    type: c.type,
    title: c.title,
    image: r.poster_path || c.image || null,
    originalData: Object.fromEntries(Object.entries({
      id: c.id, title: r.title, name: r.name || c.title, poster_path: r.poster_path, background_image: r.background_image,
      release_date: r.release_date, first_air_date: r.first_air_date, released: r.released, vote_average: r.vote_average,
      authors: Array.isArray(r.authors) ? r.authors.slice(0, 3) : undefined,
    }).filter(([, v]) => v !== undefined && v !== null)),
  };
};

// Botones "Seguir" y "Crear lista" para una persona, estudio, compañía o autor
export default function FollowBar({ kind, id, name, items, listName, navigation }) {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const guest = !auth.currentUser || auth.currentUser.isAnonymous;

  useEffect(() => {
    getFollowing().then((f) => setOn(f.some((x) => x.kind === kind && String(x.id) === String(id)))).catch(() => {});
  }, [kind, id]);

  const toggle = async () => {
    if (guest) { Alert.alert(tr("Necesitas una cuenta"), tr("Crea una cuenta para seguir a gente y compañías.")); return; }
    setBusy(true);
    try {
      await setFollowing(kind, id, name, !on);
      setOn(!on);
    } catch (e) {
      Alert.alert(tr("No se pudo guardar"));
    }
    setBusy(false);
  };

  const create = async () => {
    if (guest) { Alert.alert(tr("Necesitas una cuenta"), tr("Crea una cuenta para crear listas.")); return; }
    const list = (items || []).filter((c) => c && c.id);
    if (!list.length) return;
    setCreating(true);
    try {
      const l = await customListsService.createListWithItems(listName, list.map(listItemFromCard));
      Alert.alert(tr("Lista creada"), tr(
        "«{0}» con {1} títulos está en tu Biblioteca, en Mis listas.",
        [listName, list.length]
      ), [
        { text: tr("Vale") },
        { text: tr("Verla"), onPress: () => navigation?.navigate('CustomList', { listId: l.id }) },
      ]);
    } catch (e) {
      Alert.alert(tr("No se pudo crear la lista"));
    }
    setCreating(false);
  };

  return (
    <View style={styles.row}>
      <TouchableOpacity style={[styles.btn, on ? styles.btnOn : styles.btnMain]} onPress={toggle} disabled={busy} activeOpacity={0.85}>
        <MaterialIcons name={on ? 'check' : 'person-add-alt'} size={18} color={on ? C.text : '#fff'} />
        <Text style={[styles.text, on && { color: C.text }]}>{on ? tr("Siguiendo") : tr("Seguir")}</Text>
      </TouchableOpacity>
      <TouchableOpacity style={[styles.btn, styles.btnOn, { marginLeft: 10 }]} onPress={create} disabled={creating || !items?.length} activeOpacity={0.85}>
        {creating ? <ActivityIndicator size="small" color={C.text} /> : <MaterialIcons name="playlist-add" size={20} color={C.text} />}
        <Text style={[styles.text, { color: C.text }]}>{tr("Crear lista")}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', marginHorizontal: 16, marginTop: 14 },
  btn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', borderRadius: 12, paddingVertical: 11 },
  btnMain: { backgroundColor: C.accent },
  btnOn: { backgroundColor: C.surface2 },
  text: { color: '#fff', fontWeight: '800', marginLeft: 6 },
});
