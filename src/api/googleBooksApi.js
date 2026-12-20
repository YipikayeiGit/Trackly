import { fetchFromGoogleBooks } from '../config/secureConfig';
import { appLang } from '../i18n/tr';

// Obtener fecha actual y hace 30 días para filtrar por reciente
const getCurrentDate = () => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const getDateThirtyDaysAgo = () => {
  const date = new Date();
  date.setDate(date.getDate() - 30);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const CURRENT_YEAR = new Date().getFullYear();

// Caché para almacenar resultados
let booksCache = [];

export const getBooks = async (page = 1) => {
  try {
    const pageSize = 20; // Incrementamos el tamaño de página a 20 para cargar más libros a la vez
    const startIndex = (page - 1) * pageSize;

    // Si ya tenemos suficientes libros en caché para esta página, usarlos
    if (booksCache.length > startIndex) {
      console.log(`Usando caché para libros: página ${page}, índice ${startIndex}, libros disponibles: ${booksCache.length}`);
      // Devolver directamente el array de libros para esta página
      return booksCache.slice(startIndex, startIndex + pageSize);
    }

    // Si es necesario cargar más libros
    console.log(`Cargando más libros desde la API para página ${page}, startIndex: ${startIndex}`);
    
    // Usar nuestra función segura
    const data = await fetchFromGoogleBooks('/volumes', {
      q: 'subject:fiction',
      orderBy: 'relevance',
      maxResults: '40',
      startIndex: startIndex.toString()
    });
    
    if (!data.items) {
      console.log("No se encontraron libros");
      return [];
    }
    
    // Mapear los resultados al formato esperado
    const formattedBooks = data.items
      .map(formatBookData)
      .filter(book => book.background_image && !book.background_image.includes('placeholder'));
    
    console.log(`API retornó ${formattedBooks.length} libros nuevos para página ${page}`);
    
    // Actualizar la caché solo si obtenemos libros válidos
    if (formattedBooks.length > 0) {
      // Si estamos en la primera página, reemplazar la caché
      if (page === 1) {
        booksCache = [...formattedBooks];
      } else {
        // Sino, agregar al final de la caché, evitando duplicados por ID
        const existingIds = new Set(booksCache.map(book => book.id));
        const uniqueNewBooks = formattedBooks.filter(book => !existingIds.has(book.id));
        booksCache = [...booksCache, ...uniqueNewBooks];
      }
      
      console.log(`Caché actualizada: ahora contiene ${booksCache.length} libros`);
    }
    
    // Si la página solicitada está más allá de lo que acabamos de cargar, devolver un array vacío
    if (startIndex >= booksCache.length) {
      console.log(`No hay más libros disponibles para la página ${page}`);
      return [];
    }
    
    // Devolver los libros para esta página
    return booksCache.slice(startIndex, startIndex + pageSize);
    
  } catch (error) {
    console.error("Error al obtener libros:", error);
    return [];
  }
};

export const getBookDetails = async (bookId) => {
  try {
    // Usar nuestra función segura
    const data = await fetchFromGoogleBooks(`/volumes/${bookId}`);
    
    if (data.error) {
      return null;
    }
    
    const formattedBook = formatBookData(data);
    
    return formattedBook;
  } catch (error) {
    return null;
  }
};

export const searchBooks = async (query) => {
  try {
    // Mejorar la consulta para incluir más resultados y mejor relevancia
    const searchQuery = query.trim();
    
    // Si la query está vacía, devolver array vacío
    if (!searchQuery) {
      return [];
    }
    
    // Usar nuestra función segura con parámetros mejorados
    const params = (q) => ({ q, maxResults: '40', orderBy: 'relevance', printType: 'books' });
    // La relevancia de Google es floja con títulos de palabras comunes ("Cuestión de suerte"):
    // además de la búsqueda normal, se busca por título y se juntan (lo del título primero,
    // y dentro de eso los que tienen portada).
    const plain = !/\w+:/.test(searchQuery);
    const [byTitle, general] = await Promise.all([
      // Por título, en el idioma de la app (Google esconde muchas ediciones si no)
      plain ? fetchFromGoogleBooks('/volumes', { ...params(`intitle:"${searchQuery.replace(/"/g, '')}"`), langRestrict: appLang() === 'en' ? 'en' : 'es' }) : Promise.resolve({ items: [] }),
      fetchFromGoogleBooks('/volumes', params(searchQuery)),
    ]);
    const seenIds = new Set();
    const titled = (byTitle?.items || []).slice().sort((x, y) => Number(!!y.volumeInfo?.imageLinks) - Number(!!x.volumeInfo?.imageLinks));
    const data = {
      error: general?.error && !titled.length ? general.error : null,
      items: [...titled, ...(general?.items || [])].filter((it) => it?.id && !seenIds.has(it.id) && seenIds.add(it.id)),
    };
    
    if (data.error) {
      console.error('Error en Google Books API:', data.error);
      return [];
    }
    
    if (!data.items || data.items.length === 0) {
      console.log('No se encontraron libros para:', query);
      return [];
    }
    
    console.log(`Encontrados ${data.items.length} libros para búsqueda: "${query}"`);
    
    // Formatear los resultados con filtrado más inclusivo
    const booksWithDetails = data.items
      .map(book => formatBookData(book))
      .filter(book => {
        // Filtro más inclusivo: solo excluir si no tiene título válido
        return book.name && 
               book.name !== 'Sin título' && 
               book.name !== 'Libro sin información' &&
               book.name.trim().length > 0; // Asegurar que el título no esté vacío
      });
    
    // Ordenar resultados: primero títulos exactos, luego por relevancia
    const sortedResults = booksWithDetails.sort((a, b) => {
      const queryLower = searchQuery.toLowerCase();
      const titleA = a.name.toLowerCase();
      const titleB = b.name.toLowerCase();
      
      // Función para normalizar texto (quitar acentos y caracteres especiales)
      const normalize = (text) => text
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^\w\s]/g, '')
        .trim();
      
      const normalizedQuery = normalize(queryLower);
      const normalizedTitleA = normalize(titleA);
      const normalizedTitleB = normalize(titleB);
      
      // 1. Prioridad máxima: títulos que coinciden exactamente
      const exactMatchA = normalizedTitleA === normalizedQuery;
      const exactMatchB = normalizedTitleB === normalizedQuery;
      
      if (exactMatchA && !exactMatchB) return -1;
      if (!exactMatchA && exactMatchB) return 1;
      
      // 2. Segunda prioridad: títulos que empiezan con la búsqueda
      const startsWithA = normalizedTitleA.startsWith(normalizedQuery);
      const startsWithB = normalizedTitleB.startsWith(normalizedQuery);
      
      if (startsWithA && !startsWithB) return -1;
      if (!startsWithA && startsWithB) return 1;
      
      // 3. Tercera prioridad: títulos que contienen la búsqueda completa
      const containsQueryA = normalizedTitleA.includes(normalizedQuery);
      const containsQueryB = normalizedTitleB.includes(normalizedQuery);
      
      if (containsQueryA && !containsQueryB) return -1;
      if (!containsQueryA && containsQueryB) return 1;
      
      // 4. Cuarta prioridad: libros con autor conocido
      const hasRealAuthorA = a.authors[0] !== 'Autor desconocido';
      const hasRealAuthorB = b.authors[0] !== 'Autor desconocido';
      
      if (hasRealAuthorA && !hasRealAuthorB) return -1;
      if (!hasRealAuthorA && hasRealAuthorB) return 1;
      
      // 5. Quinta prioridad: libros con imagen real
      const hasRealImageA = !a.background_image.includes('placeholder');
      const hasRealImageB = !b.background_image.includes('placeholder');
      
      if (hasRealImageA && !hasRealImageB) return -1;
      if (!hasRealImageA && hasRealImageB) return 1;
      
      // 6. Entre títulos iguales, la edición más reciente primero
      if (exactMatchA && exactMatchB) {
        const ya = parseInt(String(a.released || a.publishedDate || '').slice(0, 4), 10) || 0;
        const yb = parseInt(String(b.released || b.publishedDate || '').slice(0, 4), 10) || 0;
        if (ya !== yb) return yb - ya;
      }

      // 7. Por último: mantener el orden original de relevancia de Google
      return 0;
    });
    
    console.log(`Después del filtrado y ordenación: ${sortedResults.length} libros válidos`);
    
    // Mostrar información del primer resultado para debug
    if (sortedResults.length > 0) {
      const firstResult = sortedResults[0];
      console.log(`Primer resultado: "${firstResult.name}" por ${firstResult.authors.join(', ')}`);
    }
    
    return sortedResults;
  } catch (error) {
    console.error('Error al buscar libros:', error);
    return [];
  }
};

