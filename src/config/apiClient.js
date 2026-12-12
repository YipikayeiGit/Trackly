// Todas las llamadas a nuestras funciones de Vercel pasan por aquí.
// Se envía el token de sesión de Firebase para que el servidor solo responda
// a usuarios de Trackly. No hay ninguna clave en la app.
import { auth } from './firebase';

export const API_BASE_URL = 'https://track-all-verce.vercel.app/api';

export async function authHeaders(extra = {}) {
  const user = auth.currentUser;
  if (!user) return extra;
  try {
    const token = await user.getIdToken();
    return { ...extra, Authorization: `Bearer ${token}` };
  } catch (e) {
    return extra;
  }
}

export async function apiFetch(path, init = {}) {
  const headers = await authHeaders(init.headers || {});
  return fetch(`${API_BASE_URL}${path}`, { ...init, headers });
}
