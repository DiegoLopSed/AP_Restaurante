/**
 * Prefijo de URL donde está montada la SPA (sin barra final).
 * Debe alinearse con la URL real del navegador, no solo con el build de Vite.
 */
function stripTrailingSlash(p) {
  if (!p || p === '/') return '/';
  return p.endsWith('/') ? p.slice(0, -1) : p;
}

export function getPublicAppBasename() {
  if (typeof window === 'undefined') {
    const b = import.meta.env.BASE_URL;
    if (b && b !== './' && !b.startsWith('.')) return stripTrailingSlash(b);
    return '/';
  }

  const pathname = window.location.pathname || '/';
  const fromVite = import.meta.env.BASE_URL || '/';

  if (fromVite && fromVite !== './' && !fromVite.startsWith('.')) {
    const configured = stripTrailingSlash(fromVite);
    if (configured !== '/' && pathname.startsWith(configured)) {
      return configured;
    }
  }

  const marker = '/public/app';
  const idx = pathname.indexOf(marker);
  if (idx !== -1) {
    return pathname.slice(0, idx + marker.length);
  }

  return '/';
}

/**
 * Base pública del backend PHP en producción (con barra final).
 */
export function getBackendApiBase() {
  if (import.meta.env.DEV) return '/api';

  const explicit = import.meta.env.VITE_API_BASE_URL;
  if (explicit) {
    const s = String(explicit).trim();
    return s.endsWith('/') ? s : `${s}/`;
  }

  if (typeof window !== 'undefined') {
    const path = window.location.pathname || '/';
    const m = path.match(/^(\/.+?)\/public\/app(?:\/|$)/);
    if (m) return `${m[1]}/backend/api/`;
  }

  return '/AP_Restaurante/backend/api/';
}
