import React, { useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, TextInput, StyleSheet, Switch, Alert, ActivityIndicator, Image } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { C, imageUrl, relativeTime } from '../../config/theme';
import { useZap, pairWithCode, unlink, setZapPref, unignore } from '../../services/zapService';
import ZapIcon from '../../components/zap/ZapIcon';
import { tr } from '../../i18n/tr';

const ERRORS = {
  badcode: 'El código tiene 6 letras y números. Míralo en la tele.',
  notfound: 'No encontramos ese código. Comprueba que la tele lo sigue mostrando.',
  used: 'Ese código ya se ha usado. Pide uno nuevo en la tele.',
  expired: 'Ese código ha caducado. Pide uno nuevo en la tele.',
};

// Ajustes › Zap TV: conectar la tele, qué llega a la bandeja, títulos ignorados
export default function ZapSettingsScreen({ navigation }) {
  const z = useZap();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const p = z.prefs || {};

  const connect = async () => {
    setBusy(true);
    setDone(null);
    try {
      const name = await pairWithCode(code);
      setDone(name);
      setCode('');
    } catch (e) {
      const msg = ERRORS[e.message] || 'No se pudo conectar. Comprueba tu conexión e inténtalo de nuevo.';
      Alert.alert(tr('No se pudo conectar'), tr(msg));
    } finally {
      setBusy(false);
    }
  };

  const askUnlink = (l) => Alert.alert(
    tr('Desconectar {0}', [l.deviceName || 'Zap TV']),
    tr('La tele dejará de enviar lo que veas y ya no podrá tocar Tu lista Zap. Tu lista se queda en Trackly.'),
    [
      { text: tr('Cancelar'), style: 'cancel' },
      { text: tr('Desconectar'), style: 'destructive', onPress: () => unlink(l.id).catch(() => Alert.alert(tr('No se pudo desconectar'), tr('Inténtalo de nuevo.'))) },
    ],
  );

  const toggle = (k) => setZapPref({ [k]: !p[k] }).catch(() => {});

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      <View style={styles.headRow}>
        <ZapIcon size={44} />
        <Text style={styles.intro}>{tr('Lo que termines de ver en Zap TV te llega a la bandeja «Visto en Zap TV». Nada se apunta solo: tú eliges qué es tuyo.')}</Text>
      </View>

      <Text style={styles.section}>{tr('CONECTAR UNA TELE')}</Text>
      <View style={styles.card}>
        <Text style={styles.text}>{tr('En la tele, abre Zap › Ajustes › Conectar con Trackly y escribe aquí el código que aparece.')}</Text>
        <TextInput
          style={styles.code}
          value={code}
          onChangeText={(t) => setCode(t.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))}
          placeholder="K7P4QX"
          placeholderTextColor={C.faint}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={6}
          accessibilityLabel={tr('Código de la tele')}
        />
        <TouchableOpacity style={[styles.primary, (code.length !== 6 || busy) && { opacity: 0.5 }]} disabled={code.length !== 6 || busy} onPress={connect}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>{tr('Conectar')}</Text>}
        </TouchableOpacity>
        {done ? (
          <View style={styles.ok}>
            <MaterialIcons name="check-circle" size={22} color={C.green} />
            <Text style={styles.okText}>{tr('Conectado · {0}', [done])}</Text>
          </View>
        ) : null}
      </View>

      {z.links.length ? (
        <>
          <Text style={styles.section}>{tr('TELES CONECTADAS')}</Text>
          <View style={styles.card}>
            {z.links.map((l, i) => (
              <View key={l.id} style={[styles.row, i > 0 && styles.rowBorder]}>
                <ZapIcon size={34} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={styles.rowText}>{l.deviceName || 'Zap TV'}</Text>
                  <Text style={styles.hint}>{l.lastSeen ? tr('Último aviso {0}', [relativeTime(l.lastSeen)]) : tr('Conectada')}</Text>
                </View>
                <TouchableOpacity onPress={() => askUnlink(l)} style={styles.unlink}>
                  <Text style={styles.unlinkText}>{tr('Desconectar')}</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>

          <Text style={styles.section}>{tr('QUÉ LLEGA A LA BANDEJA')}</Text>
          <View style={styles.card}>
            <View style={styles.row}>
              <Text style={[styles.rowText, { marginLeft: 0 }]}>{tr('Películas')}</Text>
              <Switch value={!p.skipMovies} onValueChange={() => toggle('skipMovies')} trackColor={{ true: C.accent, false: C.surface2 }} thumbColor="#fff" />
            </View>
            <View style={[styles.row, styles.rowBorder]}>
              <Text style={[styles.rowText, { marginLeft: 0 }]}>{tr('Series')}</Text>
              <Switch value={!p.skipTv} onValueChange={() => toggle('skipTv')} trackColor={{ true: C.accent, false: C.surface2 }} thumbColor="#fff" />
            </View>
            <View style={[styles.row, styles.rowBorder]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.rowText, { marginLeft: 0 }]}>{tr('Ocultar lo infantil (TP y +7)')}</Text>
                <Text style={styles.hint}>{tr('Ni siquiera llega a la bandeja')}</Text>
              </View>
              <Switch value={!!p.hideKids} onValueChange={() => toggle('hideKids')} trackColor={{ true: C.accent, false: C.surface2 }} thumbColor="#fff" />
            </View>
          </View>
        </>
      ) : null}

      {(p.ignored || []).length ? (
        <>
          <Text style={styles.section}>{tr('IGNORADOS SIEMPRE')}</Text>
          <View style={styles.card}>
            {p.ignored.map((g, i) => (
              <View key={g.key} style={[styles.row, i > 0 && styles.rowBorder]}>
                {g.poster ? <Image source={{ uri: imageUrl(g.poster, 'w92') }} style={styles.thumb} /> : <View style={styles.thumb} />}
                <Text style={styles.rowText} numberOfLines={1}>{g.title}</Text>
                <TouchableOpacity onPress={() => unignore(g.key)} style={{ padding: 8 }}>
                  <Text style={styles.link}>{tr('Volver a mostrar')}</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        </>
      ) : null}

      <Text style={styles.foot}>{tr('Zap TV no tiene tu contraseña ni acceso a tu cuenta: solo puede avisar de lo que se ve y tocar Tu lista Zap. Solo cuenta lo que se vea desde que la conectas.')}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  intro: { color: C.muted, flex: 1, lineHeight: 19, fontSize: 13 },
  section: { color: C.muted, fontSize: 12, fontWeight: '800', letterSpacing: 1, marginTop: 20, marginBottom: 8 },
  card: { backgroundColor: C.surface, borderRadius: 14, padding: 14 },
  text: { color: C.text, lineHeight: 20 },
  code: { marginTop: 12, backgroundColor: C.surface2, borderRadius: 12, color: C.text, fontSize: 28, fontWeight: '800', letterSpacing: 10, textAlign: 'center', paddingVertical: 12, borderWidth: 1, borderColor: C.border },
  primary: { backgroundColor: C.accent, borderRadius: 12, paddingVertical: 13, alignItems: 'center', marginTop: 12 },
  primaryText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  ok: { flexDirection: 'row', alignItems: 'center', marginTop: 12, backgroundColor: '#16271A', borderRadius: 12, padding: 12 },
  okText: { color: '#A3D9A5', fontWeight: '700', marginLeft: 8 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  rowText: { color: C.text, fontSize: 15, flex: 1, marginLeft: 12 },
  hint: { color: C.faint, fontSize: 12, marginTop: 2 },
  unlink: { backgroundColor: '#2A1814', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8 },
  unlinkText: { color: '#FF8A75', fontWeight: '700', fontSize: 13 },
  thumb: { width: 30, height: 44, borderRadius: 5, backgroundColor: C.surface2 },
  link: { color: C.blue, fontWeight: '700' },
  foot: { color: C.faint, fontSize: 12, lineHeight: 18, marginTop: 22 },
});
