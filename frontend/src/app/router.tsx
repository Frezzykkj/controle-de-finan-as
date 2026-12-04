import { Navigate, RouterProvider, createBrowserRouter } from "react-router-dom";
import { Suspense, lazy, type ComponentType, type ReactNode } from "react";

import { RouteErrorPage } from "../components/errors/RouteErrorPage";
import { AppLayout } from "../components/layout/AppLayout";
import { RouteLoading } from "../components/layout/RouteLoading";
import { Feedback } from "../components/ui/Feedback";
import { useAuth } from "./providers";

/** Every page is its own chunk, so a visit only downloads what it shows. */
function page<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  return lazy(() => load().then((module) => ({ default: module[name] })));
}

const LandingPage = page(() => import("../pages/LandingPage"), "LandingPage");
const LoginPage = page(() => import("../pages/LoginPage"), "LoginPage");
const SignupPage = page(() => import("../pages/LoginPage"), "SignupPage");
const ForgotPasswordPage = page(() => import("../pages/ForgotPasswordPage"), "ForgotPasswordPage");
const ResetPasswordPage = page(() => import("../pages/ResetPasswordPage"), "ResetPasswordPage");
const VerifyEmailPage = page(() => import("../pages/VerifyEmailPage"), "VerifyEmailPage");
const PrivacyPage = page(() => import("../pages/PrivacyPage"), "PrivacyPage");
const TermsPage = page(() => import("../pages/TermsPage"), "TermsPage");
const ContactPage = page(() => import("../pages/ContactPage"), "ContactPage");
const PublicNotFoundPage = page(() => import("../pages/PublicNotFoundPage"), "PublicNotFoundPage");
const DashboardPage = page(() => import("../pages/DashboardPage"), "DashboardPage");
const TransactionsPage = page(() => import("../pages/TransactionsPage"), "TransactionsPage");
const InstallmentsPage = page(() => import("../pages/InstallmentsPage"), "InstallmentsPage");
const AccountsPage = page(() => import("../pages/AccountsPage"), "AccountsPage");
const CardsPage = page(() => import("../pages/CardsPage"), "CardsPage");
const BudgetsPage = page(() => import("../pages/BudgetsPage"), "BudgetsPage");
const GoalsPage = page(() => import("../pages/GoalsPage"), "GoalsPage");
const LumiGatePage = page(() => import("../pages/LumiGatePage"), "LumiGatePage");
const SettingsPage = page(() => import("../pages/SettingsPage"), "SettingsPage");
const CategoriesPage = page(() => import("../pages/settings/CategoriesPage"), "CategoriesPage");
const SecurityPage = page(() => import("../pages/settings/SecurityPage"), "SecurityPage");
const NotFoundPage = page(() => import("../pages/NotFoundPage"), "NotFoundPage");

function Loaded({ children }: { children: ReactNode }) {
  return <Suspense fallback={<RouteLoading />}>{children}</Suspense>;
}

function SessionUnavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="route-loading">
      <div className="route-unavailable">
        <Feedback onRetry={onRetry} tone="error">Não foi possível conectar à Nivra agora. Verifique sua conexão e tente novamente.</Feedback>
      </div>
    </div>
  );
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading, retrySession, sessionUnavailable } = useAuth();
  if (isLoading) return <RouteLoading label="Verificando sua sessão..." />;
  if (sessionUnavailable) return <SessionUnavailable onRetry={retrySession} />;
  return isAuthenticated ? children : <Navigate replace to="/login" />;
}

function PublicRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading) return <RouteLoading label="Verificando sua sessão..." />;
  return isAuthenticated ? <Navigate replace to="/dashboard" /> : <Loaded>{children}</Loaded>;
}

/** Unknown address: inside the app when signed in, a public page otherwise. */
function UnknownRoute() {
  const { isAuthenticated, isLoading } = useAuth();
  if (isLoading) return <RouteLoading />;
  if (isAuthenticated) return <AppLayout><NotFoundPage /></AppLayout>;
  return <Loaded><PublicNotFoundPage /></Loaded>;
}

const router = createBrowserRouter([{
  errorElement: <RouteErrorPage />,
  children: [
  { path: "/", element: <PublicRoute><LandingPage /></PublicRoute> },
  { path: "/login", element: <PublicRoute><LoginPage /></PublicRoute> },
  { path: "/signup", element: <PublicRoute><SignupPage /></PublicRoute> },
  { path: "/forgot-password", element: <PublicRoute><ForgotPasswordPage /></PublicRoute> },
  { path: "/reset-password", element: <Loaded><ResetPasswordPage /></Loaded> },
  { path: "/verify-email", element: <Loaded><VerifyEmailPage /></Loaded> },
  { path: "/privacy", element: <Loaded><PrivacyPage /></Loaded> },
  { path: "/terms", element: <Loaded><TermsPage /></Loaded> },
  { path: "/contact", element: <Loaded><ContactPage /></Loaded> },
  {
    element: (
      <ProtectedRoute>
        <AppLayout />
      </ProtectedRoute>
    ),
    children: [
      { path: "/dashboard", element: <DashboardPage /> },
      { path: "/transactions", element: <TransactionsPage /> },
      { path: "/installments", element: <InstallmentsPage /> },
      { path: "/accounts", element: <AccountsPage /> },
      { path: "/cards", element: <CardsPage /> },
      { path: "/budgets", element: <BudgetsPage /> },
      { path: "/goals", element: <GoalsPage /> },
      { path: "/lumi", element: <LumiGatePage /> },
      { path: "/assistant", element: <Navigate replace to="/lumi" /> },
      { path: "/settings", element: <SettingsPage /> },
      { path: "/settings/categories", element: <CategoriesPage /> },
      { path: "/settings/security", element: <SecurityPage /> },
    ],
  },
  { path: "*", element: <UnknownRoute /> },
]}]);

export function AppRouter() {
  return <RouterProvider router={router} />;
}
