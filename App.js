import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, StatusBar, ActivityIndicator, LogBox, Image } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { enableScreens } from 'react-native-screens';
import { onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import { auth } from './src/config/firebase';
import { initializeSyncProcess, handleLogin } from './src/services/storageService';
import { syncMyPublicProfile } from './src/services/userDirectory';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { initI18n } from './src/i18n/i18n';
import { useTranslation } from './src/i18n/useTranslation';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GlobalCountsProvider } from './src/contexts/GlobalCountsContext';
import { markStartupMilestone } from './src/utils/startupTiming';

// Importaciones directas de todas las pantallas ORIGINALES
import HomeScreen from './src/screens/HomeScreen';
import GameDetailsScreen from './src/screens/GameDetailsScreen';
import MovieDetailsScreen from './src/screens/MovieDetailsScreen';
import TVDetailsScreen from './src/screens/TVDetailsScreen';
import BookDetailsScreen from './src/screens/BookDetailsScreen';
import MusicDetailsScreen from './src/screens/MusicDetailsScreen';
import MyListsScreen from './src/screens/MyListsScreen';
import SocialScreen from './src/screens/SocialScreen';
import UserProfileScreen from './src/screens/UserProfileScreen';
import LoginScreen from './src/screens/auth/LoginScreen';
import RegisterScreen from './src/screens/auth/RegisterScreen';
import ActorDetailsScreen from './src/screens/ActorDetailsScreen';
import CustomListDetailsScreen from './src/screens/CustomListDetailsScreen';
import ListsScreen from './src/screens/ListsScreen';
import MyCustomListsScreen from './src/screens/MyCustomListsScreen';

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

// Componente interno que puede usar useTranslation
const AppNavigator = ({ user }) => {
  const { t } = useTranslation();
  
  return (
    <NavigationContainer>
      <Stack.Navigator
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
          component={HomeScreen}
          options={{
            title: 'TRACKLY',
            headerShown: false,
            statusBarStyle: 'light',
            statusBarBackgroundColor: '#000000',
            animation: 'none',
          }}
        />

        {/* Detail Screens */}
        <Stack.Screen
          name="GameDetails"
          component={GameDetailsScreen}
          options={{ title: t('details.gameDetails') }}
        />
        <Stack.Screen
          name="MovieDetails"
          component={MovieDetailsScreen}
          options={{ title: t('details.movieDetails') }}
        />
        <Stack.Screen
          name="TVDetails"
          component={TVDetailsScreen}
          options={{ title: t('details.tvDetails') }}
        />
        <Stack.Screen
          name="BookDetails"
          component={BookDetailsScreen}
          options={{ title: t('details.bookDetails') }}
        />
        <Stack.Screen
          name="MusicDetails"
          component={MusicDetailsScreen}
          options={{ title: t('details.musicDetails') }}
        />

        {/* Other Screens */}
        <Stack.Screen
          name="MyLists"
          component={MyListsScreen}
          options={{ title: t('tabs.myLists') }}
        />
        <Stack.Screen
          name="Social"
          component={SocialScreen}
          options={{ title: t('tabs.social'), headerShown: false }}
        />
        <Stack.Screen
          name="UserProfile"
          component={UserProfileScreen}
          options={{ title: t('profile.title') }}
        />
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
        <Stack.Screen
          name="ActorDetails"
          component={ActorDetailsScreen}
          options={{ title: t('details.actorDetails') }}
        />
        <Stack.Screen
          name="CustomListDetails"
          component={CustomListDetailsScreen}
          options={{ title: '' }}
        />
      </Stack.Navigator>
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
      if (deviceGuestUID) {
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
    markStartupMilestone('app_effect_start');

    // Inicializar i18n primero
    const initializeApp = async () => {
      try {
        console.log('[APP] Inicializando sistema de internacionalización...');
        const i18nSuccess = await initI18n();
        markStartupMilestone('i18n_ready');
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
          markStartupMilestone('auto_guest_login_done');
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
        markStartupMilestone(user ? 'auth_state_resolved_logged_in' : 'auth_state_resolved_logged_out');

        // Actualizar el estado del usuario y dejar pasar a la app
        // inmediatamente: la sincronización con Firestore (o la limpieza
        // en logout) sigue por detrás sin bloquear la pantalla de carga.
        // Antes se esperaba (await) a que todo eso terminara antes de
        // quitar el splash, lo que en una conexión lenta podía dejar al
        // usuario mirando la pantalla de carga varios segundos en cada
        // apertura de la app.
        setUser(user);
        setLoading(false);
        markStartupMilestone('splash_dismissed');

        if (user) {
          console.log('[APP-AUTH] Usuario detectado, iniciando sincronización en segundo plano...');
          initializeSyncProcess()
            .then(() => {
              markStartupMilestone('sync_process_done');
              // Perfil público (nombre/foto, sin correo) y versión de la app
              syncMyPublicProfile();
            })
            .catch(error => {
              console.error('[APP-AUTH] Error inicializando sincronización:', error);
              markStartupMilestone('sync_process_error');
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
          <StatusBar barStyle="light-content" backgroundColor="#000000" />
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
          <StatusBar barStyle="light-content" backgroundColor="#000000" />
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
