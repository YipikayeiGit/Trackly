import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View, Text, TextInput, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator, Alert,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { auth } from '../../config/firebase';
import { C } from '../../config/theme';
import {
  searchUsers, getFriends, getFriendRequests, sendFriendRequest, acceptFriendRequest, rejectFriendRequest,
  cancelFriendRequest, syncAcceptedRequests, invalidateFriends,
} from '../../services/socialService';
import Avatar from '../../components/social/Avatar';
import { tr } from '../../i18n/tr';

// Añadir amigos, solicitudes y lista de amigos (sustituye a la pantalla antigua)
export default function FriendsScreen({ navigation }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [friends, setFriends] = useState([]);
  const [requests, setRequests] = useState({ received: [], sent: [] });
  const [busy, setBusy] = useState({});
  const timer = useRef(null);
  const myId = auth.currentUser?.uid;

  const load = useCallback(async () => {
    try {
      const added = await syncAcceptedRequests().catch(() => 0);
      const [f, r] = await Promise.all([getFriends(added > 0), getFriendRequests()]);
      setFriends(f);
      setRequests(r);
    } catch (e) { /* nada */ }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  useEffect(() => {
    clearTimeout(timer.current);
    if (q.trim().length < 2) { setResults([]); return undefined; }
    setSearching(true);
    timer.current = setTimeout(async () => {
      try { setResults((await searchUsers(q)).filter((u) => u.id !== myId)); } catch (e) { setResults([]); }
      setSearching(false);
    }, 350);
    return () => clearTimeout(timer.current);
  }, [q]);

  const friendIds = new Set(friends.map((f) => f.id));
  const sentIds = new Set(requests.sent.map((r) => r.userId));
  const receivedBy = Object.fromEntries(requests.received.map((r) => [r.userId, r]));

  const run = async (key, fn) => {
    setBusy((b) => ({ ...b, [key]: true }));
    try { await fn(); } catch (e) { Alert.alert(tr("No se pudo completar"), tr("Comprueba tu conexión e inténtalo de nuevo.")); }
    setBusy((b) => ({ ...b, [key]: false }));
    invalidateFriends();
    load();
  };

  const add = (u) => run(u.id, async () => {
    const r = await sendFriendRequest(u.id);
    if (r === 'accepted' || r === 'friends') Alert.alert(tr("¡Ya sois amigos!"), tr("{0} y tú ya sois amigos en Trackly.", [u.displayName]));
  });

  const Person = ({ id, name, photo, right, sub }) => (
    <TouchableOpacity style={styles.person} onPress={() => navigation.navigate('UserProfile', { userId: id })} activeOpacity={0.85}>
      <Avatar name={name} photo={photo} size={44} />
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={styles.name} numberOfLines={1}>{name}</Text>
        {sub ? <Text style={styles.sub}>{sub}</Text> : null}
      </View>
      {right}
    </TouchableOpacity>
  );

  const Btn = ({ label, onPress, primary, loading }) => (
    <TouchableOpacity style={[styles.btn, primary && styles.btnPrimary]} onPress={onPress} disabled={loading}>
      {loading ? <ActivityIndicator size="small" color={primary ? '#fff' : C.text} /> : <Text style={[styles.btnText, primary && { color: '#fff' }]}>{label}</Text>}
    </TouchableOpacity>
  );

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, paddingBottom: 90 }} keyboardShouldPersistTaps="handled">
      <View style={styles.search}>
        <MaterialIcons name="search" size={20} color={C.muted} />
        <TextInput
          style={styles.input}
          value={q}
          onChangeText={setQ}
          placeholder={tr("Busca a tus amigos por su nombre")}
          placeholderTextColor={C.faint}
          autoFocus
        />
        {q ? <TouchableOpacity onPress={() => setQ('')}><MaterialIcons name="close" size={18} color={C.muted} /></TouchableOpacity> : null}
      </View>

      {q.trim().length >= 2 ? (
        <>
          <Text style={styles.section}>{tr("RESULTADOS")}</Text>
          {searching ? <ActivityIndicator color={C.accent} style={{ marginVertical: 16 }} /> : results.length ? results.map((u) => (
            <Person
              key={u.id}
              id={u.id}
              name={u.displayName}
              photo={u.photoURL}
              right={friendIds.has(u.id) ? <Text style={styles.tag}>{tr("Amigos")}</Text>
                : sentIds.has(u.id) ? <Text style={styles.tag}>{tr("Enviada")}</Text>
                : receivedBy[u.id] ? <Btn label={tr("Aceptar")} primary loading={busy[u.id]} onPress={() => run(u.id, () => acceptFriendRequest(receivedBy[u.id].id, u.id))} />
                : <Btn label={tr("Añadir")} primary loading={busy[u.id]} onPress={() => add(u)} />}
            />
          )) : <Text style={styles.empty}>{tr("No hay nadie con ese nombre.")}</Text>}
        </>
      ) : null}

      {requests.received.length ? (
        <>
          <Text style={styles.section}>{tr("QUIEREN SER TUS AMIGOS")}</Text>
          {requests.received.map((r) => (
            <Person
              key={r.id}
              id={r.userId}
              name={r.name}
              photo={r.photo}
              right={(
                <View style={{ flexDirection: 'row' }}>
                  <Btn label={tr("Aceptar")} primary loading={busy[r.id]} onPress={() => run(r.id, () => acceptFriendRequest(r.id, r.userId))} />
                  <TouchableOpacity style={styles.iconBtn} onPress={() => run(r.id, () => rejectFriendRequest(r.id))}>
                    <MaterialIcons name="close" size={18} color={C.muted} />
                  </TouchableOpacity>
                </View>
              )}
            />
          ))}
        </>
      ) : null}

      {requests.sent.length ? (
        <>
          <Text style={styles.section}>{tr("SOLICITUDES ENVIADAS")}</Text>
          {requests.sent.map((r) => (
            <Person key={r.id} id={r.userId} name={r.name} photo={r.photo} sub={tr("Esperando respuesta")}
              right={<Btn label={tr("Cancelar")} loading={busy[r.id]} onPress={() => run(r.id, () => cancelFriendRequest(r.id))} />} />
          ))}
        </>
      ) : null}

      <Text style={styles.section}>{tr("TUS AMIGOS · {0}", [friends.length])}</Text>
      {friends.length ? friends.map((f) => (
        <Person key={f.id} id={f.id} name={f.name} photo={f.photo}
          sub={f.data ? null : tr("Aún no te ha agregado")}
          right={<MaterialIcons name="chevron-right" size={22} color={C.faint} />} />
      )) : <Text style={styles.empty}>{tr("Busca arriba a tus amigos por su nombre para añadirlos.")}</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  search: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 22, paddingHorizontal: 14, height: 46 },
  input: { flex: 1, color: C.text, marginLeft: 8, fontSize: 15 },
  section: { color: C.muted, fontSize: 12, fontWeight: '800', letterSpacing: 1, marginTop: 22, marginBottom: 6 },
  person: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9 },
  name: { color: C.text, fontWeight: '700', fontSize: 15 },
  sub: { color: C.muted, fontSize: 12, marginTop: 2 },
  btn: { borderRadius: 16, paddingHorizontal: 14, height: 32, justifyContent: 'center', backgroundColor: C.surface, minWidth: 80, alignItems: 'center' },
  btnPrimary: { backgroundColor: C.accent },
  btnText: { color: C.text, fontWeight: '700', fontSize: 13 },
  iconBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
  tag: { color: C.muted, fontWeight: '700', fontSize: 13 },
  empty: { color: C.muted, marginVertical: 10, lineHeight: 20 },
});
