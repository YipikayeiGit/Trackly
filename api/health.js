import { handleCors } from './_lib/auth.js';
// Comprobación de estado del servidor.

export default async function handler(req, res) {
  if (handleCors(req, res)) return;

  res.status(200).json({ 
    status: 'ok', 
    message: 'TRACKLY API funcionando correctamente',
    apiVersion: 2,
    authMode: (process.env.AUTH_MODE || 'soft').toLowerCase(),
    authConfigured: !!process.env.FIREBASE_PROJECT_ID,
    timestamp: new Date().toISOString()
  });
} 