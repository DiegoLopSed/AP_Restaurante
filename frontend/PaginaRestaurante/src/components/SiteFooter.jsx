import { APP_TEXT } from '../config/constants';
import '../assets/css/site-footer.css';

export default function SiteFooter() {
  return (
    <footer className="siteFooter" role="contentinfo">
      <div className="siteFooterInner">
        <small className="siteFooterText">
          © {new Date().getFullYear()} {APP_TEXT.BRAND_NAME}. Derechos reservados. Desarrollado por{' '}
          <span className="siteFooterDev">Team DiegoDevelop</span>.
        </small>
      </div>
    </footer>
  );
}

