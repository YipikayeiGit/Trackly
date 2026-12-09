import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
  Image
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import BookmarkStackIcon from '../components/common/BookmarkStackIcon';
import { useTranslation } from '../i18n/useTranslation';
import customListsService from '../services/customListsService';
import FirebaseSyncNotification from '../components/FirebaseSyncNotification';

const MyCustomListsScreen = ({ navigation }) => {
  const { t } = useTranslation();
  const [lists, setLists] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newListName, setNewListName] = useState('');



  useEffect(() => {
    // Configurar el header igual que ListsScreen
    navigation.setOptions({
      title: t('myLists.myLists'),
      headerStyle: {
        backgroundColor: '#000',
      },
      headerTintColor: '#fff',
      headerRight: () => (
        <TouchableOpacity
          style={styles.headerButton}
          onPress={() => handleCreateList()}
        >
          <MaterialIcons name="add" size={24} color="#fff" />
        </TouchableOpacity>
      ),
    });
    
    // Cargar las listas
    loadLists();
  }, [navigation]);

  // Actualizar el título cuando cambie la traducción
  useEffect(() => {
    navigation.setOptions({
      title: t('myLists.myLists'),
    });
  }, [navigation, t]);

  const loadLists = async () => {
    try {
      setLoading(true);
      
      // Usar el servicio de Firebase
      const firebaseLists = await customListsService.getLists();
      setLists(firebaseLists);
    } catch (error) {
      console.error('Error cargando listas personalizadas:', error);
      // Fallback a local storage
      try {
        const savedLists = await AsyncStorage.getItem('customLists');
        if (savedLists) {
          const parsedLists = JSON.parse(savedLists);
          setLists(parsedLists);
        } else {
          setLists([]);
        }
      } catch (localError) {
        console.error('Error cargando listas locales:', localError);
        setLists([]);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleListPress = (list) => {
    navigation.navigate('CustomListDetails', { listId: list.id });
  };

  const handleCreateList = () => {
    setShowCreateModal(true);
  };

  const handleCreateListConfirm = async () => {
    if (newListName && newListName.trim()) {
      try {
        // Usar el servicio de Firebase
        const newList = await customListsService.createList(newListName.trim());
        
        // Actualizar el estado local
        setLists(prevLists => [...prevLists, newList]);
        
        console.log('Nueva lista creada en Firebase:', newList);
      } catch (error) {
        console.error('Error creando lista:', error);
        
        // Si es un error de permisos, intentar crear solo en local storage
        if (error.code === 'permission-denied') {
          try {
            const newList = {
              id: Date.now().toString(),
              name: newListName.trim(),
              items: [],
              createdAt: Date.now(),
            };
            
            const updatedLists = [...lists, newList];
            setLists(updatedLists);
            
            await AsyncStorage.setItem('customLists', JSON.stringify(updatedLists));
            console.log('Lista creada en local storage:', newList);
          } catch (localError) {
            console.error('Error guardando lista local:', localError);
            Alert.alert('Error', 'No se pudo crear la lista');
          }
        } else {
          Alert.alert('Error', 'No se pudo crear la lista');
        }
      }
      
      setNewListName('');
      setShowCreateModal(false);
    }
  };

  const handleCancelCreate = () => {
    setNewListName('');
    setShowCreateModal(false);
  };

    const renderList = ({ item }) => {
    const itemCount = item.items ? item.items.length : 0;
    
    // Manejo seguro de traducciones
    const getElementText = () => {
      try {
        return itemCount === 1 ? t('myLists.element') : t('myLists.elements');
      } catch (error) {
        return itemCount === 1 ? 'elemento' : 'elementos';
      }
    };

    // Obtener las primeras 3 imágenes de los elementos para el fondo difuminado
    const getBackgroundImages = () => {
      if (!item.items || item.items.length === 0) return [];
      
      const images = item.items
        .slice(0, 3) // Solo las primeras 3
        .map(item => {
          const itemData = item.originalData || item;
          return itemData.poster_path || itemData.image || itemData.background_image || itemData.cover_art_url;
        })
        .filter(img => img); // Filtrar URLs válidas
      
      return images;
    };

    const backgroundImages = getBackgroundImages();
    
    return (
      <TouchableOpacity
        style={styles.listCard}
        onPress={() => handleListPress(item)}
      >
        {/* Fondo difuminado con portadas */}
        {backgroundImages.length > 0 && (
          <View style={styles.backgroundContainer}>
            {backgroundImages.map((imageUrl, index) => (
              <Image
                key={index}
                source={{ uri: imageUrl }}
                style={styles.backgroundImage}
                resizeMode="cover"
              />
            ))}
            <View style={styles.backgroundOverlay} />
          </View>
        )}
        
        <View style={styles.listInfo}>
          <Text style={styles.listName}>{item.name}</Text>
          <Text style={styles.itemCount}>
            {itemCount} {getElementText()}
          </Text>
        </View>
        <MaterialIcons name="chevron-right" size={24} color="#666" />
      </TouchableOpacity>
    );
  };

  const renderEmpty = () => {
    // Manejo seguro de traducciones
    const getEmptyTitle = () => {
      try {
        return t('myLists.noCustomLists');
      } catch (error) {
        return 'No tienes listas personalizadas';
      }
    };
    
    const getEmptySubtitle = () => {
      try {
        return t('myLists.createFirstList');
      } catch (error) {
        return 'Crea tu primera lista personalizada desde cualquier pantalla de detalles';
      }
    };
    
    return (
      <View style={styles.emptyContainer}>
        <BookmarkStackIcon size={64} color="#666" />
        <Text style={styles.emptyTitle}>{getEmptyTitle()}</Text>
        <Text style={styles.emptySubtitle}>{getEmptySubtitle()}</Text>
      </View>
    );
  };

  const insets = useSafeAreaInsets();
  
  if (loading) {
    return (
      <SafeAreaView style={[styles.container, { paddingTop: 8 }]} edges={['left', 'right']}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#E50914" />
          <Text style={{ color: '#fff', marginTop: 16 }}>Cargando listas...</Text>
        </View>
      </SafeAreaView>
    );
  }
    return (
    <SafeAreaView style={[styles.container, { paddingTop: 8 }]} edges={['left', 'right']}>
      <FirebaseSyncNotification />
      <FlatList
        data={lists}
        renderItem={renderList}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContainer}
        ListEmptyComponent={renderEmpty}
      />
      
              {/* Modal para crear nueva lista */}
        <Modal
          visible={showCreateModal}
          transparent={true}
          animationType="fade"
          onRequestClose={handleCancelCreate}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>{t('myLists.createNewList')}</Text>
              <TextInput
                style={styles.modalInput}
                placeholder={t('myLists.enterListName')}
                placeholderTextColor="#999"
                value={newListName}
                onChangeText={setNewListName}
                autoFocus={true}
              />
              <View style={styles.modalButtons}>
                <TouchableOpacity
                  style={[styles.modalButton, styles.cancelButton]}
                  onPress={handleCancelCreate}
                >
                  <Text style={styles.cancelButtonText}>{t('common.cancel')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modalButton, styles.createButton]}
                  onPress={handleCreateListConfirm}
                >
                  <Text style={styles.createButtonText}>{t('common.create')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  headerButton: {
    marginRight: 16,
    padding: 8,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContainer: {
    padding: 16,
  },
  listCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#111',
    padding: 16,
    borderRadius: 8,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#333',
    overflow: 'hidden',
    position: 'relative',
  },
  backgroundContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
  },
  backgroundImage: {
    flex: 1,
    height: '100%',
    opacity: 0.3,
  },
  backgroundOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
  },
  listInfo: {
    flex: 1,
  },
  listName: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  itemCount: {
    color: '#999',
    fontSize: 14,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  emptyTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    marginTop: 16,
    marginBottom: 8,
    textAlign: 'center',
  },
  emptySubtitle: {
    color: '#999',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: '#111',
    borderRadius: 12,
    padding: 24,
    width: '80%',
    maxWidth: 300,
  },
  modalTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 16,
    textAlign: 'center',
  },
  modalInput: {
    backgroundColor: '#222',
    borderRadius: 8,
    padding: 12,
    color: '#fff',
    fontSize: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#333',
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  modalButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    marginHorizontal: 4,
  },
  cancelButton: {
    backgroundColor: '#333',
  },
  createButton: {
    backgroundColor: '#E50914',
  },
  cancelButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  createButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    textAlign: 'center',
  },
});

export default MyCustomListsScreen; 