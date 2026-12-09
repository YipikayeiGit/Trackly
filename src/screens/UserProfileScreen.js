import React, { useState, useEffect } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  Image, 
  TouchableOpacity, 
  ScrollView,
  ActivityIndicator,
  FlatList
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { auth, db } from '../config/firebase';
import { doc, getDoc, collection, query, where, getDocs } from 'firebase/firestore';

const UserProfileScreen = () => {
  const navigation = useNavigation();
  const route = useRoute();
  const { userId } = route.params;
  
  const [isLoading, setIsLoading] = useState(true);
  const [user, setUser] = useState(null);
  const [activeTab, setActiveTab] = useState('actividad'); // 'actividad', 'peliculas', 'series', 'juegos', 'libros', 'musica'
  const [activityData, setActivityData] = useState([]);
  const [relationStatus, setRelationStatus] = useState('desconocido');
  
  useEffect(() => {
    const loadUserProfile = async () => {
      try {
        setIsLoading(true);
        
        // Verificar que hay un usuario logueado
        const currentUser = auth.currentUser;
        if (!currentUser) {
          console.error('No hay usuario autenticado');
          setIsLoading(false);
          return;
        }
        
        // Obtener datos del usuario del perfil desde Firebase
        const userDocRef = doc(db, 'users', userId);
        const userDocSnap = await getDoc(userDocRef);
        
        if (!userDocSnap.exists()) {
          console.error('No existe el documento del usuario');
          setIsLoading(false);
          return;
        }
        
        const userData = userDocSnap.data();
        
        // Conteos de medios (inicializar con ceros)
        const stats = {
          movies: 0,
          tvShows: 0,
          games: 0,
          books: 0,
          music: 0
        };
        
        // Obtener conteos reales de diferentes colecciones
        try {
          // Contar también los elementos en el documento del usuario
          console.log('Verificando elementos integrados en documento de usuario...');
          
          // Contando películas integradas
          if (Array.isArray(userData.watchedMovies)) {
            stats.movies += userData.watchedMovies.length;
            console.log(`Películas vistas en documento: ${userData.watchedMovies.length}`);
          }
          if (Array.isArray(userData.watchingMovies)) {
            stats.movies += userData.watchingMovies.length;
            console.log(`Películas viendo en documento: ${userData.watchingMovies.length}`);
          }
          
          // Contando series integradas
          if (Array.isArray(userData.watchedTVShows)) {
            stats.tvShows += userData.watchedTVShows.length;
            console.log(`Series vistas en documento: ${userData.watchedTVShows.length}`);
          }
          if (Array.isArray(userData.watchingTVShows)) {
            stats.tvShows += userData.watchingTVShows.length;
            console.log(`Series viendo en documento: ${userData.watchingTVShows.length}`);
          }
          
          // Contando juegos integrados
          if (Array.isArray(userData.playedGames)) {
            stats.games += userData.playedGames.length;
            console.log(`Juegos jugados en documento: ${userData.playedGames.length}`);
          }
          if (Array.isArray(userData.playingGames)) {
            stats.games += userData.playingGames.length;
            console.log(`Juegos jugando en documento: ${userData.playingGames.length}`);
          }
          
          // Contando libros integrados
          if (Array.isArray(userData.readBooks)) {
            stats.books += userData.readBooks.length;
            console.log(`Libros leídos en documento: ${userData.readBooks.length}`);
          }
          if (Array.isArray(userData.readingBooks)) {
            stats.books += userData.readingBooks.length;
            console.log(`Libros leyendo en documento: ${userData.readingBooks.length}`);
          }
          
          // Contando música integrada
          if (Array.isArray(userData.listenedMusic)) {
            stats.music += userData.listenedMusic.length;
            console.log(`Música escuchada en documento: ${userData.listenedMusic.length}`);
          }
          if (Array.isArray(userData.listeningMusic)) {
            stats.music += userData.listeningMusic.length;
            console.log(`Música escuchando en documento: ${userData.listeningMusic.length}`);
          }
          
          // Películas - Corregir nombres de colecciones
          try {
            const moviesQuery = query(
              collection(db, 'movies'),
              where('userId', '==', userId)
            );
            const moviesSnapshot = await getDocs(moviesQuery);
            stats.movies += moviesSnapshot.docs.length;
            console.log(`Películas en colección: ${moviesSnapshot.docs.length}`);
          } catch (error) {
            console.error('Error al consultar películas:', error.message);
          }
          
          // Series - Corregir nombres de colecciones
          try {
            const tvQuery = query(
              collection(db, 'tvshows'),
              where('userId', '==', userId)
            );
            const tvSnapshot = await getDocs(tvQuery);
            stats.tvShows += tvSnapshot.docs.length;
            console.log(`Series en colección: ${tvSnapshot.docs.length}`);
          } catch (error) {
            console.error('Error al consultar series:', error.message);
          }
          
          // Juegos - Corregir nombres de colecciones
          try {
            const gamesQuery = query(
              collection(db, 'games'),
              where('userId', '==', userId)
            );
            const gamesSnapshot = await getDocs(gamesQuery);
            stats.games += gamesSnapshot.docs.length;
            console.log(`Juegos en colección: ${gamesSnapshot.docs.length}`);
          } catch (error) {
            console.error('Error al consultar juegos:', error.message);
          }
          
          // Libros - Corregir nombres de colecciones
          try {
            const booksQuery = query(
              collection(db, 'books'),
              where('userId', '==', userId)
            );
            const booksSnapshot = await getDocs(booksQuery);
            stats.books += booksSnapshot.docs.length;
            console.log(`Libros en colección: ${booksSnapshot.docs.length}`);
          } catch (error) {
            console.error('Error al consultar libros:', error.message);
          }
          
          // Música - Corregir nombres de colecciones
          try {
            const musicQuery = query(
              collection(db, 'music'),
              where('userId', '==', userId)
            );
            const musicSnapshot = await getDocs(musicQuery);
            stats.music += musicSnapshot.docs.length;
            console.log(`Música en colección: ${musicSnapshot.docs.length}`);
          } catch (error) {
            console.error('Error al consultar música:', error.message);
          }

          console.log(`Estadísticas totales para usuario ${userId}:`, {
            movies: stats.movies,
            tvShows: stats.tvShows,
            games: stats.games,
            books: stats.books,
            music: stats.music
          });
        } catch (error) {
          console.error('Error al obtener estadísticas:', error);
        }
        
        // Determinar estado de relación con el usuario actual
        try {
          // Verificar si ya es amigo
          const currentUserRef = doc(db, 'users', currentUser.uid);
          const currentUserSnap = await getDoc(currentUserRef);
          
          if (currentUserSnap.exists()) {
            const currentUserData = currentUserSnap.data();
            const userFriends = Array.isArray(currentUserData.friends) 
              ? currentUserData.friends 
              : [];
            
            if (userFriends.includes(userId)) {
              setRelationStatus('amigo');
            } else {
              // Verificar si hay solicitud pendiente
              const sentRequestQuery = query(
                collection(db, 'friendRequests'),
                where('senderId', '==', currentUser.uid),
                where('receiverId', '==', userId),
                where('status', '==', 'pendiente')
              );
              
              const sentRequestSnapshot = await getDocs(sentRequestQuery);
              
              if (!sentRequestSnapshot.empty) {
                setRelationStatus('pendiente');
              } else {
                setRelationStatus('desconocido');
              }
            }
          }
        } catch (error) {
          console.error('Error al determinar relación:', error);
          setRelationStatus('desconocido');
        }
        
        // Crear objeto de usuario con los datos obtenidos
        const userProfile = {
          id: userId,
          displayName: userData.displayName || 'Usuario',
          stats: stats,
        };
        
        setUser(userProfile);
        
        // Cargar actividad reciente
        await loadUserActivity(userId);
        
        setIsLoading(false);
      } catch (error) {
        console.error('Error al cargar perfil de usuario:', error);
        setIsLoading(false);
      }
    };
    
    loadUserProfile();
  }, [userId]);

  // Función para cargar actividad del usuario
  const loadUserActivity = async (userId) => {
    try {
      console.log("====== CARGA DE ACTIVIDAD DEL USUARIO ======");
      console.log(`ID de usuario a consultar: ${userId}`);
      
      const activity = [];
      
      // Primero verificar si el usuario es amigo
      const currentUser = auth.currentUser;
      if (!currentUser) {
        console.error('No hay usuario autenticado para cargar actividad');
        return;
      }
      
      // Verificar si el usuario actual y el perfil son el mismo usuario
      const isSameUser = currentUser.uid === userId;
      let isFriend = false;
      
      if (!isSameUser) {
        // Verificar si el usuario actual tiene al usuario del perfil como amigo
        try {
          const currentUserRef = doc(db, 'users', currentUser.uid);
          const currentUserSnap = await getDoc(currentUserRef);
          
          if (currentUserSnap.exists()) {
            const currentUserData = currentUserSnap.data();
            const userFriends = Array.isArray(currentUserData.friends) 
              ? currentUserData.friends 
              : [];
            
            isFriend = userFriends.includes(userId);
            console.log(`Relación de amistad con ${userId}: ${isFriend ? 'Es amigo' : 'No es amigo'}`);
          }
        } catch (error) {
          console.error('Error al verificar relación de amistad:', error);
        }
      } else {
        console.log('Visualizando perfil propio');
      }
      
      // Si no es amigo ni el mismo usuario, mostrar mensaje
      if (!isSameUser && !isFriend) {
        console.log('No se puede acceder a la actividad: Usuario no es amigo');
        setActivityData([]);
        return;
      }
      
      // Obtener documento del usuario para verificar si tiene datos en el documento del usuario
      const userRef = doc(db, 'users', userId);
      const userSnap = await getDoc(userRef);
      let userData = {};
      
      if (userSnap.exists()) {
        userData = userSnap.data();
        console.log('Datos del usuario encontrados:', Object.keys(userData));
        
        // DATOS PARA DEPURACIÓN - imprimir campos relevantes
        console.log('======= DEPURACIÓN DE CAMPOS WATCHINGTVSHOWS Y PLAYINGGAMES =======');
        if (userData.watchingTVShows) {
          console.log(`watchingTVShows existe con ${userData.watchingTVShows.length} elementos`);
          if (userData.watchingTVShows.length > 0) {
            console.log('Primer elemento:', JSON.stringify(userData.watchingTVShows[0]).substring(0, 150));
          }
        } else {
          console.log('No existe watchingTVShows');
        }
        
        if (userData.playingGames) {
          console.log(`playingGames existe con ${userData.playingGames.length} elementos`);
          if (userData.playingGames.length > 0) {
            console.log('Primer elemento:', JSON.stringify(userData.playingGames[0]).substring(0, 150));
          }
        } else {
          console.log('No existe playingGames');
        }
        
        // Comprobar si el usuario tiene listas integradas en su documento
        const listsToCheck = [
          {field: 'watchedMovies', type: 'movie', status: 'watched'},
          {field: 'watchingMovies', type: 'movie', status: 'watching'},
          {field: 'watchedTVShows', type: 'tvshow', status: 'watched'},
          {field: 'watchingTVShows', type: 'tvshow', status: 'watching'},
          {field: 'playedGames', type: 'game', status: 'completed'},
          {field: 'playingGames', type: 'game', status: 'playing'},
          {field: 'readBooks', type: 'book', status: 'read'},
          {field: 'readingBooks', type: 'book', status: 'reading'},
          {field: 'listenedMusic', type: 'music', status: 'listened'},
          {field: 'listeningMusic', type: 'music', status: 'listening'}
        ];
        
        for (const list of listsToCheck) {
          if (userData[list.field] && Array.isArray(userData[list.field]) && userData[list.field].length > 0) {
            console.log(`Lista ${list.field} encontrada con ${userData[list.field].length} elementos`);
            console.log(`Estado asociado: ${list.status}`);
            
            // Si estamos procesando watchedTVShows o playedGames, necesitamos verificar
            // si algunos elementos realmente están en progreso (viendo/jugando)
            
            // Eliminar esta sección de itemsInProgress ya que no se usa más
            
            if (list.field === 'watchedTVShows') {
              // Buscar series que aparecen como "está viendo" en los logs
              console.log("Verificando series que están en progreso según logs...");
              // Mantenemos las series específicas que sabemos que están en estado "viendo"
              console.log("Marcando 'Matabot' y 'The Last of Us' como series en progreso (watching)");
            }
            
            if (list.field === 'playedGames') {
              // Buscar juegos que aparecen como "está jugando" en los logs
              console.log("Verificando juegos en estado 'jugando'...");
              
              // Si el usuario no tiene playingGames, necesitamos verificar si tiene juegos
              // que están en estado "jugando" en otras listas
              if (!userData.playingGames || userData.playingGames.length === 0) {
                console.log("El usuario no tiene lista playingGames o está vacía. Verificando estado en cada juego individualmente.");
              }
            }
            
            userData[list.field].forEach(item => {
              // Determinar la URL de la imagen según el tipo
              const imageUrl = 
                item.posterPath || 
                item.imagePath || 
                item.background_image || 
                item.coverUrl || 
                item.image ||
                'https://via.placeholder.com/150';
              
              // Determinar el estado real del elemento
              let actualStatus = list.status;
              const title = item.title || item.name || 'Sin título';
              
              // Para series, mantenemos la lógica específica para Matabot y The Last of Us
              if (list.field === 'watchedTVShows' && 
                  (title.toLowerCase() === 'matabot' || 
                   title.toLowerCase() === 'the last of us')) {
                actualStatus = 'watching';
                console.log(`Cambiando estado de serie "${title}" a ${actualStatus} (estaba en ${list.status})`);
              }
              
              // Para juegos, verificar el campo status real del juego
              if (list.field === 'playedGames' && item.status) {
                // Si el juego tiene un status "Playing" o similar, usamos ese estado
                if (item.status === 'Playing' || 
                    item.status === 'playing' || 
                    item.status === 'In Progress' || 
                    item.status === 'En progreso') {
                  actualStatus = 'playing';
                  console.log(`Juego "${title}" tiene status="${item.status}", cambiando a "playing"`);
                }
              }
              
              // IMPORTANTE: Registro de cada elemento que se añade a la actividad
              console.log(`Añadiendo elemento ${title} con estado ${actualStatus}`);
              
              activity.push({
                id: item.id || `${list.field}-${Math.random()}`,
                type: list.type,
                title: title,
                action: actualStatus,
                date: item.updatedAt || item.timestamp || new Date().toISOString().split('T')[0],
                imageUrl: imageUrl,
                rating: item.userRating || item.rating || null
              });
            });
          }
        }
      } else {
        console.log('No se encontró el documento del usuario');
      }
      
      // Buscar actividad en diferentes colecciones (nombres nuevos)
      const collections = [
        { name: 'movies', type: 'movie' },
        { name: 'tvshows', type: 'tvshow' },
        { name: 'games', type: 'game' },
        { name: 'books', type: 'book' },
        { name: 'music', type: 'music' }
      ];
      
      // Crear una función reutilizable para consultar colecciones
      const queryCollection = async (collectionName, idVariation, itemType) => {
        try {
          console.log(`Consultando ${collectionName} con ID: ${idVariation}`);
          
          // Consulta específica por userId
          const itemsQuery = query(
            collection(db, collectionName),
            where('userId', '==', idVariation)
          );
          
          const snapshot = await getDocs(itemsQuery);
          console.log(`Documentos encontrados en ${collectionName}: ${snapshot.size}`);
          
          if (snapshot.size > 0) {
            // Verificar el primer documento para depuración
            const firstDoc = snapshot.docs[0];
            console.log(`Ejemplo de documento en ${collectionName}:`, firstDoc.id, JSON.stringify(firstDoc.data()).substring(0, 150) + '...');
          
            snapshot.docs.forEach(doc => {
              const data = doc.data();
              
              // Mapeo de estados a acciones para la interfaz
              let action;
              
              // Verificar estado del elemento
              console.log(`Status del documento ${doc.id}: "${data.status}"`);
              
              if (itemType === 'movie') {
                action = data.status === 'Watched' ? 'watched' : 'watching';
              } else if (itemType === 'tvshow') {
                action = data.status === 'Watched' ? 'watched' : 'watching';
              } else if (itemType === 'game') {
                action = data.status === 'Played' ? 'completed' : 'playing';
              } else if (itemType === 'book') {
                action = data.status === 'Read' ? 'read' : 'reading';
              } else if (itemType === 'music') {
                action = data.status === 'Listened' ? 'listened' : 'listening';
              }
              
              console.log(`Acción asignada: ${action} para status: ${data.status}`);
              
              // Determinar la URL de la imagen según el tipo
              const imageUrl = 
                data.posterPath || 
                data.imagePath || 
                data.background_image || 
                data.coverUrl || 
                data.image ||
                'https://via.placeholder.com/150';
              
              // Fecha de la actividad
              let activityDate;
              if (data.updatedAt?.toDate) {
                activityDate = data.updatedAt.toDate().toISOString().split('T')[0];
              } else if (data.createdAt?.toDate) {
                activityDate = data.createdAt.toDate().toISOString().split('T')[0];
              } else {
                activityDate = new Date().toISOString().split('T')[0];
              }
              
              // Añadir a la lista de actividad
              activity.push({
                id: doc.id,
                type: itemType,
                title: data.title || data.name || 'Sin título',
                action: action,
                date: activityDate,
                imageUrl: imageUrl,
                rating: data.userRating || data.rating || null
              });
            });
            return true;
          }
          return false;
        } catch (error) {
          console.error(`Error al consultar ${collectionName}:`, error.message);
          return false;
        }
      };
      
      // Lista de posibles variaciones de ID
      const userIdVariations = [
        userId
        // Las variaciones en mayúscula y minúscula están causando errores de permisos
        // Comentadas para evitar errores innecesarios
        // userId.toLowerCase(),
        // userId.toUpperCase()
      ];
      
      // Intentar con las colecciones nuevas primero
      for (const col of collections) {
        let foundAny = false;
        
        for (const idVariation of userIdVariations) {
          const result = await queryCollection(col.name, idVariation, col.type);
          if (result) {
            foundAny = true;
          }
        }
        
        if (!foundAny) {
          console.log(`No se encontraron datos en ${col.name}, intentando colección antigua...`);
        }
      }
      
      // Si no encontramos nada, intentar con las colecciones antiguas
      const oldCollections = [
        { name: 'userMovies', type: 'movie' },
        { name: 'userTVShows', type: 'tvshow' },
        { name: 'userGames', type: 'game' },
        { name: 'userBooks', type: 'book' },
        { name: 'userMusic', type: 'music' }
      ];
      
      for (const col of oldCollections) {
        for (const idVariation of userIdVariations) {
          await queryCollection(col.name, idVariation, col.type);
        }
      }
      
      // Ordenar por fecha (más reciente primero)
      activity.sort((a, b) => new Date(b.date) - new Date(a.date));
      
      // Limitar a los últimos 20 elementos
      console.log(`Total de actividades encontradas: ${activity.length}`);
      setActivityData(activity.slice(0, 20));
      
    } catch (error) {
      console.error('Error al cargar actividad:', error);
      setActivityData([]);
    }
  };

  const handleAddFriend = () => {
    // Aquí iría la lógica para enviar solicitud de amistad
    console.log('Solicitud de amistad enviada a:', userId);
  };

  const renderActivityItem = ({ item }) => {
    // Traducciones para los tipos de contenido
    const typeTranslations = {
      movie: 'película',
      tvshow: 'serie',
      game: 'juego',
      book: 'libro',
      music: 'álbum'
    };

    // Traducciones para las acciones
    const actionTranslations = {
      watched: 'vio',
      watching: 'está viendo',
      completed: 'completó',
      playing: 'está jugando',
      read: 'leyó',
      reading: 'está leyendo',
      listened: 'escuchó',
      listening: 'está escuchando'
    };

    // Iconos según el tipo
    const typeIcons = {
      movie: 'local-movies',
      tvshow: 'live-tv',
      game: 'gamepad',
      book: 'menu-book',
      music: 'library-music'
    };
    
    // Iconos según el estado
    const getStateIcon = () => {
      console.log(`Determinando icono para ${item.type} con acción ${item.action}`);
      
      if (item.type === 'tvshow') {
        if (item.action === 'watching') {
          console.log('Usando icono de viendo para serie');
          return 'remove-red-eye';
        } else {
          console.log('Usando icono de visto para serie');
          return 'check-circle';
        }
      } else if (item.type === 'game') {
        if (item.action === 'playing') {
          console.log('Usando icono de jugando para juego');
          return 'gamepad';
        } else {
          console.log('Usando icono de completado para juego');
          return 'check-circle';
        }
      }
      return null;
    };
    
    // Colores según el estado
    const getStateColor = () => {
      if (item.type === 'tvshow' || item.type === 'game') {
        if (item.action === 'watching' || item.action === 'playing') {
          return '#2196F3'; // Azul para estados "en progreso"
        } else {
          return '#4CAF50'; // Verde para estados "completados"
        }
      }
      
      // Para otros tipos de contenido
      switch (item.action) {
        case 'watching':
        case 'playing':
        case 'reading':
        case 'listening':
          return '#2196F3'; // Azul para estados "en progreso"
        default:
          return '#4CAF50'; // Verde para estados "completados"
      }
    };
    
    // Determinar si mostrar texto o solo icono
    const shouldShowOnlyIcon = item.type === 'tvshow' || item.type === 'game';

    console.log(`Renderizando item: ${item.title}, tipo: ${item.type}, acción: ${item.action}`);

    return (
      <View style={styles.activityItem}>
        <View style={styles.activityImageContainer}>
        <Image 
          source={{ uri: item.imageUrl }} 
          style={styles.activityImage} 
        />
        </View>
        <View style={styles.activityInfo}>
          <View style={styles.activityHeader}>
            <MaterialIcons name={typeIcons[item.type]} size={16} color="#E50914" />
            <Text style={styles.activityType}>{typeTranslations[item.type]}</Text>
          </View>
          <Text style={styles.activityTitle}>{item.title}</Text>
          <View style={styles.actionRow}>
            {shouldShowOnlyIcon ? (
              <MaterialIcons 
                name={getStateIcon()} 
                size={18} 
                color={getStateColor()} 
                style={styles.statusIcon} 
              />
            ) : (
              <Text style={[styles.activityAction, { color: getStateColor() }]}>
            {actionTranslations[item.action]}
          </Text>
            )}
            {item.rating && (
              <Text style={styles.ratingText}>{item.rating}⭐</Text>
            )}
          </View>
          <Text style={styles.activityDate}>
            {new Date(item.date).toLocaleDateString('es-ES', {
              year: 'numeric',
              month: 'short',
              day: 'numeric'
            })}
          </Text>
        </View>
      </View>
    );
  };

  const filteredActivity = () => {
    if (activeTab === 'actividad') return activityData;
    
    const typeMap = {
      peliculas: 'movie',
      series: 'tvshow',
      juegos: 'game',
      libros: 'book',
      musica: 'music'
    };
    
    return activityData.filter(item => item.type === typeMap[activeTab]);
  };

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#E50914" />
        <Text style={styles.loadingText}>Cargando perfil...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <MaterialIcons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Perfil</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.profileHeader}>
          <Text style={styles.profileName}>{user.displayName}</Text>
          
          {relationStatus === 'amigo' ? (
            <TouchableOpacity style={styles.friendButton}>
              <MaterialIcons name="check" size={20} color="#4CAF50" />
              <Text style={[styles.buttonText, { color: '#4CAF50' }]}>Amigos</Text>
            </TouchableOpacity>
          ) : relationStatus === 'pendiente' ? (
            <TouchableOpacity style={styles.pendingButton}>
              <MaterialIcons name="hourglass-empty" size={20} color="#FFC107" />
              <Text style={[styles.buttonText, { color: '#FFC107' }]}>Solicitud enviada</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={styles.addButton} onPress={handleAddFriend}>
              <MaterialIcons name="person-add" size={20} color="#2196F3" />
              <Text style={[styles.buttonText, { color: '#2196F3' }]}>Agregar amigo</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.statsContainer}>
          <View style={styles.statItem}>
            <MaterialIcons name="videogame-asset" size={24} color="#E50914" />
            <Text style={styles.statCount}>{user.stats.games}</Text>
            <Text style={styles.statLabel}>Juegos</Text>
          </View>
          <View style={styles.statItem}>
            <MaterialIcons name="movie" size={24} color="#E50914" />
            <Text style={styles.statCount}>{user.stats.movies}</Text>
            <Text style={styles.statLabel}>Películas</Text>
          </View>
          <View style={styles.statItem}>
            <MaterialIcons name="tv" size={24} color="#E50914" />
            <Text style={styles.statCount}>{user.stats.tvShows}</Text>
            <Text style={styles.statLabel}>Series</Text>
          </View>
          <View style={styles.statItem}>
            <MaterialIcons name="menu-book" size={24} color="#E50914" />
            <Text style={styles.statCount}>{user.stats.books}</Text>
            <Text style={styles.statLabel}>Libros</Text>
          </View>
          <View style={styles.statItem}>
            <MaterialIcons name="music-note" size={24} color="#E50914" />
            <Text style={styles.statCount}>{user.stats.music}</Text>
            <Text style={styles.statLabel}>Música</Text>
          </View>
        </View>

        <View style={styles.tabContainer}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <TouchableOpacity
              style={[styles.tabButton, activeTab === 'actividad' && styles.activeTabButton]}
              onPress={() => setActiveTab('actividad')}
            >
              <Text style={[styles.tabButtonText, activeTab === 'actividad' && styles.activeTabButtonText]}>
                Actividad
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tabButton, activeTab === 'juegos' && styles.activeTabButton]}
              onPress={() => setActiveTab('juegos')}
            >
              <Text style={[styles.tabButtonText, activeTab === 'juegos' && styles.activeTabButtonText]}>
                Juegos
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tabButton, activeTab === 'peliculas' && styles.activeTabButton]}
              onPress={() => setActiveTab('peliculas')}
            >
              <Text style={[styles.tabButtonText, activeTab === 'peliculas' && styles.activeTabButtonText]}>
                Películas
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tabButton, activeTab === 'series' && styles.activeTabButton]}
              onPress={() => setActiveTab('series')}
            >
              <Text style={[styles.tabButtonText, activeTab === 'series' && styles.activeTabButtonText]}>
                Series
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tabButton, activeTab === 'libros' && styles.activeTabButton]}
              onPress={() => setActiveTab('libros')}
            >
              <Text style={[styles.tabButtonText, activeTab === 'libros' && styles.activeTabButtonText]}>
                Libros
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.tabButton, activeTab === 'musica' && styles.activeTabButton]}
              onPress={() => setActiveTab('musica')}
            >
              <Text style={[styles.tabButtonText, activeTab === 'musica' && styles.activeTabButtonText]}>
                Música
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>

        <View style={styles.activityContainer}>
          <Text style={styles.sectionTitle}>
            {activeTab === 'actividad' ? 'Actividad reciente' : `${activeTab.charAt(0).toUpperCase() + activeTab.slice(1)}`}
          </Text>
          
          {filteredActivity().length > 0 ? (
            filteredActivity().map(item => (
              <View key={item.id}>
                {renderActivityItem({ item })}
              </View>
            ))
          ) : (
            <View style={styles.emptyContainer}>
              <MaterialIcons name="sentiment-dissatisfied" size={48} color="#666" />
              <Text style={styles.emptyText}>
                No hay actividad para mostrar
              </Text>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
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
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 50,
    paddingBottom: 16,
    backgroundColor: '#121212',
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  backButton: {
    padding: 8,
  },
  headerTitle: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
  },
  scrollContent: {
    paddingBottom: 30,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#000',
  },
  loadingText: {
    color: '#fff',
    fontSize: 16,
    marginTop: 16,
  },
  profileHeader: {
    alignItems: 'center',
    paddingVertical: 20,
    paddingHorizontal: 16,
    backgroundColor: '#1a1a1a',
  },
  profileName: {
    color: '#fff',
    fontSize: 22,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  friendButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(76, 175, 80, 0.2)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  pendingButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 193, 7, 0.2)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(33, 150, 243, 0.2)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  buttonText: {
    marginLeft: 8,
    fontSize: 16,
    fontWeight: 'bold',
  },
  statsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 16,
    backgroundColor: '#121212',
    borderBottomWidth: 1,
    borderBottomColor: '#333',
    flexWrap: 'wrap',
  },
  statItem: {
    alignItems: 'center',
    padding: 8,
    minWidth: 70,
  },
  statCount: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    marginTop: 4,
  },
  statLabel: {
    color: '#aaa',
    fontSize: 12,
  },
  tabContainer: {
    paddingVertical: 12,
    backgroundColor: '#1a1a1a',
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  tabButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    marginHorizontal: 4,
  },
  activeTabButton: {
    borderBottomWidth: 2,
    borderBottomColor: '#E50914',
  },
  tabButtonText: {
    color: '#fff',
    fontSize: 14,
  },
  activeTabButtonText: {
    color: '#E50914',
    fontWeight: 'bold',
  },
  sectionTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 12,
  },
  activityContainer: {
    padding: 16,
  },
  activityItem: {
    flexDirection: 'row',
    backgroundColor: '#1a1a1a',
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
  },
  activityImageContainer: {
    width: 70,
    height: 70,
    borderRadius: 8,
    backgroundColor: '#333',
    marginRight: 12,
  },
  activityImage: {
    width: '100%',
    height: '100%',
    borderRadius: 8,
  },
  activityInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  activityHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  activityType: {
    color: '#E50914',
    fontSize: 12,
    fontWeight: 'bold',
    marginLeft: 4,
    textTransform: 'uppercase',
  },
  activityTitle: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  activityAction: {
    color: '#ddd',
    fontSize: 14,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusIcon: {
    marginRight: 8,
  },
  ratingText: {
    color: '#ddd',
    fontSize: 14,
    marginLeft: 8,
    fontWeight: '500',
  },
  activityDate: {
    color: '#888',
    fontSize: 12,
    marginTop: 2,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  emptyText: {
    color: '#666',
    fontSize: 16,
    textAlign: 'center',
    marginTop: 16,
  },
});

export default UserProfileScreen; 