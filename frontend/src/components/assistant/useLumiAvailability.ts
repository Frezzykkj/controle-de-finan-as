import { useCallback, useEffect, useState } from "react";

import { api } from "../../services/api";

export type LumiAvailability = "loading" | "enabled" | "disabled" | "error";

/**
 * Whether Lumi is available to this account. A network failure is "error",
 * never "disabled", so the UI does not claim Lumi is unavailable when it
 * simply could not ask.
 */
export function useLumiAvailability() {
  const [status, setStatus] = useState<LumiAvailability>("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let mounted = true;
    setStatus("loading");
    api.getLumiCapabilities()
      .then((capabilities) => {
        if (mounted) setStatus(capabilities.public_enabled === true ? "enabled" : "disabled");
      })
      .catch(() => {
        if (mounted) setStatus("error");
      });
    return () => { mounted = false; };
  }, [attempt]);

  const retry = useCallback(() => setAttempt((current) => current + 1), []);
  return { status, retry };
}
