import { useCallback, useEffect, useRef, useState } from 'react';
import styles from '../assets/css/AvisoSistema.module.css';

function AvisoSistemaModal({ aviso, onCerrar }) {
  const confirmarRef = useRef(null);
  const esConfirm = aviso.tipo === 'confirmar';
  const peligro = aviso.tono === 'peligro';

  useEffect(() => {
    confirmarRef.current?.focus();
    const onKey = (event) => {
      if (event.key === 'Escape') onCerrar(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCerrar]);

  return (
    <div className={styles.overlay} role="presentation" onClick={() => onCerrar(false)}>
      <div
        className={styles.box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="aviso-sistema-titulo"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="aviso-sistema-titulo" className={styles.title}>
          {aviso.titulo}
        </h2>
        <p className={styles.message}>{aviso.mensaje}</p>
        <div className={styles.actions}>
          {esConfirm ? (
            <button type="button" className={styles.secondary} onClick={() => onCerrar(false)}>
              Cancelar
            </button>
          ) : null}
          <button
            ref={confirmarRef}
            type="button"
            className={peligro ? styles.danger : styles.primary}
            onClick={() => onCerrar(true)}
          >
            {esConfirm ? aviso.confirmarTexto || 'Confirmar' : 'Entendido'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function useAvisoSistema() {
  const [aviso, setAviso] = useState(null);
  const resolverRef = useRef(null);

  const cerrar = useCallback((valor) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setAviso(null);
    if (resolve) resolve(Boolean(valor));
  }, []);

  const abrir = useCallback((parcial) => {
    if (resolverRef.current) resolverRef.current(false);
    return new Promise((resolve) => {
      resolverRef.current = resolve;
      setAviso(parcial);
    });
  }, []);

  const avisar = useCallback(
    (mensaje, opciones = {}) => {
      const opts = typeof opciones === 'string' ? { titulo: opciones } : opciones || {};
      return abrir({
        tipo: 'aviso',
        titulo: opts.titulo || 'Aviso',
        mensaje: String(mensaje || 'Ocurrió un problema.'),
        tono: opts.tono || 'aviso',
      });
    },
    [abrir]
  );

  const confirmar = useCallback(
    (mensaje, opciones = {}) => {
      const opts = typeof opciones === 'string' ? { titulo: opciones } : opciones || {};
      return abrir({
        tipo: 'confirmar',
        titulo: opts.titulo || 'Confirmar',
        mensaje: String(mensaje || ''),
        confirmarTexto: opts.confirmarTexto || 'Confirmar',
        tono: opts.tono || 'aviso',
      });
    },
    [abrir]
  );

  const avisoModal = aviso ? <AvisoSistemaModal aviso={aviso} onCerrar={cerrar} /> : null;

  return { avisar, confirmar, avisoModal };
}
