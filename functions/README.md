# Cloud Functions para TrackApp

Este directorio contiene las Cloud Functions utilizadas por TrackApp para enviar correos electrónicos automáticos.

## Configuración del Correo Electrónico

Antes de desplegar las funciones, debes configurar correctamente el servicio de correo electrónico:

### Opción 1: Gmail (más sencillo para pruebas)

1. Abre el archivo `index.js`
2. Modifica las siguientes líneas:

```js
const mailTransport = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: 'tu.correo@gmail.com', // Cambia esto por tu email de Gmail
    pass: 'tu-contraseña-de-aplicacion', // NO uses tu contraseña normal de Gmail
  },
});
```

**IMPORTANTE**: Para Gmail, NO uses tu contraseña normal. Debes crear una "Contraseña de aplicación":

1. Ve a tu cuenta de Google: https://myaccount.google.com/
2. Seguridad → Verificación en dos pasos (habilítala si no lo has hecho)
3. Luego busca "Contraseñas de aplicación"
4. Crea una nueva contraseña para "Otra" o "App personalizada" y usa esa contraseña en la configuración

### Opción 2: SendGrid (recomendado para producción)

1. Regístrate en SendGrid: https://sendgrid.com/
2. Obtén una API Key
3. Descomenta y modifica el bloque de SendGrid en `index.js`:

```js
const mailTransport = nodemailer.createTransport({
  host: 'smtp.sendgrid.net',
  port: 587,
  auth: {
    user: 'apikey',
    pass: 'TU_API_KEY_DE_SENDGRID', // Reemplaza con tu API key
  },
});
```

## Despliegue

Una vez configurado el servicio de correo, despliega las funciones con los siguientes pasos:

1. Instala Firebase CLI si no lo tienes:
   ```
   npm install -g firebase-tools
   ```

2. Inicia sesión en Firebase:
   ```
   firebase login
   ```

3. Asegúrate de que el proyecto correcto está seleccionado:
   ```
   firebase use --add
   ```

4. Instala las dependencias:
   ```
   cd functions
   npm install
   ```

5. Despliega las funciones:
   ```
   firebase deploy --only functions
   ```

## Verificación

Para verificar que las funciones están funcionando correctamente:

1. Ve a la consola de Firebase: https://console.firebase.google.com/
2. Selecciona tu proyecto
3. Ve a "Functions" en el menú lateral
4. Deberías ver la función `sendWelcomeEmail` desplegada
5. Puedes ver los logs seleccionando la función y haciendo clic en "Ver logs"

## Solución de problemas

Si los correos no se envían:

1. Verifica los logs de la función en la consola de Firebase
2. Comprueba que las credenciales del servicio de correo son correctas
3. Si usas Gmail, asegúrate de estar usando una contraseña de aplicación
4. Intenta con un servicio alternativo como SendGrid o Mailgun
5. Verifica que se están creando documentos en la colección "mail" en Firestore

Para más información, consulta la [documentación de Firebase Functions](https://firebase.google.com/docs/functions). 