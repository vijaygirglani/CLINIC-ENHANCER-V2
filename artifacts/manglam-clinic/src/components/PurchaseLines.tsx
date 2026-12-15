/**
 * PurchaseLines — optional per-medicine rates on a purchase bill.
 *
 * Entirely optional, by design. The section starts closed, and a bill saved
 * without opening it is stored exactly as it is today. Nothing here can stop
 * a bill being saved: a half-filled row is simply ignored.
 *
 * What makes it worth typing: as soon as a medicine name matches something
 * bought before, the row shows what was paid last time and who it came from,
 * and the moment a rate is typed it says whether that is up or down. That is
 * the whole point — a distributor can raise one rate quietly, and a bill
 * total will never show it.
 */

import { useEffect, useMemo, useState } from "react";
import { Plus, X, TrendingUp, TrendingDown, Minus, History, ChevronDown, ChevronRight } from "lucide-react";
import { format } from "date-fns";
import { compareToLast, lastPurchase, knownMedicines, money, type NewLine } from "@/lib/ptr";

export interface DraftLine extends NewLine {
  /** Stable key for React while the row is being typed into. */
  rowId: string;
}

export function newRow(): DraftLine {
  return { rowId: Math.random().toString(36).slice(2, 9), medicine: "", ptr: 0, qty: undefined };
}

const prettyDate = (iso: string) => {
  try { return format(new Date(iso + "T00:00:00"), "d MMM yyyy"); } catch { return iso; }
};

export function PurchaseLines({
  lines,
  onChange,
  /** Names already in the medicine list, offered alongside past purchases. */
  inventoryNames = [],
}: {
  lines: DraftLine[];
  onChange: (lines: DraftLine[]) => void;
  inventoryNames?: string[];
}) {
  const [open, setOpen] = useState(lines.length > 0);

  // Reopen if the parent loads rows (e.g. editing a bill that has them).
  useEffect(() => { if (lines.length > 0) setOpen(true); }, [lines.length]);

  const suggestions = useMemo(() => {
    const all = [...knownMedicines(), ...inventoryNames];
    return [...new Set(all.map(s => s.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  }, [inventoryNames, open]);

  const update = (rowId: string, patch: Partial<DraftLine>) =>
    onChange(lines.map(l => (l.rowId === rowId ? { ...l, ...patch } : l)));

  const remove = (rowId: string) => onChange(lines.filter(l => l.rowId !== rowId));
  const add = () => onChange([...lines, newRow()]);

  const filled = lines.filter(l => l.medicine.trim() && Number(l.ptr) > 0).length;

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => { setOpen(true); if (lines.length === 0) onChange([newRow()]); }}
        className="w-full px-4 py-3 rounded-xl border-2 border-dashed border-slate-200 text-sm font-semibold text-slate-500 hover:border-primary hover:text-primary transition-colors inline-flex items-center justify-center gap-2"
      >
        <Plus className="w-4 h-4" />
        Add medicine rates — optional
      </button>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(false)}
        className="w-full flex items-center gap-2 px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-left"
      >
        <ChevronDown className="w-4 h-4 text-slate-400" />
        <span className="text-sm font-bold text-slate-700">Medicine rates</span>
        <span className="text-xs text-slate-400">
          optional{filled > 0 ? ` · ${filled} recorded` : ""}
        </span>
      </button>

      <div className="p-3 space-y-2.5">
        {lines.map(line => (
          <LineRow
            key={line.rowId}
            line={line}
            suggestions={suggestions}
            onChange={patch => update(line.rowId, patch)}
            onRemove={() => remove(line.rowId)}
            canRemove={lines.length > 1}
          />
        ))}

        <button
          type="button"
          onClick={add}
          className="text-sm font-semibold text-primary hover:underline inline-flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" /> Add another medicine
        </button>

        <p className="text-[11px] text-slate-400 leading-snug pt-1">
          Rate is the PTR you pay per pack or strip. Rows left blank are
          ignored — the bill saves either way.
        </p>
      </div>
    </div>
  );
}

