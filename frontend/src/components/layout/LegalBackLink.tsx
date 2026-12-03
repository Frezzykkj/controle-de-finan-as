import { Link, useNavigate } from "react-router-dom";

import { useAuth } from "../../app/providers";

/**
 * "Voltar" for the public legal pages: returns to where the person came from
 * (sidebar, sign-up form…); on a direct visit, to the app or the sign-in page.
 */
export function LegalBackLink() {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const fallback = isAuthenticated ? "/dashboard" : "/login";
  // React Router stores the in-app history position in history.state.idx.
  const canGoBack = typeof window !== "undefined" && Number(window.history.state?.idx) > 0;

  return (
    <Link
      className="auth-back-link"
      onClick={(event) => {
        if (!canGoBack) return;
        event.preventDefault();
        navigate(-1);
      }}
      to={fallback}
    >
      ← Voltar {isAuthenticated ? "para a Nivra" : "para entrar"}
    </Link>
  );
}
