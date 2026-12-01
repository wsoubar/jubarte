import { useState } from "react";
import { NavLink } from "react-router-dom";
import { Archive, CreditCard, Pencil, Plus, RotateCcw } from "lucide-react";
import { Button } from "./components/ui/button";
import { Modal } from "./components/ui/dialog";
import { PurchasesPanel, type PurchaseActions } from "./PurchasesPanel";
import { InvoicesPanel, type InvoiceActions } from "./InvoicesPanel";
import { invoiceDates } from "./cards";
import { dateLabel, today } from "./finance";
import type { Card, CardMode, Ledger } from "./types";

type CardValues = Pick<Card, "name" | "account_id" | "closing_day" | "due_day">;
export function CardsPage({
  ledger,
  accountFilter,
  onWrite,
  purchaseUncertain,
  onSavePurchase,
  onCancelPurchase,
  invoiceUncertain,
  onSaveInvoice,
  onPayInvoice,
  focusInvoiceId,
}: PurchaseActions &
  InvoiceActions & {
    focusInvoiceId: string;
    ledger: Ledger;
    accountFilter: string;
    onWrite: (
      type: "card",
      values: Record<string, unknown>,
      id?: string,
    ) => Promise<void>;
  }) {
  const [editor, setEditor] = useState<{ item?: Card; account: string } | null>(
    null,
  );
  const [purchaseCard, setPurchaseCard] = useState(
    () => ledger.invoices?.find((i) => i.id === focusInvoiceId)?.card_id || "",
  );
  const [showArchived, setShowArchived] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const accounts = ledger.accounts.filter(
    (a) => !accountFilter || a.id === accountFilter,
  );
  const activeAccount = accounts.find((a) => !a.archived);
  const cards = ledger.cards || [];
  const selectedCard =
    cards.find(
      (c) =>
        c.id === purchaseCard &&
        (!accountFilter || c.account_id === accountFilter),
    ) ||
    cards.find(
      (c) => (!accountFilter || c.account_id === accountFilter) && !c.archived,
    );
  async function archive(card: Card) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await onWrite("card", { archived: !card.archived }, card.id);
      setMessage(
        card.archived
          ? "Cartão restaurado."
          : "Cartão arquivado. O histórico foi preservado.",
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Não foi possível salvar o cartão.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="cards-page">
      <div className="panel cards-toolbar">
        <div>
          <h2>Seus cartões</h2>
          <p>Organizados por conta, com fechamento e vencimento próprios.</p>
        </div>
        <Button
          disabled={!activeAccount || busy}
          onClick={() => {
            setMessage("");
            setEditor({ account: activeAccount!.id });
          }}
        >
          <Plus size={17} /> Novo cartão
        </Button>
        <label className="cards-archived">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
          />{" "}
          Mostrar cartões arquivados
        </label>
        {accountFilter && (
          <NavLink to="/cartoes" className="text-link">
            Ver todas as contas
          </NavLink>
        )}
      </div>
      {!ledger.accounts.some((a) => !a.archived) && (
        <div className="notice">
          Cadastre ou restaure uma conta para adicionar cartões.{" "}
          <NavLink className="text-link" to="/contas">
            Ir para contas
          </NavLink>
        </div>
      )}
      {error && (
        <div className="notice error" role="alert">
          {error}
        </div>
      )}
      {message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}
      {accounts.map((account) => {
        const items = cards.filter(
          (c) => c.account_id === account.id && (showArchived || !c.archived),
        );
        return (
          <section
            className="panel card-account-group"
            key={account.id}
            aria-label={"Cartões de " + account.name}
          >
            <div className="panel-heading">
              <div>
                <h2>
                  {account.name}{" "}
                  {account.archived && (
                    <span className="muted">· Conta arquivada</span>
                  )}
                </h2>
                <p>
                  {items.length}{" "}
                  {items.length === 1 ? "cartão exibido" : "cartões exibidos"}
                </p>
              </div>
              <Button
                variant="outline"
                disabled={account.archived || busy}
                aria-label={"Adicionar cartão em " + account.name}
                onClick={() => setEditor({ account: account.id })}
              >
                <Plus size={15} /> Adicionar
              </Button>
            </div>
            {items.length ? (
              <div className="credit-card-grid">
                {items.map((card) => (
                  <article
                    className={
                      "credit-card-item" + (card.archived ? " archived" : "")
                    }
                    key={card.id}
                  >
                    <div className="credit-card-heading">
                      <CreditCard size={23} />
                      <span
                        className={
                          "pill " + (card.archived ? "pending" : "paid")
                        }
                      >
                        {card.archived ? "Arquivado" : "Ativo"}
                      </span>
                    </div>
                    <h3>{card.name}</h3>
                    <dl className="credit-card-dates">
                      <div>
                        <dt>Fechamento</dt>
                        <dd>Dia {card.closing_day}</dd>
                      </div>
                      <div>
                        <dt>Vencimento</dt>
                        <dd>Dia {card.due_day}</dd>
                      </div>
                    </dl>
                    <Button
                      variant="outline"
                      aria-label={"Compras de " + card.name}
                      onClick={() => {
                        setPurchaseCard(card.id);
                        document
                          .getElementById("card-purchases")
                          ?.scrollIntoView({
                            behavior: "smooth",
                            block: "start",
                          });
                      }}
                    >
                      Compras
                    </Button>
                    <Button
                      variant="outline"
                      aria-label={"Faturas de " + card.name}
                      onClick={() => {
                        setPurchaseCard(card.id);
                        document
                          .getElementById("card-invoices")
                          ?.scrollIntoView({
                            behavior: "smooth",
                            block: "start",
                          });
                      }}
                    >
                      Faturas
                    </Button>
                    <div className="resource-actions">
                      <Button
                        variant="ghost"
                        disabled={busy}
                        aria-label={"Editar " + card.name}
                        onClick={() =>
                          setEditor({ item: card, account: card.account_id })
                        }
                      >
                        <Pencil size={14} /> Editar
                      </Button>
                      <Button
                        variant="ghost"
                        disabled={busy}
                        aria-label={
                          (card.archived ? "Restaurar " : "Arquivar ") +
                          card.name
                        }
                        onClick={() => void archive(card)}
                      >
                        {card.archived ? (
                          <RotateCcw size={14} />
                        ) : (
                          <Archive size={14} />
                        )}
                        {card.archived ? "Restaurar" : "Arquivar"}
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="cards-empty">
                Nenhum cartão {showArchived ? "cadastrado" : "ativo"} nesta
                conta.
              </p>
            )}
          </section>
        );
      })}
      {!accounts.length && accountFilter && (
        <p className="notice">
          Conta não encontrada.{" "}
          <NavLink to="/cartoes">Ver todos os cartões</NavLink>
        </p>
      )}
      {selectedCard && (
        <div id="card-purchases">
          <div id="card-invoices">
            <InvoicesPanel
              key={"invoice-" + selectedCard.id}
              initialInvoiceId={focusInvoiceId}
              ledger={ledger}
              card={selectedCard}
              invoiceUncertain={invoiceUncertain}
              onSaveInvoice={onSaveInvoice}
              onPayInvoice={onPayInvoice}
            />
          </div>
          <PurchasesPanel
            key={selectedCard.id}
            ledger={ledger}
            card={selectedCard}
            purchaseUncertain={purchaseUncertain}
            onSavePurchase={onSavePurchase}
            onCancelPurchase={onCancelPurchase}
          />
        </div>
      )}
      <Modal
        title={editor?.item ? "Editar cartão" : "Novo cartão"}
        open={!!editor}
        onOpenChange={(open) => {
          if (!open && !busy) setEditor(null);
        }}
      >
        {editor && (
          <CardForm
            key={editor.item?.id || editor.account}
            ledger={ledger}
            item={editor.item}
            account={editor.account}
            busy={busy}
            onSave={async (values) => {
              setBusy(true);
              try {
                await onWrite("card", values, editor.item?.id);
                setEditor(null);
                setMessage("Cartão salvo com sucesso.");
              } finally {
                setBusy(false);
              }
            }}
          />
        )}
      </Modal>
    </div>
  );
}

function CardForm({
  ledger,
  item,
  account,
  busy,
  onSave,
}: {
  ledger: Ledger;
  item?: Card;
  account: string;
  busy: boolean;
  onSave: (values: CardValues) => Promise<void>;
}) {
  const [name, setName] = useState(item?.name || "");
  const [accountId, setAccountId] = useState(account);
  const [closing, setClosing] = useState(String(item?.closing_day || 28));
  const [due, setDue] = useState(String(item?.due_day || 10));
  const [error, setError] = useState("");
  const accounts = ledger.accounts.filter(
    (a) => !a.archived || a.id === item?.account_id,
  );
  let preview = "Informe dias de 1 a 31 para ver um exemplo.";
  try {
    const dates = invoiceDates(
      today().slice(0, 7),
      Number(closing),
      Number(due),
    );
    preview = `Exemplo deste mês: fechamento em ${dateLabel(dates.closing)} e vencimento em ${dateLabel(dates.due)}.`;
  } catch {
    /* A prévia acompanha a validade dos dias digitados. */
  }
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setError("");
        try {
          if (!name.trim() || name.trim().length > 100)
            throw new Error("Informe um nome de até 100 caracteres.");
          invoiceDates(today().slice(0, 7), Number(closing), Number(due));
          if (!accounts.some((a) => a.id === accountId))
            throw new Error("Selecione uma conta.");
          await onSave({
            name: name.trim(),
            account_id: accountId,
            closing_day: Number(closing),
            due_day: Number(due),
          });
        } catch (e) {
          setError(e instanceof Error ? e.message : "Não foi possível salvar.");
        }
      }}
    >
      <fieldset className="card-form-fields form-grid" disabled={busy}>
        <label className="full">
          Nome do cartão
          <input
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
        </label>
        <label className="full">
          Conta vinculada
          <select
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            required
          >
            {accounts.map((a) => (
              <option value={a.id} key={a.id}>
                {a.name}
                {a.archived ? " (arquivada)" : ""}
              </option>
            ))}
          </select>
        </label>
        <label>
          Dia de fechamento
          <input
            type="number"
            min={1}
            max={31}
            step={1}
            required
            value={closing}
            onChange={(e) => setClosing(e.target.value)}
          />
        </label>
        <label>
          Dia de vencimento
          <input
            type="number"
            min={1}
            max={31}
            step={1}
            required
            value={due}
            onChange={(e) => setDue(e.target.value)}
          />
        </label>
        <p className="full muted" aria-live="polite">
          {preview} Em meses menores, usamos o último dia. O vencimento sempre
          ocorre depois do fechamento.
        </p>
        {item && (
          <p className="full muted">
            Alterações de fechamento e vencimento valem para faturas ainda não
            criadas.
          </p>
        )}
        {error && (
          <div className="notice error full" role="alert">
            {error}
          </div>
        )}
        <Button className="full" type="submit">
          {busy ? "Salvando…" : "Salvar cartão"}
        </Button>
      </fieldset>
    </form>
  );
}