function LineRow({
  line, suggestions, onChange, onRemove, canRemove,
}: {
  line: DraftLine;
  suggestions: string[];
  onChange: (patch: Partial<DraftLine>) => void;
  onRemove: () => void;
  canRemove: boolean;
}) {
  const listId = `meds-${line.rowId}`;
  const last = useMemo(
    () => (line.medicine.trim() ? lastPurchase(line.medicine) : null),
    [line.medicine]
  );
  const change = useMemo(
    () => (line.medicine.trim() ? compareToLast(line.medicine, Number(line.ptr)) : null),
    [line.medicine, line.ptr]
  );

  return (
    <div className="rounded-lg border border-slate-200 p-2.5 bg-white">
      <div className="grid grid-cols-[1fr_auto_auto_auto] gap-2 items-center">
        <input
          value={line.medicine}
          onChange={e => onChange({ medicine: e.target.value })}
          list={listId}
          placeholder="Medicine name"
          className="min-w-0 px-3 py-2 rounded-lg border border-slate-200 focus:border-primary focus:ring-2 focus:ring-primary/10 outline-none text-sm"
        />
        <datalist id={listId}>
          {suggestions.map(s => <option key={s} value={s} />)}
        </datalist>

        <div className="relative">
          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm">₹</span>
          <input
            type="number"
            inputMode="decimal"
            step="0.01"
            value={line.ptr || ""}
            onChange={e => onChange({ ptr: Number(e.target.value) })}
            placeholder="PTR"
            className="w-24 pl-6 pr-2 py-2 rounded-lg border border-slate-200 focus:border-primary focus:ring-2 focus:ring-primary/10 outline-none text-sm tabular-nums"
          />
        </div>

        <input
          type="number"
          inputMode="numeric"
          value={line.qty || ""}
          onChange={e => onChange({ qty: Number(e.target.value) || undefined })}
          placeholder="Qty"
          title="Packs bought (optional)"
          className="w-16 px-2 py-2 rounded-lg border border-slate-200 focus:border-primary focus:ring-2 focus:ring-primary/10 outline-none text-sm tabular-nums"
        />

        <button
          type="button"
          onClick={onRemove}
          disabled={!canRemove}
          title="Remove this row"
          className="p-2 rounded-lg text-slate-300 hover:text-rose-600 hover:bg-rose-50 transition-colors disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-300"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* what this medicine cost last time, and whether it has moved */}
      {last && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 pl-0.5 text-xs">
          <span className="text-slate-500 inline-flex items-center gap-1">
            <History className="w-3.5 h-3.5 text-slate-400" />
            Last {money(last.ptr)} · {prettyDate(last.billDate)}
            {last.supplier ? ` · ${last.supplier}` : ""}
          </span>

          {change && change.direction !== "same" && (
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold ${
              change.direction === "up"
                ? "bg-rose-100 text-rose-700"
                : "bg-emerald-100 text-emerald-700"
            }`}>
              {change.direction === "up"
                ? <TrendingUp className="w-3 h-3" />
                : <TrendingDown className="w-3 h-3" />}
              {change.direction === "up" ? "+" : "−"}{money(Math.abs(change.diff))}
              {" "}({change.pct > 0 ? "+" : ""}{change.pct.toFixed(1)}%)
              {change.direction === "up" ? " dearer" : " cheaper"}
            </span>
          )}

          {change && change.direction === "same" && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold bg-slate-100 text-slate-600">
              <Minus className="w-3 h-3" /> same rate
            </span>
          )}
        </div>
      )}

      {!last && line.medicine.trim().length > 1 && (
        <p className="text-xs text-slate-400 mt-2 pl-0.5 inline-flex items-center gap-1">
          <ChevronRight className="w-3 h-3" /> First time buying this — the rate
          is saved for next time.
        </p>
      )}
    </div>
  );
}

export default PurchaseLines;
