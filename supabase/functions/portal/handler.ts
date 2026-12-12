// Completion portal server logic (gcsafetygroup.com/complete). Split from index.ts so it can be tested.
//
// Actions (POST JSON):
//   briefing {briefing}                              -> public: title for a QR's briefing id (published quizzes only)
//   verify  {code, briefing?}                        -> company name, ID rule, that company's briefings (no answer key)
//   check   {code, briefing, name, employeeId, answers, lang, companyTyped}
//                                                    -> scores on the server; saves a failed attempt; returns wrong question numbers
//   submit  {...check fields, acknowledged: true}    -> all answers must be correct; saves the completion, emails the company
//
// The access code alone decides the company; the browser can never choose a company id. Wrong codes
// are rate limited per hashed IP. The answer key never leaves the server.

export type Question = { q: string; q_es?: string; choices: string[]; choices_es?: string[]; answer: number };
export type Company = { id: string; name: string; admin_emails: string[]; require_employee_id: boolean };
export type Video = { id: string; title: string };
export type Briefing = {
  id: string; title: string; title_es: string | null; category: string; version: number; questions: Question[]; videos?: Video[];
};
export type PortalRecord = {
  ref: string; kind: "attempt" | "completion"; company_id: string; company_name: string; company_name_typed: string | null;
  briefing_id: string; briefing_title: string; briefing_version: number; employee_name: string; employee_id: string | null;
  lang: "EN" | "ES"; videos: string[]; answers: unknown; score: number; total: number; passed: boolean; acknowledged: boolean;
  ack_text: string | null; submitted_at: string;
};

export interface PortalStore {
  companyByHash(hash: string): Promise<Company | null>;
  briefingsFor(companyId: string): Promise<Briefing[]>; // published quiz version only
  briefingTitle(id: string): Promise<{ id: string; title: string; title_es: string | null } | null>;
  recentFailures(ipHash: string, sinceIso: string): Promise<number>;
  addFailure(ipHash: string): Promise<void>;
  insertRecord(r: PortalRecord): Promise<void>;
  markNotified(ref: string, error: string | null): Promise<void>;
}

export type PortalDeps = {
  store: PortalStore;
  sendEmail: (to: string[], bcc: string[], subject: string, text: string) => Promise<void>;
  gcsgCopy: string[]; // GCSG's own inbox copy (the database row is the master record)
  site: string;
  now?: () => Date;
  log?: (msg: string, extra?: unknown) => void;
};

export const MAX_FAILS = 10;
export const FAIL_WINDOW_MIN = 15;
export const ACK_TEXT =
  "I confirm that I completed this safety briefing and answered the knowledge check myself. " +
  "I understand this is a record of completion and acknowledgment, not an OSHA certification.";
export const ACK_TEXT_ES =
  "Confirmo que completé esta charla de seguridad y respondí la evaluación yo mismo. " +
  "Entiendo que esto es un registro de finalización y reconocimiento, no una certificación de OSHA.";

export async function sha256hex(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** "gcsg 7k4m-2qxp" and "7K4M2QXP" both become "GCSG7K4M2QXP". */
export function normalizeCode(code: unknown): string | null {
  if (typeof code !== "string") return null;
  let c = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!c.startsWith("GCSG")) c = "GCSG" + c;
  return /^GCSG[A-Z0-9]{8}$/.test(c) ? c : null;
}

function clean(s: unknown, max: number): string | null {
  if (typeof s !== "string") return null;
  const t = s.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return t.length ? t.slice(0, max) : null;
}

function newRef(now: Date) {
  const a = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const r = crypto.getRandomValues(new Uint8Array(6));
  const d = now.toISOString().slice(2, 10).replace(/-/g, "");
  return `C${d}-` + [...r].map((x) => a[x % a.length]).join("");
}

