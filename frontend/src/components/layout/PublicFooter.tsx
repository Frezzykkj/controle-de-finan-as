import { Link } from "react-router-dom";

/** Footer of the public pages: legal links, contact and the running version. */
export function PublicFooter() {
  return (
    <footer className="public-footer">
      <span>© {new Date().getFullYear()} Nivra · versão {__APP_VERSION__}</span>
      <nav aria-label="Links institucionais">
        <Link to="/terms">Termos de Uso</Link>
        <Link to="/privacy">Privacidade</Link>
        <Link to="/contact">Contato</Link>
      </nav>
    </footer>
  );
}
