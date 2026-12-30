// The live opt out list, read only, for the private lead workbook. It answers GET with a CSV and can not change anything.
// Line 1 is a stamp: name, time in seconds, how many opt outs follow. The reader checks all 3, so an old,
// cut off or missing list is never mistaken for "nobody opted out".
import { sha256, TOKEN } from "../_shared/outreach.ts";

export type Row = { who: string; reason: string; source: string; at: Date };
export type Deps = { list: (keyHash: string) => Promise<Row[] | null>; now?: () => number };

const cell = (t: string) => `"${t.replace(/"/g, '""').replace(/[\r\n]+/g, " ")}"`;

export function createOptOutListHandler(d: Deps) {
  const say = (status: number, body: string) => new Response(body, { status, headers: { "content-type": status === 200 ? "text/csv; charset=utf-8" : "text/plain", "cache-control": "no-store", "x-robots-tag": "noindex", "referrer-policy": "no-referrer" } });
  return async (req: Request): Promise<Response> => {
    if (req.method !== "GET") return say(405, "get only");
    const key = new URL(req.url).searchParams.get("k") ?? "";
    if (!TOKEN.test(key)) return say(404, "not found");
    try {
      const rows = await d.list(await sha256(key));
      if (!rows) return say(404, "not found");
      const at = Math.floor((d.now ?? Date.now)() / 1000);
      return say(200, [`gcss-optouts,${at},${rows.length}`, ...rows.map((r) => [r.who, r.reason, r.source, r.at.toISOString().slice(0, 10)].map(cell).join(","))].join("\n") + "\n");
    } catch {
      console.error("opt out list failed");
      return say(503, "try again");
    }
  };
}
