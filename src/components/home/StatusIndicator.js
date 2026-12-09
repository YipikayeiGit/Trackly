import React from 'react';
import { TouchableOpacity, Text, StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

/**
 * Componente que muestra un indicador de estado con icono y contador
 * Usado en las tarjetas de contenido para mostrar estados como watchlist, jugando, viendo, etc.
 * 
 * @param {string} iconName - Nombre del icono de MaterialIcons a mostrar
 * @param {number} count - Contador numérico a mostrar
 * @param {string} color - Color del icono y texto
 * @param {boolean} active - Si el estado está activo/seleccionado
 * @param {Function} onPress - Función a ejecutar al pulsar
 */
const StatusIndicator = ({ iconName, count, color, active, onPress }) => {
  return (
    <TouchableOpacity
      style={[
        styles.container,
        active && { backgroundColor: `${color}30` }
      ]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <MaterialIcons
        name={iconName}
        size={20}
        color={color}
        style={styles.icon}
      />
      <Text style={[styles.count, { color }]}>
        {count || 0}
      </Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.3)',
    height: 26,
    minWidth: 60,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 1,
    elevation: 2,
  },
  icon: {
    marginRight: 6,
  },
  count: {
    fontSize: 13,
    fontWeight: 'bold',
  },
});

export default StatusIndicator; 