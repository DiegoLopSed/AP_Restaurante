/**
 * Carga y helpers del JSON estático público (content.json).
 * En GitHub Pages se sirve desde `${BASE_URL}data/content.json`.
 */

import bundledContent from './content.json';

let cache = null;

function withHelpers(content) {
  const productos = Array.isArray(content.productos) ? content.productos : [];
  const categorias = Array.isArray(content.categorias) ? content.categorias : [];
  const destacadosIds = Array.isArray(content.destacadosIds) ? content.destacadosIds : [];

  return {
    ...content,
    restaurant: content.restaurant || {},
    categorias,
    productos,
    getProductosActivos() {
      return productos.filter((p) => Number(p.estatus) === 1);
    },
    getProductosDestacados(limit = 3) {
      const byId = new Map(productos.map((p) => [p.id_producto, p]));
      const picked = destacadosIds.map((id) => byId.get(id)).filter(Boolean);
      if (picked.length >= limit) return picked.slice(0, limit);
      const rest = productos.filter(
        (p) => Number(p.estatus) === 1 && !destacadosIds.includes(p.id_producto)
      );
      return [...picked, ...rest].slice(0, limit);
    },
  };
}

/**
 * Intenta fetch del JSON desplegado; si falla (dev/offline), usa el JSON empaquetado.
 */
export async function loadContent() {
  if (cache) return cache;

  const url = `${import.meta.env.BASE_URL}data/content.json`;
  try {
    const res = await fetch(url, { cache: 'no-cache' });
    if (res.ok) {
      cache = withHelpers(await res.json());
      return cache;
    }
  } catch {
    // fallback abajo
  }

  cache = withHelpers(bundledContent);
  return cache;
}

export function getCachedContent() {
  return cache;
}