export function createPortalHandler(d: PortalDeps) {
  const cors = {
    "Access-Control-Allow-Origin": d.site,
    "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
  const now = d.now ?? (() => new Date());
  const log = d.log ?? ((m: string, e?: unknown) => console.error(m, e));

  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
    try {
      return await handle(req);
    } catch (e) {
      log("portal failed", e);
      return json({ error: "Something went wrong on our side. Nothing was saved. Please try again in a minute." }, 500);
    }
  };

  async function authCompany(req: Request, code: unknown) {
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
    const ipHash = (await sha256hex("gcsg-portal|" + ip)).slice(0, 32);
    const since = new Date(now().getTime() - FAIL_WINDOW_MIN * 60_000).toISOString();
    if ((await d.store.recentFailures(ipHash, since)) >= MAX_FAILS) {
      return { err: json({ error: "Too many wrong codes. Wait 15 minutes, then try again or ask your supervisor for the code." }, 429) };
    }
    const n = normalizeCode(code);
    const company = n ? await d.store.companyByHash(await sha256hex(n)) : null;
    if (!company) {
      await d.store.addFailure(ipHash);
      return { err: json({ error: "That company access code was not found. Check it with your supervisor." }, 403) };
    }
    return { company };
  }

  async function handle(req: Request): Promise<Response> {
    let body: Record<string, unknown>;
    try {
      body = await req.json();
      if (!body || typeof body !== "object") throw new Error();
    } catch {
      return json({ error: "Bad request" }, 400);
    }
    const action = body.action;
    if (!["briefing", "verify", "check", "submit"].includes(action as string)) return json({ error: "Bad request" }, 400);
    const briefingId = typeof body.briefing === "string" ? body.briefing.trim().toUpperCase() : null;

    if (action === "briefing") {
      const b = briefingId && /^[A-Z]{2,10}[0-9]{3}$/.test(briefingId) ? await d.store.briefingTitle(briefingId) : null;
      return b ? json({ briefing: b }) : json({ error: "This briefing code was not found. You can still continue and pick your briefing." }, 404);
    }

    const a = await authCompany(req, body.code);
    if (a.err) return a.err;
    const company = a.company!;
    const briefings = await d.store.briefingsFor(company.id);

    if (action === "verify") {
      if (briefingId && !briefings.some((b) => b.id === briefingId)) {
        return json({ error: "Your company is not set up for this briefing yet. Check with your supervisor." }, 403);
      }
      return json({
        company: { name: company.name, requireEmployeeId: company.require_employee_id },
        briefings: briefings.map((b) => ({
          id: b.id, title: b.title, title_es: b.title_es, category: b.category, version: b.version, videos: b.videos ?? [],
          questions: b.questions.map((q) => ({ q: q.q, q_es: q.q_es ?? null, choices: q.choices, choices_es: q.choices_es ?? null })),
        })),
      });
    }

    // check / submit
    const briefing = briefings.find((b) => b.id === briefingId);
    if (!briefing) return json({ error: "That briefing is not set up for your company." }, 400);
    const name = clean(body.name, 120);
    if (!name || name.length < 2) return json({ error: "Enter your full name." }, 400);
    const employeeId = clean(body.employeeId, 60);
    if (company.require_employee_id && !employeeId) return json({ error: "Your company requires your employee ID." }, 400);
    const lang = body.lang === "ES" ? "ES" : "EN";
    // Optional, self reported: which of this category's videos the employee says they watched.
    const picked = Array.isArray(body.videos) ? body.videos.filter((x): x is string => typeof x === "string") : [];
    const videos = (briefing.videos ?? []).filter((v) => picked.includes(v.id)).map((v) => v.title);
    const answers = body.answers;
    if (!Array.isArray(answers) || answers.length !== briefing.questions.length) {
      return json({ error: "Answer every question." }, 400);
    }
    const wrong: number[] = [];
    const detail = briefing.questions.map((q, i) => {
      const pick = answers[i] as number;
      const ok = Number.isInteger(pick) && pick >= 0 && pick < q.choices.length && pick === q.answer;
      if (!ok) wrong.push(i + 1);
      const valid = Number.isInteger(pick) && pick >= 0 && pick < q.choices.length;
      return { n: i + 1, question: q.q, answer_given: valid ? q.choices[pick] : null, correct: ok };
    });
    const total = briefing.questions.length;
    const score = total - wrong.length;
    const at = now();
    const base = {
      company_id: company.id, company_name: company.name, company_name_typed: clean(body.companyTyped, 160),
      briefing_id: briefing.id, briefing_title: briefing.title, briefing_version: briefing.version,
      employee_name: name, employee_id: employeeId, lang: lang as "EN" | "ES", videos, answers: detail, score, total,
      submitted_at: at.toISOString(),
    };

    if (wrong.length) {
      await d.store.insertRecord({ ...base, ref: newRef(at), kind: "attempt", passed: false, acknowledged: false, ack_text: null });
      return json({ passed: false, score, total, wrong });
    }
    if (action === "check") return json({ passed: true, score, total, wrong: [] });

    if (body.acknowledged !== true) return json({ error: "Confirm the acknowledgment to submit." }, 400);
    const ref = newRef(at);
    const rec: PortalRecord = {
      ...base, ref, kind: "completion", passed: true, acknowledged: true,
      ack_text: lang === "ES" ? ACK_TEXT_ES : ACK_TEXT,
    };
    await d.store.insertRecord(rec); // the GCSG master record exists before any email is attempted

    let notifyError: string | null = null;
    try {
      if (!company.admin_emails.length && !d.gcsgCopy.length) throw new Error("no recipients");
      const to = company.admin_emails.length ? company.admin_emails : d.gcsgCopy;
      const bcc = company.admin_emails.length ? d.gcsgCopy : [];
      await d.sendEmail(to, bcc, `Safety briefing completed: ${name}, ${briefing.title}`, emailText(rec));
    } catch (e) {
      notifyError = String((e as Error)?.message ?? e).slice(0, 300);
      log("portal email failed", e);
    }
    await d.store.markNotified(ref, notifyError).catch((e) => log("portal markNotified failed", e));
    return json({ ok: true, ref, company: company.name, briefing: briefing.title, submittedAt: rec.submitted_at });
  }
}

export function emailText(r: PortalRecord) {
  const lines = [
    `Gulf Coast Safety Solutions: Employee Safety Briefing Completion`,
    ``,
    `Company: ${r.company_name}`,
    `Employee: ${r.employee_name}`,
    `Employee ID: ${r.employee_id ?? "not given"}`,
    `Safety category: ${r.briefing_title} (${r.briefing_id}, knowledge check version ${r.briefing_version})`,
    `Video(s) the employee reported watching: ${r.videos.length ? r.videos.join("; ") : "not given"}`,
    `Knowledge check: ${r.score} of ${r.total} correct`,
    `Submitted: ${new Date(r.submitted_at).toLocaleString("en-US", { timeZone: "America/Chicago" })} Central`,
    `Reference: ${r.ref}`,
    ``,
    `Answers:`,
    ...(r.answers as { n: number; question: string; answer_given: string | null }[]).map((a) => `${a.n}. ${a.question}\n   Answer: ${a.answer_given}`),
    ``,
    `Acknowledgment: ${r.ack_text}`,
    ``,
    `This record shows a submitted briefing completion and knowledge check. It does not prove the full video was watched and is not an OSHA certification.`,
  ];
  return lines.join("\n");
}
