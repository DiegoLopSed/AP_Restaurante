import { apiClient } from './apiClient';

/**
 * @param {object} [options]
 * @param {'producto'|'insumo'} [options.tipo] Filtra por tipo_categoria (solo productos o solo insumos).
 */
export async function fetchCategorias(options = {}) {
  const tipo = options.tipo;
  const q = tipo ? `?tipo=${encodeURIComponent(String(tipo))}` : '';
  const res = await apiClient.get(`/categorias.php${q}`);
  if (!res?.success) {
    throw new Error(res?.message || 'No se pudo obtener categorías');
  }
  return Array.isArray(res.data) ? res.data : [];
}

export async function fetchCategoriaById(id) {
  const res = await apiClient.get(`/categorias.php?id=${id}`);
  if (!res?.success) {
    throw new Error(res?.message || 'No se pudo obtener la categoría');
  }
  return res.data;
}

export async function createCategoria(categoriaData) {
  const res = await apiClient.post('/categorias.php', categoriaData);
  if (!res?.success) {
    throw new Error(res?.message || 'No se pudo crear la categoría');
  }
  return res.data;
}

export async function updateCategoria(id, categoriaData) {
  const res = await apiClient.put(`/categorias.php?id=${id}`, categoriaData);
  if (!res?.success) {
    throw new Error(res?.message || 'No se pudo actualizar la categoría');
  }
  return res.data;
}

export async function deleteCategoria(id) {
  const res = await apiClient.del(`/categorias.php?id=${id}`);
  if (!res?.success) {
    throw new Error(res?.message || 'No se pudo eliminar la categoría');
  }
  return res;
}

