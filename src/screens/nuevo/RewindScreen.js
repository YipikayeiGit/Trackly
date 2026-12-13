import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableWithoutFeedback, TouchableOpacity, Animated, Easing, Image, ActivityIndicator, useWindowDimensions, StatusBar, Share,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { C, TYPE_META } from '../../config/theme';
import { getMyLocalData, getMyGamification } from '../../services/discoverService';
import { getFriends, getEnabledTypes } from '../../services/socialService';
import { checkProgress } from '../../services/progressService';
import { computeRewind, REWIND_SEEN_KEY } from '../../services/rewindService';
import { tr, locale } from '../../i18n/tr';

export { REWIND_SEEN_KEY };
const DURATION = 7000;
const TYPE_ICON = { movie: 'movie', tv: 'tv', game: 'sports-esports', book: 'menu-book' };

// ---------- Piezas animadas ----------
const useEnter = (active, delay = 0, dur = 650) => {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active) { v.setValue(0); return; }
    Animated.timing(v, { toValue: 1, duration: dur, delay, easing: Easing.out(Easing.back(1.4)), useNativeDriver: true }).start();
  }, [active]);
  return v;
};

// Entra subiendo y apareciendo
const Rise = ({ active, delay = 0, children, style, from = 40 }) => {
  const v = useEnter(active, delay);
  return (
    <Animated.View style={[style, { opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }), transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
};

// Entra creciendo desde el centro
const Pop = ({ active, delay = 0, children, style }) => {
  const v = useEnter(active, delay, 800);
  return (
    <Animated.View style={[style, { opacity: v.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }), transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }] }]}>
      {children}
    </Animated.View>
  );
};

// Número que cuenta hacia arriba
const CountUp = ({ active, to, delay = 200, style, suffix = '' }) => {
  const v = useRef(new Animated.Value(0)).current;
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!active) { v.setValue(0); setN(0); return undefined; }
    const id = v.addListener(({ value }) => setN(Math.round(value)));
    Animated.timing(v, { toValue: to, duration: 1600, delay, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    return () => v.removeListener(id);
  }, [active, to]);
  return <Text style={style}>{n.toLocaleString(locale())}{suffix}</Text>;
};

// Confeti que cae: cada trozo a su ritmo, con salidas escalonadas
const ConfettiBit = ({ b, height }) => {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let alive = true;
    const run = (first) => {
      v.setValue(0);
      Animated.timing(v, { toValue: 1, duration: b.dur, delay: first ? b.delay : Math.random() * 400, easing: Easing.linear, useNativeDriver: true })
        .start(({ finished }) => { if (finished && alive && b.loops-- > 0) run(false); });
    };
    run(true);
    return () => { alive = false; v.stopAnimation(); };
  }, []);
  return (
    <Animated.View
      style={{
        position: 'absolute', left: b.x, top: -30, width: b.size, height: b.size * (b.round ? 1 : 1.7), borderRadius: b.round ? b.size / 2 : 2, backgroundColor: b.color,
        opacity: v.interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 1, 0] }),
        transform: [
          { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, height + 60] }) },
          { translateX: v.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, b.sway, 0, -b.sway, 0] }) },
          { rotate: v.interpolate({ inputRange: [0, 1], outputRange: [`${b.rot}deg`, `${b.rot + b.spin}deg`] }) },
          { scaleX: v.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [1, 0.3, 1, 0.3, 1] }) },
        ],
      }}
    />
  );
};
const Confetti = ({ active, count = 34 }) => {
  const { width, height } = useWindowDimensions();
  const bits = useMemo(() => Array.from({ length: count }, (_, i) => ({
    x: Math.random() * width,
    delay: Math.random() * 2200,
    dur: 2600 + Math.random() * 2600,
    rot: Math.random() * 360,
    spin: (Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 540),
    sway: 12 + Math.random() * 30,
    size: 6 + Math.random() * 7,
    round: Math.random() > 0.7,
    loops: 1 + Math.floor(Math.random() * 2),
    color: ['#F2C14E', '#E5533D', '#5B8DEF', '#9AD1A0', '#D9A3E6', '#F4F1EA'][i % 6],
  })), [width, count]);
  if (!active) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {bits.map((b, i) => <ConfettiBit key={i} b={b} height={height} />)}
    </View>
  );
};

