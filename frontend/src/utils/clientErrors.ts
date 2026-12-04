import { api } from "../services/api";

let sent = 0;
const MAX_REPORTS_PER_PAGE = 5;

/** Short code shown to the person and sent with the report, so a support message can be matched to the log. */
export function errorCode(): string {
  return Date.now().toString(36).slice(-6).toUpperCase();
}

/** Tells the server a screen failed. Only the error text and the path go out, never page data. */
export function reportClientError(message: string, origin: "boundary" | "window", code = errorCode()): string {
  if (sent < MAX_REPORTS_PER_PAGE) {
    sent += 1;
    void api.reportClientError({ mensagem: `[${code}] ${message}`.slice(0, 500), rota: window.location.pathname, origem: origin }).catch(() => undefined);
  }
  return code;
}

/** After a new release, an open tab may ask for page files that no longer exist. */
export function isStaleChunkError(message: string): boolean {
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError/i.test(message);
}

/** Reloads once to pick up the new release; returns false if it already tried. */
export function reloadForNewRelease(): boolean {
  try {
    if (window.sessionStorage.getItem("nivra:reloaded-for-release") === "1") return false;
    window.sessionStorage.setItem("nivra:reloaded-for-release", "1");
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

export function installGlobalErrorReporting() {
  window.addEventListener("error", (event) => {
    if (event.message) reportClientError(event.message, "window");
  });
  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason instanceof Error ? `${event.reason.name}: ${event.reason.message}` : String(event.reason);
    // Failed API calls are already shown on screen; only report real crashes.
    if (event.reason && typeof event.reason === "object" && "status" in event.reason) return;
    reportClientError(reason, "window");
  });
}