// Función auxiliar para formatear los datos del libro
const formatBookData = (book) => {
  if (!book || !book.volumeInfo) {
    return {
      id: book?.id || 'unknown',
      name: 'Libro sin información',
      background_image: 'https://via.placeholder.com/150x200?text=No+Image',
      authors: ['Autor desconocido'],
      description_raw: 'No hay descripción disponible.',
      released: 'Fecha desconocida',
      rating: 0,
      ratings_count: 0,
      categories: [],
      publisher: 'Editorial desconocida',
      pageCount: 0,
      language: 'Desconocido',
      previewLink: '',
      infoLink: '',
    };
  }
  
  const volumeInfo = book.volumeInfo;
  const imageLinks = volumeInfo.imageLinks || {};
  
  // Seleccionar la mejor imagen disponible
  let imageUrl = imageLinks.thumbnail || imageLinks.smallThumbnail;
  
  // Si la URL de la imagen es HTTP, convertirla a HTTPS
  if (imageUrl && imageUrl.startsWith('http:')) {
    imageUrl = imageUrl.replace('http:', 'https:');
  }
  
  const formattedBook = {
    id: book.id,
    name: volumeInfo.title || 'Sin título',
    background_image: imageUrl || 'https://via.placeholder.com/150x200?text=No+Image',
    authors: volumeInfo.authors || ['Autor desconocido'],
    description_raw: volumeInfo.description || 'No hay descripción disponible.',
    released: volumeInfo.publishedDate || 'Fecha desconocida',
    rating: volumeInfo.averageRating || 0,
    ratings_count: volumeInfo.ratingsCount || 0,
    categories: volumeInfo.categories || [],
    publisher: volumeInfo.publisher || 'Editorial desconocida',
    pageCount: volumeInfo.pageCount || 0,
    language: volumeInfo.language || 'Desconocido',
    previewLink: volumeInfo.previewLink || '',
    infoLink: volumeInfo.infoLink || '',
  };
  
  return formattedBook;
}; 