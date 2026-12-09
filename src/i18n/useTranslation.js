import { useTranslation as useI18nTranslation } from 'react-i18next';
import { changeLanguage, getCurrentLanguage, getAvailableLanguages, getCurrentLanguageInfo } from './i18n';
import { NativeModules, Platform } from 'react-native';
import { useMemo } from 'react';

/**
 * Hook personalizado para usar el sistema de traducciones
 * Proporciona funciones de traducción y gestión de idiomas
 * 
 * @param {string} namespace - Namespace opcional para las traducciones
 * @returns {Object} Objeto con funciones y datos de traducción
 */
export const useTranslation = (namespace = 'translation') => {
  const { t: translate, i18n, ready } = useI18nTranslation(namespace);

  /**
   * Función de traducción principal
   * @param {string} key - Clave de traducción (ej: 'common.loading')
   * @param {Object} options - Opciones de interpolación y configuración
   * @returns {string} Texto traducido
   */
  const t = (key, options = {}) => {
    try {
      const translation = translate(key, options);
      
      // Si la traducción no se encuentra, devolver la clave como fallback
      if (translation === key && !translate.exists(key)) {
        console.warn(`[i18n] Traducción no encontrada para clave: ${key}`);
        // Devolver una versión más legible de la clave como fallback
        return key.split('.').pop() || key;
      }
      
      return translation;
    } catch (error) {
      console.error(`[i18n] Error traduciendo clave "${key}":`, error);
      return key;
    }
  };

  /**
   * Función para cambiar el idioma de la aplicación
   * @param {string} languageCode - Código del idioma ('es' o 'en')
   * @returns {Promise<boolean>} True si el cambio fue exitoso
   */
  const changeAppLanguage = async (languageCode) => {
    try {
      const success = await changeLanguage(languageCode);
      if (success) {
        console.log(`[i18n] Idioma cambiado exitosamente a: ${languageCode}`);
      }
      return success;
    } catch (error) {
      console.error(`[i18n] Error cambiando idioma a ${languageCode}:`, error);
      return false;
    }
  };

  /**
   * Función para obtener el idioma actual
   * @returns {string} Código del idioma actual
   */
  const currentLanguage = getCurrentLanguage();

  /**
   * Función para obtener información del idioma actual
   * @returns {Object} Información completa del idioma actual
   */
  const currentLanguageInfo = getCurrentLanguageInfo();

  /**
   * Función para obtener todos los idiomas disponibles
   * @returns {Array} Lista de idiomas disponibles
   */
  const availableLanguages = getAvailableLanguages();

  /**
   * Función para verificar si el idioma actual es español
   * @returns {boolean} True si el idioma actual es español
   */
  const isSpanish = () => currentLanguage === 'es';

  /**
   * Función para verificar si el idioma actual es inglés
   * @returns {boolean} True si el idioma actual es inglés
   */
  const isEnglish = () => currentLanguage === 'en';

  /**
   * Función para obtener traducción con pluralización
   * @param {string} key - Clave base (ej: 'profile.moviesCount')
   * @param {number} count - Número para pluralización
   * @param {Object} options - Opciones adicionales
   * @returns {string} Texto traducido con pluralización
   */
  const tPlural = (key, count, options = {}) => {
    try {
      return translate(key, { count, ...options });
    } catch (error) {
      console.error(`[i18n] Error en traducción plural "${key}":`, error);
      return `${count} ${key}`;
    }
  };

  /**
   * Función para obtener traducción con interpolación de variables
   * @param {string} key - Clave de traducción
   * @param {Object} variables - Variables para interpolar
   * @returns {string} Texto traducido con variables interpoladas
   */
  const tInterpolate = (key, variables = {}) => {
    try {
      return translate(key, variables);
    } catch (error) {
      console.error(`[i18n] Error en interpolación "${key}":`, error);
      return key;
    }
  };

  /**
   * Función para verificar si una traducción existe
   * @param {string} key - Clave de traducción a verificar
   * @returns {boolean} True si la traducción existe
   */
  const exists = (key) => {
    try {
      return translate.exists ? translate.exists(key) : false;
    } catch (error) {
      console.error(`[i18n] Error verificando existencia de "${key}":`, error);
      return false;
    }
  };

  /**
   * Función para obtener múltiples traducciones de una vez
   * @param {Array} keys - Array de claves de traducción
   * @returns {Object} Objeto con las traducciones
   */
  const tMultiple = (keys) => {
    try {
      const translations = {};
      keys.forEach(key => {
        translations[key] = t(key);
      });
      return translations;
    } catch (error) {
      console.error('[i18n] Error obteniendo múltiples traducciones:', error);
      return {};
    }
  };

  /**
   * Función para obtener traducciones de una sección completa
   * @param {string} section - Sección de traducciones (ej: 'common', 'auth')
   * @returns {Object} Objeto con todas las traducciones de la sección
   */
  const tSection = (section) => {
    try {
      // Obtener todas las claves de la sección desde los recursos
      const resources = i18n.getResourceBundle(currentLanguage, namespace);
      const sectionData = resources[section];
      
      if (!sectionData) {
        console.warn(`[i18n] Sección "${section}" no encontrada`);
        return {};
      }
      
      return sectionData;
    } catch (error) {
      console.error(`[i18n] Error obteniendo sección "${section}":`, error);
      return {};
    }
  };

  return {
    // Función principal de traducción
    t,
    
    // Funciones especializadas
    tPlural,
    tInterpolate,
    tMultiple,
    tSection,
    
    // Funciones de gestión de idioma
    changeLanguage: changeAppLanguage,
    
    // Información del idioma
    currentLanguage,
    currentLanguageInfo,
    availableLanguages,
    
    // Funciones de utilidad
    isSpanish,
    isEnglish,
    exists,
    
    // Estado del sistema i18n
    ready,
    i18n
  };
};

