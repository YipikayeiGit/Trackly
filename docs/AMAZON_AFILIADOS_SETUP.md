# 🛒 Configuración de Amazon Afiliados en TrackApp

## 📋 **Pasos para Activar Amazon Afiliados**

### **1. Crear Cuenta de Amazon Associates**
1. Ve a [Amazon Associates](https://afiliados.amazon.es/)
2. Regístrate con tu cuenta de Amazon
3. Completa el proceso de solicitud
4. **Obtén tu Partner Tag** (ej: `trackapp-21`)

### **2. Configurar Amazon Product Advertising API (Opcional)**
Para obtener productos dinámicos:
1. Ve a [Amazon Developer Console](https://developer.amazon.com/apps-and-games)
2. Crea una nueva aplicación
3. Obtén tus credenciales:
   - **Access Key ID**
   - **Secret Access Key** 
   - **Partner Tag** (el mismo de Associates)

### **3. Configurar en la App**

#### **Editar `src/config/amazonConfig.js`:**
```javascript
export const AMAZON_CONFIG = {
  // ✅ REEMPLAZAR CON TUS CREDENCIALES REALES
  ACCESS_KEY: 'TU_ACCESS_KEY_AQUI',
  SECRET_KEY: 'TU_SECRET_KEY_AQUI',
  PARTNER_TAG: 'trackapp-21', // Tu Partner Tag de Amazon Associates
  
  // Configuración regional
  REGION: 'eu-west-1', // Para España
  HOST: 'webservices.amazon.es', // Para España
  
  // ✅ MANTENER EL RESTO DE LA CONFIGURACIÓN
  // ...
};
```

### **4. Países Disponibles**

| País | Host | Partner Tag Format |
|------|------|--------------------|
| 🇪🇸 España | `webservices.amazon.es` | `tuapp-21` |
| 🇺🇸 Estados Unidos | `webservices.amazon.com` | `tuapp-20` |
| 🇬🇧 Reino Unido | `webservices.amazon.co.uk` | `tuapp-21` |
| 🇩🇪 Alemania | `webservices.amazon.de` | `tuapp-21` |
| 🇫🇷 Francia | `webservices.amazon.fr` | `tuapp-21` |

### **5. Monetización**

#### **💰 Comisiones típicas de Amazon:**
- **Libros**: 4.5% - 8%
- **Electrónicos**: 2% - 4%
- **Videojuegos**: 1% - 3%
- **TV y Audio**: 2% - 4%
- **Streaming devices**: 4% - 6%

#### **📊 Tracking de ingresos:**
- Los clics se trackean automáticamente
- Las comisiones aparecen en tu panel de Amazon Associates
- Puedes agregar analytics adicionales en `handleAmazonAdPress()`

### **6. Funcionalidades Implementadas**

#### **✅ Sistema completo de afiliados:**
- 🎯 **Productos por categoría**: Juegos, películas, libros, música
- 🔄 **Rotación automática**: 3 productos por anuncio
- 📱 **Deep linking**: Abre Amazon app si está instalada
- 📈 **Analytics**: Tracking de clics automático
- 🎨 **UI atractiva**: Diseño integrado con la app

#### **✅ Productos de respaldo:**
Si no configuras la API, se usan productos predefinidos:
- **Juegos**: PS5, Xbox Series X, Nintendo Switch
- **Películas/TV**: Smart TVs, Soundbars
- **Libros**: Kindles, Moleskines
- **Música**: Auriculares, Speakers

### **7. Implementación de API Real (Opcional)**

Para productos dinámicos, descomenta en `src/services/amazonService.js`:

```javascript
// En getRelevantProducts(), cambiar:
return this.getFallbackProducts(category);
// Por:
return await this.searchProductsFromAPI(category, searchKeywords);
```

### **8. Legal y Términos**

#### **⚖️ Requisitos legales:**
1. **Disclaimer**: "Como Asociado de Amazon, ganamos con las compras elegibles"
2. **Política de privacidad**: Mencionar cookies y tracking
3. **Términos de servicio**: Cumplir términos de Amazon Associates

#### **✅ Ya implementado:**
- Badge "AFILIADO" en cada anuncio
- Links con tag de afiliado automático
- Tracking transparente

### **9. Testing**

#### **🧪 Cómo probar:**
1. Instala el APK
2. Navega por las categorías
3. Cada 10 elementos aparece un anuncio de Amazon
4. Toca un producto → Se abre Amazon con tu tag de afiliado
5. Verifica en Amazon Associates que se registren los clics

### **10. Optimización**

#### **📈 Consejos para maximizar ingresos:**
- **Productos relevantes**: Los productos mostrados coinciden con la categoría
- **Precios atractivos**: Productos con buen precio/calidad
- **Imágenes de calidad**: URLs de Amazon reales
- **Frecuencia óptima**: Cada 10 elementos (no molesto)

---

## 🚀 **¡Todo listo!**

Una vez configurado tu Partner Tag en `amazonConfig.js`, empezarás a ganar comisiones automáticamente por cada compra realizada desde tu app.

### **Contacto para dudas:**
- 📧 Email: trackapp.dev@gmail.com
- 📱 WhatsApp: +34 XXX XXX XXX 