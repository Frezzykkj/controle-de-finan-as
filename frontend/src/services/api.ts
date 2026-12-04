import type {
  Account,
  AccountType,
  Card,
  CardPurchase,
  Budget,
  Category,
  ClientInstallmentsResponse,
  Invoice,
  InvoiceDetail,
  FinancialInsights,
  FinancialGoal,
  GoalMovement,
  MovementPage,
  StatementImportResult,
  CategoryRule,
  SimilarBankTransactions,
  Recurrence,
  RecurrencePayload,
  MonthlyEvolution,
  InstallmentPlanDetail,
  InstallmentPlanSummary,
  InstallmentPlanUpdate,
  LumiHistoryMessage,
  LumiActionConfirmationResponse,
  LumiResponse,
  LumiConversation,
  LumiConversationSummary,
  LumiMemory,
  Notification,
  NotificationPreferenceKey,
  NotificationPreferences,
  OpenFinanceConnection,
  OpenFinanceAccountLink,
  OpenFinanceExternalAccount,
  OpenFinanceSyncResult,
  ProfitSummary,
  ReconciliationResult,
  ReconciliationSuggestion,
  ReconciliationBatchResult,
  RegisterResult,
  ReceivableByClient,
  Sale,
  Transaction,
  TransactionSummary,
  Transfer,
  User,
  PublicInfo,
} from "../types";
import { describeValidationDetail } from "./validationMessages.js";

const localApiUrl = `${window.location.protocol}//${window.location.hostname}:8000`;
const API_URL = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? localApiUrl : "");
const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
let csrfToken: string | null = null;
let notificationUnreadRequest: Promise<{ unread_count: number }> | null = null;

export class ApiError extends Error {
  readonly status: number;
  readonly retryAfterSeconds: number | null;

  constructor(message: string, status: number, retryAfterSeconds: number | null = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

function parseRetryAfter(value: string | null): number | null {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds);
  const retryAt = Date.parse(value);
  if (Number.isNaN(retryAt)) return null;
  return Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
}

async function apiErrorFromResponse(response: Response, fallback: string): Promise<ApiError> {
  let detail = fallback;
  try {
    const body: { detail?: unknown } = await response.json();
    if (typeof body.detail === "string") {
      detail = body.detail;
    } else {
      detail = describeValidationDetail(body.detail) ?? detail;
    }
  } catch {
    detail = response.statusText || detail;
  }
  return new ApiError(detail, response.status, parseRetryAfter(response.headers.get("Retry-After")));
}

async function getCsrfToken(): Promise<string> {
  if (csrfToken) return csrfToken;
  const response = await fetch(`${API_URL}/api/auth/csrf`, { credentials: "include" });
  if (!response.ok) throw await apiErrorFromResponse(response, "Não foi possível iniciar uma conexão segura.");
  const body = await response.json() as { csrf_token: string };
  csrfToken = body.csrf_token;
  return csrfToken;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const method = (options?.method ?? "GET").toUpperCase();
  const headers = new Headers(options?.headers);
  headers.set("Content-Type", "application/json");
  if (UNSAFE_METHODS.has(method)) headers.set("X-CSRF-Token", await getCsrfToken());

  const response = await fetch(`${API_URL}/api${path}`, {
    ...options,
    method,
    credentials: "include",
    headers,
  });

  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new Event("nivra:unauthorized"));
    throw await apiErrorFromResponse(response, "Erro ao se comunicar com a API.");
  }

  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export interface MovementQuery {
  search?: string;
  movementType?: "entrada" | "saida" | "transferencia";
  accountId?: number;
  categoryId?: number;
  origin?: "manual" | "open_finance" | "conciliada";
  startDate?: string;
  endDate?: string;
  minAmount?: string;
  maxAmount?: string;
}

