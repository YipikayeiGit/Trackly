import React, { useState, useEffect, useRef } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  ScrollView, 
  TouchableOpacity, 
  Image, 
  ActivityIndicator,
  FlatList,
  TextInput,
  Modal,
  Alert,
  StatusBar,
  Platform
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { auth, db } from '../config/firebase';
import { 
  collection, 
  getDocs, 
  query, 
  where, 
  addDoc, 
  updateDoc, 
  doc, 
  getDoc,
  deleteDoc, 
  setDoc,
  arrayUnion,
  arrayRemove,
  serverTimestamp,
  orderBy,
  limit
} from 'firebase/firestore';
import { useTranslation } from '../i18n/useTranslation';
import { navigateToDetailsFromActivity } from '../utils/navigationUtils';
import SocialFeedFilters from '../components/SocialFeedFilters';
import { CATEGORIES } from '../constants/categories';
import { getMoviesByProvider, getTVShowsByProvider, PROVIDERS } from '../api/tmdbApi';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Definir una constante DEFAULT_BOOK_IMAGE con una URL válida
const DEFAULT_BOOK_IMAGE = 'https://via.placeholder.com/100x150?text=No+Image';

const SocialScreen = () => {
  const navigation = useNavigation();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [isLoading, setIsLoading] = useState(true);
  const [users, setUsers] = useState([]);
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [friendRequests, setFriendRequests] = useState([]);
  const [currentUserData, setCurrentUserData] = useState(null);
  const [friends, setFriends] = useState([]);
  const [recentActivity, setRecentActivity] = useState([]);
  const [showFriendsModal, setShowFriendsModal] = useState(false);
  const [forcedRefresh, setForcedRefresh] = useState(0);
  const [friendNames, setFriendNames] = useState({});
  
  // Estados para filtros del feed
  const [showFilters, setShowFilters] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedPlatform, setSelectedPlatform] = useState('ALL');
  const [selectedFriend, setSelectedFriend] = useState('ALL');
  const [filteredActivity, setFilteredActivity] = useState([]);
  const [isGuestUser, setIsGuestUser] = useState(false);

  // Función para filtrar actividad basada en los filtros seleccionados
  const applyFilters = async (activityData) => {
    let filtered = [...activityData];

    // Filtrar por amigo
    if (selectedFriend !== 'ALL') {
      filtered = filtered.filter(item => item.userId === selectedFriend);
    }

    // Filtrar por categoría
    if (selectedCategory !== 'ALL') {
      const categoryMap = {
        [CATEGORIES.MOVIES]: 'película',
        [CATEGORIES.TV]: 'serie',
        [CATEGORIES.GAMES]: 'juego',
        [CATEGORIES.BOOKS]: 'libro',
        [CATEGORIES.MUSIC]: 'música'
      };
      const categoryType = categoryMap[selectedCategory];
      filtered = filtered.filter(item => item.type === categoryType);
    }

    // Filtrar por plataforma (para películas y series) - USAR TMDB API COMO EN HOMESCREEN
    if (selectedPlatform !== 'ALL' && (selectedCategory === CATEGORIES.MOVIES || selectedCategory === CATEGORIES.TV)) {
      console.log(`\n🎯 FILTRADO POR PLATAFORMAS CON TMDB API: ${selectedPlatform}`);
      console.log(`📊 Actividades antes del filtro: ${filtered.length}`);
      
      // Usar el mismo mapeo de plataformas que HomeScreen
      const providerId = 
        selectedPlatform === 'NETFLIX' ? PROVIDERS.NETFLIX :
        selectedPlatform === 'PRIME' ? PROVIDERS.PRIME :
        selectedPlatform === 'DISNEY' ? PROVIDERS.DISNEY :
        selectedPlatform === 'APPLE_TV' ? PROVIDERS.APPLE_TV :
        null;
      
      if (!providerId) {
        console.log(`❌ Plataforma ${selectedPlatform} no soportada`);
        return filtered;
      }
      
      console.log(`🔍 Obteniendo contenido de plataforma ${selectedPlatform} (ID: ${providerId}) desde TMDB API`);
      
      try {
        // Obtener contenido de la plataforma usando la misma función que HomeScreen
        let platformContent = [];
        
        if (selectedCategory === CATEGORIES.MOVIES) {
          console.log('🎬 Obteniendo películas de la plataforma...');
          const response = await getMoviesByProvider(providerId, 1, 'popularity');
          platformContent = response.results || [];
        } else if (selectedCategory === CATEGORIES.TV) {
          console.log('📺 Obteniendo series de la plataforma...');
          const response = await getTVShowsByProvider(providerId, 1, 'popularity');
          platformContent = response.results || [];
        }
        
        console.log(`✅ Contenido obtenido de TMDB: ${platformContent.length} elementos`);
        
        // Crear un Set de títulos de la plataforma para comparación rápida
        const platformTitles = new Set();
        platformContent.forEach(item => {
          if (item.name) platformTitles.add(item.name.toLowerCase());
          if (item.title) platformTitles.add(item.title.toLowerCase());
          // También buscar por título original
          if (item.original_title) platformTitles.add(item.original_title.toLowerCase());
          if (item.original_name) platformTitles.add(item.original_name.toLowerCase());
        });
        
        console.log(`📋 Primeros títulos de la plataforma:`, Array.from(platformTitles).slice(0, 10));
        
        // Filtrar las actividades comparando con el contenido de la plataforma
        filtered = filtered.filter(item => {
          // Solo procesar películas y series
          if (item.type !== 'película' && item.type !== 'serie') {
            console.log(`⚠️ ${item.title}: No es película/serie, incluido por defecto`);
            return true;
          }
          
          const itemTitle = item.title.toLowerCase();
          const isAvailable = platformTitles.has(itemTitle);
          
          console.log(`${isAvailable ? '✅' : '❌'} ${item.title}: ${isAvailable ? `SÍ disponible en ${selectedPlatform}` : `NO disponible en ${selectedPlatform}`}`);
          
          return isAvailable;
        });
        
        console.log(`📊 Actividades después del filtro TMDB: ${filtered.length}`);
        
      } catch (error) {
        console.error('Error obteniendo contenido de plataforma:', error);
        console.log('⚠️ Fallback: incluyendo todo el contenido debido al error');
        // En caso de error, no filtrar para no romper la experiencia
      }
    }

    return filtered;
  };

  // Efecto para aplicar filtros cuando cambian
  useEffect(() => {
    const applyFiltersAsync = async () => {
      const filtered = await applyFilters(recentActivity);
      setFilteredActivity(filtered);
    };
    applyFiltersAsync();
  }, [recentActivity, selectedCategory, selectedPlatform, selectedFriend]);

  // Función para limpiar todos los filtros
  const clearAllFilters = () => {
    setSelectedCategory('ALL');
    setSelectedPlatform('ALL');
    setSelectedFriend('ALL');
  };

  // Función para formatear tiempos relativos
  const formatRelativeTime = (date) => {
    if (!date) return t('social.unknownDate');
    
    try {
      // Convertir a Date si es otro formato
      const dateObj = date instanceof Date ? date : new Date(date);
      
      // Verificar si la fecha es válida
      if (isNaN(dateObj.getTime())) {
        return t('social.unknownDate');
      }
      
      const now = new Date();
      const diffMs = now - dateObj;
      const diffSec = Math.floor(diffMs / 1000);
      const diffMin = Math.floor(diffSec / 60);
      const diffHour = Math.floor(diffMin / 60);
      const diffDay = Math.floor(diffHour / 24);
      
      if (diffSec < 60) {
        return t('social.fewSecondsAgo');
      } else if (diffMin < 60) {
        return diffMin === 1 ? t('social.oneMinuteAgo') : t('social.minutesAgo', { count: diffMin });
      } else if (diffHour < 24) {
        return diffHour === 1 ? t('social.oneHourAgo') : t('social.hoursAgo', { count: diffHour });
      } else if (diffDay < 7) {
        return diffDay === 1 ? t('social.oneDayAgo') : t('social.daysAgo', { count: diffDay });
      } else {
        // Formatear fecha
        const day = dateObj.getDate().toString().padStart(2, '0');
        const month = (dateObj.getMonth() + 1).toString().padStart(2, '0');
        const year = dateObj.getFullYear();
        return t('social.onDate', { date: `${day}/${month}/${year}` });
      }
    } catch (error) {
      console.error('Error formateando fecha:', error);
      return t('social.unknownDate');
    }
  };

  useEffect(() => {
    loadUserData();
    
    // Sincronizar solicitudes aceptadas
    syncAcceptedFriendRequests();
    
    // Cargar solicitudes pendientes enviadas
    loadPendingSentRequests();
    
    // Procesar actualizaciones pendientes de forma segura
    try {
      // Intentamos obtener actualizaciones pero capturamos el error antes de que rompa la UI
      processPendingFriendUpdates().catch(err => {
        console.log('No se pudieron procesar actualizaciones pendientes:', err.message);
      });
    } catch (e) {
      console.log('Error en el efecto principal:', e.message);
    }
  }, []);

  useEffect(() => {
    // Cargar actividad automáticamente al montar el componente
      loadActivityData();
  }, [friends]);

  // Verificar si el usuario es invitado
  useEffect(() => {
    const checkGuestUser = async () => {
      try {
        const isGuestStr = await AsyncStorage.getItem('isGuestUser');
        const isGuest = isGuestStr ? JSON.parse(isGuestStr) : false;
        setIsGuestUser(isGuest);
      } catch (error) {
        console.error('Error checking guest user:', error);
        setIsGuestUser(false);
      }
    };
    
    checkGuestUser();
  }, []);

  // Función para reparar datos de usuario con formato incorrecto
  const repairUserData = async (userId, userData) => {
    try {
      console.log('Iniciando reparación de datos para usuario:', userId);
      const userDocRef = doc(db, 'users', userId);
      
      // 1. Verificar y reparar el campo friends
      let needsUpdate = false;
      const updates = {};
      
      if (!userData.friends) {
        updates.friends = [];
        needsUpdate = true;
      } else if (!Array.isArray(userData.friends)) {
        updates.friends = [];
        needsUpdate = true;
        console.warn('El campo friends no es un array, reparando...');
      } else {
        // Filtrar solo IDs válidos (strings)
        const validFriends = userData.friends.filter(id => typeof id === 'string');
        if (validFriends.length !== userData.friends.length) {
          updates.friends = validFriends;
          needsUpdate = true;
          console.warn('Se encontraron amigos con formato incorrecto, reparando...');
        }
      }
      
      // 2. Aplicar reparaciones si es necesario
      if (needsUpdate) {
        console.log('Aplicando reparaciones a Firestore:', updates);
        await updateDoc(userDocRef, updates);
        return true;
      }
      
      return false;
    } catch (error) {
      console.error('Error al reparar datos de usuario:', error);
      return false;
    }
  };

  const loadUserData = async () => {
    try {
      setIsLoading(true);
      
      // Verificar que el usuario esté autenticado
      const currentUser = auth.currentUser;
      if (!currentUser) {
        console.error('No hay usuario autenticado');
        setIsLoading(false);
        return;
      }
      
      console.log('Cargando datos del usuario:', currentUser.uid);
      
      // Inicializar friends como array vacío para evitar errores
      setFriends([]);
      
      // Obtener datos del usuario actual
      try {
        const userDocRef = doc(db, 'users', currentUser.uid);
        const userDocSnap = await getDoc(userDocRef);
        
        if (!userDocSnap.exists()) {
          // Si no existe el documento, lo creamos con valores por defecto
          const userData = {
            displayName: currentUser.displayName || 'Usuario',
            email: currentUser.email,
            photoURL: currentUser.photoURL || '',
            friends: [],
            createdAt: serverTimestamp()
          };
          
          await setDoc(userDocRef, userData);
          setCurrentUserData(userData);
          setFriends([]);
          console.log('Creado perfil de usuario nuevo sin amigos');
        } else {
          const userData = userDocSnap.data();
          console.log('Datos de usuario obtenidos:', userData.displayName);
          
          // Intentar reparar datos si tienen formato incorrecto
          const wasRepaired = await repairUserData(currentUser.uid, userData);
          
          // Si hubo reparación, volver a cargar datos
          if (wasRepaired) {
            console.log('Se repararon datos del usuario, recargando...');
            const updatedDocSnap = await getDoc(userDocRef);
            if (updatedDocSnap.exists()) {
              const updatedData = updatedDocSnap.data();
              setCurrentUserData(updatedData);
              
              // Asegurarnos de que friends existe y es un array
              const userFriends = Array.isArray(updatedData.friends) 
                ? updatedData.friends 
                : [];
              
              console.log(`Amigos después de reparación: ${userFriends.length}`);  
              setFriends(userFriends);
              
              // Cargar datos de amigos
              await loadFriendsData(userFriends, userDocRef);
            }
          } else {
            setCurrentUserData(userData);
            
            // Asegurarnos de que friends existe y es un array
            let userFriends = [];
            if (userData && userData.friends) {
              if (Array.isArray(userData.friends)) {
                userFriends = userData.friends;
                console.log(`El usuario tiene ${userFriends.length} amigos`);
              } else {
                console.warn('friends no es un array en Firestore, corrigiendo...');
                // Corregir la estructura en Firestore
                await updateDoc(userDocRef, { friends: [] });
              }
            } else {
              // Inicializar el campo friends si no existe
              console.log('El campo friends no existe, inicializando...');
              await updateDoc(userDocRef, { friends: [] });
            }
            
            console.log(`Amigos obtenidos: ${userFriends.length} - [${userFriends.join(', ')}]`);
            setFriends(userFriends);
            
            // Cargar datos de amigos
            await loadFriendsData(userFriends, userDocRef);
            
            // Cargar nombres de amigos para el dropdown
            const names = await fetchFriendNames(userFriends);
            setFriendNames(names);
            console.log('Nombres de amigos cargados:', names);
          }
        }
      } catch (error) {
        console.error('Error al obtener datos del usuario:', error);
        // Inicializar con valores por defecto para evitar errores
        setCurrentUserData({});
        setFriends([]);
        setUsers([]);
      }
      
      // Cargar solicitudes
      await loadFriendRequests(currentUser);
      
    } catch (error) {
      console.error('Error al cargar datos del usuario:', error);
      // Inicializar todos los estados con valores seguros
      setCurrentUserData({});
      setFriends([]);
      setUsers([]);
      setFriendRequests([]);
    } finally {
      setIsLoading(false);
    }
  };
  
  // Función para cargar datos de amigos
  const loadFriendsData = async (userFriends, userDocRef) => {
    if (!Array.isArray(userFriends) || userFriends.length === 0) {
      setUsers([]);
      return;
    }
    
    // Filtrar solo IDs válidos
    const validFriends = userFriends.filter(id => typeof id === 'string');
    
    // Actualizar en Firestore si hay diferencias
    if (validFriends.length !== userFriends.length && userDocRef) {
      try {
        await updateDoc(userDocRef, { friends: validFriends });
      } catch (err) {
        console.error('Error al actualizar lista de amigos válidos:', err);
      }
    }
    
    if (validFriends.length === 0) {
      setUsers([]);
      return;
    }
    
    console.log('DEBUG - Cargando datos de amigos:', validFriends);
    
    const friendsData = [];
    for (const friendId of validFriends) {
      try {
        const friendDocRef = doc(db, 'users', friendId);
        const friendDocSnap = await getDoc(friendDocRef);
        
        if (friendDocSnap.exists()) {
          const friendData = friendDocSnap.data();
          
          // Depurar datos del amigo
          console.log(`DEBUG - Amigo ID: ${friendId} - Datos recibidos:`, friendData);
          console.log(`DEBUG - displayName: "${friendData.displayName}", name: "${friendData.name}"`);
          
          // Asegurarse de que todos los campos necesarios existan
          const processedFriendData = {
            id: friendId,
            displayName: friendData.displayName || friendData.name || 'Usuario',
            email: friendData.email || '',
            photoURL: friendData.photoURL || DEFAULT_BOOK_IMAGE,
            status: 'amigo',
            ...friendData  // Mantener todos los otros datos
          };
          
          console.log(`DEBUG - Nombre procesado final: "${processedFriendData.displayName}"`);
          
          friendsData.push(processedFriendData);
        } else {
          console.warn(`Amigo ${friendId} no existe, debe ser eliminado`);
          // No eliminamos aquí para evitar múltiples escrituras
        }
      } catch (err) {
        console.error(`Error al obtener amigo ${friendId}:`, err);
      }
    }
    
    // Verificar datos procesados antes de actualizar estado
    console.log('DEBUG - Datos de amigos procesados:');
    friendsData.forEach((friend, index) => {
      console.log(`${index + 1}. ID: ${friend.id}, Nombre: "${friend.displayName}"`);
    });
    
    setUsers(friendsData);
  };
  
  // Función para cargar solicitudes de amistad
  const loadFriendRequests = async (currentUser) => {
    try {
      const requestsRef = collection(db, 'friendRequests');
      const requestQuery = query(
        requestsRef, 
        where('receiverId', '==', currentUser.uid),
        where('status', '==', 'pendiente')
      );
      
      const requestsSnapshot = await getDocs(requestQuery);
      const pendingRequests = [];
      
      for (const requestDoc of requestsSnapshot.docs) {
        try {
          const requestData = requestDoc.data();
          console.log(`Procesando solicitud de amistad ID: ${requestDoc.id}, de usuario: ${requestData.senderId}`);
          
          // Obtener datos del remitente
          const senderDocRef = doc(db, 'users', requestData.senderId);
          const senderDocSnap = await getDoc(senderDocRef);
          
          if (senderDocSnap.exists()) {
            const senderData = senderDocSnap.data();
            console.log(`Datos del remitente: displayName="${senderData.displayName}", name="${senderData.name}", username="${senderData.username}"`);
            
            // Intentar obtener el mejor nombre posible, priorizando diferentes campos
            const senderName = senderData.displayName || senderData.username || senderData.name || 'Usuario';
            
            pendingRequests.push({
              id: requestDoc.id,
              senderName: senderName,
              senderId: requestData.senderId,
              senderPhotoURL: senderData.photoURL || DEFAULT_BOOK_IMAGE,
              status: 'pendiente',
              sentAt: requestData.createdAt?.toDate?.() || new Date()
            });
          } else {
            console.log(`No se encontró el documento del remitente: ${requestData.senderId}`);
          }
        } catch (err) {
          console.error('Error al procesar solicitud:', err);
        }
      }
      
      console.log(`Total de solicitudes de amistad pendientes: ${pendingRequests.length}`);
      setFriendRequests(pendingRequests);
    } catch (error) {
      console.error('Error al obtener solicitudes de amistad:', error);
      setFriendRequests([]);
    }
  };

  const handleSearch = async (text) => {
    setSearchQuery(text);
    
    if (text.trim().length === 0) {
      setSearchResults([]);
      return;
    }
    
    setIsSearching(true);
    
    try {
      // Buscar usuarios solo por displayName (no por email)
      const usersRef = collection(db, 'users');
      const usersSnapshot = await getDocs(usersRef);
      
      const currentUser = auth.currentUser;
      if (!currentUser) {
        setIsSearching(false);
        return;
      }
      
      // Filtrar usuarios que coincidan con la búsqueda solo por nombre
      const results = usersSnapshot.docs
        .map(doc => ({
          id: doc.id,
          ...doc.data()
        }))
        .filter(user => 
          user && 
          user.id !== currentUser.uid && 
          user.displayName && 
          user.displayName.toLowerCase().includes(text.toLowerCase())
        );
      
      // Asegurarse de que friends es un array de strings
      let safetyFriends = [];
      if (Array.isArray(friends)) {
        safetyFriends = friends.filter(id => typeof id === 'string');
      }
      
      // Corregir amigos en Firestore si es necesario
      if (friends.length !== safetyFriends.length) {
        const userDocRef = doc(db, 'users', currentUser.uid);
        await updateDoc(userDocRef, { friends: safetyFriends });
      }
      
      // Para cada usuario, determinar su estado en relación con el usuario actual
      const resultsWithStatus = await Promise.all(results.map(async (user) => {
        try {
          // Verificar si ya es amigo (solo verificar IDs válidos)
          if (safetyFriends.includes(user.id)) {
            return { ...user, status: 'amigo' };
          }
          
          // Verificar si hay una solicitud pendiente enviada
          const sentRequestQuery = query(
            collection(db, 'friendRequests'),
            where('senderId', '==', currentUser.uid),
            where('receiverId', '==', user.id),
            where('status', '==', 'pendiente')
          );
          
          const sentRequestSnapshot = await getDocs(sentRequestQuery);
          if (!sentRequestSnapshot.empty) {
            return { ...user, status: 'pendiente' };
          }
          
          // No es amigo ni tiene solicitud pendiente
          return { ...user, status: 'desconocido' };
        } catch (err) {
          console.error('Error al procesar estado de usuario:', err);
          return { ...user, status: 'desconocido' };
        }
      }));
      
      setSearchResults(resultsWithStatus);
    } catch (error) {
      console.error('Error al buscar usuarios:', error);
      setSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  // Corregir el nombre de la variable en la función
  const handleSendFriendRequest = async (userId, userName) => {
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        Alert.alert('Error', 'Debes iniciar sesión para enviar solicitudes de amistad.');
        return;
      }
      
      // Verificar si ya existe una solicitud
      const friendRequestsRef = collection(db, 'friendRequests');
      const existingRequestQuery = query(
        friendRequestsRef,
        where('senderId', '==', currentUser.uid),
        where('receiverId', '==', userId)
      );
      
      const existingRequestSnapshot = await getDocs(existingRequestQuery);
      
      if (!existingRequestSnapshot.empty) {
        // Verificar si ya fue aceptada
        const requestDoc = existingRequestSnapshot.docs[0];
        const requestData = requestDoc.data();
        
        if (requestData.status === 'aceptada') {
          console.log(`Solicitud ya aceptada por ${userName}, sincronizando amigos...`);
          
          // Actualizar la lista de amigos del remitente si no lo tiene
          const currentUserRef = doc(db, 'users', currentUser.uid);
          await updateDoc(currentUserRef, {
            friends: arrayUnion(userId)
          });
          
          // Actualizar el estado local
          setFriends(prev => {
            if (!Array.isArray(prev)) return [userId];
            return prev.includes(userId) ? prev : [...prev, userId];
          });
          
          // Obtener datos del usuario
          const userRef = doc(db, 'users', userId);
          const userSnap = await getDoc(userRef);
          
          if (userSnap.exists()) {
            const userData = userSnap.data();
            const friend = {
              id: userId,
              ...userData,
              status: 'amigo'
            };
            
            setUsers(prev => {
              const existingIndex = prev.findIndex(u => u.id === userId);
              if (existingIndex >= 0) {
                const updated = [...prev];
                updated[existingIndex] = { ...updated[existingIndex], status: 'amigo' };
                return updated;
              }
              return [...prev, friend];
            });
          }
          
          Alert.alert(
            'Ya sois amigos',
            `${userName} ya aceptó tu solicitud anteriormente. Ahora está en tu lista de amigos.`,
            [{ text: 'OK' }]
          );
          
          return;
        }
        
        if (requestData.status === 'pendiente') {
          Alert.alert(
            'Solicitud existente',
            `Ya enviaste una solicitud a ${userName}. Está pendiente de aceptación.`,
            [{ text: 'OK' }]
          );
          return;
        }
      }
      
      // Crear nueva solicitud de amistad en Firestore
      const docRef = await addDoc(friendRequestsRef, {
        senderId: currentUser.uid,
        receiverId: userId,
        status: 'pendiente',
        createdAt: serverTimestamp()
      });
      
      console.log(`Nueva solicitud de amistad creada con ID: ${docRef.id}`);
      
      // Actualizar estado local del usuario en los resultados de búsqueda
      setSearchResults(prev => 
        prev.map(user => 
          user.id === userId 
            ? { ...user, status: 'pendiente' } 
            : user
        )
      );
      
        // Obtener datos del usuario si no lo tenemos ya
      let userData = null;
        try {
          const userRef = doc(db, 'users', userId);
          const userSnap = await getDoc(userRef);
          
          if (userSnap.exists()) {
          userData = userSnap.data();
          }
        } catch (error) {
          console.error('Error al obtener datos del usuario para lista:', error);
        }
      
      // Crear objeto con todos los datos necesarios
      const newPendingUser = {
        id: userId,
        displayName: (userData?.displayName || userName || 'Usuario'),
        photoURL: (userData?.photoURL || DEFAULT_BOOK_IMAGE),
        status: 'pendiente',
        // Añadir información de la solicitud
        requestId: docRef.id,
        sentAt: new Date()
      };
      
      // Actualizar la lista de usuarios
      setUsers(prev => {
        // Verificar si el usuario ya existe en la lista
        const existingIndex = prev.findIndex(user => user.id === userId);
        
        if (existingIndex >= 0) {
          // Actualizar el usuario existente
          const updated = [...prev];
          updated[existingIndex] = { 
            ...updated[existingIndex], 
            status: 'pendiente',
            requestId: docRef.id,
            sentAt: new Date()
          };
          return updated;
      } else {
          // Añadir el nuevo usuario a la lista
          return [...prev, newPendingUser];
        }
      });
      
      // Forzar una actualización de la UI (útil para el caso de rerender)
      setForcedRefresh(prev => prev + 1);
      
      // Cerrar el modal de búsqueda
      setIsModalVisible(false);
      
      Alert.alert(
        'Solicitud enviada',
        `Se ha enviado una solicitud de amistad a ${userName}`,
        [{ text: 'OK' }]
      );
    } catch (error) {
      console.error('Error al enviar solicitud de amistad:', error);
      Alert.alert('Error', 'No se pudo enviar la solicitud. Inténtalo de nuevo.');
    }
  };
  
  // Nueva función para verificar y sincronizar amigos aceptados
  const syncAcceptedFriendRequests = async () => {
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) return;
      
      console.log('Sincronizando solicitudes aceptadas...');
      
      // Buscar solicitudes enviadas por el usuario actual que fueron aceptadas
      const sentRequestsRef = collection(db, 'friendRequests');
      const acceptedRequestsQuery = query(
        sentRequestsRef,
        where('senderId', '==', currentUser.uid),
        where('status', '==', 'aceptada')
      );
      
      const acceptedRequestsSnapshot = await getDocs(acceptedRequestsQuery);
      
      if (acceptedRequestsSnapshot.empty) {
        console.log('No hay solicitudes aceptadas pendientes de sincronizar');
        return;
      }
      
      console.log(`Encontradas ${acceptedRequestsSnapshot.docs.length} solicitudes aceptadas por sincronizar`);
      
      // Recuperar amigos actuales
      const userRef = doc(db, 'users', currentUser.uid);
      const userSnap = await getDoc(userRef);
      
      if (!userSnap.exists()) {
        console.warn('No se encontró el documento del usuario para sincronizar');
        return;
      }
      
      const userData = userSnap.data();
      const currentFriends = Array.isArray(userData.friends) ? userData.friends : [];
      const friendsToAdd = [];
      
      // Verificar qué amigos faltan por añadir
      for (const requestDoc of acceptedRequestsSnapshot.docs) {
        const requestData = requestDoc.data();
        const friendId = requestData.receiverId;
        
        if (!currentFriends.includes(friendId)) {
          console.log(`Añadiendo amigo ${friendId} que faltaba en la lista`);
          friendsToAdd.push(friendId);
        }
      }
      
      if (friendsToAdd.length === 0) {
        console.log('Todos los amigos ya estaban sincronizados');
        return;
      }
      
      // Actualizar la lista de amigos en Firestore
      for (const friendId of friendsToAdd) {
        await updateDoc(userRef, {
          friends: arrayUnion(friendId)
        });
      }
      
      console.log(`Sincronizados ${friendsToAdd.length} amigos faltantes`);
      
      // Recargar datos del usuario para reflejar los cambios
      loadUserData();
      
    } catch (error) {
      console.error('Error al sincronizar solicitudes aceptadas:', error);
    }
  };

  const handleAcceptFriendRequest = async (requestId, senderId, senderName) => {
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        Alert.alert('Error', 'Debes iniciar sesión para aceptar solicitudes');
        return;
      }
      
      console.log(`Aceptando solicitud: ${requestId} de usuario ${senderId}`);
      
      // 1. Verificar que la solicitud existe y está dirigida al usuario actual
      const requestRef = doc(db, 'friendRequests', requestId);
      const requestSnapshot = await getDoc(requestRef);
      
      if (!requestSnapshot.exists()) {
        Alert.alert('Error', 'La solicitud ya no existe o ha sido procesada');
        return;
      }
      
      const requestData = requestSnapshot.data();
      if (requestData.receiverId !== currentUser.uid) {
        Alert.alert('Error', 'No tienes permiso para aceptar esta solicitud');
        return;
      }
      
      // 2. Actualizar el estado de la solicitud
      try {
        await updateDoc(requestRef, {
          status: 'aceptada',
          updatedAt: serverTimestamp()
        });
        console.log('Solicitud marcada como aceptada');
      } catch (updateError) {
        console.error('Error al actualizar estado de solicitud:', updateError);
        Alert.alert('Error', 'No se pudo actualizar el estado de la solicitud');
        return;
      }
      
      // 3. Añadir el remitente a nuestra lista de amigos
      try {
        const currentUserRef = doc(db, 'users', currentUser.uid);
        const currentUserSnap = await getDoc(currentUserRef);
        
        if (!currentUserSnap.exists()) {
          throw new Error('Tu perfil de usuario no existe');
        }
        
        const userData = currentUserSnap.data();
        const userFriends = Array.isArray(userData.friends) ? userData.friends : [];
        
        // Solo añadir si no está ya en la lista
        if (!userFriends.includes(senderId)) {
          const updatedFriends = [...userFriends, senderId];
          
          await updateDoc(currentUserRef, { 
            friends: updatedFriends 
          });
          console.log(`Añadido ${senderId} a tu lista de amigos`);
        } else {
          console.log(`${senderId} ya estaba en tu lista de amigos`);
        }
      } catch (userUpdateError) {
        console.error('Error al actualizar tu lista de amigos:', userUpdateError);
        Alert.alert(
          'Advertencia', 
          'Solicitud aceptada, pero hubo un problema al actualizar tu lista de amigos. Intenta recargar la aplicación.'
        );
      }
      
      // 4. Actualizar UI
      setFriendRequests(prev => prev.filter(req => req.id !== requestId));
      
      // Si el amigo ya existe en la lista de usuarios
      const senderExists = users.some(user => user.id === senderId);
      if (senderExists) {
        setUsers(prev => 
          prev.map(user => 
            user.id === senderId 
              ? {...user, status: 'amigo'} 
              : user
          )
        );
      } else {
        // Intentar obtener datos del remitente para actualizar UI
        try {
          const senderRef = doc(db, 'users', senderId);
          const senderSnap = await getDoc(senderRef);
          
          if (senderSnap.exists()) {
            const senderData = senderSnap.data();
            setUsers(prev => [
              ...prev, 
              {
                id: senderId,
                displayName: senderData.displayName || 'Usuario',
                email: senderData.email || '',
                photoURL: senderData.photoURL || '',
                status: 'amigo'
              }
            ]);
          }
        } catch (fetchError) {
          console.error('Error al obtener datos del remitente:', fetchError);
        }
      }
      
      // 5. Actualizar localmente la lista de amigos
      if (!friends.includes(senderId)) {
        setFriends(prev => [...prev, senderId]);
      }
      
      // 6. Mostrar notificación de éxito
      Alert.alert(
        'Solicitud aceptada',
        `Ahora eres amigo de ${senderName}`,
        [{ text: 'OK' }]
      );
      
      // 7. Recargar datos después de un tiempo para mostrar cambios
      setTimeout(() => {
        loadUserData();
      }, 1000);
      
    } catch (error) {
      console.error('Error al aceptar solicitud de amistad:', error);
      Alert.alert('Error', `No se pudo procesar la solicitud: ${error.message}`);
    }
  };

  const handleRejectFriendRequest = async (requestId, senderName) => {
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        Alert.alert('Error', 'Debes iniciar sesión para rechazar solicitudes');
        return;
      }
      
      console.log(`Rechazando solicitud: ${requestId} de ${senderName}`);
      
      // Verificar que la solicitud existe y es para el usuario actual
      const requestRef = doc(db, 'friendRequests', requestId);
      const requestSnapshot = await getDoc(requestRef);
      
      if (!requestSnapshot.exists()) {
        throw new Error('La solicitud no existe');
      }
      
      const requestData = requestSnapshot.data();
      if (requestData.receiverId !== currentUser.uid) {
        throw new Error('No tienes permiso para rechazar esta solicitud');
      }
      
      // Actualizar el estado de la solicitud en Firestore
      await updateDoc(requestRef, {
        status: 'rechazada',
        updatedAt: serverTimestamp()
      });
      
      // Alternativa: Eliminar la solicitud completamente
      // await deleteDoc(requestRef);
      
      // Actualizar estado local eliminando la solicitud
      setFriendRequests(prev => prev.filter(req => req.id !== requestId));
      
      Alert.alert(
        'Solicitud rechazada',
        `Has rechazado la solicitud de ${senderName}`,
        [{ text: 'OK' }]
      );
    } catch (error) {
      console.error('Error al rechazar solicitud de amistad:', error);
      Alert.alert('Error', `No se pudo rechazar la solicitud: ${error.message}`);
    }
  };

  // Función para combinar todas las relaciones sociales
  const combineSocialRelations = () => {
    console.log('DEBUG - Combinando relaciones sociales');
    console.log(`DEBUG - Friends count: ${friends.length}`, friends);
    console.log(`DEBUG - Users count: ${users.length}`);
    console.log(`DEBUG - Friend requests count: ${friendRequests.length}`);
    
    // Verificar las solicitudes pendientes enviadas
    const pendingRequestsUsers = users.filter(user => 
      user && user.status === 'pendiente'
    );
    
    console.log(`DEBUG - Solicitudes pendientes enviadas en 'users': ${pendingRequestsUsers.length}`);
    pendingRequestsUsers.forEach((pendiente, index) => {
      console.log(`  ${index + 1}. Pendiente en 'users': ${pendiente.displayName || 'Sin nombre'} (${pendiente.id})`);
    });
    
    // Verificar si necesitamos cargar solicitudes pendientes enviadas
    if (pendingRequestsUsers.length === 0) {
      console.log('DEBUG - No hay solicitudes pendientes en la lista de usuarios, intentando cargar');
      loadPendingSentRequests();
    }
    
    // Primero combinamos amigos y solicitudes pendientes enviadas
    const friendsAndPending = users.map(user => {
      // Asignar estado explícito de amigo si el ID está en la lista de amigos
      if (Array.isArray(friends) && friends.includes(user.id) && user.status !== 'amigo') {
        return { ...user, status: 'amigo' };
      }
      return user;
    });
    
    // Obtener detalles de las solicitudes pendientes enviadas después del mapeo
    const updatedPendingRequestsUsers = friendsAndPending.filter(user => 
      user.status === 'pendiente'
    );
    
    console.log(`DEBUG - Solicitudes pendientes enviadas encontradas después del mapeo: ${updatedPendingRequestsUsers.length}`);
    
    // Convertir solicitudes recibidas a formato de usuario
    const receivedRequestsAsUsers = friendRequests.map(request => ({
      id: request.senderId,
      displayName: request.senderName,
      photoURL: request.senderPhotoURL,
      status: 'solicitud-recibida',
      originalRequestId: request.id,
      senderId: request.senderId,
      sentAt: request.sentAt
    }));
    
    // Combinar y ordenar: primero solicitudes recibidas, luego amigos, por último pendientes
    const combinedList = [
      ...receivedRequestsAsUsers, // Primero las solicitudes recibidas
      ...friendsAndPending.filter(user => user.status === 'amigo'), // Luego amigos
      ...updatedPendingRequestsUsers // Al final solicitudes enviadas pendientes
    ];
    
    console.log(`DEBUG - Lista combinada final: ${combinedList.length} elementos`);
    console.log(`DEBUG - Amigos: ${combinedList.filter(u => u.status === 'amigo').length}`);
    console.log(`DEBUG - Solicitudes recibidas: ${combinedList.filter(u => u.status === 'solicitud-recibida').length}`);
    console.log(`DEBUG - Solicitudes enviadas: ${combinedList.filter(u => u.status === 'pendiente').length}`);
    
    return combinedList;
  };
  
  // Función auxiliar para cargar solicitudes pendientes enviadas
  const loadPendingSentRequests = async () => {
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) return;
      
      console.log('Cargando solicitudes pendientes enviadas...');
      
      const friendRequestsRef = collection(db, 'friendRequests');
      const pendingSentRequestsQuery = query(
        friendRequestsRef,
        where('senderId', '==', currentUser.uid),
        where('status', '==', 'pendiente')
      );
      
      const pendingSentSnapshot = await getDocs(pendingSentRequestsQuery);
      console.log(`Solicitudes pendientes enviadas encontradas: ${pendingSentSnapshot.docs.length}`);
      
      // Para cada solicitud pendiente, obtener los datos del destinatario
      const pendingUsers = [];
      
      for (const requestDoc of pendingSentSnapshot.docs) {
        const requestData = requestDoc.data();
        const receiverId = requestData.receiverId;
        
        try {
          const receiverRef = doc(db, 'users', receiverId);
          const receiverSnap = await getDoc(receiverRef);
          
          if (receiverSnap.exists()) {
            const receiverData = receiverSnap.data();
            pendingUsers.push({
              id: receiverId,
              displayName: receiverData.displayName || 'Usuario',
              photoURL: receiverData.photoURL || DEFAULT_BOOK_IMAGE,
              status: 'pendiente',
              requestId: requestDoc.id,
              sentAt: requestData.createdAt?.toDate() || new Date()
            });
            console.log(`Añadido usuario pendiente: ${receiverData.displayName} (${receiverId})`);
          }
        } catch (error) {
          console.error(`Error al obtener datos del destinatario ${receiverId}:`, error);
        }
      }
      
      if (pendingUsers.length > 0) {
        // Actualizar la lista de usuarios para incluir solicitudes pendientes
        setUsers(prevUsers => {
          // Identificar qué usuarios ya están en la lista
          const existingUserIds = prevUsers.map(user => user.id);
          
          // Filtrar pendingUsers para no incluir duplicados
          const newPendingUsers = pendingUsers.filter(
            user => !existingUserIds.includes(user.id)
          );
          
          // Actualizar el estado de usuarios existentes a 'pendiente' si están en las solicitudes pendientes
          const updatedExistingUsers = prevUsers.map(user => {
            const pendingUser = pendingUsers.find(pu => pu.id === user.id);
            if (pendingUser) {
              return { ...user, status: 'pendiente', requestId: pendingUser.requestId, sentAt: pendingUser.sentAt };
            }
            return user;
          });
          
          // Combinar usuarios actualizados con nuevos usuarios pendientes
          return [...updatedExistingUsers, ...newPendingUsers];
        });
      }
    } catch (error) {
      console.error('Error al cargar solicitudes pendientes enviadas:', error);
    }
  };
  
  const renderUserItem = ({ item }) => {
    // Añadir log para ver cada elemento que intenta renderizar
    console.log('DEBUG - renderUserItem:', item);
    
    // Obtener el mejor nombre de usuario disponible 
    const displayName = item.displayName || item.name || t('social.defaultUser');
    
    // Renderizar según el tipo de relación
    if (item.status === 'solicitud-recibida') {
      // Solicitud recibida
      return (
        <View style={styles.userCard}>
          <View style={styles.userInfo}>
            <Text style={styles.userName}>{displayName}</Text>
            <Text style={styles.requestTimeText}>{t('social.friendRequest')}</Text>
          </View>
          <View style={styles.requestActions}>
            <View style={styles.requestButtonsContainer}>
              <TouchableOpacity 
                style={styles.circleButtonAccept}
                onPress={() => handleAcceptFriendRequest(item.originalRequestId, item.senderId, displayName)}
              >
                <Text><MaterialIcons name="check" size={22} color="#fff" /></Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={styles.circleButtonReject}
                onPress={() => handleRejectFriendRequest(item.originalRequestId, displayName)}
              >
                <Text><MaterialIcons name="close" size={22} color="#fff" /></Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      );
    }
    
    // Si tiene id pero no tiene status, asignarle status de amigo
    // Este es el caso que vemos en los logs, donde el status no está explícito
    const userStatus = item.status || (friends.includes(item.id) ? 'amigo' : 'desconocido');
    
    // Renderizado para solicitud pendiente enviada (enviada por nosotros a otro usuario)
    if (userStatus === 'pendiente') {
      const timeInfo = item.sentAt ? formatRelativeTime(item.sentAt) : t('social.sentRecently');
      
    return (
        <View style={styles.userCard}>
        <View style={styles.userInfo}>
          <Text style={styles.userName}>{displayName}</Text>
            <Text style={[styles.requestTimeText, { color: '#FFC107' }]}>
              {t('social.requestSent')} {timeInfo}
            </Text>
        </View>
          <View style={styles.pendingContainer}>
            <Text><MaterialIcons name="hourglass-empty" size={20} color="#FFC107" /></Text>
            <Text style={[styles.buttonText, { color: '#FFC107', marginLeft: 4 }]}>{t('social.pending')}</Text>
          </View>
        </View>
      );
    }
    
    // Usuario amigo
    if (userStatus === 'amigo') {
      return (
        <View style={styles.userCard}>
          <View style={styles.userInfo}>
            <Text style={styles.userName}>{displayName}</Text>
            <Text style={[styles.userEmail, { color: '#4CAF50' }]}>
              {t('social.friend')}
            </Text>
          </View>
          <View style={styles.friendIndicator}>
            <Text><MaterialIcons name="check" size={20} color="#4CAF50" /></Text>
            <Text style={[styles.buttonText, { color: '#4CAF50', marginLeft: 4 }]}>{t('social.friend')}</Text>
          </View>
        </View>
      );
    }
    
    // Usuario desconocido (para agregar)
    return (
      <View style={styles.userCard}>
        <View style={styles.userInfo}>
          <Text style={styles.userName}>{displayName}</Text>
        </View>
          <TouchableOpacity 
            style={styles.addButton}
            onPress={() => handleSendFriendRequest(item.id, displayName)}
          >
            <Text><MaterialIcons name="person-add" size={20} color="#2196F3" /></Text>
            <Text style={[styles.buttonText, { color: '#2196F3', marginLeft: 4 }]}>{t('social.add')}</Text>
          </TouchableOpacity>
      </View>
    );
  };

  const renderFriendRequestItem = ({ item }) => {
    // Obtener el mejor nombre de usuario disponible
    const displayName = item.senderName || t('social.defaultUser');
    
    return (
      <View style={styles.horizontalRequestCard}>
        <Image 
          source={{ uri: item.senderPhotoURL || DEFAULT_BOOK_IMAGE }} 
          style={styles.horizontalUserAvatar} 
        />
        <View style={styles.horizontalRequestInfo}>
          <Text style={styles.horizontalUserName} numberOfLines={1}>{displayName}</Text>
        </View>
        
        <View style={styles.horizontalRequestActions}>
          <TouchableOpacity 
            style={styles.horizontalAcceptButton}
            onPress={() => handleAcceptFriendRequest(item.id, item.senderId, displayName)}
          >
            <Text><MaterialIcons name="check" size={20} color="#4CAF50" /></Text>
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={styles.horizontalRejectButton}
            onPress={() => handleRejectFriendRequest(item.id, displayName)}
          >
            <Text><MaterialIcons name="close" size={20} color="#E50914" /></Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  // Nueva función para recargar los datos de los amigos cuando se abre el modal
  const handleOpenFriendsModal = async () => {
    console.log('DEBUG - Abriendo modal de amigos');
    console.log('DEBUG - Estado actual de friends:', friends);
    console.log('DEBUG - Estado actual de users:', users);
    
    // Forzar recarga de datos de usuario y amigos
    setIsLoading(true);
    
    try {
      // Obtener referencia al documento del usuario actual
      const currentUser = auth.currentUser;
      if (!currentUser) {
        console.log('No hay usuario autenticado');
        setIsLoading(false);
        return;
      }
      
      console.log('Recargando datos de usuario y amigos desde handleOpenFriendsModal');
      
      // Obtener datos frescos del usuario
      const userDocRef = doc(db, 'users', currentUser.uid);
      const userDocSnap = await getDoc(userDocRef);
      
      if (userDocSnap.exists()) {
        const userData = userDocSnap.data();
        console.log('Datos de usuario actualizados:', userData);
        
        // Actualizar friends con los datos más recientes
        const userFriends = Array.isArray(userData.friends) ? userData.friends : [];
        console.log('Lista de amigos actualizada:', userFriends);
        
        // Actualizar el estado con la lista más reciente
        setFriends(userFriends);
        
        // Obtener nombres de amigos para mostrar en la lista
        const names = await fetchFriendNames(userFriends);
        setFriendNames(names);
        console.log('Nombres de amigos obtenidos:', names);
        
        // Recargar datos de amigos
        if (userFriends.length > 0) {
          try {
            await loadFriendsData(userFriends, userDocRef);
            console.log('Recarga de datos de amigos completada');
          } catch (error) {
            console.error('Error al recargar amigos:', error);
          }
    } else {
          console.log('No hay amigos para cargar');
          setUsers([]);
        }
        
        // Cargar también las solicitudes de amistad enviadas pendientes
        const friendRequestsRef = collection(db, 'friendRequests');
        const pendingSentRequestsQuery = query(
          friendRequestsRef,
          where('senderId', '==', currentUser.uid),
          where('status', '==', 'pendiente')
        );
        
        const pendingSentSnapshot = await getDocs(pendingSentRequestsQuery);
        console.log(`Solicitudes pendientes enviadas: ${pendingSentSnapshot.docs.length}`);
        
        // Para cada solicitud pendiente, obtener los datos del destinatario
        const pendingUsers = [];
        
        for (const requestDoc of pendingSentSnapshot.docs) {
          const requestData = requestDoc.data();
          const receiverId = requestData.receiverId;
          
          try {
            const receiverRef = doc(db, 'users', receiverId);
            const receiverSnap = await getDoc(receiverRef);
            
            if (receiverSnap.exists()) {
              const receiverData = receiverSnap.data();
              pendingUsers.push({
                id: receiverId,
                displayName: receiverData.displayName || 'Usuario',
                status: 'pendiente',
                requestId: requestDoc.id,
                sentAt: requestData.createdAt?.toDate() || new Date()
              });
              console.log(`Añadido usuario pendiente: ${receiverData.displayName} (${receiverId})`);
            }
          } catch (error) {
            console.error(`Error al obtener datos del destinatario ${receiverId}:`, error);
          }
        }
        
        // Actualizar la lista de usuarios para incluir solicitudes pendientes
        setUsers(prevUsers => {
          // Identificar qué usuarios ya están en la lista
          const existingUserIds = prevUsers.map(user => user.id);
          
          // Filtrar pendingUsers para no incluir duplicados
          const newPendingUsers = pendingUsers.filter(
            user => !existingUserIds.includes(user.id)
          );
          
          // Actualizar el estado de usuarios existentes a 'pendiente' si están en las solicitudes pendientes
          const updatedExistingUsers = prevUsers.map(user => {
            const pendingUser = pendingUsers.find(pu => pu.id === user.id);
            if (pendingUser) {
              return { ...user, status: 'pendiente', requestId: pendingUser.requestId, sentAt: pendingUser.sentAt };
            }
            return user;
          });
          
          // Combinar usuarios actualizados con nuevos usuarios pendientes
          return [...updatedExistingUsers, ...newPendingUsers];
        });
      }
    } catch (error) {
      console.error('Error al recargar datos:', error);
    } finally {
      setIsLoading(false);
    }
    
    // Ver explícitamente qué amigos se ven y cuáles no
    if (Array.isArray(users) && users.length > 0) {
      console.log('DEPURACIÓN DE AMIGOS DISPONIBLES:');
      users.forEach((user, index) => {
        if (user) {
          console.log(`${index + 1}. ID: ${user.id}, Nombre: ${user.displayName || user.name || 'Sin nombre'}, Status: ${user.status || 'sin estado'}`);
        }
      });
      
      // Comprobar específicamente amigos que deben mostrarse
      const amigosVisibles = users.filter(user => user && (user.status === 'amigo' || friends.includes(user.id)));
      console.log(`Amigos que se mostrarán en la lista: ${amigosVisibles.length}`);
      amigosVisibles.forEach((amigo, index) => {
        console.log(`${index + 1}. Amigo visible: ${amigo.displayName || amigo.name || 'Sin nombre'} (${amigo.id})`);
      });
      
      // Comprobar específicamente solicitudes pendientes enviadas
      const pendientesVisibles = users.filter(user => user && user.status === 'pendiente');
      console.log(`Solicitudes pendientes enviadas: ${pendientesVisibles.length}`);
      pendientesVisibles.forEach((pendiente, index) => {
        console.log(`${index + 1}. Solicitud pendiente: ${pendiente.displayName || pendiente.name || 'Sin nombre'} (${pendiente.id})`);
      });
    }
    
    // Mostrar el modal después de todas las comprobaciones
    setShowFriendsModal(true);
  };

  // Función para cargar datos de actividad reciente
  const loadActivityData = async () => {
    try {
      setIsLoading(true);
      setRecentActivity([]); // Limpiar actividad anterior
      
      const currentUser = auth.currentUser;
      console.log('==== DEPURACIÓN DE ACTIVIDAD ====');
      console.log(`Usuario actual: ${currentUser?.uid}`);
      
      if (!currentUser || !Array.isArray(friends) || friends.length === 0) {
        console.log('No hay amigos para mostrar actividad:', friends);
        setRecentActivity([]);
        setIsLoading(false);
        return;
      }
      
      console.log(`Cargando actividad para ${friends.length} amigos:`, JSON.stringify(friends));
      
      // Array para almacenar toda la actividad
      let allActivity = [];
      
      // Obtener actividad para cada amigo
      for (const friendId of friends) {
        try {
          console.log(`\n--- Procesando amigo ID: ${friendId} ---`);
          
          // Verificar si el ID de amigo es válido
          if (!friendId || typeof friendId !== 'string') {
            console.warn(`ID de amigo no válido: ${friendId}`);
            continue;
          }
          
          // Obtener los datos del amigo primero para tener su información
          const friendRef = doc(db, 'users', friendId);
          const friendSnap = await getDoc(friendRef);
          
          if (!friendSnap.exists()) {
            console.warn(`No existe el usuario con ID: ${friendId}`);
            continue;
          }
          
          const userData = friendSnap.data();
          // Usar displayName para consistencia
          const displayName = userData.displayName || userData.name || 'Usuario';
          console.log(`Usuario encontrado: ${displayName}`);
          
          // Buscar actividad en diferentes colecciones (películas, series, juegos, etc.)
          const collections = [
            { name: 'movies', type: 'MOVIE', mappedCollection: 'userMovies' },
            { name: 'tvshows', type: 'TV', mappedCollection: 'userTVShows' },
            { name: 'games', type: 'GAME', mappedCollection: 'userGames' },
            { name: 'books', type: 'BOOK', mappedCollection: 'userBooks' },
            { name: 'music', type: 'MUSIC', mappedCollection: 'userMusic' }
          ];
          
          for (const collectionObj of collections) {
            try {
              const collectionName = collectionObj.name;
              const mediaType = collectionObj.type;
              
              console.log(`\nConsultando colección "${collectionName}" para usuario ${friendId}`);
              
              // Evitar conflicto entre la variable 'collection' y la función 'collection'
              // Usamos un nombre diferente para la variable del bucle (collectionObj)
              try {
                // Usar una consulta simple por userId
                const itemsRef = collection(db, collectionName);
                
                console.log(`Construyendo consulta: where userId == "${friendId}"`);
                const q = query(
                  itemsRef,
                  where('userId', '==', friendId)
                );
                
                console.log(`Ejecutando consulta...`);
                const querySnapshot = await getDocs(q);
                console.log(`Consulta completada: ${querySnapshot.docs.length} documentos encontrados`);
                
                // Imprimir estado y título de cada documento
                querySnapshot.docs.forEach((doc, idx) => {
                  const data = doc.data();
                  console.log(`  [${idx+1}] ID: ${doc.id}, Estado: ${data.status}, Título: "${data.title || 'Sin título'}"`);
                });
                
                // Mapeo de tipos de contenido
                const contentTypes = {
                  movies: 'película',
                  tvshows: 'serie',
                  games: 'juego',
                  books: 'libro',
                  music: 'música'
                };
                
                // Obtener los estados válidos para este tipo de medio basado en ITEM_STATUS
                // ITEM_STATUS tiene los valores reales que usamos en la aplicación (case sensitive)
                const validActivityStates = {
                  MOVIE: ['Watched'],
                  TV: ['Watching', 'Watched'],
                  GAME: ['Playing', 'Played'],
                  BOOK: ['Reading', 'Read'],
                  MUSIC: ['Listening', 'Listened']
                };
                
                // Estados a ignorar (watchlist)
                const ignoreStates = ['Watchlist', 'toWatch', 'toPlay', 'toRead', 'toListen'];
                
                // Mapeo de estados para mostrar en la UI
                const statusDisplay = {
                  Watched: 'vio',
                  Watching: 'está viendo',
                  Played: 'jugó',
                  Playing: 'está jugando',
                  Read: 'leyó',
                  Reading: 'está leyendo',
                  Listened: 'escuchó',
                  Listening: 'está escuchando'
                };
                
                // Iconos según el tipo de contenido
                const contentIcons = {
                  movies: 'movie',
                  tvshows: 'tv',
                  games: 'videogame-asset',
                  books: 'menu-book',
                  music: 'music-note'
                };
                
                // Procesar cada documento encontrado
                querySnapshot.docs.forEach(doc => {
                  const itemData = doc.data();
                  const status = itemData.status;
                  
                  // Ignorar elementos en lista de seguimiento
                  if (ignoreStates.includes(status)) {
                    console.log(`  - Ignorando "${itemData.title || 'Sin título'}" porque está en estado "${status}" (lista de seguimiento)`);
                    return;
                  }
                  
                  // Verificar si es un estado válido para actividad (exactamente como está en ITEM_STATUS)
                  if (!validActivityStates[mediaType] || !validActivityStates[mediaType].includes(status)) {
                    console.log(`  - Ignorando "${itemData.title || 'Sin título'}" porque su estado "${status}" no es un estado de actividad válido para ${mediaType}`);
                    console.log(`    Estados válidos para ${mediaType}: ${validActivityStates[mediaType].join(', ')}`);
                    return;
                  }
                  
                  const displayStatus = statusDisplay[status] || status;
                  console.log(`  + AÑADIENDO: "${itemData.title || 'Sin título'}" - Estado: ${displayStatus}`);
                  
                  // Obtener fecha de la actividad
                  let activityDate;
                  try {
                    if (itemData.updatedAt?.toDate) {
                      activityDate = itemData.updatedAt.toDate();
                      console.log(`    Fecha (updatedAt): ${activityDate.toLocaleString()}`);
                    } else if (itemData.updatedAt) {
                      activityDate = new Date(itemData.updatedAt);
                      console.log(`    Fecha (updatedAt): ${activityDate.toLocaleString()}`);
                    } else if (itemData.createdAt?.toDate) {
                      activityDate = itemData.createdAt.toDate();
                      console.log(`    Fecha (createdAt): ${activityDate.toLocaleString()}`);
                    } else if (itemData.timestamp) {
                      if (typeof itemData.timestamp === 'number') {
                        activityDate = new Date(itemData.timestamp);
                      } else if (typeof itemData.timestamp === 'string') {
                        activityDate = new Date(itemData.timestamp);
                      } else if (itemData.timestamp.toDate) {
                        activityDate = itemData.timestamp.toDate();
                      } else {
                        activityDate = new Date(itemData.timestamp);
                      }
                      console.log(`    Fecha (timestamp): ${activityDate.toLocaleString()}`);
                    } else if (itemData.date?.toDate) {
                      activityDate = itemData.date.toDate();
                    } else if (typeof itemData.date === 'string') {
                      activityDate = new Date(itemData.date);
                    } else if (typeof itemData.date === 'number') {
                      activityDate = new Date(itemData.date);
                    } else if (itemData.date) {
                      activityDate = new Date(itemData.date);
                    } else if (itemData.addedDate?.toDate) {
                      activityDate = itemData.addedDate.toDate();
                    } else if (typeof itemData.addedDate === 'string') {
                      activityDate = new Date(itemData.addedDate);
                    } else if (typeof itemData.addedDate === 'number') {
                      activityDate = new Date(itemData.addedDate);
                    } else if (itemData.addedDate) {
                      activityDate = new Date(itemData.addedDate);
                    } else {
                      console.log(`    No se encontró fecha válida, omitiendo elemento`);
                      return;
                    }
                  } catch (dateErr) {
                    console.warn(`    Error al procesar fecha: ${dateErr.message}, omitiendo elemento`);
                    return;
                  }
                  
                  // Imagen del contenido - diferentes campos posibles según el tipo
                  const imageUrl = 
                    itemData.background_image ||
                    itemData.poster_path ||
                    itemData.posterPath || 
                    itemData.imagePath || 
                    itemData.coverUrl || 
                    itemData.image ||
                    DEFAULT_BOOK_IMAGE;
                    
                  console.log(`    Imagen: ${imageUrl.substring(0, 30)}...`);
                  
                                      // Añadir a la lista de actividades
                  allActivity.push({
                    id: doc.id,
                    userId: friendId,
                    userName: userData.displayName || userData.name || 'Usuario',
                    userPhoto: userData.photoURL || DEFAULT_BOOK_IMAGE,
                    type: contentTypes[collectionName] || 'contenido',
                    typeIcon: contentIcons[collectionName] || 'star',
                                  title: itemData.title || itemData.name || t('social.noTitle'),
              name: itemData.name || itemData.title || t('social.noTitle'), // Asegurar campo name
                    status: displayStatus,
                    date: activityDate,
                    imageUrl: imageUrl || DEFAULT_BOOK_IMAGE,
                    background_image: imageUrl || DEFAULT_BOOK_IMAGE, // Campo principal de imagen
                    poster_path: itemData.poster_path || itemData.posterPath || imageUrl || DEFAULT_BOOK_IMAGE,
                    rating: itemData.userRating || null,
                    collection: collectionObj.mappedCollection || '',
                    // Añadir campos adicionales para mostrar correctamente en la pantalla de detalles
                    description: itemData.overview || itemData.description || itemData.description_raw || '',
                    description_raw: itemData.description_raw || itemData.description || itemData.overview || '',
                    genres: itemData.genres || (itemData.genre_ids ? itemData.genre_ids.map(id => ({id})) : []),
                    genre_ids: itemData.genre_ids || [],
                    release_date: itemData.release_date || itemData.releaseDate || itemData.first_air_date || '',
                    first_air_date: itemData.first_air_date || itemData.releaseDate || itemData.release_date || '',
                    vote_average: itemData.vote_average || itemData.imdb_rating * 2 || 0,
                    imdb_rating: itemData.imdb_rating || itemData.vote_average / 2 || (itemData.rating ? parseFloat(itemData.rating) : 0),
                    // Campos específicos por tipo de medio
                    ...(collectionName === 'movies' && {
                      backdrop_path: itemData.backdrop_path || itemData.poster_path || imageUrl || '',
                      poster_path: itemData.poster_path || imageUrl || '',
                      credits: itemData.credits || { cast: [], crew: [] },
                      videos: itemData.videos || { results: [] },
                      similar: itemData.similar || { results: [] },
                      recommendations: itemData.recommendations || { results: [] },
                      released: itemData.released || itemData.release_date || '',
                      // Incluir información de plataformas si está disponible
                      platforms: itemData.platforms || [],
                      providers: itemData.providers || [],
                      provider_id: itemData.provider_id || null,
                    }),
                    ...(collectionName === 'tvshows' && {
                      backdrop_path: itemData.backdrop_path || itemData.poster_path || imageUrl || '',
                      poster_path: itemData.poster_path || imageUrl || '',
                      seasons: itemData.seasons || [],
                      credits: itemData.credits || { cast: [], crew: [] },
                      videos: itemData.videos || { results: [] },
                      similar: itemData.similar || { results: [] },
                      recommendations: itemData.recommendations || { results: [] },
                      // Incluir información de plataformas si está disponible
                      platforms: itemData.platforms || [],
                      providers: itemData.providers || [],
                      provider_id: itemData.provider_id || null,
                    }),
                    ...(collectionName === 'games' && {
                      background_image: imageUrl || '',
                      platforms: itemData.platforms || [],
                      publishers: itemData.publishers || [{name: ""}],
                      developers: itemData.developers || [{name: ""}],
                      metacritic: itemData.metacritic || (itemData.rating ? parseFloat(itemData.rating) * 20 : 0),
                      tags: itemData.tags || [],
                      screenshots: itemData.screenshots || { results: [] },
                      description_raw: itemData.description_raw || itemData.description || '',
                      released: itemData.released || itemData.releaseDate || itemData.release_date || '',
                      esrb_rating: itemData.esrb_rating || { name: 'Not Rated' },
                      website: itemData.website || '',
                      playtime: itemData.playtime || 0,
                      ratings_count: itemData.ratings_count || 0
                    }),
                    ...(collectionName === 'books' && {
                      coverUrl: imageUrl || '',
                      authors: itemData.authors || [""],
                      categories: itemData.categories || [contentTypes[collectionName] || ''],
                      pageCount: itemData.pageCount || 0,
                      publisher: itemData.publisher || ""
                    }),
                    ...(collectionName === 'music' && {
                      cover_image: imageUrl || '',
                      imagePath: imageUrl || '',
                      artist: itemData.artist || "",
                      artists: itemData.artists || [{ name: itemData.artist || "" }],
                      tracks: itemData.tracks || { items: [] },
                      similar: itemData.similar || [],
                      description: itemData.description || '',
                      genres: itemData.genres || [],
                      background_image: imageUrl || '',
                      cover_image: imageUrl || '',
                      releaseDate: itemData.releaseDate || itemData.release_date || '',
                      release_date: itemData.release_date || itemData.releaseDate || '',
                      rating: itemData.rating ? parseFloat(itemData.rating) : 0
                    })
                  });
                });
              } catch (queryError) {
                console.error(`Error al consultar ${collectionName}: ${queryError.message}`);
              }
            } catch (collectionError) {
              console.error(`Error al cargar actividad de ${collectionObj.name}:`, collectionError.message);
            }
          }

          // También consultar colecciones sincronizadas con Firestore
          try {
            // El usuario también podría tener listas en formato Firebase
            if (userData.watchedMovies && userData.watchedMovies.length > 0) {
              console.log(`\nRevisando watchedMovies de Firestore: ${userData.watchedMovies.length} elementos`);
              
              userData.watchedMovies.forEach((movie) => {
                if (movie.status === 'Watched') {
                  console.log(`  [PELÍCULA-DEBUG] Procesando: "${movie.name || movie.title}"`);
                  console.log(`    - addedAt: ${movie.addedAt}`);
                  console.log(`    - timestamp: ${movie.timestamp}`);
                  console.log(`    - date: ${movie.date}`);
                  console.log(`    - addedDate: ${movie.addedDate}`);
                  console.log(`    - createdAt: ${movie.createdAt}`);
                  console.log(`    - updatedAt: ${movie.updatedAt}`);
                  
                  // Usar extractValidDate para obtener fecha válida, incluyendo addedAt
                  const activityDate = extractValidDate(movie, ['addedAt', 'timestamp', 'date', 'addedDate', 'createdAt', 'updatedAt']);
                  console.log(`    - Fecha extraída: ${activityDate ? activityDate.toLocaleString() : 'NULL'}`);
                  
                  // Si no hay fecha válida, omitir este elemento
                  if (!activityDate || activityDate === null) {
                    console.log(`  - OMITIENDO película "${movie.name}" porque no tiene fecha válida`);
                    return;
                  }
                  
                  console.log(`  + AÑADIENDO desde Firestore: "${movie.name}" - Estado: vio - Fecha: ${activityDate.toLocaleString()}`);
                  
                  allActivity.push({
                    id: `fb-movie-${movie.id}`,
                    userId: friendId,
                    userName: userData.displayName || userData.name || 'Usuario',
                    userPhoto: userData.photoURL || DEFAULT_BOOK_IMAGE,
                    type: 'película',
                    typeIcon: 'movie',
                                  title: movie.name || movie.title || t('social.noTitle'),
              name: movie.name || movie.title || t('social.noTitle'), // Asegurar campo name
                    status: 'vio',
                    date: activityDate,
                    imageUrl: movie.background_image || movie.poster_path || DEFAULT_BOOK_IMAGE,
                    background_image: movie.background_image || movie.poster_path || DEFAULT_BOOK_IMAGE, // Campo principal
                    poster_path: movie.poster_path || movie.background_image || DEFAULT_BOOK_IMAGE,
                    rating: movie.userRating || null,
                    collection: 'userMovies',
                    // Añadir campos adicionales para mostrar correctamente en la pantalla de detalles
                    description: movie.overview || movie.description || '',
                    genres: movie.genres || (movie.genre_ids ? movie.genre_ids.map(id => ({id})) : []),
                    genre_ids: movie.genre_ids || [],
                    release_date: movie.release_date || movie.releaseDate || '',
                    vote_average: movie.vote_average || movie.imdb_rating || (movie.rating ? parseFloat(movie.rating) * 2 : 0),
                    backdrop_path: movie.backdrop_path || movie.poster_path || movie.background_image || DEFAULT_BOOK_IMAGE,
                    poster_path: movie.poster_path || movie.background_image || DEFAULT_BOOK_IMAGE,
                    imdb_rating: movie.imdb_rating || movie.vote_average || (movie.rating ? parseFloat(movie.rating) : 0),
                    credits: movie.credits || { cast: [], crew: [] },
                    videos: movie.videos || { results: [] },
                    similar: movie.similar || { results: [] },
                    recommendations: movie.recommendations || { results: [] },
                    // Incluir información de plataformas si está disponible
                    platforms: movie.platforms || [],
                    providers: movie.providers || [],
                    provider_id: movie.provider_id || null
                  });
                }
              });
            }
            
            if (userData.watchedTVShows && userData.watchedTVShows.length > 0) {
              console.log(`\nRevisando watchedTVShows de Firestore: ${userData.watchedTVShows.length} elementos`);
              
              userData.watchedTVShows.forEach((show) => {
                if (show.status === 'Watched' || show.status === 'Watching') {
                  // Usar extractValidDate para obtener fecha válida
                  const activityDate = extractValidDate(show, ['addedAt', 'timestamp', 'date', 'addedDate', 'createdAt', 'updatedAt']);
                  
                  // Si no hay fecha válida, omitir este elemento
                  if (!activityDate || activityDate === null) {
                    console.log(`  - OMITIENDO serie "${show.name}" porque no tiene fecha válida`);
                    return;
                  }
                  
                  const statusText = show.status === 'Watched' ? 'vio' : 'está viendo';
                  console.log(`  + AÑADIENDO desde Firestore: "${show.name}" - Estado: ${statusText} - Fecha: ${activityDate.toLocaleString()}`);
                  
                  allActivity.push({
                    id: `fb-tv-${show.id}`,
                    userId: friendId,
                    userName: userData.displayName || userData.name || 'Usuario',
                    userPhoto: userData.photoURL || DEFAULT_BOOK_IMAGE,
                    type: 'serie',
                    typeIcon: 'tv',
                                  title: show.name || show.title || t('social.noTitle'),
              name: show.name || show.title || t('social.noTitle'), // Asegurar campo name
                    status: statusText,
                    date: activityDate,
                    imageUrl: show.background_image || show.poster_path || DEFAULT_BOOK_IMAGE,
                    background_image: show.background_image || show.poster_path || DEFAULT_BOOK_IMAGE, // Campo principal
                    poster_path: show.poster_path || show.background_image || DEFAULT_BOOK_IMAGE,
                    rating: show.userRating || null,
                    collection: 'userTVShows',
                    // Añadir campos adicionales para mostrar correctamente en la pantalla de detalles
                    description: show.overview || show.description || '',
                    genres: show.genres || (show.genre_ids ? show.genre_ids.map(id => ({id})) : []),
                    genre_ids: show.genre_ids || [],
                    release_date: show.first_air_date || show.releaseDate || show.release_date || '',
                    first_air_date: show.first_air_date || show.releaseDate || show.release_date || '',
                    vote_average: show.vote_average || show.imdb_rating || (show.rating ? parseFloat(show.rating) * 2 : 0),
                    backdrop_path: show.backdrop_path || show.poster_path || show.background_image || DEFAULT_BOOK_IMAGE,
                    poster_path: show.poster_path || show.background_image || DEFAULT_BOOK_IMAGE,
                    imdb_rating: show.imdb_rating || show.vote_average || (show.rating ? parseFloat(show.rating) : 0),
                    seasons: show.seasons || [],
                    credits: show.credits || { cast: [], crew: [] },
                    videos: show.videos || { results: [] },
                    similar: show.similar || { results: [] },
                    recommendations: show.recommendations || { results: [] },
                    // Incluir información de plataformas si está disponible
                    platforms: show.platforms || [],
                    providers: show.providers || [],
                    provider_id: show.provider_id || null
                  });
                }
              });
            }
            
            // Añadir también para readBooks, playedGames y listenedMusic
            if (userData.readBooks && userData.readBooks.length > 0) {
              console.log(`\nRevisando readBooks de Firestore: ${userData.readBooks.length} elementos`);
              
              userData.readBooks.forEach((book) => {
                if (book.status === 'Read' || book.status === 'Reading') {
                  const activityDate = extractValidDate(book, ['addedAt', 'timestamp', 'date', 'addedDate', 'createdAt', 'updatedAt']);
                  
                  // Si no hay fecha válida, omitir este elemento
                  if (!activityDate || activityDate === null) {
                    console.log(`  - OMITIENDO libro "${book.name}" porque no tiene fecha válida`);
                    return;
                  }
                  
                  const statusText = book.status === 'Read' ? 'leyó' : 'está leyendo';
                  console.log(`  + AÑADIENDO desde Firestore: "${book.name}" - Estado: ${statusText} - Fecha: ${activityDate.toLocaleString()}`);
                  
                  allActivity.push({
                    id: `fb-book-${book.id}`,
                    userId: friendId,
                    userName: userData.displayName || userData.name || 'Usuario',
                    userPhoto: userData.photoURL || DEFAULT_BOOK_IMAGE,
                    type: 'libro',
                    typeIcon: 'menu-book',
                                  title: book.name || book.title || t('social.noTitle'),
              name: book.name || book.title || t('social.noTitle'), // Asegurar campo name
                    status: statusText,
                    date: activityDate,
                    imageUrl: book.background_image || book.coverUrl || DEFAULT_BOOK_IMAGE,
                    background_image: book.background_image || book.coverUrl || DEFAULT_BOOK_IMAGE, // Campo principal
                    coverUrl: book.coverUrl || book.background_image || DEFAULT_BOOK_IMAGE,
                    rating: book.userRating || null,
                    collection: 'userBooks',
                    // Añadir campos adicionales para mostrar correctamente en la pantalla de detalles
                    description: book.description || '',
                    genres: book.genres || [],
                    background_image: book.background_image || book.coverUrl || DEFAULT_BOOK_IMAGE,
                    coverUrl: book.coverUrl || book.background_image || DEFAULT_BOOK_IMAGE,
                    categories: book.categories || [book.genre] || ['libro'],
                    authors: book.authors || [""],
                    publishedDate: book.date ? new Date(book.date).toISOString().split('T')[0] : "",
                    publisher: book.publisher || "",
                    pageCount: book.pageCount || 0
                  });
                }
              });
            }
            
            if (userData.playedGames && userData.playedGames.length > 0) {
              console.log(`\nRevisando playedGames de Firestore: ${userData.playedGames.length} elementos`);
              
              userData.playedGames.forEach((game) => {
                if (game.status === 'Played' || game.status === 'Playing') {
                  const activityDate = extractValidDate(game, ['addedAt', 'timestamp', 'date', 'addedDate', 'createdAt', 'updatedAt']);
                  
                  // Si no hay fecha válida, omitir este elemento
                  if (!activityDate || activityDate === null) {
                    console.log(`  - OMITIENDO juego "${game.name}" porque no tiene fecha válida`);
                    return;
                  }
                  
                  const statusText = game.status === 'Played' ? 'jugó' : 'está jugando';
                  
                  // ARREGLO: Conservar el ID real del juego en un campo separado (game_id)
                  // y usarlo para crear un ID único para la actividad social
                  const gameId = game.id; // El ID real del juego
                  
                  console.log(`  + AÑADIENDO desde Firestore: "${game.name}" - Estado: ${statusText} - Fecha: ${activityDate.toLocaleString()}`);
                  console.log(`    ID original del juego: ${gameId}`);
                  
                  allActivity.push({
                    id: `fb-game-${gameId}`, // ID único para la actividad
                    userId: friendId,
                    userName: userData.displayName || userData.name || 'Usuario',
                    userPhoto: userData.photoURL || DEFAULT_BOOK_IMAGE,
                    type: 'juego',
                    typeIcon: 'videogame-asset',
                                  title: game.name || game.title || t('social.noTitle'),
              name: game.name || game.title || t('social.noTitle'), // Asegurar campo name
                    status: statusText,
                    date: activityDate,
                    imageUrl: game.background_image || DEFAULT_BOOK_IMAGE,
                    background_image: game.background_image || DEFAULT_BOOK_IMAGE, // Campo principal
                    rating: game.userRating || null,
                    collection: 'userGames',
                    // Añadir campos adicionales completos para mostrar correctamente en la pantalla de detalles
                    description: game.description || game.description_raw || 'No hay descripción disponible.',
                    description_raw: game.description_raw || game.description || 'No hay descripción disponible.',
                    genres: game.genres || [],
                    background_image: game.background_image || DEFAULT_BOOK_IMAGE,
                    platforms: game.platforms || [],
                    released: game.released || game.releaseDate || game.release_date || 'Fecha desconocida',
                    publishers: game.publishers || [{name: ""}],
                    developers: game.developers || [{name: ""}],
                    metacritic: game.metacritic || (game.rating ? parseFloat(game.rating) * 20 : 0),
                    tags: game.tags || [],
                    screenshots: game.screenshots || { results: [] },
                    similar: game.similar || { results: [] },
                    // Propiedades adicionales para asegurar compatibilidad completa
                    esrb_rating: game.esrb_rating || { name: 'Not Rated' },
                    website: game.website || '',
                    playtime: game.playtime || 0,
                    ratings_count: game.ratings_count || 0,
                    // CORREGIDO: NO sobrescribir rating, mantener solo userRating
                    // rating: game.rating || game.userRating || 0,  // ELIMINADO
                    vote_average: game.vote_average || (game.userRating ? game.userRating * 20 : 0) || 0,
                    // ARREGLO: Guardar el ID real para consultar la API
                    game_id: gameId // El ID real del juego para la API
                  });
                }
              });
            }
            
            if (userData.listenedMusic && userData.listenedMusic.length > 0) {
              console.log(`\nRevisando listenedMusic de Firestore: ${userData.listenedMusic.length} elementos`);
              
              userData.listenedMusic.forEach((music) => {
                if (music.status === 'Listened' || music.status === 'Listening') {
                  const activityDate = extractValidDate(music, ['addedAt', 'timestamp', 'date', 'addedDate', 'createdAt', 'updatedAt']);
                  
                  // Si no hay fecha válida, omitir este elemento
                  if (!activityDate || activityDate === null) {
                    console.log(`  - OMITIENDO música "${music.name}" porque no tiene fecha válida`);
                    return;
                  }
                  
                  const statusText = music.status === 'Listened' ? 'escuchó' : 'está escuchando';
                  console.log(`  + AÑADIENDO desde Firestore: "${music.name}" - Estado: ${statusText} - Fecha: ${activityDate.toLocaleString()}`);
                  
                  allActivity.push({
                    id: `fb-music-${music.id}`,
                    userId: friendId,
                    userName: userData.displayName || userData.name || 'Usuario',
                    userPhoto: userData.photoURL || DEFAULT_BOOK_IMAGE,
                    type: 'música',
                    typeIcon: 'music-note',
                                  title: music.name || music.title || t('social.noTitle'),
              name: music.name || music.title || t('social.noTitle'), // Asegurar campo name
                    status: statusText,
                    date: activityDate,
                    imageUrl: music.background_image || music.cover_image || music.imagePath || DEFAULT_BOOK_IMAGE,
                    background_image: music.background_image || music.cover_image || music.imagePath || DEFAULT_BOOK_IMAGE, // Campo principal
                    cover_image: music.cover_image || music.background_image || music.imagePath || DEFAULT_BOOK_IMAGE,
                    imagePath: music.imagePath || music.cover_image || music.background_image || DEFAULT_BOOK_IMAGE,
                    rating: music.userRating || null,
                    collection: 'userMusic',
                    // Añadir campos adicionales para mostrar correctamente en la pantalla de detalles
                    description: music.description || '',
                    genres: music.genres || [],
                    background_image: music.background_image || music.cover_image || music.imagePath || DEFAULT_BOOK_IMAGE,
                    cover_image: music.cover_image || music.background_image || music.imagePath || DEFAULT_BOOK_IMAGE,
                    imagePath: music.imagePath || music.cover_image || music.background_image || DEFAULT_BOOK_IMAGE,
                    artist: music.artist || "",
                    artists: music.artists || [{ name: music.artist || "" }],
                    releaseDate: music.releaseDate || music.release_date || '',
                    release_date: music.release_date || music.releaseDate || '',
                    tracks: music.tracks || { items: [] },
                    similar: music.similar || []
                  });
                }
              });
            }
          } catch (fbErr) {
            console.error(`Error al procesar datos de Firestore para ${friendId}:`, fbErr.message);
          }
          
        } catch (err) {
          console.error(`Error al cargar actividad del amigo ${friendId}:`, err.message);
        }
      }
      
      // Ordenar toda la actividad por fecha (más reciente primero)
      console.log(`\nOrdenando ${allActivity.length} actividades por fecha...`);
      allActivity.sort((a, b) => {
        // Solo incluimos elementos con fechas válidas en este punto
        const dateA = a.date instanceof Date && !isNaN(a.date.getTime()) ? a.date : new Date();
        const dateB = b.date instanceof Date && !isNaN(b.date.getTime()) ? b.date : new Date();
        return dateB - dateA;
      });
      
      console.log(`Total de actividades encontradas tras filtrado: ${allActivity.length}`);
      
      if (allActivity.length > 0) {
        console.log(`Mostrando las primeras 3 actividades:`);
        allActivity.slice(0, 3).forEach((act, idx) => {
          console.log(`${idx+1}. ${act.userName} ${act.status} "${act.title}" - ${act.date.toLocaleString()}`);
        });
      }
      
      // Si no hay actividad, solo registrar en consola
      if (allActivity.length === 0) {
        console.log('No se encontró actividad real para ningún amigo');
      }
      
      setRecentActivity(allActivity);
      console.log('==== FIN DEPURACIÓN ACTIVIDAD ====');
      
    } catch (error) {
      console.error('Error al cargar actividad:', error);
      setRecentActivity([]);
      Alert.alert(
        "Error",
        "Ha ocurrido un problema al cargar la actividad. Por favor, intenta de nuevo más tarde.",
        [{ text: "OK" }]
      );
    } finally {
      setIsLoading(false);
    }
  };

  const renderActivityItem = ({ item }) => {
    // Obtener estilo y texto según el estado
    const getStatusInfo = (status) => {
      const completedStates = ['vio', 'jugó', 'leyó', 'escuchó', 'completó'];
      const inProgressStates = ['está viendo', 'está jugando', 'está leyendo', 'está escuchando'];
      
      // Mejor mapeo de estados para la UI
      const displayStatus = {
        'vio': t('social.statusWatched'),
        'jugó': t('social.statusCompleted'),
        'leyó': t('social.statusRead'),
        'escuchó': t('social.statusListened'),
        'completó': t('social.statusCompleted'),
        'está viendo': t('social.statusWatching'),
        'está jugando': t('social.statusPlaying'),
        'está leyendo': t('social.statusReading'),
        'está escuchando': t('social.statusListening')
      };
      
      let icon, color, bgColor;
      
      if (completedStates.includes(status)) {
        icon = 'check-circle';
        color = '#4CAF50';
        bgColor = 'rgba(76, 175, 80, 0.15)';
      } else if (inProgressStates.includes(status)) {
        icon = 'play-circle-filled';
        color = '#2196F3';
        bgColor = 'rgba(33, 150, 243, 0.15)';
      } else {
        icon = 'info';
        color = '#FFF';
        bgColor = 'rgba(255, 255, 255, 0.1)';
      }
      
      return {
        text: displayStatus[status] || status || t('social.unknownStatus'),
        icon,
        color,
        bgColor
      };
    };
    
    // Asegurar que item y sus propiedades existen
    if (!item) {
      return null;
    }
    
    // Extraer y validar cada valor individualmente
    let displayName = t('social.defaultUser');
    if (item.userName && typeof item.userName === 'string') {
      displayName = item.userName.split('@')[0] || t('social.defaultUser');
    }
    
    let title = t('social.noTitle');
    if (item.title && typeof item.title === 'string') {
      title = item.title;
    } else if (item.title && typeof item.title !== 'string') {
      title = String(item.title);
    }
    
    let timeText = t('social.longTimeAgo');
    try {
      const formattedTime = formatRelativeTime(item.date);
      if (formattedTime && typeof formattedTime === 'string') {
        timeText = formattedTime;
      }
    } catch (e) {
      console.log('Error formatting time:', e);
    }
    
    const statusInfo = getStatusInfo(item?.status || '');
    let statusText = t('social.defaultStatus');
    if (statusInfo.text && typeof statusInfo.text === 'string') {
      statusText = statusInfo.text;
    }
    
    // Validar puntuación
    let shouldShowRating = false;
    let ratingText = '0';
    if (item.rating && !isNaN(parseFloat(item.rating))) {
      shouldShowRating = true;
      ratingText = String(Math.round(parseFloat(item.rating)));
    }
    
    const imageUrl = (item.imageUrl && typeof item.imageUrl === 'string') ? item.imageUrl : DEFAULT_BOOK_IMAGE;
    const typeIcon = (item.typeIcon && typeof item.typeIcon === 'string') ? item.typeIcon : 'star';
    
    // Función para manejar el tap en el elemento de actividad
    const handleActivityPress = () => {
      try {
        navigateToDetailsFromActivity(navigation, item);
      } catch (error) {
        console.error('Error navigating to details from activity:', error);
        Alert.alert(
          t('common.error'),
          t('social.navigationError') || 'No se pudo abrir los detalles de este elemento'
        );
      }
    };



        // Diseño horizontal tipo Steam/gaming platforms
    return (
      <TouchableOpacity 
        style={styles.horizontalActivityCard} 
        onPress={handleActivityPress}
        activeOpacity={0.8}
      >
        {/* Portada del contenido */}
        <View style={styles.posterContainer}>
          <Image 
            source={{ uri: imageUrl }} 
            style={styles.posterImage}
          />
          {/* Badge del tipo de contenido encima de la portada */}
          <View style={styles.contentTypeBadgeOverlay}>
            <MaterialIcons name={typeIcon} size={12} color="#fff" />
            <Text style={styles.contentTypeText}>
              {item.type === 'película' ? t('categories.movies').toUpperCase() : 
               item.type === 'serie' ? t('categories.tv').toUpperCase() : 
               item.type === 'juego' ? t('categories.games').toUpperCase() : 
               item.type === 'libro' ? t('categories.books').toUpperCase() : 
               item.type === 'música' ? t('categories.music').toUpperCase() : t('categories.movies').toUpperCase()}
            </Text>
          </View>
        </View>
        
        {/* Información del contenido a la derecha */}
        <View style={styles.contentInfoSection}>
          {/* Header con usuario y fecha */}
          <View style={styles.userActivityHeader}>
            <Text style={styles.userDisplayName}>{displayName}</Text>
            <Text style={styles.activityTime}>{timeText}</Text>
          </View>
          
          {/* Título del contenido */}
          <Text style={styles.horizontalContentTitle} numberOfLines={2}>
            {title}
          </Text>
          
                     {/* Descripción corta */}
           <Text style={styles.activityDescription} numberOfLines={2}>
            {(() => {
              // Buscar descripción en diferentes campos según el tipo
              let description = '';
              
              if (item.type === 'juego') {
                // Para juegos, buscar en description_raw primero
                description = item.description_raw || item.originalData?.description_raw || 
                             item.originalData?.description || item.originalData?.overview || 
                             item.originalData?.summary || item.originalData?.plot || 
                             item.originalData?.synopsis || '';
              } else if (item.type === 'libro') {
                // Para libros, buscar en description específicamente
                description = item.description || item.originalData?.description || 
                             item.originalData?.overview || item.originalData?.summary || 
                             item.originalData?.plot || item.originalData?.synopsis || '';
              } else {
                // Para películas, series y música
                description = item.originalData?.overview || item.originalData?.description || 
                             item.originalData?.summary || item.originalData?.plot || 
                             item.originalData?.synopsis || item.description || '';
              }
              
              // Si no hay descripción, mostrar tipo y año
              if (!description || description.trim() === '') {
                const year = item.originalData?.release_date?.substring(0, 4) || 
                           item.originalData?.first_air_date?.substring(0, 4) || 
                           item.originalData?.published_date?.substring(0, 4) || 
                           item.release_date?.substring(0, 4) || 
                           item.first_air_date?.substring(0, 4) || 'N/A';
                
                const typeText = item.type === 'película' ? 'Película' : 
                               item.type === 'serie' ? 'Serie de TV' : 
                               item.type === 'juego' ? 'Videojuego' : 
                               item.type === 'libro' ? 'Libro' : 
                               item.type === 'música' ? 'Álbum musical' : 'Contenido';
                
                return `${typeText} • ${year}`;
              }
              
              return description;
            })()}
          </Text>
          
          {/* Estado y puntuación */}
          <View style={styles.statusAndRatingContainer}>
            <View style={[styles.horizontalStatusBadge, { backgroundColor: statusInfo.bgColor }]}>
              <MaterialIcons name={statusInfo.icon} size={12} color={statusInfo.color} />
              <Text style={[styles.horizontalStatusText, { color: statusInfo.color }]}>
                {statusText}
              </Text>
            </View>
            
            {shouldShowRating && (
              <View style={styles.userRatingContainer}>
                <MaterialIcons name="star" size={12} color="#FFD700" />
                <Text style={styles.userRatingText}>{ratingText}</Text>
              </View>
            )}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  // Función que filtra usuarios
  const filteredUsers = () => {
    // Asegurarnos de que users es un array
    if (!Array.isArray(users)) {
      return [];
    }
    
    if (activeTab === 'social') {
      // Mostrar amigos y solicitudes pendientes enviadas
      return users.filter(user => 
        user && 
        (user.status === 'amigo' || user.status === 'pendiente')
      );
    } else {
      return [];
    }
  };

  // Función para procesar actualizaciones pendientes de amigos
  const processPendingFriendUpdates = async () => {
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        console.log('No hay usuario autenticado, omitiendo procesamiento de actualizaciones');
        return;
      }
      
      console.log('Iniciando sincronización segura de actualizaciones pendientes...');
      
      // En lugar de consultar la colección pendingFriendUpdates directamente 
      // (que puede dar error de permisos), actualizamos manualmente
      
      // 1. Obtenemos primero las solicitudes aceptadas donde fuimos el remitente
      try {
        const sentRequestsRef = collection(db, 'friendRequests');
        const acceptedRequestsQuery = query(
          sentRequestsRef,
          where('senderId', '==', currentUser.uid),
          where('status', '==', 'aceptada')
        );
        
        const acceptedRequests = await getDocs(acceptedRequestsQuery);
        console.log(`Verificando ${acceptedRequests.docs.length} solicitudes enviadas que fueron aceptadas`);
        
        // 2. Para cada solicitud aceptada, nos aseguramos de tener el destinatario como amigo
        const userRef = doc(db, 'users', currentUser.uid);
        const userSnap = await getDoc(userRef);
        
        if (!userSnap.exists()) {
          console.log('No existe el documento del usuario actual');
          return;
        }
        
        const userData = userSnap.data();
        const currentFriends = Array.isArray(userData.friends) ? userData.friends : [];
        
        // 3. Identificamos qué amigos debemos agregar
        const friendsToAdd = [];
        
        for (const requestDoc of acceptedRequests.docs) {
          const requestData = requestDoc.data();
          const friendId = requestData.receiverId;
          
          if (friendId && typeof friendId === 'string' && !currentFriends.includes(friendId)) {
            console.log(`Se debe agregar a ${friendId} como amigo`);
            friendsToAdd.push(friendId);
          }
        }
        
        // 4. También verificamos solicitudes recibidas que fueron aceptadas
        const receivedRequestsRef = collection(db, 'friendRequests');
        const acceptedReceivedQuery = query(
          receivedRequestsRef,
          where('receiverId', '==', currentUser.uid),
          where('status', '==', 'aceptada')
        );
        
        const acceptedReceivedRequests = await getDocs(acceptedReceivedQuery);
        console.log(`Verificando ${acceptedReceivedRequests.docs.length} solicitudes recibidas que fueron aceptadas`);
        
        for (const requestDoc of acceptedReceivedRequests.docs) {
          const requestData = requestDoc.data();
          const friendId = requestData.senderId;
          
          if (friendId && typeof friendId === 'string' && !currentFriends.includes(friendId)) {
            console.log(`Se debe agregar a ${friendId} como amigo (solicitud recibida)`);
            friendsToAdd.push(friendId);
          }
        }
        
        // 5. Actualizamos la lista de amigos si es necesario
        if (friendsToAdd.length > 0) {
          console.log(`Agregando ${friendsToAdd.length} amigos a la lista...`);
          
          // Creamos un nuevo array con los amigos actuales y los nuevos
          const updatedFriends = [...currentFriends];
          
          // Agregamos solo los amigos que no están ya en la lista
          for (const friendId of friendsToAdd) {
            if (!updatedFriends.includes(friendId)) {
              updatedFriends.push(friendId);
            }
          }
          
          // Actualizamos el documento del usuario
          await updateDoc(userRef, { friends: updatedFriends });
          
          // Recargamos los datos del usuario para mostrar los cambios
          console.log('Lista de amigos actualizada correctamente');
          setTimeout(() => {
            loadUserData();
          }, 500);
        } else {
          console.log('No hay amigos nuevos para agregar');
        }
      } catch (error) {
        console.log('Error al sincronizar amigos de solicitudes aceptadas:', error.message);
      }
    } catch (error) {
      console.log('Error en processPendingFriendUpdates:', error.message);
    }
  };

  // Nueva función para obtener los nombres de los amigos en la lista manual
  const fetchFriendNames = async (friendsList = null) => {
    const targetFriends = friendsList || friends;
    if (!Array.isArray(targetFriends) || targetFriends.length === 0) return {};
    
    console.log("Buscando nombres para", targetFriends.length, "amigos");
    const namesMap = {};
    
    try {
      for (const friendId of targetFriends) {
        try {
          const friendDocRef = doc(db, 'users', friendId);
          const friendDocSnap = await getDoc(friendDocRef);
          
          if (friendDocSnap.exists()) {
            const friendData = friendDocSnap.data();
            namesMap[friendId] = friendData.displayName || friendData.name || 'Usuario';
            console.log(`Nombre obtenido para ${friendId}: ${namesMap[friendId]}`);
          } else {
            namesMap[friendId] = `${t('social.defaultUser')} (${friendId.substring(0, 5)}...)`;
            console.log(`No existe usuario con ID ${friendId}`);
          }
        } catch (error) {
          console.error(`Error al obtener datos de usuario ${friendId}:`, error);
          namesMap[friendId] = `${t('social.defaultUser')} (${friendId.substring(0, 5)}...)`;
        }
      }
    } catch (error) {
      console.error('Error al obtener nombres de amigos:', error);
    }
    
    return namesMap;
  };

  // Función auxiliar para extraer fechas de manera consistente
  const extractValidDate = (item, fieldNames) => {
    try {
      if (!item) {
        console.log('    [DATE] Item es null/undefined');
        return null;
      }
      // Priorizar updatedAt al principio de la lista
      const fields = [...new Set(['updatedAt', ...fieldNames.filter(f => f !== 'updatedAt')])];
      console.log(`    [DATE] Intentando extraer fecha de campos: ${fields.join(', ')}`);
      for (const field of fields) {
        if (!item[field]) {
          console.log(`      - ${field}: no existe o está vacío`);
          continue;
        }
        
        console.log(`      - ${field}: ${typeof item[field]} = ${item[field]}`);
        
        if (item[field] && typeof item[field] === 'object' && item[field].toDate) {
          // Es un Timestamp de Firebase
          try {
            const date = item[field].toDate();
            console.log(`        -> Timestamp convertido: ${date.toLocaleString()}`);
            if (date.getFullYear() >= 2000 && date.getFullYear() <= new Date().getFullYear() + 1) {
              return date;
            } else {
              console.log(`        -> Año inválido: ${date.getFullYear()}`);
            }
          } catch (e) {
            console.log(`        -> Error convirtiendo Timestamp: ${e.message}`);
          }
        } else if (typeof item[field] === 'string') {
          try {
            const parsedDate = new Date(item[field]);
            console.log(`        -> String parseado: ${parsedDate.toLocaleString()}`);
            if (!isNaN(parsedDate.getTime()) && parsedDate.getFullYear() >= 2000 && parsedDate.getFullYear() <= new Date().getFullYear() + 1) {
              return parsedDate;
            } else if (!isNaN(parsedDate.getTime())) {
              console.log(`        -> Año inválido: ${parsedDate.getFullYear()}`);
            } else {
              console.log(`        -> String no es fecha válida`);
            }
          } catch (e) {
            console.log(`        -> Error parseando string: ${e.message}`);
          }
        } else if (typeof item[field] === 'number') {
          try {
            const parsedDate = new Date(item[field]);
            console.log(`        -> Number parseado: ${parsedDate.toLocaleString()}`);
            if (!isNaN(parsedDate.getTime()) && parsedDate.getFullYear() >= 2000 && parsedDate.getFullYear() <= new Date().getFullYear() + 1) {
              return parsedDate;
            } else if (!isNaN(parsedDate.getTime())) {
              console.log(`        -> Año inválido: ${parsedDate.getFullYear()}`);
            } else {
              console.log(`        -> Number no es fecha válida`);
            }
          } catch (e) {
            console.log(`        -> Error parseando number: ${e.message}`);
          }
        }
      }
      
      // Si no hay fecha válida, no incluir este elemento en la actividad
      console.log('    [DATE] No se encontró fecha válida, elemento será omitido');
      return null;
    } catch (err) {
      console.warn(`Error extrayendo fecha: ${err.message}`);
      return null; // No incluir elementos sin fecha válida
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <StatusBar barStyle="light-content" backgroundColor="#000000" />
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
        >
          <Text>
            <MaterialIcons name="arrow-back" size={24} color="#fff" />
          </Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('tabs.social')}</Text>
        <View style={styles.headerButtons}>
          {!isGuestUser && (
            <TouchableOpacity
              style={styles.filterButton}
              onPress={() => setShowFilters(true)}
            >
              <Text>
                <MaterialIcons name="filter-list" size={24} color="#fff" />
              </Text>
                           {(selectedCategory !== 'ALL' || selectedPlatform !== 'ALL' || selectedFriend !== 'ALL') && (
                <View style={styles.filterBadge}>
                  <Text style={styles.filterBadgeText}>
                    {(selectedFriend !== 'ALL' ? 1 : 0) + 
                     (selectedCategory !== 'ALL' ? 1 : 0) + 
                     (selectedPlatform !== 'ALL' ? 1 : 0)}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.friendsButton}
            onPress={handleOpenFriendsModal}
          >
            <Text>
              <MaterialIcons name="people" size={24} color="#fff" />
            </Text>
            {friendRequests.length > 0 && (
              <View style={styles.notificationBadge}>
                <Text style={styles.notificationText}>{friendRequests.length}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#E50914" />
          <Text style={styles.loadingText}>{t('common.loading')}</Text>
        </View>
      ) : (
        <FlatList
          data={filteredActivity || []}
          keyExtractor={(item, index) => `${item?.id || 'item'}-${index}`}
          renderItem={renderActivityItem}
          contentContainerStyle={styles.activityList}
          ListEmptyComponent={
            friends.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Text>
                <MaterialIcons name="assignment" size={48} color="#666" />
              </Text>
              <Text style={styles.emptyText}>
                  {isGuestUser ? t('social.noFriendsMessageGuest') : t('social.noFriendsMessage')}
              </Text>
            </View>
            ) : recentActivity.length === 0 ? (
              <View style={styles.emptyContainer}>
                <ActivityIndicator size="large" color="#E50914" />
                <Text style={styles.emptyText}>
                  {t('common.loadingContent')}
                </Text>
              </View>
            ) : (
              <View style={styles.emptyContainer}>
                <Text>
                  <MaterialIcons name="search-off" size={48} color="#666" />
                </Text>
                <Text style={styles.emptyText}>
                  {t('social.noResultsWithFilters')}
                </Text>
              </View>
            )
          }
        />
      )}

      {/* Modal para ver amigos y solicitudes */}
      <Modal
        visible={showFriendsModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowFriendsModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.friendsModalContainer}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t('social.friendsAndRequests')}</Text>
              <TouchableOpacity onPress={() => setShowFriendsModal(false)}>
                <Text><MaterialIcons name="close" size={24} color="#fff" /></Text>
              </TouchableOpacity>
            </View>
            
            {/* Lista de amigos y solicitudes */}
            {isLoading ? (
              <ActivityIndicator size="large" color="#E50914" style={{marginVertical: 20}} />
            ) : (
            <>
              <FlatList
                  data={[
                    ...friendRequests.map(request => ({
                      id: request.id,
                      displayName: request.senderName || t('social.defaultUser'),
                      photoURL: request.senderPhotoURL || DEFAULT_BOOK_IMAGE,
                      status: 'solicitud-recibida',
                      originalRequestId: request.id,
                      senderId: request.senderId,
                      sentAt: request.sentAt
                    })),
                    ...users.filter(user => user && user.status === 'pendiente'),
                    ...friends.map(friendId => {
                      const user = users.find(u => u && u.id === friendId);
                      if (user) {
                        return user;
                      }
                      return { 
                        id: friendId, 
                        displayName: friendNames[friendId] || t('social.defaultUser'), 
                        status: 'amigo' 
                      };
                    })
                  ]}
                  keyExtractor={(item) => `${item?.status || 'unknown'}-${item?.id || item || 'id'}`}
                  contentContainerStyle={{paddingHorizontal: 16, paddingBottom: 12}}
                  ListEmptyComponent={
                    <View style={[styles.emptyContainer, {padding: 20}]}>
                      <Text>
                        <MaterialIcons name="sentiment-dissatisfied" size={48} color="#666" />
                      </Text>
                      <Text style={styles.emptyText}>
                        {isGuestUser ? t('social.noFriendsMessageGuest') : t('social.noFriendsMessage')}
                      </Text>
                    </View>
                  }
                  renderItem={({item}) => {
                    if (!item) return null;
                    
                    if (item.status === 'solicitud-recibida') {
                      return (
                        <View style={styles.userCard}>
                          <View style={styles.userInfo}>
                            <Text style={styles.userName}>{item.displayName || t('social.defaultUser')}</Text>
                            <Text style={styles.requestTimeText}>{t('social.friendRequest')}</Text>
                          </View>
                          <View style={styles.requestActions}>
                            <View style={styles.requestButtonsContainer}>
                              <TouchableOpacity 
                                style={styles.circleButtonAccept}
                                onPress={() => handleAcceptFriendRequest(item.originalRequestId, item.senderId, item.displayName || t('social.defaultUser'))}
                              >
                                <Text>
                                  <MaterialIcons name="check" size={22} color="#fff" />
                                </Text>
                              </TouchableOpacity>
                              <TouchableOpacity 
                                style={styles.circleButtonReject}
                                onPress={() => handleRejectFriendRequest(item.originalRequestId, item.displayName || t('social.defaultUser'))}
                              >
                                <Text>
                                  <MaterialIcons name="close" size={22} color="#fff" />
                                </Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        </View>
                      );
                    } else if (item.status === 'pendiente') {
                      return (
                        <View style={styles.friendItem}>
                          <Text style={styles.friendName}>
                            {item.displayName || t('social.defaultUser')}
                          </Text>
                          <View style={styles.pendingIndicator}>
                            <Text>
                              <MaterialIcons name="hourglass-empty" size={16} color="#FFC107" />
                            </Text>
                            <Text style={styles.pendingText}>{t('social.pending')}</Text>
                          </View>
                        </View>
                      );
                    } else {
                      return (
                        <View style={styles.friendItem}>
                          <Text style={styles.friendName}>
                            {item.displayName || t('social.defaultUser')}
                          </Text>
                          <Text style={styles.friendStatusText}>{t('social.friend')}</Text>
                        </View>
                      );
                    }
                  }}
                />
        </>
      )}
            
            {/* Botón de añadir amigo en la parte inferior */}
            {!isGuestUser && (
              <View style={styles.modalFooter}>
                <TouchableOpacity 
                  style={styles.addFriendButton}
                  onPress={() => {
                    setShowFriendsModal(false);
                    setIsModalVisible(true);
                  }}
                >
                  <Text>
                    <MaterialIcons name="person-add" size={20} color="#FFF" />
                  </Text>
                  <Text style={styles.addFriendText}>{t('social.addFriend')}</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>

      {/* Modal para buscar y añadir amigos */}
      <Modal
        visible={isModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setIsModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{t('social.searchUsers')}</Text>
              <TouchableOpacity onPress={() => setIsModalVisible(false)}>
                <Text>
                  <MaterialIcons name="close" size={24} color="#fff" />
                </Text>
              </TouchableOpacity>
            </View>
            
            <View style={styles.searchContainer}>
              <Text>
                <MaterialIcons name="search" size={20} color="#999" />
              </Text>
              <TextInput
                style={styles.searchInput}
                placeholder={t('social.searchPlaceholder')}
                placeholderTextColor="#999"
                value={searchQuery}
                onChangeText={handleSearch}
                autoFocus
              />
            </View>
            
            {isSearching ? (
              <ActivityIndicator color="#E50914" style={{ marginTop: 20 }} />
            ) : (
              <FlatList
                data={searchResults}
                keyExtractor={(item) => item.id}
                renderItem={renderUserItem}
                contentContainerStyle={styles.searchResults}
                ListEmptyComponent={
                  searchQuery.length > 0 ? (
                    <Text style={styles.noResultsText}>{t('social.noUsersFound')}</Text>
                  ) : (
                    <Text style={styles.searchPromptText}>
                      {t('social.searchPrompt')}
                    </Text>
                  )
                }
              />
            )}
          </View>
        </View>
      </Modal>

      {/* Componente de filtros */}
      <SocialFeedFilters
        visible={showFilters}
        onClose={() => setShowFilters(false)}
        selectedCategory={selectedCategory}
        onCategoryChange={setSelectedCategory}
        selectedPlatform={selectedPlatform}
        onPlatformChange={setSelectedPlatform}
        selectedFriend={selectedFriend}
        onFriendChange={setSelectedFriend}
        friends={friends}
        friendNames={friendNames}
        onClearFilters={clearAllFilters}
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
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'ios' ? 35 : 10,
    paddingBottom: 12,
    backgroundColor: '#000',
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  backButton: {
    padding: 8,
  },
  headerTitle: {
    color: '#fff',
    fontSize: 22,
    fontWeight: 'bold',
  },
  headerButtons: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  filterButton: {
    padding: 8,
    marginRight: 8,
    position: 'relative',
  },
  filterBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: '#E50914',
    borderRadius: 8,
    minWidth: 16,
    height: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterBadgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: 'bold',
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
  actionContainer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  addFriendButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E50914',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 25,
  },
  addFriendText: {
    color: '#fff',
    fontWeight: 'bold',
    marginLeft: 8,
    fontSize: 16,
  },
  listContainer: {
    flex: 1,
  },
  userList: {
    padding: 16,
    paddingTop: 8,
  },
  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1a1a1a',
    borderRadius: 8,
    padding: 16,
    marginBottom: 12,
  },
  userInfo: {
    flex: 1,
    marginLeft: 0,
    justifyContent: 'center',
  },
  userName: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  userEmail: {
    color: '#aaa',
    fontSize: 14,
  },
  requestTimeText: {
    color: '#aaa',
    fontSize: 12,
    marginTop: 4,
  },
  requestActions: {
    flexDirection: 'column',
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  requestButtonsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  circleButtonAccept: {
    backgroundColor: '#4CAF50',
    borderRadius: 20,
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 2,
  },
  circleButtonReject: {
    backgroundColor: '#E50914',
    borderRadius: 20,
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 2,
  },
  // Restaurar los estilos de botones regulares
  friendButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(76, 175, 80, 0.2)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  pendingButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 193, 7, 0.2)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(33, 150, 243, 0.2)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  buttonText: {
    marginLeft: 4,
    fontSize: 14,
    fontWeight: 'bold',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    marginTop: 32,
  },
  emptyText: {
    color: '#666',
    fontSize: 16,
    textAlign: 'center',
    marginTop: 16,
  },
  // Estilos para el modal de búsqueda
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContainer: {
    width: '90%',
    maxHeight: '80%',
    backgroundColor: '#1a1a1a',
    borderRadius: 12,
    padding: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
    paddingTop: 50, // Añadir padding extra arriba para dispositivos con notch
  },
  modalTitle: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#333',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  searchInput: {
    flex: 1,
    color: '#fff',
    marginLeft: 8,
    fontSize: 16,
  },
  searchResults: {
    paddingVertical: 16,
  },
  noResultsText: {
    color: '#999',
    textAlign: 'center',
    padding: 24,
  },
  searchPromptText: {
    color: '#999',
    textAlign: 'center',
    padding: 24,
  },
  sectionTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    paddingHorizontal: 16,
    marginTop: 8,
    marginBottom: 12,
  },
  // Estilos para la actividad (nuevo diseño)
  activityList: {
    paddingVertical: 8,
    paddingHorizontal: 3,
  },
  activityCard: {
    backgroundColor: '#181818',
    borderRadius: 8,
    marginBottom: 14,
    overflow: 'hidden',
  },
  userHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    backgroundColor: '#121212',
  },
  cardImageContainer: {
    height: 180,
    position: 'relative',
  },
  cardBackgroundImage: {
    width: '100%',
    height: '100%',
  },
  cardOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.6)',
    backgroundGradient: 'vertical',
  },
  cardContentOverlay: {
    ...StyleSheet.absoluteFillObject,
    padding: 12,
    justifyContent: 'space-between',
  },
  cardTitle: {
    color: '#FFF',
    fontSize: 18,
    fontWeight: 'bold',
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: -1, height: 1 },
    textShadowRadius: 5,
  },
  cardStatusBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 5,
  },
  contentTypeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  contentTypeText: {
    color: '#FFF',
    fontSize: 14,
    marginLeft: 5,
    fontWeight: 'bold',
  },
  statusSeparator: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#666',
    marginHorizontal: 8,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  statusText: {
    fontSize: 13,
    fontWeight: 'bold',
    marginLeft: 5,
  },
  ratingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  ratingText: {
    color: '#FFD700',
    fontSize: 13,
    fontWeight: 'bold',
    marginLeft: 4,
  },
  userInfoContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  userAvatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
    marginRight: 8,
  },
  userNameText: {
    color: '#FFF',
    fontSize: 14,
    fontWeight: 'bold',
  },
  timeText: {
    color: '#999',
    fontSize: 13,
  },
  friendsButton: {
    padding: 8,
    position: 'relative',
  },
  notificationBadge: {
    position: 'absolute',
    top: 0,
    right: 0,
    backgroundColor: '#E50914',
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  notificationText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  friendsModalContainer: {
    width: '100%',
    height: '100%',
    backgroundColor: '#1a1a1a',
    overflow: 'hidden',
  },
  searchIconContainer: {
    padding: 8,
    marginRight: 8,
  },
  categoriesButton: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    marginRight: 16,
  },
  categoriesButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  listsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
    marginLeft: 16,
  },
  listsButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  reloadButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2196F3',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    marginRight: 16,
  },
  reloadButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    marginLeft: 8,
  },
  friendItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 0.5,
    borderBottomColor: '#333',
  },
  friendName: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '500',
  },
  friendStatusText: {
    color: '#4CAF50',
    fontSize: 14,
    fontWeight: 'bold',
  },
  viewProfileButton: {
    backgroundColor: '#E50914',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 4,
  },
  viewProfileText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'center', // Centrar el único botón
    alignItems: 'center',
    padding: 20,
    borderTopWidth: 1,
    borderTopColor: '#333',
    paddingBottom: 40, // Añadir padding extra abajo para dispositivos con gestos
  },
  // Nuevos estilos para los componentes de solicitudes de amistad
  pendingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 193, 7, 0.1)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    marginLeft: 'auto',
  },
  friendIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(76, 175, 80, 0.1)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    marginLeft: 'auto',
  },
  requestTimeText: {
    fontSize: 12,
    color: '#666',
    marginTop: 4,
  },
  sectionHeader: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
    marginBottom: 12,
  },
  sectionHeaderText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  pendingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 193, 7, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    marginLeft: 'auto',
  },
  pendingText: {
    color: '#FFC107',
    fontSize: 12,
    fontWeight: 'bold',
    marginLeft: 4,
  },
  minimalActivityItem: {
    padding: 8,
    backgroundColor: '#181818',
    marginHorizontal: 5,
    borderRadius: 4,
  },
  activityHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  minimalUserName: {
    color: '#fff',
    fontSize: 13,
    fontWeight: 'bold',
  },
  minimalTime: {
    color: '#888',
    fontSize: 11,
  },
  minimalContentRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  minimalItemImage: {
    width: 40,
    height: 40,
    borderRadius: 3,
    marginRight: 8,
  },
  minimalContentInfo: {
    flex: 1,
  },
  minimalTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  typeIconContainer: {
    marginBottom: 2,
  },
  minimalTitle: {
    color: '#bbb',
    fontSize: 13,
    marginRight: 8,
    marginBottom: 4,
  },
  minimalStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  minimalStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
  },
  minimalStatusText: {
    fontSize: 10,
    fontWeight: 'bold',
    marginLeft: 2,
  },
  minimalRatingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 215, 0, 0.2)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
    marginLeft: 6,
  },
  minimalRatingText: {
    fontSize: 10,
    fontWeight: 'bold',
    color: '#FFD700',
    marginLeft: 2,
  },
  clickableIndicator: {
    position: 'absolute',
    right: 8,
    top: '50%',
    marginTop: -8,
  },
  activitySeparator: {
    height: 1,
    backgroundColor: '#222',
    marginVertical: 4,
  },
  activityInfoBanner: {
    backgroundColor: '#111',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  activityInfoText: {
    color: '#999',
    fontSize: 12,
    fontStyle: 'italic',
    textAlign: 'center',
  },
  socialActivityCard: {
    backgroundColor: '#1a1a1a',
    borderRadius: 8,
    marginHorizontal: 8,
    marginBottom: 10,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 2,
  },
  activityCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 8,
  },

  userInfoContainer: {
    flex: 1,
  },
  userDisplayName: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  activityTime: {
    color: '#666',
    fontSize: 12,
  },

  activityCardContent: {
    paddingHorizontal: 8,
    paddingBottom: 8,
  },
  contentImageContainer: {
    position: 'relative',
  },
  contentImage: {
    width: '100%',
    height: 100,
    borderRadius: 6,
    marginBottom: 8,
  },
  contentTypeBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  contentInfoContainer: {
    flex: 1,
  },
  contentTitle: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
    marginBottom: 6,
  },
  contentStatusContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginRight: 8,
  },
  statusText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  ratingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 'auto',
  },
  ratingText: {
    color: '#FFD700',
    fontSize: 12,
    fontWeight: 'bold',
    },
  
  // Nuevo diseño horizontal tipo Steam
  horizontalActivityCard: {
    flexDirection: 'row',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  posterContainer: {
    position: 'relative',
    width: 80,
    height: 120,
  },
  posterImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  contentTypeBadgeOverlay: {
    position: 'absolute',
    top: 6,
    left: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 2,
    flexDirection: 'row',
    alignItems: 'center',
  },
  contentTypeText: {
    color: '#fff',
    fontSize: 8,
    fontWeight: 'bold',
    marginLeft: 2,
  },
  contentInfoSection: {
    flex: 1,
    marginLeft: 12,
    justifyContent: 'space-between',
  },
  userActivityHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  horizontalContentTitle: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
    marginBottom: 4,
    lineHeight: 18,
  },
  activityDescription: {
    color: '#999',
    fontSize: 12,
    marginBottom: 6,
    lineHeight: 16,
  },
  releaseYear: {
    color: '#aaa',
    fontSize: 12,
    marginBottom: 8,
  },
  statusAndRatingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  horizontalStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 10,
    alignSelf: 'flex-start',
  },
  horizontalStatusText: {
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
 
  });
  
  export default SocialScreen; 