// Configuración para Amazon Product Advertising API
export const AMAZON_CONFIG = {
  // Estas credenciales las obtienes de tu cuenta de Amazon Associates
  ACCESS_KEY: 'TU_ACCESS_KEY', // Reemplazar con tu Access Key
  SECRET_KEY: 'TU_SECRET_KEY', // Reemplazar con tu Secret Key
  PARTNER_TAG: 'trackly-21', // Tu Tracking ID de afiliado real
  
  // Configuración de región (España/EU)
  REGION: 'eu-west-1',
  HOST: 'webservices.amazon.es', // Para España, usa amazon.com para USA
  
  // Endpoints
  PAAPI_HOST: 'webservices.amazon.es',
  PAAPI_REGION: 'eu-west-1',
  
  // Categorías de productos según el contenido de la app
  CATEGORIES: {
    GAMES: 'VideoGames',
    MOVIES: 'Movies',
    TV: 'MoviesAndTV', 
    BOOKS: 'Books',
    MUSIC: 'Music'
  },
  
  // Configuración de productos a mostrar
  MAX_PRODUCTS: 3, // Máximo 3 productos por anuncio
  IMAGE_SIZE: 'MediumImage', // Tamaño de imagen del producto
  
  // Prime Video subscription link
  PRIME_VIDEO_URL: 'https://www.primevideo.com/?&tag=trackly-21',
  
  // URLs de fallback si falla la API
  FALLBACK_PRODUCTS: {
    GAMES: [
      {
        title: 'PlayStation 5',
        image: 'https://m.media-amazon.com/images/I/31JaiPXYI8L._AC_UY327_FMwebp_QL65_.jpg',
        price: '€549.99',
        url: 'https://amazon.es/dp/B08H93ZRK9'
      },
      {
        title: 'Xbox Series X',
        image: 'https://m.media-amazon.com/images/I/61SUhSB0PpL._AC_UY327_FMwebp_QL65_.jpg',
        price: '€499.99',
        url: 'https://amazon.es/dp/B08H75RTZ8'
      },
      {
        title: 'Nintendo Switch OLED',
        image: 'https://m.media-amazon.com/images/I/61-PblYntsL._AC_UY327_FMwebp_QL65_.jpg',
        price: '€349.99',
        url: 'https://amazon.es/dp/B098RKWHHZ'
      }
    ],
    MOVIES: [
      {
        title: 'Prime Video - Suscripción',
        image: 'https://m.media-amazon.com/images/I/51Q6nPq3vDL._AC_UY327_FMwebp_QL65_.jpg',
        price: '€4.99/mes',
        url: 'https://www.primevideo.com/?&tag=trackly-21',
        isPrimeVideo: true
      },
      {
        title: 'Samsung 4K Smart TV 55"',
        image: 'https://m.media-amazon.com/images/I/81uFLUM+SQL._AC_UY327_FMwebp_QL65_.jpg',
        price: '€449.99',
        url: 'https://amazon.es/dp/B0BTJXXGFF'
      },
      {
        title: 'LG OLED 65" 4K',
        image: 'https://m.media-amazon.com/images/I/51TfpqbKJML._AC_UY327_FMwebp_QL65_.jpg',
        price: '€1299.99',
        url: 'https://amazon.es/dp/B0BSJY48P8'
      }
    ],
    BOOKS: [
      {
        title: 'Kindle Paperwhite',
        image: 'https://m.media-amazon.com/images/I/61V9AvCG-8L._AC_UY327_FMwebp_QL65_.jpg',
        price: '€149.99',
        url: 'https://amazon.es/dp/B08KTZ8249'
      },
      {
        title: 'Kindle Scribe',
        image: 'https://m.media-amazon.com/images/I/61tTE0LNwsL._AC_UY327_FMwebp_QL65_.jpg',
        price: '€369.99',
        url: 'https://amazon.es/dp/B09BS26B8B'
      },
      {
        title: 'Moleskine Classic',
        image: 'https://m.media-amazon.com/images/I/81K5C9QTrsL._AC_UY327_FMwebp_QL65_.jpg',
        price: '€24.90',
        url: 'https://amazon.es/dp/8867324454'
      }
    ],
    MUSIC: [
      {
        title: 'Echo Dot (5.ª gen)',
        image: 'https://m.media-amazon.com/images/I/61SUhSB0PpL._AC_UY327_FMwebp_QL65_.jpg',
        price: '€59.99',
        url: 'https://amazon.es/dp/B09B8V1LZ3'
      },
      {
        title: 'Apple AirPods Pro',
        image: 'https://m.media-amazon.com/images/I/61SUj23ySJL._AC_UY327_FMwebp_QL65_.jpg',
        price: '€279.00',
        url: 'https://amazon.es/dp/B0BDHWDR12'
      },
      {
        title: 'Sony WH-1000XM5',
        image: 'https://m.media-amazon.com/images/I/51QeS0jPpbL._AC_UY327_FMwebp_QL65_.jpg',
        price: '€399.00',
        url: 'https://amazon.es/dp/B09XS7JWHH'
      }
    ],
    TV: [
      {
        title: 'Prime Video - Suscripción',
        image: 'https://m.media-amazon.com/images/I/51Q6nPq3vDL._AC_UY327_FMwebp_QL65_.jpg',
        price: '€4.99/mes',
        url: 'https://www.primevideo.com/?&tag=trackly-21',
        isPrimeVideo: true
      },
      {
        title: 'Fire TV Stick 4K Max',
        image: 'https://m.media-amazon.com/images/I/51TjJQoTNTL._AC_UY327_FMwebp_QL65_.jpg',
        price: '€64.99',
        url: 'https://amazon.es/dp/B08MQZXN1X'
      },
      {
        title: 'Sonos Beam Soundbar',
        image: 'https://m.media-amazon.com/images/I/61BqGl6zoIL._AC_UY327_FMwebp_QL65_.jpg',
        price: '€449.00',
        url: 'https://amazon.es/dp/B07PDDL39G'
      }
    ]
  }
};

// Helper para construir URLs de afiliado
export const buildAffiliateUrl = (productUrl, partnerTag = 'trackly-21') => {
  if (!productUrl) return '';
  
  // Si ya tiene el tag, devolverlo tal como está
  if (productUrl.includes('tag=')) {
    return productUrl;
  }
  
  // Agregar el tag de afiliado
  const separator = productUrl.includes('?') ? '&' : '?';
  return `${productUrl}${separator}tag=${partnerTag}`;
}; 