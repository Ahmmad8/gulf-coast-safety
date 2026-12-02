// video-access logic, unchanged in behavior from platform-backend. Split out so it can be tested.
// Previews: anyone, for live products. Full videos: only a customer with an active entitlement
// for that language, or an active subscriber when the product is eligible.
//
// Entitlements are rebuilt from active purchase grants (see the Phase 1 migration), so a full
// refund, an open dispute or a lost dispute stops NEW links from being issued. A link already
// issued keeps working until it expires (2 hours for full videos, 30 minutes for previews).

export interface VideoStore {
  getProduct(id: string): Promise<{ status: string; subscription_eligible: boolean } | null>;
  getMedia(id: string, lang: string): Promise<{ bunny_video_id: string | null; bunny_preview_id: string | null } | null>;
  getUser(token: string): Promise<{ id: string } | null>;
  getEntitlement(userId: string, productId: string): Promise<{ lang: string } | null>;
  getSubscription(userId: string): Promise<{ status: string; current_period_end: string | null } | null>;
}

export type VideoDeps = {
  store: VideoStore;
  sign: (videoId: string, seconds: number) => Promise<string>;
  site: string;
  now?: () => Date;
  log?: (msg: string, extra?: unknown) => void;
};

export const PREVIEW_SECONDS = 60 * 30;
export const FULL_SECONDS = 60 * 60 * 2;

export function createVideoHandler(d: VideoDeps) {
  const cors = {
    "Access-Control-Allow-Origin": d.site,
    "Access-Control-Allow-Headers": "authorization, content-type, apikey",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
  const now = d.now ?? (() => new Date());

  const log = d.log ?? ((m: string, e?: unknown) => console.error(m, e));

  return async (req: Request): Promise<Response> => {
    try {
      return await handle(req);
    } catch (e) {
      // A database read failed. Fail closed (no link) but say so honestly and log it,
      // instead of telling the customer the video does not exist or is not theirs.
      log("video-access read failed", e);
      return json({ error: "We could not check your access right now. Try again in a minute." }, 500);
    }
  };

  async function handle(req: Request): Promise<Response> {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
    let productId: string, lang: string, mode: string;
    try {
      ({ productId, lang, mode } = await req.json());
      if (!productId || !["EN", "ES"].includes(lang) || !["preview", "full"].includes(mode)) throw new Error();
    } catch {
      return json({ error: "Bad request" }, 400);
    }

    const product = await d.store.getProduct(productId);
    if (!product || product.status !== "live") return json({ error: "This video has not been released yet." }, 404);
    const media = await d.store.getMedia(productId, lang);

    if (mode === "preview") {
      if (!media?.bunny_preview_id) return json({ error: "No preview in this language yet." }, 404);
      return json({ url: await d.sign(media.bunny_preview_id, PREVIEW_SECONDS) });
    }

    const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const user = token ? await d.store.getUser(token) : null;
    if (!user) return json({ error: "Sign in to watch the full video." }, 401);

    const ent = await d.store.getEntitlement(user.id, productId);
    let allowed = !!ent && (ent.lang === "BOTH" || ent.lang === lang);
    if (!allowed && product.subscription_eligible) {
      const sub = await d.store.getSubscription(user.id);
      allowed = !!sub && ["active", "trialing"].includes(sub.status) &&
        (!sub.current_period_end || new Date(sub.current_period_end) > now());
    }
    if (!allowed) return json({ error: "Your account does not include this video in this language." }, 403);
    if (!media?.bunny_video_id) return json({ error: "The video file has not been uploaded yet." }, 404);
    return json({ url: await d.sign(media.bunny_video_id, FULL_SECONDS) });
  }
}

/** Bunny Stream token-authenticated embed URL. */
export async function bunnySign(lib: string, key: string, videoId: string, seconds: number, now = Date.now()) {
  const expires = Math.floor(now / 1000) + seconds;
  const data = new TextEncoder().encode(key + videoId + expires);
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data)))
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  return `https://iframe.mediadelivery.net/embed/${lib}/${videoId}?token=${hash}&expires=${expires}`;
}
