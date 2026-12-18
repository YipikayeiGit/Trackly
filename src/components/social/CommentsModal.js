import React, { useEffect, useState } from 'react';
import {
  View, Text, Modal, TouchableOpacity, TextInput, FlatList, StyleSheet, ActivityIndicator, Image, Alert, useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { auth } from '../../config/firebase';
import { C, relativeTime } from '../../config/theme';
import { getComments, addComment, deleteComment, isNotFriendYet, syncFriendships } from '../../services/socialService';
import Avatar from './Avatar';
import { tr } from '../../i18n/tr';

// Comentarios de una actividad: un bocadillo arriba, encima de la película,
// con el teclado ya abierto. Solo los ven el dueño y sus amigos.
export default function CommentsModal({ visible, activity, onClose, onChanged }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [comments, setComments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const myId = auth.currentUser?.uid;
  // En orden (el primero arriba); si hay más de 5, los anteriores se ocultan tras un botón
  const [showAll, setShowAll] = useState(false);
  const hiddenCount = showAll ? 0 : Math.max(0, comments.length - 5);
  const visibleComments = hiddenCount ? comments.slice(hiddenCount) : comments;

  useEffect(() => {
    if (!visible || !activity) return undefined;
    let alive = true;
    setText('');
    setLoading(true);
    setShowAll(false);
    getComments(activity.aid)
      .then((c) => alive && setComments([...c].sort((a, b) => (a.t || 0) - (b.t || 0))))
      .catch(() => alive && setComments([]))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [visible, activity?.aid]);

  const send = async () => {
    const clean = text.trim();
    if (!clean || sending) return;
    setSending(true);
    try {
      const meta = { ownerName: activity.ownerName || '', title: activity.title || '', image: activity.image || null, type: activity.type || null };
      let c;
      try {
        c = await addComment(activity.aid, activity.ownerId, clean, meta);
      } catch (e) {
        // Amistad aceptada con una versión anterior: se completa ahora y se reintenta
        if (!isNotFriendYet(e)) throw e;
        await syncFriendships(true);
        c = await addComment(activity.aid, activity.ownerId, clean, meta);
      }
      if (c) {
        setComments((prev) => [...prev, c]);
        setText('');
        onChanged?.(1, c);
      }
    } catch (e) {
      if (isNotFriendYet(e)) {
        Alert.alert(tr('No se pudo guardar'), tr('No sois amigos con {0} en este momento. Revisa la solicitud en Amigos.', [activity.ownerName || tr('Tu amigo')]));
      } else {
        Alert.alert(tr("No se pudo comentar"), tr("Comprueba tu conexión e inténtalo de nuevo."));
      }
    } finally {
      setSending(false);
    }
  };

  const remove = (c) => {
    Alert.alert(tr("¿Borrar el comentario?"), undefined, [
      { text: tr("Cancelar"), style: 'cancel' },
      {
        text: tr("Borrar"), style: 'destructive', onPress: async () => {
          try {
            await deleteComment(activity.aid, c.id);
            setComments((prev) => prev.filter((x) => x.id !== c.id));
            onChanged?.(-1);
          } catch (e) { /* nada */ }
        },
      },
    ]);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.overlay}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />
        <View style={[styles.wrap, { paddingTop: insets.top + 16 }]}>
          {/* La película/serie de la que se habla */}
          <View style={styles.itemRow}>
            {activity?.image ? <Image source={{ uri: activity.image }} style={styles.poster} /> : null}
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.itemTitle} numberOfLines={2}>{activity?.title}</Text>
              <Text style={styles.itemSub}>{tr("de {0}", [activity?.ownerName])}</Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={10}><MaterialIcons name="close" size={24} color="#fff" /></TouchableOpacity>
          </View>

          {/* Bocadillo */}
          <View style={styles.bubble}>
            <View style={styles.tip} />
            {loading ? (
              <ActivityIndicator color={C.accent} style={{ marginVertical: 14 }} />
            ) : comments.length ? (
              <FlatList
                data={visibleComments}
                ListHeaderComponent={hiddenCount ? (
                  <TouchableOpacity onPress={() => setShowAll(true)} style={{ paddingVertical: 6 }}>
                    <Text style={styles.more}>{hiddenCount === 1 ? tr('Ver 1 comentario anterior') : tr('Ver {0} comentarios anteriores', [hiddenCount])}</Text>
                  </TouchableOpacity>
                ) : null}
                keyExtractor={(c) => c.id}
                style={{ maxHeight: height * 0.32 }}
                renderItem={({ item: c }) => (
                  <TouchableOpacity style={styles.row} onLongPress={() => (c.authorId === myId || activity.ownerId === myId) && remove(c)} activeOpacity={0.9}>
                    <Avatar name={c.authorName} photo={c.authorPhoto} size={26} />
                    <View style={{ flex: 1, marginLeft: 8 }}>
                      <Text style={styles.name}>{c.authorName} <Text style={styles.time}>{relativeTime(c.t)}</Text></Text>
                      <Text style={styles.text}>{c.text}</Text>
                    </View>
                  </TouchableOpacity>
                )}
              />
            ) : null}
            <View style={styles.inputRow}>
              <TextInput
                style={styles.input}
                value={text}
                onChangeText={(v) => setText(v.slice(0, 280))}
                placeholder={comments.length ? tr("Responde…") : tr("Escribe un comentario…")}
                placeholderTextColor={C.faint}
                autoFocus
                multiline
              />
              <TouchableOpacity onPress={send} disabled={!text.trim() || sending} style={styles.send}>
                {sending ? <ActivityIndicator size="small" color={C.accent} /> : <MaterialIcons name="send" size={22} color={text.trim() ? C.accent : C.faint} />}
              </TouchableOpacity>
            </View>
          </View>
          {comments.length ? <Text style={styles.hint}>{tr("Mantén pulsado un comentario tuyo para borrarlo")}</Text> : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)' },
  wrap: { paddingHorizontal: 16 },
  itemRow: { flexDirection: 'row', alignItems: 'center' },
  poster: { width: 54, height: 80, borderRadius: 8, backgroundColor: C.surface2 },
  itemTitle: { color: '#fff', fontSize: 17, fontWeight: '800' },
  itemSub: { color: C.muted, marginTop: 2 },
  bubble: { backgroundColor: C.surface, borderRadius: 18, padding: 12, marginTop: 16 },
  tip: { position: 'absolute', top: -7, left: 22, width: 14, height: 14, backgroundColor: C.surface, transform: [{ rotate: '45deg' }] },
  row: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 6 },
  more: { color: C.accent, fontWeight: '700', fontSize: 13 },
  name: { color: C.text, fontWeight: '700', fontSize: 13 },
  time: { color: C.faint, fontWeight: '400', fontSize: 11 },
  text: { color: C.text, fontSize: 14, marginTop: 1, lineHeight: 19 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', backgroundColor: C.bg, borderRadius: 14, paddingLeft: 12, marginTop: 6 },
  input: { flex: 1, color: C.text, minHeight: 44, maxHeight: 110, paddingVertical: 10, fontSize: 15 },
  send: { padding: 11 },
  hint: { color: C.faint, fontSize: 11, marginTop: 8, textAlign: 'center' },
});
