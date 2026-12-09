import * as Application from 'expo-application';
import Constants from 'expo-constants';

// Versión real instalada (la del APK). app.json es la única fuente de verdad.
export const APP_VERSION =
  Application.nativeApplicationVersion || Constants.expoConfig?.version || '0.0.0';

export const getVersionString = () => `v${APP_VERSION}`;

// -1 si currentVersion < newVersion, 0 si iguales, 1 si mayor
export const compareVersions = (currentVersion, newVersion) => {
  const current = String(currentVersion).replace(/^v/, '').split('.').map(Number);
  const newer = String(newVersion).replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < Math.max(current.length, newer.length); i++) {
    const curr = current[i] || 0;
    const next = newer[i] || 0;
    if (curr < next) return -1;
    if (curr > next) return 1;
  }
  return 0;
};
