import React from 'react';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';

/**
 * Componente que muestra un indicador de carga con texto en la parte inferior de una lista
 * @param {boolean} isLoading - Si se está cargando o no
 * @param {string} text - Texto a mostrar junto al indicador
 */
const LoadingFooter = ({ isLoading, text = 'Cargando más contenido...' }) => {
  if (!isLoading) return null;

  return (
    <View style={styles.loadingFooter}>
      <ActivityIndicator size="large" color="#FF6B6B" style={styles.loadingIcon} />
      <Text style={styles.loadingText}>{text}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  loadingFooter: {
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.05)',
    marginVertical: 10,
    borderRadius: 10,
  },
  loadingIcon: {
    marginRight: 10,
  },
  loadingText: {
    fontSize: 16,
    color: '#555',
    fontWeight: '500',
  },
});

export default LoadingFooter; 