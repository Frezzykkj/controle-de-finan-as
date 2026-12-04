import { useEffect } from "react";

/** Browser tab title for the current page: "Transações · Nivra". */
export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} · Nivra` : "Nivra — Controle financeiro pessoal";
  }, [title]);
}
