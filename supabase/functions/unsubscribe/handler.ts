// Unsubscribe. Only a POST can opt someone out. Opening a link is a GET, which is what email security
// scanners do, and a GET changes nothing here.
//   Person:       the company page posts {"t": token} after they press the button.
//   Mail program: posts List-Unsubscribe=One-Click to ?t=token (RFC 8058). No page, no redirect, no cookies.
import { sha256, TOKEN } from "../_shared/outreach.ts";

export type Deps = { site: string; optOut: (tokenHash: string, how: "button" | "one_click") => Promise<string> };

export function createUnsubscribeHandler(d: Deps) {
  const base = { "cache-control": "no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex", "vary": "origin" };
  return async (req: Request): Promise<Response> => {
    const cors: Record<string, string> = req.headers.get("origin") === d.site ? { "access-control-allow-origin": d.site, "access-control-allow-headers": "content-type", "access-control-allow-methods": "POST" } : {};
    const say = (status: number, result: string) => new Response(JSON.stringify({ result }), { status, headers: { ...base, ...cors, "content-type": "application/json" } });
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...base, ...cors } });
    if (req.method !== "POST") return say(405, "press_the_button");
    try {
      const type = req.headers.get("content-type") ?? "", q = new URL(req.url).searchParams.get("t");
      let token = "", how: "button" | "one_click" = "button";
      if (type.startsWith("application/json")) {
        const raw = await req.text();
        if (raw.length > 500) return say(413, "invalid");
        const b = JSON.parse(raw); token = typeof b?.t === "string" ? b.t : "";
      } else if (/^(application\/x-www-form-urlencoded|multipart\/form-data)/.test(type)) {
        if (Number(req.headers.get("content-length") ?? 0) > 2000) return say(413, "invalid");
        if ((await req.formData()).get("List-Unsubscribe") !== "One-Click") return say(400, "invalid");
        token = q ?? ""; how = "one_click";
      }
      if (!TOKEN.test(token)) return say(404, "invalid");
      const r = await d.optOut(await sha256(token), how);
      return r === "done" || r === "already" ? say(200, r) : say(404, "invalid");
    } catch (e) {
      if (e instanceof SyntaxError || e instanceof TypeError) return say(400, "invalid");
      console.error("unsubscribe failed");
      return say(503, "try_again"); // never tell someone they are off the list when that was not saved
    }
  };
}
