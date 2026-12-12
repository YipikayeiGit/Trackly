import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Image, TouchableOpacity, ScrollView, ActivityIndicator, Modal, Linking, Alert, FlatList, Animated, Dimensions } from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MaterialIcons } from '@expo/vector-icons';
import StarRating from '../components/StarRating';
import AmazonRentalCard from '../components/AmazonRentalCard';
import AddToCustomListsModal, { isItemInCustomLists } from '../components/AddToCustomListsModal';
import { saveItem, getItemStatus, ITEM_STATUS } from '../services/storageService';
import ItemSocialBlock from '../components/social/ItemSocialBlock';
import { getTVSeasons, getTVProviders, getTVDetails, getPersonCredits, getActorDetails } from '../api/tmdbApi';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useTranslation } from '../i18n/useTranslation';

const ActionButton = ({ icon, label, active, onPress }) => {
  const getIconColor = () => {
    if (!active) return '#666';
    switch (label) {
      case 'Watchlist':
      case 'Lista':
        return '#FFD700';
      case 'Viendo':
      case 'Watching':
        return '#2196F3';
      case 'Visto':
      case 'Watched':
        return '#4CAF50';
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
    </TouchableOpacity>
  );
};

const InfoRow = ({ label, value }) => (
  <View style={styles.infoRow}>
    <Text style={styles.infoLabel}>{`${label || ''}`}</Text>
    <Text style={styles.infoValue}>{`${value || ''}`}</Text>
  </View>
);

const SeasonAccordion = ({ season, episodes, watchedEpisodes, onEpisodeToggle, onSeasonToggle, t }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const allEpisodesWatched = episodes?.every(ep => watchedEpisodes.includes(ep.id));

  const handleSeasonToggle = () => {
    const seasonEpisodeIds = episodes.map(ep => ep.id);
    onSeasonToggle(seasonEpisodeIds, !allEpisodesWatched);
  };

  return (
    <View style={styles.seasonContainer}>
      <TouchableOpacity 
        style={styles.seasonHeader} 
        onPress={() => setIsExpanded(!isExpanded)}
      >
        <View style={styles.seasonTitleContainer}>
          <MaterialIcons 
            name={isExpanded ? 'keyboard-arrow-down' : 'keyboard-arrow-right'} 
            size={24} 
            color="#666" 
          />
          <Text style={styles.seasonTitle}>
            {t('details.season')} {season.season_number}
          </Text>
        </View>
        <TouchableOpacity onPress={handleSeasonToggle}>
          <MaterialIcons 
            name="check-circle" 
            size={20} 
            color={allEpisodesWatched ? '#4CAF50' : '#666'} 
          />
        </TouchableOpacity>
      </TouchableOpacity>

      {isExpanded && (
        <View style={styles.episodesList}>
          {episodes?.map(episode => (
            <TouchableOpacity 
              key={episode.id}
              style={styles.episodeItem}
              onPress={() => onEpisodeToggle(episode.id)}
            >
              <View style={styles.episodeInfo}>
                <Text style={styles.episodeNumber}>{episode.episode_number}.</Text>
                <Text style={styles.episodeTitle}>{episode.name}</Text>
              </View>
              <MaterialIcons 
                name="check-circle" 
                size={20} 
                color={watchedEpisodes.includes(episode.id) ? '#4CAF50' : '#666'} 
              />
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );
};

const TVDetailsScreen = () => {
  const { t, i18n } = useTranslation();
  const route = useRoute();
  const navigation = useNavigation();
  const { item: originalItem } = route.params;
  const [item, setItem] = useState(originalItem);
  const [status, setStatus] = useState(null);
  const [showFullDescription, setShowFullDescription] = useState(false);
  const [showRating, setShowRating] = useState(false);
  const [userRating, setUserRating] = useState(0);
  const [isRatingModalVisible, setIsRatingModalVisible] = useState(false);
  const [seasons, setSeasons] = useState([]);
  const [watchedEpisodes, setWatchedEpisodes] = useState([]);
  const [episodesLoading, setEpisodesLoading] = useState(true);
  const [providers, setProviders] = useState([]);
  
  // Nuevos estados para actores y creadores
  const [cast, setCast] = useState([]);
  const [tvDetails, setTVDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedActor, setSelectedActor] = useState(null);
  const [actorMovies, setActorMovies] = useState([]);
  const [actorMoviesStatus, setActorMoviesStatus] = useState([]);
  const [loadingMovies, setLoadingMovies] = useState(false);
  const [showActorMovies, setShowActorMovies] = useState(false);
  const slideAnim = useState(new Animated.Value(Dimensions.get('window').height))[0];
  
  // Estado para el modal de listas personalizadas
  const [showAddToListsModal, setShowAddToListsModal] = useState(false);
  const [isInCustomLists, setIsInCustomLists] = useState(false);

  useEffect(() => {
    loadItemStatus();
    loadSeasons();
    loadProviders();
    checkIfInCustomLists();
    loadTVDetails();
    
    // Guardar el tipo actual al entrar en detalles
    AsyncStorage.setItem('myLists_lastSelectedType', 'tv');
    
    // Configurar opciones de navegación básicas
    navigation.setOptions({
      headerBackPress: () => {
        // Asegurar que se guarde el tipo al presionar el botón de volver
        AsyncStorage.setItem('myLists_lastSelectedType', 'tv')
          .then(() => navigation.goBack())
          .catch(err => {
            console.error('Error guardando tipo:', err);
            navigation.goBack();
          });
        return true; // Evita el comportamiento por defecto
      },
      gestureEnabled: false // Deshabilitar el gesto de deslizar para cerrar
    });
    
    return () => {
      // Limpiar al desmontar
    };
  }, []);

  // UseEffect separado para configurar el título dinámico
  useEffect(() => {
    navigation.setOptions({
      title: t('details.tvDetails')
    });
  }, [i18n.language]); // Usar i18n.language que es reactivo

  const loadItemStatus = async () => {
    // Determinar el ID correcto para buscar en Firestore
    let tvId = item.id;
    
    // Si el ID tiene formato fb-userid-realid (viene de actividad de amigo)
    // necesitamos extraer el ID real para buscar en Firestore
    if (typeof tvId === 'string' && tvId.startsWith('fb-')) {
      const parts = tvId.split('-');
      if (parts.length >= 3) {
        tvId = parts.slice(2).join('-');
        console.log('ID extraído de actividad para buscar:', tvId, 'Original:', item.id);
      }
    }
    
    // Si no hay tvId, usar tmdb_id como fallback
    if (!tvId && item.tmdb_id) {
      tvId = item.tmdb_id;
    }

    // PRIMERO: Si el item viene de actividad y no tiene datos completos, cargar desde API
    let currentItem = item;
    if (typeof item.id === 'string' && item.id.startsWith('fb-') && 
        (!item.overview && !item.description || !item.first_air_date || !item.vote_average)) {
      console.log('Item de actividad sin datos completos, cargando desde API...');
      try {
        const details = await getTVDetails(tvId);
        if (details) {
          console.log('Datos completos cargados desde API');
          // Combinar datos de la API con el item actual
          currentItem = {
            ...item,
            ...details,
            id: item.id // Mantener el ID original para las funciones
          };
          setItem(currentItem);
        }
      } catch (error) {
        console.error('Error cargando detalles desde API:', error);
      }
    }
    
    // SEGUNDO: Cargar el estado guardado (solo estado del usuario, no contenido)
    console.log('Cargando estado para serie con ID:', tvId);
    const savedStatus = await getItemStatus('tv', tvId);
    if (savedStatus) {
      console.log('Estado encontrado:', savedStatus);
      setStatus(savedStatus.status);
      setWatchedEpisodes(savedStatus.watchedEpisodes || []);
      if (savedStatus.userRating) {
        setUserRating(savedStatus.userRating);
      }
      
      // Mostrar rating si está en "Viendo" o "Visto"
      if (savedStatus.status === ITEM_STATUS.TV.WATCHING || savedStatus.status === ITEM_STATUS.TV.WATCHED) {
        setShowRating(true);
      }
      
      // NO sobrescribir datos de contenido para permitir que la API use el idioma correcto
      // Solo usar datos guardados si el item actual no tiene datos básicos
      if (!currentItem.overview && !currentItem.description && savedStatus.item) {
        console.log('Item actual sin descripción, usando datos guardados como fallback');
        setItem(savedStatus.item);
      }
    } else {
      console.log('No se encontró estado previo para esta serie con ID:', tvId);
    }
  };

  const loadSeasons = async () => {
    try {
      setEpisodesLoading(true);
      
      // Determinar el ID correcto para la API
      let tvId = item.id;
      
      // Si el ID tiene formato fb-userid-realid (viene de actividad de amigo)
      // necesitamos extraer el ID real para la API
      if (typeof tvId === 'string' && tvId.startsWith('fb-')) {
        const parts = tvId.split('-');
        if (parts.length >= 3) {
          tvId = parts.slice(2).join('-');
          console.log('ID extraído de actividad para temporadas:', tvId, 'Original:', item.id);
        }
      }
      
      // Si no hay tvId, usar tmdb_id como fallback
      if (!tvId && item.tmdb_id) {
        tvId = item.tmdb_id;
      }
      
      console.log('Cargando temporadas para serie con ID:', tvId);
      const seasonsData = await getTVSeasons(tvId);
      setSeasons(seasonsData);
      
      // Ya no necesitamos cargar los episodios vistos aquí
      // porque lo hacemos en loadItemStatus
    } catch (error) {
      console.error('Error loading seasons:', error);
    } finally {
      setEpisodesLoading(false);
    }
  };

  // Verificar si el elemento está en alguna lista personalizada
  const checkIfInCustomLists = async () => {
    const tvId = typeof item.id === 'string' && item.id.startsWith('fb-') 
      ? item.id.split('-').slice(2).join('-')
      : item.id || item.tmdb_id;
    
    const isInLists = await isItemInCustomLists(tvId, 'tv');
    setIsInCustomLists(isInLists);
  };

  const loadProviders = async () => {
    try {
      // Determinar el ID correcto para la API
      let tvId = item.id;
      
      // Si el ID tiene formato fb-userid-realid (viene de actividad de amigo)
      // necesitamos extraer el ID real para la API
      if (typeof tvId === 'string' && tvId.startsWith('fb-')) {
        const parts = tvId.split('-');
        if (parts.length >= 3) {
          tvId = parts.slice(2).join('-');
          console.log('ID extraído de actividad para proveedores TV:', tvId, 'Original:', item.id);
        }
      }
      
      // Si no hay tvId, usar tmdb_id como fallback
      if (!tvId && item.tmdb_id) {
        tvId = item.tmdb_id;
      }
      
      console.log('Cargando proveedores para serie con ID:', tvId);
      const tvProviders = await getTVProviders(tvId);
      setProviders(tvProviders);
    } catch (error) {
      console.error('Error loading providers:', error);
    }
  };

  const loadTVDetails = async () => {
    try {
      setLoading(true);
      
      // Determinar el ID correcto para la API
      let tvId = item.id;
      
      // Si el ID tiene formato fb-userid-realid (viene de actividad de amigo)
      // necesitamos extraer el ID real para la API
      if (typeof tvId === 'string' && tvId.startsWith('fb-')) {
        const parts = tvId.split('-');
        if (parts.length >= 3) {
          tvId = parts.slice(2).join('-');
          console.log('ID extraído de actividad para API TV:', tvId, 'Original:', item.id);
        }
      }
      
      // Si no hay tvId, usar tmdb_id como fallback
      if (!tvId && item.tmdb_id) {
        tvId = item.tmdb_id;
      }
      
      console.log('Cargando detalles de serie con ID:', tvId);
      const details = await getTVDetails(tvId);
      
      console.log(`Detalles cargados para: ${item.name}`);
      
      setTVDetails(details);
      
      // Extraer el reparto y creadores
      if (details && details.credits && details.credits.cast) {
        // Primero añadimos los creadores si existen
        const creators = details.created_by || [];
        const creatorsWithType = creators.map((creator, index) => ({
          ...creator,
          profile_path: creator.profile_path,
          character: 'Creador',
          isCreator: true,
          personType: 'creator',
          uniqueIndex: `creator-${index}`
        }));

        // Luego añadimos los actores
        const actorsWithType = details.credits.cast.slice(0, 15).map((actor, index) => ({
          ...actor,
          personType: 'actor',
          uniqueIndex: `actor-${index}`
        }));

        // Combinamos creadores y actores
        setCast([...creatorsWithType, ...actorsWithType]);
      } else {
        console.warn('No se encontraron datos del reparto en la respuesta de la API');
      }
    } catch (error) {
      console.error('Error al cargar detalles de la serie:', error);
    } finally {
      setLoading(false);
    }
  };

  // Función para cargar la filmografía completa de una persona
  const loadPersonCredits = async (personId, actorData) => {
    try {
      setLoadingMovies(true);
      
      const currentSelectedActor = actorData || selectedActor;
      
      console.log(`Cargando créditos para: ${currentSelectedActor?.name} (${currentSelectedActor?.personType})`);
      
      // Obtener detalles de la persona para saber su género
      let personDetails = null;
      try {
        personDetails = await getActorDetails(personId);
      } catch (error) {
        console.error('Error al obtener detalles de la persona:', error);
      }
      
      const creditsData = await getPersonCredits(personId);
      console.log(`Créditos cargados: ${creditsData.results.length} películas/series`);
      
      const creditsWithUniqueIndex = creditsData.results.map((credit, index) => ({
        ...credit,
        uniqueIndex: `film-${index}`,
        personGender: personDetails?.gender || 0
      }));
      
      const sortedCredits = sortCreditsBySelectedRole(creditsWithUniqueIndex, currentSelectedActor);
      
      setActorMovies(sortedCredits);
      
      // Cargar el estado de todas las películas y series
      const statusPromises = sortedCredits.map(async (credit) => {
        try {
          const mediaType = credit.media_type === 'movie' ? 'movie' : 'tv';
          const status = await getItemStatus(mediaType, credit.id);
          return {
            id: credit.id,
            status: status?.status || null
          };
        } catch (error) {
          console.error(`Error al cargar estado de ${credit.media_type} ${credit.id}:`, error);
          return { id: credit.id, status: null };
        }
      });
      
      const moviesStatus = await Promise.all(statusPromises);
      setActorMoviesStatus(moviesStatus);
      
    } catch (error) {
      console.error('Error al cargar los créditos:', error);
      setActorMovies([]);
      setActorMoviesStatus([]);
    } finally {
      setLoadingMovies(false);
    }
  };

  // Función para ordenar los créditos según el rol seleccionado
  const sortCreditsBySelectedRole = (credits, selectedPerson) => {
    if (!selectedPerson) {
      return [...credits].sort((a, b) => (b.rating || 0) - (a.rating || 0));
    }
    
    return [...credits].sort((a, b) => (b.rating || 0) - (a.rating || 0));
  };

  // Función para formatear los roles
  const formatRoles = (credit, selectedActor) => {
    const rolesMap = new Map();
    const isWoman = credit.personGender === 1;
    
    if (credit.roles && Array.isArray(credit.roles)) {
      const actorRole = credit.roles.find(role => role.type === 'actor');
      if (actorRole) {
        rolesMap.set('Actor', `${isWoman ? 'Actriz' : 'Actor'} - ${actorRole.character || 'Sin personaje'}`);
      }
      
      credit.roles.forEach(role => {
        if (role.type === 'crew') {
          if (role.job === 'Creator' && !rolesMap.has('Creator')) {
            rolesMap.set('Creator', 'Creador');
          } else if (role.job && !rolesMap.has(role.job)) {
            rolesMap.set(role.job, role.job);
          }
        }
      });
    }
    
    const result = [];
    
    if (rolesMap.has('Actor')) {
      result.push(rolesMap.get('Actor'));
      rolesMap.delete('Actor');
    }
    
    rolesMap.forEach(value => {
      result.push(value);
    });
    
    return result.join(', ');
  };

  // Función para mostrar la ventana flotante
  const showActorFilmography = (actor) => {
    console.log(`Iniciando carga de filmografía para: ${actor.name} (${actor.personType})`);
    setSelectedActor(actor);
    loadPersonCredits(actor.id, actor);
    setShowActorMovies(true);
    Animated.timing(slideAnim, {
      toValue: 0,
      duration: 300,
      useNativeDriver: true,
    }).start();
  };

  // Función para ocultar la ventana flotante
  const hideActorFilmography = () => {
    Animated.timing(slideAnim, {
      toValue: Dimensions.get('window').height,
      duration: 300,
      useNativeDriver: true,
    }).start(() => {
      setShowActorMovies(false);
      setSelectedActor(null);
    });
  };

  // Función para truncar la descripción
  const getTruncatedDescription = (text, maxLength = 150) => {
    if (!text) return t('details.noDescription');
    if (text.length <= maxLength) return text;
    
    const truncated = text.substring(0, maxLength);
    const lastPeriod = truncated.lastIndexOf('.');
    
    if (lastPeriod > 0) {
      return text.substring(0, lastPeriod + 1);
    }
    
    return truncated + '...';
  };

  // Mapeo de géneros
  const genreMapping = {
    28: 'Acción',
    12: 'Aventura',
    16: 'Animación',
    35: 'Comedia',
    80: 'Crimen',
    99: 'Documental',
    18: 'Drama',
    10751: 'Familiar',
    14: 'Fantasía',
    36: 'Historia',
    27: 'Terror',
    10402: 'Música',
    9648: 'Misterio',
    10749: 'Romance',
    878: 'Ciencia Ficción',
    53: 'Suspenso',
    10752: 'Guerra',
    37: 'Western',
    // Géneros específicos de series
    10762: 'Infantil',
    10763: 'Noticias',
    10764: 'Reality',
    10766: 'Telenovela'
  };

  // Función para renderizar los géneros
  const renderGenres = (genres) => {
    if (!genres || !Array.isArray(genres)) return 'Desconocido';
    return genres.map(genreId => genreMapping[genreId] || 'Desconocido').join(', ');
  };

  // Función para abrir enlaces de proveedores
  const openProviderLink = async (url, providerName) => {
    try {
      // Verificar si la URL es válida
      const canOpen = await Linking.canOpenURL(url);
      
      if (canOpen) {
        await Linking.openURL(url);
      } else {
        Alert.alert(
          "No se puede abrir el enlace",
          `No se puede abrir ${providerName} en este momento.`,
          [{ text: "OK" }]
        );
      }
    } catch (error) {
      console.error('Error al abrir el enlace:', error);
      Alert.alert(
        "Error",
        "No se pudo abrir el enlace. Inténtalo de nuevo más tarde.",
        [{ text: "OK" }]
      );
    }
  };

  // Función para obtener todos los IDs de episodios
  const getAllEpisodes = () => {
    if (!seasons || !Array.isArray(seasons) || seasons.length === 0) {
      console.log('No hay temporadas disponibles para obtener episodios');
      return [];
    }
    
    try {
      // Extraer todos los IDs de episodios de todas las temporadas
      const allEpisodeIds = [];
      
      for (const season of seasons) {
        // Verificar que la temporada tenga episodios
        if (season && season.episodes && Array.isArray(season.episodes)) {
          for (const episode of season.episodes) {
            // Solo agregar IDs válidos
            if (episode && episode.id) {
              allEpisodeIds.push(episode.id);
            }
          }
        }
      }
      
      console.log(`Encontrados ${allEpisodeIds.length} episodios en total`);
      return allEpisodeIds;
    } catch (error) {
      console.error('Error obteniendo todos los episodios:', error);
      return [];
    }
  };

  // Función para manejar cambios de estado
  const handleStatusChange = async (newStatus) => {
    try {
      // Determinar el ID correcto para guardar en Firestore
      let tvId = item.id;
      
      // Si el ID tiene formato fb-userid-realid (viene de actividad de amigo)
      // necesitamos extraer el ID real para guardar en Firestore
      if (typeof tvId === 'string' && tvId.startsWith('fb-')) {
        const parts = tvId.split('-');
        if (parts.length >= 3) {
          tvId = parts.slice(2).join('-');
          console.log('ID extraído de actividad para guardar:', tvId, 'Original:', item.id);
        }
      }
      
      // Si no hay tvId, usar tmdb_id como fallback
      if (!tvId && item.tmdb_id) {
        tvId = item.tmdb_id;
      }
      
      // Crear copia del item con ID correcto para guardar
      const itemToSave = {
        ...item,
        id: tvId,
        type: 'tv',
        media_type: 'tv'
      };
      
      console.log(`Guardando serie: ${tvId} - Estado: ${newStatus}`);
      
      if (status === newStatus) {
        await saveItem('tv', itemToSave, null, null, []);
        setStatus(null);
        setWatchedEpisodes([]);
        setUserRating(null);
        setShowRating(false);
        return;
      }

      // Verificar si es posible obtener todos los episodios
      let episodesToSave = watchedEpisodes;
      
      if (newStatus === ITEM_STATUS.TV.WATCHED) {
        try {
          // Intentar obtener todos los episodios, pero manejar el caso en que no estén disponibles
          if (seasons && seasons.length > 0) {
            episodesToSave = getAllEpisodes();
            console.log(`Obtenidos ${episodesToSave.length} episodios para marcar como vistos`);
          } else {
            console.log('No hay temporadas cargadas, manteniendo los episodios actuales');
          }
        } catch (episodeError) {
          console.error('Error obteniendo episodios:', episodeError);
          // Si hay un error, mantener los episodios actuales
        }
      }

      await saveItem('tv', itemToSave, newStatus, userRating, episodesToSave);
      setStatus(newStatus);
      
      if (newStatus === ITEM_STATUS.TV.WATCHED) {
        try {
          // Solo actualizar watchedEpisodes si hay temporadas cargadas
          if (seasons && seasons.length > 0) {
            const allEpisodes = getAllEpisodes();
            setWatchedEpisodes(allEpisodes);
          }
        } catch (episodeError) {
          console.error('Error actualizando episodios vistos:', episodeError);
        }
        
        if (!userRating) {
          setShowRating(true);
        }
      }
      
      // Mostrar rating también cuando se selecciona "Viendo"
      if (newStatus === ITEM_STATUS.TV.WATCHING) {
        setShowRating(true);
      }
    } catch (error) {
      console.error('Error:', error);
      Alert.alert(
        t('common.error'), 
        t('details.saveTVStatusError')
      );
    }
  };

  // Función para manejar la puntuación
  const handleRating = async (rating) => {
    try {
      // Determinar el ID correcto para guardar en Firestore
      let tvId = item.id;
      
      // Si el ID tiene formato fb-userid-realid (viene de actividad de amigo)
      // necesitamos extraer el ID real para guardar en Firestore
      if (typeof tvId === 'string' && tvId.startsWith('fb-')) {
        const parts = tvId.split('-');
        if (parts.length >= 3) {
          tvId = parts.slice(2).join('-');
          console.log('ID extraído de actividad para rating TV:', tvId, 'Original:', item.id);
        }
      }
      
      // Si no hay tvId, usar tmdb_id como fallback
      if (!tvId && item.tmdb_id) {
        tvId = item.tmdb_id;
      }
      
      // Crear copia del item con ID correcto para guardar
      const itemToSave = {
        ...item,
        id: tvId,
        type: 'tv',
        media_type: 'tv'
      };
      
      console.log(`Guardando rating para serie: ${tvId} - Rating: ${rating}`);
      
      // Asignar la puntuación si está en "Viendo" o "Visto"
      if (status === ITEM_STATUS.TV.WATCHING || status === ITEM_STATUS.TV.WATCHED) {
        await saveItem('tv', itemToSave, status, rating, watchedEpisodes);
        setUserRating(rating);
      }
    } catch (error) {
      console.error('Error al asignar puntuación:', error);
      Alert.alert(
        t('common.error'), 
        t('details.ratingError')
      );
    }
  };

  // Función para manejar el toggle de episodios
  const handleEpisodeToggle = async (episodeId) => {
    try {
      // Determinar el ID correcto para guardar en Firestore
      let tvId = item.id;
      
      // Si el ID tiene formato fb-userid-realid (viene de actividad de amigo)
      // necesitamos extraer el ID real para guardar en Firestore
      if (typeof tvId === 'string' && tvId.startsWith('fb-')) {
        const parts = tvId.split('-');
        if (parts.length >= 3) {
          tvId = parts.slice(2).join('-');
        }
      }
      
      // Si no hay tvId, usar tmdb_id como fallback
      if (!tvId && item.tmdb_id) {
        tvId = item.tmdb_id;
      }
      
      // Crear copia del item con ID correcto para guardar
      const itemToSave = {
        ...item,
        id: tvId,
        type: 'tv',
        media_type: 'tv'
      };
      
      const newWatchedEpisodes = watchedEpisodes.includes(episodeId)
        ? watchedEpisodes.filter(id => id !== episodeId)
        : [...watchedEpisodes, episodeId];
      
      setWatchedEpisodes(newWatchedEpisodes);
      
      // Actualizar estado general de la serie
      const allEpisodesCount = seasons.reduce((count, season) => 
        count + season.episodes.length, 0);
      
      let newStatus = status;
      if (newWatchedEpisodes.length === allEpisodesCount) {
        newStatus = ITEM_STATUS.TV.WATCHED;
      } else if (newWatchedEpisodes.length > 0) {
        newStatus = ITEM_STATUS.TV.WATCHING;
      }

      await saveItem('tv', itemToSave, newStatus, userRating, newWatchedEpisodes);
      setStatus(newStatus);
      
      // Mostrar rating si está viendo o ha visto
      if (newStatus === ITEM_STATUS.TV.WATCHING || 
          newStatus === ITEM_STATUS.TV.WATCHED) {
        setShowRating(true);
      }
    } catch (error) {
      console.error('Error toggling episode:', error);
    }
  };

  // Función para manejar el toggle de temporadas
  const handleSeasonToggle = async (seasonEpisodeIds, markAsWatched) => {
    try {
      // Determinar el ID correcto para guardar en Firestore
      let tvId = item.id;
      
      // Si el ID tiene formato fb-userid-realid (viene de actividad de amigo)
      // necesitamos extraer el ID real para guardar en Firestore
      if (typeof tvId === 'string' && tvId.startsWith('fb-')) {
        const parts = tvId.split('-');
        if (parts.length >= 3) {
          tvId = parts.slice(2).join('-');
        }
      }
      
      // Si no hay tvId, usar tmdb_id como fallback
      if (!tvId && item.tmdb_id) {
        tvId = item.tmdb_id;
      }
      
      // Crear copia del item con ID correcto para guardar
      const itemToSave = {
        ...item,
        id: tvId,
        type: 'tv',
        media_type: 'tv'
      };
      
      let newWatchedEpisodes;
      if (markAsWatched) {
        newWatchedEpisodes = [...new Set([...watchedEpisodes, ...seasonEpisodeIds])];
      } else {
        newWatchedEpisodes = watchedEpisodes.filter(id => !seasonEpisodeIds.includes(id));
      }

      setWatchedEpisodes(newWatchedEpisodes);

      let newStatus = status;
      const allEpisodesCount = seasons.reduce((count, season) => 
        count + season.episodes.length, 0);

      if (newWatchedEpisodes.length === allEpisodesCount) {
        newStatus = ITEM_STATUS.TV.WATCHED;
      } else if (newWatchedEpisodes.length > 0) {
        newStatus = ITEM_STATUS.TV.WATCHING;
      }

      await saveItem('tv', itemToSave, newStatus, userRating, newWatchedEpisodes);
      setStatus(newStatus);
      
      if (newStatus === ITEM_STATUS.TV.WATCHING || 
          newStatus === ITEM_STATUS.TV.WATCHED) {
        setShowRating(true);
      }
    } catch (error) {
      console.error('Error toggling season:', error);
    }
  };

  const renderCastItem = ({ item }) => {
    const profileUrl = item.profile_path 
      ? `https://image.tmdb.org/t/p/w185${item.profile_path}`
      : 'https://via.placeholder.com/185x278/222222/FFFFFF?text=No+Image';

    return (
      <TouchableOpacity 
        style={[styles.castItem, styles.crewItem]}
        onPress={() => {
          console.log(`Mostrando filmografía de: ${item.name} (${item.personType})`);
          showActorFilmography(item);
        }}
      >
        <View style={styles.castImageContainer}>
          <Image 
            source={{ uri: profileUrl }} 
            style={styles.castImage}
          />
          {item.isCreator && (
            <View style={[styles.crewBadge, styles.neutralBadge]}>
              <MaterialIcons name="create" size={14} color="#fff" />
            </View>
          )}
        </View>
        <Text style={styles.castName} numberOfLines={2}>{item.name || 'Sin nombre'}</Text>
        <Text 
          style={styles.characterName} 
          numberOfLines={2}
        >
          {item.character || 'Personaje desconocido'}
        </Text>
      </TouchableOpacity>
    );
  };

  const renderMovieItem = ({ item: credit }) => {
    const releaseYear = credit.released ? new Date(credit.released).getFullYear() : 'N/A';
    
    const movieStatusInfo = actorMoviesStatus.find(m => m.id === credit.id);
    const movieStatus = movieStatusInfo ? movieStatusInfo.status : null;
    
    const getStatusIcon = () => {
      if (!movieStatus) return null;
      
      // Verificar si es una película o serie y mostrar el icono correspondiente
      if (credit.media_type === 'movie') {
        switch (movieStatus) {
          case ITEM_STATUS.MOVIE.WATCHED:
            return (
              <View style={styles.filmographyStatusIcon}>
                <MaterialIcons name="check-circle" size={18} color="#4CAF50" />
              </View>
            );
          case ITEM_STATUS.MOVIE.WATCHLIST:
            return (
              <View style={styles.filmographyStatusIcon}>
                <MaterialIcons name="bookmark" size={18} color="#FFD700" />
              </View>
            );
          default:
            return null;
        }
      } else if (credit.media_type === 'tv') {
        switch (movieStatus) {
          case ITEM_STATUS.TV.WATCHED:
            return (
              <View style={styles.filmographyStatusIcon}>
                <MaterialIcons name="check-circle" size={18} color="#4CAF50" />
              </View>
            );
          case ITEM_STATUS.TV.WATCHING:
            return (
              <View style={styles.filmographyStatusIcon}>
                <MaterialIcons name="play-circle-filled" size={18} color="#2196F3" />
              </View>
            );
          case ITEM_STATUS.TV.WATCHLIST:
            return (
              <View style={styles.filmographyStatusIcon}>
                <MaterialIcons name="bookmark" size={18} color="#FFD700" />
              </View>
            );
          default:
            return null;
        }
      }
      
      return null;
    };
    
    return (
      <TouchableOpacity 
        style={styles.filmographyItem}
        onPress={() => {
          console.log(`Navegando a: ${credit.name} (${credit.media_type})`);
          hideActorFilmography();
          
          setTimeout(() => {
            if (credit.media_type === 'movie') {
              navigation.push('MovieDetails', { item: credit });
            } else if (credit.media_type === 'tv') {
              navigation.push('TVDetails', { item: credit });
            }
          }, 300);
        }}
      >
        <View style={styles.filmographyImageContainer}>
          <Image 
            source={{ uri: credit.background_image }} 
            style={styles.filmographyImage}
          />
          {getStatusIcon()}
          <View style={[
            styles.mediaTypeBadge, 
            credit.media_type === 'tv' ? styles.tvBadge : styles.movieBadge
          ]}>
            <Text style={styles.mediaTypeText}>
              {credit.media_type === 'movie' ? 'CINE' : 'TV'}
            </Text>
          </View>
        </View>
        <View style={styles.filmographyInfo}>
          <Text style={styles.filmographyTitle} numberOfLines={2}>{credit.name}</Text>
          <Text style={styles.filmographyCharacter} numberOfLines={2}>
            {formatRoles(credit, selectedActor)}
          </Text>
          <View style={styles.filmographyMeta}>
            <Text style={styles.filmographyYear}>{releaseYear}</Text>
            {credit.rating > 0 && (
              <View style={styles.filmographyRating}>
                <Image 
                  source={require('../assets/icons/imdb.png')}
                  style={styles.filmographyImdbLogo}
                />
                <Text style={styles.filmographyRatingText}>
                  {credit.rating.toFixed(1)}
                </Text>
              </View>
            )}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ScrollView 
        style={styles.container}
        nestedScrollEnabled={true}
      >
        <View style={styles.header}>
          <Image 
            source={{ uri: item.background_image }} 
            style={styles.headerImage} 
          />
          <View style={styles.headerGradient} />
          <View style={styles.headerContent}>
            <Text style={styles.title}>{item.name}</Text>
            <View style={styles.headerInfoContainer}>
              <Text style={styles.year}>
                {item.first_air_date ? new Date(item.first_air_date).getFullYear().toString() : 
                 item.released ? new Date(item.released).getFullYear().toString() : 'N/A'}
              </Text>
              <View style={styles.ratingContainer}>
                <Image 
                  source={require('../assets/icons/imdb.png')}
                  style={styles.imdbLogo}
                />
                <Text style={styles.rating}>
                  {item.vote_average ? parseFloat(item.vote_average).toFixed(1) : 
                   item.rating ? parseFloat(item.rating).toFixed(1) : 'N/A'}
                </Text>
              </View>
            </View>
            {providers.length > 0 && (
              <View style={styles.providersContainer}>
                {providers.map((provider) => (
                  <TouchableOpacity
                    key={provider.id}
                    onPress={() => openProviderLink(provider.url, provider.name)}
                    style={styles.providerButton}
                  >
                    <Image 
                      source={{ uri: provider.logo }}
                      style={styles.providerLogo}
                    />
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        </View>

        <View style={styles.content}>
          <Text style={styles.originalTitle}>
            {item.original_name || item.original_title || ''}
          </Text>

          <View style={styles.descriptionContainer}>
            <Text style={styles.description}>
              {showFullDescription ? (item.overview || item.description || t('details.noDescription')) : getTruncatedDescription(item.overview || item.description || '')}
            </Text>
            {(item.overview?.length > 150 || item.description?.length > 150) && (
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

          <View style={styles.statusButtonsContainer}>
            <TouchableOpacity
              style={[
                styles.statusButton,
                status === ITEM_STATUS.TV.WATCHLIST && styles.activeStatusButton
              ]}
              onPress={() => handleStatusChange(ITEM_STATUS.TV.WATCHLIST)}
            >
              <MaterialIcons 
                name="bookmark" 
                size={24} 
                color={status === ITEM_STATUS.TV.WATCHLIST ? "#FFD700" : "#fff"} 
              />
              <Text style={styles.statusButtonText}>{t('status.watchlist')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.statusButton,
                status === ITEM_STATUS.TV.WATCHING && styles.activeStatusButton
              ]}
              onPress={() => handleStatusChange(ITEM_STATUS.TV.WATCHING)}
            >
              <MaterialIcons 
                name="play-circle-filled" 
                size={24} 
                color={status === ITEM_STATUS.TV.WATCHING ? "#2196F3" : "#fff"} 
              />
              <Text style={styles.statusButtonText}>{t('status.watching')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.statusButton,
                status === ITEM_STATUS.TV.WATCHED && styles.activeStatusButton
              ]}
              onPress={() => handleStatusChange(ITEM_STATUS.TV.WATCHED)}
            >
              <MaterialIcons 
                name="check-circle" 
                size={24} 
                color={status === ITEM_STATUS.TV.WATCHED ? "#4CAF50" : "#fff"} 
              />
              <Text style={styles.statusButtonText}>{t('status.watched')}</Text>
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

          <View style={styles.seasonsContainer}>
            <Text style={[styles.sectionTitle, { marginLeft: 16 }]}>{t('details.seasons').toUpperCase()}</Text>
            {episodesLoading ? (
              <ActivityIndicator color="#FFD700" />
            ) : (
              seasons.map(season => (
                <SeasonAccordion
                  key={season.id}
                  season={season}
                  episodes={season.episodes}
                  watchedEpisodes={watchedEpisodes}
                  onEpisodeToggle={handleEpisodeToggle}
                  onSeasonToggle={handleSeasonToggle}
                  t={t}
                />
              ))
            )}
          </View>

          {/* Sección de reparto */}
          {cast && cast.length > 0 ? (
            <View style={styles.castSection}>
              <Text style={[styles.sectionTitle, { paddingHorizontal: 16 }]}>{t('details.cast').toUpperCase()}</Text>
              <FlatList
                data={cast}
                renderItem={renderCastItem}
                keyExtractor={(item) => {
                  // Crear claves absolutamente únicas
                  return `${item.personType || 'cast'}-${item.id}-${item.job || ''}-${item.uniqueIndex || Math.random().toString(36).substr(2, 9)}`;
                }}
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.castList}
                scrollEnabled={true}
                nestedScrollEnabled={true}
                ListEmptyComponent={() => (
                  <Text style={styles.emptyText}>{t('details.noCastInfo')}</Text>
                )}
              />
            </View>
          ) : null}

          {/* Componente de alquiler de Amazon - debajo del reparto */}
          <AmazonRentalCard
            movieTitle={item.name || item.title}
            posterUrl={item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : null}
            onPress={(rentalData) => {
              console.log('Amazon Prime TV clicked:', rentalData);
            }}
          />

          <View style={styles.infoContainer}>
            <Text style={styles.sectionTitle}>{t('details.rating').toUpperCase()}</Text>
            <InfoRow label="Rating" value={`${item.vote_average ? parseFloat(item.vote_average).toFixed(1) : item.rating || 'N/A'} (${item.vote_count || 0})`} />

            <Text style={styles.sectionTitle}>{t('details.genres').toUpperCase()}</Text>
            <InfoRow value={renderGenres(item.genres)} />

            <Text style={styles.sectionTitle}>{t('details.seasons').toUpperCase()}</Text>
            <InfoRow value={`${item.number_of_seasons || 'N/A'}`} />

            <Text style={styles.sectionTitle}>{t('details.episodes').toUpperCase()}</Text>
            <InfoRow value={`${item.number_of_episodes || 'N/A'}`} />
          </View>
        </View>
        <ItemSocialBlock type="tv" item={item} videos={tvDetails?.videos?.results} />
      </ScrollView>

      {/* Ventana flotante para la filmografía del actor */}
      {showActorMovies && (
        <Animated.View 
          style={[
            styles.filmographyContainer,
            { transform: [{ translateY: slideAnim }] }
          ]}
        >
          <View style={styles.filmographyHeader}>
            <Text style={styles.filmographyHeaderTitle}>
              {selectedActor?.name || t('details.person')} - {t('details.filmography')}
              {selectedActor?.isCreator && ` (${t('details.creator')})`}
            </Text>
            <TouchableOpacity 
              style={styles.closeButton}
              onPress={hideActorFilmography}
            >
              <MaterialIcons name="close" size={24} color="#fff" />
            </TouchableOpacity>
          </View>
          
          {loadingMovies ? (
            <View style={styles.loadingContainer}>
              <Text style={styles.loadingText}>{t('details.loadingFilmography')}</Text>
            </View>
          ) : (
            <FlatList
              data={actorMovies}
              renderItem={renderMovieItem}
              keyExtractor={(item) => `movie-${item.id}-${item.uniqueIndex || Math.random().toString(36).substr(2, 9)}`}
              contentContainerStyle={styles.filmographyList}
              ListEmptyComponent={() => (
                <Text style={styles.emptyText}>
                  {t('details.noMoviesForPerson')}
                </Text>
              )}
            />
          )}
        </Animated.View>
      )}

      {/* Modal para añadir a listas personalizadas */}
      <AddToCustomListsModal
        visible={showAddToListsModal}
        onClose={() => {
          setShowAddToListsModal(false);
          checkIfInCustomLists(); // Recargar estado después de cerrar modal
        }}
        item={item}
        itemType="tv"
      />
    </GestureHandlerRootView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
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
  headerInfoContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginBottom: 8,
  },
  year: {
    color: 'white',
    fontSize: 16,
    fontWeight: '500',
  },
  ratingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  imdbLogo: {
    width: 30,
    height: 15,
    marginRight: 4,
  },
  rating: {
    color: '#FFD700',
    fontSize: 16,
    fontWeight: '500',
  },
  content: {
    padding: 16,
  },
  originalTitle: {
    color: '#666',
    fontSize: 14,
    marginBottom: 8,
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
  seasonsContainer: {
    marginBottom: 8,
    marginTop: 16,
    backgroundColor: '#222',
    borderRadius: 8,
    overflow: 'hidden',
  },
  seasonContainer: {
    marginBottom: 8,
    backgroundColor: '#222',
    borderRadius: 8,
    overflow: 'hidden',
  },
  seasonHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
  },
  seasonTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  seasonTitle: {
    color: '#fff',
    fontSize: 16,
    marginLeft: 8,
  },
  episodesList: {
    borderTopWidth: 1,
    borderTopColor: '#333',
  },
  episodeItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    paddingLeft: 48,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  episodeInfo: {
    flexDirection: 'row',
    flex: 1,
  },
  episodeNumber: {
    color: '#666',
    fontSize: 14,
    marginRight: 8,
  },
  episodeTitle: {
    color: '#fff',
    fontSize: 14,
    flex: 1,
  },
  providersContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 0,
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 4,
  },
  providerButton: {
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#333',
    padding: 4,
  },
  providerLogo: {
    width: 50,
    height: 30,
    resizeMode: 'contain',
  },
  castSection: {
    marginVertical: 10,
    backgroundColor: '#222',
    borderRadius: 8,
    paddingVertical: 8,
    marginBottom: 16,
    overflow: 'visible',
    height: 200, // Mantener altura fija para el scroll
  },
  castList: {
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  castItem: {
    width: 100,
    marginRight: 16,
    alignItems: 'center',
  },
  crewItem: {
    marginRight: 20, // Un poco más de espacio para destacarlos
  },
  castImageContainer: {
    position: 'relative',
    width: 80,
    height: 80,
    marginBottom: 4,
  },
  castImage: {
    width: '100%',
    height: '100%',
    backgroundColor: '#333',
    borderRadius: 40,
    overflow: 'hidden',
  },
  crewBadge: {
    position: 'absolute',
    bottom: -4,
    right: -4,
    backgroundColor: '#333',
    borderRadius: 12,
    width: 24,
    height: 24,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#222',
    elevation: 2,
  },
  neutralBadge: {
    backgroundColor: '#333', // Color neutro para todos los badges
  },
  castName: {
    color: '#fff',
    fontSize: 12,
    textAlign: 'center',
    marginTop: 4,
    width: 90,
  },
  characterName: {
    color: '#999',
    fontSize: 11,
    textAlign: 'center',
    marginTop: 2,
    width: 90,
  },
  filmographyContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '70%',
    backgroundColor: '#111',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.5,
    shadowRadius: 5,
    elevation: 10,
    zIndex: 1000,
  },
  filmographyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  filmographyHeaderTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  closeButton: {
    padding: 4,
  },
  filmographyList: {
    padding: 16,
  },
  filmographyItem: {
    flexDirection: 'row',
    marginBottom: 16,
    backgroundColor: '#222',
    borderRadius: 8,
    overflow: 'hidden',
  },
  filmographyImageContainer: {
    position: 'relative',
    width: 80,
    height: 120,
  },
  filmographyImage: {
    width: '100%',
    height: '100%',
    backgroundColor: '#333',
  },
  filmographyInfo: {
    flex: 1,
    padding: 12,
    justifyContent: 'space-between',
  },
  filmographyTitle: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  filmographyCharacter: {
    color: '#999',
    fontSize: 14,
    marginBottom: 8,
  },
  filmographyMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  filmographyYear: {
    color: '#999',
    fontSize: 14,
  },
  filmographyRating: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  filmographyImdbLogo: {
    width: 30,
    height: 15,
    marginRight: 4,
  },
  filmographyRatingText: {
    color: '#FFD700',
    fontSize: 14,
    marginLeft: 2,
  },
  filmographyStatusIcon: {
    position: 'absolute',
    top: 5,
    right: 5,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 12,
    padding: 2,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: '#999',
    fontSize: 16,
  },
  mediaTypeBadge: {
    position: 'absolute',
    bottom: 5,
    left: 5,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(0,0,0,0.7)',
  },
  movieBadge: {
    backgroundColor: 'rgba(229,9,20,0.7)',
  },
  tvBadge: {
    backgroundColor: 'rgba(66,133,244,0.7)',
  },
  mediaTypeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: 'bold',
  },
});

export default TVDetailsScreen; 