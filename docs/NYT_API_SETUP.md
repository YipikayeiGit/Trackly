# Configuración de la API del New York Times para TrackApp

## Descripción

Se ha integrado la funcionalidad para mostrar los libros más vendidos del New York Times en TrackApp. Esta funcionalidad permite a los usuarios alternar entre la búsqueda general de libros (Google Books API) y los libros más vendidos del último mes (NYT Books API).

## Características implementadas

### ✅ Completado
- [x] Endpoint del servidor para NYT API (`pages/api/nytimes.js`)
- [x] Función de fetch segura (`src/config/secureConfig.js`)
- [x] API client para NYT (`src/api/nytimesApi.js`)
- [x] Integración en HomeScreen con botones de filtro
- [x] Traducciones en español e inglés
- [x] Estilos para los botones de filtro

### 🔧 Pendiente de configuración
- [ ] API Key del New York Times
- [ ] Configuración en variables de entorno

## Configuración requerida

### 1. Obtener API Key del New York Times

1. Ve a [NYT Developer Portal](https://developer.nytimes.com/)
2. Regístrate para obtener una cuenta gratuita
3. Solicita acceso a la **Books API**
4. Obtén tu API Key

### 2. Configurar la API Key

#### Opción A: Variables de entorno locales
Crea un archivo `.env.local` en la raíz del proyecto:
```
NYT_API_KEY=tu_api_key_aqui
```

#### Opción B: Variables de entorno en Vercel
1. Ve a tu dashboard de Vercel
2. Selecciona tu proyecto TrackApp
3. Ve a Settings > Environment Variables
4. Agrega:
   - **Name**: `NYT_API_KEY`
   - **Value**: Tu API key del NYT
   - **Environment**: Production

### 3. Verificar la configuración

Una vez configurada la API key, la funcionalidad estará disponible automáticamente:

1. Ve a la categoría **Libros** en TrackApp
2. Verás dos botones de filtro:
   - **Todos los libros** (Google Books API)
   - **Más vendidos** (NYT Bestsellers)

## Listas disponibles

La API del NYT ofrece múltiples listas de libros más vendidos:

- **Ficción Hardcover**: `hardcover-fiction`
- **No ficción Hardcover**: `hardcover-nonfiction`
- **Ficción Paperback**: `paperback-fiction`
- **No ficción Paperback**: `paperback-nonfiction`
- **E-book Ficción**: `e-book-fiction`
- **E-book No ficción**: `e-book-nonfiction`
- **Consejos y Misceláneos**: `advice-how-to-and-miscellaneous`
- **Infantil Middle Grade**: `childrens-middle-grade-hardcover`
- **Libros Infantiles**: `childrens-picture-books`
- **Juvenil Hardcover**: `young-adult-hardcover`

## Limitaciones

- **API gratuita**: 1,000 requests por día
- **Actualización**: Las listas se actualizan semanalmente
- **Región**: Las listas son específicas para Estados Unidos

## Estructura de datos

Los libros del NYT incluyen información adicional:

```javascript
{
  id: "isbn13",
  name: "Título del libro",
  authors: ["Autor"],
  background_image: "URL de la imagen",
  rating: 1, // Posición en la lista
  description: "Descripción del libro",
  publisher: "Editorial",
  rank: 1,
  weeks_on_list: 5,
  isbn: "9781234567890",
  amazon_product_url: "https://amazon.com/...",
  book_review_link: "https://nytimes.com/...",
  category: "bestseller"
}
```

## Solución de problemas

### Error: "API key del New York Times no configurada"
- Verifica que la variable `NYT_API_KEY` esté configurada correctamente
- Asegúrate de que la API key sea válida y tenga acceso a Books API

### Error: "Error en NYT API: 403"
- Tu API key no tiene permisos para Books API
- Contacta al soporte de NYT Developer

### Error: "Error en NYT API: 429"
- Has excedido el límite de requests diarios
- Espera hasta el siguiente día o considera actualizar tu plan

## Próximas mejoras

- [ ] Filtros por categoría específica (ficción, no ficción, etc.)
- [ ] Historial de libros más vendidos por semana
- [ ] Notificaciones de nuevos libros en la lista
- [ ] Integración con Amazon para compras directas
- [ ] Reseñas del NYT integradas

## Archivos modificados

- `pages/api/nytimes.js` - Nuevo endpoint
- `src/config/secureConfig.js` - Función fetchFromNYTimes
- `src/api/nytimesApi.js` - API client
- `src/screens/HomeScreen.js` - Integración en UI
- `src/i18n/languages/es.json` - Traducciones español
- `src/i18n/languages/en.json` - Traducciones inglés 