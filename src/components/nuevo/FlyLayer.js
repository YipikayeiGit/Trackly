import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, View, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { onFly, onLand, landOnLibrary, setLibraryTarget } from '../../services/flyToLibrary';

const SIZE = 30;

function Flight({ f, onDone }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(t, { toValue: 1, duration: f.to ? 700 : 600, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }).start(() => {
      if (f.to) landOnLibrary();
      onDone(f.id);
    });
  }, []);
  const dx = f.to ? f.to.x - f.x : 0;
  const dy = f.to ? f.to.y - f.y : -70;
  // Trayectoria en arco: primero sube un poco y luego cae hacia la pestaña
  const lift = f.to ? -80 : 0;
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.bubble, {
        left: f.x - SIZE / 2,
        top: f.y - SIZE / 2,
        opacity: t.interpolate({ inputRange: [0, 0.1, 0.85, 1], outputRange: [0, 1, 1, f.to ? 0.2 : 0] }),
        transform: [
          { translateX: t.interpolate({ inputRange: [0, 1], outputRange: [0, dx] }) },
          { translateY: t.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, dy * 0.35 + lift, dy] }) },
          { scale: t.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0.6, 1.25, f.to ? 0.55 : 0.9] }) },
          { rotate: t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', f.to ? '20deg' : '0deg'] }) },
        ],
      }]}
    >
      <MaterialIcons name="bookmark" size={18} color="#1A1A1E" />
    </Animated.View>
  );
}

// Capa por encima de toda la app con los vuelos en curso
export function FlyLayer() {
  const [flights, setFlights] = useState([]);
  useEffect(() => onFly((f) => setFlights((prev) => [...prev, f])), []);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {flights.map((f) => <Flight key={f.id} f={f} onDone={(id) => setFlights((prev) => prev.filter((x) => x.id !== id))} />)}
    </View>
  );
}

// Icono de la pestaña Biblioteca: se "traga" el marcador con un pequeño rebote
export function LibraryTabIcon({ name, color, size }) {
  const ref = useRef(null);
  const s = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    setLibraryTarget(() => new Promise((resolve) => {
      if (!ref.current) { resolve(null); return; }
      ref.current.measureInWindow((x, y, w, h) => resolve(w ? { x: x + w / 2, y: y + h / 2 } : null));
    }));
    const off = onLand(() => {
      s.setValue(1);
      Animated.sequence([
        Animated.timing(s, { toValue: 1.5, duration: 140, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.spring(s, { toValue: 1, friction: 3, tension: 120, useNativeDriver: true }),
      ]).start();
    });
    return () => { off(); setLibraryTarget(null); };
  }, []);
  return (
    <Animated.View ref={ref} collapsable={false} style={{ transform: [{ scale: s }] }}>
      <MaterialIcons name={name} size={size} color={color} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  bubble: {
    position: 'absolute', width: SIZE, height: SIZE, borderRadius: SIZE / 2, backgroundColor: '#F2C14E',
    alignItems: 'center', justifyContent: 'center', elevation: 8,
    shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 6, shadowOffset: { width: 0, height: 3 },
  },
});
