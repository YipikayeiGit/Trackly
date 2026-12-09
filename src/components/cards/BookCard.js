import React, { useState, useEffect, memo } from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, Dimensions } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { MaterialIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db, auth } from '../../config/firebase';
import { ITEM_STATUS } from '../../services/storageService';
import { buildSavedItem, getCachedLocalList, invalidateLocalListCache } from '../../services/storageService';
import { DEFAULT_BOOK_IMAGE } from '../../assets/images/placeholder';
import RatingPopup from '../RatingPopup';
import StatusIndicator from '../home/StatusIndicator';
import { useGlobalCounts } from '../../contexts/GlobalCountsContext';

/**
 * Componente que representa una tarjeta de libro en la pantalla principal
 * @param {Object} item - Datos del libro a mostrar
 * @param {Function} onPress - Función a ejecutar al pulsar la tarjeta
 */
const BookCard = ({ item, onPress }) => {
  const [status, setStatus] = useState(null);
  const [userRating, setUserRating] = useState(null);
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [tempStatus, setTempStatus] = useState(null);
  const { getCounts } = useGlobalCounts();
  const totalCounts = getCounts('book', item.id, status);

  useEffect(() => {
    checkBookStatus();
  }, [item.id]);

  useFocusEffect(
    React.useCallback(() => {
      checkBookStatus();
    }, [item.id])
  );

  /**
   * Comprueba el estado actual del libro en el almacenamiento local
   */
  const checkBookStatus = async () => {
    try {
      const booksList = await getCachedLocalList('myBooks');
      const savedBook = booksList.find(b => b.id === item.id);
      if (savedBook) {
        setStatus(savedBook.status);
        setUserRating(savedBook.userRating);
      } else {
        setStatus(null);
        setUserRating(null);
      }
    } catch (error) {
      console.error('Error checking book status:', error);
      setStatus(null);
      setUserRating(null);
    }
  };

  /**
   * Obtiene el icono de estado para mostrar en la tarjeta
   */
  const getStatusIcon = () => {
    if (!status) return null;

    const iconProps = {
      size: 24,
      style: styles.statusIcon
    };

    switch (status) {
      case ITEM_STATUS.BOOK.WATCHLIST:
        return <MaterialIcons name="bookmark" {...iconProps} color="#FFD700" />;
      case ITEM_STATUS.BOOK.READING:
        return <MaterialIcons name="book" {...iconProps} color="#2196F3" />;
      case ITEM_STATUS.BOOK.READ:
        return (
          <View style={styles.completedContainer}>
            <MaterialIcons name="check-circle" {...iconProps} color="#4CAF50" />
            {userRating && (
              <View style={styles.userRatingBadge}>
                <MaterialIcons name="star" size={12} color="#FFD700" />
                <Text style={styles.userRatingText}>{userRating}</Text>
              </View>
            )}
          </View>
        );
      default:
        return null;
    }
  };

  /**
   * Maneja la pulsación en un botón de estado
   */
  const handleStatusPress = async (statusType) => {
    try {
      // Si estamos quitando un estado (toggle)
      if (statusType === status) {
        await updateStatus(null);
        return;
      }

      // Si el nuevo estado es "leído", mostramos el popup de calificación
      if (statusType === ITEM_STATUS.BOOK.READ) {
        setTempStatus(statusType);
        setShowRatingModal(true);
        return;
      }

      // Si no es "leído", actualizamos el estado directamente
      await updateStatus(statusType);
    } catch (error) {
      console.error('Error handling status press:', error);
    }
  };

  /**
   * Actualiza el estado del libro en el almacenamiento
   */
  const updateStatus = async (status, rating = null) => {
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        console.error('No hay usuario autenticado');
        return;
      }

      // Si status es null, estamos eliminando el estado actual
      if (status === null) {
        // Obtener todos los libros
        const allBooksJson = await AsyncStorage.getItem('myBooks');
        const allBooks = allBooksJson ? JSON.parse(allBooksJson) : [];
        
        // Encontrar y actualizar el libro actual
        const bookIndex = allBooks.findIndex(b => b.id === item.id);
        if (bookIndex >= 0) {
          // Guardar el estado anterior para poder eliminarlo de su lista específica
          const previousStatus = allBooks[bookIndex].status;
          
          // Eliminar el estado
          allBooks.splice(bookIndex, 1);
          await AsyncStorage.setItem('myBooks', JSON.stringify(allBooks));
          invalidateLocalListCache('myBooks');

          // Eliminar de la lista específica (watchlist, reading o read)
          if (previousStatus) {
            const key = `book_${previousStatus.toLowerCase()}`;
            const statusListJson = await AsyncStorage.getItem(key);
            if (statusListJson) {
              const statusList = JSON.parse(statusListJson);
              const filteredList = statusList.filter(b => b.id !== item.id);
              await AsyncStorage.setItem(key, JSON.stringify(filteredList));
            }
          }

          // Actualizar en Firestore
          const userRef = doc(db, 'users', currentUser.uid);
          const userDoc = await getDoc(userRef);
          
          if (userDoc.exists()) {
            const userData = userDoc.data();
            const readBooks = userData.readBooks || [];
            
            // Encontrar y actualizar el libro en Firestore
            const updatedBooks = readBooks.filter(b => b.id !== item.id);
            
            await updateDoc(userRef, {
              readBooks: updatedBooks
            });
          }
        }
        
        // Actualizar el estado en la UI
        setStatus(null);
        setUserRating(null);
        return;
      }
      
      // Si llegamos aquí, estamos añadiendo o actualizando el estado
      const updatedItem = buildSavedItem(item, status, rating);
      
      // Obtener el estado anterior para poder eliminarlo si es necesario
      const allBooksJson = await AsyncStorage.getItem('myBooks');
      const allBooks = allBooksJson ? JSON.parse(allBooksJson) : [];
      const bookIndex = allBooks.findIndex(b => b.id === updatedItem.id);
      
      // Guardar en la lista específica del nuevo estado
      const key = `book_${status.toLowerCase()}`;
      const existingListJson = await AsyncStorage.getItem(key);
      const existingList = existingListJson ? JSON.parse(existingListJson) : [];
      
      const existingIndex = existingList.findIndex(i => i.id === updatedItem.id);
      if (existingIndex >= 0) {
        existingList[existingIndex] = updatedItem;
      } else {
        existingList.push(updatedItem);
      }
      
      await AsyncStorage.setItem(key, JSON.stringify(existingList));
      
      // Actualizar en la lista general
      if (bookIndex >= 0) {
        allBooks[bookIndex] = updatedItem;
      } else {
        allBooks.push(updatedItem);
      }
      await AsyncStorage.setItem('myBooks', JSON.stringify(allBooks));
      invalidateLocalListCache('myBooks');

      // Actualizar en Firestore
      const userRef = doc(db, 'users', currentUser.uid);
      const userDoc = await getDoc(userRef);
      
      if (userDoc.exists()) {
        const userData = userDoc.data();
        const readBooks = userData.readBooks || [];
        
        // Encontrar y actualizar el libro en Firestore
        const bookFirestoreIndex = readBooks.findIndex(b => b.id === item.id);
        if (bookFirestoreIndex >= 0) {
          readBooks[bookFirestoreIndex] = updatedItem;
        } else {
          readBooks.push(updatedItem);
        }
        
        await updateDoc(userRef, {
          readBooks: readBooks
        });
      }

      // Actualizar el estado en la UI
      setStatus(status);
      setUserRating(rating);
    } catch (error) {
      console.error('Error al actualizar estado del libro:', error);
    }
  };

  const imageSource = item.background_image 
    ? { uri: item.background_image }
    : { uri: DEFAULT_BOOK_IMAGE };

  // Renderizado con verificación explícita de estados
  return (
    <TouchableOpacity 
      style={styles.card} 
      onPress={onPress}
    >
      <View style={styles.imageContainer}>
        <ExpoImage
          source={imageSource}
          style={styles.image}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={150}
        />
        {status && (
          <View style={styles.statusIconContainer}>
            {getStatusIcon()}
          </View>
        )}
        <View style={styles.titleGradient}>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {item.name}
          </Text>
          <Text style={styles.cardAuthor} numberOfLines={1}>
            {item.authors ? item.authors.join(', ') : 'Autor desconocido'}
          </Text>
        </View>
      </View>
      <View style={styles.cardFooter}>
        {/* Estados */}
        <View style={styles.statusContainer}>
          <StatusIndicator 
            iconName="bookmark" 
            count={totalCounts.watchlist} 
            color="#FFD700"
            active={status === ITEM_STATUS.BOOK.WATCHLIST}
            onPress={() => handleStatusPress(
              status === ITEM_STATUS.BOOK.WATCHLIST ? 
                null : 
                ITEM_STATUS.BOOK.WATCHLIST
            )}
          />
          <StatusIndicator 
            iconName="book" 
            count={totalCounts.playing} 
            color="#2196F3"
            active={status === ITEM_STATUS.BOOK.READING}
            onPress={() => handleStatusPress(
              status === ITEM_STATUS.BOOK.READING ? 
                null : 
                ITEM_STATUS.BOOK.READING
            )}
          />
          <StatusIndicator 
            iconName="check-circle" 
            count={totalCounts.completed} 
            color="#4CAF50"
            active={status === ITEM_STATUS.BOOK.READ}
            onPress={() => handleStatusPress(
              status === ITEM_STATUS.BOOK.READ ? 
                null : 
                ITEM_STATUS.BOOK.READ
            )}
          />
        </View>
      </View>

      <RatingPopup
        visible={showRatingModal}
        onClose={() => setShowRatingModal(false)}
        onRate={(rating) => updateStatus(tempStatus, rating)}
      />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    width: (Dimensions.get('window').width - (8 * 2) - (4 * 2)) / 2,
    height: 300,
    margin: 4,
    backgroundColor: '#4A4A4A',
    borderRadius: 8,
    overflow: 'hidden',
    position: 'relative',
  },
  imageContainer: {
    position: 'relative',
    height: ((Dimensions.get('window').width - (8 * 2) - (4 * 2)) / 2) * 1.2,
    flex: 1,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  titleGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 8,
    backgroundColor: 'rgba(0,0,0,0.75)',
  },
  cardTitle: {
    color: 'white',
    fontSize: 12,
    fontWeight: 'bold',
    textShadow: '2px 2px 4px rgba(0,0,0,0.5)',
    flex: 1,
    marginRight: 4,
  },
  cardAuthor: {
    color: '#cccccc',
    fontSize: 12,
    marginBottom: 4,
  },
  cardFooter: {
    display: 'flex',
    padding: 4,
    backgroundColor: 'rgba(0,0,0,0.7)',
    borderTopWidth: 0,
    minHeight: 32,
  },
  statusContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  statusIconContainer: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 12,
    padding: 4,
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusIcon: {
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  completedContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  userRatingBadge: {
    backgroundColor: 'rgba(0,0,0,0.7)',
    borderRadius: 12,
    paddingHorizontal: 4,
    paddingVertical: 2,
    marginLeft: 2,
    flexDirection: 'row',
    alignItems: 'center',
  },
  userRatingText: {
    color: '#FFD700',
    fontSize: 12,
    fontWeight: 'bold',
    marginLeft: 1,
  },
});

export default memo(BookCard); 