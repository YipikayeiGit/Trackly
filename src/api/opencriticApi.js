import { fetchFromOpenCritic } from '../config/secureConfig';

export const getGames = async (page = 1) => {
  try {
    const response = await fetchFromOpenCritic('/game/popular');
    
    // Transformamos la respuesta para mantener la estructura actual
    return {
      results: response.map(game => ({
        id: game.id,
        name: game.name,
        background_image: game.images?.box?.og || game.images?.banner?.og,
        rating: game.topCriticScore,
        metacritic: Math.round(game.topCriticScore),
        released: game.firstReleaseDate,
        genres: game.genres,
        platforms: game.platforms,
        tier: game.tier
      })),
      page: page,
      total_pages: 1 // La API no proporciona paginación en este endpoint
    };
  } catch (error) {
    console.error('Error fetching games:', error);
    return { results: [], page: 1, total_pages: 1 };
  }
};

export const searchGames = async (query) => {
  try {
    const response = await fetchFromOpenCritic('/game/search', {
      criteria: query
    });
    
    return response.map(game => ({
      id: game.id,
      name: game.name,
      background_image: game.images?.box?.og || game.images?.banner?.og,
      rating: game.topCriticScore,
      metacritic: Math.round(game.topCriticScore),
      released: game.firstReleaseDate,
      genres: game.genres,
      platforms: game.platforms,
      tier: game.tier
    }));
  } catch (error) {
    console.error('Error searching games:', error);
    return [];
  }
}; 