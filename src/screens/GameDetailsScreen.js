import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Image, TouchableOpacity, ScrollView, Alert, Modal } from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MaterialIcons, Ionicons } from '@expo/vector-icons';
import StarRating from '../components/StarRating';
import AmazonGameCard from '../components/AmazonGameCard';
import AddToCustomListsModal, { isItemInCustomLists } from '../components/AddToCustomListsModal';
import { saveItem, getItemStatus, ITEM_STATUS } from '../services/storageService';
import ItemSocialBlock from '../components/social/ItemSocialBlock';
import { getGameDetails } from '../api/rawgApi';
import { doc, getDoc } from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import { db, auth } from '../config/firebase';
import { useTranslation } from '../i18n/useTranslation';

const ActionButton = ({ icon, label, count, onPress, active }) => {
  const getIconColor = () => {
    if (!active) return '#666';
    switch (label) {
      case 'Watchlist':
      case 'Lista':
        return '#FFD700'; // Amarillo
      case 'Jugando':
      case 'Playing':
        return '#2196F3'; // Azul
      case 'Completado':
      case 'Completed':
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
    {typeof value === 'object' ? 
      value : 
      <Text style={styles.infoValue}>{`${value || ''}`}</Text>
    }
  </View>
);

const GameDetailsScreen = () => {
  const { t, i18n } = useTranslation();
  const route = useRoute();
  const navigation = useNavigation();
  const { item: initialItem } = route.params;
  
  const [user, setUser] = useState(null);
  const [item, setItem] = useState(initialItem);
  const [status, setStatus] = useState(null);
  const [showFullDescription, setShowFullDescription] = useState(false);
  const [showRating, setShowRating] = useState(false);
  const [userRating, setUserRating] = useState(0);
  const [isRatingModalVisible, setIsRatingModalVisible] = useState(false);
  const [loading, setLoading] = useState(true);
  
  // Estado para el modal de listas personalizadas
  const [showAddToListsModal, setShowAddToListsModal] = useState(false);
  const [isInCustomLists, setIsInCustomLists] = useState(false);

  useEffect(() => {
    console.log('Datos del juego recibidos en GameDetailsScreen:', JSON.stringify(item, null, 2));
    
    // Configurar el listener de autenticación
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        loadItemStatus(currentUser);
      } else {
        setLoading(false);
      }
    });
    
    // Guardar el tipo actual al entrar en detalles
    AsyncStorage.setItem('myLists_lastSelectedType', 'game');
    
    // Verificar si está en listas personalizadas
    checkIfInCustomLists();
    
    // Configurar opciones de navegación básicas
    navigation.setOptions({
      headerBackPress: () => {
        // Asegurar que se guarde el tipo al presionar el botón de volver
        AsyncStorage.setItem('myLists_lastSelectedType', 'game')
          .then(() => navigation.goBack())
          .catch(err => {
            console.error('Error guardando tipo:', err);
            navigation.goBack();
          });
        return true; // Evita el comportamiento por defecto
      }
    });
    
    // Limpiar el listener al desmontar
    return () => unsubscribe();
  }, []);

  // UseEffect separado para configurar el título dinámico
  useEffect(() => {
    navigation.setOptions({
      title: t('details.gameDetails')
    });
  }, [i18n.language]); // Usar i18n.language que es reactivo

  // Verificar si el elemento está en alguna lista personalizada
  const checkIfInCustomLists = async () => {
    const isInLists = await isItemInCustomLists(item.id, 'game');
    setIsInCustomLists(isInLists);
  };

  const loadItemStatus = async (currentUser) => {
    try {
      console.log('[GameDetails] Iniciando carga de estado del item');
      console.log('[GameDetails] Item recibido:', item);
      console.log('[GameDetails] game_id disponible:', item.game_id);
      
      // Determinar el ID real del juego
      let gameId = item.game_id || item.id;
      
      // Si el ID tiene formato fb-game-X, extraer el ID real
      if (typeof gameId === 'string' && gameId.startsWith('fb-game-')) {
        gameId = gameId.replace('fb-game-', '');
        console.log('[GameDetails] ID extraído de formato social:', gameId);
      }
      
      // Verificar si el item viene de actividad social (tiene game_id)
      const isFromSocialActivity = !!item.game_id;
      console.log('[GameDetails] ¿Viene de actividad social?:', isFromSocialActivity);
      
      // Si viene de actividad social, SIEMPRE intentar cargar datos completos de la API
      if (isFromSocialActivity) {
        console.log('[GameDetails] Cargando datos completos desde API para actividad social...');
        
        try {
          const apiData = await getGameDetails(gameId);
          console.log('[GameDetails] Datos de API recibidos:', apiData ? 'Sí' : 'No');
          
          if (apiData) {
            console.log('[GameDetails] Actualizando item con datos de API');
            console.log('[GameDetails] Nombre original:', item.name);
            console.log('[GameDetails] Nombre de API:', apiData.name);
            
            // Comprobar si el nombre del juego coincide con el de la API
            const nameMatchesApi = 
              item.name.toLowerCase().trim() === apiData.name.toLowerCase().trim() ||
              item.name.toLowerCase().includes(apiData.name.toLowerCase()) ||
              apiData.name.toLowerCase().includes(item.name.toLowerCase());
            
            console.log('[GameDetails] ¿El nombre coincide con la API?:', nameMatchesApi);
            
            if (!nameMatchesApi) {
              console.log('[GameDetails] ⚠️ ALERTA: El ID de la API devuelve un juego diferente:');
              console.log(`[GameDetails] - Nombre actividad: "${item.name}"`);
              console.log(`[GameDetails] - Nombre API: "${apiData.name}"`);
            }
            
            // PRESERVAR SIEMPRE EL NOMBRE ORIGINAL de la actividad social
            // Solo usar la API para completar datos faltantes
            setItem({
              ...item, // Mantener todos los datos originales
              // Solo actualizar campos que probablemente estén vacíos
              description_raw: apiData.description_raw || item.description_raw || item.description || item.overview || t('details.noDescription'),
              background_image: item.background_image || apiData.background_image,
              rating: item.rating || apiData.rating || 0,
              platforms: item.platforms && item.platforms.length > 0 ? item.platforms : (apiData.platforms || []),
              genres: item.genres && item.genres.length > 0 ? item.genres : (apiData.genres || []),
              developers: item.developers && item.developers.length > 0 ? item.developers : (apiData.developers || []),
              released: item.released || apiData.released || t('details.unknownDate'),
              website: item.website || apiData.website || '',
              game_id: gameId, // Mantener game_id para futuras referencias
              originalApiName: apiData.name, // Guardar el nombre original de la API
              nameMatchesApi: nameMatchesApi // Indicador si el nombre coincide con la API
            });
            
            console.log('[GameDetails] Item actualizado preservando nombre original:', item.name);
          } else {
            console.log('[GameDetails] No se pudieron obtener datos de API, usando datos existentes');
            // Mantener datos existentes con valores por defecto mejorados
            setItem({
              ...item,
              description_raw: item.description_raw || item.description || item.overview || t('details.noDescription'),
              rating: item.rating || 0,
              platforms: item.platforms || [],
              genres: item.genres || [],
              developers: item.developers || [],
              originalApiName: item.name // Guardar el nombre original del juego
            });
          }
        } catch (error) {
          console.error('[GameDetails] Error al cargar datos de API:', error);
          // En caso de error, usar datos existentes
          setItem(item);
        }
      } else {
        console.log('[GameDetails] Item no viene de actividad social, usando datos existentes');
        setItem(item);
      }

      // Cargar estado del usuario (independientemente del origen)
      if (currentUser) {
        console.log('[GameDetails] Cargando estado del usuario...');
        
        const userDoc = await getDoc(doc(db, 'users', currentUser.uid));
        if (userDoc.exists()) {
          const userData = userDoc.data();
          const playedGames = userData.playedGames || [];
          
          // Buscar el juego en la lista del usuario usando tanto el ID original como el game_id
          const gameInList = playedGames.find(g => 
            g.id === item.id || 
            g.id === gameId || 
            g.game_id === gameId
          );
          
          if (gameInList) {
            console.log('[GameDetails] Juego encontrado en lista del usuario:', gameInList.status);
            console.log('[GameDetails] Puntuación del usuario:', gameInList.userRating);
            setStatus(gameInList.status);
            setUserRating(gameInList.userRating || 0);
            
            // Mostrar la sección de rating si el estado es PLAYED y hay rating
            if (gameInList.status === ITEM_STATUS.GAME.PLAYED) {
              setShowRating(true);
            }
          } else {
            console.log('[GameDetails] Juego no encontrado en lista del usuario');
          }
        }
      }
      
    } catch (error) {
      console.error('[GameDetails] Error en loadItemStatus:', error);
      // En caso de error general, al menos establecer el item
      setItem(item);
    } finally {
      setLoading(false);
    }
  };

  const handleStatusChange = async (newStatus) => {
    try {
      console.log('=== DEBUG SAVE ITEM STATUS ===');
      console.log('Item completo al guardar:', JSON.stringify(item, null, 2));
      console.log('item.id:', item.id);
      console.log('item.game_id:', item.game_id);
      console.log('Nuevo estado a guardar:', newStatus);
      
      // VALIDACIÓN: Verificar que tenemos un nombre de juego válido
      if (!item.name || item.name.trim() === '') {
        console.error('Error: No se puede guardar un juego sin nombre');
        Alert.alert('Error', 'No se puede guardar el estado: el juego no tiene nombre válido');
        return;
      }
      
      // Determinar el ID correcto para guardar en Firestore
      let gameId = item.game_id || item.id;
      
      // Si el ID tiene formato fb-game-X (viene de actividad de amigo)
      // necesitamos extraer el ID real para guardar en Firestore
      if (typeof gameId === 'string' && gameId.startsWith('fb-')) {
        console.log('Detectado ID de actividad social:', gameId);
        if (gameId.startsWith('fb-game-')) {
          // Formato: fb-game-X donde X es el ID real
          gameId = gameId.substring(8); // Eliminar 'fb-game-'
          console.log('ID extraído de actividad para guardar:', gameId);
        } else {
          // Formato antiguo: fb-userid-realid
        const parts = gameId.split('-');
        if (parts.length >= 3) {
          gameId = parts.slice(2).join('-');
            console.log('ID extraído de formato antiguo para guardar:', gameId, 'Original:', item.id);
          }
        }
      }
      
      // IMPORTANTE: Verifica que el gameId corresponda realmente al juego (nombre correcto)
      // Si el nombre del juego según la API no coincide con el nombre original, usamos solo el nombre
      if (item.originalApiName && item.name !== item.originalApiName) {
        console.log('ADVERTENCIA: Nombre del juego no coincide con la API');
        console.log('- Nombre actual:', item.name);
        console.log('- Nombre según API:', item.originalApiName);
        
        // En este caso, vamos a guardar el juego SIN ID para evitar confusiones
        // Usaremos un ID basado en el nombre para que sea consistente
        const nameBasedId = `name-${item.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
        console.log('Usando ID basado en nombre:', nameBasedId);
        gameId = nameBasedId;
      }
      
      console.log('ID final para guardar:', gameId);
      
      // Crear copia del item con ID correcto para guardar
      const itemToSave = {
        ...item,
        id: gameId, 
        type: 'game',
        media_type: 'game'
      };
      
      console.log('Item que se va a guardar:', JSON.stringify(itemToSave, null, 2));
      console.log('Nombre del juego a guardar:', itemToSave.name);
      
      // Si el estado actual es igual al nuevo, quitar el estado
      if (status === newStatus) {
        console.log('Removiendo estado porque es igual al actual');
        await saveItem('game', itemToSave, null);
        setStatus(null);
        setUserRating(null);
        setShowRating(false);
        return;
      }

      // Mostrar rating solo para juegos completados, no para "jugando"
      if (newStatus === ITEM_STATUS.GAME.PLAYED) {
        console.log('Guardando como COMPLETADO con rating');
        await saveItem('game', itemToSave, newStatus);
        setStatus(newStatus);
        setShowRating(true);
        return;
      }

      // Para Playing - No mostrar rating
      console.log('Guardando como JUGANDO sin rating');
      await saveItem('game', itemToSave, newStatus);
      setStatus(newStatus);
      setShowRating(false);
      setUserRating(null);
      console.log('=== FIN DEBUG SAVE ===');
    } catch (error) {
      console.error('Error:', error);
      Alert.alert(
        t('common.error'), 
        t('details.saveStatusError')
      );
    }
  };

  const handleRating = async (rating) => {
    try {
      console.log('=== DEBUG SAVE RATING ===');
      console.log('Item completo al guardar rating:', JSON.stringify(item, null, 2));
      console.log('Rating a guardar:', rating);
      
      // VALIDACIÓN: Verificar que tenemos un nombre de juego válido
      if (!item.name || item.name.trim() === '') {
        console.error('Error: No se puede guardar rating de un juego sin nombre');
        Alert.alert('Error', 'No se puede guardar la puntuación: el juego no tiene nombre válido');
        return;
      }
      
      // Determinar el ID correcto para guardar en Firestore
      let gameId = item.game_id || item.id;
      
      // Si el ID tiene formato fb-game-X (viene de actividad de amigo)
      // necesitamos extraer el ID real para guardar en Firestore
      if (typeof gameId === 'string' && gameId.startsWith('fb-')) {
        console.log('Detectado ID de actividad social:', gameId);
        if (gameId.startsWith('fb-game-')) {
          // Formato: fb-game-X donde X es el ID real
          gameId = gameId.substring(8); // Eliminar 'fb-game-'
          console.log('ID extraído de actividad para rating:', gameId);
        } else {
          // Formato antiguo: fb-userid-realid
        const parts = gameId.split('-');
        if (parts.length >= 3) {
          gameId = parts.slice(2).join('-');
            console.log('ID extraído de formato antiguo para rating:', gameId, 'Original:', item.id);
          }
        }
      }
      
      // IMPORTANTE: Verifica que el gameId corresponda realmente al juego (nombre correcto)
      // Si el nombre del juego según la API no coincide con el nombre original, usamos solo el nombre
      if (item.originalApiName && item.name !== item.originalApiName) {
        console.log('ADVERTENCIA: Nombre del juego no coincide con la API');
        console.log('- Nombre actual:', item.name);
        console.log('- Nombre según API:', item.originalApiName);
        
        // En este caso, vamos a guardar el juego SIN ID para evitar confusiones
        // Usaremos un ID basado en el nombre para que sea consistente
        const nameBasedId = `name-${item.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
        console.log('Usando ID basado en nombre:', nameBasedId);
        gameId = nameBasedId;
      }
      
      console.log('ID final para guardar rating:', gameId);
      
      // Crear copia del item con ID correcto para guardar
      const itemToSave = {
        ...item,
        id: gameId,
        type: 'game',
        media_type: 'game'
      };
      
      console.log('Item que se va a guardar con rating:', JSON.stringify(itemToSave, null, 2));
      console.log('Nombre del juego a guardar con rating:', itemToSave.name);
      
      await saveItem('game', itemToSave, ITEM_STATUS.GAME.PLAYED, rating);
      setUserRating(rating);
      console.log('=== FIN DEBUG RATING ===');
    } catch (error) {
      console.error('Error:', error);
      Alert.alert(
        t('common.error'), 
        t('details.ratingError')
      );
    }
  };

  // Función para truncar la descripción
  const getTruncatedDescription = (text, maxLength = 150) => {
    if (!text) return t('details.noDescription');
    if (text.length <= maxLength) return text;
    
    // Encontrar el último punto dentro del límite de caracteres
    const truncated = text.substring(0, maxLength);
    const lastPeriod = truncated.lastIndexOf('.');
    
    if (lastPeriod > 0) {
      return text.substring(0, lastPeriod + 1);
    }
    
    return truncated + '...';
  };

  return (
    <ScrollView style={styles.container}>
      {/* Cabecera con imagen */}
      <View style={styles.header}>
        <Image 
          source={{ uri: item.background_image || 'https://via.placeholder.com/400x225?text=No+Image' }} 
          style={styles.headerImage} 
        />
        <View style={styles.headerGradient} />
        <View style={styles.headerContent}>
          <Text style={styles.title}>{item.name}</Text>
          <View style={styles.headerInfo}>
            <Text style={styles.year}>
              {item.released ? new Date(item.released).getFullYear().toString() : 'N/A'}
            </Text>
            <View style={styles.metacriticContainer}>
              <Text style={[
                styles.metacriticScore,
                {
                  backgroundColor: 
                    item.rating > 80 ? '#6DC849' :
                    item.rating > 60 ? '#FDCA52' :
                    item.rating > 40 ? '#FFA500' : '#FF0000'
                }
              ]}>
                {item.rating ? Math.round(item.rating) : 'N/A'}
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* Descripción con botón para expandir */}
      <View style={styles.content}>
        <View style={styles.descriptionContainer}>
          <Text style={styles.description}>
            {showFullDescription 
              ? (item.description_raw || item.description || t('details.noDescription'))
              : getTruncatedDescription(item.description_raw || item.description || '')}
          </Text>
          {(item.description_raw?.length > 150 || item.description?.length > 150) && (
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
              status === ITEM_STATUS.GAME.WATCHLIST && styles.activeStatusButton
            ]}
            onPress={() => handleStatusChange(ITEM_STATUS.GAME.WATCHLIST)}
          >
            <MaterialIcons 
              name="bookmark" 
              size={24} 
              color={status === ITEM_STATUS.GAME.WATCHLIST ? "#FFD700" : "#fff"} 
            />
            <Text style={styles.statusButtonText}>{t('status.watchlist')}</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[
              styles.statusButton,
              status === ITEM_STATUS.GAME.PLAYING && styles.activeStatusButton
            ]}
            onPress={() => handleStatusChange(ITEM_STATUS.GAME.PLAYING)}
          >
            <MaterialIcons 
              name="play-circle-filled" 
              size={24} 
              color={status === ITEM_STATUS.GAME.PLAYING ? "#2196F3" : "#fff"} 
            />
            <Text style={styles.statusButtonText}>{t('status.playing')}</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[
              styles.statusButton,
              status === ITEM_STATUS.GAME.PLAYED && styles.activeStatusButton
            ]}
            onPress={() => handleStatusChange(ITEM_STATUS.GAME.PLAYED)}
          >
            <MaterialIcons 
              name="check-circle" 
              size={24} 
              color={status === ITEM_STATUS.GAME.PLAYED ? "#4CAF50" : "#fff"} 
            />
            <Text style={styles.statusButtonText}>{t('status.played')}</Text>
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
        <AmazonGameCard
          gameTitle={item.name}
          posterUrl={item.background_image || null}
          onPress={(purchaseData) => {
            console.log('Amazon Game purchase clicked:', purchaseData);
          }}
        />

        {/* Información técnica */}
        <View style={styles.infoContainer}>
          <Text style={styles.sectionTitle}>{t('details.metacritic').toUpperCase()}</Text>
          <InfoRow 
            label="" 
            value={
              <View style={styles.metacriticContainer}>
                <Text style={[
                  styles.metacriticScore,
                  {
                    backgroundColor: 
                      item.rating > 80 ? '#6DC849' :
                      item.rating > 60 ? '#FDCA52' :
                      item.rating > 40 ? '#FFA500' : '#FF0000'
                  }
                ]}>
                  {item.rating ? Math.round(item.rating) : 'N/A'}
                </Text>
              </View>
            } 
          />

          <Text style={styles.sectionTitle}>{t('details.platforms').toUpperCase()}</Text>
          <InfoRow 
            label="" 
            value={Array.isArray(item.platforms) && item.platforms.length > 0
              ? item.platforms.join(', ')
              : t('details.notAvailable')} 
          />

          <Text style={styles.sectionTitle}>{t('details.developer').toUpperCase()}</Text>
          <InfoRow 
            label="" 
            value={Array.isArray(item.developers) && item.developers.length > 0
              ? item.developers.join(', ')
              : t('details.notAvailable')} 
          />

          <Text style={styles.sectionTitle}>{t('details.genres').toUpperCase()}</Text>
          <InfoRow 
            label="" 
            value={Array.isArray(item.genres) && item.genres.length > 0
              ? item.genres.join(', ')
              : t('details.notAvailable')} 
          />

          <Text style={styles.sectionTitle}>{t('details.releaseDate').toUpperCase()}</Text>
          <InfoRow label="" value={item.released || t('details.notAvailable')} />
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
        itemType="game"
      />
      <ItemSocialBlock type="game" item={item} />
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { 
    flex: 1, 
    backgroundColor: '#000000' 
  },
  header: {
    height: 250,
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
    height: 100,
    backgroundColor: 'rgba(0,0,0,0.7)',
  },
  headerContent: {
    position: 'absolute',
    bottom: 8,
    left: 16,
    right: 16,
  },
  title: {
    color: 'white',
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  headerInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  year: {
    color: 'white',
    fontSize: 16,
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
  metacriticContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  metacriticScore: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    color: 'white',
    fontWeight: 'bold',
    fontSize: 16,
    overflow: 'hidden',
    textAlign: 'center',
    minWidth: 40,
  },
});

export default GameDetailsScreen;


