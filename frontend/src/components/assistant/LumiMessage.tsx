import { Bot, RefreshCw, UserRound } from "lucide-react";
import type { ReactNode } from "react";

import type { LumiActionProposal, StoredLumiProposalStatus } from "../../types";
import { LumiActionProposalCard } from "./LumiActionProposalCard";
import { inlineRuns, parseLumiText } from "./lumiFormat.js";

export interface LumiConversationMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  proposal?: LumiActionProposal;
  /** Status of a card reopened from history (its token is not kept, so it is read-only). */
  storedStatus?: StoredLumiProposalStatus;
  pendingAction?: "confirm" | "cancel" | null;
  quickActions?: string[];
  /** A question that did not get an answer (network or provider failure). */
  failed?: boolean;
}

interface LumiMessageProps {
  message: LumiConversationMessage;
  onCancelProposal: (messageId: string, confirmationId: string) => void;
  onConfirmProposal: (messageId: string, confirmationId: string) => void;
  onQuickAction: (prompt: string) => void;
  onRetry?: (message: LumiConversationMessage) => void;
  retryDisabled?: boolean;
}

function Inline({ text }: { text: string }) {
  return (
    <>
      {inlineRuns(text).map((run, index) => {
        let node: ReactNode = run.text;
        if (run.money) node = <span className="lumi-money">{node}</span>;
        if (run.bold) node = <strong>{node}</strong>;
        return <span key={index}>{node}</span>;
      })}
    </>
  );
}

function MessageBody({ content }: { content: string }) {
  return (
    <div className="lumi-message-body">
      {parseLumiText(content).map((block, index) => {
        if ("items" in block) {
          const items = block.items.map((item, itemIndex) => <li key={itemIndex}><Inline text={item} /></li>);
          return block.type === "ol" ? <ol key={index}>{items}</ol> : <ul key={index}>{items}</ul>;
        }
        if (block.type === "table") {
          return (
            <div className="lumi-table-wrap" key={index}>
              <table className="lumi-table">
                <thead><tr>{block.header.map((cell, cellIndex) => <th key={cellIndex} scope="col"><Inline text={cell} /></th>)}</tr></thead>
                <tbody>{block.rows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((cell, cellIndex) => <td key={cellIndex}><Inline text={cell} /></td>)}</tr>)}</tbody>
              </table>
            </div>
          );
        }
        return <p key={index}><Inline text={block.text} /></p>;
      })}
    </div>
  );
}

export function LumiMessage({ message, onCancelProposal, onConfirmProposal, onQuickAction, onRetry, retryDisabled = false }: LumiMessageProps) {
  const isAssistant = message.role === "assistant";
  const label = isAssistant ? "Lumi" : "Você";
  const Icon = isAssistant ? Bot : UserRound;

  return (
    <article className={`lumi-message lumi-message-${message.role}${message.failed ? " is-failed" : ""}`} aria-label={`Mensagem de ${label}`}>
      <div className="lumi-message-avatar" aria-hidden="true">
        <Icon size={17} />
      </div>
      <div className="lumi-message-content">
        <strong>{label}{isAssistant ? <span className="lumi-alpha-label"> · Alpha</span> : null}</strong>
        <MessageBody content={message.content} />
        {message.failed ? (
          <p className="lumi-failed-note">
            Sem resposta.
            {onRetry ? <button disabled={retryDisabled} onClick={() => onRetry(message)} type="button"><RefreshCw aria-hidden="true" size={13} />Tentar novamente</button> : null}
          </p>
        ) : null}
        {isAssistant && message.proposal ? (
          <LumiActionProposalCard
            onCancel={(confirmationId) => onCancelProposal(message.id, confirmationId)}
            onConfirm={(confirmationId) => onConfirmProposal(message.id, confirmationId)}
            pendingAction={message.pendingAction ?? null}
            proposal={message.proposal}
            storedStatus={message.storedStatus}
          />
        ) : null}
        {isAssistant && !message.proposal && message.quickActions?.length ? (
          <div className="lumi-quick-actions" aria-label="Sugestões para continuar">
            {message.quickActions.map((action) => <button key={action} onClick={() => onQuickAction(action)} type="button">{action}</button>)}
          </div>
        ) : null}
      </div>
    </article>
  );
}
