import React from 'react';
import { View, Text, Modal, TouchableOpacity, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C } from '../../config/theme';
import { tr } from '../../i18n/tr';

// Menú inferior propio: se cierra tocando fuera, con "atrás" o con Cancelar
export default function ActionSheet({ visible, title, options = [], onClose }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={onClose}>
        <TouchableOpacity activeOpacity={1} style={[styles.sheet, { paddingBottom: 12 + insets.bottom }]}>
          <View style={styles.handle} />
          {title ? <Text style={styles.title} numberOfLines={1}>{title}</Text> : null}
          {options.map((o) => (
            <TouchableOpacity key={o.label} style={styles.row} onPress={() => { onClose(); setTimeout(() => o.onPress?.(), 150); }} disabled={o.disabled}>
              <MaterialIcons name={o.icon || 'chevron-right'} size={22} color={o.destructive ? C.accent : o.disabled ? C.faint : C.text} />
              <Text style={[styles.label, o.destructive && { color: C.accent }, o.disabled && { color: C.faint }]}>{o.label}</Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity style={styles.cancel} onPress={onClose}>
            <Text style={styles.cancelText}>{tr("Cerrar")}</Text>
          </TouchableOpacity>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 16, paddingTop: 8 },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: C.border, marginBottom: 10 },
  title: { color: C.muted, fontSize: 13, fontWeight: '700', marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
  label: { color: C.text, fontSize: 16, marginLeft: 14, fontWeight: '600' },
  cancel: { marginTop: 6, backgroundColor: C.surface2, borderRadius: 14, paddingVertical: 13, alignItems: 'center' },
  cancelText: { color: C.text, fontWeight: '700', fontSize: 15 },
});
