import { ArrowLeft, Check, FolderPlus, LockKeyhole, Pencil, Tags, Trash2, Wand2, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";

import { api } from "../../services/api";
import { useAuth } from "../../app/providers";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { useConfirm } from "../../components/ui/ConfirmDialog";
import { EmptyState } from "../../components/ui/EmptyState";
import { Feedback } from "../../components/ui/Feedback";
import { IconButton } from "../../components/ui/IconButton";
import { PageHeader } from "../../components/ui/PageHeader";
import { useFlash } from "../../components/ui/useFlash";
import type { Category, CategoryRule } from "../../types";
import { usePageTitle } from "../../hooks/usePageTitle";

export function CategoriesPage() {
  usePageTitle("Categorias");
  const { user } = useAuth();
  const { confirm, confirmDialog } = useConfirm();
  const success = useFlash();
  const [categories, setCategories] = useState<Category[]>([]);
  const [newCategory, setNewCategory] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [rules, setRules] = useState<CategoryRule[]>([]);
  const [rulesLoading, setRulesLoading] = useState(true);
  const [rulesError, setRulesError] = useState("");

  async function load() {
    if (!user) return;
    try {
      setLoading(true);
      setCategories(await api.getCategories());
      setError("");
      setLoadFailed(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar suas categorias.");
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }

  async function loadRules() {
    if (!user) return;
    try {
      setRulesLoading(true);
      setRules(await api.getCategoryRules());
      setRulesError("");
    } catch (err) {
      setRulesError(err instanceof Error ? err.message : "Não foi possível carregar as regras automáticas.");
    } finally {
      setRulesLoading(false);
    }
  }

  useEffect(() => {
    void load();
    void loadRules();
  }, [user?.id]);

  async function handleDeleteRule(rule: CategoryRule) {
    const ok = await confirm({
      title: "Apagar regra",
      message: <>Os lançamentos de <strong>{rule.chave}</strong> deixam de ir automaticamente para <strong>{rule.categoria}</strong> e voltam à categoria do banco. Você pode criar a regra de novo quando quiser.</>,
      confirmLabel: "Apagar regra",
    });
    if (!ok) return;
    try {
      setBusy(true);
      await api.deleteCategoryRule(rule.id);
      success.flash("Regra apagada.");
      await loadRules();
    } catch (err) {
      fail(err, "Não foi possível apagar a regra.");
    } finally {
      setBusy(false);
    }
  }

  function fail(err: unknown, fallback: string) {
    success.clear();
    setLoadFailed(false);
    setError(err instanceof Error ? err.message : fallback);
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newCategory.trim();
    if (!user || !name || busy) return;
    try {
      setBusy(true);
      await api.createCategory(name);
      setNewCategory("");
      setError("");
      success.flash(`Categoria “${name}” criada.`);
      await load();
    } catch (err) {
      fail(err, "Não foi possível criar a categoria.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSave(category: Category) {
    const name = editingName.trim();
    if (!user || !name || busy) return;
    try {
      setBusy(true);
      await api.updateCategory(category.id, name);
      setEditingId(null);
      setEditingName("");
      setError("");
      success.flash("Categoria renomeada.");
      await load();
    } catch (err) {
      fail(err, "Não foi possível atualizar a categoria.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(category: Category) {
    if (!user) return;
    const ok = await confirm({
      title: "Excluir categoria",
      message: <>Excluir a categoria <strong>{category.nome}</strong>? Só é possível excluir categorias que não estão em uso por transações ou orçamentos.</>,
      confirmLabel: "Excluir",
    });
    if (!ok) return;
    try {
      setBusy(true);
      await api.deleteCategory(category.id);
      setError("");
      success.flash(`Categoria “${category.nome}” excluída.`);
      await load();
    } catch (err) {
      fail(err, "Não foi possível remover a categoria.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-stack">
      <Link className="back-link" to="/settings"><ArrowLeft aria-hidden="true" size={17} />Configurações</Link>
      <PageHeader description="Use categorias para entender para onde seu dinheiro está indo." eyebrow="Configurações" title="Categorias" />
      {error ? <Feedback onDismiss={loadFailed ? undefined : () => setError("")} onRetry={loadFailed ? () => void load() : undefined}>{error}</Feedback> : null}
      {success.message ? <Feedback onDismiss={success.clear} tone="success">{success.message}</Feedback> : null}

      <div className="settings-detail-grid">
        <Card as="section">
          <div className="card-heading"><span className="section-kicker">Organização</span><h2>Nova categoria</h2></div>
          <form className="form-grid" onSubmit={handleCreate}>
            <label>Nome<input maxLength={120} onChange={(event) => setNewCategory(event.target.value)} placeholder="Ex.: Alimentação" required value={newCategory} /></label>
            <Button disabled={busy || !newCategory.trim()} type="submit"><FolderPlus aria-hidden="true" size={18} />{busy ? "Salvando..." : "Criar categoria"}</Button>
          </form>
        </Card>

        <Card as="section" className="category-list-card">
          <div className="card-heading card-heading-row"><div><span className="section-kicker">Categorias</span><h2>Suas categorias</h2></div><span className="count-badge">{loading ? "…" : categories.length}</span></div>
          {loading ? (
            <div className="category-list">{[1, 2, 3].map((item) => <span className="skeleton skeleton-row" key={item} />)}</div>
          ) : loadFailed ? null : categories.length === 0 ? (
            <EmptyState description="Crie categorias para separar seus gastos e receitas." icon={Tags} title="Nenhuma categoria criada" />
          ) : (
            <div className="category-list">
              {categories.map((category) => (
                <div className="category-row" key={category.id}>
                  <span className="category-symbol"><Tags aria-hidden="true" size={17} /></span>
                  {editingId === category.id ? (
                    <input
                      aria-label={`Novo nome para ${category.nome}`}
                      autoFocus
                      maxLength={120}
                      onChange={(event) => setEditingName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") { event.preventDefault(); void handleSave(category); }
                        if (event.key === "Escape") setEditingId(null);
                      }}
                      value={editingName}
                    />
                  ) : <strong>{category.nome}</strong>}
                  <div className="row-actions">
                    {editingId === category.id ? (
                      <>
                        <IconButton disabled={busy || !editingName.trim()} icon={Check} label={`Salvar ${editingName.trim() || category.nome}`} onClick={() => void handleSave(category)} />
                        <IconButton icon={X} label="Cancelar edição" onClick={() => setEditingId(null)} />
                      </>
                    ) : (
                      <IconButton icon={Pencil} label={`Editar ${category.nome}`} onClick={() => { setEditingId(category.id); setEditingName(category.nome); }} />
                    )}
                    {category.padrao ? (
                      <span aria-label={`${category.nome} é uma categoria padrão`} className="category-system-lock" role="img" title="Categoria padrão"><LockKeyhole aria-hidden="true" size={16} /></span>
                    ) : <IconButton disabled={busy} icon={Trash2} label={`Excluir ${category.nome}`} onClick={() => void handleDelete(category)} tone="danger" />}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card as="section" aria-labelledby="category-rules-title" className="category-list-card">
          <div className="card-heading card-heading-row"><div><span className="section-kicker">Automático</span><h2 id="category-rules-title">Regras de categoria</h2></div><span className="count-badge">{rulesLoading ? "…" : rules.length}</span></div>
          <p className="field-hint">Valem para lançamentos importados do banco ou de extratos, inclusive os próximos. Para criar uma, mude a categoria de um lançamento em Transações e marque "aplicar também aos outros".</p>
          {rulesError ? <Feedback onRetry={() => void loadRules()}>{rulesError}</Feedback> : null}
          {rulesLoading ? (
            <div className="category-list">{[1, 2].map((item) => <span className="skeleton skeleton-row" key={item} />)}</div>
          ) : rulesError ? null : rules.length === 0 ? (
            <EmptyState description="Gastos de supermercado, delivery e assinaturas já são reconhecidos sozinhos. Crie regras para o resto." icon={Wand2} title="Nenhuma regra criada" />
          ) : (
            <div className="category-list">
              {rules.map((rule) => (
                <div className="category-row category-rule-row" key={rule.id}>
                  <span className="category-symbol"><Wand2 aria-hidden="true" size={17} /></span>
                  <span>
                    <strong>{rule.chave}</strong>
                    <small>{rule.tipo === "entrada" ? "Recebimentos" : "Gastos"} → {rule.categoria}</small>
                  </span>
                  <div className="row-actions">
                    <IconButton disabled={busy} icon={Trash2} label={`Apagar regra de ${rule.chave}`} onClick={() => void handleDeleteRule(rule)} tone="danger" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
      {confirmDialog}
    </div>
  );
}
