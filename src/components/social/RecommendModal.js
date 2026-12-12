import React, { useEffect, useState } from 'react';
import {
  View, Text, Modal, TouchableOpacity, TextInput, FlatList, StyleSheet, ActivityIndicator, Alert,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { C, titleOfItem } from '../../config/theme';
import { getFriends, sendRecommendation } from '../../services/socialService';
import Avatar from './Avatar';

// Enviar un elemento a uno o varios amigos, con un mensaje opcional
export default function RecommendModal({ visible, type, item, onClose }) {
  const [friends, setFriends] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState({});
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setSelected({});
    setMessage('');
    setLoading(true);
    getFriends(true)
      .then(setFriends)
      .catch(() => setFriends([]))
      .finally(() => setLoading(false));
  }, [visible]);

  const ids = Object.keys(selected).filter((k) => selected[k]);

  const send = async () => {
    if (!ids.length || sending) return;
    setSending(true);
    try {
      const r = await sendRecommendation(ids, type, item, message);
      onClose?.();
      if (r.failed && !r.sent) {
        Alert.alert('No se pudo enviar', 'Solo puedes recomendar a amigos que también te tengan agregado.');
      } else if (r.failed) {
        Alert.alert('Enviada en parte', `Se envió a ${r.sent} y falló con ${r.failed}: puede que no te tengan agregado.`);
      } else {
        Alert.alert('¡Recomendación enviada!', ids.length === 1 ? 'Le aparecerá en Trackly.' : `Les aparecerá a ${ids.length} amigos en Trackly.`);
      }
    } catch (e) {
      Alert.alert('No se pudo enviar', 'Comprueba tu conexión e inténtalo de nuevo.');
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title} numberOfLines={1}>Recomendar «{titleOfItem(item)}»</Text>
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <MaterialIcons name="close" size={22} color={C.muted} />
            </TouchableOpacity>
          </View>
          {loading ? (
            <ActivityIndicator color={C.accent} style={{ marginVertical: 30 }} />
          ) : friends.length === 0 ? (
            <Text style={styles.empty}>Todavía no tienes amigos en Trackly. Añádelos desde Social → Amigos.</Text>
          ) : (
            <FlatList
              data={friends}
              keyExtractor={(f) => f.id}
              style={{ maxHeight: 300 }}
              renderItem={({ item: f }) => {
                const on = !!selected[f.id];
                return (
                  <TouchableOpacity style={styles.row} onPress={() => setSelected((s) => ({ ...s, [f.id]: !on }))}>
                    <Avatar name={f.name} photo={f.photo} size={34} />
                    <Text style={styles.name}>{f.name}</Text>
                    <MaterialIcons name={on ? 'check-circle' : 'radio-button-unchecked'} size={22} color={on ? C.accent : C.faint} />
                  </TouchableOpacity>
                );
              }}
            />
          )}
          <TextInput
            style={styles.input}
            value={message}
            onChangeText={(v) => setMessage(v.slice(0, 200))}
            placeholder="Añade un mensaje (opcional)"
            placeholderTextColor={C.faint}
            multiline
          />
          <TouchableOpacity style={[styles.button, !ids.length && { opacity: 0.4 }]} onPress={send} disabled={!ids.length || sending}>
            {sending ? <ActivityIndicator color="#fff" /> : (
              <Text style={styles.buttonText}>{ids.length ? `Enviar a ${ids.length}` : 'Elige a quién'}</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 16, paddingBottom: 26 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  title: { color: C.text, fontSize: 16, fontWeight: '700', flex: 1, marginRight: 10 },
  empty: { color: C.muted, marginVertical: 24, textAlign: 'center', lineHeight: 20 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  name: { color: C.text, fontSize: 15, flex: 1, marginLeft: 12 },
  input: { backgroundColor: C.bg, color: C.text, borderRadius: 12, padding: 12, marginTop: 12, minHeight: 46, maxHeight: 100 },
  button: { backgroundColor: C.accent, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 12 },
  buttonText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
