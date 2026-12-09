import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { getStartupMarks } from '../utils/startupTiming';

// Overlay de diagnóstico TEMPORAL para investigar el arranque lento
// reportado en algunos móviles (rápido en el del desarrollador, 30+s en
// otros con hardware similar/mejor). No se puede reproducir ni conectar
// esos móviles aquí, así que en vez de logcat necesitamos que un tester
// afectado nos mande una captura de esta pantalla con los tiempos reales.
// Quitar este componente y sus usos una vez diagnosticada la causa real.
const StartupTimingOverlay = () => {
  const [, forceRender] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => forceRender(n => n + 1), 500);
    // Deja de refrescar a los 25s para no gastar recursos indefinidamente
    const timeout = setTimeout(() => clearInterval(interval), 25000);
    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, []);

  const marks = getStartupMarks();

  return (
    <View style={styles.container} pointerEvents="none">
      <Text style={styles.title}>⏱️ Diagnóstico de arranque (temporal)</Text>
      {marks.map((m, i) => (
        <Text key={i} style={styles.line}>{m.name}: +{m.elapsed}ms</Text>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 40,
    left: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.88)',
    borderRadius: 8,
    padding: 8,
    zIndex: 9999,
    elevation: 9999,
    borderWidth: 1,
    borderColor: '#E50914',
  },
  title: {
    color: '#E50914',
    fontSize: 11,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  line: {
    color: '#fff',
    fontSize: 10,
    fontFamily: 'monospace',
  },
});

export default StartupTimingOverlay;
