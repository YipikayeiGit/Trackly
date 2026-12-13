import React, { useCallback, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { C } from '../../config/theme';
import { getFollowing, setFollowing } from '../../services/discoverService';
import { tr } from '../../i18n/tr';

const KIND = { person: ['person', 'Persona'], studio: ['movie', 'Estudio'], company: ['sports-esports', 'Compañía de juegos'], author: ['menu-book', 'Autor'] };

// A quién sigues: lo nuevo de esta gente aparece en "Estrenos de lo tuyo"
export default function FollowingScreen({ navigation }) {
  const [list, setList] = useState(null);
  useFocusEffect(useCallback(() => { getFollowing().then(setList).catch(() => setList([])); }, []));
  const open = (f) => (f.kind === 'person'
    ? navigation.navigate('ActorDetails', { actor: { id: Number(f.id), name: f.name } })
    : navigation.navigate('Works', { kind: f.kind, id: f.kind === 'author' ? f.id : Number(f.id), name: f.name }));
  const unfollow = async (f) => {
    setList((l) => l.filter((x) => x.key !== f.key));
    await setFollowing(f.kind, f.id, f.name, false).catch(() => {});
  };
  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.top}>
        <TouchableOpacity style={styles.roundBtn} onPress={() => navigation.goBack()}><MaterialIcons name="arrow-back" size={22} color={C.text} /></TouchableOpacity>
        <Text style={styles.title}>{tr("Siguiendo")}</Text>
      </View>
      <Text style={styles.help}>{tr("Cuando saquen algo nuevo te saldrá en Inicio, en «Estrenos de lo tuyo».")}</Text>
      <FlatList
        data={list || []}
        keyExtractor={(f) => f.key}
        contentContainerStyle={{ paddingBottom: 90 }}
        ListEmptyComponent={list ? <Text style={styles.empty}>{tr(
          "Aún no sigues a nadie. Entra en un actor, director, estudio, compañía o autor y pulsa «Seguir»."
        )}</Text> : null}
        renderItem={({ item: f }) => (
          <TouchableOpacity style={styles.row} onPress={() => open(f)} activeOpacity={0.8}>
            <View style={styles.icon}><MaterialIcons name={KIND[f.kind]?.[0] || 'star'} size={20} color={C.text} /></View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.name} numberOfLines={1}>{f.name}</Text>
              <Text style={styles.kind}>{tr(KIND[f.kind]?.[1] || '')}</Text>
            </View>
            <TouchableOpacity onPress={() => unfollow(f)} style={styles.unBtn}><Text style={styles.unText}>{tr("Dejar de seguir")}</Text></TouchableOpacity>
          </TouchableOpacity>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  top: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8 },
  roundBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' },
  title: { color: C.text, fontSize: 24, fontWeight: '800', marginLeft: 12 },
  help: { color: C.muted, marginHorizontal: 16, marginBottom: 10 },
  empty: { color: C.muted, marginHorizontal: 16, marginTop: 20, lineHeight: 20 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10 },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.surface2, alignItems: 'center', justifyContent: 'center' },
  name: { color: C.text, fontWeight: '700', fontSize: 15 },
  kind: { color: C.muted, fontSize: 12 },
  unBtn: { backgroundColor: C.surface, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 },
  unText: { color: C.muted, fontWeight: '700', fontSize: 12 },
});
