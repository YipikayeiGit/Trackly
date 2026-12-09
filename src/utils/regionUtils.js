import { Platform, NativeModules } from 'react-native';

/**
 * Mapeo de locales/idiomas a códigos de región de TMDB
 */
const LOCALE_TO_REGION_MAP = {
  // Estados Unidos
  'en-US': 'US',
  'en': 'US',
  
  // España
  'es-ES': 'ES',
  'es': 'ES', // Por defecto español va a España
  
  // Latinoamérica
  'es-MX': 'MX', // México
  'es-AR': 'AR', // Argentina
  'es-CO': 'CO', // Colombia
  'es-CL': 'CL', // Chile
  'es-PE': 'PE', // Perú
  'es-VE': 'VE', // Venezuela
  'es-EC': 'EC', // Ecuador
  'es-UY': 'UY', // Uruguay
  'es-PY': 'PY', // Paraguay
  'es-BO': 'BO', // Bolivia
  'es-CR': 'CR', // Costa Rica
  'es-PA': 'PA', // Panamá
  'es-GT': 'GT', // Guatemala
  'es-HN': 'HN', // Honduras
  'es-SV': 'SV', // El Salvador
  'es-NI': 'NI', // Nicaragua
  'es-DO': 'DO', // República Dominicana
  'es-CU': 'CU', // Cuba
  'es-PR': 'PR', // Puerto Rico
  
  // Brasil
  'pt-BR': 'BR',
  'pt': 'BR',
  
  // Francia
  'fr-FR': 'FR',
  'fr': 'FR',
  
  // Alemania
  'de-DE': 'DE',
  'de': 'DE',
  
  // Italia
  'it-IT': 'IT',
  'it': 'IT',
  
  // Reino Unido
  'en-GB': 'GB',
  
  // Canadá
  'en-CA': 'CA',
  'fr-CA': 'CA',
  
  // Otros países europeos
  'nl-NL': 'NL', // Países Bajos
  'sv-SE': 'SE', // Suecia
  'da-DK': 'DK', // Dinamarca
  'no-NO': 'NO', // Noruega
  'fi-FI': 'FI', // Finlandia
  'pl-PL': 'PL', // Polonia
  'cs-CZ': 'CZ', // República Checa
  'hu-HU': 'HU', // Hungría
  'sk-SK': 'SK', // Eslovaquia
  'sl-SI': 'SI', // Eslovenia
  'hr-HR': 'HR', // Croacia
  'bg-BG': 'BG', // Bulgaria
  'ro-RO': 'RO', // Rumania
  'el-GR': 'GR', // Grecia
  'et-EE': 'EE', // Estonia
  'lv-LV': 'LV', // Letonia
  'lt-LT': 'LT', // Lituania
  'mt-MT': 'MT', // Malta
  
  // Asia
  'ja-JP': 'JP', // Japón
  'ko-KR': 'KR', // Corea del Sur
  'zh-CN': 'CN', // China
  'zh-TW': 'TW', // Taiwán
  'zh-HK': 'HK', // Hong Kong
  'th-TH': 'TH', // Tailandia
  'vi-VN': 'VN', // Vietnam
  'id-ID': 'ID', // Indonesia
  'ms-MY': 'MY', // Malasia
  'tl-PH': 'PH', // Filipinas
  'hi-IN': 'IN', // India
  
  // Otros
  'ar': 'SA', // Árabe -> Arabia Saudí
  'tr-TR': 'TR', // Turquía
  'ru-RU': 'RU', // Rusia
  'uk-UA': 'UA', // Ucrania
  'he-IL': 'IL', // Israel
  'fa-IR': 'IR', // Irán
  'ur-PK': 'PK', // Pakistán
};

/**
 * Región por defecto si no se puede detectar
 */
const DEFAULT_REGION = 'US';

/**
 * Obtiene el idioma/locale del sistema de manera segura
 */
const getSystemLocale = () => {
  try {
    let locale;
    
    // Usar un enfoque más simple y seguro
    if (Platform.OS === 'ios') {
      // En iOS, intentar obtener el locale de manera segura
      try {
        locale = NativeModules.SettingsManager?.settings?.AppleLocale ||
                 NativeModules.SettingsManager?.settings?.AppleLanguages?.[0];
      } catch (e) {
        console.log('[REGION] Error accediendo a SettingsManager en iOS');
      }
    } else if (Platform.OS === 'android') {
      // En Android, intentar obtener el locale de manera segura
      try {
        locale = NativeModules.I18nManager?.localeIdentifier;
      } catch (e) {
        console.log('[REGION] Error accediendo a I18nManager en Android');
      }
    }
    
    // Si no se puede obtener del módulo nativo, usar navigator (web)
    if (!locale && typeof navigator !== 'undefined') {
      try {
        locale = navigator.language || navigator.languages?.[0];
      } catch (e) {
        console.log('[REGION] Error accediendo a navigator');
      }
    }
    
    // Fallback por defecto - usar es-ES para España
    if (!locale) {
      console.log('[REGION] No se pudo detectar el idioma del sistema, usando es-ES por defecto');
      return 'es-ES';
    }
    
    console.log(`[REGION] Idioma del sistema detectado: ${locale}`);
    return locale;
  } catch (error) {
    console.error('[REGION] Error al detectar idioma del sistema:', error);
    return 'es-ES'; // Fallback seguro
  }
};

/**
 * Convierte un locale a código de región de TMDB
 */
const localeToRegion = (locale) => {
  if (!locale) return DEFAULT_REGION;
  
  // Normalizar el locale (convertir a minúsculas y manejar variantes)
  const normalizedLocale = locale.toLowerCase().replace('_', '-');
  
  // Buscar coincidencia exacta primero
  if (LOCALE_TO_REGION_MAP[normalizedLocale]) {
    return LOCALE_TO_REGION_MAP[normalizedLocale];
  }
  
  // Si no hay coincidencia exacta, buscar por idioma base
  const languageCode = normalizedLocale.split('-')[0];
  if (LOCALE_TO_REGION_MAP[languageCode]) {
    return LOCALE_TO_REGION_MAP[languageCode];
  }
  
  // Si no se encuentra, usar región por defecto
  console.log(`[REGION] No se encontró mapeo para locale: ${locale}, usando región por defecto: ${DEFAULT_REGION}`);
  return DEFAULT_REGION;
};

/**
 * Obtiene la región del usuario basada en su idioma/locale del sistema
 */
export const getUserRegion = () => {
  try {
    const systemLocale = getSystemLocale();
    const region = localeToRegion(systemLocale);
    
    console.log(`[REGION] Locale: ${systemLocale} -> Región: ${region}`);
    
    // Validaciones adicionales
    if (!region || region.length !== 2) {
      console.log(`[REGION] Región inválida, usando ES por defecto`);
      return 'ES'; // Fallback para España
    }
    
    return region;
  } catch (error) {
    console.error('[REGION] Error al obtener región:', error);
    return 'ES'; // Fallback seguro
  }
};

/**
 * Obtiene información detallada de la localización del usuario
 */
export const getUserLocaleInfo = () => {
  const systemLocale = getSystemLocale();
  const region = localeToRegion(systemLocale);
  
  return {
    locale: systemLocale,
    region: region,
    language: systemLocale.split('-')[0],
    isSpanish: systemLocale.startsWith('es'),
    isLatinAmerica: systemLocale.startsWith('es-') && !systemLocale.startsWith('es-ES')
  };
}; 