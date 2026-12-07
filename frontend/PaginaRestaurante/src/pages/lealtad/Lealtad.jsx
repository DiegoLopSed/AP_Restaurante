import { useState } from 'react';
import { useNavigate, Navigate, Link } from 'react-router-dom';
import { EyeIcon, EyeSlashIcon } from '@heroicons/react/24/outline';
import PublicNav from '../../components/PublicNav';
import logoIkigai from '../../assets/img/logo-ikigai-dark.png';
import { useAuth } from '../../contexts/AuthContext';
import styles from '../../assets/css/Lealtad.module.css';

export default function Lealtad() {
  const navigate = useNavigate();
  const { isAuthenticated, usuario, loginCliente, registroCliente } = useAuth();
  const [tab, setTab] = useState('login'); // 'login' | 'registro'
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [registroExito, setRegistroExito] = useState('');

  // Form: login
  const [correoOTelefono, setCorreoOTelefono] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [verContrasena, setVerContrasena] = useState(false);

  // Form: registro
  const [nombre, setNombre] = useState('');
  const [correo, setCorreo] = useState('');
  const [telefono, setTelefono] = useState('');
  const [direccionEntrega, setDireccionEntrega] = useState('');
  const [contrasenaRegistro, setContrasenaRegistro] = useState('');
  const [confirmarContrasena, setConfirmarContrasena] = useState('');
  const [verContrasenaRegistro, setVerContrasenaRegistro] = useState(false);

  if (isAuthenticated) {
    if (usuario?.tipo === 'cliente') {
      return <Navigate to="/clients/dashboard" replace />;
    }
    const pos = (usuario?.posicion || '').toLowerCase();
    const path = pos.includes('gerente') || pos.includes('admin') ? '/manager/dashboard' : '/user/dashboard';
    return <Navigate to={path} replace />;
  }

  async function handleLogin(e) {
    e.preventDefault();
    setError('');

    if (!correoOTelefono.trim() || !contrasena) {
      setError('Ingresa tu correo o teléfono y contraseña');
      return;
    }

    setLoading(true);
    try {
      await loginCliente({ correoOTelefono: correoOTelefono.trim(), contrasena });
      navigate('/clients/dashboard', { replace: true });
    } catch (err) {
      setError(err?.message || 'No se pudo iniciar sesión');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegistro(e) {
    e.preventDefault();
    setError('');
    setRegistroExito('');

    if (!nombre.trim() || !correo.trim() || !telefono.trim() || !direccionEntrega.trim() || !contrasenaRegistro || !confirmarContrasena) {
      setError('Todos los campos son obligatorios');
      return;
    }

    if (contrasenaRegistro !== confirmarContrasena) {
      setError('Las contraseñas no coinciden');
      return;
    }

    if (contrasenaRegistro.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres');
      return;
    }

    setLoading(true);
    try {
      const data = await registroCliente({
        nombre: nombre.trim(),
        correo: correo.trim(),
        telefono: telefono.replace(/\D/g, ''),
        direccionEntrega: direccionEntrega.trim(),
        contrasena: contrasenaRegistro,
      });
      setRegistroExito(data?.message || 'Registro exitoso. Ahora puedes iniciar sesión.');
      setTab('login');
      setNombre('');
      setCorreo('');
      setTelefono('');
      setDireccionEntrega('');
      setContrasenaRegistro('');
      setConfirmarContrasena('');
    } catch (err) {
      setError(err?.message || 'No se pudo completar el registro');
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <PublicNav />
      <main className={styles.page}>
        <div className={styles.shell}>
          <aside className={styles.aside}>
            <img className={styles.logo} src={logoIkigai} alt="" />
            <p className={styles.kicker}>Clientes frecuentes</p>
            <h1 className={styles.title}>Programa de Lealtad</h1>
            <p className={styles.lead}>
              Crea tu cuenta para acumular puntos en cada pedido y guardar tu dirección de entrega.
            </p>
          </aside>

          <section className={styles.card} aria-labelledby="lealtad-titulo">
            <h2 id="lealtad-titulo" className={styles.cardTitle}>
              {tab === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}
            </h2>
            <p className={styles.subtitle}>
              {tab === 'login'
                ? 'Entra con tu correo o teléfono y tu contraseña.'
                : 'Completa tus datos. Todos los campos son necesarios para entregar tus pedidos.'}
            </p>

            <div className={styles.tabs} role="tablist" aria-label="Acceso de clientes">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'login'}
                className={`${styles.tab} ${tab === 'login' ? styles.tabActive : ''}`}
                onClick={() => { setTab('login'); setError(''); setRegistroExito(''); }}
              >
                Iniciar sesión
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'registro'}
                className={`${styles.tab} ${tab === 'registro' ? styles.tabActive : ''}`}
                onClick={() => { setTab('registro'); setError(''); setRegistroExito(''); }}
              >
                Registrarse
              </button>
            </div>

            {registroExito && (
              <div className={styles.success} role="status">
                {registroExito}
              </div>
            )}

            {error && (
              <div className={styles.error} role="alert">
                {error}
              </div>
            )}

            {tab === 'login' ? (
              <form onSubmit={handleLogin} className={styles.form}>
                <label className={styles.label} htmlFor="lealtad-usuario">
                  Correo o teléfono
                  <input
                    id="lealtad-usuario"
                    className={styles.input}
                    type="text"
                    value={correoOTelefono}
                    onChange={(e) => setCorreoOTelefono(e.target.value)}
                    placeholder="ejemplo@correo.com o 2211234567"
                    autoComplete="username"
                    disabled={loading}
                    required
                  />
                </label>

                <div className={styles.label}>
                  <label htmlFor="lealtad-contrasena">Contraseña</label>
                  <div className={styles.passwordField}>
                    <input
                      id="lealtad-contrasena"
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
            ) : (
              <form onSubmit={handleRegistro} className={styles.form}>
                <fieldset className={styles.group}>
                  <legend>Datos de contacto</legend>
                  <label className={styles.label} htmlFor="reg-nombre">
                    Nombre completo
                    <input
                      id="reg-nombre"
                      className={styles.input}
                      type="text"
                      value={nombre}
                      onChange={(e) => setNombre(e.target.value)}
                      placeholder="Nombre y apellidos"
                      autoComplete="name"
                      disabled={loading}
                      required
                    />
                  </label>

                  <div className={styles.row}>
                    <label className={styles.label} htmlFor="reg-correo">
                      Correo electrónico
                      <input
                        id="reg-correo"
                        className={styles.input}
                        type="email"
                        value={correo}
                        onChange={(e) => setCorreo(e.target.value)}
                        placeholder="correo@ejemplo.com"
                        autoComplete="email"
                        inputMode="email"
                        disabled={loading}
                        required
                      />
                    </label>

                    <label className={styles.label} htmlFor="reg-telefono">
                      Teléfono
                      <input
                        id="reg-telefono"
                        className={styles.input}
                        type="tel"
                        value={telefono}
                        onChange={(e) => setTelefono(e.target.value)}
                        placeholder="10 dígitos"
                        autoComplete="tel"
                        inputMode="tel"
                        disabled={loading}
                        required
                      />
                    </label>
                  </div>
                </fieldset>

                <fieldset className={styles.group}>
                  <legend>Entrega</legend>
                  <label className={styles.label} htmlFor="reg-direccion">
                    Dirección de entrega
                    <textarea
                      id="reg-direccion"
                      className={styles.textarea}
                      value={direccionEntrega}
                      onChange={(e) => setDireccionEntrega(e.target.value)}
                      placeholder="Calle, número, colonia y ciudad"
                      rows={3}
                      autoComplete="street-address"
                      disabled={loading}
                      required
                    />
                  </label>
                  <p className={styles.hint}>La usaremos como dirección habitual de tus pedidos.</p>
                </fieldset>

                <fieldset className={styles.group}>
                  <legend>Acceso</legend>
                  <div className={styles.label}>
                    <label htmlFor="reg-contrasena">Contraseña</label>
                    <div className={styles.passwordField}>
                      <input
                        id="reg-contrasena"
                        className={styles.input}
                        type={verContrasenaRegistro ? 'text' : 'password'}
                        value={contrasenaRegistro}
                        onChange={(e) => setContrasenaRegistro(e.target.value)}
                        placeholder="Mínimo 8 caracteres"
                        autoComplete="new-password"
                        disabled={loading}
                        required
                        minLength={8}
                        aria-describedby="reg-contrasena-ayuda"
                      />
                      <button
                        type="button"
                        className={styles.toggle}
                        onClick={() => setVerContrasenaRegistro((prev) => !prev)}
                        aria-label={verContrasenaRegistro ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                        aria-pressed={verContrasenaRegistro}
                      >
                        {verContrasenaRegistro ? <EyeSlashIcon /> : <EyeIcon />}
                      </button>
                    </div>
                  </div>
                  <p id="reg-contrasena-ayuda" className={styles.hint}>
                    {contrasenaRegistro.length > 0 && contrasenaRegistro.length < 8
                      ? `Faltan ${8 - contrasenaRegistro.length} caracteres.`
                      : 'Usa al menos 8 caracteres.'}
                  </p>

                  <label className={styles.label} htmlFor="reg-confirmar">
                    Confirmar contraseña
                    <input
                      id="reg-confirmar"
                      className={styles.input}
                      type={verContrasenaRegistro ? 'text' : 'password'}
                      value={confirmarContrasena}
                      onChange={(e) => setConfirmarContrasena(e.target.value)}
                      placeholder="Repite tu contraseña"
                      autoComplete="new-password"
                      disabled={loading}
                      required
                      aria-invalid={
                        confirmarContrasena.length > 0 && confirmarContrasena !== contrasenaRegistro
                      }
                    />
                  </label>
                  {confirmarContrasena.length > 0 && confirmarContrasena !== contrasenaRegistro && (
                    <p className={styles.hintError}>Las contraseñas no coinciden.</p>
                  )}
                </fieldset>

                <button className={styles.button} type="submit" disabled={loading}>
                  {loading ? 'Registrando…' : 'Crear cuenta'}
                </button>
              </form>
            )}

            <p className={styles.footer}>
              ¿Eres colaborador?{' '}
              <Link to="/login" className={styles.link}>
                Accede al sistema de gestión
              </Link>
            </p>
          </section>
        </div>
      </main>
    </>
  );
}
