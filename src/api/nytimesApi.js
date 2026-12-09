import { fetchFromNYTimes } from '../config/secureApiConfig';

// Listas disponibles en NYT Books API
export const NYT_LISTS = {
  HARDCOVER_FICTION: 'hardcover-fiction',
  HARDCOVER_NONFICTION: 'hardcover-nonfiction',
  PAPERBACK_FICTION: 'paperback-fiction',
  PAPERBACK_NONFICTION: 'paperback-nonfiction',
  EBOOK_FICTION: 'e-book-fiction',
  EBOOK_NONFICTION: 'e-book-nonfiction',
  COMBINED_FICTION: 'combined-print-and-e-book-fiction',
  COMBINED_NONFICTION: 'combined-print-and-e-book-nonfiction',
  ALL: 'all' // Para obtener todas las listas
};

/**
 * Obtiene los libros más vendidos del New York Times con paginación
 * @param {string} list - Tipo de lista (por defecto 'all' para todas las listas)
 * @param {number} page - Número de página (por defecto 1)
 * @param {number} limit - Límite de libros por página (por defecto 20)
 * @returns {Promise<Object>} Lista de libros más vendidos con información de paginación
 */
export const getBestsellers = async (list = NYT_LISTS.ALL, page = 1, limit = 20) => {
  try {
    console.log(`[NYT] Obteniendo libros más vendidos: ${list}, página ${page}, límite ${limit}`);
    
    const data = await fetchFromNYTimes('bestsellers', {
      list,
      page,
      limit
    });

    console.log(`[NYT] Datos raw recibidos:`, data);

    // Verificar si tenemos datos válidos
    if (!data) {
      console.log('[NYT] No se recibieron datos');
      return { 
        results: [], 
        page: 1, 
        total_pages: 1, 
        total_results: 0,
        has_next_page: false 
      };
    }

    // Verificar si tenemos resultados
    const results = data.results || [];
    const hasResults = Array.isArray(results) && results.length > 0;

    console.log(`[NYT] Verificación de datos:`, {
      hasData: !!data,
      hasResults,
      resultsLength: results.length,
      page: data.page,
      totalPages: data.total_pages,
      hasNextPage: data.has_next_page
    });

    if (!hasResults) {
      console.log('[NYT] No hay resultados válidos');
      return { 
        results: [], 
        page: page, 
        total_pages: data.total_pages || 1, 
        total_results: data.total_results || 0,
        has_next_page: data.has_next_page || false 
      };
    }

    console.log(`[NYT] Encontrados ${results.length} libros más vendidos (página ${data.page}/${data.total_pages})`);
    console.log(`[NYT] Primer libro:`, results[0]?.name || 'No hay libros');
    
    return {
      results: results,
      page: data.page || page,
      total_pages: data.total_pages || 1,
      total_results: data.total_results || results.length,
      has_next_page: data.has_next_page || false
    };

  } catch (error) {
    console.error('[NYT] Error obteniendo libros más vendidos:', error);
    return { 
      results: [], 
      page: 1, 
      total_pages: 1, 
      total_results: 0,
      has_next_page: false 
    };
  }
};

/**
 * Busca libros más vendidos por categoría con paginación
 * @param {string} category - Categoría de búsqueda
 * @param {number} page - Número de página
 * @param {number} limit - Límite de libros por página
 * @returns {Promise<Object>} Lista de libros filtrados con paginación
 */
export const searchBestsellers = async (category, page = 1, limit = 20) => {
  try {
    console.log(`[NYT] Buscando libros más vendidos en categoría: ${category}, página ${page}`);
    
    // Mapear categorías a listas de NYT
    const categoryToNYTList = {
      'fiction': NYT_LISTS.HARDCOVER_FICTION,
      'nonfiction': NYT_LISTS.HARDCOVER_NONFICTION,
      'paperback': NYT_LISTS.PAPERBACK_FICTION,
      'ebook': NYT_LISTS.EBOOK_FICTION,
      'combined': NYT_LISTS.COMBINED_FICTION,
      'all': NYT_LISTS.ALL
    };

    const list = categoryToNYTList[category] || NYT_LISTS.ALL;
    
    const data = await getBestsellers(list, page, limit);
    
    return data;

  } catch (error) {
    console.error('[NYT] Error buscando libros más vendidos:', error);
    return { 
      results: [], 
      page: 1, 
      total_pages: 1, 
      total_results: 0,
      has_next_page: false 
    };
  }
};

