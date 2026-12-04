import { useAuth } from "../app/providers";
import { usePageTitle } from "../hooks/usePageTitle";
import { AuthView } from "../views/AuthView";

export function LoginPage() {
  const { login } = useAuth();
  usePageTitle("Entrar");
  return <AuthView initialTab="login" onLogin={login} />;
}

export function SignupPage() {
  const { login } = useAuth();
  usePageTitle("Criar conta");
  return <AuthView initialTab="cadastro" onLogin={login} />;
}
