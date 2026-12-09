export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return;
  }

  try {
    const NYT_API_KEY = process.env.NYT_API_KEY;
    
    console.log('[NYT Test] Verificando configuración...');
    console.log('[NYT Test] API Key configurada:', !!NYT_API_KEY);
    console.log('[NYT Test] API Key length:', NYT_API_KEY?.length || 0);
    
    if (!NYT_API_KEY) {
      return res.status(200).json({
        status: 'error',
        message: 'API key del NYT no configurada',
        config: {
          hasApiKey: false,
          apiKeyLength: 0,
          timestamp: new Date().toISOString()
        }
      });
    }

    // Probar la API del NYT con una lista simple
    const testUrl = `https://api.nytimes.com/svc/books/v3/lists/current/hardcover-fiction.json?api-key=${NYT_API_KEY}`;
    console.log('[NYT Test] Probando URL:', testUrl);

    const response = await fetch(testUrl);
    console.log('[NYT Test] Respuesta de NYT:', response.status, response.statusText);

    if (!response.ok) {
      const errorText = await response.text();
      console.log('[NYT Test] Error de NYT:', errorText);
      
      return res.status(200).json({
        status: 'error',
        message: `Error en NYT API: ${response.status}`,
        details: errorText,
        config: {
          hasApiKey: true,
          apiKeyLength: NYT_API_KEY.length,
          nytResponseStatus: response.status,
          timestamp: new Date().toISOString()
        }
      });
    }

    const data = await response.json();
    console.log('[NYT Test] Datos de NYT recibidos:', {
      hasResults: !!data.results,
      booksCount: data.results?.books?.length || 0,
      listName: data.results?.list_name
    });

    return res.status(200).json({
      status: 'success',
      message: 'API del NYT funcionando correctamente',
      data: {
        listName: data.results?.list_name,
        booksCount: data.results?.books?.length || 0,
        updated: data.results?.updated
      },
      config: {
        hasApiKey: true,
        apiKeyLength: NYT_API_KEY.length,
        nytResponseStatus: response.status,
        timestamp: new Date().toISOString()
      }
    });

  } catch (error) {
    console.error('[NYT Test] Error completo:', error);
    
    return res.status(200).json({
      status: 'error',
      message: 'Error al probar la API del NYT',
      error: error.message,
      config: {
        hasApiKey: !!process.env.NYT_API_KEY,
        apiKeyLength: process.env.NYT_API_KEY?.length || 0,
        timestamp: new Date().toISOString()
      }
    });
  }
}
