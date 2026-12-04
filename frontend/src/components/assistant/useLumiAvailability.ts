import { useCallback, useEffect, useState } from "react";

import { useAuth } from "../../app/providers";
import { api } from "../../services/api";

export type LumiAvailability = "loading" | "enabled" | "disabled" | "error";

// One request per signed-in account and page load: the menu, the dashboard and
// the Lumi page all ask the same question.
const cache = new Map<number, Promise<boolean>>();

function lumiEnabled(userId: number, force: boolean): Promise<boolean> {
  const cached = cache.get(userId);
  if (cached && !force) return cached;
  const request = api.getLumiCapabilities().then((capabilities) => capabilities.public_enabled === true);
  request.catch(() => cache.delete(userId));
  cache.set(userId, request);
  return request;
}

/**
 * Whether Lumi is available to this account. A network failure is "error",
 * never "disabled", so the UI does not claim Lumi is unavailable when it
 * simply could not ask.
 */
export function useLumiAvailability() {
  const { user } = useAuth();
  const [status, setStatus] = useState<LumiAvailability>("loading");
  const [attempt, setAttempt] = useState(0);
  const userId = user?.id;

  useEffect(() => {
    if (userId === undefined) return;
    let mounted = true;
    setStatus("loading");
    lumiEnabled(userId, attempt > 0)
      .then((enabled) => {
        if (mounted) setStatus(enabled ? "enabled" : "disabled");
      })
      .catch(() => {
        if (mounted) setStatus("error");
      });
    return () => { mounted = false; };
  }, [attempt, userId]);

  const retry = useCallback(() => setAttempt((current) => current + 1), []);
  return { status, retry };
}
