import { initializeApp } from 'firebase/app';
import { initializeAuth, getReactNativePersistence } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, enableNetwork, disableNetwork, enableIndexedDbPersistence, CACHE_SIZE_UNLIMITED, initializeFirestore } from 'firebase/firestore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as WebBrowser from 'expo-web-browser';
import NetInfo from '@react-native-community/netinfo';

// Asegurar que la autenticación web cierra el navegador después del login
WebBrowser.maybeCompleteAuthSession();

// Variable para rastrear el estado de la red
let isNetworkConnected = true;

// Configuración de Firebase
const firebaseConfig = {
  // Valores inyectados en la compilación desde los secrets de GitHub
  // (EXPO_PUBLIC_FIREBASE_*). No escribir claves aquí: el repo es público.
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

// Inicializar Firebase
console.log('Inicializando Firebase con el siguiente projectId:', firebaseConfig.projectId);
const app = initializeApp(firebaseConfig);

// Inicializar Auth con persistencia
console.log('Inicializando Auth de Firebase...');
const auth = initializeAuth(app, {
  persistence: getReactNativePersistence(AsyncStorage)
});

// Inicializar Firestore con la región específica
console.log('Inicializando Firestore con persistencia en región eur3...');

// Usar la versión más simple y estable de inicialización
const db = getFirestore(app);

// Habilitar persistencia con caché ilimitado para mejor soporte offline
try {
  enableIndexedDbPersistence(db, {
    cacheSizeBytes: CACHE_SIZE_UNLIMITED
  }).then(() => {
    console.log('✅ Persistencia de Firestore habilitada correctamente');
  }).catch(err => {
    console.error('Error al habilitar persistencia de Firestore (no crítico):', err);
    if (err.code === 'failed-precondition') {
      console.log('⚠️ Múltiples pestañas abiertas, la persistencia solo funciona en una pestaña a la vez');
    } else if (err.code === 'unimplemented') {
      console.log('⚠️ El navegador actual no soporta persistencia de IndexedDB');
    }
  });
} catch (error) {
  console.error('Error general al configurar persistencia:', error);
}

// Configurar manejo de conectividad para Firestore
const setupNetworkListeners = () => {
  try {
    // Evitar múltiples listeners
    let networkChangeInProgress = false;
    
    // Manejar la conectividad para optimizar Firestore
    NetInfo.addEventListener(state => {
      // Evitar cambios demasiado frecuentes
      if (networkChangeInProgress) return;
      
      const isConnected = state.isConnected === true;
      
      // Solo actualizar si el estado ha cambiado
      if (isConnected !== isNetworkConnected) {
        networkChangeInProgress = true;
        isNetworkConnected = isConnected;
        
        setTimeout(() => {
          if (isConnected) {
            // Habilitar conexión cuando hay internet
            console.log('Conectado a internet, habilitando Firestore');
            enableNetwork(db).catch(err => {
              console.error('Error al habilitar red de Firestore:', err);
            });
          } else {
            // Deshabilitar conexión cuando no hay internet
            console.log('Sin conexión a internet, deshabilitando Firestore');
            disableNetwork(db).catch(err => {
              console.error('Error al deshabilitar red de Firestore:', err);
            });
          }
          networkChangeInProgress = false;
        }, 1000); // Pequeño retraso para evitar oscilaciones
      }
    });
    
    console.log('Listeners de red configurados correctamente');
  } catch (error) {
    console.error('Error configurando listeners de red:', error);
  }
};

// Función para comprobar si hay conexión (sin exportarla aquí)
const checkNetworkStatus = async () => {
  try {
    // Usar método de fetch directo en lugar de NetInfo que está fallando
    try {
      const response = await fetch('https://www.google.com', {
        method: 'HEAD',
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
        timeout: 5000
      });
      isNetworkConnected = true;
      console.log('Conexión a internet detectada correctamente');
      return true;
    } catch (e) {
      // Intentar con otra URL como respaldo
      try {
        const backupResponse = await fetch('https://www.cloudflare.com', {
          method: 'HEAD',
          cache: 'no-store',
          timeout: 5000
        });
        isNetworkConnected = true;
        return true;
      } catch (backupError) {
        console.log('Error al verificar conexión, asumiendo sin red');
        isNetworkConnected = false;
        return false;
      }
    }
  } catch (error) {
    console.log('Error en checkNetworkStatus:', error);
    // En caso de error en la verificación, asumimos que hay conexión
    // para evitar bloquear funcionalidades de la app
    isNetworkConnected = true;
    return true;
  }
};

// Llamar a la configuración de red
try {
  setupNetworkListeners();
  // Comprobar el estado de la red al inicio
  checkNetworkStatus();
} catch (error) {
  console.error('Error al configurar listeners de red:', error);
}

// Exportar todas las variables y funciones necesarias
export { auth, db, isNetworkConnected, checkNetworkStatus }; 