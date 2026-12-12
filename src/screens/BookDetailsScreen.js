import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Image, TouchableOpacity, ScrollView, Linking, Alert } from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import { MaterialIcons } from '@expo/vector-icons';
import StarRating from '../components/StarRating';
import AmazonBookCard from '../components/AmazonBookCard';
import AddToCustomListsModal, { isItemInCustomLists } from '../components/AddToCustomListsModal';
import { saveItem, getItemStatus, ITEM_STATUS } from '../services/storageService';
import ItemSocialBlock from '../components/social/ItemSocialBlock';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getBookDetails } from '../api/googleBooksApi';
import { useTranslation } from '../i18n/useTranslation';

const ActionButton = ({ icon, label, count, onPress, active, t }) => {
  const getIconColor = () => {
    if (!active) return '#666';
    switch (label) {
      case t('status.watchlist'):
        return '#FFD700'; // Amarillo
      case t('status.reading'):
        return '#2196F3'; // Azul
      case t('status.read'):
        return '#4CAF50'; // Verde
      default:
        return '#666';
    }
  };

  return (
    <TouchableOpacity 
      style={styles.actionButton}
      onPress={onPress}
    >
      <MaterialIcons 
        name={icon} 
        size={24} 
        color={getIconColor()} 
      />
      <Text style={[
        styles.actionLabel,
        active && { color: getIconColor() }
      ]}>
        {label}
      </Text>
      {count ? <Text style={styles.actionCount}>{`${count}`}</Text> : null}
    </TouchableOpacity>
  );
};

const InfoRow = ({ label, value }) => (
  <View style={styles.infoRow}>
    <Text style={styles.infoLabel}>{`${label || ''}`}</Text>
    <Text style={styles.infoValue}>{`${value || ''}`}</Text>
  </View>
);

