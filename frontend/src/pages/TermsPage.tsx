import { LegalContact, LegalController } from "../components/layout/LegalContact";
import { LegalBackLink } from "../components/layout/LegalBackLink";
import { PublicFooter } from "../components/layout/PublicFooter";
import { usePageTitle } from "../hooks/usePageTitle";

export function TermsPage() {
  usePageTitle("Termos de Uso");
  return (
    <div className="legal-page">
      <main className="legal-document">
        <LegalBackLink />
        <span className="section-kicker">Vigente desde 03/12/2026</span>
        <h1>Termos de Uso</h1>
        <p>Estes termos explicam as regras para usar a Nivra, um site gratuito de organização financeira pessoal. Ao criar uma conta, você concorda com eles.<LegalController /></p>

        <h2>1. O que a Nivra faz</h2>
        <p>A Nivra ajuda você a registrar e acompanhar contas, transações, cartões, parcelamentos, orçamentos e metas, e a importar extratos exportados pelo seu banco. A Nivra não movimenta dinheiro, não acessa sua conta bancária e não pede senhas de banco.</p>

        <h2>2. Não é aconselhamento financeiro</h2>
        <p>Resumos, categorias, alertas e análises são automáticos e servem para orientar. Eles não substituem a conferência dos seus extratos nem aconselhamento contábil, fiscal, jurídico ou de investimentos. As decisões financeiras são suas.</p>

        <h2>3. Sua conta</h2>
        <p>Use dados verdadeiros, mantenha sua senha em segredo e não compartilhe o acesso. Você responde pelo que é feito com a sua conta. Se suspeitar de acesso indevido, troque a senha e fale conosco <LegalContact />.</p>

        <h2>4. Uso permitido</h2>
        <p>Não é permitido usar a Nivra para fins ilegais, tentar acessar dados de outras pessoas, sobrecarregar o serviço ou contornar suas proteções. Contas usadas dessa forma podem ser suspensas.</p>

        <h2>5. Disponibilidade</h2>
        <p>Trabalhamos para manter a Nivra no ar e os dados seguros, mas o serviço é oferecido como está, sem garantia de funcionamento ininterrupto. Recursos podem ser ajustados, e manutenções podem causar indisponibilidade temporária. Guarde cópias do que for importante: você pode baixar seus dados a qualquer momento.</p>

        <h2>6. Encerramento</h2>
        <p>Você pode excluir sua conta quando quiser, em Configurações › Segurança. A exclusão apaga seus dados de forma definitiva, conforme a <a href="/privacy">Política de Privacidade</a>.</p>

        <h2>7. Mudanças nestes termos</h2>
        <p>Se estes termos mudarem de forma relevante, a nova data de vigência aparecerá no topo desta página e, quando necessário, avisaremos dentro do site.</p>

        <h2>8. Contato e lei aplicável</h2>
        <p>Dúvidas sobre estes termos podem ser enviadas <LegalContact />. Estes termos seguem as leis brasileiras.</p>
      </main>
      <PublicFooter />
    </div>
  );
}
