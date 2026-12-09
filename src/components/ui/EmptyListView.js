import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

/**
 * Componente que muestra un mensaje cuando no hay contenido
 * @param {string} message - Mensaje a mostrar
 * @param {string} iconName - Nombre del icono MaterialIcons a mostrar
 * @param {boolean} isLoading - Si se está cargando o no
 */
const EmptyListView = ({ 
  message = "No hay contenido disponible", 
  iconName = "info-outline",
  isLoading = false 
}) => {
  if (isLoading) {
    return (
      <View style={styles.container}>
        <MaterialIcons name="hourglass-empty" size={48} color="#666" />
        <Text style={styles.message}>Cargando contenido...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <MaterialIcons name={iconName} size={48} color="#666" />
      <Text style={styles.message}>{message}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    minHeight: 200,
  },
  message: {
    color: '#666',
    fontSize: 16,
    textAlign: 'center',
    marginTop: 16,
  },
});

export default EmptyListView; 