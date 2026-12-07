import { Link, Navigate } from 'react-router-dom';
import PublicNav from '../../components/PublicNav';
import logoIkigai from '../../assets/img/logo-ikigai-dark.png';
import { useAuth } from '../../contexts/AuthContext';
import styles from '../../assets/css/Lealtad.module.css';

/** Pantalla temporal mientras se define la regla de negocio del programa. */
export default function LealtadProximamente() {
  const { isAuthenticated, usuario } = useAuth();

  if (isAuthenticated) {
    if (usuario?.tipo === 'cliente') {
      return <Navigate to="/clients/dashboard" replace />;
    }
    const pos = (usuario?.posicion || '').toLowerCase();
    const path = pos.includes('gerente') || pos.includes('admin') ? '/manager/dashboard' : '/user/dashboard';
    return <Navigate to={path} replace />;
  }

  return (
    <>
      <PublicNav />
      <main className={styles.page}>
        <div className={styles.shell}>
          <aside className={styles.aside}>
            <img className={styles.logo} src={logoIkigai} alt="" />
            <p className={styles.kicker}>Coming soon</p>
            <h1 className={styles.title}>Programa de Lealtad</h1>
            <p className={styles.lead}>
              Estamos definiendo cómo funcionarán los puntos y los beneficios. Muy pronto podrás registrarte.
            </p>
          </aside>

          <section className={styles.card} aria-labelledby="lealtad-proximamente-titulo">
            <h2 id="lealtad-proximamente-titulo" className={styles.cardTitle}>
              Próximamente
            </h2>
            <p className={styles.subtitle}>
              El programa de lealtad todavía no está disponible. El registro y el inicio de sesión de clientes frecuentes vuelven cuando quede lista la regla de negocio.
            </p>
            <p className={styles.hint}>
              Mientras tanto puedes ver el menú o escribirnos por WhatsApp desde Contacto.
            </p>
            <Link to="/" className={styles.button} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>
              Volver al inicio
            </Link>
          </section>
        </div>
      </main>
    </>
  );
}
