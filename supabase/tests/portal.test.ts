// Completion portal tests. Run with supabase/tests/run.sh (real migrations on local PostgreSQL 16).
// Covers: access codes, rate limiting, server side scoring, company routing of records and emails,
// and row level security between companies. Does not cover the Supabase gateway, real SMTP or the live site.
import postgres from "npm:postgres@3.4.5";
import { assert, assertEquals, assertMatch } from "jsr:@std/assert@1";
import { createPortalHandler, MAX_FAILS, normalizeCode, type PortalStore, sha256hex } from "../functions/portal/handler.ts";

const DB = Deno.env.get("GCS_TEST_DB") ?? "postgres://postgres@127.0.0.1:54329/postgres";
const sql = postgres(DB, { max: 4, onnotice: () => {} });
const opts = { sanitizeResources: false, sanitizeOps: false };
const ADMIN_A = "aaaaaaaa-0000-0000-0000-00000000000a";
const ADMIN_B = "bbbbbbbb-0000-0000-0000-00000000000b";
const GCSG = "cccccccc-0000-0000-0000-00000000000c";

const Q = (q: string, answer: number) => ({ q, choices: ["Yes", "No", "Maybe"], answer });
const TRENCH = [Q("Is a trench over 5 ft deep required to have protection?", 0), Q("Can you enter an unprotected trench for a minute?", 1),
  Q("Q3", 2), Q("Q4", 0), Q("Q5", 1)];
const RIGHT = [0, 1, 2, 0, 1];
const FORK = [Q("Wear the seatbelt?", 0), Q("F2", 0), Q("F3", 0), Q("F4", 0), Q("F5", 0)];
let codeA = "", codeB = "";
async function reset() {
  await sql`delete from portal_records`;
  await sql`delete from portal_code_failures`;
  await sql`delete from portal_company_briefings`;
  await sql`delete from portal_company_codes`;
  await sql`delete from portal_companies`;
  await sql`delete from portal_category_videos`;
  await sql`delete from portal_briefing_versions`;
  await sql`delete from portal_briefings`;
  await sql`insert into portal_briefings (id, title, category) values ('TRENCH001', 'Trench Collapse', 'Trenching'), ('FORK001', 'Forklift Tip Over', 'Forklifts'), ('FALL001', 'Fall Protection', 'Fall Protection')`;
  await sql`insert into portal_briefing_versions (briefing_id, version, questions, status) values
    ('TRENCH001', 1, ${sql.json(TRENCH)}, 'published'), ('FORK001', 1, ${sql.json(FORK)}, 'published'), ('FALL001', 1, ${sql.json(FORK)}, 'draft')`;
  await sql`insert into portal_category_videos (briefing_id, title) values ('TRENCH001', 'Trench Video One'), ('TRENCH001', 'Trench Video Two'), ('FORK001', 'Forklift Video')`;
  [{ c: codeA }] = await sql`select portal_create_company('Alpha Builders LLC', array['Owner@Alpha.test','safety@alpha.test'], true, array['TRENCH001','FALL001']) as c`;
  [{ c: codeB }] = await sql`select portal_create_company('Bravo Roofing', array['boss@bravo.test'], false, array['TRENCH001','FORK001']) as c`;
}
await sql`insert into auth.users (id, email) values (${ADMIN_A}, 'owner@alpha.test'), (${ADMIN_B}, 'BOSS@bravo.test'), (${GCSG}, 'admin@gcsg.test') on conflict do nothing`;
await sql`insert into profiles (id, email, is_admin) values (${GCSG}, 'admin@gcsg.test', true) on conflict (id) do update set is_admin = true`;

