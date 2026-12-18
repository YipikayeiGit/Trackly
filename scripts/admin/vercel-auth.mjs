// Las funciones de Vercel solo responden con una sesión de Trackly. Los scripts de contenido
// entran como un usuario técnico ("trackly-content-bot") con un token de corta duración.
// Necesita EXPO_PUBLIC_FIREBASE_API_KEY (lo carga el workflow, enmascarado) y FIREBASE_SERVICE_ACCOUNT.
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

// App propia con nombre, para no chocar con la que inicia cada script
const app = () => getApps().find((a) => a.name === 'vercel-auth')
  || initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) }, 'vercel-auth');

let cached = { token: null, until: 0 };

const idToken = async () => {
  if (cached.token && Date.now() < cached.until) return cached.token;
  const key = process.env.EXPO_PUBLIC_FIREBASE_API_KEY;
  if (!key) throw new Error('Falta EXPO_PUBLIC_FIREBASE_API_KEY para entrar en Vercel');
  const custom = await getAuth(app()).createCustomToken('trackly-content-bot');
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${key}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: custom, returnSecureToken: true }),
  });
  if (!r.ok) throw new Error(`No se pudo iniciar sesión para Vercel: HTTP ${r.status}`);
  const d = await r.json();
  cached = { token: d.idToken, until: Date.now() + 45 * 60 * 1000 };
  return cached.token;
};

export const authFetch = async (url, init = {}) => fetch(url, {
  ...init,
  headers: { ...(init.headers || {}), Authorization: `Bearer ${await idToken()}` },
});
