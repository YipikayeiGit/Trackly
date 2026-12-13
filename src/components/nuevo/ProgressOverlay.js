import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Animated, Easing, StyleSheet, TouchableOpacity, Modal, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { auth } from '../../config/firebase';
import { C } from '../../config/theme';
import { onProgress } from '../../services/progressService';
import { shareAchievement } from '../../services/socialService';
import { tr, locale, loc } from '../../i18n/tr';

const LEVEL_TITLES = ['Recién llegado', 'Curioso', 'Aficionado', 'Espectador habitual', 'Entusiasta', 'Devorador', 'Cinéfilo', 'Experto', 'Erudito', 'Leyenda'];
const levelTitle = (n) => tr(LEVEL_TITLES[Math.min(LEVEL_TITLES.length - 1, Math.max(0, n - 1))]);

// Aviso que baja desde arriba cuando avanzas o completas una misión
function Banner({ event, onDone }) {
  const insets = useSafeAreaInsets();
  const y = useRef(new Animated.Value(-220)).current;
  const bar = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(1)).current;
  const [shared, setShared] = useState(false);
  const m = event.mission || {};
  const complete = event.type === 'complete' || event.type === 'season';
  const color = event.type === 'season' ? (event.season?.color || C.gold) : complete ? C.gold : (m.badge?.color || C.accent);
  const target = m.target || 1;
  const from = event.type === 'progress' ? event.from / target : complete ? 0.85 : 0;
  const to = event.type === 'progress' ? event.to / target : 1;

  useEffect(() => {
    bar.setValue(from);
    const stay = complete && !auth.currentUser?.isAnonymous ? 5200 : 3400;
    Animated.sequence([
      Animated.spring(y, { toValue: insets.top + 8, useNativeDriver: true, friction: 6, tension: 70 }),
      Animated.parallel([
        Animated.timing(bar, { toValue: to, duration: 900, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
        Animated.sequence([
          Animated.timing(pulse, { toValue: 1.35, duration: 220, useNativeDriver: true }),
          Animated.spring(pulse, { toValue: 1, friction: 3, useNativeDriver: true }),
        ]),
      ]),
      Animated.delay(stay),
      Animated.timing(y, { toValue: -220, duration: 300, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
    ]).start(() => onDone());
  }, []);

  const share = async () => {
    setShared(true);
    try { await shareAchievement(event.type === 'season' ? { id: event.season.id, title: event.season.title, title_en: event.season.title_en, points: event.season.bonus, badge: event.season.badge, kind: 'season' } : m); } catch (e) { setShared(false); }
  };

  const title = event.type === 'season' ? tr("¡Temporada completada!") : complete ? tr("¡Misión completada!") : tr("Misión en marcha");
  const name = event.type === 'season' ? loc(event.season) : loc(m);
  const pts = event.type === 'season' ? event.season.bonus : m.points;

  return (
    <Animated.View style={[styles.banner, { borderColor: color, transform: [{ translateY: y }] }]}>
      <Animated.View style={[styles.bannerIcon, { backgroundColor: `${color}33`, transform: [{ scale: pulse }] }]}>
        <MaterialIcons name={complete ? 'emoji-events' : (m.icon || 'flag')} size={26} color={color} />
      </Animated.View>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={[styles.bannerKicker, { color }]}>{title.toUpperCase()}</Text>
        <Text style={styles.bannerTitle} numberOfLines={1}>{name}</Text>
        {complete ? (
          <Text style={styles.bannerSub}>{tr(
              "+{0} puntos{1}",
              [pts || 0, (event.type === 'season' ? event.season.badge : m.badge) ? tr(
                " · insignia «{0}»",
                [(event.type === 'season' ? event.season.badge : m.badge).name]
              ) : '']
            )}</Text>
        ) : (
          <View style={styles.barRow}>
            <View style={styles.barBg}>
              <Animated.View style={[styles.barFill, { backgroundColor: color, width: bar.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]} />
            </View>
            <Text style={styles.barText}>{event.to}/{target}</Text>
          </View>
        )}
        {complete && !auth.currentUser?.isAnonymous ? (
          <TouchableOpacity style={[styles.shareBtn, shared && { opacity: 0.6 }]} onPress={share} disabled={shared}>
            <MaterialIcons name={shared ? 'check' : 'share'} size={14} color={C.bg} />
            <Text style={styles.shareText}>{shared ? tr("Compartido en Social") : tr("Compartir en Social")}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </Animated.View>
  );
}

// Puntos ganados al terminar algo: "+10" que salta y la barra de nivel que se llena
function PointsBanner({ event, onDone }) {
  const insets = useSafeAreaInsets();
  const y = useRef(new Animated.Value(-160)).current;
  const pop = useRef(new Animated.Value(0)).current;
  const rise = useRef(new Animated.Value(0)).current;
  const span = Math.max(1, event.nextLevelAt - event.levelStart);
  const from = Math.max(0, (event.points - event.gained - event.levelStart) / span);
  const to = Math.min(1, (event.points - event.levelStart) / span);
  const bar = useRef(new Animated.Value(from)).current;

  useEffect(() => {
    Animated.sequence([
      Animated.spring(y, { toValue: insets.top + 8, useNativeDriver: true, friction: 7, tension: 80 }),
      Animated.parallel([
        Animated.spring(pop, { toValue: 1, friction: 3, tension: 120, useNativeDriver: true }),
        Animated.timing(rise, { toValue: 1, duration: 900, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(bar, { toValue: to, duration: 1000, delay: 200, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      ]),
      Animated.delay(1600),
      Animated.timing(y, { toValue: -160, duration: 280, useNativeDriver: true }),
    ]).start(() => onDone());
  }, []);

  return (
    <Animated.View style={[styles.pointsBanner, { transform: [{ translateY: y }] }]}>
      <Animated.View style={{ transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }] }}>
        <Text style={styles.pointsBig}>+{event.gained}</Text>
      </Animated.View>
      <Animated.Text style={[styles.flyStar, { opacity: rise.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }), transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [10, -30] }) }, { scale: rise.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.4] }) }] }]}>★</Animated.Text>
      <View style={{ flex: 1, marginLeft: 12 }}>
        <Text style={styles.pointsTitle}>{tr("puntos · nivel {0}", [event.level])}</Text>
        <View style={[styles.barBg, { marginTop: 6 }]}>
          <Animated.View style={[styles.barFill, { backgroundColor: C.gold, width: bar.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]} />
        </View>
        <Text style={styles.pointsSub}>{tr(
            "{0} para el nivel {1}",
            [Math.max(0, event.nextLevelAt - event.points), event.level + 1]
          )}</Text>
      </View>
    </Animated.View>
  );
}

