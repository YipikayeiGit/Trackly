import React, { useState, useEffect } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Alert
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from '../i18n/useTranslation';
import { getItemStatus, ITEM_STATUS } from '../services/storageService';
import customListsService from '../services/customListsService';

const getTruncatedDescription = (text, maxLength = 100, t) => {
  if (!text || text.trim() === '') return t ? t('details.noDescription') : 'Sin descripción disponible';
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength) + '...';
};

// Función para formatear la fecha de última actualización del elemento
const formatUpdatedDate = (updatedAt, t) => {
  if (!updatedAt) return '';
  
  try {
    const dateObj = new Date(updatedAt);
    
    if (isNaN(dateObj.getTime())) {
      return '';
    }
    
    const now = new Date();
    const diffMs = now - dateObj;
    const diffMinutes = Math.floor(diffMs / (1000 * 60));
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    
    if (diffDays < 5) {
      if (diffMinutes < 60) {
        if (diffMinutes === 0) return t('myLists.addedNow');
        if (diffMinutes === 1) return t('myLists.addedOneMinuteAgo');
        return t('myLists.addedMinutesAgo', { minutes: diffMinutes });
      } else if (diffHours < 24) {
        if (diffHours === 1) return t('myLists.addedOneHourAgo');
        return t('myLists.addedHoursAgo', { hours: diffHours });
      } else if (diffDays === 1) {
        return t('myLists.addedYesterday');
      } else {
        return t('myLists.addedDaysAgo', { days: diffDays });
      }
    } else {
      const day = dateObj.getDate().toString().padStart(2, '0');
      const month = (dateObj.getMonth() + 1).toString().padStart(2, '0');
      const year = dateObj.getFullYear().toString().slice(-2);
      return t('myLists.addedOnDate', { date: `${day}/${month}/${year}` });
    }
  } catch (error) {
    console.error('Error formateando fecha de añadido:', error);
    return '';
  }
};

// Componente para mostrar el estado del elemento
const ItemStatusBadge = ({ itemId, itemType, t }) => {
  const [statusInfo, setStatusInfo] = useState(null);
  const [userRating, setUserRating] = useState(null);

  const loadStatus = async () => {
    try {
      const statusResult = await getItemStatus(itemType, itemId);
      
      if (!statusResult || !statusResult.status) {
        setStatusInfo(null);
        return;
      }

      const currentStatus = statusResult.status;
      
      // Obtener información del estado
      let icon, color, bgColor, text;
      
      if (currentStatus === ITEM_STATUS[itemType.toUpperCase()]?.WATCHED || 
          currentStatus === ITEM_STATUS[itemType.toUpperCase()]?.PLAYED ||
          currentStatus === ITEM_STATUS[itemType.toUpperCase()]?.READ ||
          currentStatus === ITEM_STATUS[itemType.toUpperCase()]?.LISTENED) {
        icon = 'check-circle';
        color = '#4CAF50';
        bgColor = 'rgba(76, 175, 80, 0.15)';
        text = t('status.watched');
      } else if (currentStatus === ITEM_STATUS[itemType.toUpperCase()]?.WATCHING ||
                 currentStatus === ITEM_STATUS[itemType.toUpperCase()]?.PLAYING ||
                 currentStatus === ITEM_STATUS[itemType.toUpperCase()]?.READING ||
                 currentStatus === ITEM_STATUS[itemType.toUpperCase()]?.LISTENING) {
        icon = 'play-circle-filled';
        color = '#2196F3';
        bgColor = 'rgba(33, 150, 243, 0.15)';
        text = itemType === 'book' ? t('status.reading') : 
               itemType === 'music' ? t('status.listening') : 
               itemType === 'tv' ? t('status.watching') : 
               t('status.playing');
      } else if (currentStatus === ITEM_STATUS[itemType.toUpperCase()]?.WATCHLIST) {
        icon = 'bookmark';
        color = '#FFD700';
        bgColor = 'rgba(255, 215, 0, 0.15)';
        text = t('status.watchlist');
      } else {
        setStatusInfo(null);
        return;
      }
      
      // Obtener puntuación del usuario
      if (statusResult.userRating && !isNaN(parseFloat(statusResult.userRating))) {
        setUserRating(Math.round(parseFloat(statusResult.userRating)));
      }
      
      setStatusInfo({ icon, color, bgColor, text });
    } catch (error) {
      console.error('Error cargando estado del elemento:', error);
    }
  };

  // useFocusEffect ya cubre el montaje inicial (se dispara al enfocar por
  // primera vez), así que no hace falta un useEffect de montaje aparte que
  // duplicaría la llamada a getItemStatus.
  useFocusEffect(
    React.useCallback(() => {
      loadStatus();
    }, [itemId, itemType])
  );

  if (!statusInfo) {
    return null;
  }
  return (
    <View style={styles.statusAndRatingContainer}>
             <View style={[styles.statusBadge, { backgroundColor: statusInfo.bgColor }]}>
         <MaterialIcons name={statusInfo.icon} size={12} color={statusInfo.color} />
         <Text style={[styles.statusText, { color: statusInfo.color }]}>
           {statusInfo.text}
         </Text>
       </View>
       
       {userRating && (
         <View style={styles.userRatingContainer}>
           <MaterialIcons name="star" size={12} color="#FFD700" />
           <Text style={styles.userRatingText}>{userRating}</Text>
         </View>
       )}
    </View>
  );
};