/**
 * Hook especial para pantallas de autenticación que usa el idioma del sistema
 * En lugar del idioma guardado en la app, detecta el idioma del dispositivo
 * 
 * @returns {Object} Objeto con funciones de traducción basadas en el idioma del sistema
 */
export const useSystemTranslation = () => {
  const { t: translate, i18n } = useI18nTranslation('translation');

  /**
   * Detecta el idioma del sistema del dispositivo (memoizado)
   * @returns {string} Código del idioma del sistema ('es' o 'en' como fallback)
   */
  const systemLanguage = useMemo(() => {
    try {
      console.log('[i18n] === DETECCIÓN DE IDIOMA DEL SISTEMA ===');
      console.log('[i18n] Platform.OS:', Platform.OS);
      
      let detectedLanguage = 'en'; // INGLÉS por defecto
      let detectionMethod = 'default';
      
      // 🔄 MÉTODO 1: Intl API (más confiable)
      if (typeof Intl !== 'undefined' && Intl.DateTimeFormat) {
        try {
          const intlLocale = Intl.DateTimeFormat().resolvedOptions().locale;
          console.log('[i18n] 📍 Intl.DateTimeFormat.locale:', intlLocale);
          
          if (intlLocale) {
            const normalizedLocale = intlLocale.toLowerCase();
            if (normalizedLocale.startsWith('es') || normalizedLocale.includes('es-')) {
              detectedLanguage = 'es';
              detectionMethod = 'Intl API';
              console.log('[i18n] 🇪🇸 ESPAÑOL detectado via Intl API');
            } else if (normalizedLocale.startsWith('en') || normalizedLocale.includes('en-')) {
              detectedLanguage = 'en';
              detectionMethod = 'Intl API';
              console.log('[i18n] 🇺🇸 INGLÉS detectado via Intl API');
            }
          }
        } catch (intlError) {
          console.log('[i18n] ❌ Intl API error:', intlError.message);
        }
      }
      
      // 🔄 MÉTODO 2: Platform-specific (solo si Intl no funcionó)
      if (detectionMethod === 'default') {
        if (Platform.OS === 'android') {
          try {
            const locale = Platform.constants?.localeIdentifier ||
                          Platform.constants?.Locale ||
                          Platform.constants?.locale;
            console.log('[i18n] 📍 Android Platform locale:', locale);
            
            if (locale) {
              const normalizedLocale = locale.toLowerCase();
              if (normalizedLocale.includes('es')) {
                detectedLanguage = 'es';
                detectionMethod = 'Android Platform';
                console.log('[i18n] 🇪🇸 ESPAÑOL detectado via Android Platform');
              } else if (normalizedLocale.includes('en')) {
                detectedLanguage = 'en';
                detectionMethod = 'Android Platform';
                console.log('[i18n] 🇺🇸 INGLÉS detectado via Android Platform');
              }
            }
          } catch (error) {
            console.log('[i18n] ❌ Android Platform error:', error.message);
          }
        } else if (Platform.OS === 'ios') {
          try {
            const iosLocale = NativeModules?.SettingsManager?.settings?.AppleLocale ||
                             NativeModules?.SettingsManager?.settings?.AppleLanguages?.[0];
            console.log('[i18n] 📍 iOS locale:', iosLocale);
            
            if (iosLocale) {
              const normalizedLocale = iosLocale.toLowerCase();
              if (normalizedLocale.includes('es')) {
                detectedLanguage = 'es';
                detectionMethod = 'iOS Settings';
                console.log('[i18n] 🇪🇸 ESPAÑOL detectado via iOS Settings');
              } else if (normalizedLocale.includes('en')) {
                detectedLanguage = 'en';
                detectionMethod = 'iOS Settings';
                console.log('[i18n] 🇺🇸 INGLÉS detectado via iOS Settings');
              }
            }
          } catch (error) {
            console.log('[i18n] ❌ iOS Settings error:', error.message);
          }
        }
      }
      
      console.log('[i18n] 🏁 RESULTADO FINAL:');
      console.log('[i18n]    - Idioma:', detectedLanguage);
      console.log('[i18n]    - Método:', detectionMethod);
      console.log('[i18n] === FIN DETECCIÓN ===');
      
      return detectedLanguage;
    } catch (error) {
      console.error('[i18n] ❌ ERROR GRAVE en detección:', error);
      return 'en'; // Fallback seguro a inglés
    }
  }, []); // 🔥 CACHEADO: Solo se ejecuta una vez por instancia del hook

  /**
   * Función de traducción que usa el idioma del sistema
   * @param {string} key - Clave de traducción (ej: 'auth.login')
   * @param {Object} options - Opciones de interpolación
   * @returns {string} Texto traducido en el idioma del sistema
   */
  const t = (key, options = {}) => {
    try {
      // Obtener recursos del idioma del sistema
      const resources = i18n.getResourceBundle(systemLanguage, 'translation');
      
      if (!resources) {
        console.warn(`[i18n] Recursos no encontrados para idioma del sistema: ${systemLanguage}`);
        return key;
      }
      
      // Navegar por la estructura anidada de claves
      const keys = key.split('.');
      let translation = resources;
      
      for (const k of keys) {
        if (translation && typeof translation === 'object' && translation[k] !== undefined) {
          translation = translation[k];
        } else {
          console.warn(`[i18n] Traducción no encontrada para clave: ${key} en idioma ${systemLanguage}`);
          return key.split('.').pop() || key;
        }
      }
      
      // Manejar interpolación simple
      if (typeof translation === 'string' && options && Object.keys(options).length > 0) {
        let result = translation;
        Object.entries(options).forEach(([placeholder, value]) => {
          const regex = new RegExp(`{{${placeholder}}}`, 'g');
          result = result.replace(regex, String(value));
        });
        return result;
      }
      
      return typeof translation === 'string' ? translation : key;
    } catch (error) {
      console.error(`[i18n] Error traduciendo clave "${key}" con idioma del sistema:`, error);
      return key;
    }
  };
  
  return {
    t,
    systemLanguage: systemLanguage,
    isSystemSpanish: () => systemLanguage === 'es',
    isSystemEnglish: () => systemLanguage === 'en'
  };
};

