# 🔒 Configuración de API Segura con Vercel (GRATUITO)

Esta configuración te permitirá proteger tus API keys sin costo usando Vercel Functions.

## 📋 Requisitos
- Cuenta gratuita en Vercel
- Vercel CLI instalado

## 🚀 Pasos de Configuración

### 1. Instalar Vercel CLI
```bash
npm i -g vercel
```

### 2. Inicializar el proyecto en Vercel
```bash
vercel login
vercel --prod
```

### 3. Configurar las variables de entorno en Vercel
Ve a tu dashboard de Vercel → Settings → Environment Variables y agrega:

```
TMDB_API_KEY=<valor en Vercel, no escribir aquí>
RAWG_API_KEY=<valor en Vercel, no escribir aquí>
SPOTIFY_CLIENT_ID=<valor en Vercel, no escribir aquí>
SPOTIFY_CLIENT_SECRET=<valor en Vercel, no escribir aquí>
IGDB_CLIENT_ID=<valor en Vercel, no escribir aquí>
IGDB_CLIENT_SECRET=<valor en Vercel, no escribir aquí>
OPENCRITIC_API_KEY=<valor en Vercel, no escribir aquí>
GOOGLE_BOOKS_API_KEY=<valor en Vercel, no escribir aquí>
NYT_BOOKS_API_KEY=<valor en Vercel, no escribir aquí>
```

### 4. Actualizar la URL en tu código
En `src/config/secureApiConfig.js`, cambia:
```javascript
const API_BASE_URL = 'https://tu-proyecto.vercel.app/api';
```
Por tu URL real de Vercel.

### 5. Actualizar las importaciones en tu código
Reemplaza las importaciones de `secureConfig.js` por `secureApiConfig.js`:

```javascript
// Antes
import { fetchFromTMDB, fetchFromRAWG } from '../config/secureConfig';

// Después
import { fetchFromTMDB, fetchFromRAWG } from '../config/secureApiConfig';
```

### 6. Desplegar
```bash
vercel --prod
```

## 🔄 Alternativas Gratuitas Adicionales

### 2. Netlify Functions (Gratuito)
- 125,000 invocaciones/mes gratis
- Similar a Vercel pero con diferente sintaxis

### 3. Railway (Gratuito con límites)
- $5 de crédito gratis cada mes
- Perfecto para APIs simples

### 4. Deno Deploy (Gratuito)
- 1M requests/mes gratis
- Excelente performance

## ⚡ Ventajas de esta implementación:

✅ **Completamente gratuito**
✅ **API keys 100% ocultas del cliente**
✅ **CORS configurado automáticamente** 
✅ **Escalabilidad automática**
✅ **SSL incluido**
✅ **Logs y monitoreo incluidos**

## 🔧 Solución Temporal (Mientras configuras Vercel)

Si necesitas una solución inmediata, puedes usar ofuscación avanzada:

```javascript
// Función de ofuscación más compleja
const obfuscateKey = (key) => {
  const shift = 5;
  return btoa(key.split('').map(char => 
    String.fromCharCode(char.charCodeAt(0) + shift)
  ).join(''));
};

const deobfuscateKey = (obfuscatedKey) => {
  const shift = 5;
  return atob(obfuscatedKey).split('').map(char => 
    String.fromCharCode(char.charCodeAt(0) - shift)
  ).join('');
};
```

## ⚠️ Importante

1. **Nunca** subas las API keys al repositorio
2. **Siempre** usa variables de entorno en producción
3. **Considera** implementar rate limiting en tus funciones
4. **Monitorea** el uso de las APIs para detectar abusos

## 📊 Límites Gratuitos de Vercel

- **Funciones**: 100GB-horas/mes
- **Invocaciones**: 1M/mes  
- **Duración**: 10 segundos máximo por función
- **Ancho de banda**: 100GB/mes

¡Estos límites son más que suficientes para tu aplicación! 