import React from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { C } from '../../config/theme';

const PALETTE = ['#E5533D', '#5B8DEF', '#4CAF50', '#B388FF', '#F2C14E', '#26A69A', '#EC407A'];
const colorFor = (s) => PALETTE[[...String(s || 'x')].reduce((n, ch) => n + ch.charCodeAt(0), 0) % PALETTE.length];

export default function Avatar({ name, photo, size = 36, style }) {
  const dim = { width: size, height: size, borderRadius: size / 2 };
  if (photo) return <Image source={{ uri: photo }} style={[dim, styles.img, style]} />;
  return (
    <View style={[dim, styles.fallback, { backgroundColor: colorFor(name) }, style]}>
      <Text style={[styles.letter, { fontSize: size * 0.42 }]}>{String(name || '?').trim().charAt(0).toUpperCase()}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  img: { backgroundColor: C.surface2 },
  fallback: { alignItems: 'center', justifyContent: 'center' },
  letter: { color: '#fff', fontWeight: '700' },
});
