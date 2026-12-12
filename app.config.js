// Configuración dinámica: la misma app en dos canales.
//  - github (por defecto): se actualiza sola desde las Releases de GitHub.
//  - play: versión para Google Play. Sin actualizador propio ni el permiso de
//    instalar paquetes (las políticas de Play no permiten auto-actualizarse).
module.exports = ({ config }) => {
  const channel = process.env.EXPO_PUBLIC_TRACKLY_CHANNEL || 'github';
  if (channel !== 'play') return config;
  const android = { ...config.android };
  android.permissions = (android.permissions || []).filter(
    (p) => p !== 'android.permission.REQUEST_INSTALL_PACKAGES'
  );
  android.blockedPermissions = [
    ...(android.blockedPermissions || []),
    'android.permission.REQUEST_INSTALL_PACKAGES',
  ];
  return { ...config, android };
};
