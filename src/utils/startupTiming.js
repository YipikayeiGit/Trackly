// Instrumentación temporal para diagnosticar el arranque lento reportado
// en algunos móviles (rápido en el del desarrollador, 30+s en otros con
// hardware similar/mejor y la sesión ya iniciada - no se puede reproducir
// aquí, así que en vez de logcat necesitamos que un tester afectado nos
// mande una captura de esta pantalla). Quitar esto (este archivo, el
// StartupTimingOverlay y sus usos) una vez diagnosticado el problema real.
const bootTime = Date.now();
const marks = [];

export const markStartupMilestone = (name) => {
  const elapsed = Date.now() - bootTime;
  marks.push({ name, elapsed });
  console.log(`⏱️ [STARTUP] ${name}: +${elapsed}ms`);
  return elapsed;
};

export const getStartupMarks = () => marks;
