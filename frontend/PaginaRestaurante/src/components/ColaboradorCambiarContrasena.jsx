import { useState } from 'react';
import styles from '../assets/css/ManagerDashboard.module.css';
import { useAuth } from '../contexts/AuthContext';
import { cambiarContrasenaColaborador } from '../services/auth';

/**
 * Formulario de cambio de contraseña para sesión de colaborador (no clientes frecuentes).
 */
export default function ColaboradorCambiarContrasena() {
  const { usuario } = useAuth();
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useState({ tipo: '', texto: '' });

  if (usuario?.tipo === 'cliente') {
    return null;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMensaje({ tipo: '', texto: '' });

    if (nueva.length < 8) {
      setMensaje({ tipo: 'error', texto: 'La nueva contraseña debe tener al menos 8 caracteres.' });
      return;
    }
    if (nueva !== confirmar) {
      setMensaje({ tipo: 'error', texto: 'La confirmación no coincide con la nueva contraseña.' });
      return;
    }
    if (actual === nueva) {
      setMensaje({ tipo: 'error', texto: 'La nueva contraseña debe ser distinta a la actual.' });
      return;
    }

    setEnviando(true);
    try {
      await cambiarContrasenaColaborador({
        contrasenaActual: actual,
        contrasenaNueva: nueva,
      });
      setActual('');
      setNueva('');
      setConfirmar('');
      setMensaje({ tipo: 'ok', texto: 'Contraseña actualizada correctamente.' });
    } catch (err) {
      setMensaje({ tipo: 'error', texto: err?.message || 'No se pudo cambiar la contraseña.' });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <section className={styles.additionalInfoCard} aria-label="Cambiar contraseña">
      <p
        style={{
          margin: '0 0 var(--spacing-lg) 0',
          fontSize: 'var(--font-size-small)',
          color: 'var(--color-text-light)',
        }}
      >
        Ingresa tu contraseña actual y la nueva contraseña. Tras guardar, sigue usando la misma sesión.
      </p>

      {mensaje.texto && (
        <div
          role={mensaje.tipo === 'error' ? 'alert' : 'status'}
          style={{
            padding: '12px',
            borderRadius: '8px',
            marginBottom: '16px',
            background: mensaje.tipo === 'ok' ? '#dcfce7' : '#fee2e2',
            color: mensaje.tipo === 'ok' ? '#166534' : '#b91c1c',
            fontSize: 'var(--font-size-small)',
          }}
        >
          {mensaje.texto}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '420px' }}>
          <div>
            <label htmlFor="pwd-actual" style={{ display: 'block', marginBottom: '8px', fontWeight: 600 }}>
              Contraseña actual
            </label>
            <input
              id="pwd-actual"
              type="password"
              autoComplete="current-password"
              value={actual}
              onChange={(e) => setActual(e.target.value)}
              required
              style={{
                width: '100%',
                padding: '10px 12px',
                border: '1px solid var(--color-border)',
                borderRadius: '8px',
                fontSize: 'var(--font-size-base)',
              }}
            />
          </div>
          <div>
            <label htmlFor="pwd-nueva" style={{ display: 'block', marginBottom: '8px', fontWeight: 600 }}>
              Nueva contraseña
            </label>
            <input
              id="pwd-nueva"
              type="password"
              autoComplete="new-password"
              value={nueva}
              onChange={(e) => setNueva(e.target.value)}
              required
              minLength={8}
              style={{
                width: '100%',
                padding: '10px 12px',
                border: '1px solid var(--color-border)',
                borderRadius: '8px',
                fontSize: 'var(--font-size-base)',
              }}
            />
          </div>
          <div>
            <label htmlFor="pwd-confirmar" style={{ display: 'block', marginBottom: '8px', fontWeight: 600 }}>
              Confirmar nueva contraseña
            </label>
            <input
              id="pwd-confirmar"
              type="password"
              autoComplete="new-password"
              value={confirmar}
              onChange={(e) => setConfirmar(e.target.value)}
              required
              minLength={8}
              style={{
                width: '100%',
                padding: '10px 12px',
                border: '1px solid var(--color-border)',
                borderRadius: '8px',
                fontSize: 'var(--font-size-base)',
              }}
            />
          </div>
          <div>
            <button
              type="submit"
              disabled={enviando}
              style={{
                padding: '10px 20px',
                border: 'none',
                borderRadius: '8px',
                background: 'var(--color-primary)',
                color: 'white',
                cursor: enviando ? 'wait' : 'pointer',
                fontWeight: 600,
                opacity: enviando ? 0.85 : 1,
              }}
            >
              {enviando ? 'Guardando…' : 'Actualizar contraseña'}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
