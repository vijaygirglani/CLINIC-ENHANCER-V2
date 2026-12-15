/**
 * PriceWatch — every rate you have paid, per medicine.
 *
 * Opens from the Inventory page. The list is ordered by how much a medicine
 * has gone up since you first recorded it, so whatever is quietly getting
 * dearer is at the top rather than buried alphabetically.
 *
 * Reads only what purchase entry has saved. Nothing here writes, except the
 * single delete on one recorded rate.
 */

import { useMemo, useState } from "react";
import { format } from "date-fns";
import {
  X, Search, TrendingUp, TrendingDown, Minus, Trash2, ChevronDown, ChevronRight, Tag,
} from "lucide-react";
import { summaries, historyFor, removeEntry, money, type MedicineSummary, type PtrEntry } from "@/lib/ptr";

const prettyDate = (iso: string) => {
  try { return format(new Date(iso + "T00:00:00"), "d MMM yyyy"); } catch { return iso; }
};

export function PriceWatch({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [, setTick] = useState(0);
  const refresh = () => setTick(t => t + 1);

  const rows = useMemo(() => {
    const all = summaries();
    const q = query.trim().toLowerCase();
    return q ? all.filter(s => s.medicine.toLowerCase().includes(q)) : all;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, setTick]);

  const dearer = rows.filter(r => {
    const h = historyFor(r.medicine);
    return h.length >= 2 && h[0].ptr > h[1].ptr;
  }).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl flex flex-col max-h-[92vh]">

        <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-100 shrink-0">
          <div className="w-9 h-9 rounded-xl bg-amber-500 flex items-center justify-center shrink-0">
            <Tag className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-bold text-slate-900">Medicine rates</p>
            <p className="text-xs text-slate-500">
              What you have paid, and what has moved since.
            </p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-slate-100 shrink-0 space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              autoFocus
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search a medicine..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 focus:border-primary focus:ring-4 focus:ring-primary/10 outline-none text-sm"
            />
          </div>
          {dearer > 0 && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              <strong>{dearer}</strong> {dearer === 1 ? "medicine costs" : "medicines cost"} more
              than the time before. Tap one to see every rate you have paid.
            </p>
          )}
        </div>

        <div className="overflow-y-auto flex-1 p-3">
          {rows.length === 0 ? (
            <div className="p-10 text-center">
              <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-4">
                <Tag className="w-7 h-7" />
              </div>
              <p className="font-semibold text-slate-700">
                {query ? "Nothing matches that" : "No rates recorded yet"}
              </p>
              <p className="text-slate-500 text-sm mt-1 max-w-sm mx-auto">
                {query
                  ? "Try part of the name."
                  : "Add medicine rates while entering a purchase bill and they will build up here."}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {rows.map(s => (
                <SummaryRow
                  key={s.key}
                  s={s}
                  open={openKey === s.key}
                  onToggle={() => setOpenKey(openKey === s.key ? null : s.key)}
                  onChanged={refresh}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function SummaryRow({
  s, open, onToggle, onChanged,
}: {
  s: MedicineSummary; open: boolean; onToggle: () => void; onChanged: () => void;
}) {
  const history = useMemo(() => historyFor(s.medicine), [s.medicine, open, onChanged]);
  const lastMove = history.length >= 2 ? history[0].ptr - history[1].ptr : 0;

  return (
    <div className={`rounded-xl border overflow-hidden ${
      lastMove > 0 ? "border-rose-200 bg-rose-50/40" : "border-slate-200 bg-white"}`}>
      <button
        onClick={onToggle}
        className="w-full flex items-center gap-3 px-3.5 py-3 text-left hover:bg-slate-50/60 transition-colors"
      >
        {open ? <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
              : <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />}

        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-slate-800 text-sm truncate">{s.medicine}</span>
          <span className="block text-xs text-slate-500 truncate">
            {s.times} {s.times === 1 ? "purchase" : "purchases"}
            {s.suppliers.length > 0 ? ` · ${s.suppliers.join(", ")}` : ""}
          </span>
        </span>

        <span className="text-right shrink-0">
          <span className="block font-bold text-slate-900 tabular-nums">{money(s.latest.ptr)}</span>
          <span className="block text-[10px] text-slate-400">{prettyDate(s.latest.billDate)}</span>
        </span>

        {s.times > 1 && (
          <span className={`shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs font-bold ${
            s.changePct > 0.05 ? "bg-rose-100 text-rose-700"
              : s.changePct < -0.05 ? "bg-emerald-100 text-emerald-700"
              : "bg-slate-100 text-slate-600"
          }`}>
            {s.changePct > 0.05 ? <TrendingUp className="w-3 h-3" />
              : s.changePct < -0.05 ? <TrendingDown className="w-3 h-3" />
              : <Minus className="w-3 h-3" />}
            {s.changePct > 0 ? "+" : ""}{s.changePct.toFixed(1)}%
          </span>
        )}
      </button>

      {open && (
        <div className="border-t border-slate-200 bg-white px-3.5 py-3">
          {s.times > 1 && (
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-600 mb-3">
              <span>Lowest <strong className="text-emerald-700">{money(s.lowest.ptr)}</strong>
                <span className="text-slate-400"> · {prettyDate(s.lowest.billDate)}</span></span>
              <span>Highest <strong className="text-rose-700">{money(s.highest.ptr)}</strong>
                <span className="text-slate-400"> · {prettyDate(s.highest.billDate)}</span></span>
            </div>
          )}

          <div className="space-y-1">
            {history.map((e, i) => {
              const prev = history[i + 1];
              const diff = prev ? e.ptr - prev.ptr : 0;
              return (
                <div key={e.id} className="flex items-center gap-3 py-1.5 border-b border-slate-50 last:border-0">
                  <span className="w-24 shrink-0 text-xs text-slate-500">{prettyDate(e.billDate)}</span>
                  <span className="min-w-0 flex-1 text-xs text-slate-600 truncate">
                    {e.supplier || "—"}
                    {e.billNo ? <span className="text-slate-400"> · {e.billNo}</span> : null}
                    {e.qty ? <span className="text-slate-400"> · {e.qty} pack{e.qty === 1 ? "" : "s"}</span> : null}
                  </span>
                  <span className="shrink-0 font-bold text-sm text-slate-900 tabular-nums">{money(e.ptr)}</span>
                  <span className={`w-20 text-right shrink-0 text-xs font-semibold tabular-nums ${
                    diff > 0 ? "text-rose-600" : diff < 0 ? "text-emerald-600" : "text-slate-300"
                  }`}>
                    {prev ? (diff > 0 ? `+${money(diff)}` : diff < 0 ? `−${money(Math.abs(diff))}` : "—") : ""}
                  </span>
                  <button
                    onClick={() => {
                      if (!confirm(`Remove this recorded rate of ${money(e.ptr)} on ${prettyDate(e.billDate)}?`)) return;
                      removeEntry(e.id);
                      onChanged();
                    }}
                    title="Remove this entry"
                    className="shrink-0 p-1 rounded text-slate-300 hover:text-rose-600 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default PriceWatch;
