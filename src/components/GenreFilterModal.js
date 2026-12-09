import React from 'react';
import { View, Modal, TouchableOpacity, Text, StyleSheet, ScrollView, Dimensions } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { genreMapping } from '../constants/genreMappings';
import { getTranslatedGenreName } from '../constants/translatedGenres';
import { useTranslation } from '../i18n/useTranslation';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

/**
 * Modal para seleccionar filtros de género y ordenación
 * @param {boolean} visible - Si el modal está visible
 * @param {function} onClose - Función para cerrar el modal
 * @param {array} selectedGenres - Géneros seleccionados actualmente
 * @param {function} onGenreToggle - Función para alternar selección de género
 * @param {function} onApplyFilters - Función para aplicar los filtros
 * @param {function} onClearFilters - Función para limpiar todos los filtros
 * @param {string} sortBy - Criterio de ordenación actual
 * @param {function} onSortChange - Función para cambiar el criterio de ordenación
 * @param {boolean} hideCompleted - Si debe ocultar elementos completados
 * @param {function} onHideCompletedToggle - Función para alternar ocultar completados
 */
const GenreFilterModal = ({ 
  visible, 
  onClose, 
  selectedGenres, 
  onGenreToggle, 
  onApplyFilters, 
  onClearFilters,
  sortBy = 'popularity',
  onSortChange,
  hideCompleted = false,
  onHideCompletedToggle
}) => {
  const { t } = useTranslation();
  const genreEntries = Object.entries(genreMapping);
  
  const sortOptions = [
    {
      id: 'popularity',
      name: t('filters.popularity'),
      description: t('filters.popularityDesc'),
      icon: 'trending-up'
    },
    {
      id: 'rating',
      name: t('filters.rating'),
      description: t('filters.ratingDesc'),
      icon: 'star'
    }
  ];

  const filterOptions = [
    {
      id: 'hideCompleted',
      name: t('filters.hideCompleted'),
      description: t('filters.hideCompletedDesc'),
      icon: 'visibility-off',
      isToggle: true,
      isActive: hideCompleted
    }
  ];

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <View style={styles.modalContainer}>
          {/* Header */}
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{t('filters.title')}</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <MaterialIcons name="close" size={24} color="#fff" />
            </TouchableOpacity>
          </View>

          {/* Content */}
          <ScrollView style={styles.modalContent} showsVerticalScrollIndicator={false}>
            {/* Sección de Géneros */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>{t('filters.filterByGenres')}</Text>
              <View style={styles.genresGrid}>
                {genreEntries.map(([genreId, genreName]) => {
                  const isSelected = selectedGenres.includes(parseInt(genreId));
                  const translatedName = getTranslatedGenreName(parseInt(genreId), t);
                  return (
                    <TouchableOpacity
                      key={genreId}
                      style={[
                        styles.genreItem,
                        isSelected && styles.genreItemSelected
                      ]}
                      onPress={() => onGenreToggle(parseInt(genreId))}
                    >
                      <Text style={[
                        styles.genreText,
                        isSelected && styles.genreTextSelected
                      ]}>
                        {translatedName}
                      </Text>
                      {isSelected && (
                        <MaterialIcons name="check" size={16} color="#fff" style={styles.checkIcon} />
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Sección de Ordenación */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>{t('filters.sortBy')}</Text>
              <View style={styles.sortOptions}>
                {sortOptions.map((option) => {
                  const isSelected = sortBy === option.id;
                  return (
                    <TouchableOpacity
                      key={option.id}
                      style={[
                        styles.sortOption,
                        isSelected && styles.sortOptionSelected
                      ]}
                      onPress={() => onSortChange(option.id)}
                    >
                      <View style={styles.sortOptionLeft}>
                        <MaterialIcons 
                          name={option.icon} 
                          size={24} 
                          color={isSelected ? '#fff' : '#ccc'} 
                        />
                        <View style={styles.sortOptionText}>
                          <Text style={[
                            styles.sortOptionName,
                            isSelected && styles.sortOptionNameSelected
                          ]}>
                            {option.name}
                          </Text>
                          <Text style={[
                            styles.sortOptionDescription,
                            isSelected && styles.sortOptionDescriptionSelected
                          ]}>
                            {option.description}
                          </Text>
                        </View>
                      </View>
                      {isSelected && (
                        <MaterialIcons name="check" size={24} color="#fff" />
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Sección de Filtros Adicionales */}
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>{t('filters.additionalFilters')}</Text>
              <View style={styles.sortOptions}>
                {filterOptions.map((option) => {
                  const isSelected = option.isActive;
                  return (
                    <TouchableOpacity
                      key={option.id}
                      style={[
                        styles.sortOption,
                        isSelected && styles.sortOptionSelected
                      ]}
                      onPress={onHideCompletedToggle}
                    >
                      <View style={styles.sortOptionLeft}>
                        <MaterialIcons 
                          name={option.icon} 
                          size={24} 
                          color={isSelected ? '#fff' : '#ccc'} 
                        />
                        <View style={styles.sortOptionText}>
                          <Text style={[
                            styles.sortOptionName,
                            isSelected && styles.sortOptionNameSelected
                          ]}>
                            {option.name}
                          </Text>
                          <Text style={[
                            styles.sortOptionDescription,
                            isSelected && styles.sortOptionDescriptionSelected
                          ]}>
                            {option.description}
                          </Text>
                        </View>
                      </View>
                      {isSelected && (
                        <MaterialIcons name="check" size={24} color="#fff" />
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </ScrollView>

          {/* Footer Actions */}
          <View style={styles.modalFooter}>
            <TouchableOpacity 
              style={styles.clearButton} 
              onPress={onClearFilters}
            >
              <Text style={styles.clearButtonText}>{t('filters.clear')}</Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              style={styles.applyButton} 
              onPress={onApplyFilters}
            >
              <Text style={styles.applyButtonText}>
                {t('filters.apply')} {(() => {
                  const activeFilters = [];
                  if (selectedGenres.length > 0) activeFilters.push(`${selectedGenres.length} ${t('filters.genres')}`);
                  if (sortBy !== 'popularity') activeFilters.push(t('filters.sorting'));
                  if (hideCompleted) activeFilters.push(t('filters.hideCompleted'));
                  return activeFilters.length > 0 ? `(${activeFilters.length} ${t('filters.filters')})` : '';
                })()}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContainer: {
    backgroundColor: '#1A1A1A',
    borderRadius: 16,
    width: SCREEN_WIDTH * 0.9,
    maxHeight: '80%',
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  modalTitle: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
  },
  closeButton: {
    padding: 4,
  },
  modalContent: {
    maxHeight: '70%',
  },
  genresGrid: {
    padding: 16,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  genreItem: {
    backgroundColor: '#2A2A2A',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginBottom: 12,
    minWidth: '45%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  genreItemSelected: {
    backgroundColor: '#E50914',
    borderColor: '#E50914',
  },
  genreText: {
    color: '#ccc',
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'center',
    flex: 1,
  },
  genreTextSelected: {
    color: '#fff',
    fontWeight: 'bold',
  },
  checkIcon: {
    marginLeft: 4,
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 15,
    marginTop: 8, // Añadir espacio superior
    paddingHorizontal: 16,
  },
  sortOptions: {
    paddingHorizontal: 16,
    gap: 10,
  },
  sortOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 15,
    borderRadius: 10,
    backgroundColor: '#2A2A2A',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  sortOptionSelected: {
    backgroundColor: '#4CAF50',
    borderColor: '#4CAF50',
  },
  sortOptionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  sortOptionText: {
    marginLeft: 15,
    flex: 1,
  },
  sortOptionName: {
    color: '#ccc',
    fontSize: 16,
    fontWeight: '600',
  },
  sortOptionNameSelected: {
    color: '#fff',
  },
  sortOptionDescription: {
    color: '#999',
    fontSize: 14,
    marginTop: 2,
  },
  sortOptionDescriptionSelected: {
    color: '#fff',
    opacity: 0.8,
  },
  modalFooter: {
    flexDirection: 'row',
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: '#333',
    gap: 12,
  },
  clearButton: {
    flex: 1,
    backgroundColor: '#444',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  clearButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  applyButton: {
    flex: 2,
    backgroundColor: '#E50914',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  applyButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
});

export default GenreFilterModal; 