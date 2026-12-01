import { useRef, useState } from "react";
import { Button } from "./components/ui/button";
import { Modal } from "./components/ui/dialog";
import { firstInvoiceMonth } from "./cards";
import { cents, dateLabel, money, today } from "./finance";
import {
  purchaseHasPayment,
  purchasePreview,
  type PurchaseValues,
} from "./purchases";
import type { Card, CardPurchase, Ledger } from "./types";

export type PurchaseActions = {
  purchaseUncertain: boolean;
  onSavePurchase: (values: PurchaseValues, id?: string) => Promise<void>;
  onCancelPurchase: (id: string) => Promise<void>;
};

export function PurchasesPanel({
  ledger,
  card,
  purchaseUncertain,
  onSavePurchase,
  onCancelPurchase,
}: PurchaseActions & { ledger: Ledger; card: Card }) {
  const [editor, setEditor] = useState<{ item?: CardPurchase } | null>(null);
  const [cancel, setCancel] = useState<CardPurchase | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [showCancelled, setShowCancelled] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const items = (ledger.purchases || [])
    .filter(
      (p) =>
        p.card_id === card.id &&
        (showCancelled || !p.archived) &&
        p.description
          .toLocaleLowerCase("pt-BR")
          .includes(search.toLocaleLowerCase("pt-BR")),
    )
    .sort(
      (a, b) =>
        b.purchase_date.localeCompare(a.purchase_date) ||
        a.description.localeCompare(b.description),
    );
  const visiblePage = Math.min(page, Math.max(1, Math.ceil(items.length / 10)));
  const canCreate =
    !card.archived &&
    ledger.categories.some((c) => c.kind === "expense" && !c.archived);
  async function save(values: PurchaseValues, id?: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await onSavePurchase(values, id);
      setEditor(null);
      setMessage(
        id
          ? "Compra atualizada. Parcelas pendentes recalculadas."
          : "Compra cadastrada. Parcelas anteriores não foram lançadas novamente.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function cancelPurchase() {
    if (!cancel || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await onCancelPurchase(cancel.id);
      setCancel(null);
      setMessage(
        "Compra cancelada. Parcelas pendentes retiradas; histórico pago preservado.",
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Não foi possível cancelar a compra.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <section
      className="panel purchases-panel"
      aria-label={"Compras de " + card.name}
    >
      <div className="panel-heading">
        <div>
          <h2>Compras · {card.name}</h2>
          <p>À vista ou parceladas, inclusive compras já em andamento.</p>
        </div>
        <Button
          disabled={!canCreate || busy || purchaseUncertain}
          onClick={() => {
            setMessage("");
            setEditor({});
          }}
        >
          Nova compra
        </Button>
      </div>
      {card.archived && (
        <p className="notice">
          Cartão arquivado: o histórico continua disponível. Restaure o cartão
          para cadastrar ou editar compras.
        </p>
      )}
      {!ledger.categories.some((c) => c.kind === "expense" && !c.archived) && (
        <p className="notice">
          Cadastre uma categoria de despesa ativa para adicionar compras.
        </p>
      )}
      {ledger.preferences?.find((p) => p.user_id === card.user_id)
        ?.card_mode === "manual" && (
        <p className="notice">
          Sua preferência é fatura como despesa única. Compras só podem usar
          faturas detalhadas já existentes; para novas faturas detalhadas,
          altere a preferência em Configurações.
        </p>
      )}
      {purchaseUncertain && (
        <p className="notice" role="alert">
          A resposta de uma gravação não foi confirmada. Atualize a página para
          conferir a lista antes de cadastrar ou editar outra compra.
        </p>
      )}
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      <div className="purchase-filters">
        <label>
          Buscar compra
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Descrição"
          />
        </label>
        <label className="cards-archived">
          <input
            type="checkbox"
            checked={showCancelled}
            onChange={(e) => {
              setShowCancelled(e.target.checked);
              setPage(1);
            }}
          />{" "}
          Mostrar compras canceladas
        </label>
      </div>
      {!items.length && (
        <p className="cards-empty">Nenhuma compra encontrada neste cartão.</p>
      )}
      <div className="purchase-list">
        {items.slice((visiblePage - 1) * 10, visiblePage * 10).map((item) => {
          const paid = purchaseHasPayment(ledger, item.id);
          const parts = (ledger.installments || []).filter(
            (i) => i.purchase_id === item.id,
          );
          const paidIds = new Set(
            (ledger.cardPayments || []).map((p) => p.invoice_id),
          );
          const pending = parts.filter((i) => !paidIds.has(i.invoice_id));
          return (
            <article
              className="purchase-item"
              key={item.id}
              aria-label={item.description}
            >
              <div className="purchase-summary">
                <div>
                  <h3>{item.description}</h3>
                  <p>
                    {dateLabel(item.purchase_date)} ·{" "}
                    {
                      ledger.categories.find((c) => c.id === item.category_id)
                        ?.name
                    }
                  </p>
                </div>
                <strong>{money(item.total_cents)}</strong>
              </div>
              <p>
                {item.installment_count}{" "}
                {item.installment_count === 1 ? "parcela" : "parcelas"} ·{" "}
                {item.previous_paid} anteriores já pagas · {pending.length}{" "}
                pendentes (
                {money(pending.reduce((sum, i) => sum + i.amount_cents, 0))})
              </p>
              {item.archived ? (
                <span className="pill pending">
                  Cancelada · histórico preservado
                </span>
              ) : (
                <div className="resource-actions">
                  <Button
                    variant="ghost"
                    disabled={
                      busy || paid || card.archived || purchaseUncertain
                    }
                    aria-label={"Editar compra " + item.description}
                    onClick={() => {
                      setMessage("");
                      setEditor({ item });
                    }}
                  >
                    Editar compra
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={busy || !pending.length}
                    aria-label={"Cancelar compra " + item.description}
                    onClick={() => {
                      setError("");
                      setCancel(item);
                    }}
                  >
                    Cancelar pendências
                  </Button>
                </div>
              )}
              {paid && (
                <p className="muted">
                  Há parcelas pagas neste sistema. A edição está bloqueada; o
                  cancelamento preserva essas parcelas.
                </p>
              )}
              <details className="purchase-details">
                <summary>Ver parcelas ({parts.length})</summary>
                <InstallmentList ledger={ledger} item={item} />
              </details>
            </article>
          );
        })}
      </div>
      {items.length > 10 && (
        <div className="pagination">
          <span>
            {items.length} compras · página {visiblePage}
          </span>
          <Button
            variant="outline"
            disabled={visiblePage <= 1}
            onClick={() => setPage(visiblePage - 1)}
          >
            Anterior
          </Button>
          <Button
            variant="outline"
            disabled={visiblePage * 10 >= items.length}
            onClick={() => setPage(visiblePage + 1)}
          >
            Próxima
          </Button>
        </div>
      )}
      <Modal
        title={editor?.item ? "Editar compra" : "Nova compra no cartão"}
        open={!!editor}
        onOpenChange={(open) => {
          if (!open && !busy) setEditor(null);
        }}
      >
        {editor && (
          <PurchaseForm
            ledger={ledger}
            card={card}
            item={editor.item}
            busy={busy}
            uncertain={purchaseUncertain}
            onSave={(values) => save(values, editor.item?.id)}
          />
        )}
      </Modal>
      <Modal
        title="Cancelar parcelas pendentes"
        open={!!cancel}
        onOpenChange={(open) => {
          if (!open && !busy) setCancel(null);
        }}
      >
        {cancel && (
          <div className="purchase-cancel">
            <p>
              Cancelar as parcelas pendentes de{" "}
              <strong>{cancel.description}</strong>?
            </p>
            <p>
              A compra ficará no histórico como cancelada. Parcelas em faturas
              pagas e parcelas anteriores informadas não serão alteradas. Esta
              operação não registra estorno nem devolução.
            </p>
            {error && (
              <p className="notice error" role="alert">
                {error}
              </p>
            )}
            <div className="form-actions">
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => setCancel(null)}
              >
                Voltar
              </Button>
              <Button disabled={busy} onClick={() => void cancelPurchase()}>
                {busy ? "Cancelando…" : "Confirmar cancelamento"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
}

function InstallmentList({
  ledger,
  item,
}: {
  ledger: Ledger;
  item: CardPurchase;
}) {
  const parts = (ledger.installments || [])
    .filter((i) => i.purchase_id === item.id)
    .sort((a, b) => a.number - b.number);
  return (
    <div className="purchase-table-wrap">
      <table className="purchase-table">
        <thead>
          <tr>
            <th>Parcela</th>
            <th>Fatura (fechamento)</th>
            <th>Vencimento</th>
            <th>Valor</th>
            <th>Situação</th>
          </tr>
        </thead>
        <tbody>
          {parts.map((part) => {
            const invoice = ledger.invoices?.find(
              (i) => i.id === part.invoice_id,
            );
            const payment = ledger.cardPayments?.find(
              (p) => p.invoice_id === part.invoice_id,
            );
            return (
              <tr key={part.id}>
                <td>
                  {part.number}/{item.installment_count}
                </td>
                <td>{invoice?.month.slice(0, 7)}</td>
                <td>{invoice ? dateLabel(invoice.due_date) : "—"}</td>
                <td>{money(part.amount_cents)}</td>
                <td>{payment ? "Paga" : "Pendente"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!parts.length && (
        <p>Nenhuma parcela ativa. As pendências foram canceladas.</p>
      )}
    </div>
  );
}

function PurchaseForm({
  ledger,
  card,
  item,
  busy,
  uncertain,
  onSave,
}: {
  ledger: Ledger;
  card: Card;
  item?: CardPurchase;
  busy: boolean;
  uncertain: boolean;
  onSave: (values: PurchaseValues) => Promise<void>;
}) {
  const firstPart = (ledger.installments || [])
    .filter((i) => i.purchase_id === item?.id)
    .sort((a, b) => a.number - b.number)[0];
  const firstInvoice = ledger.invoices?.find(
    (i) => i.id === firstPart?.invoice_id,
  );
  const [description, setDescription] = useState(item?.description || "");
  const [date, setDate] = useState(item?.purchase_date || today());
  const [category, setCategory] = useState(
    item?.category_id ||
      ledger.categories.find((c) => c.kind === "expense" && !c.archived)?.id ||
      "",
  );
  const [total, setTotal] = useState(
    item ? (item.total_cents / 100).toFixed(2).replace(".", ",") : "",
  );
  const [count, setCount] = useState(String(item?.installment_count || 1));
  const [paid, setPaid] = useState(String(item?.previous_paid || 0));
  const [firstMonth, setFirstMonth] = useState(
    firstInvoice?.month.slice(0, 7) ||
      firstInvoiceMonth(today(), card.closing_day),
  );
  const [error, setError] = useState("");
  let preview: ReturnType<typeof purchasePreview> = [];
  let previewError = "";
  const values = (): PurchaseValues => ({
    card_id: card.id,
    description: description.trim(),
    category_id: category,
    purchase_date: date,
    total_cents: cents(total.trim()),
    installment_count: Number(count),
    previous_paid: Number(paid),
    first_month: firstMonth,
  });
  try {
    preview = purchasePreview(ledger, values(), item?.id);
  } catch (e) {
    previewError = e instanceof Error ? e.message : "Confira os campos.";
  }
  return (
    <form
      className="editor-form purchase-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || uncertain) return;
        setError("");
        try {
          const v = values();
          purchasePreview(ledger, v, item?.id);
          await onSave(v);
        } catch (e) {
          setError(
            e instanceof Error
              ? e.message
              : "Não foi possível salvar a compra.",
          );
        }
      }}
    >
      <fieldset disabled={busy || uncertain} className="purchase-fields">
        <label className="full">
          Descrição
          <input
            required
            maxLength={100}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <label>
          Data da compra
          <input
            type="date"
            required
            max={today()}
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              if (!item && e.target.value) {
                try {
                  setFirstMonth(
                    firstInvoiceMonth(e.target.value, card.closing_day),
                  );
                } catch {
                  /* Campo incompleto. */
                }
              }
            }}
          />
        </label>
        <label>
          Categoria
          <select
            required
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">Selecione</option>
            {ledger.categories
              .filter((c) => c.kind === "expense" && !c.archived)
              .map((c) => (
                <option value={c.id} key={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </label>
        <label>
          Valor total (R$)
          <input
            inputMode="decimal"
            required
            placeholder="1300,00"
            value={total}
            onChange={(e) => setTotal(e.target.value)}
          />
        </label>
        <label>
          Quantidade de parcelas
          <input
            type="number"
            min={1}
            max={1200}
            step={1}
            required
            value={count}
            onChange={(e) => setCount(e.target.value)}
          />
        </label>
        <label>
          Parcelas anteriores já pagas
          <input
            type="number"
            min={0}
            max={Math.max(0, Number(count) - 1)}
            step={1}
            required
            value={paid}
            onChange={(e) => setPaid(e.target.value)}
          />
        </label>
        <label>
          Primeira fatura pendente (mês de fechamento)
          <input
            type="month"
            required
            value={firstMonth}
            onChange={(e) => setFirstMonth(e.target.value)}
          />
        </label>
      </fieldset>
      <p className="muted">
        Informe o valor total original, incluindo as parcelas anteriores. As
        anteriores são apenas histórico e não alteram o saldo. A fatura é
        identificada pelo mês de fechamento; o vencimento pode cair no mês
        seguinte.
      </p>
      {preview.length > 0 ? (
        <div className="purchase-preview" aria-label="Prévia das parcelas">
          <h3>Prévia · {preview.length} parcelas pendentes</h3>
          <p>
            Total pendente:{" "}
            <strong>
              {money(preview.reduce((sum, i) => sum + i.amount_cents, 0))}
            </strong>
          </p>
          <div className="purchase-table-wrap">
            <table className="purchase-table">
              <thead>
                <tr>
                  <th>Parcela</th>
                  <th>Fechamento</th>
                  <th>Vencimento</th>
                  <th>Valor</th>
                </tr>
              </thead>
              <tbody>
                {preview.map((row) => (
                  <tr key={row.number}>
                    <td>
                      {row.number}/{row.count}
                    </td>
                    <td>{dateLabel(row.closing)}</td>
                    <td>{dateLabel(row.due)}</td>
                    <td>{money(row.amount_cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <p className="notice" aria-live="polite">
          {previewError}
        </p>
      )}
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {uncertain && (
        <p className="notice" role="alert">
          A resposta da gravação não foi confirmada. Feche este formulário e
          atualize a página para conferir a lista antes de tentar novamente.
        </p>
      )}
      <div className="form-actions">
        <Button type="submit" disabled={busy || uncertain || !preview.length}>
          {busy ? "Salvando…" : "Salvar compra"}
        </Button>
      </div>
    </form>
  );
}