// Círculos de fondo que flotan despacio
const Blobs = ({ colors }) => {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 5000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(v, { toValue: 0, duration: 5000, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, []);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[styles.blob, { backgroundColor: colors[0], top: -80, left: -60, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, 40] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.15] }) }] }]} />
      <Animated.View style={[styles.blob, { backgroundColor: colors[1], bottom: -100, right: -80, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -50] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [1.1, 0.95] }) }] }]} />
    </View>
  );
};

const MONTHS = () => Array.from({ length: 12 }, (_, i) => new Date(2026, i, 1).toLocaleDateString(locale(), { month: 'short' }).replace('.', ''));
const MONTH_LONG = (i) => new Date(2026, i, 1).toLocaleDateString(locale(), { month: 'long' });

// Barras de meses que crecen
const MonthBars = ({ active, months, top }) => {
  const max = Math.max(1, ...months);
  const v = useEnter(active, 300, 1200);
  const labels = MONTHS();
  return (
    <View style={styles.bars}>
      {months.map((n, i) => (
        <View key={i} style={styles.barCol}>
          <View style={styles.barTrack}>
            <Animated.View style={[styles.bar, { backgroundColor: i === top ? '#F2C14E' : 'rgba(255,255,255,0.35)', height: `${Math.max(4, (n / max) * 100)}%`, transform: [{ scaleY: v }], opacity: v }]} />
          </View>
          <Text style={[styles.barLabel, i === top && { color: '#F2C14E' }]}>{labels[i].slice(0, 1).toUpperCase()}</Text>
        </View>
      ))}
    </View>
  );
};

// ---------- Diapositivas ----------
const buildSlides = (r) => {
  const s = [];
  s.push({ id: 'intro', bg: ['#E5533D', '#7A1E4D', '#1A0B2E'], blobs: ['#F2C14E55', '#5B8DEF44'] });
  if (r.total) {
    s.push({ id: 'total', bg: ['#1B2A6B', '#3A1C71', '#0F0F11'], blobs: ['#5B8DEF55', '#E5533D33'] });
    if (r.hours > 0 && (r.types || []).some((t) => t === 'movie' || t === 'tv')) s.push({ id: 'hours', bg: ['#0B3D2E', '#14532D', '#0F0F11'], blobs: ['#9AD1A055', '#F2C14E33'] });
    s.push({ id: 'month', bg: ['#4A1D96', '#1E1B4B', '#0F0F11'], blobs: ['#D9A3E655', '#5B8DEF33'] });
    if (r.genres.length) s.push({ id: 'genres', bg: ['#7C2D12', '#431407', '#0F0F11'], blobs: ['#F2C14E44', '#E5533D44'] });
    const TOP_BG = { movie: ['#7F1D1D', '#1F2937', '#0F0F11'], tv: ['#3B0764', '#1E1B4B', '#0F0F11'], game: ['#14532D', '#0F172A', '#0F0F11'], book: ['#78350F', '#1C1917', '#0F0F11'] };
    Object.keys(r.topByType || {}).forEach((t) => s.push({ id: `top-${t}`, type: t, bg: TOP_BG[t], blobs: ['#F2C14E33', '#E5533D33'] }));
  }
  s.push({ id: 'persona', bg: ['#BE185D', '#6D28D9', '#0F0F11'], blobs: ['#F2C14E44', '#5B8DEF44'] });
  if (r.soulmate) s.push({ id: 'friend', bg: ['#0E7490', '#1E3A8A', '#0F0F11'], blobs: ['#9AD1A044', '#D9A3E644'] });
  s.push({ id: 'level', bg: ['#B45309', '#7C2D12', '#0F0F11'], blobs: ['#F2C14E66', '#E5533D44'] });
  s.push({ id: 'news', bg: ['#E5533D', '#3B0A2A', '#0F0F11'], blobs: ['#F2C14E44', '#5B8DEF44'] });
  s.push({ id: 'summary', bg: ['#0F0F11', '#1A1A1E', '#0F0F11'], blobs: ['#E5533D33', '#5B8DEF33'], final: true });
  return s;
};

