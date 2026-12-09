import React, { useState, useEffect, useRef } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  Image, 
  ScrollView, 
  TouchableOpacity, 
  Linking,
  Share,
  Alert,
  FlatList,
  ActivityIndicator,
  SafeAreaView
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ITEM_STATUS, saveItem, getItemStatus } from '../services/storageService';
import { DEFAULT_MUSIC_IMAGE } from '../assets/images/placeholder';
import StarRating from '../components/StarRating';
import AddToCustomListsModal, { isItemInCustomLists } from '../components/AddToCustomListsModal';
import { auth, db } from '../config/firebase';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { getAlbumDetails } from '../api/spotifyApi';
import { useTranslation } from '../i18n/useTranslation';

// Función para formatear la duración en milisegundos a formato mm:ss
const formatDuration = (ms) => {
  if (!ms) return '0:00';
  const minutes = Math.floor(ms / 60000);
  const seconds = ((ms % 60000) / 1000).toFixed(0);
  return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
};

// Pistas de ejemplo para álbumes sin canciones
const DUMMY_TRACKS = [
  { id: 'track-1', track_number: 1, name: 'Introducción', duration_ms: 165000 },
  { id: 'track-2', track_number: 2, name: 'Tema principal', duration_ms: 237000 },
  { id: 'track-3', track_number: 3, name: 'Interludio', duration_ms: 120000 },
  { id: 'track-4', track_number: 4, name: 'Melodía', duration_ms: 198000 },
  { id: 'track-5', track_number: 5, name: 'Final', duration_ms: 280000 }
];