const CustomListDetailsScreen = ({ navigation, route }) => {
  const { t } = useTranslation();
  const { listId } = route.params;
  
  console.log('CustomListDetailsScreen montado con listId:', listId);
  
  const [list, setList] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadListDetails();
  }, []);

  // Recargar datos cuando la pantalla vuelve a estar en foco
  useFocusEffect(
    React.useCallback(() => {
      loadListDetails();
    }, [])
  );

  useEffect(() => {
    if (list) {
      navigation.setOptions({
        title: list.name,
        headerStyle: {
          backgroundColor: '#111',
        },
        headerTintColor: '#fff',
        headerRight: () => (
          <TouchableOpacity
            style={styles.headerButton}
            onPress={() => showDeleteConfirmation()}
          >
            <MaterialIcons name="delete" size={24} color="#E50914" />
          </TouchableOpacity>
        ),
      });
    }
  }, [list, navigation]);

  const loadListDetails = async () => {
    try {
      console.log('Cargando detalles para lista ID:', listId);
      setLoading(true);
      
      // Intentar obtener de Firebase primero
      try {
        const firebaseList = await customListsService.getList(listId);
        console.log('Lista encontrada en Firebase:', firebaseList);
        
        if (firebaseList) {
          setList(firebaseList);
          
          // Ordenar items por fecha de última actualización (más recientes primero)
          const sortedItems = (firebaseList.items || []).sort((a, b) => {
            const timeA = a.updatedAt || a.timestamp || a.addedAt || 0;
            const timeB = b.updatedAt || b.timestamp || b.addedAt || 0;
            const numA = typeof timeA === 'string' ? new Date(timeA).getTime() : Number(timeA);
            const numB = typeof timeB === 'string' ? new Date(timeB).getTime() : Number(timeB);
            return numB - numA; // Más reciente primero
          });
          
          setItems(sortedItems);
          console.log('Items de la lista ordenados:', sortedItems);
          return;
        }
      } catch (firebaseError) {
        console.error('Error obteniendo lista de Firebase:', firebaseError);
      }
      
      // Fallback a local storage
      const savedLists = await AsyncStorage.getItem('customLists');
      console.log('Listas guardadas:', savedLists);
      
      if (savedLists) {
        const lists = JSON.parse(savedLists);
        console.log('Listas parseadas:', lists);
        const foundList = lists.find(l => l.id === listId);
        console.log('Lista encontrada:', foundList);
        
        if (foundList) {
          setList(foundList);
          
          // Ordenar items por fecha de última actualización (más recientes primero)
          const sortedItems = (foundList.items || []).sort((a, b) => {
            const timeA = a.updatedAt || a.timestamp || a.addedAt || 0;
            const timeB = b.updatedAt || b.timestamp || b.addedAt || 0;
            const numA = typeof timeA === 'string' ? new Date(timeA).getTime() : Number(timeA);
            const numB = typeof timeB === 'string' ? new Date(timeB).getTime() : Number(timeB);
            return numB - numA; // Más reciente primero
          });
          
          setItems(sortedItems);
          console.log('Items de la lista ordenados:', sortedItems);
        } else {
          console.log('No se encontró lista con ID:', listId);
        }
      } else {
        console.log('No hay listas guardadas en AsyncStorage');
      }
    } catch (error) {
      console.error('Error cargando detalles de la lista:', error);
    } finally {
      setLoading(false);
    }
  };

  const showDeleteConfirmation = () => {
    Alert.alert(
      t('myLists.deleteList'),
      t('myLists.deleteListConfirm'),
      [
        { text: t('myLists.cancel'), style: 'cancel' },
        {
          text: t('myLists.delete'),
          style: 'destructive',
          onPress: deleteList
        }
      ]
    );
  };

  const deleteList = async () => {
    try {
      // Eliminar de Firebase
      await customListsService.deleteList(listId);
      navigation.goBack();
    } catch (error) {
      console.error('Error eliminando lista de Firebase:', error);
      // Fallback a local storage
      try {
        const savedLists = await AsyncStorage.getItem('customLists');
        if (savedLists) {
          const lists = JSON.parse(savedLists);
          const updatedLists = lists.filter(l => l.id !== listId);
          await AsyncStorage.setItem('customLists', JSON.stringify(updatedLists));
          navigation.goBack();
        }
      } catch (localError) {
        console.error('Error eliminando lista local:', localError);
        Alert.alert('Error', 'No se pudo eliminar la lista');
      }
    }
  };

  const confirmRemoveItem = (itemToRemove) => {
    Alert.alert(
      t('myLists.removeItemTitle'),
      t('myLists.removeItemConfirm'),
      [
        { text: t('myLists.cancel'), style: 'cancel' },
        {
          text: t('myLists.remove'),
          style: 'destructive',
          onPress: () => removeItemFromList(itemToRemove)
        }
      ]
    );
  };

  const removeItemFromList = async (itemToRemove) => {
    try {
      // Eliminar de Firebase
      await customListsService.removeItemFromList(listId, itemToRemove.id, itemToRemove.type);
      
      // Actualizar estado local
      const updatedItems = items.filter(
        item => !(item.id === itemToRemove.id && item.type === itemToRemove.type)
      );
      setItems(updatedItems);
    } catch (error) {
      console.error('Error eliminando elemento de Firebase:', error);
      // Fallback a local storage
      try {
        const savedLists = await AsyncStorage.getItem('customLists');
        if (savedLists) {
          const lists = JSON.parse(savedLists);
          const listIndex = lists.findIndex(l => l.id === listId);
          
          if (listIndex !== -1) {
            const updatedItems = lists[listIndex].items.filter(
              item => !(item.id === itemToRemove.id && item.type === itemToRemove.type)
            );
            
            lists[listIndex].items = updatedItems;
            lists[listIndex].updatedAt = new Date().toISOString();
            
            await AsyncStorage.setItem('customLists', JSON.stringify(lists));
            setItems(updatedItems);
          }
        }
      } catch (localError) {
        console.error('Error eliminando elemento local:', localError);
        Alert.alert('Error', 'No se pudo eliminar el elemento');
      }
    }
  };

  const handleItemPress = (item) => {
    console.log('Presionando elemento:', item);
    console.log('Tipo de elemento:', item.type);
    console.log('Datos originales:', item.originalData);
    
    const routes = {
      movie: 'MovieDetails',
      tv: 'TVDetails', 
      game: 'GameDetails',
      book: 'BookDetails',
      music: 'MusicDetails'
    };
    
    const routeName = routes[item.type];
    if (routeName) {
      // Usar originalData si está disponible, sino usar el item directamente
      const itemData = item.originalData || item;
      navigation.navigate(routeName, { item: itemData });
    } else {
      console.error('Tipo de elemento no reconocido:', item.type);
    }
  };

  const getTypeIcon = (type) => {
    const icons = {
      movie: 'movie',
      tv: 'tv',
      game: 'videogame-asset',
      book: 'menu-book',
      music: 'music-note'
    };
    return icons[type] || 'help';
  };

  const getTypeLabel = (type) => {
    const labels = {
      movie: 'Película',
      tv: 'Serie',
      game: 'Juego',
      book: 'Libro',
      music: 'Música'
    };
    return labels[type] || type;
  };

  const renderItem = ({ item }) => {
    // Los elementos en listas personalizadas tienen una estructura diferente
    // Necesitamos extraer la información del originalData o usar los campos directos
    
    // Obtener datos del elemento (puede venir de originalData o directamente)
    const itemData = item.originalData || item;
    
    // Determinar el año de lanzamiento
    let year = '';
    let dateField = itemData.release_date || itemData.released || itemData.first_air_date || itemData.publishedDate || '';
    if (dateField) {
      // Si es solo un año (ej: '2025')
      if (/^\d{4}$/.test(dateField)) {
        year = dateField;
      } else {
        const parsedYear = new Date(dateField).getFullYear();
        if (!isNaN(parsedYear)) {
          year = parsedYear;
        }
      }
    }
    
    // Puntuación del usuario
    let userScore = '';
    if (typeof itemData.userRating !== 'undefined' && itemData.userRating !== null) {
      userScore = itemData.userRating;
    }

    // Obtener imagen - priorizar los campos guardados en la lista personalizada
    const imageUri = item.image || itemData.poster_path || itemData.background_image || itemData.image || itemData.cover_art_url;
    
    // Obtener título
    const title = item.title || itemData.title || itemData.name || 'Sin título';
    
    // Obtener descripción
    const description = itemData.description || itemData.description_raw || itemData.overview || itemData.summary || '';



    // Obtener icono y texto de categoría
    const getCategoryInfo = (type) => {
      const categoryMap = {
        'movie': { icon: 'movie', text: t('categories.movies').toUpperCase() },
        'tv': { icon: 'tv', text: t('categories.tv').toUpperCase() },
        'game': { icon: 'videogame-asset', text: t('categories.games').toUpperCase() },
        'book': { icon: 'menu-book', text: t('categories.books').toUpperCase() },
        'music': { icon: 'music-note', text: t('categories.music').toUpperCase() }
      };
      return categoryMap[type] || { icon: 'star', text: 'CONTENIDO' };
    };

    const categoryInfo = getCategoryInfo(item.type);

    return (
      <View style={styles.itemContainer}>
        <TouchableOpacity
          style={styles.itemTouchable}
          onPress={() => handleItemPress(item)}
        >
          <View style={styles.imageContainer}>
            <Image
              source={{ uri: imageUri }}
              style={styles.itemImage}
            />
                       {/* Badge de categoría encima de la imagen */}
             <View style={styles.categoryBadgeOverlay}>
               <MaterialIcons name={categoryInfo.icon} size={10} color="#fff" />
               <Text style={styles.categoryText}>
                 {categoryInfo.text}
               </Text>
             </View>
          </View>
                            <View style={styles.itemInfo}>
                         <View style={styles.contentContainer}>
                <View style={styles.titleSection}>
                  <Text style={styles.itemTitle} numberOfLines={2}>
                    {title}
                  </Text>
                  <Text style={styles.addedDate}>
                    {formatUpdatedDate(item.updatedAt || item.addedAt, t)}
                  </Text>
                </View>
                <Text style={styles.itemDescription} numberOfLines={2}>
                  {getTruncatedDescription(description, 80, t)}
                </Text>
                {/* Estado del elemento */}
                <ItemStatusBadge
                  itemId={itemData.id}
                  itemType={item.type}
                  t={t}
                />
              </View>
           </View>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.deleteItemButton}
          onPress={() => confirmRemoveItem(item)}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <MaterialIcons name="delete-outline" size={22} color="#E50914" />
        </TouchableOpacity>
      </View>
    );
  };

  const renderEmpty = () => (
    <View style={styles.emptyContainer}>
      <MaterialIcons name="inbox" size={80} color="#666" />
      <Text style={styles.emptyTitle}>{t('myLists.emptyList')}</Text>
      <Text style={styles.emptySubtitle}>
        {t('myLists.emptyListDesc')}
      </Text>
    </View>
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#E50914" />
          <Text style={styles.loadingText}>Cargando lista...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!list) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.errorContainer}>
          <MaterialIcons name="error" size={80} color="#E50914" />
          <Text style={styles.errorTitle}>Lista no encontrada</Text>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation.goBack()}
          >
            <Text style={styles.backButtonText}>Volver</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const insets = useSafeAreaInsets();
  
  return (
    <SafeAreaView style={[styles.container, { paddingTop: 8 }]} edges={['left', 'right']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{t('myLists.allElements')}</Text>
        <Text style={styles.itemCount}>{items.length}</Text>
      </View>

      <FlatList
        data={items}
        renderItem={renderItem}
        keyExtractor={(item, index) => `${item.id}-${item.type}-${index}`}
        ListEmptyComponent={renderEmpty}
        contentContainerStyle={items.length === 0 ? styles.emptyList : styles.list}
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  headerTitle: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    marginLeft: 8,
  },
  itemCount: {
    color: '#999',
    fontSize: 12,
    marginLeft: 'auto',
  },

  headerButton: {
    marginRight: 16,
    padding: 8,
  },
  list: {
    padding: 16,
    paddingTop: 0,
  },
  emptyList: {
    flex: 1,
  },
  itemContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  itemTouchable: {
    flex: 1,
    flexDirection: 'row',
  },
  deleteItemButton: {
    padding: 8,
    marginLeft: 4,
  },
  imageContainer: {
    position: 'relative',
    width: 80,
    height: 120,
  },
  itemImage: {
    width: 80,
    height: 120,
    borderRadius: 6,
  },
  categoryBadgeOverlay: {
    position: 'absolute',
    top: 4,
    left: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    borderRadius: 3,
    paddingHorizontal: 3,
    paddingVertical: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  categoryText: {
    color: '#fff',
    fontSize: 7,
    fontWeight: 'bold',
    marginLeft: 2,
  },
  itemInfo: {
    flex: 1,
    marginLeft: 12,
    justifyContent: 'center',
  },
  contentContainer: {
    flex: 1,
    justifyContent: 'space-between',
    height: 120,
  },
  titleSection: {
    flex: 1,
  },
  itemTitle: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
    marginBottom: 4,
  },

  statusAndRatingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 10,
    alignSelf: 'flex-start',
  },
  statusText: {
    fontSize: 12,
    fontWeight: 'bold',
    marginLeft: 3,
  },
  userRatingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 215, 0, 0.15)',
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 6,
  },
  userRatingText: {
    color: '#FFD700',
    fontSize: 12,
    fontWeight: 'bold',
    marginLeft: 2,
  },

  addedDate: {
    color: '#666',
    fontSize: 12,
  },
  itemDescription: {
    color: '#999',
    fontSize: 12,
    lineHeight: 16,
    marginTop: 0,
    marginBottom: 16,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  emptyTitle: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '600',
    marginTop: 16,
    marginBottom: 8,
  },
  emptySubtitle: {
    color: '#666',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: '#fff',
    fontSize: 16,
    marginTop: 16,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  errorTitle: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '600',
    marginTop: 16,
    marginBottom: 24,
  },
  backButton: {
    backgroundColor: '#E50914',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  backButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
});

export default CustomListDetailsScreen;