const Big = ({ children, style }) => <Text style={[styles.big, style]}>{children}</Text>;
const Kicker = ({ children }) => <Text style={styles.kicker}>{children}</Text>;

function Slide({ slide, active, r, width }) {
  const posterW = Math.min(150, (width - 64) / 3);
  if (slide.id.startsWith('top-')) {
    const list = r.topByType[slide.type] || [];
    const kick = { movie: tr('TUS MEJORES PELÍCULAS'), tv: tr('TUS MEJORES SERIES'), game: tr('TUS MEJORES JUEGOS'), book: tr('TUS MEJORES LIBROS') }[slide.type];
    return (
      <View style={styles.center}>
        <Rise active={active}><Kicker>{kick}</Kicker></Rise>
        <View style={styles.posters}>
          {list.map((p, i) => {
            const n = list.length;
            const rot = n === 1 ? 0 : n === 2 ? [-6, 6][i] : [-8, 0, 8][i];
            const mid = n === 3 && i === 1;
            return (
              <Pop key={`${p.type}-${p.id}`} active={active} delay={300 + i * 250} style={{ marginHorizontal: -6, zIndex: mid ? 2 : 1, transform: [{ rotate: `${rot}deg` }, { translateY: mid ? -12 : 0 }] }}>
                {p.image ? <Image source={{ uri: p.image }} style={[styles.poster, { width: posterW, height: posterW * 1.5 }]} /> : <View style={[styles.poster, { width: posterW, height: posterW * 1.5 }]} />}
                <View style={styles.posterRate}><Text style={styles.posterRateText}>★ {p.rating}</Text></View>
              </Pop>
            );
          })}
        </View>
        <Rise active={active} delay={1100}><Text style={styles.lead} numberOfLines={2}>{tr('Tu número uno: {0}', [list[0].title])}</Text></Rise>
        <Rise active={active} delay={1400}><Text style={styles.sub}>{tr('Terminaste {0} este año.', [r.byType[slide.type] === 1 ? tr('1 título') : tr('{0} títulos', [r.byType[slide.type]])])}</Text></Rise>
      </View>
    );
  }
  switch (slide.id) {
    case 'intro':
      return (
        <View style={styles.center}>
          <Confetti active={active} />
          <Rise active={active}><Kicker>{tr('TU REBOBINADO')}</Kicker></Rise>
          <Pop active={active} delay={200}><Text style={styles.year}>{r.year}</Text></Pop>
          <Rise active={active} delay={700}><Text style={styles.lead}>{tr('Un año de pelis, series, juegos y libros. Y de regalo, un Trackly completamente nuevo.')}</Text></Rise>
          <Rise active={active} delay={1100}><Text style={styles.hint}>{tr('Toca para avanzar ›')}</Text></Rise>
        </View>
      );
    case 'total':
      return (
        <View style={styles.center}>
          <Rise active={active}><Kicker>{tr('ESTE AÑO HAS TERMINADO')}</Kicker></Rise>
          <CountUp active={active} to={r.total} style={styles.huge} />
          <Rise active={active} delay={300}><Text style={styles.lead}>{r.total === 1 ? tr('cosa. ¡Algo es algo!') : tr('cosas entre todo lo que te gusta.')}</Text></Rise>
          <View style={styles.typeRow}>
            {Object.entries(r.byType).filter(([, n]) => n > 0).map(([t, n], i) => (
              <Pop key={t} active={active} delay={900 + i * 180} style={styles.typeChip}>
                <MaterialIcons name={TYPE_ICON[t]} size={22} color="#fff" />
                <Text style={styles.typeNum}>{n}</Text>
                <Text style={styles.typeLabel}>{TYPE_META[t].plural.toLowerCase()}</Text>
              </Pop>
            ))}
          </View>
        </View>
      );
    case 'hours':
      return (
        <View style={styles.center}>
          <Rise active={active}><Kicker>{tr('DELANTE DE LA PANTALLA')}</Kicker></Rise>
          <CountUp active={active} to={r.hours} style={styles.huge} suffix=" h" />
          <Rise active={active} delay={500}><Text style={styles.lead}>{tr('Eso son unos {0} días seguidos viendo pelis y series sin parar.', [Math.max(1, Math.round(r.hours / 24))])}</Text></Rise>
          <Rise active={active} delay={1000}><Text style={styles.sub}>{r.hours > 200 ? tr('Tu sofá ya tiene tu forma. 🛋️') : r.hours > 60 ? tr('Un ritmo de lo más sano. 🍿') : tr('Calidad antes que cantidad. ✨')}</Text></Rise>
        </View>
      );
    case 'month':
      return (
        <View style={styles.center}>
          <Rise active={active}><Kicker>{tr('TU MES MÁS INTENSO')}</Kicker></Rise>
          <Pop active={active} delay={200}><Big style={{ textTransform: 'capitalize' }}>{MONTH_LONG(r.topMonth)}</Big></Pop>
          <Rise active={active} delay={400}><Text style={styles.lead}>{tr('Terminaste {0} cosas en un solo mes.', [r.months[r.topMonth]])}</Text></Rise>
          <MonthBars active={active} months={r.months} top={r.topMonth} />
          {r.streak > 1 ? <Rise active={active} delay={1400}><Text style={styles.sub}>{tr('Tu mejor racha: {0} días seguidos terminando algo 🔥', [r.streak])}</Text></Rise> : null}
        </View>
      );
    case 'genres':
      return (
        <View style={styles.center}>
          <Rise active={active}><Kicker>{tr('LO QUE MÁS TE TIRA')}</Kicker></Rise>
          {r.genres.map((g, i) => (
            <Rise key={g.name} active={active} delay={300 + i * 350} from={80} style={styles.genreRow}>
              <Text style={styles.genreRank}>{i + 1}</Text>
              <View style={{ flex: 1 }}>
                <Text style={[styles.genreName, i === 0 && { fontSize: 36, color: '#F2C14E' }]} numberOfLines={1}>{g.name}</Text>
                <Text style={styles.genreN}>{g.n === 1 ? tr('1 título') : tr('{0} títulos', [g.n])}</Text>
              </View>
            </Rise>
          ))}
        </View>
      );
    case 'persona':
      return (
        <View style={styles.center}>
          <Rise active={active}><Kicker>{tr('TU PERFIL TRACKLY')}</Kicker></Rise>
          <Pop active={active} delay={250}><Text style={styles.emoji}>{r.archetype.emoji}</Text></Pop>
          <Pop active={active} delay={500}><Big>{r.archetype.name}</Big></Pop>
          <Rise active={active} delay={900}><Text style={styles.lead}>{r.archetype.desc}</Text></Rise>
        </View>
      );
    case 'friend':
      return (
        <View style={styles.center}>
          <Rise active={active}><Kicker>{tr('TU ALMA GEMELA EN TRACKLY')}</Kicker></Rise>
          <Pop active={active} delay={300}>
            {r.soulmate.photo ? <Image source={{ uri: r.soulmate.photo }} style={styles.friendPhoto} /> : (
              <View style={[styles.friendPhoto, { alignItems: 'center', justifyContent: 'center', backgroundColor: '#F2C14E' }]}><Text style={styles.friendInitial}>{String(r.soulmate.name || '?').charAt(0).toUpperCase()}</Text></View>
            )}
          </Pop>
          <Pop active={active} delay={600}><Big>{r.soulmate.name}</Big></Pop>
          <Rise active={active} delay={900}><Text style={styles.lead}>{r.soulmate.common === 1 ? tr('Habéis coincidido en 1 título este año.') : tr('Habéis coincidido en {0} títulos este año.', [r.soulmate.common])}</Text></Rise>
        </View>
      );
    case 'level': {
      const how = (r.types || []).map((t) => ({ movie: tr('viendo películas'), tv: tr('terminando series'), game: tr('pasándote juegos'), book: tr('leyendo libros') }[t])).filter(Boolean);
      const howText = how.length > 1 ? `${how.slice(0, -1).join(', ')} ${tr('y')} ${how[how.length - 1]}` : how[0] || '';
      return (
        <View style={styles.center}>
          <Confetti active={active} count={22} />
          <Rise active={active}><Kicker>{tr('NOVEDAD: NIVELES')}</Kicker></Rise>
          <Rise active={active} delay={150}><Text style={styles.lead}>{tr('Ahora en Trackly subes de nivel {0} y cumpliendo misiones.', [howText])}</Text></Rise>
          <Pop active={active} delay={600} style={styles.levelCircle}>
            <Text style={styles.levelSmall}>{tr('NIVEL')}</Text>
            <Text style={styles.levelNum}>{r.level}</Text>
          </Pop>
          <Rise active={active} delay={1000}><Text style={styles.lead}>{tr('Con lo que ya llevabas, empiezas en el nivel {0}.', [r.level])}</Text></Rise>
          <Rise active={active} delay={1400}><Text style={styles.sub}>{tr('Y hemos metido muchas cosas más…')}</Text></Rise>
        </View>
      );
    }
    case 'news': {
      const feats = [
        ['people', tr('Social de verdad'), tr('Me gusta, comentarios, recomendaciones y el feed de tus amigos.')],
        ['flag', tr('Misiones y niveles'), tr('Puntos por todo lo que terminas, insignias y temporadas.')],
        ['casino', tr('¿Qué veo hoy?'), tr('El dado elige por ti según tus gustos.')],
        ['new-releases', tr('Estrenos de lo tuyo'), tr('Temporadas nuevas y estrenos de la gente que sigues.')],
        ['person-add-alt', tr('Sigue a quien quieras'), tr('Actores, directores, estudios, compañías y autores.')],
        ['translate', tr('En español e inglés'), tr('Toda la app, en tu idioma.')],
      ];
      return (
        <View style={[styles.center, { justifyContent: 'center' }]}>
          <Rise active={active}><Kicker>{tr('Y HAY MÁS…')}</Kicker></Rise>
          <Pop active={active} delay={150}><Big>{tr('Trackly se ha renovado')}</Big></Pop>
          <View style={{ marginTop: 18, alignSelf: 'stretch' }}>
            {feats.map(([icon, title, desc], i) => (
              <Rise key={icon} active={active} delay={450 + i * 170} from={30} style={styles.feat}>
                <View style={styles.featIcon}><MaterialIcons name={icon} size={22} color="#fff" /></View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={styles.featTitle}>{title}</Text>
                  <Text style={styles.featDesc}>{desc}</Text>
                </View>
              </Rise>
            ))}
          </View>
        </View>
      );
    }
    default:
      return null;
  }
}

