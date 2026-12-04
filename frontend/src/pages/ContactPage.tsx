import { Mail } from "lucide-react";
import { Link } from "react-router-dom";

import { LegalBackLink } from "../components/layout/LegalBackLink";
import { PublicFooter } from "../components/layout/PublicFooter";
import { usePageTitle } from "../hooks/usePageTitle";
import { usePublicInfo } from "../hooks/usePublicInfo";

export function ContactPage() {
  usePageTitle("Ajuda e contato");
  const info = usePublicInfo();
  const email = info?.contato_email;

  return (
    <div className="legal-page">
      <main className="legal-document">
        <LegalBackLink />
        <span className="section-kicker">Ajuda</span>
        <h1>Ajuda e contato</h1>
        <h2>Fale com a Nivra</h2>
        {email ? (
          <p className="contact-email"><Mail aria-hidden="true" size={18} /> <a href={`mailto:${email}`}>{email}</a></p>
        ) : (
          <p>{info ? "O canal de contato ainda não foi configurado. Volte em breve." : "Carregando o contato..."}</p>
        )}
        <p>Use este canal para dúvidas, problemas no site e pedidos sobre seus dados pessoais (LGPD). Se algo deu errado, conte o que você fez e, se aparecer, o código do erro.</p>
        <h2>Resolva sozinho</h2>
        <p><strong>Esqueci a senha:</strong> use <Link to="/forgot-password">Esqueci minha senha</Link> na tela de entrada.</p>
        <p><strong>Baixar meus dados:</strong> em Configurações, use "Baixar meus dados". Você recebe um arquivo com tudo o que está na sua conta.</p>
        <p><strong>Excluir a conta:</strong> em Configurações › Segurança, use "Excluir conta". Tudo é apagado e não pode ser recuperado.</p>
        <p><strong>Importar extrato:</strong> em Contas, use "Importar extrato" com o arquivo CSV ou OFX exportado no app do seu banco.</p>
      </main>
      <PublicFooter />
    </div>
  );
}
