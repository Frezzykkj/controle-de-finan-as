import { LegalContact, LegalController } from "../components/layout/LegalContact";
import { LegalBackLink } from "../components/layout/LegalBackLink";
import { PublicFooter } from "../components/layout/PublicFooter";
import { usePageTitle } from "../hooks/usePageTitle";

export function PrivacyPage() {
  usePageTitle("Política de Privacidade");
  return (
    <div className="legal-page">
      <main className="legal-document">
        <LegalBackLink />
        <span className="section-kicker">Vigente desde 03/12/2026</span>
        <h1>Política de Privacidade</h1>
        <p>Esta política explica quais dados a Nivra usa, para quê e quais são os seus direitos, de acordo com a Lei Geral de Proteção de Dados (Lei 13.709/2018).<LegalController /></p>

        <h2>1. Dados que usamos</h2>
        <p><strong>Cadastro:</strong> nome, e-mail, senha (guardada só como hash, nunca em texto) e fuso horário.</p>
        <p><strong>Dados financeiros que você registra ou importa:</strong> contas, saldos, transações, descrições de extratos, cartões, parcelamentos, orçamentos, metas, categorias e regras de categoria. Extratos podem conter nomes de pessoas com quem você trocou dinheiro; eles ficam só na sua conta.</p>
        <p><strong>Dados técnicos:</strong> sessão de acesso, registros de segurança e de erros, sem senhas, tokens ou dados financeiros.</p>

        <h2>2. Para que usamos</h2>
        <p>Para fazer a Nivra funcionar para você (mostrar saldos, categorias, alertas e resumos), manter sua conta segura, enviar e-mails necessários (confirmação de e-mail, recuperação de senha, avisos que você ativar) e corrigir problemas. A base legal é a execução do serviço que você pediu e, para segurança, o legítimo interesse.</p>
        <p>A Nivra <strong>não vende</strong> seus dados, não mostra anúncios e não usa seus dados financeiros para outras finalidades.</p>

        <h2>3. Com quem compartilhamos</h2>
        <p>Só com os fornecedores que fazem o serviço funcionar, que tratam os dados em nosso nome: hospedagem do site (Vercel), banco de dados (Neon) e envio de e-mails (Resend). Os servidores desses fornecedores podem ficar fora do Brasil. Se um recurso de assistente com inteligência artificial estiver liberado para a sua conta e você o usar, as perguntas e o contexto necessário são enviados ao provedor de IA só para gerar a resposta.</p>

        <h2>4. Cookies</h2>
        <p>Usamos apenas cookies essenciais: o da sua sessão e o de proteção contra falsificação de requisições. Não usamos cookies de publicidade nem de rastreamento. O tema claro ou escuro fica guardado no seu navegador.</p>

        <h2>5. Por quanto tempo</h2>
        <p>Seus dados ficam guardados enquanto sua conta existir. Notificações lidas podem ser apagadas 180 dias após a leitura, e registros técnicos, em cerca de 30 dias. Quando você exclui a conta, seus dados são apagados do banco na hora. Cópias de segurança do provedor de banco de dados expiram sozinhas em poucos dias.</p>

        <h2>6. Seus direitos</h2>
        <p>Você pode, a qualquer momento:</p>
        <ul>
          <li><strong>Acessar e levar seus dados:</strong> em Configurações, use "Baixar meus dados".</li>
          <li><strong>Corrigir:</strong> edite seus dados direto no site, inclusive o nome em Configurações.</li>
          <li><strong>Excluir:</strong> em Configurações › Segurança, use "Excluir conta".</li>
          <li><strong>Tirar dúvidas, pedir informações ou se opor a um tratamento:</strong> fale conosco <LegalContact />.</li>
        </ul>
        <p>Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD).</p>

        <h2>7. Segurança</h2>
        <p>Usamos conexão criptografada, sessões no servidor com cookies protegidos, proteção contra falsificação de requisições, limites contra abuso e isolamento entre contas. Nenhum sistema é infalível: se houver um incidente que possa afetar você, avisaremos conforme a lei.</p>

        <h2>8. Mudanças nesta política</h2>
        <p>Se esta política mudar de forma relevante, a nova data de vigência aparecerá no topo desta página e, quando necessário, avisaremos dentro do site.</p>
      </main>
      <PublicFooter />
    </div>
  );
}
