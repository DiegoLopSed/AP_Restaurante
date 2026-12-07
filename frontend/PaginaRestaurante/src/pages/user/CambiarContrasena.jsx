import styles from '../../assets/css/ManagerDashboard.module.css';
import ColaboradorCambiarContrasena from '../../components/ColaboradorCambiarContrasena';

/**
 * Panel independiente: cambio de contraseña (colaboradores).
 */
const UserCambiarContrasena = () => {
  return (
    <div className={styles.dashboard}>
      <h1 className={styles.greeting}>Contraseña</h1>
      <ColaboradorCambiarContrasena />
    </div>
  );
};

export default UserCambiarContrasena;
