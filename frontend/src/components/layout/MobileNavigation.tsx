import { LogOut, MoreHorizontal, Plus, X } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";

import { useAuth } from "../../app/providers";
import { mobileMoreFinanceNavigation, mobileMoreSettingsNavigation, mobileNavigation, visibleItems } from "./navigation";
import { useLumiAvailability } from "../assistant/useLumiAvailability";

const QuickAddModal = lazy(() => import("../finance/QuickAddModal").then((module) => ({ default: module.QuickAddModal })));

function matchesLocation(path: string, pathname: string, hash: string) {
  const [basePath, anchor] = path.split("#");
  const matchesPath = pathname === basePath || pathname.startsWith(`${basePath}/`);
  return matchesPath && (!anchor || hash === `#${anchor}`);
}

export function MobileNavigation() {
  const { logout, user } = useAuth();
  const location = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const lumi = useLumiAvailability();
  const financeItems = visibleItems(mobileMoreFinanceNavigation, lumi.status === "enabled");
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLElement>(null);
  const moreIsActive = [...financeItems, ...mobileMoreSettingsNavigation]
    .some((item) => matchesLocation(item.path, location.pathname, location.hash));

  useEffect(() => {
    setMoreOpen(false);
  }, [location.pathname, location.hash]);

  useEffect(() => {
    if (!moreOpen) return;

    closeButtonRef.current?.focus();
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMoreOpen(false);
        requestAnimationFrame(() => moreButtonRef.current?.focus());
        return;
      }
      // Keep keyboard focus inside the open sheet.
      if (event.key !== "Tab" || !sheetRef.current) return;
      const focusable = Array.from(sheetRef.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled])"));
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", closeOnEscape);
    document.body.classList.add("mobile-menu-open");
    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.body.classList.remove("mobile-menu-open");
    };
  }, [moreOpen]);

  return (
    <>
      {moreOpen ? (
        <>
          <button aria-label="Fechar menu Mais" className="mobile-more-backdrop" onClick={() => setMoreOpen(false)} type="button" />
          <section aria-labelledby="mobile-more-title" aria-modal="true" className="mobile-more-sheet" ref={sheetRef} role="dialog">
            <header className="mobile-more-header">
              <h2 id="mobile-more-title">Mais</h2>
              <button aria-label="Fechar menu Mais" className="icon-button" onClick={() => setMoreOpen(false)} ref={closeButtonRef} type="button">
                <X aria-hidden="true" size={20} />
              </button>
            </header>

            <nav aria-label="Finanças" className="mobile-more-group">
              <span className="navigation-label">Finanças</span>
              {financeItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink className={`mobile-more-link${matchesLocation(item.path, location.pathname, location.hash) ? " is-active" : ""}`} key={item.path} onClick={() => setMoreOpen(false)} to={item.path}>
                    <Icon aria-hidden="true" size={20} />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>

            <nav aria-label="Configurações" className="mobile-more-group">
              <span className="navigation-label">Configurações</span>
              {mobileMoreSettingsNavigation.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink className={`mobile-more-link${matchesLocation(item.path, location.pathname, location.hash) ? " is-active" : ""}`} key={item.path} onClick={() => setMoreOpen(false)} to={item.path}>
                    <Icon aria-hidden="true" size={20} />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>

            <section aria-label="Conta" className="mobile-account-section">
              <span className="navigation-label">Conta</span>
              <div className="mobile-account-user">
                <span aria-hidden="true" className="user-avatar">
                  {user?.usuario.slice(0, 1).toUpperCase()}
                </span>
                <span className="user-details">
                  <strong>{user?.usuario}</strong>
                  <small>{user?.email}</small>
                </span>
              </div>
              <button className="mobile-logout-button" onClick={logout} type="button">
                <LogOut aria-hidden="true" size={19} />
                <span>Sair da conta</span>
              </button>
              <div className="sidebar-legal-links mobile-legal-links">
                <Link onClick={() => setMoreOpen(false)} to="/privacy">Privacidade</Link>
                <Link onClick={() => setMoreOpen(false)} to="/terms">Termos</Link>
              </div>
            </section>
          </section>
        </>
      ) : null}

      <nav aria-label="Navegação mobile" className="mobile-navigation">
        {mobileNavigation.slice(0, 2).map((item) => {
          const Icon = item.icon;
          return (
            <NavLink className={({ isActive }) => `mobile-nav-link${isActive ? " is-active" : ""}`} key={item.path} to={item.path}>
              <Icon aria-hidden="true" size={21} />
              <span>{item.label}</span>
            </NavLink>
          );
        })}

        <span aria-hidden="true" className="mobile-nav-spacer" />
        <button aria-haspopup="dialog" aria-label="Lançamento rápido" className="mobile-add-button" onClick={() => { setMoreOpen(false); setQuickAddOpen(true); }} type="button">
          <Plus aria-hidden="true" size={27} strokeWidth={2.2} />
        </button>

        {mobileNavigation.slice(2).map((item) => {
          const Icon = item.icon;
          return (
            <NavLink className={({ isActive }) => `mobile-nav-link${isActive ? " is-active" : ""}`} key={item.path} to={item.path}>
              <Icon aria-hidden="true" size={21} />
              <span>{item.label}</span>
            </NavLink>
          );
        })}

        <button aria-expanded={moreOpen} aria-haspopup="dialog" className={`mobile-nav-link mobile-nav-more-button${moreIsActive || moreOpen ? " is-active" : ""}`} onClick={() => setMoreOpen((open) => !open)} ref={moreButtonRef} type="button">
          <MoreHorizontal aria-hidden="true" size={21} />
          <span>Mais</span>
        </button>
      </nav>
      {quickAddOpen ? <Suspense fallback={null}><QuickAddModal onClose={() => setQuickAddOpen(false)} /></Suspense> : null}
    </>
  );
}