// Subida de nivel: pantalla completa con fiesta
function LevelUp({ event, onDone }) {
  const { width, height } = useWindowDimensions();
  const fade = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;
  const burst = useRef(new Animated.Value(0)).current;
  const text = useRef(new Animated.Value(0)).current;
  const particles = useRef(Array.from({ length: 22 }, (_, i) => ({
    angle: (i / 22) * Math.PI * 2 + Math.random() * 0.3,
    dist: 120 + Math.random() * 140,
    size: 6 + Math.random() * 10,
    color: [C.gold, C.accent, '#7FB8E6', '#9AD1A0', '#D9A3E6'][i % 5],
  }))).current;

  useEffect(() => {
    Animated.loop(Animated.timing(spin, { toValue: 1, duration: 9000, easing: Easing.linear, useNativeDriver: true })).start();
    Animated.sequence([
      Animated.timing(fade, { toValue: 1, duration: 250, useNativeDriver: true }),
      Animated.parallel([
        Animated.spring(scale, { toValue: 1, friction: 4, tension: 60, useNativeDriver: true }),
        Animated.timing(burst, { toValue: 1, duration: 1100, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ]),
      Animated.timing(text, { toValue: 1, duration: 400, useNativeDriver: true }),
    ]).start();
  }, []);

  const close = () => Animated.timing(fade, { toValue: 0, duration: 250, useNativeDriver: true }).start(onDone);
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  return (
    <Modal visible transparent animationType="none" onRequestClose={close} statusBarTranslucent>
      <Animated.View style={[styles.levelBg, { opacity: fade }]}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={close} />
        <Animated.View style={[styles.rays, { width: width * 1.6, height: width * 1.6, transform: [{ rotate }] }]}>
          {Array.from({ length: 12 }).map((_, i) => (
            <View key={i} style={[styles.ray, { height: width * 1.6, transform: [{ rotate: `${i * 15}deg` }] }]} />
          ))}
        </Animated.View>
        {particles.map((p, i) => (
          <Animated.View
            key={i}
            style={{
              position: 'absolute', top: height / 2 - 60, left: width / 2,
              width: p.size, height: p.size, borderRadius: p.size / 2, backgroundColor: p.color,
              opacity: burst.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 1, 0] }),
              transform: [
                { translateX: burst.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(p.angle) * p.dist] }) },
                { translateY: burst.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(p.angle) * p.dist] }) },
              ],
            }}
          />
        ))}
        <Animated.View style={[styles.levelCircle, { transform: [{ scale }] }]}>
          <Text style={styles.levelSmall}>{tr("NIVEL")}</Text>
          <Text style={styles.levelNum}>{event.level}</Text>
        </Animated.View>
        <Animated.View style={{ opacity: text, alignItems: 'center', transform: [{ translateY: text.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }] }}>
          <Text style={styles.levelTitle}>{tr("¡Has subido de nivel!")}</Text>
          <Text style={styles.levelName}>{levelTitle(event.level)}</Text>
          <Text style={styles.levelPts}>{tr("{0} puntos", [Number(event.points).toLocaleString(locale())])}</Text>
          <TouchableOpacity style={styles.levelBtn} onPress={close}><Text style={styles.levelBtnText}>{tr("¡Genial!")}</Text></TouchableOpacity>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

