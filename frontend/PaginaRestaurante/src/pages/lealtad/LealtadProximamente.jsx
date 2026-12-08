import { Link } from 'react-router-dom';
import PublicNav from '../../components/PublicNav';
import logoIkigai from '../../assets/img/logo-ikigai-dark.png';
import styles from '../../assets/css/Lealtad.module.css';

/** Pantalla informativa del programa de lealtad (landing sin backend). */
export default function LealtadProximamente() {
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
              El programa de lealtad todavía no está disponible. Mientras tanto puedes consultar el menú o escribirnos por WhatsApp.
            </p>
            <p className={styles.hint}>
              Visítanos o pide desde Contacto cuando quieras ordenar.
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