const store: PortalStore = {
  async companyByHash(h) {
    const [c] = await sql`select c.id, c.name, c.admin_emails, c.require_employee_id from portal_company_codes k
      join portal_companies c on c.id = k.company_id where k.code_hash = ${h} and c.active`;
    return c ? { ...c, admin_emails: c.admin_emails } as never : null;
  },
  async briefingsFor(id) { return await sql`select * from portal_company_quizzes(${id})` as never; },
  async briefingTitle(id) { const [b] = await sql`select * from portal_briefing_title(${id})`; return (b ?? null) as never; },
  async recentFailures(ip, since) {
    const [{ n }] = await sql`select count(*)::int n from portal_code_failures where ip_hash = ${ip} and at >= ${since}`;
    return n;
  },
  async addFailure(ip) { await sql`insert into portal_code_failures (ip_hash) values (${ip})`; },
  async insertRecord(r) { await sql`insert into portal_records ${sql({ ...r, answers: sql.json(r.answers as never), videos: sql.json(r.videos as never) } as never)}`; },
  async markNotified(ref, err) {
    await sql`update portal_records set notified_at = case when ${err}::text is null then now() end, notify_error = ${err} where ref = ${ref}`;
  },
};

type Mail = { to: string[]; bcc: string[]; subject: string; text: string };
function make(fail = false) {
  const sent: Mail[] = [];
  const h = createPortalHandler({
    store, site: "https://gcsafetygroup.com", gcsgCopy: ["records@gcsg.test"], log: () => {},
    sendEmail: async (to, bcc, subject, text) => { if (fail) throw new Error("smtp down"); sent.push({ to, bcc, subject, text }); },
  });
  const call = async (body: unknown, ip = "1.2.3.4") => {
    const r = await h(new Request("https://x/portal", { method: "POST", headers: { "x-forwarded-for": ip }, body: JSON.stringify(body) }));
    return { status: r.status, body: await r.json() };
  };
  return { call, sent };
}
const full = (code: string, extra: Record<string, unknown> = {}) =>
  ({ action: "submit", code, briefing: "trench001", name: "Juan Perez", employeeId: "E-77", answers: RIGHT, acknowledged: true, ...extra });

Deno.test({ name: "P1 access codes: format, hash only, flexible typing", ...opts, fn: async () => {
  await reset();
  assertMatch(codeA, /^GCSG-[A-HJ-KM-NP-Z2-9]{4}-[A-HJ-KM-NP-Z2-9]{4}$/);
  const [{ h }] = await sql`select k.code_hash h from portal_company_codes k join portal_companies c on c.id = k.company_id where c.name = 'Alpha Builders LLC'`;
  assertEquals(h, await sha256hex(normalizeCode(codeA)!));
  assertEquals(normalizeCode(codeA.toLowerCase().replace(/-/g, " ")), normalizeCode(codeA));
  assertEquals(normalizeCode(codeA.slice(5)), normalizeCode(codeA));
  const [{ e }] = await sql`select admin_emails e from portal_companies where name = 'Alpha Builders LLC'`;
  assertEquals(e.sort(), ["owner@alpha.test", "safety@alpha.test"]);
}});

Deno.test({ name: "P2 verify returns only that company's briefings and never the answer key", ...opts, fn: async () => {
  await reset();
  const { call } = make();
  const a = await call({ action: "verify", code: codeA });
  assertEquals(a.status, 200);
  assertEquals(a.body.company, { name: "Alpha Builders LLC", requireEmployeeId: true });
  assertEquals(a.body.briefings.map((b: { id: string }) => b.id), ["TRENCH001"]); // FALL001 is still a draft
  assert(!JSON.stringify(a.body).includes("answer"));
  const b = await call({ action: "verify", code: codeB });
  assertEquals(b.body.briefings.map((x: { id: string }) => x.id).sort(), ["FORK001", "TRENCH001"]);
}});

