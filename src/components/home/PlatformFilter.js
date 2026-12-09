import React from 'react';
import { View, TouchableOpacity, Text, Image, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import NetflixIcon from '../../assets/icons/netflix.png';
import PrimeIcon from '../../assets/icons/prime.png';
import DisneyIcon from '../../assets/icons/disney.png';
import AppleTVIcon from '../../assets/icons/apple-tv.png';
import { CATEGORIES } from '../../constants/categories';

/**
 * Componente para filtrar contenido por plataforma
 * @param {string} activeCategory - Categoría activa
 * @param {string} activePlatform - Plataforma activa
 * @param {function} setActivePlatform - Función para cambiar la plataforma activa
 * @param {function} onGenreFilterPress - Función para abrir el modal de géneros
 * @param {array} selectedGenres - Géneros seleccionados actualmente
 * @param {string} sortBy - Criterio de ordenación actual (para mostrar indicador visual)
 * @param {boolean} hideCompleted - Si está activo el filtro de ocultar completados
 */
const PlatformFilter = ({ activeCategory, activePlatform, setActivePlatform, onGenreFilterPress, selectedGenres = [], sortBy = 'popularity', hideCompleted = false }) => {
  // Solo mostrar para películas y series
  if (![CATEGORIES.MOVIES, CATEGORIES.TV].includes(activeCategory)) {
    return null;
  }

  const platforms = [
    {
      id: null,
      name: 'Todos',
      icon: 'apps',
    },
    {
      id: 'netflix',
      name: 'Netflix',
      icon: NetflixIcon,
    },
    {
      id: 'prime',
      name: 'Prime',
      icon: PrimeIcon,
    },
    {
      id: 'disney',
      name: 'Disney',
      icon: DisneyIcon,
    },
    {
      id: 'apple',
      name: 'Apple TV',
      icon: AppleTVIcon,
    }
  ];

  // Calcular si hay filtros de géneros específicos activos
  const hasSpecificGenreFilter = selectedGenres.length > 0 && selectedGenres.length < 20;
  
  // Calcular si hay filtros adicionales activos
  const hasAdditionalFilters = sortBy !== 'popularity' || hideCompleted;

  return (
    <View style={styles.platformsContainer}>
      {/* Botón "Todos" - funcionalidad original */}
      <TouchableOpacity
        style={[
          styles.platformButton,
          activePlatform === null && styles.platformButtonActive
        ]}
        onPress={() => setActivePlatform(null)}
      >
        <MaterialIcons 
          name="apps" 
          size={24} 
          color="#fff" 
        />
      </TouchableOpacity>

      {/* Resto de plataformas */}
      {platforms.slice(1).map(platform => (
        <TouchableOpacity
          key={platform.id}
          style={[
            styles.platformButton,
            activePlatform === platform.id && styles.platformButtonActive
          ]}
          onPress={() => setActivePlatform(platform.id)}
        >
          <Image source={platform.icon} style={styles.platformIcon} />
        </TouchableOpacity>
      ))}

      {/* Botón de filtros y ordenación */}
      <TouchableOpacity
        style={[
          styles.genreFilterButton,
          (hasSpecificGenreFilter || hasAdditionalFilters) && styles.genreFilterButtonActive
        ]}
        onPress={onGenreFilterPress}
      >
        <MaterialIcons 
          name="tune" 
          size={20} 
          color="#fff" 
        />
        {/* Burbuja con información de filtros activos */}
        {(hasSpecificGenreFilter || hasAdditionalFilters) && (
          <View style={styles.genreBadge}>
            <Text style={styles.genreBadgeText}>
              {(() => {
                // Contar todos los filtros activos
                let totalActiveFilters = 0;
                
                // Si hay géneros seleccionados, contar como el número de géneros
                if (hasSpecificGenreFilter) {
                  totalActiveFilters += selectedGenres.length;
                }
                
                // Agregar filtros adicionales
                if (sortBy !== 'popularity') {
                  totalActiveFilters += 1;
                }
                
                if (hideCompleted) {
                  totalActiveFilters += 1;
                }
                
                return totalActiveFilters;
              })()}
            </Text>
          </View>
        )}
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  platformsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#1a1a1a',
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  platformButton: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
    borderRadius: 8,
    backgroundColor: '#333',
    width: 50,
    height: 50,
  },
  platformButtonActive: {
    backgroundColor: '#E50914',
  },
  platformIcon: {
    width: 30,
    height: 30,
  },
  genreFilterButton: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
    borderRadius: 25, // Circular
    backgroundColor: '#333',
    width: 40,
    height: 40,
    marginLeft: 10, // Separación de las plataformas
  },
  genreFilterButtonActive: {
    backgroundColor: '#E50914', // Color rojo igual que las plataformas
  },
  genreBadge: {
    position: 'absolute',
    top: -5,
    right: -5,
    backgroundColor: '#E50914', // Color rojo igual que las plataformas
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#1a1a1a',
  },
  genreBadgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
});

export default PlatformFilter; 