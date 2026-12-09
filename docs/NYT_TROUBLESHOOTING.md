# Solución de Problemas - API del New York Times

## Diagnóstico del Error 404

El error que estás viendo indica que hay un problema con la configuración o el endpoint. Vamos a diagnosticarlo paso a paso.

### 1. Verificar la configuración

#### Paso 1: Probar el endpoint de prueba
Visita esta URL en tu navegador para verificar la configuración:
```
https://track-all-verce.vercel.app/api/nytimes-test
```

**Resultados esperados:**
- ✅ **Éxito**: Verás un JSON con `"status": "success"`
- ❌ **Error**: Verás un JSON con `"status": "error"` y detalles del problema

#### Paso 2: Verificar variables de entorno
En tu dashboard de Vercel:
1. Ve a tu proyecto TrackApp
2. Settings > Environment Variables
3. Verifica que existe `NYT_API_KEY` con un valor válido

### 2. Posibles causas del error 404

#### A. API Key no configurada
**Síntomas:**
- Error: "API key del New York Times no configurada"
- Logs: `[NYT API] API Key configurada: false`

**Solución:**
1. Obtén una API key del [NYT Developer Portal](https://developer.nytimes.com/)
2. Configúrala en Vercel como `NYT_API_KEY`

#### B. API Key inválida o sin permisos
**Síntomas:**
- Error: "Error en NYT API: 403"
- Logs: `[NYT API] Respuesta recibida: 403 Forbidden`

**Solución:**
1. Verifica que tu API key sea válida
2. Asegúrate de tener acceso a **Books API**
3. Contacta al soporte de NYT si es necesario

#### C. Límite de requests excedido
**Síntomas:**
- Error: "Error en NYT API: 429"
- Logs: `[NYT API] Respuesta recibida: 429 Too Many Requests`

**Solución:**
- La API gratuita tiene límite de 1,000 requests/día
- Espera hasta el siguiente día o actualiza tu plan

#### D. Endpoint no desplegado
**Síntomas:**
- Error: "Error en NYT API: 404"
- Logs: `[NYT Client] Respuesta del servidor: 404 Not Found`

**Solución:**
1. Verifica que el archivo `pages/api/nytimes.js` esté en el repositorio
2. Hacer un nuevo deploy en Vercel
3. Verificar que el endpoint esté disponible

### 3. Logs de diagnóstico

Los logs mejorados te mostrarán información detallada:

```
[NYT API] Recibida petición: { action: 'bestsellers', list: 'hardcover-fiction' }
[NYT API] API Key configurada: true
[NYT API] Llamando a: https://api.nytimes.com/svc/books/v3/lists/current/hardcover-fiction.json?api-key=...
[NYT API] Respuesta recibida: 200 OK
[NYT API] Datos recibidos: { hasResults: true, booksCount: 15, listName: 'Hardcover Fiction' }
[NYT API] Libros formateados: 15
```

### 4. Pasos de verificación

#### Verificación 1: Endpoint básico
```bash
curl -X POST https://track-all-verce.vercel.app/api/nytimes \
  -H "Content-Type: application/json" \
  -d '{"action":"bestsellers","list":"hardcover-fiction"}'
```

#### Verificación 2: Endpoint de prueba
```bash
curl https://track-all-verce.vercel.app/api/nytimes-test
```

#### Verificación 3: Desde la app
1. Ve a la categoría **Libros**
2. Presiona **"Más vendidos"**
3. Revisa los logs en la consola

### 5. Configuración manual

Si necesitas configurar la API key manualmente:

#### En Vercel:
1. Dashboard > Tu proyecto > Settings
2. Environment Variables
3. Agregar:
   - **Name**: `NYT_API_KEY`
   - **Value**: Tu API key del NYT
   - **Environment**: Production

#### En desarrollo local:
Crea un archivo `.env.local`:
```
NYT_API_KEY=tu_api_key_aqui
```

### 6. Estructura de respuesta esperada

**Respuesta exitosa:**
```json
{
  "results": [
    {
      "id": "9781234567890",
      "name": "Título del libro",
      "authors": ["Autor"],
      "background_image": "https://...",
      "rating": 1,
      "description": "Descripción...",
      "publisher": "Editorial",
      "rank": 1,
      "weeks_on_list": 5,
      "isbn": "9781234567890",
      "amazon_product_url": "https://amazon.com/...",
      "book_review_link": "https://nytimes.com/...",
      "category": "bestseller"
    }
  ],
  "list_name": "Hardcover Fiction",
  "updated": "2024-01-01",
  "total_pages": 1,
  "page": 1
}
```

### 7. Comandos de diagnóstico

#### Probar desde la app:
```javascript
// En la consola de React Native
import { testNYTConfiguration } from './src/api/nytimesApi';
testNYTConfiguration().then(console.log);
```

#### Probar endpoint directamente:
```javascript
fetch('https://track-all-verce.vercel.app/api/nytimes-test')
  .then(r => r.json())
  .then(console.log);
```

### 8. Contacto y soporte

Si el problema persiste:
1. Revisa los logs completos en la consola
2. Verifica la configuración en Vercel
3. Prueba el endpoint de test manualmente
4. Contacta al soporte de NYT Developer si es un problema de API

### 9. Fallback temporal

Si la API del NYT no funciona, la app automáticamente:
- Muestra un array vacío de libros
- Mantiene la funcionalidad de Google Books
- No rompe la experiencia del usuario

Los usuarios pueden seguir usando "Todos los libros" mientras se resuelve el problema con NYT. 