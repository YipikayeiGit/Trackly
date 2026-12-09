const functions = require('firebase-functions');
const admin = require('firebase-admin');
const nodemailer = require('nodemailer');
const fetch = require('node-fetch'); // Asegúrate de instalar este paquete

admin.initializeApp();

// Configura el transportador de correo electrónico
const mailTransport = nodemailer.createTransport({
  host: 'smtp.sendgrid.net',
  port: 587,
  auth: {
    user: 'apikey',
    pass: process.env.SENDGRID_API_KEY, // Usaremos una variable de entorno
  },
});

// Plantilla del correo de bienvenida
const welcomeTemplate = (userName) => ({
  subject: '¡Bienvenido a TRACKLY!',
  html: `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 5px;">
      <h1 style="color: #E50914; text-align: center;">¡Bienvenido a TRACKLY!</h1>
      <p>Hola ${userName},</p>
      <p>Gracias por registrarte en TRACKLY. Ahora podrás llevar un registro de todas tus series, películas, libros, juegos y música favoritos en un solo lugar.</p>
      <p>Con TRACKLY puedes:</p>
      <ul>
        <li>Hacer seguimiento de tus películas y series favoritas</li>
        <li>Registrar los libros que has leído</li>
        <li>Guardar tus juegos completados</li>
        <li>Mantener un registro de tu música preferida</li>
      </ul>
      <p>¡Esperamos que disfrutes de la aplicación!</p>
      <p>Saludos,<br>El equipo de TRACKLY</p>
    </div>
  `,
});

// Función Cloud que se activa cuando se añade un documento a la colección 'mail'
exports.sendWelcomeEmail = functions.firestore
  .document('mail/{mailId}')
  .onCreate(async (snap, context) => {
    const mailId = context.params.mailId;
    const mailData = snap.data();
    
    console.log(`Procesando solicitud de correo con ID: ${mailId}`);
    console.log('Datos del correo:', JSON.stringify(mailData));
    
    if (!mailData.to || !mailData.template) {
      console.error('Datos de correo incompletos:', mailData);
      return null;
    }
    
    // Solo procesar templates de tipo 'welcome'
    if (mailData.template.name !== 'welcome') {
      console.log(`Template tipo ${mailData.template.name} no es 'welcome', ignorando`);
      return null;
    }
    
    const userName = mailData.template.data.userName || 'Usuario';
    const template = welcomeTemplate(userName);
    
    // Incrementar el contador de intentos
    const attempts = (mailData.attempts || 0) + 1;
    await snap.ref.update({ attempts });
    
    console.log(`Intento #${attempts} de envío de correo a: ${mailData.to}`);
    
    const mailOptions = {
      from: '"TRACKLY" <noreply@trackly.com>',
      to: mailData.to,
      subject: template.subject,
      html: template.html,
    };
    
    try {
      const info = await mailTransport.sendMail(mailOptions);
      console.log('Correo de bienvenida enviado a:', mailData.to);
      console.log('Detalles de envío:', info.messageId);
      
      // Marcar el correo como enviado
      return snap.ref.update({ 
        status: 'sent',
        sentAt: admin.firestore.FieldValue.serverTimestamp(),
        messageId: info.messageId
      });
    } catch (error) {
      console.error('Error al enviar correo de bienvenida:', error);
      
      // Marcar el correo como fallido
      return snap.ref.update({ 
        status: 'error',
        error: error.message,
        errorDetails: JSON.stringify(error)
      });
    }
  }); 

// API Keys seguras en variables de entorno del servidor
const TMDB_API_KEY = process.env.TMDB_API_KEY;
const RAWG_API_KEY = process.env.RAWG_API_KEY;

// Proxy para TMDB API
exports.tmdbProxy = functions.https.onCall(async (data, context) => {
  // Verificar autenticación
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'Usuario no autenticado');
  }

  try {
    const { endpoint, params } = data;
    
    // Validar el endpoint para evitar inyecciones
    if (!endpoint || typeof endpoint !== 'string' || !endpoint.startsWith('/')) {
      throw new functions.https.HttpsError('invalid-argument', 'Endpoint inválido');
    }
    
    // Construir la URL con la API key segura
    const url = `https://api.themoviedb.org/3${endpoint}?api_key=${TMDB_API_KEY}${
      params ? '&' + new URLSearchParams(params).toString() : ''
    }`;
    
    const response = await fetch(url);
    
    if (!response.ok) {
      throw new functions.https.HttpsError(
        'internal', 
        `Error en TMDB API: ${response.status} ${response.statusText}`
      );
    }
    
    const data = await response.json();
    return data;
  } catch (error) {
    console.error('Error en tmdbProxy:', error);
    throw new functions.https.HttpsError('internal', error.message);
  }
});

// Proxy para RAWG API
exports.rawgProxy = functions.https.onCall(async (data, context) => {
  // Verificar autenticación
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'Usuario no autenticado');
  }

  try {
    const { endpoint, params } = data;
    
    // Validar el endpoint para evitar inyecciones
    if (!endpoint || typeof endpoint !== 'string' || !endpoint.startsWith('/')) {
      throw new functions.https.HttpsError('invalid-argument', 'Endpoint inválido');
    }
    
    // Construir la URL con la API key segura
    const url = `https://api.rawg.io/api${endpoint}?key=${RAWG_API_KEY}${
      params ? '&' + new URLSearchParams(params).toString() : ''
    }`;
    
    const response = await fetch(url);
    
    if (!response.ok) {
      throw new functions.https.HttpsError(
        'internal', 
        `Error en RAWG API: ${response.status} ${response.statusText}`
      );
    }
    
    const data = await response.json();
    return data;
  } catch (error) {
    console.error('Error en rawgProxy:', error);
    throw new functions.https.HttpsError('internal', error.message);
  }
}); 