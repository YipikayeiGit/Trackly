# PLAN DE REFACTORIZACIÓN PARA HOME SCREEN

## Problema
El archivo `src/screens/HomeScreen.js` es demasiado extenso (más de 4600 líneas) lo que dificulta su mantenimiento, depuración y comprensión. Un archivo de este tamaño hace que sea difícil rastrear errores y añadir nuevas funcionalidades.

## Objetivo
Dividir el archivo en múltiples componentes y módulos más pequeños y específicos, manteniendo **exactamente el mismo funcionamiento**. La refactorización no debe cambiar ninguna lógica de negocio ni flujo de datos existente.

## Nueva estructura de directorios propuesta

```
src/
├─ components/
│  ├─ cards/             # Componentes de tarjetas para cada tipo de contenido
│  │  ├─ BookCard.js
│  │  ├─ GameCard.js
│  │  ├─ MovieCard.js
│  │  ├─ MusicCard.js
│  │  └─ TVCard.js
│  ├─ home/              # Componentes específicos de la pantalla Home
│  │  ├─ CategoryButton.js
│  │  ├─ DrawerMenu.js
│  │  ├─ OnboardingModal.js
│  │  ├─ PlatformFilter.js
│  │  └─ StatusIndicator.js
│  ├─ ui/                # Componentes UI reutilizables
│  │  ├─ LoadingFooter.js
│  │  ├─ EmptyListView.js
│  │  └─ ErrorView.js
├─ screens/
│  ├─ HomeScreen.js      # Versión refactorizada que importa los componentes
├─ hooks/                # Custom hooks para lógica reutilizable
│  ├─ useContentLoader.js
│  ├─ useCategorySelection.js
│  └─ useUserPreferences.js
├─ constants/            # Constantes definidas en el código
│  ├─ categories.js
│  └─ genreMappings.js
```

## Componentes a extraer

### 1. Cards (Tarjetas)
Cada tarjeta debería estar en su propio archivo:
- `GameCard.js` (líneas ~95-502)
- `MovieCard.js` (líneas ~503-954)
- `TVCard.js` (líneas ~955-1365)
- `BookCard.js` (líneas ~1366-1778)
- `MusicCard.js` (líneas ~1779-2200)

### 2. UI Components (Componentes de interfaz)
- `StatusIndicator.js` (líneas ~68-94)
- `PlatformFilter.js` (líneas ~2201-2271)
- `CategoryButton.js` (líneas ~2964-2986)

### 3. Home Screens Components (Componentes específicos de la pantalla Home)
- `DrawerMenu.jsx`: Extraer toda la lógica y UI del drawer
- `OnboardingModal.jsx`: Modal de bienvenida para nuevos usuarios

## Hooks personalizados
Extraer lógica reutilizable a hooks personalizados:

### 1. `useContentLoader.js`
```javascript
// Ejemplo de implementación
export const useContentLoader = (category, platform, page = 1) => {
  const [content, setContent] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [totalPages, setTotalPages] = useState(1);
  // ... resto de la lógica de carga de contenido
  
  return { content, isLoading, totalPages, loadMore, refreshContent };
};
```

### 2. `useCategorySelection.js`
```javascript
// Ejemplo de implementación
export const useCategorySelection = () => {
  const [selectedCategories, setSelectedCategories] = useState({
    GAMES: true,
    MOVIES: true,
    TV: true,
    BOOKS: true,
    MUSIC: true
  });
  
  // ... lógica para gestionar las categorías
  
  return { selectedCategories, toggleCategory, setFavorite };
};
```

### 3. `useUserPreferences.js`
```javascript
// Ejemplo de implementación
export const useUserPreferences = () => {
  const [favoriteCategory, setFavoriteCategory] = useState(null);
  // ... lógica para gestionar preferencias de usuario
  
  return { favoriteCategory, setFavoriteCategory, savePreferences };
};
```

## Constants (Constantes)
Extraer constantes a archivos dedicados:

### 1. `categories.js`
```javascript
export const CATEGORIES = {
  GAMES: 'GAMES',
  MOVIES: 'MOVIES',
  TV: 'TV',
  BOOKS: 'BOOKS',
  MUSIC: 'MUSIC'
};
```

### 2. `genreMappings.js`
```javascript
export const genreMapping = {
  28: 'Acción',
  12: 'Aventura',
  // ... resto de los géneros
};
```

## Implementación
1. **Fase 1**: Extraer los componentes de tarjetas (cards)
2. **Fase 2**: Extraer componentes de UI más pequeños
3. **Fase 3**: Implementar hooks personalizados
4. **Fase 4**: Extraer constantes
5. **Fase 5**: Refactorizar `HomeScreen.js` para utilizar todos los componentes y hooks extraídos

## Beneficios esperados
- **Mejor mantenibilidad**: Localizar y corregir errores será más sencillo
- **Mayor reutilización**: Los componentes y hooks podrán utilizarse en otras partes de la aplicación
- **Desarrollo más rápido**: Equipos más grandes pueden trabajar en paralelo en diferentes componentes
- **Pruebas más sencillas**: Componentes y lógica más pequeños son más fáciles de probar

## Consideraciones importantes
- **No cambiar ninguna lógica existente**: El comportamiento debe ser exactamente el mismo
- **Mantener las interfaces actuales**: Los propTypes y tipos de datos deben mantenerse
- **Documentar las dependencias**: Cada componente debe documentar claramente sus dependencias
- **Pruebas incrementales**: Probar cada componente extraído de forma aislada antes de integrarlo 