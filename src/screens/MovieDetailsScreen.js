import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Image, TouchableOpacity, Modal, Linking, Alert, FlatList, Animated, Dimensions } from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import { GestureHandlerRootView, ScrollView } from 'react-native-gesture-handler';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MaterialIcons } from '@expo/vector-icons';
import StarRating from '../components/StarRating';
import AmazonRentalCard from '../components/AmazonRentalCard';
import AddToCustomListsModal, { isItemInCustomLists } from '../components/AddToCustomListsModal';
import { saveItem, getItemStatus, ITEM_STATUS } from '../services/storageService';
import ItemSocialBlock from '../components/social/ItemSocialBlock';
import { getMovieProviders, getMovieDetails, getActorMovies, getPersonCredits, getActorDetails } from '../api/tmdbApi';
import { useTranslation } from '../i18n/useTranslation';

const ActionButton = ({ icon, label, active, onPress }) => {
  const getIconColor = () => {
    if (!active) return '#666';
    switch (label) {
      case 'Watchlist':
      case 'Lista':
        return '#FFD700'; // Amarillo
      case 'Visto':
      case 'Watched':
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
    </TouchableOpacity>
  );
};

const InfoRow = ({ label, value }) => (
  <View style={styles.infoRow}>
    <Text style={styles.infoLabel}>{`${label || ''}`}</Text>
    <Text style={styles.infoValue}>{`${value || ''}`}</Text>
  </View>
);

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
  // Agrega más géneros según sea necesario
};

