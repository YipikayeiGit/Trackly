import axios from 'axios';
import { getIGDBToken } from '../config/secureConfig';

const BASE_URL = 'https://api.igdb.com/v4';

// Token de acceso
let accessToken = null;
let tokenExpiration = null;
let clientId = null;

// Función para obtener el token de acceso
const getAccessToken = async () => {
  // Si ya tenemos un token válido, lo devolvemos
  if (accessToken && tokenExpiration && new Date() < tokenExpiration) {
    return { accessToken, clientId };
  }

  try {
    // Solicitar nuevo token usando nuestra función segura
    const authData = await getIGDBToken();
    
    // Guardar el token y calcular su expiración (1 hora por defecto)
    accessToken = authData.accessToken;
    clientId = authData.clientId;
    tokenExpiration = new Date(new Date().getTime() + 3600 * 1000);
    
    return { accessToken, clientId };
  } catch (error) {
    console.error('Error obteniendo token de IGDB:', error);
    throw error;
  }
};

// Función para hacer peticiones a la API de IGDB
const igdbRequest = async (endpoint, query) => {
  try {
    const { accessToken, clientId } = await getAccessToken();
    
    const response = await axios({
      url: `${BASE_URL}/${endpoint}`,
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Client-ID': clientId,
        'Authorization': `Bearer ${accessToken}`
      },
      data: query
    });
    
    return response.data;
  } catch (error) {
    console.error(`Error en petición a IGDB (${endpoint}):`, {
      query: query,
      error: error.response?.data || error.message
    });
    throw error;
  }
};

