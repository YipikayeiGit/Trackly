import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, StatusBar, ActivityIndicator, LogBox, Image, AppState } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { MaterialIcons } from '@expo/vector-icons';
import { enableScreens } from 'react-native-screens';
import { onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import { auth } from './src/config/firebase';
import { initializeSyncProcess, handleLogin } from './src/services/storageService';
import { syncMyPublicProfile } from './src/services/userDirectory';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { initI18n } from './src/i18n/i18n';
import { tr, appLang } from './src/i18n/tr';
import { useTranslation } from './src/i18n/useTranslation';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

// Fondo opaco bajo los botones del sistema (Android dibuja la app hasta el borde)
function NavBarShield() {
  const insets = useSafeAreaInsets();
  if (!insets.bottom) return null;
  return <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: insets.bottom, backgroundColor: '#0F0F11' }} />;
}
import { GlobalCountsProvider } from './src/contexts/GlobalCountsContext';

// Importaciones directas de todas las pantallas ORIGINALES
import MyListsScreen from './src/screens/MyListsScreen';
import LoginScreen from './src/screens/auth/LoginScreen';
import RegisterScreen from './src/screens/auth/RegisterScreen';
import ListsScreen from './src/screens/ListsScreen';
import MyCustomListsScreen from './src/screens/MyCustomListsScreen';
// Nuevo Trackly
import FeedScreen from './src/screens/nuevo/FeedScreen';
import InicioScreen from './src/screens/nuevo/InicioScreen';
import SearchScreen from './src/screens/nuevo/SearchScreen';
import BibliotecaScreen from './src/screens/nuevo/BibliotecaScreen';
import WorksScreen from './src/screens/nuevo/WorksScreen';
import FollowingScreen from './src/screens/nuevo/FollowingScreen';
import RewindScreen from './src/screens/nuevo/RewindScreen';
import { FlyLayer, LibraryTabIcon } from './src/components/nuevo/FlyLayer';
import { setTabsVisible } from './src/services/flyToLibrary';
import SettingsScreen from './src/screens/nuevo/SettingsScreen';
import FriendsScreen from './src/screens/nuevo/FriendsScreen';
import NotificationsScreen from './src/screens/nuevo/NotificationsScreen';
import NewsReaderScreen from './src/screens/nuevo/NewsReaderScreen';
import MissionItemsScreen from './src/screens/nuevo/MissionItemsScreen';
import FriendProfileScreen from './src/screens/nuevo/FriendProfileScreen';
import PersonScreen from './src/screens/nuevo/PersonScreen';
import CustomListScreen from './src/screens/nuevo/CustomListScreen';
import ProgressOverlay from './src/components/nuevo/ProgressOverlay';
import { checkProgress } from './src/services/progressService';
import { FichaMovie, FichaTV, FichaGame, FichaBook } from './src/screens/nuevo/FichaScreen';
import NewsScreen from './src/screens/nuevo/NewsScreen';
import ProfileScreen from './src/screens/nuevo/ProfileScreen';
import MissionsScreen from './src/screens/nuevo/MissionsScreen';
import PublicListsScreen from './src/screens/nuevo/PublicListsScreen';
import PublicListScreen from './src/screens/nuevo/PublicListScreen';
import ZapSettingsScreen from './src/screens/zap/ZapSettingsScreen';
import ZapInboxScreen from './src/screens/zap/ZapInboxScreen';
import ZapListScreen from './src/screens/zap/ZapListScreen';
import { getInbox, getMyNotifications, countPendingRequests, syncFriendships } from './src/services/socialService';
import { getMyLocalData } from './src/services/discoverService';

// Ignorar warnings específicos de Firebase
LogBox.ignoreLogs([
  'NOBRIDGE',
  '[2025-',
  'Firebase Storage',
  'AsyncStorage has been extracted',
  'Using an unspecified index',
  'Setting a timer',
  'Listen failed: Firestore',
  'WebChannelConnection RPC',
  'Failed to get document because the client is offline',
  'Error configurando Firestore',
  'db.settings is not a function',
  'transport errored',
  'The behavior for Date comparison',
  'Error obteniendo documento',
  'Error accediendo a Firestore',
  'Error verificando',
  '@firebase/firestore:',
  'Error al comprobar el estado',
  '_nativeInterface.default.getCurrentState', 
  'TypeError: _nativeInterface.default',
  'Timeout processing',
  'NetInfo',
  'Animated: `useNativeDriver`',
  'ReactNoCrashSoftException',
  'reactInstance is null',
  'raiseSoftException'
]);

