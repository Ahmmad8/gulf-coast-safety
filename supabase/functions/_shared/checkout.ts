// Pure checkout rules shared by create-checkout and the tests. No network, no database.

export type Lang = "EN" | "ES" | "BOTH";
export type CartItem = { kind: "v" | "b"; id: string; lang: Lang };

export const LANGS: readonly Lang[] = ["EN", "ES", "BOTH"];

/** Files a purchase in this language needs. BOTH needs English and Spanish. */
export const needs = (lang: Lang): ("EN" | "ES")[] => (lang === "BOTH" ? ["EN", "ES"] : [lang]);

export type Product = { id: string; title_en: string; status: string; price_cents: number };
export type Bundle = { id: string; title_en: string; product_ids: string[]; price_cents: number; active: boolean };
export type Catalog = {
  products: Product[];
  bundles: Bundle[];
  /** Full video files that exist: product id -> languages with a video id. */
  media: Record<string, ("EN" | "ES")[]>;
};

export type CheckoutLine = { name: string; unit_amount: number };
export type BuildResult =
  | { ok: true; items: CartItem[]; lines: CheckoutLine[]; amount: number }
  | { ok: false; status: number; error: string };

const fail = (status: number, error: string): BuildResult => ({ ok: false, status, error });

/** Reads the raw request items. Rejects anything that is not a known kind and language. */
export function parseItems(raw: unknown): { ok: true; items: CartItem[] } | { ok: false; error: string } {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 50) {
    return { ok: false, error: "Your cart could not be read. Refresh and try again." };
  }
  const items: CartItem[] = [];
  for (const r of raw) {
    const it = r as Record<string, unknown>;
    if (!it || (it.kind !== "v" && it.kind !== "b") || typeof it.id !== "string" || !it.id) {
      return { ok: false, error: "Your cart could not be read. Refresh and try again." };
    }
    // Phase 1, review point 5: never substitute English for a missing or unknown language.
    if (typeof it.lang !== "string" || !LANGS.includes(it.lang as Lang)) {
      return { ok: false, error: "Choose English, Spanish or both for every item in your cart." };
    }
    items.push({ kind: it.kind, id: it.id, lang: it.lang as Lang });
  }
  return { ok: true, items };
}

/**
 * Prices the cart from the database catalog and refuses anything the site cannot deliver:
 * a topic must be live and have a full video file for every language bought.
 */
export function buildCheckout(items: CartItem[], cat: Catalog, bothCents: number): BuildResult {
  const lines: CheckoutLine[] = [];
  let amount = 0;
  const has = (pid: string, lang: Lang) => needs(lang).every((l) => (cat.media[pid] ?? []).includes(l));
  const langLabel = (l: Lang) => (l === "BOTH" ? "EN + ES" : l);

  for (const it of items) {
    if (it.kind === "v") {
      const p = cat.products.find((x) => x.id === it.id);
      if (!p || p.status !== "live") return fail(400, `"${p?.title_en ?? it.id}" is not available to buy yet.`);
      if (!has(p.id, it.lang)) return fail(400, `"${p.title_en}" is not available in ${langLabel(it.lang)} yet.`);
      const cents = p.price_cents + (it.lang === "BOTH" ? bothCents : 0);
      lines.push({ name: `${p.title_en} (${langLabel(it.lang)})`, unit_amount: cents });
      amount += cents;
    } else {
      const b = cat.bundles.find((x) => x.id === it.id);
      if (!b || !b.active) return fail(400, "That bundle is not available.");
      for (const pid of b.product_ids) {
        const p = cat.products.find((x) => x.id === pid);
        if (!p || p.status !== "live") {
          return fail(400, `"${b.title_en}" is not available to buy until every topic in it is finished.`);
        }
        if (!has(pid, it.lang)) {
          return fail(
            400,
            `"${b.title_en}" is not available in ${langLabel(it.lang)} until every topic has that video.`,
          );
        }
      }
      const cents = b.price_cents + (it.lang === "BOTH" ? bothCents * b.product_ids.length : 0);
      lines.push({ name: `${b.title_en} (${langLabel(it.lang)})`, unit_amount: cents });
      amount += cents;
    }
  }
  if (!lines.length) return fail(400, "Your cart is empty.");
  return { ok: true, items, lines, amount };
}
