import React from 'react';
import { TouchableOpacity, Text, StyleSheet, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

/**
 * Componente que muestra un botón de categoría seleccionable
 * 
 * @param {string} title - Título de la categoría a mostrar
 * @param {string} iconName - Nombre del icono de MaterialIcons a mostrar
 * @param {boolean} selected - Si la categoría está seleccionada
 * @param {Function} onPress - Función a ejecutar al pulsar el botón
 * @param {string} color - Color principal para el botón cuando está seleccionado
 */
const CategoryButton = ({ 
  title, 
  iconName, 
  selected = false, 
  onPress,
  color = '#2196F3'
}) => {
  const gradientColors = selected 
    ? [color, `${color}Ef`] 
    : ['#383838', '#2a2a2a'];
    
  return (
    <TouchableOpacity
      style={styles.categoryWrapper}
      onPress={onPress}
      activeOpacity={0.8}
    >
      <LinearGradient
        colors={gradientColors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          styles.category,
          selected && { borderColor: color }
        ]}
      >
        <MaterialIcons
          name={iconName}
          size={20}
          color={selected ? 'white' : '#aaa'}
          style={styles.categoryIcon}
        />
        <Text
          style={[
            styles.categoryText,
            selected && styles.selectedCategoryText
          ]}
          numberOfLines={1}
        >
          {title}
        </Text>
      </LinearGradient>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  categoryWrapper: {
    marginRight: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
  },
  category: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 24,
    minWidth: 110,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#444',
  },
  categoryIcon: {
    marginRight: 8,
    textShadowColor: 'rgba(0,0,0,0.2)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 1,
  },
  categoryText: {
    color: '#aaa',
    fontSize: 14,
    fontWeight: '500',
  },
  selectedCategoryText: {
    color: 'white',
    fontWeight: 'bold',
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
});

export default CategoryButton; 