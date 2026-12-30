// Send Approved. The database decides (outreach.claim_release), this file only carries the message.
// If the mail connection is missing, the answer is no and nothing is claimed.
import { buildMime, newToken, sha256 } from "../_shared/outreach.ts";

export type Version = { from_email: string; to_email: string; subject: string; body: string };
export type Settings = { postal_lines: string; page_url: string; one_click_url: string };
export type Deps = {
  ceo: (req: Request) => Promise<boolean>;
  claim: (draft: string, version: number, from: string) => Promise<{ release_id: string | null; blocks: string[] }>;
  load: (draft: string, version: number) => Promise<{ v: Version; s: Settings }>;
  addToken: (hash: string, email: string) => Promise<void>;
  finish: (release: string, ok: boolean, provider: string | null) => Promise<void>;
  /** null until a sending connection is approved. One per mailbox, so the wrong account can not carry it. */
  transport: ((from: string) => ((mime: string) => Promise<string>) | null) | null;
};

const say = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export function createSendHandler(d: Deps) {
  return async (req: Request): Promise<Response> => {
    if (req.method !== "POST") return say(405, { sent: false, blocks: ["post_only"] });
    let claimed: string | null = null;
    try {
      if (!(await d.ceo(req))) return say(403, { sent: false, blocks: ["not_ceo"] });
      const b = await req.json();
      if (typeof b?.draft !== "string" || !Number.isInteger(b?.version) || typeof b?.from !== "string") return say(400, { sent: false, blocks: ["bad_request"] });
      const send = d.transport?.(b.from.trim().toLowerCase()) ?? null;
      if (!send) return say(503, { sent: false, blocks: ["no_sending_connection"] });
      const c = await d.claim(b.draft, b.version, b.from);
      if (!c.release_id || c.blocks.length) return say(409, { sent: false, blocks: c.blocks.length ? c.blocks : ["check_failed"] });
      claimed = c.release_id;
      const { v, s } = await d.load(b.draft, b.version), token = newToken();
      const mime = buildMime({ from: v.from_email, to: v.to_email, subject: v.subject, body: v.body, postal: s.postal_lines, pageUrl: s.page_url, oneClickUrl: s.one_click_url, token });
      await d.addToken(await sha256(token), v.to_email); // the link works before the email leaves
      const id = await send(mime);
      await d.finish(claimed, true, id);
      return say(200, { sent: true });
    } catch {
      console.error("send failed");
      if (claimed) await d.finish(claimed, false, null).catch(() => {});
      return say(500, { sent: false, blocks: ["send_failed_check_by_hand"] }); // never tried again on its own
    }
  };
}