// Función para obtener juegos populares
export const getGames = async (page = 1, limit = 20) => {
  const offset = (page - 1) * limit;
  
  // Calcular fecha actual en segundos (timestamp UNIX)
  const currentTime = Math.floor(Date.now() / 1000);
  
  // Calcular fecha de hace un mes en segundos (timestamp UNIX)
  const oneMonthAgo = Math.floor((Date.now() - 30 * 24 * 60 * 60 * 1000) / 1000);

  // Query para obtener juegos populares del último mes
  const query = `
    fields name, cover.url, first_release_date, rating, aggregated_rating, 
           total_rating_count, hypes, genres.*, 
           platforms.*, summary, storyline, involved_companies.company.*, 
           screenshots.url;
    where 
      cover != null &
      first_release_date > ${oneMonthAgo} &
      first_release_date < ${currentTime};
    sort hypes desc;
    limit ${limit};
    offset ${offset};
  `;
  
  try {
    const games = await igdbRequest('games', query);
    
    // Si no hay resultados, intentamos con un rango de tiempo más amplio
    if (!games || games.length === 0) {
      // Calcular fecha de hace 3 meses (como fallback)
      const threeMonthsAgo = Math.floor((Date.now() - 90 * 24 * 60 * 60 * 1000) / 1000);
      
      const fallbackQuery = `
        fields name, cover.url, first_release_date, rating, aggregated_rating, 
               total_rating_count, hypes, genres.*, 
               platforms.*, summary, storyline, involved_companies.company.*, 
               screenshots.url;
        where 
          cover != null &
          first_release_date > ${threeMonthsAgo};
        sort hypes desc;
        limit ${limit};
        offset ${offset};
      `;
      
      const fallbackGames = await igdbRequest('games', fallbackQuery);
      if (!fallbackGames || fallbackGames.length === 0) {
        return { results: [], page: 1, total_pages: 1 };
      }
      
      // Transformar los datos para que coincidan con el formato esperado
      const fallbackResults = fallbackGames.map(game => ({
        id: game.id,
        name: game.name,
        background_image: game.cover?.url ? `https:${game.cover.url.replace('t_thumb', 't_cover_big')}` : null,
        screenshots: game.screenshots?.map(s => `https:${s.url.replace('t_thumb', 't_screenshot_big')}`) || [],
        rating: game.rating || null,
        total_rating: game.aggregated_rating || null,
        metacritic: null, // IGDB no tiene campo metacritic
        released: game.first_release_date ? new Date(game.first_release_date * 1000).toISOString().split('T')[0] : 'Desconocido',
        platforms: game.platforms?.map(p => p.name || 'Plataforma desconocida').filter(Boolean) || ['Desconocido'],
        genres: game.genres?.map(g => g.name || 'Género desconocido').filter(Boolean) || ['Desconocido'],
        description: game.summary || 'No hay descripción disponible',
        description_raw: game.storyline || game.summary || 'No hay descripción disponible',
        developers: game.involved_companies
          ?.filter(ic => ic.company)
          .map(ic => ic.company.name || 'Desarrollador desconocido')
          .filter(Boolean) || ['Desconocido'],
        // Calcular el tier basado en la calificación
        tier: game.hypes >= 80 ? 'Mighty' : 
              game.hypes >= 60 ? 'Strong' : 
              game.hypes >= 40 ? 'Fair' : 'Weak'
      }));
      
      return {
        results: fallbackResults,
        page,
        total_pages: 10 // Reducido de 50 a 10
      };
    }
    
    // Transformar los datos para que coincidan con el formato esperado
    const results = games.map(game => ({
      id: game.id,
      name: game.name,
      background_image: game.cover?.url ? `https:${game.cover.url.replace('t_thumb', 't_cover_big')}` : null,
      screenshots: game.screenshots?.map(s => `https:${s.url.replace('t_thumb', 't_screenshot_big')}`) || [],
      rating: game.rating || null,
      total_rating: game.aggregated_rating || null,
      metacritic: null, // IGDB no tiene campo metacritic
      released: game.first_release_date ? new Date(game.first_release_date * 1000).toISOString().split('T')[0] : 'Desconocido',
      platforms: game.platforms?.map(p => p.name || 'Plataforma desconocida').filter(Boolean) || ['Desconocido'],
      genres: game.genres?.map(g => g.name || 'Género desconocido').filter(Boolean) || ['Desconocido'],
      description: game.summary || 'No hay descripción disponible',
      description_raw: game.storyline || game.summary || 'No hay descripción disponible',
      developers: game.involved_companies
        ?.filter(ic => ic.company)
        .map(ic => ic.company.name || 'Desarrollador desconocido')
        .filter(Boolean) || ['Desconocido'],
      // Calcular el tier basado en la calificación
      tier: game.hypes >= 80 ? 'Mighty' : 
            game.hypes >= 60 ? 'Strong' : 
            game.hypes >= 40 ? 'Fair' : 'Weak'
    }));
    
    // Calcular el total de páginas (aproximado)
    const total_pages = 10; // Reducido de 50 a 10
    
    return {
      results,
      page,
      total_pages
    };
  } catch (error) {
    console.error('Error obteniendo juegos de IGDB:', error);
    
    // En caso de error, intentamos con una consulta más simple
    try {
      const simpleQuery = `
        fields name, cover.url, first_release_date, rating, aggregated_rating, 
               genres.name, platforms.name, summary, storyline;
        where 
          cover != null &
          first_release_date > ${threeMonthsAgo};
        sort rating desc;
        limit ${limit};
        offset ${offset};
      `;
      
      const simpleGames = await igdbRequest('games', simpleQuery);
      
      if (!simpleGames || simpleGames.length === 0) {
        return { results: [], page: 1, total_pages: 1 };
      }
      
      // Transformar los datos para que coincidan con el formato esperado
      const simpleResults = simpleGames.map(game => ({
        id: game.id,
        name: game.name,
        background_image: game.cover?.url ? `https:${game.cover.url.replace('t_thumb', 't_cover_big')}` : null,
        rating: game.rating || null,
        total_rating: game.aggregated_rating || null,
        metacritic: null,
        released: game.first_release_date ? new Date(game.first_release_date * 1000).toISOString().split('T')[0] : 'Desconocido',
        platforms: game.platforms?.map(p => p.name).filter(Boolean) || ['Desconocido'],
        genres: game.genres?.map(g => g.name).filter(Boolean) || ['Desconocido'],
        description: game.summary || 'No hay descripción disponible',
        description_raw: game.storyline || game.summary || 'No hay descripción disponible',
        developers: ['Información no disponible'],
        tier: 'Fair'
      }));
      
      return {
        results: simpleResults,
        page,
        total_pages: 10 // Reducido de 50 a 10
      };
    } catch (fallbackError) {
      console.error('Error en consulta alternativa:', fallbackError);
      return { results: [], page: 1, total_pages: 1 };
    }
  }
};

// Función para buscar juegos
export const searchGames = async (query, limit = 20) => {
  // Query para buscar juegos por nombre
  const searchQuery = `
    fields name, cover.url, first_release_date, rating, aggregated_rating, 
           genres.*, platforms.*, summary, storyline,
           involved_companies.company.*, screenshots.url, hypes;
    search "${query}";
    where cover != null;
    limit ${limit};
  `;
  
  try {
    const games = await igdbRequest('games', searchQuery);
    
    // Transformar los datos para que coincidan con el formato esperado
    return games.map(game => ({
      id: game.id,
      name: game.name,
      background_image: game.cover?.url ? `https:${game.cover.url.replace('t_thumb', 't_cover_big')}` : null,
      screenshots: game.screenshots?.map(s => `https:${s.url.replace('t_thumb', 't_screenshot_big')}`) || [],
      rating: game.rating || null,
      aggregated_rating: game.aggregated_rating || null,
      metacritic: null, // IGDB no tiene campo metacritic
      released: game.first_release_date ? new Date(game.first_release_date * 1000).toISOString().split('T')[0] : 'Desconocido',
      platforms: game.platforms?.map(p => p.name || 'Plataforma desconocida').filter(Boolean) || ['Desconocido'],
      genres: game.genres?.map(g => g.name || 'Género desconocido').filter(Boolean) || ['Desconocido'],
      description: game.summary || 'No hay descripción disponible',
      description_raw: game.storyline || game.summary || 'No hay descripción disponible',
      developers: game.involved_companies
        ?.filter(ic => ic.company)
        .map(ic => ic.company.name || 'Desarrollador desconocido')
        .filter(Boolean) || ['Desconocido'],
      // Calcular el tier basado en la calificación
      tier: game.hypes >= 80 ? 'Mighty' : 
            game.hypes >= 60 ? 'Strong' : 
            game.hypes >= 40 ? 'Fair' : 'Weak'
    }));
  } catch (error) {
    console.error('Error buscando juegos en IGDB:', error);
    return [];
  }
};

