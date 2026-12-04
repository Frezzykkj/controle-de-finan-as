import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import { ApiError, api } from "../services/api";
import type { User } from "../types";
import { setUserTimeZone } from "../utils/formatters";

const THEME_STORAGE_KEY = "financas-theme";

export type Theme = "light" | "dark";
/** What the person picked; "system" follows the device. */
export type ThemePreference = Theme | "system";

interface AuthContextValue {
  user: User | null;
  authNotice: string;
  isAuthenticated: boolean;
  isLoading: boolean;
  /** The session could not be checked (network or server error), which is not the same as being logged out. */
  sessionUnavailable: boolean;
  retrySession: () => void;
  login: (user: User, notice?: string) => void;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const ThemeContext = createContext<{
  theme: Theme;
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
  toggleTheme: () => void;
} | null>(null);

const THEME_COLORS: Record<Theme, string> = { light: "#f7f8fa", dark: "#0b0d12" };

function readPreference(): ThemePreference {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "light" || saved === "dark" || saved === "system") return saved;
  } catch {
    // Storage blocked: follow the device.
  }
  return "system";
}

function systemTheme(): Theme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<ThemePreference>(readPreference);
  const [deviceTheme, setDeviceTheme] = useState<Theme>(systemTheme);
  const theme: Theme = preference === "system" ? deviceTheme : preference;

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setDeviceTheme(media.matches ? "dark" : "light");
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.setAttribute("content", THEME_COLORS[theme]));
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, preference);
    } catch {
      // The choice simply isn't remembered.
    }
  }, [preference, theme]);

  const value = useMemo(
    () => ({
      theme,
      preference,
      setPreference,
      toggleTheme: () => setPreference(theme === "light" ? "dark" : "light"),
    }),
    [preference, theme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null>(null);
  const [authNotice, setAuthNotice] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [sessionUnavailable, setSessionUnavailable] = useState(false);
  const [sessionAttempt, setSessionAttempt] = useState(0);
  // The profile timezone must be in place before pages render their default
  // dates, so it is applied in the same call that sets the user.
  const setUser = useCallback((next: User | null) => {
    setUserTimeZone(next?.fuso_horario);
    setUserState(next);
  }, []);
  const refreshUser = useCallback(async () => setUser(await api.getCurrentUser()), [setUser]);

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      window.localStorage.removeItem("controle-financas-user");
      try {
        const currentUser = await api.getCurrentUser();
        if (active) {
          setUser(currentUser);
          setSessionUnavailable(false);
        }
      } catch (error) {
        if (!active) return;
        setUser(null);
        // Only an explicit rejection means "logged out"; an outage keeps the
        // user where they were, with a retry, instead of sending them to login.
        const loggedOut = error instanceof ApiError && (error.status === 401 || error.status === 403);
        setSessionUnavailable(!loggedOut);
      } finally {
        if (active) setIsLoading(false);
      }
    }
    void restoreSession();
    return () => { active = false; };
  }, [sessionAttempt]);

  useEffect(() => {
    const clearUnauthorizedSession = () => {
      setUser(null);
      setAuthNotice("");
      setIsLoading(false);
      setSessionUnavailable(false);
    };
    window.addEventListener("nivra:unauthorized", clearUnauthorizedSession);
    return () => window.removeEventListener("nivra:unauthorized", clearUnauthorizedSession);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      authNotice,
      isAuthenticated: Boolean(user),
      isLoading,
      sessionUnavailable,
      retrySession: () => {
        setIsLoading(true);
        setSessionAttempt((current) => current + 1);
      },
      login: (authenticatedUser, notice = "") => {
        setAuthNotice(notice);
        setSessionUnavailable(false);
        setUser(authenticatedUser);
      },
      refreshUser,
      logout: async () => {
        try {
          await api.logout();
        } finally {
          setUser(null);
          setAuthNotice("");
        }
      },
    }),
    [authNotice, isLoading, refreshUser, sessionUnavailable, setUser, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function AppProviders({ children }: { children: ReactNode }) {
  return <ThemeProvider><AuthProvider>{children}</AuthProvider></ThemeProvider>;
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth precisa ser usado dentro de AppProviders.");
  }

  return context;
}

export function useTheme() {
  const context = useContext(ThemeContext);

  if (!context) {
    throw new Error("useTheme precisa ser usado dentro de AppProviders.");
  }

  return context;
}