/**
 * Obtiene la siguiente página de libros más vendidos (para scroll infinito)
 * @param {string} list - Tipo de lista
 * @param {number} currentPage - Página actual
 * @param {number} limit - Límite de libros por página
 * @returns {Promise<Object>} Siguiente página de libros
 */
export const getNextPageBestsellers = async (list = NYT_LISTS.ALL, currentPage = 1, limit = 20) => {
  try {
    const nextPage = currentPage + 1;
    console.log(`[NYT] Obteniendo siguiente página: ${nextPage}`);
    
    return await getBestsellers(list, nextPage, limit);
  } catch (error) {
    console.error('[NYT] Error obteniendo siguiente página:', error);
    return { 
      results: [], 
      page: currentPage, 
      total_pages: currentPage, 
      total_results: 0,
      has_next_page: false 
    };
  }
};

/**
 * Obtiene múltiples listas de libros más vendidos (función legacy)
 * @param {Array} lists - Array de tipos de listas
 * @returns {Promise<Object>} Lista combinada de libros
 */
export const getMultipleBestsellerLists = async (lists = [NYT_LISTS.HARDCOVER_FICTION, NYT_LISTS.HARDCOVER_NONFICTION]) => {
  try {
    console.log(`[NYT] Obteniendo múltiples listas: ${lists.join(', ')}`);
    
    // Usar la nueva función con 'all' para obtener todas las listas
    return await getBestsellers(NYT_LISTS.ALL, 1, 50);

  } catch (error) {
    console.error('[NYT] Error obteniendo múltiples listas:', error);
    return { 
      results: [], 
      page: 1, 
      total_pages: 1, 
      total_results: 0,
      has_next_page: false 
    };
  }
};

/**
 * Función de prueba para verificar la API del NYT
 * @returns {Promise<Object>} Resultado de la prueba
 */
export const testNYTAPI = async () => {
  try {
    console.log('[NYT TEST] Iniciando prueba directa de la API...');
    
    // Prueba directa con fetch
    const response = await fetch('https://track-all-verce.vercel.app/api/nytimes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        action: 'bestsellers',
        list: 'all',
        page: 2,
        limit: 20
      })
    });

    console.log('[NYT TEST] Respuesta directa:', response.status, response.statusText);

    if (!response.ok) {
      throw new Error(`Error en prueba directa: ${response.status}`);
    }

    const data = await response.json();
    console.log('[NYT TEST] Datos directos recibidos:', {
      hasData: !!data,
      hasResults: !!data.results,
      resultsLength: data.results?.length || 0,
      page: data.page,
      totalPages: data.total_pages,
      hasNextPage: data.has_next_page
    });

    return data;
  } catch (error) {
    console.error('[NYT TEST] Error en prueba directa:', error);
    return null;
  }
};

/**
 * Prueba la configuración de la API del NYT
 * @returns {Promise<Object>} Resultado de la prueba
 */
export const testNYTConfiguration = async () => {
  try {
    console.log('[NYT] Probando configuración...');
    
    const response = await fetch('https://track-all-verce.vercel.app/api/nytimes-test');
    
    if (!response.ok) {
      throw new Error(`Error en test endpoint: ${response.status}`);
    }
    
    const result = await response.json();
    console.log('[NYT] Resultado de la prueba:', result);
    
    return result;
  } catch (error) {
    console.error('[NYT] Error en prueba de configuración:', error);
    return {
      status: 'error',
      message: 'Error al probar la configuración',
      error: error.message
    };
  }
}; 