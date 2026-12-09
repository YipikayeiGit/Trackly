export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  // Cachear en el CDN de Vercel (solo aplica a GET): esta consulta hace
  // varias llamadas secuenciales al NYT (y a Google Books para localizar
  // títulos), así que cachear el resultado evita repetir ese trabajo pesado
  // en cada apertura de la categoría de Libros. Las listas del NYT solo se
  // actualizan semanalmente, así que 1h de caché es muy seguro.
  if (req.method === 'GET') {
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  }

  try {
    let action, list, page = 1, limit = 20, language = 'en';
    
    if (req.method === 'GET') {
      // Para peticiones GET, usar parámetros de query
      action = req.query.action || 'bestsellers';
      list = req.query.list || 'all';
      page = parseInt(req.query.page) || 1;
      limit = parseInt(req.query.limit) || 20;
      language = req.query.language || 'en';
    } else if (req.method === 'POST') {
      // Para peticiones POST, usar el body
      action = req.body.action || 'bestsellers';
      list = req.body.list || 'all';
      page = parseInt(req.body.page) || 1;
      limit = parseInt(req.body.limit) || 20;
      language = req.body.language || 'en';
    } else {
      return res.status(405).json({ error: 'Método no permitido' });
    }

    console.log('[NYT API] ===== PETICIÓN v2.0 =====');
    console.log('[NYT API] Parámetros:', { page, limit, language });

    // Función simplificada para buscar título en español usando Google Books API
    const findSpanishTitle = async (book) => {
      console.log('[NYT API] 🔍 Evaluando localización para:', book.name);
      console.log('[NYT API] - Idioma solicitado:', language);
      console.log('[NYT API] - ISBN disponible:', book.isbn);
      
      if (language !== 'es') {
        console.log('[NYT API] ⏭️ Idioma no es español, manteniendo título original');
        return book.name;
      }
      
      if (!book.isbn) {
        console.log('[NYT API] ⏭️ Sin ISBN, manteniendo título original');
        return book.name;
      }

      try {
        // Estrategia múltiple para encontrar traducciones
        let foundTranslation = null;
        
        // 1. Buscar por ISBN específico sin restricción de idioma
        const isbnUrl = `https://www.googleapis.com/books/v1/volumes?q=isbn:${book.isbn}&maxResults=5`;
        console.log('[NYT API] 🔍 Búsqueda 1 - ISBN:', book.isbn.substring(0, 10) + '...');
        
        const isbnResponse = await fetch(isbnUrl);
        if (isbnResponse.ok) {
          const isbnData = await isbnResponse.json();
          if (isbnData.items) {
            for (const item of isbnData.items) {
              const info = item.volumeInfo;
              if (info.language === 'es' && info.title) {
                console.log('[NYT API] ✅ Encontrado por ISBN en español:', info.title);
                foundTranslation = info.title;
                break;
              }
            }
          }
        }
        
        // 2. Si no se encontró, buscar por título y autor
        if (!foundTranslation) {
          const cleanTitle = book.name.replace(/[^\w\s]/g, '').trim();
          const searchQuery = `intitle:"${cleanTitle}" inauthor:"${book.authors[0]}"`;
          const searchUrl = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(searchQuery)}&langRestrict=es&maxResults=3`;
          
          console.log('[NYT API] 🔍 Búsqueda 2 - Título/Autor:', cleanTitle.substring(0, 20) + '...');
          
          const searchResponse = await fetch(searchUrl);
          if (searchResponse.ok) {
            const searchData = await searchResponse.json();
            if (searchData.items && searchData.items.length > 0) {
              const spanishBook = searchData.items[0].volumeInfo;
              if (spanishBook.title && spanishBook.language === 'es') {
                console.log('[NYT API] ✅ Encontrado por búsqueda en español:', spanishBook.title);
                foundTranslation = spanishBook.title;
              }
            }
          }
        }
        
        // 3. Fallback: buscar solo por autor en español para libros conocidos
        if (!foundTranslation && book.authors[0]) {
          const authorUrl = `https://www.googleapis.com/books/v1/volumes?q=inauthor:"${book.authors[0]}"&langRestrict=es&maxResults=10`;
          
          console.log('[NYT API] 🔍 Búsqueda 3 - Solo autor:', book.authors[0]);
          
          const authorResponse = await fetch(authorUrl);
          if (authorResponse.ok) {
            const authorData = await authorResponse.json();
            if (authorData.items) {
              // Buscar coincidencias aproximadas por palabras clave del título
              const titleWords = book.name.toLowerCase().split(' ').filter(w => w.length > 3);
              for (const item of authorData.items) {
                const info = item.volumeInfo;
                if (info.language === 'es' && info.title) {
                  const spanishTitleLower = info.title.toLowerCase();
                  // Si el título en español contiene palabras clave del original
                  if (titleWords.some(word => spanishTitleLower.includes(word))) {
                    console.log('[NYT API] ✅ Encontrado por autor (aproximado):', info.title);
                    foundTranslation = info.title;
                    break;
                  }
                }
              }
            }
          }
        }
        
        if (foundTranslation && foundTranslation !== book.name) {
          console.log('[NYT API] 🎯 TRADUCCIÓN ENCONTRADA:', book.name, '→', foundTranslation);
          return foundTranslation;
        } else {
          console.log('[NYT API] ❌ Sin traducción para:', book.name);
          return book.name;
        }
        
      } catch (error) {
        console.error('[NYT API] 💥 Error en localización:', error.message);
        return book.name;
      }
    };

    if (action === 'bestsellers') {
      const NYT_API_KEY = process.env.NYT_API_KEY;
      
      // console.log('[NYT API] API Key configurada:', !!NYT_API_KEY);
      
      if (!NYT_API_KEY) {
        console.log('[NYT API] Error: API key no configurada');
        return res.status(500).json({ 
          error: 'API key del New York Times no configurada',
          message: 'Se requiere suscripción a NYT Books API'
        });
      }

      // Listas disponibles en NYT Books API (solo las que realmente funcionan)
      const availableLists = [
        'hardcover-fiction',
        'hardcover-nonfiction', 
        'paperback-nonfiction'
        // Nota: paperback-fiction y e-book-* no existen o tienen rate limiting
      ];

      // Determinar qué listas obtener
      let listsToFetch = [];
      if (list === 'all') {
        // Para scroll infinito, obtener múltiples listas
        listsToFetch = availableLists;
      } else if (availableLists.includes(list)) {
        listsToFetch = [list];
      } else {
        return res.status(400).json({ 
          error: 'Lista no válida',
          available_lists: availableLists
        });
      }

      // console.log('[NYT API] Listas a obtener:', listsToFetch);

      // Calcular fechas de semanas anteriores para scroll infinito
      const getDateForWeek = (weeksAgo) => {
        const now = new Date();
        const weekDate = new Date(now.getTime() - (weeksAgo * 7 * 24 * 60 * 60 * 1000));
        return weekDate.toISOString().split('T')[0]; // Formato YYYY-MM-DD
      };

      // Con solo 3 listas funcionales (45 libros/semana), necesitamos muchas más semanas
      const booksPerWeek = 45; // Solo 3 listas × 15 libros cada una
      const totalBooksNeeded = page * limit + 60; // Páginas anteriores + página actual + buffer extra
      const weeksToFetch = Math.min(20, Math.max(4, Math.ceil(totalBooksNeeded / booksPerWeek)));
      
      // console.log('[NYT API] Obteniendo', weeksToFetch, 'semanas para página', page);

      // Obtener datos de todas las listas y múltiples semanas
      const allBooks = [];
      const listResults = {};

      for (let weekOffset = 0; weekOffset < weeksToFetch; weekOffset++) {
        const targetDate = weekOffset === 0 ? 'current' : getDateForWeek(weekOffset);
        // console.log('[NYT API] Semana:', weekOffset === 0 ? 'actual' : `${weekOffset} atrás`);

        for (const currentList of listsToFetch) {
          try {
            // Agregar delay para evitar rate limiting (150ms entre peticiones)
            if (weekOffset > 0 || currentList !== listsToFetch[0]) {
              await new Promise(resolve => setTimeout(resolve, 150));
            }

            const nytUrl = weekOffset === 0 
              ? `https://api.nytimes.com/svc/books/v3/lists/current/${currentList}.json?api-key=${NYT_API_KEY}`
              : `https://api.nytimes.com/svc/books/v3/lists/${targetDate}/${currentList}.json?api-key=${NYT_API_KEY}`;
            
            // console.log('[NYT API] Llamando a:', currentList, 'semana', weekOffset);

            const response = await fetch(nytUrl);
            // console.log('[NYT API] Respuesta:', response.status);

            if (response.ok) {
              const data = await response.json();
              // console.log('[NYT API] Lista:', currentList, 'books:', data.results?.books?.length || 0);
              
              if (data.results && data.results.books) {
                // Formatear libros de esta lista
                const baseFormattedBooks = data.results.books.map(book => ({
                  id: book.primary_isbn13 || book.primary_isbn10 || Math.random().toString(),
                  name: book.title,
                  authors: [book.author],
                  background_image: book.book_image || null,
                  rating: book.rank || 0,
                  description: book.description || '',
                  publisher: book.publisher,
                  rank: book.rank,
                  weeks_on_list: book.weeks_on_list,
                  isbn: book.primary_isbn13 || book.primary_isbn10,
                  amazon_product_url: book.amazon_product_url,
                  book_review_link: book.book_review_link,
                  category: 'bestseller',
                  list_name: data.results.list_name,
                  list_type: currentList,
                  week_offset: weekOffset, // Agregar información de semana
                  list_date: weekOffset === 0 ? 'current' : targetDate
                }));

                // Aplicar localización de títulos si el idioma es español (solo primeros 3 para prueba)
                let formattedBooks = baseFormattedBooks;
                if (language === 'es') {
                  console.log('[NYT API] 🌍 Aplicando localización en español (solo primeros 3 libros para prueba)...');
                  
                  // Procesar solo los primeros 3 libros para debug
                  const booksToProcess = baseFormattedBooks.slice(0, 3);
                  const booksToKeep = baseFormattedBooks.slice(3);
                  
                  const localizedBooks = await Promise.all(
                    booksToProcess.map(async (book, index) => {
                      // Añadir delay para evitar rate limiting
                      if (index > 0) {
                        await new Promise(resolve => setTimeout(resolve, 200));
                      }
                      
                      console.log('[NYT API] 🔄 Procesando libro', index + 1, 'de', booksToProcess.length);
                      const localizedTitle = await findSpanishTitle(book);
                      
                      return {
                        ...book,
                        name: localizedTitle,
                        originalTitle: book.name // Guardar título original
                      };
                    })
                  );
                  
                  // Combinar libros localizados con los que no se procesaron
                  formattedBooks = [...localizedBooks, ...booksToKeep];
                  console.log('[NYT API] ✅ Localización completada para', localizedBooks.length, 'libros');
                }

                allBooks.push(...formattedBooks);
                
                const listKey = `${currentList}_week_${weekOffset}`;
                listResults[listKey] = {
                  list_name: data.results.list_name,
                  books_count: formattedBooks.length,
                  updated: data.results.updated,
                  week_offset: weekOffset,
                  date: weekOffset === 0 ? 'current' : targetDate
                };

                // console.log('[NYT API] Formateados:', formattedBooks.length, 'libros');
              } else {
                console.log('[NYT API] No hay datos válidos en', currentList, 'semana', weekOffset);
              }
            } else {
              console.log('[NYT API] ❌ Error obteniendo', currentList, 'semana', weekOffset, ':', response.status, response.statusText);
              // Si es una semana muy antigua, puede que no haya datos
              if (response.status === 404) {
                console.log('[NYT API] ⚠️ Lista', currentList, 'no disponible para fecha', weekOffset === 0 ? 'current' : targetDate);
              } else {
                console.log('[NYT API] ⚠️ Error HTTP', response.status, 'para lista', currentList);
              }
              
              // Log de la URL que falló para debugging
              const failedUrl = weekOffset === 0 
                ? `https://api.nytimes.com/svc/books/v3/lists/current/${currentList}.json`
                : `https://api.nytimes.com/svc/books/v3/lists/${targetDate}/${currentList}.json`;
              console.log('[NYT API] 🔗 URL que falló:', failedUrl);
            }
          } catch (error) {
            console.error('[NYT API] Error obteniendo', currentList, 'semana', weekOffset, ':', error);
          }
        }
      }

      console.log('[NYT API] ===== PROCESAMIENTO =====');
      console.log('[NYT API] Libros obtenidos:', allBooks.length);
      if (language === 'es') {
        console.log('[NYT API] 🌍 Idioma español detectado - aplicando localización...');
      }

      // Eliminar duplicados basándose en ISBN
      const uniqueBooks = [];
      const seenIsbns = new Set();

      for (const book of allBooks) {
        if (book.isbn && !seenIsbns.has(book.isbn)) {
          seenIsbns.add(book.isbn);
          uniqueBooks.push(book);
        } else if (!book.isbn) {
          // Si no tiene ISBN, usar ID único
          if (!seenIsbns.has(book.id)) {
            seenIsbns.add(book.id);
            uniqueBooks.push(book);
          }
        }
      }

      console.log('[NYT API] Libros únicos:', uniqueBooks.length);

      // Ordenar por semana (más reciente primero) y luego por ranking
      uniqueBooks.sort((a, b) => {
        // Priorizar semana actual (week_offset 0)
        const weekDiff = (a.week_offset || 0) - (b.week_offset || 0);
        if (weekDiff !== 0) return weekDiff;
        
        // Dentro de la misma semana, ordenar por ranking
        return (a.rank || 999) - (b.rank || 999);
      });
      // console.log('[NYT API] Libros ordenados');

      // Aplicar paginación
      const startIndex = (page - 1) * limit;
      const endIndex = startIndex + limit;
      const paginatedBooks = uniqueBooks.slice(startIndex, endIndex);

      const totalBooks = uniqueBooks.length;
      const totalPages = Math.ceil(totalBooks / limit);

      console.log('[NYT API] ===== RESULTADO =====');
      console.log('[NYT API] Página', page, '/', totalPages, '- Devolviendo:', paginatedBooks.length, 'libros');
      if (paginatedBooks.length > 0 && language === 'es') {
        console.log('[NYT API] 📚 Primeros títulos:', paginatedBooks.slice(0, 3).map(b => b.name));
      }

      const response = {
        results: paginatedBooks,
        page: page,
        total_pages: totalPages,
        total_results: totalBooks,
        has_next_page: page < totalPages,
        has_prev_page: page > 1,
        list_results: listResults,
        max_books_per_list: 15,
        available_lists: availableLists,
        // Debug info para localización
        localization_info: {
          language_requested: language,
          localization_applied: language === 'es',
          books_with_original_title: paginatedBooks.filter(b => b.originalTitle).length,
          sample_localized_titles: language === 'es' ? paginatedBooks.slice(0, 3).map(b => ({
            original: b.originalTitle,
            localized: b.name,
            changed: b.originalTitle !== b.name
          })) : []
        }
      };

      // console.log('[NYT API] Enviando respuesta con', response.results.length, 'libros');

      return res.status(200).json(response);
    }

    console.log('[NYT API] Acción no válida:', action);
    return res.status(400).json({ error: 'Acción no válida' });

  } catch (error) {
    console.error('[NYT API] ===== ERROR COMPLETO =====');
    console.error('[NYT API] Error:', error);
    console.error('[NYT API] Stack:', error.stack);
    return res.status(500).json({ 
      error: 'Error interno del servidor',
      message: error.message 
    });
  }
}
