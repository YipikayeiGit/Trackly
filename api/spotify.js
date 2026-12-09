export default async function handler(req, res) {
  // Configurar CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  try {
    const { action, endpoint, params } = req.method === 'GET' ? req.query : req.body;

    if (action === 'token') {
      // Obtener token de Spotify
      const clientId = process.env.SPOTIFY_CLIENT_ID;
      const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;

      if (!clientId || !clientSecret) {
        return res.status(500).json({ error: 'Credenciales de Spotify no configuradas' });
      }

      const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

      const response = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Authorization': `Basic ${credentials}`
        },
        body: 'grant_type=client_credentials'
      });

      if (!response.ok) {
        throw new Error(`Spotify Auth Error: ${response.status}`);
      }

      const data = await response.json();
      res.json({ access_token: data.access_token });

    } else if (action === 'search') {
      // Realizar búsqueda en Spotify
      const { token, query, type } = params;

      if (!token || !query) {
        return res.status(400).json({ error: 'Token y query requeridos' });
      }

      const searchUrl = `https://api.spotify.com/v1/search?q=${encodeURIComponent(query)}&type=${type || 'track'}&limit=20`;

      const response = await fetch(searchUrl, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (!response.ok) {
        throw new Error(`Spotify API Error: ${response.status}`);
      }

      const data = await response.json();
      res.json(data);

    } else {
      res.status(400).json({ error: 'Acción no válida' });
    }

  } catch (error) {
    console.error('Error en Spotify proxy:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
} 