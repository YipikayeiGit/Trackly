import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { C } from '../../config/theme';
import { useZap } from '../../services/zapService';
import ZapIcon from './ZapIcon';
import { tr } from '../../i18n/tr';

// Aviso discreto en Inicio: "3 títulos vistos en Zap TV"
export default function ZapInboxBanner({ navigation }) {
  const z = useZap();
  const n = z.inbox.length;
  if (!n) return null;
  const names = z.inbox.slice(0, 3).map((g) => g.title);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} ${tr('y')} ${names[names.length - 1]}` : names[0];
  return (
    <TouchableOpacity style={styles.card} activeOpacity={0.85} onPress={() => navigation.navigate('ZapInbox')}>
      <ZapIcon size={46} />
      <View style={{ flex: 1, marginHorizontal: 12 }}>
        <Text style={styles.title}>{n === 1 ? tr('1 título visto en Zap TV') : tr('{0} títulos vistos en Zap TV', [n])}</Text>
        <Text style={styles.sub} numberOfLines={2}>{n > 3 ? tr('{0} y más. ¿Cuáles son tuyos?', [names.join(', ')]) : tr('{0}. ¿Cuáles son tuyos?', [list])}</Text>
      </View>
      <View style={styles.pill}><Text style={styles.pillText}>{tr('Revisar')}</Text></View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 18, borderWidth: 1, borderColor: C.border, padding: 14, marginHorizontal: 16, marginTop: 12 },
  title: { color: C.text, fontWeight: '800', fontSize: 15 },
  sub: { color: C.muted, fontSize: 12, marginTop: 3, lineHeight: 16 },
  pill: { backgroundColor: C.accent, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6 },
  pillText: { color: '#fff', fontWeight: '800', fontSize: 12 },
});
