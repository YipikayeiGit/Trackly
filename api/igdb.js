export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  try {
    const { action, endpoint, query } = req.method === 'GET' ? req.query : req.body;

    if (action === 'token') {
      // Obtener token de IGDB
      const clientId = process.env.IGDB_CLIENT_ID;
      const clientSecret = process.env.IGDB_CLIENT_SECRET;

      if (!clientId || !clientSecret) {
        return res.status(500).json({ error: 'Credenciales de IGDB no configuradas' });
      }

      const formData = new URLSearchParams();
      formData.append('client_id', clientId);
      formData.append('client_secret', clientSecret);
      formData.append('grant_type', 'client_credentials');

      const response = await fetch('https://id.twitch.tv/oauth2/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: formData.toString()
      });

      if (!response.ok) {
        throw new Error(`IGDB Auth Error: ${response.status}`);
      }

      const data = await response.json();
      res.json({ 
        access_token: data.access_token,
        client_id: clientId
      });

    } else if (action === 'search') {
      // Realizar búsqueda en IGDB
      const { token, clientId } = req.method === 'GET' ? req.query : req.body;

      if (!token || !clientId || !endpoint || !query) {
        return res.status(400).json({ error: 'Token, clientId, endpoint y query requeridos' });
      }

      const response = await fetch(`https://api.igdb.com/v4/${endpoint}`, {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Client-ID': clientId,
          'Authorization': `Bearer ${token}`
        },
        data: query
      });

      if (!response.ok) {
        throw new Error(`IGDB API Error: ${response.status}`);
      }

      const data = await response.json();
      res.json(data);

    } else {
      res.status(400).json({ error: 'Acción no válida' });
    }

  } catch (error) {
    console.error('Error en IGDB proxy:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
} 