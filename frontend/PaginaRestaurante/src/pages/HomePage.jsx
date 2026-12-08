import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import '../assets/css/homepage-scoped.css';
import PublicNav from '../components/PublicNav';
import { APP_TEXT, getPlaceholder } from '../config/constants';
import logoIkigai from '../assets/img/logo-ikigai.png';
import logoIkigaiDark from '../assets/img/logo-ikigai-dark.png';
import { useContent } from '../contexts/ContentContext';

function imagenProductoUrl(item) {
  if (item?.imagen_url) return item.imagen_url;
  return getPlaceholder('PRODUCT', 'MEDIUM');
}

const HomePage = () => {
  const navigate = useNavigate();
  const { content, loading, error } = useContent();
  const restaurant = content?.restaurant;
  const destacados = content?.getProductosDestacados?.(3) || [];

  useEffect(() => {
    const header = document.getElementById('main-header');
    const heroSection = document.querySelector('.hero');

    const handleScroll = () => {
      if (!heroSection) return;

      const heroBottom = heroSection.offsetTop + heroSection.offsetHeight;
      const scrollPosition = window.pageYOffset || document.documentElement.scrollTop;

      if (scrollPosition >= heroBottom) {
        if (header) header.classList.add('scrolled');
      } else if (header) {
        header.classList.remove('scrolled');
      }
    };

    window.addEventListener('scroll', handleScroll);
    handleScroll();

    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  return (
    <div className="homepage-wrapper">
      <PublicNav />

      <section className="hero">
        <h1 className="hero-title animate__animated animate__fadeInUp">
          <img className="hero-title-logo" src={logoIkigai} alt="" aria-hidden="true" />
          <span className="hero-title-text">{restaurant?.name || APP_TEXT.BRAND_NAME}</span>
        </h1>
      </section>

      <section className="presentacion">
        <div>
          <h2>Presentación</h2>
          {(restaurant?.presentation || []).map((parrafo) => (
            <p key={parrafo}>{parrafo}</p>
          ))}
          {restaurant?.motto ? <p className="presentacion-lema">{restaurant.motto}</p> : null}
        </div>
        <div>
          <img src={logoIkigaiDark} alt={`${APP_TEXT.BRAND_NAME} — identidad visual`} />
        </div>
      </section>

      <section className="principales-comidas">
        <h2>Principales comidas</h2>
        <div className="comidas-grid">
          {loading ? (
            <p style={{ gridColumn: '1 / -1', textAlign: 'center', color: '#7a4a16' }}>
              Cargando platillos destacados…
            </p>
          ) : error ? (
            <p style={{ gridColumn: '1 / -1', textAlign: 'center', color: '#7a4a16' }}>{error}</p>
          ) : (
            destacados.map((p) => (
              <article key={p.id_producto}>
                <img src={imagenProductoUrl(p)} alt={p.nombre || 'Producto'} />
                <h3>{p.nombre}</h3>
                <p>
                  {p.descripcion && String(p.descripcion).trim() !== ''
                    ? p.descripcion
                    : p.categoria_nombre
                      ? `Categoría: ${p.categoria_nombre}`
                      : `Desde $${Number(p.precio || 0).toFixed(2)}`}
                </p>
              </article>
            ))
          )}
        </div>
        <button type="button" onClick={() => navigate('/menu')}>¡Conoce todo el menú!</button>
      </section>

      <section className="informacion-negocio" id="contacto">
        <div className="horarios-visitanos">
          <div className="horarios-container">
            <h2>Horarios de atención</h2>
            <div className="horarios-lista">
              {(restaurant?.hours || []).map((item) => (
                <div className="horario-item" key={item.day}>
                  <span className="dia">{item.day}</span>
                  <span className="horas">{item.hours}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="imagen-container">
            <img src={logoIkigai} alt={`${APP_TEXT.BRAND_NAME} — ubicación y horario`} />
          </div>
          <div className="visitanos-container">
            <div className="visitanos-section">
              <h2>¡Visítanos!</h2>
              {(restaurant?.address || []).map((line) => (
                <p className="addressLine" key={line}>{line}</p>
              ))}
            </div>
            {restaurant?.mapsUrl ? (
              <a
                className="ctaMap"
                href={restaurant.mapsUrl}
                target="_blank"
                rel="noreferrer"
              >
                Cómo llegar
              </a>
            ) : null}
            {restaurant?.mapsEmbed ? (
              <div className="mapFrameWrap" aria-label="Mapa de ubicación">
                <iframe
                  className="mapFrame"
                  title="Ikigai Sushi - Ubicación"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  src={restaurant.mapsEmbed}
                />
              </div>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
};

export default HomePage;