Deno.test({ name: "P3 company name alone or a wrong code never gets in; repeated failures are blocked", ...opts, fn: async () => {
  await reset();
  const { call } = make();
  assertEquals((await call({ action: "verify", code: "Alpha Builders LLC" })).status, 403);
  for (let i = 1; i < MAX_FAILS; i++) assertEquals((await call({ action: "verify", code: "GCSG-AAAA-AAAA" }, "9.9.9.9")).status, 403);
  assertEquals((await call({ action: "verify", code: "GCSG-AAAA-AAAA" }, "9.9.9.9")).status, 403);
  assertEquals((await call({ action: "verify", code: codeA }, "9.9.9.9")).status, 429); // even a right code waits out the block
  assertEquals((await call({ action: "verify", code: codeA }, "5.5.5.5")).status, 200);
}});

Deno.test({ name: "P4 wrong answers are scored on the server, saved as an attempt, and must be retried", ...opts, fn: async () => {
  await reset();
  const { call, sent } = make();
  const r = await call(full(codeA, { answers: [0, 0, 2, 0, 1] }));
  assertEquals(r.body, { passed: false, score: 4, total: 5, wrong: [2] });
  const rows = await sql`select kind, passed, company_name from portal_records`;
  assertEquals(rows.map((x) => [x.kind, x.passed, x.company_name]), [["attempt", false, "Alpha Builders LLC"]]);
  assertEquals(sent.length, 0);
  assertEquals((await call(full(codeA, { action: "check" }))).body, { passed: true, score: 5, total: 5, wrong: [] });
  assertEquals((await call(full(codeA, { acknowledged: false }))).status, 400);
  assertEquals((await call(full(codeA, { employeeId: "" }))).status, 400); // Alpha requires employee ID
}});

Deno.test({ name: "P5 a completion goes to its own company admins with a GCSG copy, and the record is complete", ...opts, fn: async () => {
  await reset();
  const { call, sent } = make();
  const a = await call(full(codeA, { companyTyped: "alpha builders" }));
  assertEquals(a.status, 200);
  assertMatch(a.body.ref, /^C\d{6}-[A-Z2-9]{6}$/);
  const b = await call(full(codeB, { name: "Mary Lee", employeeId: "" }));
  assertEquals(b.status, 200);
  assertEquals(sent.length, 2);
  assertEquals(sent[0].to.sort(), ["owner@alpha.test", "safety@alpha.test"]);
  assertEquals(sent[0].bcc, ["records@gcsg.test"]);
  assert(sent[0].text.includes("Juan Perez") && !sent[0].text.includes("Mary Lee") && !sent[0].text.includes("Bravo"));
  assertEquals(sent[1].to, ["boss@bravo.test"]);
  assert(!sent[1].text.includes("Juan Perez") && !sent[1].text.includes("Alpha"));
  const [r] = await sql`select * from portal_records where ref = ${a.body.ref}`;
  assertEquals([r.kind, r.company_name, r.company_name_typed, r.employee_name, r.employee_id, r.briefing_id, r.briefing_title, r.score, r.total, r.passed, r.acknowledged],
    ["completion", "Alpha Builders LLC", "alpha builders", "Juan Perez", "E-77", "TRENCH001", "Trench Collapse", 5, 5, true, true]);
  assert(r.ack_text.includes("not an OSHA certification"));
  assertEquals(r.answers[1], { n: 2, question: "Can you enter an unprotected trench for a minute?", answer_given: "No", correct: true });
  assert(r.notified_at && !r.notify_error);
}});

Deno.test({ name: "P6 a company cannot submit a briefing it did not buy", ...opts, fn: async () => {
  await reset();
  const { call } = make();
  assertEquals((await call(full(codeA, { briefing: "FORK001", answers: [0, 0, 0, 0, 0] }))).status, 400);
  assertEquals((await call({ action: "verify", code: codeA, briefing: "FORK001" })).status, 403); // QR for a video they did not buy
  assertEquals((await call({ action: "verify", code: codeA, briefing: "TRENCH001" })).status, 200);
  assertEquals((await call(full(codeA, { briefing: "FALL001", answers: [0, 0, 0, 0, 0] }))).status, 400); // draft quiz
}});