const MovieDetailsScreen = () => {
  const { t, i18n } = useTranslation();
  const route = useRoute();
  const navigation = useNavigation();
  const { item: originalItem } = route.params;
  const [item, setItem] = useState(originalItem);
  const [status, setStatus] = useState(null);
  const [showFullDescription, setShowFullDescription] = useState(false);
  const [showRating, setShowRating] = useState(false);
  const [userRating, setUserRating] = useState(0);
  const [providers, setProviders] = useState([]);
  const [movieDetails, setMovieDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [cast, setCast] = useState([]);
  
  // Estados para la ventana flotante de filmografía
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
    // Log simplificado
    console.log(`Cargando película: ${item.name || item.title}`);
    
    loadItemStatus();
    loadProviders();
    loadMovieDetails();
    checkIfInCustomLists();
    
    // Guardar el tipo actual al entrar en detalles
    AsyncStorage.setItem('myLists_lastSelectedType', 'movie');
    
    // Configurar opciones de navegación básicas
    navigation.setOptions({
      headerBackPress: () => {
        // Asegurar que se guarde el tipo al presionar el botón de volver
        AsyncStorage.setItem('myLists_lastSelectedType', 'movie')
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
      title: t('details.movieDetails')
    });
  }, [i18n.language]); // Usar i18n.language que es reactivo

  const loadItemStatus = async () => {
    // Determinar el ID correcto para buscar en Firestore
    let movieId = item.id;
    
    // Si el ID tiene formato fb-userid-realid (viene de actividad de amigo)
    // necesitamos extraer el ID real para buscar en Firestore
    if (typeof movieId === 'string' && movieId.startsWith('fb-')) {
      const parts = movieId.split('-');
      if (parts.length >= 3) {
        movieId = parts.slice(2).join('-');
        console.log('ID extraído de actividad para buscar:', movieId, 'Original:', item.id);
      }
    }
    
    // Si no hay movieId, usar tmdb_id como fallback
    if (!movieId && item.tmdb_id) {
      movieId = item.tmdb_id;
    }

    // PRIMERO: Si el item viene de actividad y no tiene datos completos, cargar desde API
    let currentItem = item;
    if (typeof item.id === 'string' && item.id.startsWith('fb-') && 
        (!item.overview && !item.description || !item.release_date || !item.vote_average)) {
      console.log('Item de actividad sin datos completos, cargando desde API...');
      try {
        const details = await getMovieDetails(movieId);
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
    console.log('Cargando estado para película con ID:', movieId);
    const savedStatus = await getItemStatus('movie', movieId);
    if (savedStatus) {
      console.log('Estado encontrado:', savedStatus);
      setStatus(savedStatus.status);
      if (savedStatus.userRating) {
        setUserRating(savedStatus.userRating);
        setShowRating(true);
      }
      
      // NO sobrescribir datos de contenido para permitir que la API use el idioma correcto
      // Solo usar datos guardados si el item actual no tiene datos básicos
      if (!currentItem.overview && !currentItem.description && savedStatus.item) {
        console.log('Item actual sin descripción, usando datos guardados como fallback');
        setItem(savedStatus.item);
      }
    } else {
      console.log('No se encontró estado previo para esta película con ID:', movieId);
    }
  };

  const loadProviders = async () => {
    try {
      // Determinar el ID correcto para la API
      let movieId = item.id;
      
      // Si el ID tiene formato fb-userid-realid (viene de actividad de amigo)
      // necesitamos extraer el ID real para la API
      if (typeof movieId === 'string' && movieId.startsWith('fb-')) {
        const parts = movieId.split('-');
        if (parts.length >= 3) {
          movieId = parts.slice(2).join('-');
          console.log('ID extraído de actividad para proveedores:', movieId, 'Original:', item.id);
        }
      }
      
      // Si no hay movieId, usar tmdb_id como fallback
      if (!movieId && item.tmdb_id) {
        movieId = item.tmdb_id;
      }
      
      console.log('Cargando proveedores para película con ID:', movieId);
      const movieProviders = await getMovieProviders(movieId);
      setProviders(movieProviders);
    } catch (error) {
      console.error('Error loading providers:', error);
    }
  };

  // Verificar si el elemento está en alguna lista personalizada
  const checkIfInCustomLists = async () => {
    const movieId = typeof item.id === 'string' && item.id.startsWith('fb-') 
      ? item.id.split('-').slice(2).join('-')
      : item.id || item.tmdb_id;
    
    const isInLists = await isItemInCustomLists(movieId, 'movie');
    setIsInCustomLists(isInLists);
  };

  const loadMovieDetails = async () => {
    try {
      setLoading(true);
      
      // Determinar el ID correcto para la API
      let movieId = item.id;
      
      // Si el ID tiene formato fb-userid-realid (viene de actividad de amigo)
      // necesitamos extraer el ID real para la API
      if (typeof movieId === 'string' && movieId.startsWith('fb-')) {
        const parts = movieId.split('-');
        if (parts.length >= 3) {
          movieId = parts.slice(2).join('-');
          console.log('ID extraído de actividad para API:', movieId, 'Original:', item.id);
        }
      }
      
      // Si no hay movieId, usar tmdb_id como fallback
      if (!movieId && item.tmdb_id) {
        movieId = item.tmdb_id;
      }
      
      console.log('Cargando detalles de película con ID:', movieId);
      const details = await getMovieDetails(movieId);
      
      // Log simplificado
      console.log(`Detalles cargados para: ${item.name || item.title}`);
      
      setMovieDetails(details);
      
      // Extraer el reparto si está disponible
      if (details && details.credits && details.credits.cast) {
        // Asignar un tipo para diferenciar en el keyExtractor y un índice único
        const actorsWithType = details.credits.cast.slice(0, 15).map((actor, index) => ({
          ...actor,
          personType: 'actor',
          uniqueIndex: `actor-${index}` // Añadir un índice único
        }));
        setCast(actorsWithType);
      } else {
        console.warn('No se encontraron datos del reparto en la respuesta de la API');
      }
      
      // Extraer director y guionista
      if (details && details.credits && details.credits.crew) {
        // Encontrar directores
        const directors = details.credits.crew
          .filter(person => person.job === 'Director')
          .map((director, index) => ({
            ...director,
            isDirector: true,
            isWriter: false,
            character: 'Director',
            personType: 'director',
            uniqueIndex: `director-${index}` // Añadir un índice único
          }));
        
        // Encontrar guionistas (Writer, Screenplay, Story) - Eliminar duplicados por ID
        const writerIds = new Set();
        const writers = details.credits.crew
          .filter(person => ['Writer', 'Screenplay', 'Story'].includes(person.job))
          .reduce((unique, writer) => {
            // Si el ID ya existe, no lo añadimos
            if (!writerIds.has(writer.id)) {
              writerIds.add(writer.id);
              unique.push({
                ...writer,
                isWriter: true,
                isDirector: false,
                character: 'Guionista',
                personType: 'writer',
                uniqueIndex: `writer-${unique.length}` // Índice único basado en la longitud actual
              });
            }
            return unique;
          }, []);
        
        // Añadir directores y guionistas al principio del reparto
        if (directors.length > 0 || writers.length > 0) {
          setCast(prevCast => {
            // Asegurar que los actores tengan isDirector e isWriter establecidos como false
            const actorsWithProps = prevCast.map(actor => ({
              ...actor,
              isDirector: actor.isDirector === true,
              isWriter: actor.isWriter === true
            }));
            return [...directors, ...writers, ...actorsWithProps];
          });
          
          // Log simplificado
          console.log(`Equipo cargado: ${directors.length} directores, ${writers.length} guionistas`);
        }
      }
    } catch (error) {
      console.error('Error al cargar detalles de la película:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleStatusChange = async (newStatus) => {
    try {
      // Determinar el ID correcto para guardar en Firestore
      let movieId = item.id;
      
      // Si el ID tiene formato fb-userid-realid (viene de actividad de amigo)
      // necesitamos extraer el ID real para guardar en Firestore
      if (typeof movieId === 'string' && movieId.startsWith('fb-')) {
        const parts = movieId.split('-');
        if (parts.length >= 3) {
          movieId = parts.slice(2).join('-');
          console.log('ID extraído de actividad para guardar:', movieId, 'Original:', item.id);
        }
      }
      
      // Si no hay movieId, usar tmdb_id como fallback
      if (!movieId && item.tmdb_id) {
        movieId = item.tmdb_id;
      }
      
      // Crear copia del item con ID correcto para guardar
      const itemToSave = {
        ...item,
        id: movieId,
        type: 'movie',
        media_type: 'movie'
      };
      
      console.log(`Guardando película: ${movieId} - Estado: ${newStatus}`);
      
      if (status === newStatus) {
        await saveItem('movie', itemToSave, null);
        setStatus(null);
        setUserRating(null);
        setShowRating(false);
        return;
      }

      if (newStatus === ITEM_STATUS.MOVIE.WATCHED) {
        await saveItem('movie', itemToSave, newStatus);
        setStatus(newStatus);
        setShowRating(true);
        return;
      }

      await saveItem('movie', itemToSave, newStatus);
      setStatus(newStatus);
      setShowRating(false);
      setUserRating(null);
    } catch (error) {
      console.error('Error:', error);
      Alert.alert(
        'Error', 
        'No se pudo guardar el estado de la película. Por favor, inténtalo de nuevo.'
      );
    }
  };

  const handleRating = async (rating) => {
    try {
      // Determinar el ID correcto para guardar en Firestore
      let movieId = item.id;
      
      // Si el ID tiene formato fb-userid-realid (viene de actividad de amigo)
      // necesitamos extraer el ID real para guardar en Firestore
      if (typeof movieId === 'string' && movieId.startsWith('fb-')) {
        const parts = movieId.split('-');
        if (parts.length >= 3) {
          movieId = parts.slice(2).join('-');
          console.log('ID extraído de actividad para rating:', movieId, 'Original:', item.id);
        }
      }
      
      // Si no hay movieId, usar tmdb_id como fallback
      if (!movieId && item.tmdb_id) {
        movieId = item.tmdb_id;
      }
      
      // Crear copia del item con ID correcto para guardar
      const itemToSave = {
        ...item,
        id: movieId,
        type: 'movie',
        media_type: 'movie'
      };
      
      console.log(`Guardando rating para película: ${movieId} - Rating: ${rating}`);
      
      await saveItem('movie', itemToSave, ITEM_STATUS.MOVIE.WATCHED, rating);
      setUserRating(rating);
    } catch (error) {
      console.error('Error:', error);
      Alert.alert(
        'Error', 
        'No se pudo guardar la puntuación. Por favor, inténtalo de nuevo.'
      );
    }
  };

  const getTruncatedDescription = (text, maxLength = 150) => {
    if (!text) return 'No hay descripción disponible.';
    if (text.length <= maxLength) return text;
    
    const truncated = text.substring(0, maxLength);
    const lastPeriod = truncated.lastIndexOf('.');
    
    if (lastPeriod > 0) {
      return text.substring(0, lastPeriod + 1);
    }
    
    return truncated + '...';
  };

  const renderGenres = (genres) => {
    if (!genres || !Array.isArray(genres) || genres.length === 0) {
      return 'Sin información de género';
    }
    return genres.map(genreId => genreMapping[genreId] || 'Desconocido').join(', ');
  };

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

  const getMovieDuration = () => {
    if (movieDetails && movieDetails.runtime) {
      return parseInt(movieDetails.runtime);
    }
    
    const durationProps = [
      'runtime',
      'duration',
      'duracion',
      'tiempo',
      'running_time',
      'running-time',
      'length'
    ];
    
    for (const prop of durationProps) {
      if (item[prop] && !isNaN(parseInt(item[prop]))) {
        return parseInt(item[prop]);
      }
    }
    
    for (const key in item) {
      if (typeof item[key] === 'object' && item[key] !== null) {
        for (const subKey in item[key]) {
          if ((subKey.toLowerCase().includes('duration') || 
               subKey.toLowerCase().includes('runtime') ||
               subKey.toLowerCase().includes('duracion') ||
               subKey.toLowerCase().includes('tiempo')) && 
              !isNaN(parseInt(item[key][subKey]))) {
            return parseInt(item[key][subKey]);
          }
        }
      }
    }
    
    return null;
  };

  const formatDuration = (minutes) => {
    if (!minutes || isNaN(parseInt(minutes))) return 'N/A';
    
    const mins = parseInt(minutes);
    const hours = Math.floor(mins / 60);
    const remainingMinutes = mins % 60;
    
    if (hours > 0) {
      return `${hours}h ${remainingMinutes > 0 ? remainingMinutes + 'min' : ''}`;
    }
    return `${mins}min`;
  };

  // Función para mostrar la ventana flotante
  const showActorFilmography = (actor) => {
    // Log simplificado
    console.log(`Iniciando carga de filmografía para: ${actor.name} (${actor.personType})`);
    
    // Establecer el actor seleccionado primero
    setSelectedActor(actor);
    
    // Cargar los créditos pasando directamente el actor seleccionado
    // en lugar de depender del estado que podría no estar actualizado
    loadPersonCredits(actor.id, actor);
    
    // Mostrar la ventana flotante
    setShowActorMovies(true);
    
    // Animación para deslizar hacia arriba
    Animated.timing(slideAnim, {
      toValue: 0,
      duration: 300,
      useNativeDriver: true,
    }).start();
  };

  // Función para cargar la filmografía completa de una persona (actor, director, guionista)
  const loadPersonCredits = async (personId, actorData) => {
    try {
      setLoadingMovies(true);
      
      // Usar el actor pasado directamente como parámetro en lugar del estado
      // Esto asegura que siempre tengamos los datos correctos
      const currentSelectedActor = actorData || selectedActor;
      
      // Log simplificado
      console.log(`Cargando créditos para: ${currentSelectedActor?.name} (${currentSelectedActor?.personType})`);
      
      // Primero obtener los detalles de la persona para saber su género
      let personDetails = null;
      try {
        personDetails = await getActorDetails(personId);
      } catch (error) {
        console.error('Error al obtener detalles de la persona:', error);
      }
      
      const creditsData = await getPersonCredits(personId);
      console.log(`Créditos cargados: ${creditsData.results.length} películas/series`);
      
      // Añadir un índice único a cada película y guardar el género de la persona
      const creditsWithUniqueIndex = creditsData.results.map((credit, index) => ({
        ...credit,
        uniqueIndex: `film-${index}`,
        personGender: personDetails?.gender || 0
      }));
      
      // Ordenar los créditos según el rol seleccionado
      // Pasar explícitamente el actor seleccionado actual
      const sortedCredits = sortCreditsBySelectedRole(creditsWithUniqueIndex, currentSelectedActor);
      
      setActorMovies(sortedCredits);
      
      // Cargar el estado de todas las películas y series de una vez
      const statusPromises = sortedCredits.map(async (credit) => {
        try {
          // Cargar estado para películas y series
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
    // Verificar si selectedPerson es válido
    if (!selectedPerson) {
      console.error('ERROR: selectedPerson es null o undefined. No se puede ordenar correctamente.');
      return [...credits].sort((a, b) => (b.rating || 0) - (a.rating || 0));
    }
    
    // Imprimir información detallada para depuración
    console.log('Datos de la persona seleccionada:', {
      id: selectedPerson.id,
      name: selectedPerson.name,
      isDirector: selectedPerson.isDirector === true ? 'Sí' : 'No',
      isWriter: selectedPerson.isWriter === true ? 'Sí' : 'No',
      personType: selectedPerson.personType
    });
    
    // Determinar el rol principal según la persona seleccionada
    let primaryRoleType = 'actor';
    let primaryRoleJob = null;
    
    if (selectedPerson.isDirector === true) {
      primaryRoleType = 'crew';
      primaryRoleJob = 'Director';
      console.log('Rol principal seleccionado: Director');
    } else if (selectedPerson.isWriter === true) {
      primaryRoleType = 'crew';
      primaryRoleJob = 'Writer';
      console.log('Rol principal seleccionado: Guionista');
    } else {
      console.log('Rol principal seleccionado: Actor/Actriz');
    }
    
    // Crear una función para determinar la prioridad de cada crédito
    const getPriority = (credit) => {
      // Si no tiene roles, darle la prioridad más baja
      if (!credit.roles || !Array.isArray(credit.roles) || credit.roles.length === 0) {
        return 0;
      }
      
      // Buscar el rol principal en los roles del crédito
      for (const role of credit.roles) {
        // Si es director y estamos buscando directores
        if (primaryRoleType === 'crew' && primaryRoleJob === 'Director' && 
            role.type === 'crew' && role.job === 'Director') {
          return 3; // Prioridad más alta
        }
        
        // Si es guionista y estamos buscando guionistas
        if (primaryRoleType === 'crew' && primaryRoleJob === 'Writer' && 
            role.type === 'crew' && ['Writer', 'Screenplay', 'Story'].includes(role.job)) {
          return 2; // Segunda prioridad más alta
        }
        
        // Si es actor y estamos buscando actores
        if (primaryRoleType === 'actor' && role.type === 'actor') {
          return 1; // Tercera prioridad
        }
      }
      
      // Si no tiene el rol principal, darle la prioridad más baja
      return 0;
    };
    
    // Ordenar los créditos por prioridad y luego por calificación IMDb (rating)
    const sortedCredits = [...credits].sort((a, b) => {
      const priorityA = getPriority(a);
      const priorityB = getPriority(b);
      
      // Si tienen diferente prioridad, ordenar por prioridad
      if (priorityA !== priorityB) {
        return priorityB - priorityA;
      }
      
      // Si tienen la misma prioridad, ordenar por calificación IMDb (rating)
      // Si no hay rating, usar 0 como valor predeterminado
      return (b.rating || 0) - (a.rating || 0);
    });
    
    // Mostrar solo un resumen de la ordenación
    const countByPriority = [0, 0, 0, 0]; // Contador para cada nivel de prioridad (0, 1, 2, 3)
    sortedCredits.forEach(credit => {
      const priority = getPriority(credit);
      countByPriority[priority]++;
    });
    
    console.log(`Resumen de ordenación: Total ${sortedCredits.length} créditos`);
    console.log(`- Prioridad 3 (Director): ${countByPriority[3]} créditos`);
    console.log(`- Prioridad 2 (Guionista): ${countByPriority[2]} créditos`);
    console.log(`- Prioridad 1 (Actor): ${countByPriority[1]} créditos`);
    console.log(`- Prioridad 0 (Otros): ${countByPriority[0]} créditos`);
    
    // Mostrar los primeros 3 créditos para verificar la ordenación
    if (sortedCredits.length > 0) {
      console.log('Primeros 3 créditos ordenados:');
      sortedCredits.slice(0, 3).forEach((credit, index) => {
        console.log(`${index + 1}. ${credit.name} - Prioridad: ${getPriority(credit)} - Rating: ${credit.rating || 'N/A'}`);
      });
    }
    
    return sortedCredits;
  };

  // Función para ocultar la ventana flotante
  const hideActorFilmography = () => {
    // Animación para deslizar hacia abajo
    Animated.timing(slideAnim, {
      toValue: Dimensions.get('window').height,
      duration: 300,
      useNativeDriver: true,
    }).start(() => {
      setShowActorMovies(false);
      setSelectedActor(null);
    });
  };

  // Función para manejar clics en alquiler de Amazon
  const handleAmazonRentalPress = (rentalData) => {
    console.log('Amazon rental clicked:', rentalData);
    
    // Aquí puedes agregar analytics para trackear los clics de alquiler
    try {
      // Ejemplo: Firebase Analytics
      // analytics().logEvent('amazon_rental_click', {
      //   movie_title: rentalData.movieTitle,
      //   movie_id: item.id,
      //   rental_url: rentalData.url,
      //   type: rentalData.type
      // });
    } catch (error) {
      console.error('Error tracking Amazon rental click:', error);
    }
  };

  // Función para formatear los roles (movida fuera del renderMovieItem para evitar recrearla en cada renderizado)
  const formatRoles = (credit, selectedActor) => {
    const rolesMap = new Map();
    const isWoman = credit.personGender === 1; // 1 = mujer en TMDB API
    
    // Determinar el rol principal según la persona seleccionada
    let primaryRoleKey = null;
    
    if (selectedActor?.isDirector === true) {
      primaryRoleKey = 'Director';
    } else if (selectedActor?.isWriter === true) {
      primaryRoleKey = 'Writer';
    } else {
      primaryRoleKey = 'Actor';
    }
    
    // Procesar todos los roles
    if (credit.roles && Array.isArray(credit.roles)) {
      // Primero buscar si la persona es actor/actriz en esta película
      const actorRole = credit.roles.find(role => role.type === 'actor');
      if (actorRole) {
        rolesMap.set('Actor', `${isWoman ? 'Actriz' : 'Actor'} - ${actorRole.character || 'Sin personaje'}`);
      }
      
      // Luego procesar los roles de equipo técnico
      credit.roles.forEach(role => {
        if (role.type === 'crew') {
          if (role.job === 'Director' && !rolesMap.has('Director')) {
            rolesMap.set('Director', 'Director');
          } else if (['Writer', 'Screenplay', 'Story'].includes(role.job) && !rolesMap.has('Writer')) {
            rolesMap.set('Writer', 'Guionista');
          } else if (role.job && !rolesMap.has(role.job)) {
            // Para otros roles del equipo, usar el nombre del trabajo
            rolesMap.set(role.job, role.job);
          }
        }
      });
    }
    
    // Construir la lista de roles en el orden correcto
    const result = [];
    
    // Si la persona es actor/actriz, mostrar ese rol primero independientemente del rol seleccionado
    if (rolesMap.has('Actor')) {
      result.push(rolesMap.get('Actor'));
      rolesMap.delete('Actor');
    }
    
    // Luego añadir el rol principal seleccionado si existe y no es 'Actor' (que ya se añadió)
    if (primaryRoleKey !== 'Actor' && rolesMap.has(primaryRoleKey)) {
      result.push(rolesMap.get(primaryRoleKey));
      rolesMap.delete(primaryRoleKey);
    }
    
    // Finalmente añadir el resto de roles
    rolesMap.forEach(value => {
      result.push(value);
    });
    
    return result.join(', ');
  };

  // Renderizar un elemento de película en la filmografía
  const renderMovieItem = ({ item: credit }) => {
    const releaseYear = credit.released ? new Date(credit.released).getFullYear() : 'N/A';
    
    // Verificar si la película está en la lista de películas con estado
    const movieStatusInfo = actorMoviesStatus.find(m => m.id === credit.id);
    const movieStatus = movieStatusInfo ? movieStatusInfo.status : null;
    
    // Determinar qué icono mostrar según el estado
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
          // Log simplificado
          console.log(`Navegando a: ${credit.name} (${credit.media_type})`);
          hideActorFilmography(); // Ocultar la ventana flotante
          
          // Pequeño retraso para que la animación de cierre termine antes de navegar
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

  const renderCastItem = ({ item }) => {
    // Eliminar logs excesivos
    const profileUrl = item.profile_path 
      ? `https://image.tmdb.org/t/p/w185${item.profile_path}`
      : 'https://via.placeholder.com/185x278/222222/FFFFFF?text=No+Image';
    
    // Determinar si es director o guionista para aplicar estilos diferentes
    const isCrewMember = item.isDirector === true || item.isWriter === true;
    
    // Quitar los bordes de color, usar un estilo neutro
    const crewStyle = {};
    
    // Asegurar que las propiedades booleanas estén correctamente definidas
    const actorWithProps = {
      ...item,
      isDirector: item.isDirector === true,
      isWriter: item.isWriter === true
    };
    
    return (
      <TouchableOpacity 
        style={[styles.castItem, isCrewMember && styles.crewItem]}
        onPress={() => {
          // Log simplificado
          console.log(`Mostrando filmografía de: ${actorWithProps.name} (${actorWithProps.personType})`);
          showActorFilmography(actorWithProps);
        }}
      >
        <View style={styles.castImageContainer}>
          <Image 
            source={{ uri: profileUrl }} 
            style={[styles.castImage, crewStyle]}
          />
          {actorWithProps.isDirector === true && (
            <View style={[styles.crewBadge, styles.neutralBadge]}>
              <MaterialIcons name="movie" size={14} color="#fff" />
            </View>
          )}
          {actorWithProps.isWriter === true && (
            <View style={[styles.crewBadge, styles.neutralBadge]}>
              <MaterialIcons name="edit" size={14} color="#fff" />
            </View>
          )}
        </View>
        <Text style={styles.castName} numberOfLines={2}>{actorWithProps.name || 'Sin nombre'}</Text>
        <Text 
          style={styles.characterName} 
          numberOfLines={2}
        >
          {actorWithProps.character || 'Personaje desconocido'}
        </Text>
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
            <Text style={styles.title}>{`${item.name || ''}`}</Text>
            <View style={styles.headerInfoContainer}>
              <Text style={styles.year}>
                {item.release_date ? new Date(item.release_date).getFullYear().toString() : 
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
            {item.original_title || item.original_name || ''}
          </Text>

          <View style={styles.descriptionContainer}>
            <Text style={styles.description}>
              {`${showFullDescription 
                ? (item.overview || item.description || 'No hay descripción disponible.')
                : getTruncatedDescription(item.overview || item.description || '')}`}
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
                status === ITEM_STATUS.MOVIE.WATCHLIST && styles.activeStatusButton
              ]}
              onPress={() => handleStatusChange(ITEM_STATUS.MOVIE.WATCHLIST)}
            >
              <MaterialIcons 
                name="bookmark" 
                size={24} 
                color={status === ITEM_STATUS.MOVIE.WATCHLIST ? "#FFD700" : "#fff"} 
              />
              <Text style={styles.statusButtonText}>{t('status.watchlist')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.statusButton,
                status === ITEM_STATUS.MOVIE.WATCHED && styles.activeStatusButton
              ]}
              onPress={() => handleStatusChange(ITEM_STATUS.MOVIE.WATCHED)}
            >
              <MaterialIcons 
                name="check-circle" 
                size={24} 
                color={status === ITEM_STATUS.MOVIE.WATCHED ? "#4CAF50" : "#fff"} 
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
            movieTitle={item.title || item.name}
            posterUrl={item.poster_path ? `https://image.tmdb.org/t/p/w500${item.poster_path}` : null}
            onPress={handleAmazonRentalPress}
          />

          <View style={styles.infoContainer}>
            <Text style={styles.sectionTitle}>{t('details.rating').toUpperCase()}</Text>
            <InfoRow label="IMDb" value={`${item.vote_average ? parseFloat(item.vote_average).toFixed(1) : item.rating || 'N/A'} (${item.vote_count || 0})`} />

            <Text style={styles.sectionTitle}>{t('details.genres').toUpperCase()}</Text>
            <InfoRow label="" value={renderGenres(item.genres)} />

            <Text style={styles.sectionTitle}>{t('details.runtime').toUpperCase()}</Text>
            <InfoRow 
              label="" 
              value={formatDuration(getMovieDuration())} 
            />

            <Text style={styles.sectionTitle}>{t('details.classification').toUpperCase()}</Text>
            <InfoRow label="" value={item.adult ? '18+' : t('details.allAudiences')} />
          </View>
        </View>
        <ItemSocialBlock type="movie" item={item} videos={movieDetails?.videos?.results} />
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
              {selectedActor?.isDirector && ` (${t('details.director')})`}
              {selectedActor?.isWriter && ` (${t('details.writer')})`}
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
        itemType="movie"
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
    height: 150,
    backgroundColor: 'rgba(0,0,0,0.7)',
  },
  headerContent: {
    position: 'absolute',
    bottom: 16,
    left: 16,
    right: 16,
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
    marginBottom: 16,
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
  infoContainer: {
    backgroundColor: '#222',
    borderRadius: 8,
    padding: 16,
  },
  sectionTitle: {
    color: '#666',
    fontSize: 12,
    marginTop: 12,
    marginBottom: 6,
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
  actionButton: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 80,
  },
  actionLabel: {
    color: '#999',
    fontSize: 12,
    marginTop: 8,
    textAlign: 'center'
  },
  actionCount: {
    color: '#666',
    fontSize: 12,
    marginTop: 4,
    textAlign: 'center'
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
  modalContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.7)',
  },
  modalContent: {
    backgroundColor: '#222',
    padding: 20,
    borderRadius: 8,
    alignItems: 'center',
    minWidth: 300,
  },
  modalTitle: {
    color: '#fff',
    fontSize: 18,
    marginBottom: 20,
  },
  modalCloseButton: {
    marginTop: 20,
    padding: 10,
  },
  modalCloseText: {
    color: '#E50914',
    fontSize: 16,
  },
  providersContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 12,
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
  emptyText: {
    color: '#999',
    fontSize: 14,
    textAlign: 'center',
    padding: 20,
  },
  // Estilos para la ventana flotante de filmografía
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
    zIndex: 1000, // Asegurar que esté por encima de todo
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
    backgroundColor: 'rgba(229,9,20,0.7)', // Rojo para películas
  },
  tvBadge: {
    backgroundColor: 'rgba(66,133,244,0.7)', // Azul para series
  },
  mediaTypeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: 'bold',
  },
});

export default MovieDetailsScreen; 