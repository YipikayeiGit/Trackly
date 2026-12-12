import React, { useEffect, useState } from 'react';
import {
  View, Text, Modal, TouchableOpacity, TextInput, FlatList, StyleSheet, ActivityIndicator,
  KeyboardAvoidingView, Platform, Alert,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { auth } from '../../config/firebase';
import { C, relativeTime } from '../../config/theme';
import { getComments, addComment, deleteComment, report } from '../../services/socialService';
import Avatar from './Avatar';

// Comentarios de una actividad. Solo los ven el dueño y sus amigos.
export default function CommentsModal({ visible, activity, onClose, onChanged }) {
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const myId = auth.currentUser?.uid;

  useEffect(() => {
    if (!visible || !activity) return;
    let alive = true;
    setLoading(true);
    getComments(activity.aid)
      .then((c) => alive && setComments(c))
      .catch(() => alive && setComments([]))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [visible, activity?.aid]);

  const send = async () => {
    const clean = text.trim();
    if (!clean || sending) return;
    setSending(true);
    try {
      const c = await addComment(activity.aid, activity.ownerId, clean);
      if (c) {
        setComments((prev) => [...prev, c]);
        setText('');
        onChanged?.(1, c);
      }
    } catch (e) {
      Alert.alert('No se pudo comentar', 'Comprueba tu conexión e inténtalo de nuevo.');
    } finally {
      setSending(false);
    }
  };

  const options = (c) => {
    const mine = c.authorId === myId;
    const canDelete = mine || activity.ownerId === myId;
    const buttons = [];
    if (canDelete) {
      buttons.push({
        text: 'Borrar', style: 'destructive', onPress: async () => {
          try {
            await deleteComment(activity.aid, c.id);
            setComments((prev) => prev.filter((x) => x.id !== c.id));
            onChanged?.(-1);
          } catch (e) {
            Alert.alert('No se pudo borrar');
          }
        },
      });
    }
    if (!mine) {
      buttons.push({
        text: 'Denunciar', onPress: async () => {
          try {
            await report('comment', `reactions/${activity.aid}/comments/${c.id}`, 'Contenido inapropiado');
            Alert.alert('Gracias', 'Revisaremos este comentario.');
          } catch (e) {
            Alert.alert('No se pudo enviar la denuncia');
          }
        },
      });
    }
    buttons.push({ text: 'Cancelar', style: 'cancel' });
    Alert.alert('Comentario', undefined, buttons);
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.overlay}>
        <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title} numberOfLines={1}>Comentarios · {activity?.title}</Text>
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <MaterialIcons name="close" size={22} color={C.muted} />
            </TouchableOpacity>
          </View>
          {loading ? (
            <ActivityIndicator color={C.accent} style={{ marginVertical: 30 }} />
          ) : (
            <FlatList
              data={comments}
              keyExtractor={(c) => c.id}
              style={{ maxHeight: 380 }}
              ListEmptyComponent={<Text style={styles.empty}>Aún no hay comentarios. ¡Sé el primero!</Text>}
              renderItem={({ item: c }) => (
                <TouchableOpacity style={styles.row} onLongPress={() => options(c)} activeOpacity={0.8}>
                  <Avatar name={c.authorName} photo={c.authorPhoto} size={30} />
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={styles.name}>
                      {c.authorName} <Text style={styles.time}>· {relativeTime(c.t)}</Text>
                    </Text>
                    <Text style={styles.text}>{c.text}</Text>
                  </View>
                  <TouchableOpacity onPress={() => options(c)} hitSlop={10}>
                    <MaterialIcons name="more-horiz" size={18} color={C.faint} />
                  </TouchableOpacity>
                </TouchableOpacity>
              )}
            />
          )}
          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              value={text}
              onChangeText={(v) => setText(v.slice(0, 280))}
              placeholder="Escribe un comentario…"
              placeholderTextColor={C.faint}
              multiline
            />
            <TouchableOpacity onPress={send} disabled={!text.trim() || sending} style={styles.send}>
              {sending ? <ActivityIndicator size="small" color="#fff" /> : <MaterialIcons name="send" size={20} color={text.trim() ? C.accent : C.faint} />}
            </TouchableOpacity>
          </View>
          <Text style={styles.hint}>{text.length}/280 · Solo lo ven {activity?.ownerId === myId ? 'tus amigos' : `${activity?.ownerName} y sus amigos`}</Text>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 16, paddingBottom: 24 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.border, marginBottom: 10 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  title: { color: C.text, fontSize: 16, fontWeight: '700', flex: 1, marginRight: 10 },
  empty: { color: C.muted, textAlign: 'center', marginVertical: 26 },
  row: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 9 },
  name: { color: C.text, fontWeight: '700', fontSize: 13 },
  time: { color: C.faint, fontWeight: '400' },
  text: { color: C.text, fontSize: 14, marginTop: 2, lineHeight: 19 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', backgroundColor: C.bg, borderRadius: 14, paddingHorizontal: 12, marginTop: 10 },
  input: { flex: 1, color: C.text, minHeight: 42, maxHeight: 100, paddingVertical: 10, fontSize: 14 },
  send: { padding: 10 },
  hint: { color: C.faint, fontSize: 11, marginTop: 6 },
});
