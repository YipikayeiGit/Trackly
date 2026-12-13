// Animación de "añadido": un marcador vuela desde el botón + hasta la pestaña Biblioteca
let tabsVisible = true;
let measureTarget = null;
const flyListeners = new Set();
const landListeners = new Set();

export const setTabsVisible = (v) => { tabsVisible = v; };
export const setLibraryTarget = (fn) => { measureTarget = fn; };

export const flyToLibrary = async (x, y) => {
  let to = null;
  if (tabsVisible && measureTarget) {
    try { to = await measureTarget(); } catch (e) { to = null; }
  }
  flyListeners.forEach((cb) => cb({ id: Date.now() + Math.random(), x, y, to }));
};
export const onFly = (cb) => { flyListeners.add(cb); return () => flyListeners.delete(cb); };

export const landOnLibrary = () => landListeners.forEach((cb) => cb());
export const onLand = (cb) => { landListeners.add(cb); return () => landListeners.delete(cb); };