Deno.test({ name: "P7 if email fails the record is still saved and flagged", ...opts, fn: async () => {
  await reset();
  const { call } = make(true);
  const a = await call(full(codeA));
  assertEquals(a.status, 200);
  const [r] = await sql`select notified_at, notify_error from portal_records where ref = ${a.body.ref}`;
  assertEquals([r.notified_at, r.notify_error], [null, "smtp down"]);
}});

async function as(uid: string | null, q: string) {
  return await sql.begin(async (tx) => {
    await tx.unsafe(`set local role ${uid ? "authenticated" : "anon"}`);
    if (uid) await tx.unsafe(`set local request.jwt.claim.sub = '${uid}'`);
    return await tx.unsafe(q);
  });
}

Deno.test({ name: "P8 row level security: each company admin sees only their own records; GCSG sees all", ...opts, fn: async () => {
  await reset();
  const { call } = make();
  await call(full(codeA));
  await call(full(codeB, { name: "Mary Lee" }));
  await call(full(codeB, { name: "Wrong Answers", answers: [1, 1, 1, 1, 1] }));
  const q = "select company_name, employee_name from portal_records order by employee_name";
  assertEquals((await as(ADMIN_A, q)).map((x) => x.company_name), ["Alpha Builders LLC"]);
  assertEquals((await as(ADMIN_B, q)).map((x) => x.company_name), ["Bravo Roofing", "Bravo Roofing"]);
  assertEquals((await as(GCSG, q)).length, 3);
  assertEquals((await as(null, q)).length, 0);
  assertEquals((await as(ADMIN_A, "select name from portal_companies")).map((x) => x.name), ["Alpha Builders LLC"]);
  assertEquals((await as(ADMIN_A, "select * from portal_company_codes")).length, 0);
  assertEquals((await as(GCSG, "select * from portal_company_codes")).length, 0);
  assertEquals((await as(null, "select * from portal_code_failures")).length, 0);
  for (const stmt of ["insert into portal_records (ref) values ('x')", "update portal_records set employee_name = 'x'", "delete from portal_records"]) {
    try { await as(ADMIN_A, stmt); } catch { /* refused outright is fine */ }
  }
  assertEquals((await sql`select count(*)::int n from portal_records where employee_name = 'x'`)[0].n, 0);
  assertEquals((await sql`select count(*)::int n from portal_records`)[0].n, 3);
  let fnBlocked = false;
  try { await as(ADMIN_A, "select portal_create_company('x', array['a@b.c'], false, array['TRENCH001','FALL001'])"); } catch { fnBlocked = true; }
  assert(fnBlocked, "a company admin may not create companies");
  assert(await fails(() => as(null, "select portal_create_company('x', array['a@b.c'], false, array['TRENCH001'])")), "anon may not create companies");
  const [made] = await as(GCSG, "select portal_create_company('Charlie Co', array['c@c.test'], false, array['TRENCH001']) as c");
  assertMatch(made.c, /^GCSG-/);
}});

Deno.test({ name: "P9 per video QR: public title lookup only for published briefings", ...opts, fn: async () => {
  await reset();
  const { call } = make();
  assertEquals((await call({ action: "briefing", briefing: "trench001" })).body, { briefing: { id: "TRENCH001", title: "Trench Collapse", title_es: null } });
  assertEquals((await call({ action: "briefing", briefing: "FALL001" })).status, 404); // draft
  assertEquals((await call({ action: "briefing", briefing: "nope" })).status, 404);
  assertEquals((await as(null, "select * from portal_briefing_title('TRENCH001')")).length, 1);
  assertEquals((await as(null, "select * from portal_briefing_versions")).length, 0); // quizzes are not public
}});

async function fails(q: () => Promise<unknown>) { try { await q(); return false; } catch { return true; } }

