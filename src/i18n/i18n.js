import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { Platform, NativeModules } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Importar archivos de traducción
import { getLocales } from 'react-native-localize';
import es from './languages/es.json';
import en from './languages/en.json';

// Función para detectar el idioma del sistema
const getSystemLanguage = () => {
  try {
    let systemLanguage = 'es'; // Fallback a español por defecto

    // Idiomas preferidos del móvil, en orden (el primero que soportemos gana)
    const fromLocalize = (() => {
      try {
        const list = getLocales() || [];
        const hit = list.find((l) => ['es', 'en'].includes(String(l?.languageCode || '').toLowerCase()));
        return hit ? String(hit.languageCode).toLowerCase() : null;
      } catch (e) { return null; }
    })();
    if (fromLocalize) {
      systemLanguage = fromLocalize;
    } else if (Platform.OS === 'android') {
      // Android (versiones antiguas de React Native)
      systemLanguage = NativeModules.I18nManager?.localeIdentifier?.substring(0, 2) || 'es';
    } else if (Platform.OS === 'ios') {
      // iOS
      const locale = NativeModules.SettingsManager?.settings?.AppleLocale ||
                    NativeModules.SettingsManager?.settings?.AppleLanguages?.[0];
      if (locale) {
        systemLanguage = locale.substring(0, 2);
      }
    } else {
      // Web/otros
      if (typeof navigator !== 'undefined') {
        const browserLanguage = navigator.language || navigator.languages?.[0];
        if (browserLanguage) {
          systemLanguage = browserLanguage.substring(0, 2);
        }
      }
    }

    // Solo soportamos español e inglés
    if (!['es', 'en'].includes(systemLanguage)) {
      systemLanguage = 'es'; // Fallback a español
    }

    console.log('[i18n] Sistema detectado idioma:', systemLanguage);
    return systemLanguage;
  } catch (error) {
    console.log('[i18n] Error detectando idioma del sistema:', error);
    return 'es'; // Fallback seguro
  }
};

// Función para obtener el idioma guardado por el usuario
const getSavedLanguage = async () => {
  try {
    const savedLanguage = await AsyncStorage.getItem('userLanguage');
    if (savedLanguage && ['es', 'en'].includes(savedLanguage)) {
      console.log('[i18n] Idioma guardado encontrado:', savedLanguage);
      return savedLanguage;
    }
  } catch (error) {
    console.log('[i18n] Error obteniendo idioma guardado:', error);
  }
  return null;
};

// Función para determinar el idioma inicial
const getInitialLanguage = async () => {
  // 1. Primero intentar obtener el idioma guardado por el usuario
  const savedLanguage = await getSavedLanguage();
  if (savedLanguage) {
    return savedLanguage;
  }

  // 2. Si no hay idioma guardado, usar el del sistema
  const systemLanguage = getSystemLanguage();
  
  // 3. Guardar el idioma del sistema como preferencia inicial
  try {
    await AsyncStorage.setItem('userLanguage', systemLanguage);
    console.log('[i18n] Guardando idioma inicial del sistema:', systemLanguage);
  } catch (error) {
    console.log('[i18n] Error guardando idioma inicial:', error);
  }

  return systemLanguage;
};

// Configuración de i18next
const i18nConfig = {
  // Configuración de recursos (traducciones)
  resources: {
    es: {
      translation: es
    },
    en: {
      translation: en
    }
  },
  
  // Idioma por defecto
  fallbackLng: 'es',
  
  // Idiomas soportados
  supportedLngs: ['es', 'en'],
  
  // Configuración de detección
  lng: 'es', // Se establecerá dinámicamente
  
  // Configuración de interpolación
  interpolation: {
    escapeValue: false, // React ya hace escape por defecto
    formatSeparator: ',',
    format: function(value, format, lng) {
      if (format === 'number') return value.toLocaleString(lng);
      if (format === 'currency') return value.toLocaleString(lng, { style: 'currency', currency: 'EUR' });
      return value;
    }
  },
  
  // Configuración de namespace
  defaultNS: 'translation',
  
  // Configuración de debug (solo en desarrollo)
  debug: __DEV__,
  
  // Configuración de react-i18next
  react: {
    useSuspense: false, // Evitar problemas con React Native
    bindI18n: 'languageChanged loaded',
    bindI18nStore: 'added removed',
    transSupportBasicHtmlNodes: true,
    transKeepBasicHtmlNodesFor: ['br', 'strong', 'i', 'em']
  },
  
  // Configuración de cache
  cache: {
    enabled: true
  }
};

// Función para inicializar i18n
export const initI18n = async () => {
  try {
    // Obtener el idioma inicial
    const initialLanguage = await getInitialLanguage();
    
    // Establecer el idioma en la configuración
    i18nConfig.lng = initialLanguage;
    
    // Inicializar i18next
    await i18n
      .use(initReactI18next)
      .init(i18nConfig);
    
    console.log('[i18n] Sistema inicializado con idioma:', initialLanguage);
    console.log('[i18n] Idiomas disponibles:', i18n.languages);
    
    return true;
  } catch (error) {
    console.error('[i18n] Error inicializando sistema:', error);
    
    // Inicialización de emergencia con configuración mínima
    try {
      await i18n
        .use(initReactI18next)
        .init({
          ...i18nConfig,
          lng: 'es'
        });
      console.log('[i18n] Inicialización de emergencia exitosa');
      return true;
    } catch (emergencyError) {
      console.error('[i18n] Error en inicialización de emergencia:', emergencyError);
      return false;
    }
  }
};

// Función para cambiar idioma
export const changeLanguage = async (language) => {
  try {
    if (!['es', 'en'].includes(language)) {
      console.error('[i18n] Idioma no soportado:', language);
      return false;
    }

    // Cambiar idioma en i18next
    await i18n.changeLanguage(language);
    
    // Guardar preferencia en AsyncStorage
    await AsyncStorage.setItem('userLanguage', language);
    
    console.log('[i18n] Idioma cambiado a:', language);
    return true;
  } catch (error) {
    console.error('[i18n] Error cambiando idioma:', error);
    return false;
  }
};

// Función para obtener el idioma actual
export const getCurrentLanguage = () => {
  return i18n.language || 'es';
};

// Función para obtener idiomas disponibles
export const getAvailableLanguages = () => {
  return [
    { code: 'es', name: 'Español', nativeName: 'Español' },
    { code: 'en', name: 'English', nativeName: 'English' }
  ];
};

// Función para verificar si un idioma está disponible
export const isLanguageSupported = (language) => {
  return ['es', 'en'].includes(language);
};

// Función para obtener información del idioma actual
export const getCurrentLanguageInfo = () => {
  const currentLang = getCurrentLanguage();
  const languages = getAvailableLanguages();
  return languages.find(lang => lang.code === currentLang) || languages[0];
};

// Exportar la instancia de i18n
export default i18n; 