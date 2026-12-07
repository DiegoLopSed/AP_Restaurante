import { useState } from 'react';
import { useNavigate, Navigate, Link } from 'react-router-dom';
import { EyeIcon, EyeSlashIcon } from '@heroicons/react/24/outline';
import PublicNav from '../../components/PublicNav';
import logoIkigai from '../../assets/img/logo-ikigai-dark.png';
import styles from '../../assets/css/Login.module.css';
import { useAuth } from '../../contexts/AuthContext';

function getColaboradorRedirectPath(usuario) {
  const pos = (usuario?.posicion || '').toLowerCase();
  if (pos.includes('gerente') || pos.includes('admin')) return '/manager/dashboard';
  return '/user/dashboard';
}

export default function Login() {
  const navigate = useNavigate();
  const { isAuthenticated, usuario, login } = useAuth();

  const [correo, setCorreo] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [verContrasena, setVerContrasena] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (isAuthenticated) {
    if (usuario?.tipo === 'cliente') {
      return <Navigate to="/clients/dashboard" replace />;
    }
    return <Navigate to={getColaboradorRedirectPath(usuario)} replace />;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!correo.trim() || !contrasena) {
      setError('Correo y contraseña son requeridos');
      return;
    }

    setLoading(true);
    try {
      const { usuario: u } = await login({ correo: correo.trim(), contrasena });
      navigate(getColaboradorRedirectPath(u), { replace: true });
    } catch (err) {
      setError(err?.message || 'No se pudo iniciar sesión');
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <PublicNav />
      <div className={styles.page}>
        <div className={styles.shell}>
          <aside className={styles.aside}>
            <img className={styles.logo} src={logoIkigai} alt="" />
            <p className={styles.kicker}>Colaboradores</p>
            <h1 className={styles.title}>Sistema de Gestión</h1>
            <p className={styles.lead}>
              Entra con tu correo de trabajo para tomar pedidos, consultar reportes o administrar el restaurante.
            </p>
          </aside>

          <section className={styles.card} aria-labelledby="login-titulo">
            <h2 id="login-titulo" className={styles.cardTitle}>Iniciar sesión</h2>
            <p className={styles.subtitle}>Usa el correo y la contraseña de tu cuenta de colaborador.</p>

            {error && (
              <div className={styles.error} role="alert">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className={styles.form}>
              <label className={styles.label} htmlFor="login-correo">
                Correo
                <input
                  id="login-correo"
                  className={styles.input}
                  type="email"
                  value={correo}
                  onChange={(e) => setCorreo(e.target.value)}
                  placeholder="correo@dominio.com"
                  autoComplete="email"
                  inputMode="email"
                  disabled={loading}
                  required
                />
              </label>

              <div className={styles.label}>
                <label htmlFor="login-contrasena">Contraseña</label>
                <div className={styles.passwordField}>
                  <input
                    id="login-contrasena"
                    className={styles.input}
                    type={verContrasena ? 'text' : 'password'}
                    value={contrasena}
                    onChange={(e) => setContrasena(e.target.value)}
                    placeholder="Tu contraseña"
                    autoComplete="current-password"
                    disabled={loading}
                    required
                  />
                  <button
                    type="button"
                    className={styles.toggle}
                    onClick={() => setVerContrasena((prev) => !prev)}
                    aria-label={verContrasena ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    aria-pressed={verContrasena}
                  >
                    {verContrasena ? <EyeSlashIcon /> : <EyeIcon />}
                  </button>
                </div>
              </div>

              <button className={styles.button} type="submit" disabled={loading}>
                {loading ? 'Ingresando…' : 'Ingresar'}
              </button>
            </form>

            <p className={styles.footer}>
              ¿Eres cliente frecuente?{' '}
              <Link to="/lealtad" className={styles.link}>
                Entra al programa de lealtad
              </Link>
            </p>
          </section>
        </div>
      </div>
    </>
  );
}


