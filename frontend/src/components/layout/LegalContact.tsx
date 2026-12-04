import { Link } from "react-router-dom";

import { usePublicInfo } from "../../hooks/usePublicInfo";

/** "Fale com …" sentence for the legal pages, using the configured contact when there is one. */
export function LegalContact() {
  const info = usePublicInfo();
  if (info?.contato_email) {
    return <>pelo e-mail <a href={`mailto:${info.contato_email}`}>{info.contato_email}</a></>;
  }
  return <>pela página de <Link to="/contact">Ajuda e contato</Link></>;
}

/** Who answers for the service, when configured. */
export function LegalController() {
  const info = usePublicInfo();
  return info?.responsavel ? <> A Nivra é mantida por <strong>{info.responsavel}</strong>, responsável pelo tratamento dos dados (controlador).</> : null;
}
