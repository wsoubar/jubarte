import { useRef, useState } from "react";
import { Button } from "./components/ui/button";
import { Modal } from "./components/ui/dialog";
import { invoiceDates } from "./cards";
import { cents, dateLabel, money, today } from "./finance";
import {
  invoiceTotal,
  validateManualInvoice,
  validateInvoicePayment,
  type ManualInvoiceValues,
  type InvoicePaymentValues,
} from "./invoices";
import type { Card, CardInvoice, Ledger } from "./types";
import "./invoices.css";

export type InvoiceActions = {
  invoiceUncertain: boolean;
  onSaveInvoice: (values: ManualInvoiceValues, id?: string) => Promise<void>;
  onPayInvoice: (values: InvoicePaymentValues) => Promise<void>;
};

export function InvoicesPanel({
  ledger,
  card,
  initialInvoiceId,
  invoiceUncertain,
  onSaveInvoice,
  onPayInvoice,
}: InvoiceActions & { ledger: Ledger; card: Card; initialInvoiceId?: string }) {
  const [editor, setEditor] = useState<{ item?: CardInvoice } | null>(null);
  const [paying, setPaying] = useState<CardInvoice | null>(null);
  const [month, setMonth] = useState(
    ledger.invoices
      ?.find((invoice) => invoice.id === initialInvoiceId)
      ?.month.slice(0, 7) || "",
  );
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  const items = (ledger.invoices || [])
    .filter((invoice) => {
      if (
        invoice.card_id !== card.id ||
        (month && invoice.month.slice(0, 7) !== month)
      )
        return false;
      const paid = ledger.cardPayments?.some(
        (p) => p.invoice_id === invoice.id,
      );
      const empty = invoiceTotal(ledger, invoice) === 0;
      return (
        !status ||
        (status === "paid"
          ? paid
          : status === "empty"
            ? empty
            : !paid && !empty)
      );
    })
    .sort((a, b) => b.month.localeCompare(a.month));
  const visiblePage = Math.min(page, Math.max(1, Math.ceil(items.length / 10)));
  const canCreate =
    !card.archived &&
    ledger.categories.some((c) => c.kind === "expense" && !c.archived);
  async function mutate(action: () => Promise<void>, message: string) {
    if (lock.current || invoiceUncertain) return;
    lock.current = true;
    setBusy(true);
    try {
      await action();
      setEditor(null);
      setPaying(null);
      setMessage(message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <section
      className="panel invoices-panel"
      aria-label={"Faturas de " + card.name}
    >
      <div className="panel-heading">
        <div>
          <h2>Faturas · {card.name}</h2>
          <p>O mês identifica o fechamento da fatura.</p>
        </div>
        <Button
          disabled={!canCreate || busy || invoiceUncertain}
          onClick={() => {
            setMessage("");
            setEditor({});
          }}
        >
          Nova fatura manual
        </Button>
      </div>
      {invoiceUncertain && (
        <p className="notice" role="alert">
          A resposta de uma gravação não foi confirmada. Atualize a página e
          confira as faturas antes de tentar outra operação.
        </p>
      )}
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      <div className="invoice-filters">
        <label>
          Mês de fechamento
          <input
            type="month"
            value={month}
            onChange={(e) => {
              setMonth(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <label>
          Situação
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Todas</option>
            <option value="pending">Pendentes</option>
            <option value="paid">Pagas</option>
            <option value="empty">Sem parcelas</option>
          </select>
        </label>
        {(month || status) && (
          <Button
            variant="ghost"
            onClick={() => {
              setMonth("");
              setStatus("");
              setPage(1);
            }}
          >
            Limpar filtros
          </Button>
        )}
      </div>
      {!items.length && (
        <p className="cards-empty">Nenhuma fatura encontrada neste cartão.</p>
      )}
      <div className="invoice-list">
        {items
          .slice((visiblePage - 1) * 10, visiblePage * 10)
          .map((invoice) => {
            const payment = ledger.cardPayments?.find(
              (p) => p.invoice_id === invoice.id,
            );
            const total = invoiceTotal(ledger, invoice);
            const empty = total === 0;
            const overdue = !payment && !empty && invoice.due_date < today();
            const parts = (ledger.installments || []).filter(
              (p) => p.invoice_id === invoice.id,
            );
            return (
              <article
                key={invoice.id}
                id={"invoice-" + invoice.id}
                className="invoice-item"
                aria-label={"Fatura " + invoice.month.slice(0, 7)}
              >
                <div className="invoice-summary">
                  <div>
                    <h3>Fatura {invoice.month.slice(0, 7)}</h3>
                    <p>
                      {invoice.mode === "manual"
                        ? "Despesa única"
                        : "Compras detalhadas"}
                    </p>
                  </div>
                  <strong>{money(total)}</strong>
                </div>
                <p>
                  Fechamento: {dateLabel(invoice.closing_date)} · Vencimento:{" "}
                  {dateLabel(invoice.due_date)}
                </p>
                <span className={"pill " + (payment ? "paid" : "pending")}>
                  {payment
                    ? "Paga"
                    : empty
                      ? "Sem parcelas"
                      : overdue
                        ? "Vencida"
                        : "Pendente"}
                </span>
                {payment && (
                  <p>
                    Pagamento em {dateLabel(payment.paid_date)} ·{" "}
                    {
                      ledger.accounts.find((a) => a.id === payment.account_id)
                        ?.name
                    }{" "}
                    · {money(payment.amount_cents)}
                  </p>
                )}
                {empty && (
                  <p>
                    As parcelas pendentes foram retiradas. Datas e histórico da
                    fatura foram preservados.
                  </p>
                )}
                {invoice.mode === "manual" ? (
                  <p>
                    {invoice.description} ·{" "}
                    {
                      ledger.categories.find(
                        (c) => c.id === invoice.category_id,
                      )?.name
                    }
                  </p>
                ) : (
                  <details
                    className="invoice-details"
                    open={initialInvoiceId === invoice.id ? true : undefined}
                  >
                    <summary>Compras e parcelas ({parts.length})</summary>
                    <div className="invoice-table-wrap">
                      <table className="invoice-table">
                        <thead>
                          <tr>
                            <th>Compra</th>
                            <th>Parcela</th>
                            <th>Categoria</th>
                            <th>Valor</th>
                          </tr>
                        </thead>
                        <tbody>
                          {parts.map((part) => {
                            const purchase = ledger.purchases?.find(
                              (p) => p.id === part.purchase_id,
                            );
                            return (
                              <tr key={part.id}>
                                <td>
                                  {purchase?.description || "Compra"}
                                  {purchase?.archived ? " · cancelada" : ""}
                                </td>
                                <td>
                                  {part.number}/{purchase?.installment_count}
                                </td>
                                <td>
                                  {
                                    ledger.categories.find(
                                      (c) => c.id === purchase?.category_id,
                                    )?.name
                                  }
                                </td>
                                <td>{money(part.amount_cents)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </details>
                )}
                <div className="resource-actions">
                  {invoice.mode === "manual" && !payment && (
                    <Button
                      variant="ghost"
                      disabled={busy || invoiceUncertain || card.archived}
                      aria-label={"Editar fatura " + invoice.month.slice(0, 7)}
                      onClick={() => {
                        setMessage("");
                        setEditor({ item: invoice });
                      }}
                    >
                      Editar fatura
                    </Button>
                  )}
                  {!payment && !empty && (
                    <Button
                      variant="outline"
                      disabled={
                        busy ||
                        invoiceUncertain ||
                        !ledger.accounts.some((a) => !a.archived)
                      }
                      aria-label={"Pagar fatura " + invoice.month.slice(0, 7)}
                      onClick={() => {
                        setMessage("");
                        setPaying(invoice);
                      }}
                    >
                      Pagar fatura
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
      </div>
      {items.length > 10 && (
        <div className="resource-actions invoice-pagination">
          <Button
            variant="outline"
            disabled={visiblePage === 1}
            onClick={() => setPage(visiblePage - 1)}
          >
            Anterior
          </Button>
          <span>
            Página {visiblePage} de {Math.ceil(items.length / 10)}
          </span>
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
        title={editor?.item ? "Editar fatura manual" : "Nova fatura manual"}
        open={!!editor}
        onOpenChange={(open) => {
          if (!open && !busy) setEditor(null);
        }}
      >
        {editor && (
          <ManualInvoiceForm
            key={editor.item?.id || "new"}
            ledger={ledger}
            card={card}
            item={editor.item}
            busy={busy}
            uncertain={invoiceUncertain}
            onSave={(values) =>
              mutate(
                () => onSaveInvoice(values, editor.item?.id),
                "Fatura salva com sucesso.",
              )
            }
          />
        )}
      </Modal>
      <Modal
        title="Pagar fatura integral"
        open={!!paying}
        onOpenChange={(open) => {
          if (!open && !busy) setPaying(null);
        }}
      >
        {paying && (
          <PaymentForm
            key={paying.id}
            ledger={ledger}
            card={card}
            invoice={paying}
            busy={busy}
            uncertain={invoiceUncertain}
            onSave={(values) =>
              mutate(
                () => onPayInvoice(values),
                "Pagamento integral registrado. Histórico preservado.",
              )
            }
          />
        )}
      </Modal>
    </section>
  );
}

function ManualInvoiceForm({
  ledger,
  card,
  item,
  busy,
  uncertain,
  onSave,
}: {
  ledger: Ledger;
  card: Card;
  item?: CardInvoice;
  busy: boolean;
  uncertain: boolean;
  onSave: (values: ManualInvoiceValues) => Promise<void>;
}) {
  const [month, setMonth] = useState(
    item?.month.slice(0, 7) || today().slice(0, 7),
  );
  const [description, setDescription] = useState(
    item?.description || "Fatura " + card.name,
  );
  const [category, setCategory] = useState(
    item?.category_id ||
      ledger.categories.find((c) => c.kind === "expense" && !c.archived)?.id ||
      "",
  );
  const [amount, setAmount] = useState(
    item?.manual_cents
      ? (item.manual_cents / 100).toFixed(2).replace(".", ",")
      : "",
  );
  const [error, setError] = useState("");
  const values = (): ManualInvoiceValues => ({
    card_id: card.id,
    month,
    description: description.trim(),
    category_id: category,
    manual_cents: cents(amount.trim()),
  });
  let preview = "Informe um mês válido.";
  let invalid = "";
  try {
    const dates = item
      ? { closing: item.closing_date, due: item.due_date }
      : invoiceDates(month, card.closing_day, card.due_day);
    preview = `Fechamento em ${dateLabel(dates.closing)} e vencimento em ${dateLabel(dates.due)}.`;
    validateManualInvoice(ledger, values(), item?.id);
  } catch (e) {
    invalid = e instanceof Error ? e.message : "Confira os campos.";
  }
  return (
    <form
      className="invoice-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || uncertain) return;
        setError("");
        try {
          const data = values();
          validateManualInvoice(ledger, data, item?.id);
          await onSave(data);
        } catch (e) {
          setError(
            e instanceof Error
              ? e.message
              : "Não foi possível salvar a fatura.",
          );
        }
      }}
    >
      <fieldset disabled={busy || uncertain} className="invoice-fields">
        <label>
          Mês de fechamento
          <input
            type="month"
            required
            disabled={!!item}
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
        </label>
        <label>
          Valor da fatura (R$)
          <input
            inputMode="decimal"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0,00"
          />
        </label>
        <label className="full">
          Descrição
          <input
            required
            maxLength={100}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <label className="full">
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
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </label>
        <p className="muted full">
          {preview}{" "}
          {item
            ? "As datas e o modo desta fatura serão preservados."
            : "As datas seguem os dias definidos no cartão."}
        </p>
        <p className="muted full">
          A preferência em Configurações precisa permitir novas faturas como
          despesa única. Faturas existentes mantêm seu modo.
        </p>
        {invalid && (
          <p className="muted full" aria-live="polite">
            {invalid}
          </p>
        )}
        {error && (
          <p className="notice error full" role="alert">
            {error}
          </p>
        )}
        <Button className="full" type="submit" disabled={!!invalid}>
          {busy ? "Salvando…" : "Salvar fatura"}
        </Button>
      </fieldset>
    </form>
  );
}

function PaymentForm({
  ledger,
  card,
  invoice,
  busy,
  uncertain,
  onSave,
}: {
  ledger: Ledger;
  card: Card;
  invoice: CardInvoice;
  busy: boolean;
  uncertain: boolean;
  onSave: (values: InvoicePaymentValues) => Promise<void>;
}) {
  const accounts = ledger.accounts.filter((a) => !a.archived);
  const [account, setAccount] = useState(
    accounts.find((a) => a.id === card.account_id)?.id || accounts[0]?.id || "",
  );
  const [date, setDate] = useState(today());
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState("");
  const values: InvoicePaymentValues = {
    invoice_id: invoice.id,
    account_id: account,
    paid_date: date,
  };
  let invalid = "";
  try {
    validateInvoicePayment(ledger, values);
  } catch (e) {
    invalid = e instanceof Error ? e.message : "Confira os campos.";
  }
  return (
    <form
      className="invoice-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || uncertain || !confirmed) return;
        setError("");
        try {
          validateInvoicePayment(ledger, values);
          await onSave(values);
        } catch (e) {
          setError(
            e instanceof Error
              ? e.message
              : "Não foi possível registrar o pagamento.",
          );
        }
      }}
    >
      <p>
        Fatura {invoice.month.slice(0, 7)} · {card.name}
      </p>
      <p className="invoice-payment-total">
        Pagamento integral de{" "}
        <strong>{money(invoiceTotal(ledger, invoice))}</strong>
      </p>
      <fieldset disabled={busy || uncertain} className="invoice-fields">
        <label className="full">
          Conta de saída
          <select
            required
            value={account}
            onChange={(e) => {
              setAccount(e.target.value);
              setConfirmed(false);
            }}
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className="full">
          Data do pagamento
          <input
            type="date"
            required
            max={today()}
            min={accounts.find((a) => a.id === account)?.initial_date}
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setConfirmed(false);
            }}
          />
        </label>
        <p className="muted full">
          O valor integral sairá da conta escolhida. As compras e o pagamento
          representam uma única despesa. Após pagar, a fatura não poderá ser
          editada.
        </p>
        <label className="invoice-confirm full">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />
          Confirmo o pagamento integral desta fatura.
        </label>
        {invalid && (
          <p className="muted full" aria-live="polite">
            {invalid}
          </p>
        )}
        {error && (
          <p className="notice error full" role="alert">
            {error}
          </p>
        )}
        <Button
          className="full"
          type="submit"
          disabled={!confirmed || !!invalid}
        >
          {busy ? "Registrando…" : "Confirmar pagamento"}
        </Button>
      </fieldset>
    </form>
  );
}