enableScreens();

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

const TAB_ICONS = {
  Inicio: 'home',
  SocialTab: 'people',
  Noticias: 'article',
  Biblioteca: 'video-library',
  Perfil: 'person',
};

// Barra inferior del nuevo Trackly. "Home" (la ruta de siempre) es ahora
// este conjunto de pestañas, así que el resto de la app no cambia.
const MainTabs = () => {
  const [newRecs, setNewRecs] = useState(0);

  useEffect(() => {
    let alive = true;
    // Número en la pestaña Social: recomendaciones nuevas + me gusta y comentarios sin ver
    const check = async () => {
      try {
        syncFriendships().catch(() => {});
        const [l, n, reqs] = await Promise.all([
          getInbox(true).catch(() => []),
          getMyLocalData().then((m) => getMyNotifications(m)).catch(() => ({ unread: 0 })),
          countPendingRequests().catch(() => 0),
        ]);
        if (alive) setNewRecs(l.filter((r) => r.status === 'new').length + (n.unread || 0) + reqs);
      } catch (e) { /* nada */ }
    };
    const first = setTimeout(check, 4000);
    // Foto inicial de las misiones para poder avisar luego de los avances
    checkProgress(5000);
    const timer = setInterval(check, 3 * 60 * 1000);
    // Al volver a la app se comprueba otra vez (solicitudes nuevas, amistades aceptadas)
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') check(); });
    return () => { alive = false; clearTimeout(first); clearInterval(timer); sub.remove(); };
  }, []);

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: '#E5533D',
        tabBarInactiveTintColor: '#8A8A94',
        tabBarStyle: { backgroundColor: '#0F0F11', borderTopColor: '#2C2C33' },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600' },
        tabBarIcon: ({ color, size }) => (route.name === 'Biblioteca'
          ? <LibraryTabIcon name={TAB_ICONS[route.name]} size={size} color={color} />
          : <MaterialIcons name={TAB_ICONS[route.name]} size={size} color={color} />),
        sceneStyle: { backgroundColor: '#0F0F11' },
      })}
    >
      <Tab.Screen name="Inicio" component={InicioScreen} options={{ title: tr('Inicio') }} />
      <Tab.Screen
        name="SocialTab"
        component={FeedScreen}
        options={{ title: tr('Social'), tabBarBadge: newRecs > 0 ? newRecs : undefined }}
        listeners={{ focus: () => setNewRecs(0) }}
      />
      <Tab.Screen name="Noticias" component={NewsScreen} options={{ title: tr('Noticias') }} />
      <Tab.Screen name="Biblioteca" component={BibliotecaScreen} options={{ title: tr('Biblioteca') }} />
      <Tab.Screen name="Perfil" component={ProfileScreen} options={{ title: tr('Perfil') }} />
    </Tab.Navigator>
  );
};