export default function ProgressOverlay() {
  const [queue, setQueue] = useState([]);
  useEffect(() => onProgress((e) => setQueue((q) => [...q, { ...e, key: `${Date.now()}-${Math.random()}` }])), []);
  const current = queue[0];
  if (!current) return null;
  const next = () => setQueue((q) => q.slice(1));
  if (current.type === 'level') return <LevelUp key={current.key} event={current} onDone={next} />;
  if (current.type === 'points') {
    return (
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <PointsBanner key={current.key} event={current} onDone={next} />
      </View>
    );
  }
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <Banner key={current.key} event={current} onDone={next} />
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { position: 'absolute', top: 0, left: 12, right: 12, flexDirection: 'row', alignItems: 'center', backgroundColor: '#1F1F25', borderRadius: 18, padding: 12, borderWidth: 1, elevation: 12, shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
  bannerIcon: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  bannerKicker: { fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  bannerTitle: { color: C.text, fontSize: 16, fontWeight: '800', marginTop: 1 },
  bannerSub: { color: C.gold, fontSize: 12, fontWeight: '700', marginTop: 2 },
  barRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  barBg: { flex: 1, height: 7, borderRadius: 4, backgroundColor: C.surface2, overflow: 'hidden' },
  barFill: { height: 7, borderRadius: 4 },
  barText: { color: C.muted, fontSize: 12, fontWeight: '700', marginLeft: 8 },
  shareBtn: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', backgroundColor: C.gold, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5, marginTop: 8 },
  shareText: { color: C.bg, fontWeight: '800', fontSize: 12, marginLeft: 4 },
  pointsBanner: { position: 'absolute', top: 0, left: 40, right: 40, flexDirection: 'row', alignItems: 'center', backgroundColor: '#1F1F25', borderRadius: 30, paddingVertical: 10, paddingHorizontal: 16, borderWidth: 1, borderColor: C.gold, elevation: 12 },
  pointsBig: { color: C.gold, fontSize: 26, fontWeight: '900' },
  flyStar: { position: 'absolute', left: 30, top: 0, color: C.gold, fontSize: 18 },
  pointsTitle: { color: C.text, fontWeight: '800', fontSize: 13 },
  pointsSub: { color: C.muted, fontSize: 11, marginTop: 3 },
  levelBg: { flex: 1, backgroundColor: 'rgba(10,10,12,0.94)', alignItems: 'center', justifyContent: 'center' },
  rays: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  ray: { position: 'absolute', width: 40, backgroundColor: 'rgba(242,193,78,0.07)' },
  levelCircle: { width: 170, height: 170, borderRadius: 85, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center', marginBottom: 28, shadowColor: C.gold, shadowOpacity: 0.8, shadowRadius: 30, elevation: 20 },
  levelSmall: { color: '#1A1A1E', fontWeight: '900', letterSpacing: 2, fontSize: 14 },
  levelNum: { color: '#1A1A1E', fontWeight: '900', fontSize: 76, lineHeight: 82 },
  levelTitle: { color: C.text, fontSize: 26, fontWeight: '900' },
  levelName: { color: C.gold, fontSize: 20, fontWeight: '800', marginTop: 6 },
  levelPts: { color: C.muted, marginTop: 6 },
  levelBtn: { backgroundColor: C.accent, borderRadius: 22, paddingHorizontal: 34, paddingVertical: 13, marginTop: 26 },
  levelBtnText: { color: '#fff', fontWeight: '900', fontSize: 16 },
});
