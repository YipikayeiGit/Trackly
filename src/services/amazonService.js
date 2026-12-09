import { AMAZON_CONFIG, buildAffiliateUrl } from '../config/amazonConfig';
import { Linking } from 'react-native';

// Servicio para Amazon Product Advertising API
class AmazonService {
  constructor() {
    this.config = AMAZON_CONFIG;
  }

  // Obtener productos relevantes según la categoría activa
  async getRelevantProducts(category, searchKeywords = '') {
    try {
      // Por ahora usamos productos fallback hasta que configures la API real
      // Una vez tengas las credenciales, implementaremos la llamada real a PA-API
      return this.getFallbackProducts(category);
      
      // TODO: Implementar llamada real a Amazon PA-API cuando tengas credenciales
      // return await this.searchProductsFromAPI(category, searchKeywords);
    } catch (error) {
      console.error('Error obteniendo productos de Amazon:', error);
      return this.getFallbackProducts(category);
    }
  }

  // Productos de respaldo por categoría
  getFallbackProducts(category) {
    const categoryMap = {
      'games': 'GAMES',
      'movies': 'MOVIES', 
      'tv': 'TV',
      'books': 'BOOKS',
      'music': 'MUSIC'
    };

    const amazonCategory = categoryMap[category] || 'GAMES';
    const products = this.config.FALLBACK_PRODUCTS[amazonCategory] || this.config.FALLBACK_PRODUCTS.GAMES;
    
    // Asegurar que todas las URLs tienen el tag de afiliado
    return products.map(product => ({
      ...product,
      url: buildAffiliateUrl(product.url, this.config.PARTNER_TAG)
    }));
  }

  // Abrir producto en Amazon (deep link)
  async openAmazonProduct(productUrl) {
    try {
      const affiliateUrl = buildAffiliateUrl(productUrl);
      
      // Intentar abrir la app de Amazon primero
      const canOpenAmazonApp = await Linking.canOpenURL('amazon://');
      
      if (canOpenAmazonApp) {
        // Convertir URL web a deep link de Amazon app
        const amazonAppUrl = this.convertToAmazonAppUrl(affiliateUrl);
        await Linking.openURL(amazonAppUrl);
      } else {
        // Abrir en navegador web
        await Linking.openURL(affiliateUrl);
      }
      
      // Trackear el clic para analytics
      this.trackAffiliateClick(productUrl);
      
    } catch (error) {
      console.error('Error abriendo producto de Amazon:', error);
      // Fallback: abrir en navegador
      await Linking.openURL(buildAffiliateUrl(productUrl));
    }
  }

  // Convertir URL web a deep link de Amazon app
  convertToAmazonAppUrl(webUrl) {
    // Extraer ASIN del URL
    const asinMatch = webUrl.match(/\/dp\/([A-Z0-9]+)/i);
    if (asinMatch) {
      const asin = asinMatch[1];
      return `amazon://dp/${asin}?tag=${this.config.PARTNER_TAG}`;
    }
    return webUrl; // Fallback a URL web
  }

  // Trackear clics para analytics
  trackAffiliateClick(productUrl) {
    try {
      // Aquí puedes agregar tu analytics (Firebase, etc.)
      console.log('Affiliate click tracked:', productUrl);
      
      // Ejemplo: Firebase Analytics
      // analytics().logEvent('affiliate_click', {
      //   product_url: productUrl,
      //   partner_tag: this.config.PARTNER_TAG,
      //   timestamp: new Date().toISOString()
      // });
    } catch (error) {
      console.error('Error tracking affiliate click:', error);
    }
  }

  // Método para implementar búsqueda real en Amazon PA-API (cuando tengas credenciales)
  async searchProductsFromAPI(category, keywords) {
    // TODO: Implementar cuando tengas las credenciales de Amazon
    /*
    const params = {
      Operation: 'SearchItems',
      SearchIndex: this.config.CATEGORIES[category.toUpperCase()],
      Keywords: keywords,
      ItemCount: this.config.MAX_PRODUCTS,
      Resources: [
        'Images.Primary.Medium',
        'ItemInfo.Title',
        'Offers.Listings.Price'
      ]
    };

    // Aquí iría la lógica de autenticación y llamada a PA-API
    // return await this.callPAAPI(params);
    */
    
    return this.getFallbackProducts(category);
  }

  // Obtener productos relacionados con un elemento específico del contenido
  getRelatedProducts(contentItem, category) {
    try {
      let searchKeywords = '';
      
      // Extraer keywords del contenido
      if (contentItem) {
        const title = contentItem.title || contentItem.name || '';
        searchKeywords = title.split(' ').slice(0, 3).join(' '); // Primeras 3 palabras
      }

      return this.getRelevantProducts(category, searchKeywords);
    } catch (error) {
      console.error('Error obteniendo productos relacionados:', error);
      return this.getFallbackProducts(category);
    }
  }
}

// Exportar instancia singleton
export const amazonService = new AmazonService();
export default amazonService; 