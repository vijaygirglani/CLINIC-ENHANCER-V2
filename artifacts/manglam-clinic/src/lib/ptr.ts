/**
 * ptr.ts — what you paid for each medicine, and what you paid last time.
 *
 * PTR (price to retailer) is the one number a distributor can quietly move.
 * A bill total tells you nothing about it: ₹12,000 this month against
 * ₹11,400 last month could be more stock or the same stock dearer. Recording
 * the rate per item is what makes that visible.
 *
 * ── Deliberately separate from PurchaseBillItem ─────────────────────────
 * store.ts already has `PurchaseBillItem`, with batch numbers, expiry, GST,
 * discount and landing cost. That shape is for the full line-item entry the
 * app no longer uses — "new bills leave this empty". Forcing a price note
 * through it would mean filling eight fields to record one rate.
 *
 * So this is its own small record, in its own key, and nothing here touches
 * store.ts or the bill format. A bill saved with no price lines behaves
 * exactly as it does today.
 *
 * `cp_` prefix, so it travels with every backup.
 */

const KEY = "cp_ptr_history";

export interface PtrEntry {
  id: string;
  /** As typed, for display. */
  medicine: string;
  /** Normalised, for matching. */
  key: string;
  /** Price to retailer, per pack or strip as the doctor enters it. */
  ptr: number;
  /** Packs bought, if noted. */
  qty?: number;
  supplier: string;
  billNo?: string;
  /** ISO date of the bill. */
  billDate: string;
  /** Links back to the bill, so deleting the bill can clear these too. */
  billId?: number;
  note?: string;
  createdAt: string;
}

/** "tab. paracetamol  500MG " and "Tab Paracetamol 500mg" must match. */
export function medKey(name: string): string {
  return (name || "")
    .toLowerCase()
    .replace(/[.,/\\()\[\]-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function read(): PtrEntry[] {
  try {
    const rows = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(rows) ? rows.filter(r => r && r.key && typeof r.ptr === "number") : [];
  } catch {
    return [];
  }
}

function write(rows: PtrEntry[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(rows));
  } catch {
    /* storage full — the bill itself is already saved, which matters more */
  }
  try {
    window.dispatchEvent(new CustomEvent("cp-ptr-changed"));
  } catch {
    /* older browser — nothing depends on the event */
  }
}

export function subscribePtr(fn: () => void): () => void {
  window.addEventListener("cp-ptr-changed", fn);
  return () => window.removeEventListener("cp-ptr-changed", fn);
}

export function getAllEntries(): PtrEntry[] {
  return read();
}

export interface NewLine {
  medicine: string;
  ptr: number;
  qty?: number;
  note?: string;
}

/** Saves the price lines of one bill. Lines with no name or no rate are skipped. */
export function recordLines(
  lines: NewLine[],
  bill: { supplier: string; billNo?: string; billDate: string; billId?: number }
): number {
  const usable = lines.filter(l => l && l.medicine.trim() && Number(l.ptr) > 0);
  if (usable.length === 0) return 0;

  const stamp = new Date().toISOString();
  const rows = read();
  for (const l of usable) {
    rows.push({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      // Tidy the spacing as typed. The name shown later is whichever
      // spelling was used most recently, so "tab  paracetamol " should not
      // become the label for ever.
      medicine: l.medicine.trim().replace(/\s+/g, " "),
      key: medKey(l.medicine),
      ptr: Number(l.ptr),
      qty: l.qty && l.qty > 0 ? Number(l.qty) : undefined,
      supplier: bill.supplier,
      billNo: bill.billNo || undefined,
      billDate: bill.billDate,
      billId: bill.billId,
      note: l.note?.trim() || undefined,
      createdAt: stamp,
    });
  }
  write(rows);
  return usable.length;
}

/** Everything bought under one name, newest first. */
export function historyFor(name: string): PtrEntry[] {
  const k = medKey(name);
  if (!k) return [];
  return read()
    .filter(e => e.key === k)
    .sort((a, b) => b.billDate.localeCompare(a.billDate) || b.createdAt.localeCompare(a.createdAt));
}

/** The most recent purchase of this medicine, or null if it is new. */
export function lastPurchase(name: string): PtrEntry | null {
  return historyFor(name)[0] || null;
}

export interface PtrChange {
  last: PtrEntry;
  diff: number;
  pct: number;
  direction: "up" | "down" | "same";
}

/**
 * This rate against the last one paid.
 * Null when the medicine is new, or no rate has been typed yet.
 */
export function compareToLast(name: string, ptr: number): PtrChange | null {
  if (!ptr || ptr <= 0) return null;
  const last = lastPurchase(name);
  if (!last || !last.ptr) return null;

  const diff = ptr - last.ptr;
  const pct = (diff / last.ptr) * 100;
  // A rounding-level difference is not a price change worth flagging.
  const direction = Math.abs(diff) < 0.005 ? "same" : diff > 0 ? "up" : "down";
  return { last, diff, pct, direction };
}

/** Distinct medicine names already recorded, for the type-ahead list. */
export function knownMedicines(): string[] {
  const seen = new Map<string, string>();
  for (const e of read()) if (!seen.has(e.key)) seen.set(e.key, e.medicine);
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

export interface MedicineSummary {
  medicine: string;
  key: string;
  times: number;
  latest: PtrEntry;
  first: PtrEntry;
  lowest: PtrEntry;
  highest: PtrEntry;
  /** Change from the first recorded rate to the latest. */
  changePct: number;
  suppliers: string[];
}

/** One row per medicine, for the price-watch list. Dearest rise first. */
export function summaries(): MedicineSummary[] {
  const groups = new Map<string, PtrEntry[]>();
  for (const e of read()) {
    if (!groups.has(e.key)) groups.set(e.key, []);
    groups.get(e.key)!.push(e);
  }

  const out: MedicineSummary[] = [];
  for (const [key, rows] of groups) {
    rows.sort((a, b) => a.billDate.localeCompare(b.billDate) || a.createdAt.localeCompare(b.createdAt));
    const first = rows[0];
    const latest = rows[rows.length - 1];
    const byPrice = [...rows].sort((a, b) => a.ptr - b.ptr);
    out.push({
      medicine: latest.medicine,
      key,
      times: rows.length,
      latest,
      first,
      lowest: byPrice[0],
      highest: byPrice[byPrice.length - 1],
      changePct: first.ptr ? ((latest.ptr - first.ptr) / first.ptr) * 100 : 0,
      suppliers: [...new Set(rows.map(r => r.supplier).filter(Boolean))],
    });
  }

  return out.sort((a, b) => b.changePct - a.changePct || a.medicine.localeCompare(b.medicine));
}

/** Medicines whose latest rate is above the one before it. */
export function gotDearer(): MedicineSummary[] {
  return summaries().filter(s => {
    const h = historyFor(s.medicine);
    return h.length >= 2 && h[0].ptr > h[1].ptr;
  });
}

export function removeEntry(id: string): void {
  write(read().filter(e => e.id !== id));
}

/** Called when a bill is deleted, so its price lines go with it. */
export function removeForBill(billId: number): number {
  const rows = read();
  const keep = rows.filter(e => e.billId !== billId);
  const removed = rows.length - keep.length;
  if (removed > 0) write(keep);
  return removed;
}

/** Whole rupees print plain; paise print as two decimals, never "₹11.5". */
export const money = (n: number) => {
  const v = Math.round((n || 0) * 100) / 100;
  const decimals = Number.isInteger(v) ? 0 : 2;
  return "₹" + v.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
};
