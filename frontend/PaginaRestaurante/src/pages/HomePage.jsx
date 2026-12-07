import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import '../assets/css/homepage-scoped.css';
import PublicNav from '../components/PublicNav';
import { PLACEHOLDERS, APP_TEXT, getPlaceholder } from '../config/constants';
import logoIkigai from '../assets/img/logo-ikigai.png';
import logoIkigaiDark from '../assets/img/logo-ikigai-dark.png';
import { fetchProductosRandom } from '../services/productos';
import { apiClient } from '../services/apiClient';

function imagenProductoUrl(item) {
  if (item?.imagen_url) return item.imagen_url;
  if (item?.imagen) return `${apiClient.resolveApiBase()}/producto_imagen.php?id=${item.id_producto}`;
  return getPlaceholder('PRODUCT', 'MEDIUM');
}

const HomePage = () => {
  const [isScrolled, setIsScrolled] = useState(false);
  const [destacados, setDestacados] = useState([]);
  const [destacadosLoading, setDestacadosLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    const header = document.getElementById('main-header');
    const heroSection = document.querySelector('.hero');

    const handleScroll = () => {
      if (!heroSection) return;
      
      const heroBottom = heroSection.offsetTop + heroSection.offsetHeight;
      const scrollPosition = window.pageYOffset || document.documentElement.scrollTop;

      if (scrollPosition >= heroBottom) {
        setIsScrolled(true);
        if (header) header.classList.add('scrolled');
      } else {
        setIsScrolled(false);
        if (header) header.classList.remove('scrolled');
      }
    };

    window.addEventListener('scroll', handleScroll);
    handleScroll(); // Verificar posición inicial

    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setDestacadosLoading(true);
        const prods = await fetchProductosRandom(3);
        if (!cancelled) setDestacados(prods);
      } catch {
        if (!cancelled) setDestacados([]);
      } finally {
        if (!cancelled) setDestacadosLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="homepage-wrapper">
      {/* Encabezado y Navegación */}
      <PublicNav />

      {/* Sección Hero */}
      <section className="hero">
        <h1 className="hero-title animate__animated animate__fadeInUp">
          <img className="hero-title-logo" src={logoIkigai} alt="" aria-hidden="true" />
          <span className="hero-title-text">{APP_TEXT.BRAND_NAME}</span>
        </h1>
      </section>

      {/* Sección de Presentación */}
      <section className="presentacion">
        <div>
          <h2>Presentación</h2>
          <p>
            En Japón, ikigai significa “la razón de ser”, aquello que nos impulsa a levantarnos cada día con propósito y pasión.
          </p>
          <p>
            Así nació Ikigai Sushi: una familia unida por el deseo de ofrecer experiencias auténticas, donde cada sabor refleja dedicación, armonía y el arte de disfrutar la vida.
          </p>
          <p className="presentacion-lema">“Ikigai Sushi: la razón de ser en cada bocado.”</p>
        </div>
        <div>
          <img src={logoIkigaiDark} alt={`${APP_TEXT.BRAND_NAME} — identidad visual`} />
        </div>
      </section>

      {/* Sección de Principales Comidas */}
      <section className="principales-comidas">
        <h2>Principales comidas</h2>
        <div className="comidas-grid">
          {destacadosLoading ? (
            <p style={{ gridColumn: '1 / -1', textAlign: 'center', color: '#7a4a16' }}>
              Cargando platillos destacados…
            </p>
          ) : destacados.length === 0 ? (
            [0, 1, 2].map((i) => (
              <article key={`ph-${i}`}>
                <img src={PLACEHOLDERS.PRODUCT.MEDIUM} alt="" />
                <h3>Menú en línea</h3>
                <p>Consulta el menú completo para ver platillos y precios.</p>
              </article>
            ))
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

      {/* Sección de Información del Negocio */}
      <section className="informacion-negocio" id="contacto">
        <div className="horarios-visitanos">
          <div className="horarios-container">
            <h2>Horarios de atención</h2>
            <div className="horarios-lista">
              <div className="horario-item">
                <span className="dia">LUNES</span>
                <span className="horas">CERRADO</span>
              </div>
              <div className="horario-item">
                <span className="dia">MARTES</span>
                <span className="horas">12:00 p.m. a 7:00 p.m.</span>
              </div>
              <div className="horario-item">
                <span className="dia">MIÉRCOLES</span>
                <span className="horas">12:00 p.m. a 7:00 p.m.</span>
              </div>
              <div className="horario-item">
                <span className="dia">JUEVES</span>
                <span className="horas">12:00 p.m. a 7:00 p.m.</span>
              </div>
              <div className="horario-item">
                <span className="dia">VIERNES</span>
                <span className="horas">12:00 p.m. a 7:00 p.m.</span>
              </div>
              <div className="horario-item">
                <span className="dia">SÁBADO</span>
                <span className="horas">12:00 p.m. a 7:00 p.m.</span>
              </div>
              <div className="horario-item">
                <span className="dia">DOMINGO</span>
                <span className="horas">12:00 p.m. a 7:00 p.m.</span>
              </div>
            </div>
          </div>
          <div className="imagen-container">
            <img src={logoIkigai} alt={`${APP_TEXT.BRAND_NAME} — ubicación y horario`} />
          </div>
          <div className="visitanos-container">
            <div className="visitanos-section">
              <h2>¡Visítanos!</h2>
              <p className="addressLine">Querétaro 10138</p>
              <p className="addressLine">Popular Emiliano Zapata</p>
              <p className="addressLine">72470 Heroica Puebla de Zaragoza, Pue.</p>
            </div>
            <a
              className="ctaMap"
              href="https://www.google.com/maps/dir/18.9976336,-98.2345491/Ikigai+sushi,+Quer%C3%A9taro+10138,+Popular+Emiliano+Zapata,+72470+Heroica+Puebla+de+Zaragoza,+Pue./@18.9975724,-98.2370897,17z/data=!3m1!4b1!4m9!4m8!1m1!4e1!1m5!1m1!1s0x85cfb9c0fe3dd103:0x507c3a77c91bf5b7!2m2!1d-98.234477!2d18.9975112?entry=ttu&g_ep=EgoyMDI2MDMzMS4wIKXMDSoASAFQAw%3D%3D"
              target="_blank"
              rel="noreferrer"
            >
              Cómo llegar
            </a>
            <div className="mapFrameWrap" aria-label="Mapa de ubicación">
              <iframe
                className="mapFrame"
                title="Ikigai Sushi - Ubicación"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                src="https://www.google.com/maps?q=Ikigai%20sushi,%20Quer%C3%A9taro%2010138,%20Popular%20Emiliano%20Zapata,%2072470%20Heroica%20Puebla%20de%20Zaragoza,%20Pue.&output=embed"
              />
            </div>
          </div>
        </div>
      </section>

    </div>
  );
};

export default HomePage;

