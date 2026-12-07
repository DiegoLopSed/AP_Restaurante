import styles from '../../assets/css/ManagerDashboard.module.css';

const UserProfile = () => {
  return (
    <div className={styles.dashboard}>
      <h1 className={styles.greeting}>Mi perfil</h1>

      <section className={styles.additionalInfoCard} aria-label="Estado del perfil">
        <h2 className={styles.additionalInfoTitle}>Estado</h2>
        <div className={styles.additionalInfoList}>
          <div className={styles.additionalInfoItem}>
            <div className={styles.additionalInfoContent}>
              <div className={styles.additionalInfoLabel}>Página de perfil</div>
              <div className={styles.additionalInfoDescription}>
                Para cambiar tu contraseña usa el panel <strong>Contraseña</strong> en el menú lateral. Otros datos de
                perfil estarán disponibles próximamente.
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default UserProfile;
