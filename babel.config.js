module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    env: {
      // En el APK de producción se eliminan los console.log (más rápido y no
      // deja información interna en el registro del móvil). Se mantienen los errores.
      production: {
        plugins: [['transform-remove-console', { exclude: ['error'] }]],
      },
    },
  };
};
