/**
 * Prefijo de URL donde está montada la SPA (sin barra final).
 * En GitHub Pages: /AP_Restaurante
 */
function stripTrailingSlash(p) {
  if (!p || p === '/') return '/';
  return p.endsWith('/') ? p.slice(0, -1) : p;
}

export function getPublicAppBasename() {
  const fromVite = import.meta.env.BASE_URL || '/';
  if (fromVite && fromVite !== './' && !fromVite.startsWith('.')) {
    return stripTrailingSlash(fromVite);
  }
  return '/';
}