/**
 * Hook temporal para forzar español en pantallas de auth durante testing
 * Útil para probar mientras se resuelve la detección automática
 */
export const useForceSpanishTranslation = () => {
  const { i18n } = useI18nTranslation('translation');
  
  const t = (key, options = {}) => {
    try {
      console.log('[i18n] 🔧 FORZANDO ESPAÑOL - traduciendo:', key);
      
      // Obtener recursos en español directamente
      const resources = i18n.getResourceBundle('es', 'translation');
      
      if (!resources) {
        console.warn('[i18n] ❌ Recursos en español no encontrados');
        return key;
      }
      
      // Navegar por la estructura anidada de claves
      const keys = key.split('.');
      let translation = resources;
      
      for (const k of keys) {
        if (translation && typeof translation === 'object' && translation[k] !== undefined) {
          translation = translation[k];
        } else {
          console.warn(`[i18n] ❌ Traducción no encontrada para clave: ${key} en español`);
          return key.split('.').pop() || key;
        }
      }
      
      // Manejar interpolación simple
      if (typeof translation === 'string' && options && Object.keys(options).length > 0) {
        let result = translation;
        Object.entries(options).forEach(([placeholder, value]) => {
          const regex = new RegExp(`{{${placeholder}}}`, 'g');
          result = result.replace(regex, String(value));
        });
        return result;
      }
      
      console.log('[i18n] ✅ Traducción española:', translation);
      return typeof translation === 'string' ? translation : key;
    } catch (error) {
      console.error(`[i18n] ❌ Error forzando español para "${key}":`, error);
      return key;
    }
  };
  
  return {
    t,
    systemLanguage: 'es',
    isSystemSpanish: () => true,
    isSystemEnglish: () => false
  };
};

export default useTranslation; 