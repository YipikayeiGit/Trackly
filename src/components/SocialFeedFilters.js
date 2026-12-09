import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Modal } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useTranslation } from '../i18n/useTranslation';
import { CATEGORIES } from '../constants/categories';

const SocialFeedFilters = ({ 
  selectedCategory, 
  onCategoryChange, 
  selectedPlatform, 
  onPlatformChange,
  selectedFriend,
  onFriendChange,
  friends,
  friendNames,
  visible,
  onClose,
  onClearFilters
}) => {
  const { t } = useTranslation();
  const [showFriendDropdown, setShowFriendDropdown] = useState(false);

  // Categorías disponibles para el filtro
  const categories = [
    { id: 'ALL', label: t('common.all'), icon: 'apps' },
    { id: CATEGORIES.MOVIES, label: t('categories.movies'), icon: 'movie' },
    { id: CATEGORIES.TV, label: t('categories.tv'), icon: 'tv' },
    { id: CATEGORIES.GAMES, label: t('categories.games'), icon: 'videogame-asset' },
    { id: CATEGORIES.BOOKS, label: t('categories.books'), icon: 'menu-book' },
    { id: CATEGORIES.MUSIC, label: t('categories.music'), icon: 'music-note' }
  ];

  // Plataformas de streaming
  const platforms = [
    { id: 'ALL', label: t('common.all'), icon: 'apps' },
    { id: 'NETFLIX', label: 'Netflix', icon: 'movie' },
    { id: 'PRIME', label: 'Prime Video', icon: 'movie' },
    { id: 'DISNEY', label: 'Disney+', icon: 'movie' },
    { id: 'APPLE_TV', label: 'Apple TV+', icon: 'movie' }
  ];

  const showPlatformFilter = selectedCategory === CATEGORIES.MOVIES || selectedCategory === CATEGORIES.TV;
  
  // Calcular filtros activos (no contar "All" como filtro activo)
  const activeFiltersCount = (selectedFriend !== 'ALL' ? 1 : 0) + 
                           (selectedCategory !== 'ALL' ? 1 : 0) + 
                           (selectedPlatform !== 'ALL' && showPlatformFilter ? 1 : 0);

  // Función para obtener el nombre a mostrar del amigo seleccionado
  const getSelectedFriendName = () => {
    if (selectedFriend === 'ALL') {
      return t('common.all');
    }
    // Usar solo el displayName o name del friendNames, sin agregar el ID
    return friendNames[selectedFriend] || t('social.defaultUser');
  };

  // Función para obtener el nombre truncado de un amigo
  const getTruncatedFriendName = (friendId) => {
    // Usar solo el displayName o name del friendNames, sin agregar el ID
    const fullName = friendNames[friendId] || t('social.defaultUser');
    return fullName.length > 20 ? fullName.substring(0, 17) + '...' : fullName;
  };

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.closeButton}>
            <MaterialIcons name="close" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{t('social.filters')}</Text>
          <TouchableOpacity onPress={onClearFilters} style={styles.clearAllButton}>
            <Text style={styles.clearAllButtonText}>{t('common.clear')}</Text>
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
          {/* Filtro por amigos con dropdown */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t('social.filterByFriend')}</Text>
            
            {/* Dropdown de amigos */}
            <TouchableOpacity
              style={[styles.dropdownButton, showFriendDropdown && styles.dropdownButtonActive]}
              onPress={() => setShowFriendDropdown(!showFriendDropdown)}
            >
              <View style={styles.dropdownContent}>
                <MaterialIcons 
                  name={selectedFriend === 'ALL' ? 'group' : 'person'} 
                  size={20} 
                  color="#fff" 
                />
                <Text style={styles.dropdownText}>
                  {getSelectedFriendName()}
                </Text>
              </View>
              <MaterialIcons 
                name={showFriendDropdown ? 'expand-less' : 'expand-more'} 
                size={24} 
                color="#fff" 
              />
            </TouchableOpacity>

            {/* Lista desplegable de amigos */}
            {showFriendDropdown && (
              <View style={styles.dropdownList}>
                <ScrollView 
                  style={styles.dropdownScrollView} 
                  showsVerticalScrollIndicator={false}
                  nestedScrollEnabled={true}
                >
                  <TouchableOpacity
                    style={[
                      styles.dropdownItem,
                      selectedFriend === 'ALL' && styles.dropdownItemActive
                    ]}
                    onPress={() => {
                      onFriendChange('ALL');
                      setShowFriendDropdown(false);
                    }}
                  >
                    <MaterialIcons name="group" size={20} color="#fff" />
                    <Text style={[
                      styles.dropdownItemText,
                      selectedFriend === 'ALL' && styles.dropdownItemTextActive
                    ]}>
                      {t('common.all')}
                    </Text>
                  </TouchableOpacity>

                  {friends.map((friendId) => (
                    <TouchableOpacity
                      key={friendId}
                      style={[
                        styles.dropdownItem,
                        selectedFriend === friendId && styles.dropdownItemActive
                      ]}
                      onPress={() => {
                        onFriendChange(friendId);
                        setShowFriendDropdown(false);
                      }}
                    >
                      <MaterialIcons name="person" size={20} color="#fff" />
                      <Text style={[
                        styles.dropdownItemText,
                        selectedFriend === friendId && styles.dropdownItemTextActive
                      ]}>
                        {getTruncatedFriendName(friendId)}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}
          </View>

          {/* Filtro por categoría */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>{t('social.filterByCategory')}</Text>
            <View style={styles.categoryGrid}>
              {categories.map((category) => (
                <TouchableOpacity
                  key={category.id}
                  style={[
                    styles.categoryButton,
                    selectedCategory === category.id && styles.categoryButtonActive
                  ]}
                  onPress={() => onCategoryChange(category.id)}
                >
                  <MaterialIcons 
                    name={category.icon} 
                    size={20} 
                    color={selectedCategory === category.id ? '#fff' : '#999'} 
                  />
                  <Text style={[
                    styles.categoryButtonText,
                    selectedCategory === category.id && styles.categoryButtonTextActive
                  ]}>
                    {category.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* Filtro por plataforma (solo para películas y series) */}
          {showPlatformFilter && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>{t('social.filterByPlatform')}</Text>
              <View style={styles.platformGrid}>
                {platforms.map((platform) => (
                  <TouchableOpacity
                    key={platform.id}
                    style={[
                      styles.platformButton,
                      selectedPlatform === platform.id && styles.platformButtonActive
                    ]}
                    onPress={() => onPlatformChange(platform.id)}
                  >
                    <MaterialIcons 
                      name={platform.icon} 
                      size={20} 
                      color={selectedPlatform === platform.id ? '#fff' : '#999'} 
                    />
                    <Text style={[
                      styles.platformButtonText,
                      selectedPlatform === platform.id && styles.platformButtonTextActive
                    ]}>
                      {platform.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          )}



          {/* Botón para cerrar */}
          <TouchableOpacity style={styles.applyButton} onPress={onClose}>
            <Text style={styles.applyButtonText}>{t('common.apply')}</Text>
          </TouchableOpacity>
        </ScrollView>


      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#1a1a1a',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  closeButton: {
    padding: 4,
  },
  headerTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  clearAllButton: {
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  clearAllButtonText: {
    color: '#E50914',
    fontSize: 14,
    fontWeight: '500',
  },
  content: {
    flex: 1,
    padding: 16,
  },
  section: {
    marginBottom: 24,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 12,
  },
  clearButton: {
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  clearButtonText: {
    color: '#E50914',
    fontSize: 14,
    fontWeight: '500',
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  categoryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#333',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    marginBottom: 8,
    minWidth: '30%',
    justifyContent: 'center',
  },
  categoryButtonActive: {
    backgroundColor: '#E50914',
  },
  categoryButtonText: {
    color: '#999',
    fontSize: 14,
    marginLeft: 6,
  },
  categoryButtonTextActive: {
    color: '#fff',
    fontWeight: '500',
  },

  platformGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  platformButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#333',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    marginBottom: 8,
    minWidth: '45%',
    justifyContent: 'center',
  },
  platformButtonActive: {
    backgroundColor: '#E50914',
  },
  platformButtonText: {
    color: '#999',
    fontSize: 14,
    marginLeft: 6,
  },
  platformButtonTextActive: {
    color: '#fff',
    fontWeight: '500',
  },
  horizontalScroll: {
    flexDirection: 'row',
  },
  filterButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#333',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    marginRight: 8,
  },
  filterButtonActive: {
    backgroundColor: '#E50914',
  },
  filterButtonText: {
    color: '#999',
    fontSize: 14,
    marginLeft: 6,
  },
  filterButtonTextActive: {
    color: '#fff',
    fontWeight: '500',
  },

  applyButton: {
    backgroundColor: '#E50914',
    paddingVertical: 16,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 32,
  },
  applyButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },

  dropdownButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#333',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    marginBottom: 8,
  },
  dropdownButtonActive: {
    backgroundColor: '#E50914',
  },
  dropdownContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dropdownText: {
    color: '#fff',
    fontSize: 14,
    marginLeft: 6,
  },
  dropdownList: {
    backgroundColor: '#2a2a2a',
    borderRadius: 8,
    marginTop: 4,
    maxHeight: 160,
    width: '100%',
  },
  dropdownScrollView: {
    maxHeight: 160,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  dropdownItemActive: {
    backgroundColor: '#E50914',
  },
  dropdownItemText: {
    color: '#999',
    fontSize: 14,
    marginLeft: 6,
  },
  dropdownItemTextActive: {
    color: '#fff',
    fontWeight: '500',
  },

});

export default SocialFeedFilters; 