// Componente interno que puede usar useTranslation
const AppNavigator = ({ user }) => {
  const { t } = useTranslation();
  
  return (
    <NavigationContainer onStateChange={(st) => setTabsVisible(st?.routes?.[st.index]?.name === 'Home')}>
      {/* Al cambiar de idioma se vuelve a montar todo para que los textos cambien */}
      <Stack.Navigator
        key={appLang()}
        initialRouteName={user ? "Home" : "Login"}
        screenOptions={{
          headerStyle: {
            backgroundColor: '#000000',
          },
          headerTintColor: '#FFFFFF',
          headerTitleStyle: {
            fontWeight: 'bold',
          },
          gestureEnabled: true,
          gestureDirection: 'horizontal',
          contentStyle: { backgroundColor: '#000000' },
          presentation: 'card',
          animationTypeForReplace: 'push',
        }}
      >
        {/* Auth Screens */}
        <Stack.Screen
          name="Login"
          component={LoginScreen}
          options={{
            title: '',
            headerShown: true,
            animation: 'fade_from_bottom',
          }}
        />
        <Stack.Screen
          name="Register"
          component={RegisterScreen}
          options={{
            title: '',
            headerShown: true,
            animation: 'fade_from_bottom',
          }}
        />

        {/* Main Screens */}
        <Stack.Screen
          name="Home"
          component={MainTabs}
          options={{
            title: 'TRACKLY',
            headerShown: false,
            statusBarStyle: 'light',
            statusBarBackgroundColor: '#000000',
            animation: 'none',
          }}
        />

        {/* Detail Screens */}
        <Stack.Screen name="GameDetails" component={FichaGame} options={{ headerShown: false }} />
        <Stack.Screen name="MovieDetails" component={FichaMovie} options={{ headerShown: false }} />
        <Stack.Screen name="TVDetails" component={FichaTV} options={{ headerShown: false }} />
        <Stack.Screen name="BookDetails" component={FichaBook} options={{ headerShown: false }} />

        {/* Other Screens */}
        <Stack.Screen
          name="MyLists"
          component={MyListsScreen}
          options={{ title: t('tabs.myLists') }}
        />
        <Stack.Screen name="Social" component={FriendsScreen} options={{ title: tr('Amigos') }} />
        <Stack.Screen name="UserProfile" component={FriendProfileScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Search" component={SearchScreen} options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="MissionItems" component={MissionItemsScreen} options={{ title: '' }} />
        <Stack.Screen name="Notifications" component={NotificationsScreen} options={{ title: tr('Avisos') }} />
        <Stack.Screen name="NewsReader" component={NewsReaderScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Friends" component={FriendsScreen} options={{ title: tr('Amigos') }} />
        <Stack.Screen name="CustomList" component={CustomListScreen} options={{ title: '' }} />
        <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: tr('Ajustes') }} />
        <Stack.Screen name="ZapSettings" component={ZapSettingsScreen} options={{ title: 'Zap TV' }} />
        <Stack.Screen name="ZapInbox" component={ZapInboxScreen} options={{ title: tr('Visto en Zap TV') }} />
        <Stack.Screen name="ZapList" component={ZapListScreen} options={{ title: tr('Tu lista Zap') }} />
        <Stack.Screen name="Missions" component={MissionsScreen} options={{ title: tr('Misiones') }} />
        <Stack.Screen name="PublicLists" component={PublicListsScreen} options={{ title: tr('Explorar listas') }} />
        <Stack.Screen name="PublicList" component={PublicListScreen} options={{ title: '' }} />
        <Stack.Screen
          name="Lists"
          component={ListsScreen}
          options={{ title: '' }}
        />
        <Stack.Screen
          name="MyCustomLists"
          component={MyCustomListsScreen}
          options={{ title: '' }}
        />
        <Stack.Screen name="ActorDetails" component={PersonScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Works" component={WorksScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Following" component={FollowingScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Rewind" component={RewindScreen} options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'fade' }} />
        <Stack.Screen name="CustomListDetails" component={CustomListScreen} options={{ title: '' }} />
      </Stack.Navigator>
      <ProgressOverlay />
      <FlyLayer />
      <NavBarShield />
    </NavigationContainer>
  );
};

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [i18nReady, setI18nReady] = useState(false);
  const [hasCheckedFirstTime, setHasCheckedFirstTime] = useState(false);

  // Función para hacer auto-login como invitado inteligente (reutiliza usuarios anónimos existentes)
  const handleAutoGuestLogin = async () => {
    try {
      console.log('[APP] Verificando si es primera apertura...');
      
      // 🔥 NUEVO: Verificar si alguna vez se registró una cuenta normal en este dispositivo
      const hasNormalAccountHistory = await AsyncStorage.getItem('hasNormalAccountHistory');
      if (hasNormalAccountHistory === 'true') {
        console.log('[APP] Este dispositivo ya tuvo una cuenta normal registrada. No permitir auto-guest login.');
        console.log('[APP] El usuario debe hacer login manual o reinstalar la app.');
        return;
      }
      
      // Esperar a que Firebase restaure la sesión guardada en el móvil antes de
      // decidir nada: si se comprueba demasiado pronto, auth.currentUser aún es
      // null aunque haya sesión, y se podía "reutilizar" un invitado sin sesión
      // real en Firebase (sus cambios no se subían a la nube).
      try {
        await Promise.race([
          auth.authStateReady(),
          new Promise((resolve) => setTimeout(resolve, 4000)),
        ]);
      } catch (e) {}

      // Verificar primero si ya hay un usuario de Firebase activo
      const currentFirebaseUser = auth.currentUser;
      if (currentFirebaseUser) {
        console.log('[APP] Ya hay usuario de Firebase activo, saltando auto-guest login');
        return;
      }
      
      // Verificar si ya tenemos datos de usuario guardados en AsyncStorage
      const currentUser = await AsyncStorage.getItem('currentUser');
      const isGuestUser = await AsyncStorage.getItem('isGuestUser');
      const userPreferences = await AsyncStorage.getItem('userPreferences');
      
      if (currentUser || userPreferences) {
        console.log('[APP] Ya hay datos de usuario guardados, saltando auto-guest login');
        return;
      }
      
      // 🔥 NUEVO: Verificar si ya existe un usuario anónimo para este dispositivo
      const deviceGuestUID = await AsyncStorage.getItem('deviceGuestUID');
      if (deviceGuestUID && auth.currentUser && auth.currentUser.uid === deviceGuestUID) {
        console.log('[APP] Usuario anónimo existente encontrado para este dispositivo:', deviceGuestUID);
        try {
          // Intentar usar el usuario anónimo existente
          await handleLogin(deviceGuestUID, true);
          console.log('[APP] Reutilización de usuario anónimo exitosa');
          return;
        } catch (reuseError) {
          console.error('[APP] Error reutilizando usuario anónimo:', reuseError);
          // Si falla, limpiar el UID guardado y crear uno nuevo
          await AsyncStorage.removeItem('deviceGuestUID');
        }
      }
      
      console.log('[APP] Creando nuevo usuario anónimo...');
      
      // Hacer login anónimo automáticamente
      const userCredential = await signInAnonymously(auth);
      console.log('[APP] Auto-guest login successful, user ID:', userCredential.user.uid);
      
      // 🔥 NUEVO: Guardar el UID del usuario anónimo para reutilización futura
      await AsyncStorage.setItem('deviceGuestUID', userCredential.user.uid);
      console.log('[APP] UID de usuario anónimo guardado para reutilización');
      
      // Llamar a handleLogin para configurar el usuario invitado
      await handleLogin(userCredential.user.uid, true);
      console.log('[APP] Usuario invitado configurado exitosamente');
      
    } catch (error) {
      console.error('[APP] Error en auto-guest login:', error);
      // Si falla el auto-guest login, forzar uno manual como último recurso
      try {
        console.log('[APP] Intentando auto-guest login de emergencia...');
        const userCredential = await signInAnonymously(auth);
        await AsyncStorage.setItem('deviceGuestUID', userCredential.user.uid);
        await handleLogin(userCredential.user.uid, true);
        console.log('[APP] Auto-guest login de emergencia exitoso');
      } catch (emergencyError) {
        console.error('[APP] Error en auto-guest login de emergencia:', emergencyError);
      }
    }
  };

  useEffect(() => {
    console.log('=== TRACKLY APP STARTING ===');

    // Inicializar i18n primero
    const initializeApp = async () => {
      try {
        console.log('[APP] Inicializando sistema de internacionalización...');
        const i18nSuccess = await initI18n();
        if (i18nSuccess) {
          console.log('[APP] Sistema i18n inicializado exitosamente');
          setI18nReady(true);
        } else {
          console.error('[APP] Error inicializando i18n, continuando con configuración por defecto');
          setI18nReady(true); // Continuar de todas formas
        }

        // Después de inicializar i18n, verificar si hacer auto-guest login
        // IMPORTANTE: Esto debe ejecutarse ANTES del onAuthStateChanged
        if (!hasCheckedFirstTime) {
          await handleAutoGuestLogin();
          setHasCheckedFirstTime(true);
        }
      } catch (error) {
        console.error('[APP] Error crítico inicializando i18n:', error);
        setI18nReady(true); // Continuar de todas formas
      }
    };

    initializeApp();

    // Protección específica contra crashes de ReactInstance
    const originalConsoleError = console.error;
    console.error = (...args) => {
      const message = args.join(' ');
      if (message.includes('reactInstance is null') || 
          message.includes('raiseSoftException') ||
          message.includes('ReactNoCrashSoftException')) {
        // Silenciar estos errores específicos pero continuar
        return;
      }
      originalConsoleError.apply(console, args);
    };

  }, []);

  // Segundo useEffect para manejar onAuthStateChanged después de la inicialización
  useEffect(() => {
    if (!i18nReady || !hasCheckedFirstTime) {
      return; // Esperar a que se complete la inicialización
    }

    console.log('[APP-AUTH] Configurando onAuthStateChanged después de inicialización...');
    
    try {
      const unsubscribe = onAuthStateChanged(auth, (user) => {
        console.log('[APP-AUTH] Auth state changed:', user ? `User logged in: ${user.uid}` : 'User logged out');

        // Actualizar el estado del usuario y dejar pasar a la app
        // inmediatamente: la sincronización con Firestore (o la limpieza
        // en logout) sigue por detrás sin bloquear la pantalla de carga.
        // Antes se esperaba (await) a que todo eso terminara antes de
        // quitar el splash, lo que en una conexión lenta podía dejar al
        // usuario mirando la pantalla de carga varios segundos en cada
        // apertura de la app.
        setUser(user);
        setLoading(false);

        if (user) {
          console.log('[APP-AUTH] Usuario detectado, iniciando sincronización en segundo plano...');
          initializeSyncProcess()
            .then(() => {
              // Perfil público (nombre/foto, sin correo) y versión de la app
              syncMyPublicProfile();
            })
            .catch(error => {
              console.error('[APP-AUTH] Error inicializando sincronización:', error);
            });
        } else {
          // Usuario deslogueado, limpiar datos locales y hacer auto-guest login
          console.log('[APP-AUTH] Usuario deslogueado detectado, iniciando limpieza...');
          (async () => {
            try {
              const { clearAllStorage } = require('./src/services/storageService');

              // Ejecutar limpieza con timeout para evitar colgarse
              console.log('[APP-AUTH] Ejecutando clearAllStorage...');
              await Promise.race([
                clearAllStorage(),
                new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), 3000))
              ]);
              console.log('[APP-AUTH] Limpieza de datos completada exitosamente');

                             // 🔥 CORREGIDO: NO hacer auto-guest login inmediatamente después del logout
               // El auto-guest login se hará SOLO cuando se relance la app (en handleAutoGuestLogin)
               console.log('[APP-AUTH] Logout completado. Auto-guest login se hará al relanzar la app.');

            } catch (error) {
              console.error('[APP-AUTH] Error durante limpieza:', error);
              // Si falla la limpieza, al menos limpiar AsyncStorage básico pero preservar valores importantes
              try {
                const deviceGuestUID = await AsyncStorage.getItem('deviceGuestUID');
                const hasNormalAccountHistory = await AsyncStorage.getItem('hasNormalAccountHistory');
                await AsyncStorage.clear();

                // Restaurar valores importantes
                const restoredItems = [];
                if (deviceGuestUID) {
                  await AsyncStorage.setItem('deviceGuestUID', deviceGuestUID);
                  restoredItems.push('deviceGuestUID');
                }
                if (hasNormalAccountHistory) {
                  await AsyncStorage.setItem('hasNormalAccountHistory', hasNormalAccountHistory);
                  restoredItems.push('hasNormalAccountHistory');
                }

                console.log(`[APP-AUTH] AsyncStorage limpiado como backup, preservados: ${restoredItems.join(', ') || 'ninguno'}`);

                // 🔥 CORREGIDO: NO hacer auto-guest login de emergencia inmediatamente
                // El auto-guest login se hará SOLO cuando se relance la app
                console.log('[APP-AUTH] Limpieza de emergencia completada. Auto-guest login al relanzar app.');

              } catch (clearError) {
                console.error('[APP-AUTH] Error limpiando AsyncStorage:', clearError);
              }
            }
          })();
        }
      });

      return () => {
        try {
          unsubscribe();
        } catch (unsubscribeError) {
          console.error('Error unsubscribing:', unsubscribeError);
        }
      };
    } catch (authError) {
      console.error('Error setting up auth:', authError);
      setError(authError);
      setLoading(false);
    }
  }, [i18nReady, hasCheckedFirstTime]);

  if (loading || !i18nReady) {
    return (
      <SafeAreaProvider>
        <View style={styles.loadingContainer}>
          <StatusBar barStyle="light-content" />
          <Image
            source={require('./assets/iconTracklyCursor.png')}
            style={styles.splashLogo}
            resizeMode="contain"
          />
        </View>
      </SafeAreaProvider>
    );
  }

  if (error) {
    return (
      <SafeAreaProvider>
        <View style={styles.container}>
          <StatusBar barStyle="light-content" />
          <Image
            source={require('./assets/iconTracklyCursor.png')}
            style={styles.splashLogo}
            resizeMode="contain"
          />
          <Text style={styles.errorText}>Error de inicialización</Text>
        </View>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <GlobalCountsProvider>
        <AppNavigator user={user} />
      </GlobalCountsProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#000000',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#000000',
  },
  splashLogo: {
    width: 200,
    height: 200,
  },
  errorText: {
    fontSize: 18,
    color: '#E74C3C',
    marginTop: 20,
    textAlign: 'center',
  },
});