export function CardPreferences({
  mode,
  onSave,
}: {
  mode: CardMode;
  onSave: (mode: CardMode) => Promise<void>;
}) {
  const [selected, setSelected] = useState(mode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  return (
    <form
      className="card-preferences"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        setSaved(false);
        try {
          await onSave(selected);
          setSaved(true);
        } catch (e) {
          setError(
            e instanceof Error
              ? e.message
              : "Não foi possível salvar a preferência.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <fieldset disabled={busy}>
        <legend>Controle dos cartões</legend>
        <p>
          Escolha como deseja cadastrar novas faturas. Cada fatura existente
          mantém seu modo e seu histórico.
        </p>
        <label
          className={
            "card-mode-option" + (selected === "detailed" ? " selected" : "")
          }
        >
          <input
            type="radio"
            name="card-mode"
            value="detailed"
            checked={selected === "detailed"}
            onChange={() => {
              setSelected("detailed");
              setSaved(false);
            }}
          />
          <span>
            <strong>Compras detalhadas</strong>
            <small>Cadastre compras e parcelas para compor as faturas.</small>
          </span>
        </label>
        <label
          className={
            "card-mode-option" + (selected === "manual" ? " selected" : "")
          }
        >
          <input
            type="radio"
            name="card-mode"
            value="manual"
            checked={selected === "manual"}
            onChange={() => {
              setSelected("manual");
              setSaved(false);
            }}
          />
          <span>
            <strong>Fatura como despesa única</strong>
            <small>
              Informe o valor total da fatura, sem cadastrar cada compra.
            </small>
          </span>
        </label>
        <Button variant="outline" disabled={selected === mode} type="submit">
          {busy ? "Salvando…" : "Salvar preferência"}
        </Button>
      </fieldset>
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      {saved && <p role="status">Preferência salva.</p>}
    </form>
  );
}
