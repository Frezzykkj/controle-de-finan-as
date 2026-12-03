import { FileUp, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { api } from "../../services/api";
import type { Account, OpenFinanceConnection, StatementImportResult } from "../../types";
import { formatCurrency, formatDate } from "../../utils/formatters";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { useConfirm } from "../ui/ConfirmDialog";
import { Feedback } from "../ui/Feedback";
import { IconButton } from "../ui/IconButton";

const MAX_BYTES = 2 * 1024 * 1024;

interface StatementImportCardProps {
  accounts: Account[];
  onImported: () => Promise<void> | void;
}

/** Free alternative to a live bank: import the OFX/CSV statement the bank app exports. */
export function StatementImportCard({ accounts, onImported }: StatementImportCardProps) {
  const { confirm, confirmDialog } = useConfirm();
  const fileRef = useRef<HTMLInputElement>(null);
  const available = accounts.filter((account) => account.ativo && account.origem !== "open_finance");
  const [accountId, setAccountId] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<StatementImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [imports, setImports] = useState<OpenFinanceConnection[]>([]);

  async function loadImports() {
    try {
      setImports((await api.getOpenFinanceConnections(true)).filter((connection) => connection.provider === "arquivo"));
    } catch {
      // The list is secondary; importing still works.
    }
  }

  useEffect(() => { void loadImports(); }, []);
  useEffect(() => {
    if (!accountId && available[0]) setAccountId(available[0].id);
  }, [available.length]);

  function chooseFile(chosen: File | null) {
    setPreview(null);
    setMessage("");
    setError("");
    if (chosen && chosen.size > MAX_BYTES) {
      setError("O arquivo passa de 2 MB. Exporte um período menor no app do banco.");
      setFile(null);
      return;
    }
    setFile(chosen);
  }

  async function run(confirmImport: boolean) {
    if (!file || !accountId) return;
    try {
      setBusy(true);
      setError("");
      const result = await api.importStatement(accountId, file, confirmImport);
      if (confirmImport) {
        setPreview(null);
        setFile(null);
        if (fileRef.current) fileRef.current.value = "";
        setMessage(result.novos
          ? `${result.novos} lançamentos importados em ${result.conta}.${result.duplicados ? ` ${result.duplicados} já existiam e foram ignorados.` : ""}`
          : "Nada novo: todos os lançamentos deste arquivo já tinham sido importados.");
        await Promise.all([loadImports(), onImported()]);
      } else {
        setPreview(result);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível ler o extrato.");
    } finally {
      setBusy(false);
    }
  }

  async function removeImport(connection: OpenFinanceConnection) {
    const count = connection.contas?.reduce((total, account) => total + account.quantidade_transacoes, 0) ?? 0;
    const ok = await confirm({
      title: "Apagar extrato importado",
      message: <>Apagar os <strong>{count}</strong> lançamentos importados em <strong>{connection.instituicao_nome.replace("Extrato importado · ", "")}</strong>? Conciliações com eles são desfeitas; suas transações manuais continuam. Não pode ser desfeito.</>,
      confirmLabel: "Apagar extrato",
    });
    if (!ok) return;
    try {
      await api.disconnectOpenFinance(connection.id, true);
      setMessage("Extrato apagado.");
      await Promise.all([loadImports(), onImported()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível apagar o extrato.");
    }
  }

  return (
    <Card as="section" className="statement-import-card" aria-labelledby="statement-import-title">
      <div className="card-heading">
        <span className="section-kicker">Gratuito</span>
        <h2 id="statement-import-title">Importar extrato (OFX ou CSV)</h2>
        <p className="field-hint">Exporte o extrato no app do seu banco e traga para a Nivra. Os lançamentos passam pela mesma revisão de correspondências. O saldo da conta só segue o extrato se você ativar "Saldo pelo extrato" ao editar a conta.</p>
      </div>
      {error ? <Feedback onDismiss={() => setError("")}>{error}</Feedback> : null}
      {message ? <Feedback onDismiss={() => setMessage("")} tone="success">{message}</Feedback> : null}
      {available.length === 0 ? (
        <p className="field-hint">Crie uma conta manual para importar um extrato.</p>
      ) : (
        <div className="statement-import-form">
          <label>Conta
            <select onChange={(event) => { setAccountId(Number(event.target.value)); setPreview(null); }} value={accountId}>
              {available.map((account) => <option key={account.id} value={account.id}>{account.nome}</option>)}
            </select>
          </label>
          <label>Arquivo
            <input accept=".ofx,.qfx,.csv,text/csv" onChange={(event) => chooseFile(event.target.files?.[0] ?? null)} ref={fileRef} type="file" />
          </label>
          <Button disabled={!file || busy} onClick={() => void run(false)} variant="secondary"><FileUp aria-hidden="true" size={16} />{busy && !preview ? "Lendo…" : "Ver prévia"}</Button>
        </div>
      )}
      {preview ? (
        <div aria-live="polite" className="statement-preview">
          <strong>{preview.lancamentos} lançamentos de {formatDate(preview.data_inicial, { year: "always" })} a {formatDate(preview.data_final, { year: "always" })}</strong>
          <span>{preview.novos} novos · {preview.duplicados} já importados</span>
          {preview.por_tipo ? <span>{preview.por_tipo.interna} transferências internas (RDB) e {preview.por_tipo.estorno} estornos/reembolsos não contam como renda</span> : null}
          {preview.possiveis_duplicatas?.length ? <span className="amount-expense">{preview.possiveis_duplicatas.length} parecem já registrados na Nivra (mesmo valor e data). Eles aparecerão na revisão de correspondências.</span> : null}
          <span><b className="amount-income">Entradas {formatCurrency(preview.entradas)}</b> · <b className="amount-expense">Saídas {formatCurrency(preview.saidas)}</b></span>
          <div>
            <Button disabled={busy || preview.novos === 0} onClick={() => void run(true)}>{busy ? "Importando…" : `Importar ${preview.novos} em ${preview.conta}`}</Button>
            <Button onClick={() => setPreview(null)} variant="secondary">Cancelar</Button>
          </div>
        </div>
      ) : null}
      {imports.length > 0 ? (
        <ul aria-label="Extratos importados" className="statement-imports">
          {imports.map((connection) => (
            <li key={connection.id}>
              <span>
                <strong>{connection.instituicao_nome.replace("Extrato importado · ", "")}</strong>
                <small>{connection.contas?.reduce((total, account) => total + account.quantidade_transacoes, 0) ?? 0} lançamentos importados</small>
              </span>
              <Link className="text-link" to="/transactions?origem=open_finance">Ver</Link>
              <IconButton icon={Trash2} label={`Apagar extrato de ${connection.instituicao_nome}`} onClick={() => void removeImport(connection)} size={15} tone="danger" />
            </li>
          ))}
        </ul>
      ) : null}
      {confirmDialog}
    </Card>
  );
}
