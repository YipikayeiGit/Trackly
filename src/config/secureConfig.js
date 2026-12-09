// Configuración segura de APIs para producción
// Las API keys están protegidas en el servidor - NO HAY CLAVES EXPUESTAS

// URL de la API segura
const API_BASE_URL = 'https://track-all-verce.vercel.app/api';

// Caché en memoria para respuestas de APIs externas. Vive mientras la app
// está abierta (se pierde al cerrarla del todo, que es justo lo que
// queremos: datos frescos en cada sesión, pero instantáneos al cambiar de
// categoría de un lado a otro dentro de la misma sesión).
const responseCache = new Map();

const getCached = (key, ttlMs) => {
  const entry = responseCache.get(key);
  if (entry && Date.now() - entry.timestamp < ttlMs) {
    return entry.data;
  }
  return null;
};

const setCached = (key, data) => {
  responseCache.set(key, { data, timestamp: Date.now() });
};

// Funciones para hacer peticiones seguras a las APIs
export const fetchFromTMDB = async (endpoint, params = {}) => {
  const cacheKey = `tmdb:${endpoint}:${JSON.stringify(params)}`;
  const cached = getCached(cacheKey, 5 * 60 * 1000); // 5 min
  if (cached) return cached;

  try {
    // GET (en vez de POST): las peticiones GET son las que pueden
    // aprovechar caché HTTP intermedia; con POST nunca se cachean.
    const queryParams = new URLSearchParams({
      endpoint,
      params: JSON.stringify(params)
    });
    const response = await fetch(`${API_BASE_URL}/tmdb?${queryParams}`, {
      method: 'GET'
    });

    if (!response.ok) {
      throw new Error(`Error en TMDB API: ${response.status}`);
    }

    const data = await response.json();
    setCached(cacheKey, data);
    return data;
  } catch (error) {
    console.error('Error en fetchFromTMDB:', error);
    if (endpoint.includes('/search') || endpoint.includes('/discover') || endpoint.includes('/trending')) {
      return { results: [], page: 1, total_pages: 0 };
    } else if (endpoint.includes('/movie') || endpoint.includes('/tv')) {
      return null;
    } else {
      return {};
    }
  }
};

export const fetchFromRAWG = async (endpoint, params = {}) => {
  try {
    console.log(`[RAWG] Iniciando petición para endpoint: ${endpoint}`);
    console.log(`[RAWG] Parámetros recibidos:`, params);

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

    const data = await response.json();
    console.log(`[RAWG] Datos recibidos:`, data ? 'Datos válidos' : 'Sin datos');
    return data;
  } catch (error) {
    console.error(`[RAWG] Error en fetchFromRAWG para ${endpoint}:`, error);
    return null;
  }
};

export const fetchFromGoogleBooks = async (endpoint, params = {}) => {
  const cacheKey = `googlebooks:${endpoint}:${JSON.stringify(params)}`;
  const cached = getCached(cacheKey, 10 * 60 * 1000); // 10 min
  if (cached) return cached;

  try {
    // A través de nuestro proxy (en vez de directo a Google) para que el
    // servidor añada la API key: las peticiones anónimas a Google Books
    // tienen una cuota muy baja y con la búsqueda combinando categorías
    // (se consulta en cada búsqueda, no solo cuando el usuario está en
    // Libros) se agotaba enseguida devolviendo 429.
    const queryParams = new URLSearchParams({
      endpoint,
      params: JSON.stringify(params)
    });
    const response = await fetch(`${API_BASE_URL}/googlebooks?${queryParams}`, {
      method: 'GET'
    });

    if (response.status === 404) {
      console.log(`Recurso no encontrado en Google Books: ${endpoint}`);
      return { items: [] };
    }

    if (!response.ok) {
      throw new Error(`Error en Google Books API: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    setCached(cacheKey, data);
    return data;
  } catch (error) {
    console.error('Error en fetchFromGoogleBooks:', error);
    return { items: [] };
  }
};

export const fetchFromOpenCritic = async (endpoint, params = {}) => {
  try {
    const response = await fetch(`${API_BASE_URL}/opencritic`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        endpoint,
        params
      })
    });

    if (response.status === 404) {
      console.log(`Recurso no encontrado en OpenCritic: ${endpoint}`);
      return [];
    }

    if (!response.ok) {
      throw new Error(`Error en OpenCritic API: ${response.status} ${response.statusText}`);
    }

    return await response.json();
  } catch (error) {
    console.error('Error en fetchFromOpenCritic:', error);
    return endpoint.includes('search') ? [] : null;
  }
};

export const getSpotifyToken = async () => {
  try {
    console.log('Obteniendo token de Spotify...');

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
      const errorText = await response.text();
      console.error('Error en respuesta de Spotify:', response.status, errorText);
      throw new Error(`Error en Spotify API: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    console.log('Token de Spotify obtenido correctamente');
    return data.access_token;
  } catch (error) {
    console.error('Error obteniendo token de Spotify:', error);
    return '';
  }
};

export const getIGDBToken = async () => {
  try {
    console.log('Obteniendo token de IGDB...');

    const response = await fetch(`${API_BASE_URL}/igdb`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'token'
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('Error obteniendo token de IGDB:', response.status, errorText);
      throw new Error(`Error en IGDB Auth API: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    console.log('Token de IGDB obtenido correctamente');

    return {
      accessToken: data.access_token,
      clientId: data.client_id
    };
  } catch (error) {
    console.error('Error obteniendo token de IGDB:', error);
    return {
      accessToken: '',
      clientId: ''
    };
  }
};

export const fetchFromNYTimes = async (endpoint, params = {}) => {
  const cacheKey = `nytimes:${JSON.stringify(params)}`;
  const cached = getCached(cacheKey, 30 * 60 * 1000); // 30 min - las listas del NYT solo cambian semanalmente
  if (cached) return cached;

  try {
    console.log('[NYT Client] Iniciando petición con params:', params);

    // GET (en vez de POST): esta consulta agrega varias semanas de listas
    // del NYT con llamadas secuenciales en el servidor, así que es
    // especialmente importante no repetirla más de lo necesario.
    const queryParams = new URLSearchParams({
      action: 'bestsellers',
      ...params
    });
    const response = await fetch(`${API_BASE_URL}/nytimes?${queryParams}`, {
      method: 'GET'
    });

    console.log('[NYT Client] Respuesta del servidor:', response.status, response.statusText);

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      console.log('[NYT Client] Error data:', errorData);
      throw new Error(`Error en NYT API: ${response.status} - ${errorData.message || response.statusText}`);
    }

    const data = await response.json();
    console.log('[NYT Client] Datos recibidos exitosamente:', {
      hasResults: !!data.results,
      resultsCount: data.results?.length || 0
    });
    setCached(cacheKey, data);

    return data;
  } catch (error) {
    console.error('[NYT Client] Error en fetchFromNYTimes:', error);
    return { results: [], page: 1, total_pages: 0 };
  }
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