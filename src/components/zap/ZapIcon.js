import React from 'react';
import { Image } from 'react-native';

// Icono de la app Zap TV (la de la tele)
export default function ZapIcon({ size = 28, radius, style }) {
  return (
    <Image
      source={require('../../../assets/zap-icon.png')}
      style={[{ width: size, height: size, borderRadius: radius ?? Math.round(size * 0.24) }, style]}
    />
  );
}