const MusicDetailsScreen = ({ route, navigation }) => {
  const { t } = useTranslation();
  const originalItem = route.params.item;
  const [item, setItem] = useState(originalItem);
  const [albumDetails, setAlbumDetails] = useState(null);
  const [status, setStatus] = useState(null);
  const [userRating, setUserRating] = useState(null);
  const [showRating, setShowRating] = useState(false);
  const [currentTrack, setCurrentTrack] = useState(null);
  const [loading, setLoading] = useState(true);
  
  // Estado para el modal de listas personalizadas
  const [showAddToListsModal, setShowAddToListsModal] = useState(false);
  const [isInCustomLists, setIsInCustomLists] = useState(false);

  // Para depuración
  console.log('Item recibido en MusicDetailsScreen:', JSON.stringify(item, null, 2));

  useEffect(() => {
    const initializeScreen = async () => {
      try {
        // Guardar el tipo actual al entrar en detalles
        await AsyncStorage.setItem('myLists_lastSelectedType', 'music');
        
        // Cargar datos en paralelo
        await Promise.all([
          loadAlbumDetails(),
          checkMusicStatus(),
          checkIfInCustomLists()
        ]);
      } catch (error) {
        console.error('Error inicializando pantalla:', error);
      }
    };

    initializeScreen();
    
    // Configurar opciones de navegación
    navigation.setOptions({
      title: t('details.musicDetails'),
      headerBackPress: () => {
        // Guardar el tipo de forma síncrona para evitar problemas de navegación
        try {
          AsyncStorage.setItem('myLists_lastSelectedType', 'music');
        } catch (err) {
          console.error('Error guardando tipo:', err);
        }
        return false; // Permitir el comportamiento por defecto
      }
    });

    return () => {
      // Limpiar al desmontar
    };
  }, []);

  // Verificar si el elemento está en alguna lista personalizada
  const checkIfInCustomLists = async () => {
    try {
      const isInLists = await isItemInCustomLists(item.id, 'music');
      setIsInCustomLists(isInLists);
    } catch (error) {
      console.error('Error verificando listas personalizadas:', error);
      setIsInCustomLists(false);
    }
  };

  const loadAlbumDetails = async () => {
    try {
      setLoading(true);
      
      // Asegurarse de que item.tracks sea un array
      const tracks = Array.isArray(item.tracks) ? item.tracks : [];
      
      // Verificar si ya tenemos los detalles del álbum
      if (tracks.length > 0) {
        setAlbumDetails({
          ...item,
          tracks: tracks
        });
      } else {
        // Si no hay pistas, asignar pistas de ejemplo
        setAlbumDetails({
          ...item,
          tracks: DUMMY_TRACKS
        });
      }
      
      setLoading(false);
    } catch (error) {
      console.error('Error cargando detalles del álbum:', error);
      setLoading(false);
    }
  };

  const checkMusicStatus = async () => {
    // Determinar el ID correcto para buscar en Firestore
    let musicId = item.id;
    
    // Si el ID tiene formato fb-userid-realid (viene de actividad de amigo)
    // necesitamos extraer el ID real para buscar en Firestore
    if (typeof musicId === 'string' && musicId.startsWith('fb-')) {
      const parts = musicId.split('-');
      if (parts.length >= 3) {
        musicId = parts.slice(2).join('-');
        console.log('ID extraído de actividad para buscar:', musicId, 'Original:', item.id);
      }
    }
    
    // Si no hay musicId, usar music_id como fallback
    if (!musicId && item.music_id) {
      musicId = item.music_id;
    }
    
    console.log('Cargando estado para música con ID:', musicId);
    
    // Si el item viene de actividad de amigo y le faltan datos importantes, cargar desde API
    if (typeof item.id === 'string' && item.id.startsWith('fb-') &&
        (!item.artist || !item.release_date || !item.tracks || item.tracks.length === 0)) {
      console.log('Item de actividad incompleto, cargando datos desde API...');
      try {
        const completeAlbumDetails = await getAlbumDetails(musicId);
        if (completeAlbumDetails) {
          console.log('Datos completos obtenidos de API:', completeAlbumDetails);
          // Combinar datos existentes con los completos de la API
          const updatedItem = {
            ...item,
            ...completeAlbumDetails,
            id: item.id // Mantener el ID original para preservar la referencia de actividad
          };
          setItem(updatedItem);
        } else {
          console.log('No se pudieron obtener datos completos del álbum desde la API');
        }
      } catch (error) {
        console.error('Error cargando datos completos del álbum:', error);
      }
    }
    
    const savedStatus = await getItemStatus('music', musicId);
    if (savedStatus) {
      console.log('Estado encontrado:', savedStatus);
      setStatus(savedStatus.status);
      if (savedStatus.userRating) {
        setUserRating(savedStatus.userRating);
        setShowRating(true);
      }
    } else {
      console.log('No se encontró estado previo para esta música con ID:', musicId);
    }
  };

  const handleStatusChange = async (newStatus) => {
    try {
      // Determinar el ID correcto para guardar en Firestore
      let musicId = item.id;
      
      // Si el ID tiene formato fb-userid-realid (viene de actividad de amigo)
      // necesitamos extraer el ID real para guardar en Firestore
      if (typeof musicId === 'string' && musicId.startsWith('fb-')) {
        const parts = musicId.split('-');
        if (parts.length >= 3) {
          musicId = parts.slice(2).join('-');
          console.log('ID extraído de actividad para guardar:', musicId, 'Original:', item.id);
        }
      }
      
      // Si no hay musicId, usar music_id como fallback
      if (!musicId && item.music_id) {
        musicId = item.music_id;
      }
      
      // Crear copia del item con ID correcto para guardar
      const itemToSave = {
        ...item,
        id: musicId,
        type: 'music',
        media_type: 'music'
      };
      
      console.log(`Guardando música: ${musicId} - Estado: ${newStatus}`);
      
      // Si el estado actual es igual al nuevo, quitar el estado
      if (status === newStatus) {
        await saveItem('music', itemToSave, null);
        setStatus(null);
        setUserRating(null);
        setShowRating(false);
        return;
      }
      
      // Mostrar rating solo para música escuchada
      if (newStatus === ITEM_STATUS.MUSIC.LISTENED) {
        await saveItem('music', itemToSave, newStatus);
        setStatus(newStatus);
        setShowRating(true);
        return;
      }

      // Para Listening y Wishlist - No mostrar rating
      await saveItem('music', itemToSave, newStatus);
      setStatus(newStatus);
      setShowRating(false);
      setUserRating(null);
    } catch (error) {
      console.error('Error:', error);
      Alert.alert(
        'Error', 
        'No se pudo guardar el estado de la música. Por favor, inténtalo de nuevo.'
      );
    }
  };

  const handleRating = async (rating) => {
    try {
      // Determinar el ID correcto para guardar en Firestore
      let musicId = item.id;
      
      // Si el ID tiene formato fb-userid-realid (viene de actividad de amigo)
      // necesitamos extraer el ID real para guardar en Firestore
      if (typeof musicId === 'string' && musicId.startsWith('fb-')) {
        const parts = musicId.split('-');
        if (parts.length >= 3) {
          musicId = parts.slice(2).join('-');
          console.log('ID extraído de actividad para rating:', musicId, 'Original:', item.id);
        }
      }
      
      // Si no hay musicId, usar music_id como fallback
      if (!musicId && item.music_id) {
        musicId = item.music_id;
      }
      
      // Crear copia del item con ID correcto para guardar
      const itemToSave = {
        ...item,
        id: musicId,
        type: 'music',
        media_type: 'music'
      };
      
      console.log(`Guardando rating para música: ${musicId} - Rating: ${rating}`);
      
      await saveItem('music', itemToSave, ITEM_STATUS.MUSIC.LISTENED, rating);
      setUserRating(rating);
    } catch (error) {
      console.error('Error:', error);
      Alert.alert(
        'Error', 
        'No se pudo guardar la puntuación. Por favor, inténtalo de nuevo.'
      );
    }
  };

  const handleShare = async () => {
    try {
      const message = `¡Mira este álbum: ${item.name} de ${item.artist}!`;
      const url = item.external_urls?.spotify || '';
      
      await Share.share({
        message: url ? `${message} ${url}` : message,
        title: item.name
      });
    } catch (error) {
      console.error('Error sharing:', error);
    }
  };

  const handleOpenSpotify = () => {
    const spotifyUrl = item.external_urls?.spotify || `https://open.spotify.com/search/${encodeURIComponent(item.name + ' ' + item.artist)}`;
    Linking.openURL(spotifyUrl).catch(err => {
      console.error('Error opening Spotify:', err);
      Alert.alert('Error', 'No se pudo abrir Spotify');
    });
  };

  const playPreview = (track) => {
    // Simulamos un cambio en el estado de reproducción
      if (currentTrack && currentTrack.id === track.id) {
        setCurrentTrack(null);
    } else {
    if (track.preview_url) {
        setCurrentTrack(track);
        // Mostrar un mensaje indicando que se necesita expo-av
        Alert.alert(
          'Previsualización', 
          'La función de previsualización de audio requiere configuración adicional. Por favor, use la app de Spotify para escuchar el álbum completo.',
          [
            { text: 'Entendido' }
          ]
        );
    } else {
      Alert.alert('Vista previa no disponible', 'Esta canción no tiene vista previa disponible');
      }
    }
  };

  const renderStatusButtons = () => {
    return (
      <View style={styles.statusButtonsContainer}>
        <TouchableOpacity 
          style={[
            styles.statusButton, 
            status === ITEM_STATUS.MUSIC.WATCHLIST && styles.activeStatusButton
          ]}
          onPress={() => handleStatusChange(
            status === ITEM_STATUS.MUSIC.WATCHLIST ? null : ITEM_STATUS.MUSIC.WATCHLIST
          )}
        >
          <MaterialIcons 
            name="bookmark" 
            size={24} 
            color={status === ITEM_STATUS.MUSIC.WATCHLIST ? "#FFD700" : "#fff"} 
          />
          <Text style={styles.statusButtonText}>{t('status.watchlist')}</Text>
        </TouchableOpacity>
        
        <TouchableOpacity 
          style={[
            styles.statusButton, 
            status === ITEM_STATUS.MUSIC.LISTENING && styles.activeStatusButton
          ]}
          onPress={() => handleStatusChange(
            status === ITEM_STATUS.MUSIC.LISTENING ? null : ITEM_STATUS.MUSIC.LISTENING
          )}
        >
          <MaterialIcons 
            name="headset" 
            size={24} 
            color={status === ITEM_STATUS.MUSIC.LISTENING ? "#2196F3" : "#fff"} 
          />
          <Text style={styles.statusButtonText}>{t('status.listening')}</Text>
        </TouchableOpacity>
        
        <TouchableOpacity 
          style={[
            styles.statusButton, 
            status === ITEM_STATUS.MUSIC.LISTENED && styles.activeStatusButton
          ]}
          onPress={() => handleStatusChange(
            status === ITEM_STATUS.MUSIC.LISTENED ? null : ITEM_STATUS.MUSIC.LISTENED
          )}
        >
          <MaterialIcons 
            name="check-circle" 
            size={24} 
            color={status === ITEM_STATUS.MUSIC.LISTENED ? "#4CAF50" : "#fff"} 
          />
          <Text style={styles.statusButtonText}>{t('status.listened')}</Text>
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
    );
  };

  const renderTrackItem = ({ item: track }) => (
    <TouchableOpacity 
      style={styles.trackItem}
      onPress={() => playPreview(track)}
    >
      <View style={styles.trackNumberContainer}>
        <Text style={styles.trackNumber}>{track.track_number || "-"}</Text>
      </View>
      <View style={styles.trackInfo}>
        <Text style={styles.trackName}>{track.name || track.title || t('details.trackNoName')}</Text>
        <Text style={styles.trackDuration}>{formatDuration(track.duration_ms)}</Text>
      </View>
      {currentTrack && currentTrack.id === track.id ? (
        <MaterialIcons 
          name="pause-circle-filled" 
          size={24} 
          color="#1DB954" 
        />
      ) : (
        <MaterialIcons name="play-circle-outline" size={24} color="#888" />
      )}
    </TouchableOpacity>
  );

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#1DB954" />
        <Text style={styles.loadingText}>{t('common.loading')}</Text>
      </View>
    );
  }

  // Asegurarse de que tracks siempre sea un array
  const tracks = albumDetails?.tracks || [];

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView>
      <View style={styles.header}>
        <Image 
          source={{ uri: item.background_image || DEFAULT_MUSIC_IMAGE }} 
          style={styles.coverImage} 
          resizeMode="cover"
        />
        <View style={styles.overlay}>
          <Text style={styles.title}>{item.name}</Text>
          <Text style={styles.artist}>{item.artist}</Text>
          {item.release_date && (
            <Text style={styles.releaseDate}>
              {new Date(item.release_date).getFullYear()}
            </Text>
          )}
        </View>
      </View>
      
      {renderStatusButtons()}
      
      {showRating && (
        <View style={styles.ratingSection}>
          <Text style={styles.ratingTitle}>{t('details.yourRating')}</Text>
          <StarRating 
            rating={userRating} 
            onRate={handleRating}
          />
        </View>
      )}
      
        {/* Sección de información adicional del álbum */}
        <View style={styles.infoSection}>
          {item.album_type && (
            <View style={styles.infoItem}>
              <MaterialIcons name="album" size={18} color="#888" />
              <Text style={styles.infoText}>
                {t('details.albumType') || 'Tipo'}: {item.album_type.charAt(0).toUpperCase() + item.album_type.slice(1)}
              </Text>
            </View>
          )}
          {item.release_date && (
            <View style={styles.infoItem}>
              <MaterialIcons name="event" size={18} color="#888" />
              <Text style={styles.infoText}>
                {t('details.releaseInfo')}: {new Date(item.release_date).toLocaleDateString()}
              </Text>
            </View>
          )}
          <View style={styles.infoItem}>
            <MaterialIcons name="queue-music" size={18} color="#888" />
            <Text style={styles.infoText}>
              {tracks.length} {t('details.tracksCount')}
            </Text>
          </View>
        </View>
        
        {/* Sección de canciones del álbum */}
        <View style={styles.tracksSection}>
          <Text style={styles.sectionTitle}>{t('details.tracklistTitle')}</Text>
          {tracks.map((track, index) => (
            <TouchableOpacity 
              key={track.id || `track-${index}`}
              style={styles.trackItem}
              onPress={() => playPreview(track)}
            >
              <View style={styles.trackNumberContainer}>
                <Text style={styles.trackNumber}>{track.track_number || index + 1}</Text>
              </View>
              <View style={styles.trackInfo}>
                <Text style={styles.trackName}>{track.name || track.title || t('details.trackNoName')}</Text>
                <Text style={styles.trackDuration}>{formatDuration(track.duration_ms || 0)}</Text>
              </View>
              {currentTrack && currentTrack.id === track.id ? (
                <MaterialIcons 
                  name="pause-circle-filled" 
                  size={24} 
                  color="#1DB954" 
                />
              ) : (
                <MaterialIcons name="play-circle-outline" size={24} color="#888" />
              )}
            </TouchableOpacity>
          ))}
        </View>
      
      <TouchableOpacity 
        style={styles.spotifyButton}
        onPress={handleOpenSpotify}
      >
        <MaterialIcons name="music-note" size={24} color="#FFFFFF" />
        <Text style={styles.spotifyButtonText}>{t('details.openInSpotify')}</Text>
      </TouchableOpacity>
      
        <TouchableOpacity 
          style={styles.shareButton}
          onPress={handleShare}
        >
          <MaterialIcons name="share" size={24} color="#FFFFFF" />
          <Text style={styles.shareButtonText}>{t('details.share')}</Text>
        </TouchableOpacity>

        {/* Modal para añadir a listas personalizadas */}
        <AddToCustomListsModal
          visible={showAddToListsModal}
          onClose={() => {
            setShowAddToListsModal(false);
            checkIfInCustomLists(); // Recargar estado después de cerrar modal
          }}
          item={item}
          itemType="music"
        />
    </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#000',
  },
  loadingText: {
    color: '#fff',
    marginTop: 16,
    fontSize: 16,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#000',
    padding: 20,
  },
  errorText: {
    color: '#fff',
    marginTop: 16,
    fontSize: 16,
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 20,
    backgroundColor: '#E50914',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 5,
  },
  retryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  header: {
    position: 'relative',
  },
  coverImage: {
    width: '100%',
    height: 300,
  },
  overlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(0,0,0,0.7)',
    padding: 16,
  },
  title: {
    color: 'white',
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  artist: {
    color: '#ccc',
    fontSize: 18,
    marginBottom: 8,
  },
  releaseDate: {
    color: '#888',
    fontSize: 16,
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
    marginVertical: 8,
    alignItems: 'center',
    paddingVertical: 12,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#333',
  },
  ratingTitle: {
    color: '#999',
    fontSize: 14,
    marginBottom: 8,
  },
  infoSection: {
    padding: 16,
    backgroundColor: '#111',
    marginTop: 8,
    marginHorizontal: 12,
    borderRadius: 8,
  },
  infoItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  infoText: {
    color: '#ddd',
    fontSize: 14,
    marginLeft: 8,
  },
  tracksSection: {
    padding: 16,
    backgroundColor: '#111',
    marginTop: 16,
    marginHorizontal: 12,
    borderRadius: 8,
  },
  sectionTitle: {
    color: 'white',
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 16,
  },
  trackItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  trackNumberContainer: {
    width: 30,
    alignItems: 'center',
  },
  trackNumber: {
    color: '#888',
    fontSize: 14,
  },
  trackInfo: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginLeft: 8,
    marginRight: 8,
  },
  trackName: {
    color: 'white',
    fontSize: 14,
    flex: 1,
    marginRight: 8,
  },
  trackDuration: {
    color: '#888',
    fontSize: 14,
  },
  noTracksContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
    backgroundColor: '#111',
    marginTop: 16,
    marginHorizontal: 12,
    borderRadius: 8,
  },
  noTracksText: {
    color: '#666',
    fontSize: 16,
    marginTop: 12,
  },
  spotifyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1DB954',
    paddingVertical: 14,
    borderRadius: 8,
    marginTop: 20,
    marginHorizontal: 12,
  },
  spotifyButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    marginLeft: 8,
  },
  shareButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#333',
    paddingVertical: 14,
    borderRadius: 8,
    marginTop: 12,
    marginHorizontal: 12,
    marginBottom: 20,
  },
  shareButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    marginLeft: 8,
  },
});

export default MusicDetailsScreen; 