import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { APP_VERSION, compareVersions } from '../config/appVersion';

// Las actualizaciones se publican como Releases en este repo público.
// Solo se lee información pública: no hace falta ningún token.
const GITHUB_REPO = 'YipikayeiGit/Trackly';
const LATEST_RELEASE_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
const VERSION_STORAGE_KEY = 'app_dismissed_versions';

// En la versión de Google Play las actualizaciones las gestiona Play Store: no se busca nada en GitHub.
// Se decide con la configuración empaquetada en la propia app (no con el código JS, que puede
// salir igual en las dos compilaciones): canal "play" o permiso de instalar paquetes bloqueado.
const embedded = Constants.expoConfig || {};
const IS_PLAY_BUILD = embedded?.extra?.trackly?.channel === 'play'
  || (embedded?.android?.blockedPermissions || []).includes('android.permission.REQUEST_INSTALL_PACKAGES')
  || process.env.EXPO_PUBLIC_TRACKLY_CHANNEL === 'play';
// Si no se sabe el canal (configuración sin dato), mejor no ofrecer descargas
const CHANNEL_KNOWN = !!embedded?.extra?.trackly?.channel;

export const checkForNewVersion = async () => {
  if (Platform.OS !== 'android' || IS_PLAY_BUILD || !CHANNEL_KNOWN) return null;
  try {
    const res = await fetch(LATEST_RELEASE_URL, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) return null;
    const release = await res.json();
    const version = String(release.tag_name || '').replace(/^v/, '');
    if (!version || compareVersions(APP_VERSION, version) >= 0) return null;

    const apk = (release.assets || []).find((a) => a.name?.toLowerCase().endsWith('.apk'));
    if (!apk) return null;

    const dismissed = await getDismissedVersions();
    if (dismissed.includes(version)) return null;

    return {
      version,
      title: 'Nueva versión disponible',
      message: (release.body || 'Hay una nueva versión de Trackly disponible.').trim(),
      downloadUrl: apk.browser_download_url,
      isForced: /\[obligatoria\]/i.test(release.body || ''),
    };
  } catch (error) {
    return null;
  }
};

// Descarga el APK y abre el instalador de Android.
// onProgress recibe un valor entre 0 y 1.
export const downloadAndInstallUpdate = async (downloadUrl, version, onProgress) => {
  const target = `${FileSystem.cacheDirectory}trackly-${version}.apk`;
  await FileSystem.deleteAsync(target, { idempotent: true });
  const task = FileSystem.createDownloadResumable(downloadUrl, target, {}, (p) => {
    if (onProgress && p.totalBytesExpectedToWrite > 0) {
      onProgress(p.totalBytesWritten / p.totalBytesExpectedToWrite);
    }
  });
  const result = await task.downloadAsync();
  if (!result || result.status !== 200) throw new Error('Descarga fallida');
  const contentUri = await FileSystem.getContentUriAsync(result.uri);
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: contentUri,
    flags: 1, // FLAG_GRANT_READ_URI_PERMISSION
    type: 'application/vnd.android.package-archive',
  });
};

export const dismissVersion = async (version) => {
  try {
    const dismissed = await getDismissedVersions();
    if (!dismissed.includes(version)) {
      dismissed.push(version);
      await AsyncStorage.setItem(VERSION_STORAGE_KEY, JSON.stringify(dismissed));
    }
  } catch (error) {}
};

const getDismissedVersions = async () => {
  try {
    const stored = await AsyncStorage.getItem(VERSION_STORAGE_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch (error) {
    return [];
  }
};

export const clearDismissedVersions = async () => {
  try {
    await AsyncStorage.removeItem(VERSION_STORAGE_KEY);
  } catch (error) {}
};
