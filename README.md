# Trackly

App Android para llevar tus listas de películas, series, videojuegos, libros y música.
Expo / React Native + Firebase (cuentas y listas) + Vercel (proxy de las APIs externas).

## Cómo se publica una versión

1. Sube `version` (y `android.versionCode`) en `app.json`.
2. Escribe las novedades en `CHANGELOG-latest.md`.
3. Haz push a `main`. GitHub Actions compila el APK firmado y, si esa versión
   no existe todavía, crea la Release `vX.Y.Z` con el APK.
4. La app comprueba la última Release al abrirse y ofrece actualizar
   (descarga el APK y abre el instalador). Los datos se conservan.

Si en las novedades aparece `[obligatoria]`, el aviso no deja posponer la actualización.

## Seguridad (repo público)

- **Ninguna clave va en el repo.** Todo vive en el secret `TRACKLY_SECRETS`
  (keystore de firma, sus contraseñas y la configuración de Firebase) y en las
  variables de entorno de Vercel (claves de TMDB, RAWG, IGDB, Spotify, NYT...).
- En cada push se ejecuta `gitleaks` y la compilación no continúa si detecta una clave.
- `.gitignore` bloquea `.env`, keystores, `google-services.json` y las carpetas nativas.

## Desarrollo local

```bash
npm ci
# Crea un .env local (no se sube) con las variables EXPO_PUBLIC_FIREBASE_*
npx expo run:android
```
