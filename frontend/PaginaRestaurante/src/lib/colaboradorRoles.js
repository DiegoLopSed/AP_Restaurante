/** Colaborador con posición repartidor (sin contar gerente/admin). */
export function esUsuarioRepartidor(usuario) {
  const pos = String(usuario?.posicion ?? '').toLowerCase();
  return pos.includes('repartidor');
}