// Función para obtener detalles de un juego específico
export const getGameDetails = async (gameId) => {
  const query = `
    fields name, cover.url, first_release_date, rating, aggregated_rating, 
           genres.*, platforms.*, summary, storyline,
           involved_companies.company.*, screenshots.url, videos.video_id,
           similar_games.name, similar_games.cover.url, game_modes.*, 
           player_perspectives.*, themes.*, websites.*;
    where id = ${gameId};
  `;
  
  try {
    const games = await igdbRequest('games', query);
    
    if (!games || games.length === 0) {
      console.error(`No se encontró ningún juego con ID: ${gameId}`);
      return null;
    }
    
    const game = games[0];
    
    // Crear un objeto con los datos del juego
    const gameDetails = {
      id: game.id,
      name: game.name || 'Juego sin nombre',
      background_image: game.cover?.url ? `https:${game.cover.url.replace('t_thumb', 't_cover_big')}` : null,
      screenshots: game.screenshots?.map(s => `https:${s.url.replace('t_thumb', 't_screenshot_big')}`) || [],
      videos: game.videos?.map(v => v.video_id) || [],
      rating: game.rating || null,
      aggregated_rating: game.aggregated_rating || null,
      metacritic: null, // IGDB no tiene campo metacritic
      released: game.first_release_date ? new Date(game.first_release_date * 1000).toISOString().split('T')[0] : 'Desconocido',
      platforms: game.platforms?.map(p => p.name || 'Plataforma desconocida').filter(Boolean) || ['Desconocido'],
      genres: game.genres?.map(g => g.name || 'Género desconocido').filter(Boolean) || ['Desconocido'],
      description: game.summary || 'No hay descripción disponible',
      description_raw: game.storyline || game.summary || 'No hay descripción disponible',
      developers: game.involved_companies
        ?.filter(ic => ic.company)
        .map(ic => ic.company.name || 'Desarrollador desconocido')
        .filter(Boolean) || ['Desconocido'],
      playtime: game.game_modes?.length > 0 ? 'Varios modos' : 'No disponible',
      game_modes: game.game_modes?.map(m => m.name).join(', ') || 'No disponible',
      themes: game.themes?.map(t => t.name).join(', ') || 'No disponible',
      websites: game.websites?.map(w => w.url) || [],
      similar_games: game.similar_games?.map(sg => ({
        id: sg.id,
        name: sg.name,
        background_image: sg.cover?.url ? `https:${sg.cover.url.replace('t_thumb', 't_cover_big')}` : null
      })) || [],
      // Calcular el tier basado en la calificación
      tier: game.rating >= 80 ? 'Mighty' : 
            game.rating >= 60 ? 'Strong' : 
            game.rating >= 40 ? 'Fair' : 'Weak'
    };
    
    return gameDetails;
  } catch (error) {
    console.error('Error obteniendo detalles del juego en IGDB:', error);
    
    // Intentar con una consulta más simple
    try {
      const simpleQuery = `
        fields name, cover.url, first_release_date, rating, summary, storyline;
        where id = ${gameId};
      `;
      
      const simpleGames = await igdbRequest('games', simpleQuery);
      
      if (!simpleGames || simpleGames.length === 0) {
        return null;
      }
      
      const simpleGame = simpleGames[0];
      
      return {
        id: simpleGame.id,
        name: simpleGame.name || 'Juego sin nombre',
        background_image: simpleGame.cover?.url ? `https:${simpleGame.cover.url.replace('t_thumb', 't_cover_big')}` : null,
        rating: simpleGame.rating || null,
        released: simpleGame.first_release_date ? new Date(simpleGame.first_release_date * 1000).toISOString().split('T')[0] : 'Desconocido',
        description: simpleGame.summary || 'No hay descripción disponible',
        description_raw: simpleGame.storyline || simpleGame.summary || 'No hay descripción disponible',
        platforms: ['Información no disponible'],
        genres: ['Información no disponible'],
        developers: ['Información no disponible'],
        playtime: 'No disponible',
        game_modes: 'No disponible',
        themes: 'No disponible',
        tier: 'Fair'
      };
    } catch (fallbackError) {
      console.error('Error en consulta alternativa para detalles:', fallbackError);
      return null;
    }
  }
}; 