function movementQueryParams({ search = "", movementType, accountId, categoryId, origin, startDate = "", endDate = "", minAmount = "", maxAmount = "" }: MovementQuery) {
  const params = new URLSearchParams();
  if (search.trim()) params.set("q", search.trim());
  if (movementType) params.set("movement_type", movementType);
  if (accountId) params.set("account_id", String(accountId));
  if (categoryId) params.set("category_id", String(categoryId));
  if (origin) params.set("origin", origin);
  if (startDate) params.set("start_date", startDate);
  if (endDate) params.set("end_date", endDate);
  if (minAmount) params.set("min_amount", minAmount);
  if (maxAmount) params.set("max_amount", maxAmount);
  return params;
}

export const api = {
  getCurrentUser: () => request<User>("/auth/me"),

  login: (email: string, senha: string) =>
    request<User>("/auth/login", { method: "POST", body: JSON.stringify({ email, senha }) }),

  register: (payload: { usuario: string; email: string; senha: string; tipo_perfil: string; fuso_horario?: string }) =>
    request<RegisterResult>("/auth/register", { method: "POST", body: JSON.stringify(payload) }),
  updateTimezone: (fusoHorario: string) =>
    request<User>("/auth/timezone", { method: "PUT", body: JSON.stringify({ fuso_horario: fusoHorario }) }),

  verifyEmail: (token: string) =>
    request<{ message: string }>("/auth/email/verify", { method: "POST", body: JSON.stringify({ token }) }),
  resendVerification: () =>
    request<{ message: string }>("/auth/email/resend", { method: "POST" }),
  forgotPassword: (email: string) =>
    request<{ message: string }>("/auth/password/forgot", { method: "POST", body: JSON.stringify({ email }) }),
  resetPassword: (token: string, novaSenha: string, confirmarSenha: string) =>
    request<{ message: string }>("/auth/password/reset", {
      method: "POST",
      body: JSON.stringify({ token, nova_senha: novaSenha, confirmar_senha: confirmarSenha }),
    }),
  changePassword: (senhaAtual: string, novaSenha: string, confirmarSenha: string) =>
    request<{ message: string }>("/auth/password/change", {
      method: "POST",
      body: JSON.stringify({ senha_atual: senhaAtual, nova_senha: novaSenha, confirmar_senha: confirmarSenha }),
    }),

  logout: async () => {
    try {
      await request<void>("/auth/logout", { method: "POST" });
    } finally {
      csrfToken = null;
    }
  },

  getNotifications: ({ limit = 12, offset = 0, unreadOnly = false } = {}) => {
    const params = new URLSearchParams({
      limit: String(limit),
      offset: String(offset),
    });
    if (unreadOnly) params.set("unread_only", "true");
    return request<Notification[]>(`/notifications?${params.toString()}`);
  },
  getNotificationUnreadCount: () => {
    if (notificationUnreadRequest) return notificationUnreadRequest;
    notificationUnreadRequest = request<{ unread_count: number }>("/notifications/unread-count")
      .finally(() => { notificationUnreadRequest = null; });
    return notificationUnreadRequest;
  },
  markNotificationRead: (notificationId: number) =>
    request<Notification>(`/notifications/${notificationId}/read`, { method: "POST" }),
  markAllNotificationsRead: () =>
    request<{ updated_count: number }>("/notifications/read-all", { method: "POST" }),
  deleteNotification: (notificationId: number) =>
    request<void>(`/notifications/${notificationId}`, { method: "DELETE" }),
  getNotificationPreferences: () =>
    request<NotificationPreferences>("/notifications/preferences"),
  updateNotificationPreferences: (updates: Partial<Record<NotificationPreferenceKey, boolean>>) =>
    request<NotificationPreferences>("/notifications/preferences", {
      method: "PATCH",
      body: JSON.stringify(updates),
    }),

  getCategories: () => request<Category[]>("/categories"),
  createCategory: (nome: string) => request<Category>("/categories", { method: "POST", body: JSON.stringify({ nome }) }),
  updateCategory: (categoriaId: number, nome: string) => request<Category>(`/categories/${categoriaId}`, { method: "PUT", body: JSON.stringify({ nome }) }),
  deleteCategory: (categoriaId: number) => request<void>(`/categories/${categoriaId}`, { method: "DELETE" }),

  getBudgets: (period: string) => request<Budget[]>(`/budgets?period=${encodeURIComponent(period)}`),
  createBudget: (payload: { category_id: number; period: string; limit: string }) =>
    request<Budget>("/budgets", { method: "POST", body: JSON.stringify(payload) }),
  updateBudget: (budgetId: number, limit: string) =>
    request<Budget>(`/budgets/${budgetId}`, { method: "PATCH", body: JSON.stringify({ limit }) }),
  deleteBudget: (budgetId: number) => request<void>(`/budgets/${budgetId}`, { method: "DELETE" }),

  getGoals: () => request<FinancialGoal[]>("/goals?include_archived=true"),
  createGoal: (payload: { name: string; description: string | null; target_amount: string; deadline: string | null }) =>
    request<FinancialGoal>("/goals", { method: "POST", body: JSON.stringify(payload) }),
  updateGoal: (goalId: number, payload: Partial<{ name: string; description: string | null; target_amount: string; deadline: string | null; lifecycle_status: "active" | "archived" }>) =>
    request<FinancialGoal>(`/goals/${goalId}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteGoal: (goalId: number) => request<{ outcome: "deleted" | "archived" }>(`/goals/${goalId}`, { method: "DELETE" }),
  getGoalMovements: (goalId: number) => request<GoalMovement[]>(`/goals/${goalId}/movements`),
  addGoalMovement: (goalId: number, payload: { type: "contribution" | "withdrawal"; amount: string; effective_date: string; description: string | null; idempotency_key: string }) =>
    request<GoalMovement>(`/goals/${goalId}/movements`, { method: "POST", body: JSON.stringify(payload) }),

  getTransactions: (dataInicio?: string, dataFim?: string) => {
    const params = new URLSearchParams();
    if (dataInicio) params.set("data_inicio", dataInicio);
    if (dataFim) params.set("data_fim", dataFim);
    const query = params.size ? `?${params.toString()}` : "";
    return request<Transaction[]>(`/transactions${query}`);
  },
  getMovementPage: ({ limit = 25, offset = 0, ...filters }: MovementQuery & { limit?: number; offset?: number } = {}) => {
    const params = movementQueryParams(filters);
    params.set("limit", String(limit));
    params.set("offset", String(offset));
    return request<MovementPage>(`/transactions/page?${params.toString()}`);
  },
  /** Downloads everything in the account as a ZIP of CSV files (LGPD portability). */
  exportMyData: async () => {
    const response = await fetch(`${API_URL}/api/auth/export`, { credentials: "include" });
    if (!response.ok) {
      if (response.status === 401) window.dispatchEvent(new Event("nivra:unauthorized"));
      throw await apiErrorFromResponse(response, "Não foi possível preparar seus dados.");
    }
    return response.blob();
  },
  /** Downloads the filtered transactions as CSV (a file, not JSON). */
  exportMovements: async (filters: MovementQuery = {}) => {
    const response = await fetch(`${API_URL}/api/transactions/export?${movementQueryParams(filters).toString()}`, { credentials: "include" });
    if (!response.ok) {
      if (response.status === 401) window.dispatchEvent(new Event("nivra:unauthorized"));
      throw await apiErrorFromResponse(response, "Não foi possível exportar as transações.");
    }
    return response.blob();
  },
  getTransactionSummary: () => request<TransactionSummary>("/transactions/summary"),
  createTransaction: (payload: { valor: number; tipo: "entrada" | "saida"; categoria_id: number | null; comentario: string; data: string; conta_id: number | null }) =>
    request<Transaction>("/transactions", { method: "POST", body: JSON.stringify(payload) }),
  updateTransaction: (transactionId: number, payload: { valor: number; tipo: "entrada" | "saida"; categoria_id: number | null; comentario: string; data: string; conta_id: number | null }) =>
    request<Transaction>(`/transactions/${transactionId}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteTransaction: (transactionId: number) => request<void>(`/transactions/${transactionId}`, { method: "DELETE" }),
  bulkChangeCategory: (payload: { transacoes: number[]; transacoes_bancarias: number[]; categoria_id: number | null }) =>
    request<{ atualizadas: number; ignoradas: number }>("/transactions/bulk-category", { method: "POST", body: JSON.stringify(payload) }),
  getInstallmentPlans: () => request<InstallmentPlanSummary[]>("/installment-plans"),
  getInstallmentPlan: (installmentPlanId: number) =>
    request<InstallmentPlanDetail>(`/installment-plans/${installmentPlanId}`),
  createInstallmentPlan: (payload: {
    descricao: string;
    valor_total: number;
    quantidade_parcelas: number;
    data_inicial: string;
    tipo: "entrada" | "saida";
    categoria_id: number | null;
    conta_id: number | null;
  }) => request<InstallmentPlanDetail>("/installment-plans", {
    method: "POST",
    body: JSON.stringify(payload),
  }),
  updateInstallmentPlan: (installmentPlanId: number, payload: InstallmentPlanUpdate) =>
    request<InstallmentPlanDetail>(`/installment-plans/${installmentPlanId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteInstallmentPlan: (installmentPlanId: number) =>
    request<void>(`/installment-plans/${installmentPlanId}`, { method: "DELETE" }),
  confirmBankReconciliation: (bankTransactionId: number) =>
    request<ReconciliationResult>(`/transactions/bank/${bankTransactionId}/reconciliation/confirm`, { method: "POST" }),
  rejectBankReconciliation: (bankTransactionId: number) =>
    request<ReconciliationResult>(`/transactions/bank/${bankTransactionId}/reconciliation/reject`, { method: "POST" }),
  getReconciliationSuggestions: () =>
    request<ReconciliationSuggestion[]>("/transactions/reconciliation/suggestions"),
  confirmSelectedBankReconciliation: (bankTransactionId: number, transactionId: number) =>
    request<ReconciliationResult>(`/transactions/bank/${bankTransactionId}/reconciliation/${transactionId}/confirm`, { method: "POST" }),
  rejectSelectedBankReconciliation: (bankTransactionId: number, transactionId: number) =>
    request<ReconciliationResult>(`/transactions/bank/${bankTransactionId}/reconciliation/${transactionId}/reject`, { method: "POST" }),
  confirmHighConfidenceReconciliations: () =>
    request<ReconciliationBatchResult>("/transactions/reconciliation/confirm-high-confidence", { method: "POST" }),

  getAccounts: (includeInactive = false) => request<Account[]>(`/accounts?incluir_inativas=${includeInactive}`),
  createAccount: (payload: { nome: string; tipo: AccountType; saldo_inicial: number }) =>
    request<Account>("/accounts", { method: "POST", body: JSON.stringify(payload) }),
  updateAccount: (accountId: number, payload: { nome: string; tipo: AccountType; saldo_inicial: number }) =>
    request<Account>(`/accounts/${accountId}`, { method: "PUT", body: JSON.stringify(payload) }),
  setStatementBalance: (accountId: number, payload: { ativo: boolean; saldo_referencia?: number; data_referencia?: string; conta_reserva_id?: number | null }) =>
    request<Account>(`/accounts/${accountId}/statement-balance`, { method: "PUT", body: JSON.stringify(payload) }),
  updateAccountStatus: (accountId: number, ativo: boolean) =>
    request<Account>(`/accounts/${accountId}/status`, { method: "PATCH", body: JSON.stringify({ ativo }) }),
  setPrimaryAccount: (accountId: number) => request<Account>(`/accounts/${accountId}/primary`, { method: "PATCH" }),
  createOpenFinanceConnectToken: (connectionId?: number) =>
    request<{ connect_token: string; provider: "pluggy"; environment: "sandbox"; item_id?: string | null }>("/open-finance/connect-token", {
      method: "POST",
      body: JSON.stringify(connectionId ? { conexao_id: connectionId } : {}),
    }),
  completeOpenFinanceConnection: (itemId: string) =>
    request<OpenFinanceConnection>("/open-finance/connections/complete", {
      method: "POST",
      body: JSON.stringify({ item_id: itemId }),
    }),
  getOpenFinanceConnections: (includeAccounts = false) =>
    request<OpenFinanceConnection[]>(`/open-finance/connections${includeAccounts ? "?include=accounts" : ""}`),
  syncOpenFinanceConnection: (connectionId: number, requestNewData = false) =>
    request<OpenFinanceSyncResult>(`/open-finance/connections/${connectionId}/sync${requestNewData ? "?solicitar_dados_novos=true" : ""}`, {
      method: "POST",
    }),
  disconnectOpenFinance: (connectionId: number, deleteData: boolean) =>
    request<{ conexao_id: number; dados_apagados: boolean }>(`/open-finance/connections/${connectionId}?apagar_dados=${deleteData}`, { method: "DELETE" }),
  setBankTransactionCategory: (bankTransactionId: number, categoryId: number | null, applyToSimilar = false) =>
    request<{ transacao_bancaria_id: number; categoria_id: number | null; semelhantes_atualizados: number }>(`/open-finance/bank-transactions/${bankTransactionId}/category`, {
      method: "PATCH",
      body: JSON.stringify({ categoria_id: categoryId, aplicar_semelhantes: applyToSimilar }),
    }),
  getSimilarBankTransactions: (bankTransactionId: number) =>
    request<SimilarBankTransactions>(`/open-finance/bank-transactions/${bankTransactionId}/similar`),
  getCategoryRules: () => request<CategoryRule[]>("/categorization-rules"),
  deleteCategoryRule: (ruleId: number) => request<void>(`/categorization-rules/${ruleId}`, { method: "DELETE" }),
  undoBankReconciliation: (bankTransactionId: number) =>
    request<{ transacao_bancaria_id: number; status: string }>(`/transactions/bank/${bankTransactionId}/reconciliation/undo`, { method: "POST" }),
  /** The file goes as the raw body (OFX or CSV, up to 2 MB). */
  importStatement: async (accountId: number, file: File, confirm: boolean) => {
    const params = new URLSearchParams({ conta_id: String(accountId), nome_arquivo: file.name.slice(0, 120), confirmar: String(confirm) });
    const response = await fetch(`${API_URL}/api/open-finance/import?${params.toString()}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/octet-stream", "X-CSRF-Token": await getCsrfToken() },
      body: file,
    });
    if (!response.ok) {
      if (response.status === 401) window.dispatchEvent(new Event("nivra:unauthorized"));
      throw await apiErrorFromResponse(response, "Não foi possível importar o extrato.");
    }
    return response.json() as Promise<StatementImportResult>;
  },
  getOpenFinanceExternalAccounts: (connectionId: number) =>
    request<OpenFinanceExternalAccount[]>(`/open-finance/connections/${connectionId}/accounts`),
  linkOpenFinanceExternalAccount: (externalAccountId: number, accountId: number) =>
    request<OpenFinanceAccountLink>(`/open-finance/external-accounts/${externalAccountId}/link`, {
      method: "PATCH",
      body: JSON.stringify({ conta_nivra_id: accountId }),
    }),
  createAccountFromOpenFinance: (externalAccountId: number) =>
    request<OpenFinanceAccountLink>(`/open-finance/external-accounts/${externalAccountId}/nivra-account`, {
      method: "POST",
    }),

  getTransfers: () => request<Transfer[]>("/transfers"),
  createTransfer: (payload: { conta_origem_id: number; conta_destino_id: number; valor: number; descricao: string; data: string; idempotency_key: string }) =>
    request<Transfer>("/transfers", { method: "POST", body: JSON.stringify(payload) }),
  updateTransfer: (transferId: number, payload: { conta_origem_id: number; conta_destino_id: number; valor: number; descricao: string; data: string }) =>
    request<Transfer>(`/transfers/${transferId}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteTransfer: (transferId: number) => request<void>(`/transfers/${transferId}`, { method: "DELETE" }),

  getCards: (includeInactive = true) => request<Card[]>(`/cards?incluir_inativos=${includeInactive}`),
  createCard: (payload: { nome: string; limite_total: number; dia_fechamento: number; dia_vencimento: number }) =>
    request<Card>("/cards", { method: "POST", body: JSON.stringify(payload) }),
  updateCard: (cardId: number, payload: { nome: string; limite_total: number; dia_fechamento: number; dia_vencimento: number }) =>
    request<Card>(`/cards/${cardId}`, { method: "PUT", body: JSON.stringify(payload) }),
  updateCardStatus: (cardId: number, ativo: boolean) =>
    request<Card>(`/cards/${cardId}/status`, { method: "PATCH", body: JSON.stringify({ ativo }) }),
  getCardInvoices: (cardId: number) => request<Invoice[]>(`/cards/${cardId}/invoices`),
  getInvoice: (invoiceId: number) => request<InvoiceDetail>(`/invoices/${invoiceId}`),
  createCardPurchase: (payload: { cartao_id: number; valor: number; descricao: string; categoria_id: number | null; data: string }) =>
    request<CardPurchase>("/card-purchases", { method: "POST", body: JSON.stringify(payload) }),
  updateCardPurchase: (purchaseId: number, payload: { cartao_id: number; valor: number; descricao: string; categoria_id: number | null; data: string }) =>
    request<CardPurchase>(`/card-purchases/${purchaseId}`, { method: "PUT", body: JSON.stringify(payload) }),
  deleteCardPurchase: (purchaseId: number) => request<void>(`/card-purchases/${purchaseId}`, { method: "DELETE" }),
  payInvoice: (invoiceId: number, accountId: number, paymentDate: string) =>
    request<InvoiceDetail>(`/invoices/${invoiceId}/pay`, { method: "POST", body: JSON.stringify({ conta_id: accountId, data: paymentDate }) }),

  getProfit: (dataInicio: string, dataFim: string) =>
    request<ProfitSummary>(`/dashboard/profit?data_inicio=${dataInicio}&data_fim=${dataFim}`),
  getRecurrences: () => request<Recurrence[]>("/recurrences"),
  createRecurrence: (payload: RecurrencePayload & { data_inicio: string }) =>
    request<Recurrence>("/recurrences", { method: "POST", body: JSON.stringify(payload) }),
  updateRecurrence: (id: number, payload: RecurrencePayload) =>
    request<Recurrence>(`/recurrences/${id}`, { method: "PUT", body: JSON.stringify(payload) }),
  setRecurrenceActive: (id: number, ativa: boolean) =>
    request<Recurrence>(`/recurrences/${id}/status`, { method: "PATCH", body: JSON.stringify({ ativa }) }),
  deleteRecurrence: (id: number) => request<void>(`/recurrences/${id}`, { method: "DELETE" }),
  materializeRecurrences: () => request<{ criadas: number }>("/recurrences/materialize", { method: "POST" }),
  getEvolution: (months: 6 | 12) => request<MonthlyEvolution>(`/insights/evolution?months=${months}`),
  getInsights: (dataInicio: string, dataFim: string) =>
    request<FinancialInsights>(`/insights?data_inicio=${dataInicio}&data_fim=${dataFim}`),
  getPublicInfo: () => request<PublicInfo>("/public/info"),
  reportClientError: (payload: { mensagem: string; rota: string; origem: "boundary" | "window" }) =>
    request<void>("/public/client-errors", { method: "POST", body: JSON.stringify(payload) }),
  sendFeedback: (payload: { tipo: "sugestao" | "problema" | "elogio"; mensagem: string; pagina: string }) =>
    request<void>("/feedback", { method: "POST", body: JSON.stringify(payload) }),
  updateProfile: (usuario: string) => request<User>("/auth/profile", { method: "PATCH", body: JSON.stringify({ usuario }) }),
  deleteAccount: (senha: string, confirmacao: string) =>
    request<void>("/auth/account", { method: "DELETE", body: JSON.stringify({ senha, confirmacao }) }),
  getLumiCapabilities: () => request<{ public_enabled: boolean }>("/lumi/capabilities"),
  sendLumiMessage: (message: string, history: LumiHistoryMessage[], signal?: AbortSignal, conversationId?: string) =>
    request<LumiResponse>("/lumi/message", {
      method: "POST",
      body: JSON.stringify({ message, history, conversation_id: conversationId ?? null }),
      signal,
    }),
  listLumiConversations: () => request<LumiConversationSummary[]>("/lumi/conversations"),
  createLumiConversation: (title?: string) => request<LumiConversationSummary>("/lumi/conversations", { method: "POST", body: JSON.stringify({ title: title ?? null }) }),
  getLumiConversation: (id: string) => request<LumiConversation>(`/lumi/conversations/${encodeURIComponent(id)}`),
  deleteLumiConversation: (id: string) => request<void>(`/lumi/conversations/${encodeURIComponent(id)}`, { method: "DELETE" }),
  clearLumiHistory: () => request<void>("/lumi/conversations", { method: "DELETE" }),
  listLumiMemories: () => request<LumiMemory[]>("/lumi/memories"),
  createLumiMemory: (category: LumiMemory["category"], content: string) => request<LumiMemory>("/lumi/memories", { method: "POST", body: JSON.stringify({ category, content }) }),
  deleteLumiMemory: (id: string) => request<void>(`/lumi/memories/${encodeURIComponent(id)}`, { method: "DELETE" }),
  clearLumiMemories: () => request<void>("/lumi/memories", { method: "DELETE" }),
  confirmLumiAction: (confirmationId: string) =>
    request<LumiActionConfirmationResponse>("/lumi/actions/confirm", {
      method: "POST", body: JSON.stringify({ confirmation_id: confirmationId }),
    }),
  cancelLumiAction: (confirmationId: string) =>
    request<LumiActionConfirmationResponse>("/lumi/actions/cancel", {
      method: "POST", body: JSON.stringify({ confirmation_id: confirmationId }),
    }),
  getReceivablesTotal: () => request<{ total: number }>("/dashboard/receivables/total"),
  getReceivablesByClient: () => request<ReceivableByClient[]>("/dashboard/receivables/by-client"),

  getSales: () => request<Sale[]>("/sales"),
  createSale: (payload: { cliente: string; tipo: string; valor_total: number; comentario: string; data: string }) =>
    request<Sale>("/sales", { method: "POST", body: JSON.stringify(payload) }),
  getClients: () => request<string[]>("/sales/clients"),
  getInstallmentsByClient: (cliente: string) => request<ClientInstallmentsResponse>(`/installments/by-client?cliente=${encodeURIComponent(cliente)}`),
  createInstallments: (payload: { venda_id: number; quantidade: number; valor: number; status: "pendente" | "pago"; data: string }) =>
    request("/installments", { method: "POST", body: JSON.stringify(payload) }),
  payInstallment: (parcelaId: number) => request<{ message: string }>(`/installments/${parcelaId}/pay`, { method: "POST" }),
};