// Tarjeta final para compartir
function SummaryCard({ r, cardRef }) {
  const top = r.top[0];
  return (
    <View ref={cardRef} collapsable={false} style={styles.card}>
      <LinearGradient colors={['#E5533D', '#7A1E4D', '#1A0B2E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={styles.cardHead}>
        <Image source={require('../../../assets/logo-small.png')} style={styles.cardLogo} />
        <Text style={styles.cardBrand}>{tr('Rebobinado {0}', [r.year])}</Text>
      </View>
      <View style={styles.cardBody}>
        {top?.image ? <Image source={{ uri: top.image }} style={styles.cardPoster} /> : null}
        <View style={{ flex: 1, marginLeft: top?.image ? 14 : 0 }}>
          <Text style={styles.cardBig}>{r.total}</Text>
          <Text style={styles.cardLabel}>{tr('cosas terminadas')}</Text>
          {r.hours ? <Text style={styles.cardLine}>⏱ {tr('{0} h de pantalla', [r.hours])}</Text> : null}
          {r.genres[0] ? <Text style={styles.cardLine}>❤ {r.genres[0].name}</Text> : null}
          {r.topMonth >= 0 ? <Text style={styles.cardLine}>📅 {MONTH_LONG(r.topMonth)}</Text> : null}
        </View>
      </View>
      <View style={styles.cardFoot}>
        <Text style={styles.cardEmoji}>{r.archetype.emoji}</Text>
        <Text style={styles.cardPersona} numberOfLines={1}>{r.archetype.name}</Text>
        <Text style={styles.cardLevel}>{tr('Nivel {0}', [r.level])}</Text>
      </View>
    </View>
  );
}

export default function RewindScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [r, setR] = useState(null);
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const cardRef = useRef(null);

  useEffect(() => {
    (async () => {
      const [mine, gam, friends, types] = await Promise.all([
        getMyLocalData().catch(() => ({})),
        getMyGamification().catch(() => null),
        getFriends().catch(() => []),
        getEnabledTypes().catch(() => null),
      ]);
      const enabled = Array.isArray(types) && types.length ? types : ['movie', 'tv', 'game', 'book'];
      setR(computeRewind(mine, gam, friends, undefined, enabled));
    })();
    // Se da por visto al cerrarlo; hasta entonces no salen avisos de niveles ni misiones
    return () => { AsyncStorage.setItem(REWIND_SEEN_KEY, '1').then(() => checkProgress(1500)).catch(() => {}); };
  }, []);

  const slides = useMemo(() => (r ? buildSlides(r) : []), [r]);
  const slide = slides[i];

  const go = useCallback((d) => {
    const next = i + d;
    if (next < 0) return;
    if (next >= slides.length) { navigation.goBack(); return; }
    Animated.sequence([
      Animated.timing(fade, { toValue: 0, duration: 120, useNativeDriver: true }),
      Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }),
    ]).start();
    setTimeout(() => setI(next), 120);
  }, [i, slides.length, navigation, fade]);

  // Barra de progreso y avance automático (la última se queda)
  useEffect(() => {
    if (!slide) return undefined;
    progress.setValue(0);
    if (slide.final) { progress.setValue(1); return undefined; }
    if (paused) return undefined;
    const a = Animated.timing(progress, { toValue: 1, duration: DURATION, easing: Easing.linear, useNativeDriver: false });
    a.start(({ finished }) => { if (finished) go(1); });
    return () => a.stop();
  }, [i, slide, paused]);

  const share = async () => {
    try {
      const uri = await captureRef(cardRef, { format: 'png', quality: 1 });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: tr('Compartir mi Rebobinado') });
    } catch (e) {
      Share.share({ message: tr('Mi Rebobinado {0} en Trackly: {1} cosas terminadas, {2} h de pantalla y soy «{3}».', [r.year, r.total, r.hours, r.archetype.name]) }).catch(() => {});
    }
  };

  if (!r) {
    return <View style={[styles.root, { alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator color="#fff" /></View>;
  }

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />
      <LinearGradient colors={slide.bg} start={{ x: 0, y: 0 }} end={{ x: 0.6, y: 1 }} style={StyleSheet.absoluteFill} />
      <Blobs colors={slide.blobs} />

      {/* Barras de progreso */}
      <View style={[styles.progress, { top: insets.top + 8 }]}>
        {slides.map((s, k) => (
          <View key={s.id} style={styles.progTrack}>
            <Animated.View style={[styles.progFill, { width: k < i ? '100%' : k > i ? '0%' : progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]} />
          </View>
        ))}
      </View>
      <TouchableOpacity style={[styles.close, { top: insets.top + 20 }]} onPress={() => navigation.goBack()} hitSlop={12}>
        <MaterialIcons name="close" size={26} color="#fff" />
      </TouchableOpacity>

      <Animated.View style={[styles.stage, { opacity: fade, paddingTop: insets.top + 60, paddingBottom: insets.bottom + 30 }]}>
        {slide.final ? (
          <View style={styles.center}>
            <Text style={styles.kicker}>{tr('TU AÑO EN UNA IMAGEN')}</Text>
            <SummaryCard r={r} cardRef={cardRef} />
            <TouchableOpacity style={styles.shareBtn} onPress={share} activeOpacity={0.85}>
              <MaterialIcons name="ios-share" size={20} color={C.bg} />
              <Text style={styles.shareText}>{tr('Compartir')}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => { setI(0); }} style={{ padding: 10 }}>
              <Text style={styles.again}>{tr('Ver otra vez')}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <Slide key={slide.id} slide={slide} active r={r} width={width} />
        )}
      </Animated.View>

      {/* Zonas táctiles: izquierda atrás, derecha adelante, mantener para pausar */}
      {!slide.final ? (
        <View style={[StyleSheet.absoluteFill, { flexDirection: 'row', top: insets.top + 60 }]}>
          <TouchableWithoutFeedback onPress={() => go(-1)} onLongPress={() => setPaused(true)} onPressOut={() => setPaused(false)} delayLongPress={250}>
            <View style={{ flex: 1 }} />
          </TouchableWithoutFeedback>
          <TouchableWithoutFeedback onPress={() => go(1)} onLongPress={() => setPaused(true)} onPressOut={() => setPaused(false)} delayLongPress={250}>
            <View style={{ flex: 2 }} />
          </TouchableWithoutFeedback>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0F0F11' },
  blob: { position: 'absolute', width: 320, height: 320, borderRadius: 160 },
  progress: { position: 'absolute', left: 10, right: 10, flexDirection: 'row', zIndex: 5 },
  progTrack: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.3)', marginHorizontal: 2, overflow: 'hidden' },
  progFill: { height: 3, backgroundColor: '#fff' },
  close: { position: 'absolute', right: 14, zIndex: 6 },
  stage: { flex: 1, paddingHorizontal: 26 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  kicker: { color: 'rgba(255,255,255,0.8)', fontWeight: '900', letterSpacing: 2, fontSize: 13, textAlign: 'center', marginBottom: 10 },
  year: { color: '#fff', fontSize: 110, fontWeight: '900', letterSpacing: -4 },
  big: { color: '#fff', fontSize: 40, fontWeight: '900', textAlign: 'center', letterSpacing: -1 },
  huge: { color: '#fff', fontSize: 96, fontWeight: '900', letterSpacing: -3 },
  lead: { color: '#fff', fontSize: 19, fontWeight: '700', textAlign: 'center', marginTop: 12, lineHeight: 26 },
  sub: { color: 'rgba(255,255,255,0.8)', fontSize: 15, textAlign: 'center', marginTop: 14 },
  hint: { color: 'rgba(255,255,255,0.6)', fontSize: 13, marginTop: 40 },
  typeRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginTop: 26 },
  typeChip: { alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14, margin: 5, minWidth: 78 },
  typeNum: { color: '#fff', fontSize: 24, fontWeight: '900', marginTop: 4 },
  typeLabel: { color: 'rgba(255,255,255,0.8)', fontSize: 12, fontWeight: '600' },
  bars: { flexDirection: 'row', alignItems: 'flex-end', height: 150, alignSelf: 'stretch', marginTop: 28 },
  barCol: { flex: 1, alignItems: 'center' },
  barTrack: { height: 130, width: 14, justifyContent: 'flex-end' },
  bar: { width: 14, borderRadius: 7 },
  barLabel: { color: 'rgba(255,255,255,0.7)', fontSize: 11, fontWeight: '700', marginTop: 6 },
  genreRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', marginTop: 18 },
  genreRank: { color: 'rgba(255,255,255,0.35)', fontSize: 54, fontWeight: '900', width: 54 },
  genreName: { color: '#fff', fontSize: 28, fontWeight: '900' },
  genreN: { color: 'rgba(255,255,255,0.75)', fontSize: 13, fontWeight: '600' },
  posters: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginVertical: 26 },
  poster: { borderRadius: 12, backgroundColor: '#333', borderWidth: 2, borderColor: 'rgba(255,255,255,0.8)' },
  posterRate: { position: 'absolute', bottom: 8, alignSelf: 'center', backgroundColor: '#F2C14E', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  posterRateText: { color: '#1A1A1E', fontWeight: '900', fontSize: 13 },
  emoji: { fontSize: 96, marginBottom: 8 },
  friendPhoto: { width: 130, height: 130, borderRadius: 65, borderWidth: 4, borderColor: '#fff', marginBottom: 16 },
  friendInitial: { color: '#1A1A1E', fontSize: 56, fontWeight: '900' },
  levelCircle: { width: 170, height: 170, borderRadius: 85, borderWidth: 6, borderColor: '#F2C14E', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.25)', marginVertical: 10 },
  levelSmall: { color: '#F2C14E', fontWeight: '900', letterSpacing: 2 },
  levelNum: { color: '#fff', fontSize: 72, fontWeight: '900', marginTop: -6 },
  statRow: { flexDirection: 'row', marginTop: 24 },
  statBox: { alignItems: 'center', marginHorizontal: 14 },
  statNum: { color: '#fff', fontSize: 30, fontWeight: '900' },
  statLabel: { color: 'rgba(255,255,255,0.8)', fontSize: 13, fontWeight: '600' },
  feat: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 14, padding: 10, marginBottom: 8 },
  featIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  featTitle: { color: '#fff', fontWeight: '800', fontSize: 15 },
  featDesc: { color: 'rgba(255,255,255,0.8)', fontSize: 12, marginTop: 1 },
  card: { width: '100%', maxWidth: 360, aspectRatio: 0.8, borderRadius: 24, overflow: 'hidden', padding: 20, justifyContent: 'space-between', marginTop: 6 },
  cardHead: { flexDirection: 'row', alignItems: 'center' },
  cardLogo: { width: 32, height: 32, borderRadius: 8 },
  cardBrand: { color: '#fff', fontWeight: '900', fontSize: 20, marginLeft: 10 },
  cardBody: { flexDirection: 'row', alignItems: 'center' },
  cardPoster: { width: 110, height: 165, borderRadius: 12, borderWidth: 2, borderColor: '#fff' },
  cardBig: { color: '#fff', fontSize: 64, fontWeight: '900', letterSpacing: -2 },
  cardLabel: { color: 'rgba(255,255,255,0.85)', fontWeight: '700', marginTop: -6, marginBottom: 8 },
  cardLine: { color: '#fff', fontWeight: '700', fontSize: 14, marginTop: 3, textTransform: 'capitalize' },
  cardFoot: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.25)', borderRadius: 14, padding: 10 },
  cardEmoji: { fontSize: 26 },
  cardPersona: { color: '#fff', fontWeight: '900', fontSize: 16, marginLeft: 8, flex: 1 },
  cardLevel: { color: '#F2C14E', fontWeight: '900' },
  shareBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 24, paddingHorizontal: 26, paddingVertical: 13, marginTop: 22 },
  shareText: { color: C.bg, fontWeight: '900', fontSize: 16, marginLeft: 8 },
  again: { color: 'rgba(255,255,255,0.75)', fontWeight: '700', marginTop: 6 },
});