Deno.test({ name: "P10 quiz engine rules: ids, 5 questions x 3 choices, one published version, published versions frozen", ...opts, fn: async () => {
  await reset();
  assert(await fails(() => sql`insert into portal_briefings (id, title, category) values ('TRENCH001', 'Dup', 'x')`), "duplicate id");
  assert(await fails(() => sql`insert into portal_briefings (id, title, category) values ('fall-1', 'Bad', 'x')`), "id format");
  assert(await fails(() => sql`insert into portal_briefing_versions (briefing_id, version, questions) values ('FALL001', 2, ${sql.json(TRENCH.slice(0, 4))})`), "4 questions");
  const two = TRENCH.map((q) => ({ ...q, choices: ["a", "b"] }));
  assert(await fails(() => sql`insert into portal_briefing_versions (briefing_id, version, questions) values ('FALL001', 2, ${sql.json(two)})`), "2 choices");
  const bad = TRENCH.map((q) => ({ ...q, answer: 3 }));
  assert(await fails(() => sql`insert into portal_briefing_versions (briefing_id, version, questions) values ('FALL001', 2, ${sql.json(bad)})`), "answer out of range");
  assert(await fails(() => sql`insert into portal_briefing_versions (briefing_id, version, questions, status) values ('TRENCH001', 2, ${sql.json(TRENCH)}, 'published')`), "two published");
  assert(await fails(() => sql`update portal_briefing_versions set questions = ${sql.json(FORK)} where briefing_id = 'TRENCH001'`), "published frozen");
  // old records keep their version after a new version is published
  const { call } = make();
  await call(full(codeA));
  await sql`insert into portal_briefing_versions (briefing_id, version, questions) values ('TRENCH001', 2, ${sql.json(FORK)})`;
  await sql`update portal_briefing_versions set status = 'retired' where briefing_id = 'TRENCH001' and version = 1`;
  await sql`update portal_briefing_versions set status = 'published' where briefing_id = 'TRENCH001' and version = 2`;
  await call(full(codeA, { answers: [0, 0, 0, 0, 0], name: "Second Person" }));
  const rows = await sql`select employee_name, briefing_version from portal_records where kind = 'completion' order by submitted_at`;
  assertEquals(rows.map((r) => [r.employee_name, r.briefing_version]), [["Juan Perez", 1], ["Second Person", 2]]);
  const [v] = await sql`select published_at from portal_briefing_versions where briefing_id = 'TRENCH001' and version = 2`;
  assert(v.published_at);
}});

Deno.test({ name: "P11 category model: shared QR and Knowledge Check, optional self reported videos", ...opts, fn: async () => {
  await reset();
  const { call, sent } = make();
  const v = await call({ action: "verify", code: codeB, briefing: "TRENCH001" });
  const trench = v.body.briefings.find((b: { id: string }) => b.id === "TRENCH001");
  assertEquals(trench.videos.map((x: { title: string }) => x.title), ["Trench Video One", "Trench Video Two"]);
  const ids = trench.videos.map((x: { id: string }) => x.id);
  const fork = v.body.briefings.find((b: { id: string }) => b.id === "FORK001").videos[0].id;
  // two different videos, same category QR and same Knowledge Check; a video from another category is ignored
  const a = await call(full(codeB, { name: "Ann", employeeId: "", videos: [ids[0], fork, "junk"] }));
  const b = await call(full(codeB, { name: "Ben", employeeId: "", videos: [] }));
  const rows = await sql`select employee_name, briefing_id, briefing_version, videos from portal_records where kind = 'completion' order by employee_name`;
  assertEquals(rows.map((r) => [r.employee_name, r.briefing_id, r.briefing_version, r.videos]),
    [["Ann", "TRENCH001", 1, ["Trench Video One"]], ["Ben", "TRENCH001", 1, []]]);
  assert(a.status === 200 && b.status === 200);
  assert(sent[0].text.includes("reported watching: Trench Video One") && sent[1].text.includes("reported watching: not given"));
}});
