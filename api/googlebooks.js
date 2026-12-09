export default async function handler(req, res) {
  // Configurar CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Método no permitido' });
  }

  // Cachear en el CDN de Vercel: mismas búsquedas repetidas (varios
  // usuarios, o el mismo usuario reabriendo la app) no necesitan volver a
  // pegarle a Google Books. 10 min es un buen equilibrio para resultados
  // de búsqueda que no cambian con esa frecuencia.
  res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=3600');

  try {
    const { endpoint, params: rawParams } = req.query;

    if (!endpoint || !endpoint.startsWith('/')) {
      return res.status(400).json({ error: 'Endpoint inválido' });
    }

    const params = typeof rawParams === 'string' ? JSON.parse(rawParams || '{}') : (rawParams || {});

    // Google Books funciona sin key para peticiones anónimas, pero con una
    // cuota muy baja que se agota enseguida (429) en cuanto hay tráfico
    // moderado. Con key, la cuota sube considerablemente. Si no está
    // configurada, seguimos sin ella en vez de fallar (mismo comportamiento
    // que tenía antes, solo que ahora pasa por aquí en vez de directo).
    const apiKey = process.env.GOOGLE_BOOKS_API_KEY;
    const queryParams = new URLSearchParams({
      ...params,
      ...(apiKey ? { key: apiKey } : {})
    });

    const url = `https://www.googleapis.com/books/v1${endpoint}?${queryParams}`;

    const response = await fetch(url);

    if (response.status === 404) {
      return res.json({ items: [] });
    }

    if (!response.ok) {
      throw new Error(`Google Books API Error: ${response.status}`);
    }

    const data = await response.json();
    res.json(data);
  } catch (error) {
    console.error('Error en Google Books proxy:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
}
