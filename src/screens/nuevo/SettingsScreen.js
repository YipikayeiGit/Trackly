import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Switch, Alert, ActivityIndicator } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { signOut } from 'firebase/auth';
import { auth } from '../../config/firebase';
import { C, TYPE_META } from '../../config/theme';
import { getUserPreferences, saveUserPreferences } from '../../services/storageService';
import { getEnabledTypes, invalidateEnabledTypes } from '../../services/socialService';
import { APP_VERSION } from '../../config/appVersion';
import LanguageSelector from '../../components/LanguageSelector';
import { tr } from '../../i18n/tr';
import ZapIcon from '../../components/zap/ZapIcon';
import { useZap } from '../../services/zapService';

const SYSTEM = { movie: 'MOVIES', tv: 'TV', game: 'GAMES', book: 'BOOKS' };

// Ajustes: lo que antes estaba en el menú lateral del Inicio antiguo
export default function SettingsScreen({ navigation }) {
  const [enabled, setEnabled] = useState([]);
  const [saving, setSaving] = useState(false);
  const user = auth.currentUser;
  const isGuest = !user || user.isAnonymous;
  const zap = useZap();

  useEffect(() => { getEnabledTypes(true).then(setEnabled); }, []);

  const toggle = async (type) => {
    const next = enabled.includes(type) ? enabled.filter((t) => t !== type) : [...enabled, type];
    if (!next.length) { Alert.alert(tr("Al menos una"), tr("Deja activada al menos una categoría.")); return; }
    const ordered = ['movie', 'tv', 'game', 'book'].filter((t) => next.includes(t));
    setEnabled(ordered);
    setSaving(true);
    try {
      const prefs = await getUserPreferences();
      await saveUserPreferences({
        ...prefs,
        favoriteCategories: ordered.map((t) => SYSTEM[t]),
        mainCategory: ordered.includes(String(prefs?.mainCategory || '').toLowerCase()) ? prefs.mainCategory : SYSTEM[ordered[0]],
      });
      invalidateEnabledTypes();
    } catch (e) {
      Alert.alert(tr("No se pudo guardar"), tr("Inténtalo de nuevo."));
    } finally {
      setSaving(false);
    }
  };

  const logout = () => {
    Alert.alert(
      tr("Cerrar sesión"),
      isGuest ? tr("Eres invitado: si cierras sesión perderás tus listas de este móvil.") : tr("¿Seguro que quieres cerrar sesión?"),
      [
        { text: tr("Cancelar"), style: 'cancel' },
        {
          text: tr("Cerrar sesión"), style: 'destructive', onPress: async () => {
            try {
              await signOut(auth);
              const root = navigation.getParent?.() || navigation;
              root.reset({ index: 0, routes: [{ name: tr("Login") }] });
            } catch (e) {
              Alert.alert(tr("No se pudo cerrar sesión"));
            }
          },
        },
      ]
    );
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, paddingBottom: 90 }}>
      <Text style={styles.section}>{tr("CUENTA")}</Text>
      <View style={styles.card}>
        {isGuest ? (
          <>
            <Text style={styles.text}>{tr(
              "Estás como invitado. Crea una cuenta para no perder tus listas y usar la parte social."
            )}</Text>
            <TouchableOpacity style={styles.primary} onPress={() => navigation.navigate('Register', { isLinkingAnonymous: true })}>
              <Text style={styles.primaryText}>{tr("Crear cuenta")}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.secondary} onPress={() => navigation.navigate('Login')}>
              <Text style={styles.secondaryText}>{tr("Ya tengo cuenta")}</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <Text style={styles.label}>{tr("Nombre")}</Text>
            <Text style={styles.value}>{user.displayName || '—'}</Text>
            <Text style={[styles.label, { marginTop: 10 }]}>{tr("Correo")}</Text>
            <Text style={styles.value}>{user.email || '—'}</Text>
          </>
        )}
      </View>

      <Text style={styles.section}>{tr("CATEGORÍAS QUE SIGUES ")}{saving ? <ActivityIndicator size="small" color={C.accent} /> : null}</Text>
      <View style={styles.card}>
        {Object.entries(TYPE_META).map(([t, m], i) => (
          <View key={t} style={[styles.row, i > 0 && styles.rowBorder]}>
            <MaterialIcons name={m.icon} size={22} color={m.color} />
            <Text style={styles.rowText}>{m.plural}</Text>
            <Switch value={enabled.includes(t)} onValueChange={() => toggle(t)} trackColor={{ true: C.accent, false: C.surface2 }} thumbColor="#fff" />
          </View>
        ))}
        <Text style={styles.hint}>{tr("Decide qué ves en Inicio, Social, Noticias y Biblioteca.")}</Text>
      </View>

      {!isGuest ? (
        <>
          <Text style={styles.section}>{tr("APPS CONECTADAS")}</Text>
          <TouchableOpacity style={[styles.card, styles.row]} onPress={() => navigation.navigate('ZapSettings')} activeOpacity={0.85}>
            <ZapIcon size={30} />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={[styles.rowText, { marginLeft: 0 }]}>Zap TV</Text>
              <Text style={styles.hint}>{zap.links.length ? tr("Conectado · {0}", [zap.links.map((l) => l.deviceName || 'Zap TV').join(', ')]) : tr("Conecta tu tele para apuntar lo que ves")}</Text>
            </View>
            <MaterialIcons name="chevron-right" size={22} color={C.faint} />
          </TouchableOpacity>
        </>
      ) : null}

      <Text style={styles.section}>{tr("IDIOMA")}</Text>
      <View style={styles.card}><LanguageSelector /></View>

      <Text style={styles.section}>{tr("SOBRE TRACKLY")}</Text>
      <View style={styles.card}>
        <View style={styles.row}>
          <MaterialIcons name="info-outline" size={22} color={C.muted} />
          <Text style={styles.rowText}>{tr("Versión")}</Text>
          <Text style={styles.value}>{APP_VERSION}</Text>
        </View>
      </View>

      <TouchableOpacity style={styles.logout} onPress={logout}>
        <MaterialIcons name="logout" size={20} color={C.accent} />
        <Text style={styles.logoutText}>{tr("Cerrar sesión")}</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  section: { color: C.muted, fontSize: 12, fontWeight: '800', letterSpacing: 1, marginTop: 18, marginBottom: 8 },
  card: { backgroundColor: C.surface, borderRadius: 14, padding: 14 },
  text: { color: C.text, lineHeight: 20 },
  label: { color: C.muted, fontSize: 12 },
  value: { color: C.text, fontSize: 15, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  rowText: { color: C.text, fontSize: 15, flex: 1, marginLeft: 12 },
  hint: { color: C.faint, fontSize: 12, marginTop: 8 },
  primary: { backgroundColor: C.accent, borderRadius: 12, paddingVertical: 12, alignItems: 'center', marginTop: 12 },
  primaryText: { color: '#fff', fontWeight: '800' },
  secondary: { borderRadius: 12, paddingVertical: 12, alignItems: 'center', marginTop: 8, borderWidth: 1, borderColor: C.border },
  secondaryText: { color: C.text, fontWeight: '700' },
  logout: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 26, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: C.accent },
  logoutText: { color: C.accent, fontWeight: '800', marginLeft: 8 },
});