const BookDetailsScreen = () => {
  const { t } = useTranslation();
  const route = useRoute();
  const navigation = useNavigation();
  const originalItem = route.params.item;
  const [item, setItem] = useState(originalItem);
  const [status, setStatus] = useState(null);
  const [showFullDescription, setShowFullDescription] = useState(false);
  const [showRating, setShowRating] = useState(false);
  const [userRating, setUserRating] = useState(0);
  
  // Estado para el modal de listas personalizadas
  const [showAddToListsModal, setShowAddToListsModal] = useState(false);
  const [isInCustomLists, setIsInCustomLists] = useState(false);

  useEffect(() => {
    loadItemStatus();
    checkIfInCustomLists();
    
    // Guardar el tipo actual al entrar en detalles
    AsyncStorage.setItem('myLists_lastSelectedType', 'book');
    
    // Configurar opciones de navegación
    navigation.setOptions({
      title: t('details.bookDetails'),
      headerBackPress: () => {
        // Asegurar que se guarde el tipo al presionar el botón de volver
        AsyncStorage.setItem('myLists_lastSelectedType', 'book')
          .then(() => navigation.goBack())
          .catch(err => {
            console.error('Error guardando tipo:', err);
            navigation.goBack();
          });
        return true; // Evita el comportamiento por defecto
      }
    });
    
    return () => {
      // Limpiar al desmontar
    };
  }, []);

  // Verificar si el elemento está en alguna lista personalizada
  const checkIfInCustomLists = async () => {
    const isInLists = await isItemInCustomLists(item.id, 'book');
    setIsInCustomLists(isInLists);
  };

  const loadItemStatus = async () => {
    // Determinar el ID correcto para buscar en Firestore
    let bookId = item.id;
    
    // Si el ID tiene formato fb-userid-realid (viene de actividad de amigo)
    // necesitamos extraer el ID real para buscar en Firestore
    if (typeof bookId === 'string' && bookId.startsWith('fb-')) {
      const parts = bookId.split('-');
      if (parts.length >= 3) {
        bookId = parts.slice(2).join('-');
        console.log('ID extraído de actividad para buscar:', bookId, 'Original:', item.id);
      }
    }
    
    // Si no hay bookId, usar book_id como fallback
    if (!bookId && item.book_id) {
      bookId = item.book_id;
    }
    
    console.log('Cargando estado para libro con ID:', bookId);
    
    // Si el item viene de actividad de amigo y le faltan datos importantes, cargar desde API
    if (typeof item.id === 'string' && item.id.startsWith('fb-') &&
        (!(item.description_raw || item.description || item.overview) || !item.released || !item.authors)) {
      console.log('Item de actividad incompleto, cargando datos desde API...');
      try {
        const completeBookDetails = await getBookDetails(bookId);
        if (completeBookDetails) {
          console.log('Datos completos obtenidos de API:', completeBookDetails);
          // Combinar datos existentes con los completos de la API
          const updatedItem = {
            ...item,
            ...completeBookDetails,
            id: item.id // Mantener el ID original para preservar la referencia de actividad
          };
          setItem(updatedItem);
        } else {
          console.log('No se pudieron obtener datos completos del libro desde la API');
        }
      } catch (error) {
        console.error('Error cargando datos completos del libro:', error);
      }
    }
    
    const savedStatus = await getItemStatus('book', bookId);
    if (savedStatus) {
      console.log('Estado encontrado:', savedStatus);
      setStatus(savedStatus.status);
      if (savedStatus.userRating) {
        setUserRating(savedStatus.userRating);
        setShowRating(true);
      }
    } else {
      console.log('No se encontró estado previo para este libro con ID:', bookId);
    }
  };

  const handleStatusChange = async (newStatus) => {
    try {
      // Determinar el ID correcto para guardar en Firestore
      let bookId = item.id;
      
      // Si el ID tiene formato fb-userid-realid (viene de actividad de amigo)
      // necesitamos extraer el ID real para guardar en Firestore
      if (typeof bookId === 'string' && bookId.startsWith('fb-')) {
        const parts = bookId.split('-');
        if (parts.length >= 3) {
          bookId = parts.slice(2).join('-');
          console.log('ID extraído de actividad para guardar:', bookId, 'Original:', item.id);
        }
      }
      
      // Si no hay bookId, usar book_id como fallback
      if (!bookId && item.book_id) {
        bookId = item.book_id;
      }
      
      // Crear copia del item con ID correcto para guardar
      const itemToSave = {
        ...item,
        id: bookId,
        type: 'book',
        media_type: 'book'
      };
      
      console.log(`Guardando libro: ${bookId} - Estado: ${newStatus}`);
      
      // Si el estado actual es igual al nuevo, quitar el estado
      if (status === newStatus) {
        await saveItem('book', itemToSave, null);
        setStatus(null);
        setUserRating(null);
        setShowRating(false);
        return;
      }

      // Mostrar rating solo para libros leídos
      if (newStatus === ITEM_STATUS.BOOK.READ) {
        await saveItem('book', itemToSave, newStatus);
        setStatus(newStatus);
        setShowRating(true);
        return;
      }

      // Para Reading y Wishlist - No mostrar rating
      await saveItem('book', itemToSave, newStatus);
      setStatus(newStatus);
      setShowRating(false);
      setUserRating(null);
    } catch (error) {
      console.error('Error:', error);
      Alert.alert(
        'Error', 
        'No se pudo guardar el estado del libro. Por favor, inténtalo de nuevo.'
      );
    }
  };

  const handleRating = async (rating) => {
    try {
      await saveItem('book', item, ITEM_STATUS.BOOK.READ, rating);
      setUserRating(rating);
    } catch (error) {
      console.error('Error:', error);
    }
  };

  // Función para truncar la descripción
  const getTruncatedDescription = (text, maxLength = 150) => {
    if (!text) return 'No hay descripción disponible.';
    if (text.length <= maxLength) return text;
    
    // Encontrar el último punto dentro del límite de caracteres
    const truncated = text.substring(0, maxLength);
    const lastPeriod = truncated.lastIndexOf('.');
    
    if (lastPeriod > 0) {
      return text.substring(0, lastPeriod + 1);
    }
    
    return truncated + '...';
  };

  const openPreview = () => {
    if (item.previewLink) {
      Linking.openURL(item.previewLink);
    }
  };

  const openInfoLink = () => {
    if (item.infoLink) {
      Linking.openURL(item.infoLink);
    }
  };

  return (
    <ScrollView style={styles.container}>
      {/* Cabecera con imagen */}
      <View style={styles.header}>
        <Image 
          source={{ uri: item.background_image }} 
          style={styles.headerImage} 
        />
        <View style={styles.headerGradient} />
        <View style={styles.headerContent}>
          <Text style={styles.title}>{item.name}</Text>
          <Text style={styles.author}>
            {item.authors ? item.authors.join(', ') : 'Autor desconocido'}
          </Text>
          <Text style={styles.year}>
            {item.released ? item.released.substring(0, 4) : 'N/A'}
          </Text>
        </View>
      </View>

      {/* Título y descripción */}
      <View style={styles.content}>
        {/* Descripción con botón para expandir */}
        <View style={styles.descriptionContainer}>
          <Text style={styles.description}>
            {showFullDescription 
              ? (item.description_raw || item.description || item.overview || 'No hay descripción disponible.')
              : getTruncatedDescription(item.description_raw || item.description || item.overview || '')}
          </Text>
          {(item.description_raw || item.description || item.overview || '').length > 150 && (
            <TouchableOpacity 
              style={styles.expandButton}
              onPress={() => setShowFullDescription(!showFullDescription)}
            >
              <Text style={styles.expandButtonText}>
                {showFullDescription ? t('details.showLess') : t('details.readMore')}
              </Text>
              <MaterialIcons 
                name={showFullDescription ? 'expand-less' : 'expand-more'} 
                size={20} 
                color="#FFD700" 
              />
            </TouchableOpacity>
          )}
        </View>

        {/* Botones de acción */}
        <View style={styles.statusButtonsContainer}>
          <TouchableOpacity 
            style={[
              styles.statusButton,
              status === ITEM_STATUS.BOOK.WATCHLIST && styles.activeStatusButton
            ]}
            onPress={() => handleStatusChange(ITEM_STATUS.BOOK.WATCHLIST)}
          >
            <MaterialIcons 
              name="bookmark" 
              size={24} 
              color={status === ITEM_STATUS.BOOK.WATCHLIST ? "#FFD700" : "#fff"} 
            />
            <Text style={styles.statusButtonText}>{t('status.watchlist')}</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[
              styles.statusButton,
              status === ITEM_STATUS.BOOK.READING && styles.activeStatusButton
            ]}
            onPress={() => handleStatusChange(ITEM_STATUS.BOOK.READING)}
          >
            <MaterialIcons 
              name="book" 
              size={24} 
              color={status === ITEM_STATUS.BOOK.READING ? "#2196F3" : "#fff"} 
            />
            <Text style={styles.statusButtonText}>{t('status.reading')}</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[
              styles.statusButton,
              status === ITEM_STATUS.BOOK.READ && styles.activeStatusButton
            ]}
            onPress={() => handleStatusChange(ITEM_STATUS.BOOK.READ)}
          >
            <MaterialIcons 
              name="check-circle" 
              size={24} 
              color={status === ITEM_STATUS.BOOK.READ ? "#4CAF50" : "#fff"} 
            />
            <Text style={styles.statusButtonText}>{t('status.read')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.statusButton}
            onPress={() => setShowAddToListsModal(true)}
          >
                          <MaterialIcons 
                name="add-circle" 
                size={24} 
                color={isInCustomLists ? "#FF6B00" : "#fff"} 
              />
                            <Text style={styles.statusButtonText}>{t('myLists.myCustomLists')}</Text>
          </TouchableOpacity>
        </View>

        {showRating && (
          <View style={styles.ratingSection}>
            <Text style={styles.ratingTitle}>{t('details.yourRating')}</Text>
            <StarRating 
              rating={userRating} 
              onRate={handleRating}
            />
          </View>
        )}

        {/* Componente de compra en Amazon - debajo de la valoración del usuario */}
        <AmazonBookCard
          bookTitle={item.name}
          onPress={(purchaseData) => {
            console.log('Amazon Book purchase clicked:', purchaseData);
          }}
        />

        {/* Información técnica */}
        <View style={styles.infoContainer}>
          <Text style={styles.sectionTitle}>{t('details.rating').toUpperCase()}</Text>
          <InfoRow label="Google Books" value={`${item.rating || 'N/A'} / 5`} />

          <Text style={styles.sectionTitle}>{t('details.genres').toUpperCase()}</Text>
          <InfoRow 
            label="" 
            value={item.categories?.join(', ') || t('details.notAvailable')} 
          />

          <Text style={styles.sectionTitle}>{t('details.publisher').toUpperCase()}</Text>
          <InfoRow 
            label="" 
            value={item.publisher || t('details.notAvailable')} 
          />

          <Text style={styles.sectionTitle}>{t('details.releaseDate').toUpperCase()}</Text>
          <InfoRow label="" value={item.released || t('details.notAvailable')} />

          <Text style={styles.sectionTitle}>{t('details.pages').toUpperCase()}</Text>
          <InfoRow label="" value={`${item.pageCount || 'N/A'}`} />

          <Text style={styles.sectionTitle}>{t('common.language') || 'IDIOMA'}</Text>
          <InfoRow label="" value={item.language || t('details.notAvailable')} />
        </View>
      </View>

      {/* Modal para añadir a listas personalizadas */}
      <AddToCustomListsModal
        visible={showAddToListsModal}
        onClose={() => {
          setShowAddToListsModal(false);
          checkIfInCustomLists(); // Recargar estado después de cerrar modal
        }}
        item={item}
        itemType="book"
      />
      <ItemSocialBlock type="book" item={item} />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { 
    flex: 1, 
    backgroundColor: '#000000' 
  },
  header: {
    height: 300,
    position: 'relative',
  },
  headerImage: {
    width: '100%',
    height: '100%',
  },
  headerGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 140,
    backgroundColor: 'rgba(0,0,0,0.7)',
  },
  headerContent: {
    position: 'absolute',
    bottom: 8,
    left: 16,
    right: 16,
    justifyContent: 'flex-end',
    paddingBottom: 0,
  },
  title: {
    color: 'white',
    fontSize: 28,
    fontWeight: 'bold',
    marginBottom: 8,
    textShadowColor: 'rgba(0,0,0,0.5)',
    textShadowOffset: { width: 1, height: 1 },
    textShadowRadius: 3,
  },
  author: {
    color: 'white',
    fontSize: 16,
    fontWeight: '500',
    marginBottom: 8,
  },
  year: {
    color: 'white',
    fontSize: 16,
    fontWeight: '500',
  },
  content: {
    padding: 16,
  },
  descriptionContainer: {
    marginBottom: 24,
  },
  description: {
    color: 'white',
    fontSize: 14,
    lineHeight: 20,
  },
  expandButton: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  expandButtonText: {
    color: '#999',
    fontSize: 12,
    marginRight: 8,
  },
  statusButtonsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 16,
    backgroundColor: 'transparent',
  },
  statusButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    marginHorizontal: 4,
    backgroundColor: '#333',
    borderRadius: 8,
  },
  activeStatusButton: {
    backgroundColor: '#222',
  },
  statusButtonText: {
    color: 'white',
    fontSize: 12,
    marginTop: 4,
  },
  ratingSection: {
    marginVertical: 10,
    alignItems: 'center',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#333',
    paddingVertical: 10,
  },
  ratingTitle: {
    color: '#999',
    fontSize: 14,
    marginBottom: 5,
  },
  linksContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginVertical: 16,
    gap: 16,
  },
  linkButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#333',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
  },
  linkText: {
    color: '#FFD700',
    marginLeft: 8,
    fontSize: 14,
  },
  infoContainer: {
    backgroundColor: '#222',
    borderRadius: 8,
    padding: 16,
  },
  sectionTitle: {
    color: '#666',
    fontSize: 12,
    marginTop: 16,
    marginBottom: 8,
  },
  infoRow: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  infoLabel: {
    color: '#999',
    fontSize: 14,
    width: 120,
  },
  infoValue: {
    color: 'white',
    fontSize: 14,
    flex: 1,
  },
  actionCount: {
    color: '#999',
    fontSize: 12,
    marginTop: 4,
    textAlign: 'center'
  },
});

export default BookDetailsScreen; 