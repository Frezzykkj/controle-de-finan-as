import { useEffect, useState } from "react";

import { api } from "../services/api";
import type { PublicInfo } from "../types";

let cached: Promise<PublicInfo> | null = null;

/** Contact, controller and feature facts for public pages; null while loading or if unavailable. */
export function usePublicInfo(): PublicInfo | null {
  const [info, setInfo] = useState<PublicInfo | null>(null);
  useEffect(() => {
    let mounted = true;
    cached ??= api.getPublicInfo();
    cached.then((value) => { if (mounted) setInfo(value); }).catch(() => { cached = null; });
    return () => { mounted = false; };
  }, []);
  return info;
}
