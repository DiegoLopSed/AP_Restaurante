import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import '../assets/css/homepage.css';
import logoIkigai from '../assets/img/logo-ikigai.png';

const WHATSAPP_CONTACTO = '522221627568';

function saludoPorHora() {
  const hora = Number(
    new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      hourCycle: 'h23',
      timeZone: 'America/Mexico_City',
    }).format(new Date())
  );
  if (hora < 12) return 'buenos días';
  if (hora < 19) return 'buenas tardes';
  return 'buenas noches';
}

function urlWhatsAppContacto() {
  const texto = `Hola, ${saludoPorHora()}. ¿Tienen servicio disponible el día de hoy?`;
  return `https://wa.me/${WHATSAPP_CONTACTO}?text=${encodeURIComponent(texto)}`;
}

export function urlWhatsAppPedido() {
  const texto = `Hola, ${saludoPorHora()}. ¿Tienen servicio disponible el día de hoy?`;
  return `https://wa.me/${WHATSAPP_CONTACTO}?text=${encodeURIComponent(texto)}`;
}

const PublicNav = () => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const toggleMenu = () => {
    const next = !isMenuOpen;
    setIsMenuOpen(next);
    document.body.style.overflow = next ? 'hidden' : '';
  };

  const closeMenu = () => {
    setIsMenuOpen(false);
    document.body.style.overflow = '';
  };

  useEffect(() => {
    if (!isMenuOpen) return undefined;
    const cerrarConEscape = (event) => {
      if (event.key === 'Escape') closeMenu();
    };
    document.addEventListener('keydown', cerrarConEscape);
    return () => document.removeEventListener('keydown', cerrarConEscape);
  }, [isMenuOpen]);

  useEffect(() => () => {
    document.body.style.overflow = '';
  }, []);

  const handleNavClick = () => {
    if (window.innerWidth <= 768) {
      closeMenu();
    }
  };

  return (
    <header id="main-header" className="scrolled">
      <nav>
        <div className="logo">
          <Link to="/" onClick={handleNavClick} aria-label="Inicio">
            <img src={logoIkigai} alt="Ikigai Sushi" />
          </Link>
        </div>
        <button
          className={`menu-toggle ${isMenuOpen ? 'active' : ''}`}
          id="menu-toggle"
          type="button"
          aria-label={isMenuOpen ? 'Cerrar menú' : 'Abrir menú'}
          aria-expanded={isMenuOpen}
          aria-controls="nav-menu"
          onClick={toggleMenu}
        >
          <span></span>
          <span></span>
          <span></span>
        </button>
        <ul id="nav-menu" className={isMenuOpen ? 'active' : ''}>
          <li>
            <Link to="/menu" onClick={handleNavClick}>
              Menú
            </Link>
          </li>
          <li>
            <Link to="/lealtad" onClick={handleNavClick} title="Programa de lealtad, próximamente">
              Lealtad
            </Link>
          </li>
          <li>
            <a
              href={urlWhatsAppContacto()}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleNavClick}
              title="Escríbenos por WhatsApp"
            >
              Contacto
            </a>
          </li>
          <li>
            <Link to="/login" onClick={handleNavClick} title="Acceso para colaboradores">
              Colaboradores
            </Link>
          </li>
        </ul>
      </nav>
      <div
        className={`menu-overlay ${isMenuOpen ? 'active' : ''}`}
        id="menu-overlay"
        onClick={closeMenu}
      ></div>
    </header>
  );
};

export default PublicNav;


