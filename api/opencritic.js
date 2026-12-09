export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  try {
    const { endpoint, params } = req.method === 'GET' ? req.query : req.body;
    
    // Validar endpoint
    if (!endpoint || !endpoint.startsWith('/')) {
      return res.status(400).json({ error: 'Endpoint inválido' });
    }

    // Construir URL con la API key del entorno
    const apiKey = process.env.OPENCRITIC_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: 'API key no configurada' });
    }

    let finalUrl = `https://opencritic-api.p.rapidapi.com${endpoint}`;
    
    const options = {
      headers: {
        'X-RapidAPI-Key': apiKey,
        'X-RapidAPI-Host': 'opencritic-api.p.rapidapi.com'
      }
    };
    
    // Añadir los params como query string si existen
    if (params && Object.keys(params).length > 0) {
      const queryParams = new URLSearchParams(params).toString();
      finalUrl += `?${queryParams}`;
    }
    
    const response = await fetch(finalUrl, options);
    
    if (!response.ok) {
      if (response.status === 404) {
        return res.json([]);
      }
      throw new Error(`OpenCritic API Error: ${response.status}`);
    }

    const data = await response.json();
    res.json(data);
  } catch (error) {
    console.error('Error en OpenCritic proxy:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
} 