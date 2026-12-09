// Configuración segura de APIs usando Vercel Functions
// Las API keys están protegidas en el servidor

// URL base de tus funciones serverless
// IMPORTANTE: Cambiar por tu dominio real de Vercel
let API_BASE_URL = 'https://track-all-verce.vercel.app/api'; // Dominio correcto de Vercel

// Funciones para hacer peticiones seguras a las APIs
export const fetchFromTMDB = async (endpoint, params = {}) => {
  try {
    const response = await fetch(`${API_BASE_URL}/tmdb`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        endpoint,
        params
      })
    });

    if (!response.ok) {
      throw new Error(`Error en TMDB API: ${response.status}`);
    }

    return await response.json();
  } catch (error) {
    console.error('Error en fetchFromTMDB:', error);
    return endpoint.includes('search') ? { results: [] } : null;
  }
};

export const fetchFromRAWG = async (endpoint, params = {}) => {
  try {
    const response = await fetch(`${API_BASE_URL}/rawg`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        endpoint,
        params
      })
    });

    if (!response.ok) {
      throw new Error(`Error en RAWG API: ${response.status}`);
    }

    return await response.json();
  } catch (error) {
    console.error('Error en fetchFromRAWG:', error);
    return null;
  }
};

export const getSpotifyToken = async () => {
  try {
    const response = await fetch(`${API_BASE_URL}/spotify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'token'
      })
    });

    if (!response.ok) {
      throw new Error(`Error obteniendo token de Spotify: ${response.status}`);
    }

    const data = await response.json();
    return data.access_token;
  } catch (error) {
    console.error('Error obteniendo token de Spotify:', error);
    return '';
  }
};

export const searchSpotify = async (query, type = 'track') => {
  try {
    // Primero obtener el token
    const token = await getSpotifyToken();
    if (!token) {
      throw new Error('No se pudo obtener token de Spotify');
    }

    const response = await fetch(`${API_BASE_URL}/spotify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'search',
        params: {
          token,
          query,
          type
        }
      })
    });

    if (!response.ok) {
      throw new Error(`Error en búsqueda de Spotify: ${response.status}`);
    }

    return await response.json();
  } catch (error) {
    console.error('Error en búsqueda de Spotify:', error);
    return { tracks: { items: [] } };
  }
};

// Funciones para APIs que no requieren autenticación especial
export const fetchFromGoogleBooks = async (endpoint, params = {}) => {
  try {
    // Google Books API es gratuita y no requiere autenticación para búsquedas básicas
    const queryParams = new URLSearchParams(params).toString();
    const url = `https://www.googleapis.com/books/v1${endpoint}?${queryParams}`;
    
    const response = await fetch(url);
    
    if (!response.ok) {
      throw new Error(`Error en Google Books API: ${response.status}`);
    }
    
    return await response.json();
  } catch (error) {
    console.error('Error en fetchFromGoogleBooks:', error);
    return { items: [] };
  }
};

export const fetchFromNYTimes = async (endpoint, params = {}) => {
  try {
    console.log('[NYT Client] Iniciando petición con endpoint:', endpoint, 'params:', params);
    
    // Detectar idioma actual del usuario (importación dinámica para evitar problemas de ciclo)
    let currentLanguage = 'en';
    try {
      const i18n = require('../i18n/i18n');
      currentLanguage = i18n.getCurrentLanguage() || 'en';
    } catch (error) {
      console.log('[NYT Client] No se pudo detectar idioma, usando inglés por defecto');
    }
    
    console.log('[NYT Client] Idioma detectado:', currentLanguage);
    
    const requestBody = {
      action: endpoint === 'bestsellers' ? 'bestsellers' : endpoint,
      list: params.list || 'all',
      page: params.page || 1,
      limit: params.limit || 20,
      language: currentLanguage, // Enviar idioma a la API
      ...params
    };
    
    console.log('[NYT Client] Request body:', requestBody);
    
    const response = await fetch(`${API_BASE_URL}/nytimes`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody)
    });

    console.log('[NYT Client] Respuesta del servidor:', response.status, response.statusText);

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      console.log('[NYT Client] Error data:', errorData);
      throw new Error(`Error en NYT API: ${response.status} - ${errorData.message || response.statusText}`);
    }

    const data = await response.json();
    console.log('[NYT Client] Datos raw recibidos:', data);
    
    // Debug de localización
    if (data.localization_info) {
      console.log('[NYT Client] 🌍 INFO DE LOCALIZACIÓN:', data.localization_info);
      if (data.localization_info.sample_localized_titles?.length > 0) {
        console.log('[NYT Client] 📖 Ejemplos de localización:', data.localization_info.sample_localized_titles);
      }
    }
    
    console.log('[NYT Client] Datos recibidos exitosamente:', {
      hasResults: !!data.results,
      resultsCount: data.results?.length || 0,
      page: data.page,
      totalPages: data.total_pages,
      hasNextPage: data.has_next_page
    });
    
    return data;
  } catch (error) {
    console.error('[NYT Client] Error en fetchFromNYTimes:', error);
    return { results: [], page: 1, total_pages: 0, has_next_page: false };
  }
};

// Función de configuración para establecer la URL base
export const setApiBaseUrl = (url) => {
  API_BASE_URL = url;
};

// Función para verificar la conectividad con el servidor
export const checkServerHealth = async () => {
  try {
    const response = await fetch(`${API_BASE_URL}/health`);
    return response.ok;
  } catch (error) {
    console.error('Error verificando salud del servidor:', error);
    return false;
  }
}; 