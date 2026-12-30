// Outreach release gate and unsubscribe tests. Run with supabase/tests/run.sh (real migrations on local PostgreSQL 16).
// Every person here is made up. Does not cover the Supabase gateway, real Gmail delivery or real mail programs.
import postgres from "npm:postgres@3.4.5";
import { assert, assertEquals, assertMatch, assertRejects, assertThrows } from "jsr:@std/assert@1";
import { buildMime, newToken, sha256 } from "../functions/_shared/outreach.ts";
import { createUnsubscribeHandler } from "../functions/unsubscribe/handler.ts";
import { createSendHandler } from "../functions/outreach-send/handler.ts";
import { createOptOutListHandler, type Row } from "../functions/optout-list/handler.ts";

const sql = postgres(Deno.env.get("GCS_TEST_DB") ?? "postgres://postgres@127.0.0.1:54329/postgres", { max: 6, onnotice: () => {} });
const opts = { sanitizeResources: false, sanitizeOps: false };
const CEO = "11111111-0000-0000-0000-000000000001", OTHER = "22222222-0000-0000-0000-000000000002";
const A = "records@gcsafetygroup.com", B = "admin@getgcsafety.com", SITE = "https://gcsafetygroup.com";
let n = 0;
const good = async () => { // everything right, so each test can break exactly 1 thing
  await sql`update outreach.settings set sending_on = true, not_before = now() - interval '1 day', ceo_uid = ${CEO},
    page_url = 'https://gcsafetygroup.com/unsubscribe.html', one_click_url = 'https://service.test/unsubscribe', link_verified_at = now() - interval '1 hour', link_verified_by = 'test',
    footer_version = 'F2', postal_lines = E'Gulf Coast Safety Solutions\n300 Enclave Drive, Suite 2410\nConroe, TX 77384\nCommercial advertisement'`;
  const k = ++n, to = `person${k}@synthetic${k}.test.com`, lead = "TEST-" + k;
  await sql`insert into outreach.recipients (email, lead_ref, organization, contact_confirmed, fit_confirmed, mailbox_status) values (${to}, ${lead}, 'Synthetic Co', true, true, 'valid')`;
  const [d] = await sql`select * from outreach.save_version(null, ${lead}, ${A}, ${to}, 'Trench videos', 'Hi, made up text.', 'test')`;
  return { id: d.draft_id as string, v: d.version as number, dg: d.digest as string, to, lead };
};
type D = Awaited<ReturnType<typeof good>>;
const decide = async (d: D, x = "approved", who = CEO, v = d.v, dg = d.dg) => (await sql`select outreach.decide(${d.id}, ${v}, ${dg}, ${x}, ${who}) as r`)[0].r;
const blocks = async (d: D, from = A, v = d.v) => (await sql`select outreach.release_blocks(${d.id}, ${v}, ${from}) as b`)[0].b as string[];
const claim = async (id: string, v: number, from: string) => (await sql`select * from outreach.claim_release(${id}, ${v}, ${from})`)[0] as unknown as { release_id: string | null; blocks: string[] };

Deno.test("a fresh database refuses to send", opts, async () => {
  await sql`update outreach.settings set sending_on = default, not_before = default, link_verified_at = null, page_url = null, one_click_url = null, ceo_uid = null`;
  const [s] = await sql`select sending_on, not_before from outreach.settings`;
  assertEquals(s.sending_on, false);
  assertEquals(s.not_before.toISOString(), "2027-01-04T11:00:00.000Z"); // 5 AM Central
});

Deno.test("everything right and approved: nothing blocks", opts, async () => { const d = await good(); assertEquals(await decide(d), "approved"); assertEquals(await blocks(d), []); });

for (const [name, want, brk] of [
  ["sending is off", "sending_off", () => sql`update outreach.settings set sending_on = false`],
  ["before January 4 at 5 AM Central", "before_start_time", () => sql`update outreach.settings set not_before = now() + interval '1 minute'`],
  ["postal address missing", "postal_address_missing", () => sql`update outreach.settings set postal_lines = 'Gulf Coast Safety Solutions'`],
  ["link missing", "unsubscribe_link_missing", () => sql`update outreach.settings set page_url = null`],
  ["link not https", "unsubscribe_link_missing", () => sql`update outreach.settings set one_click_url = 'http://x.test/a'`],
  ["link never verified", "unsubscribe_link_unverified", () => sql`update outreach.settings set link_verified_at = null`],
  ["mailbox not validated", "email_not_validated", (d) => sql`update outreach.recipients set mailbox_status = 'risky' where email = ${d.to}`],
  ["fit not confirmed", "fit_not_confirmed", (d) => sql`update outreach.recipients set fit_confirmed = false where email = ${d.to}`],
  ["contact not confirmed", "contact_not_confirmed", (d) => sql`update outreach.recipients set contact_confirmed = false where email = ${d.to}`],
  ["open HOLD note", "open_hold", (d) => sql`update outreach.recipients set open_hold = 'HOLD: old note' where email = ${d.to}`],
  ["opted out", "opted_out", (d) => sql`insert into outreach.suppression (who, reason, source) values (${d.to}, 'unsubscribed', 'test')`],
  ["whole company opted out", "opted_out", (d) => sql`insert into outreach.suppression (who, reason, source) values (${d.to.split("@")[1]}, 'do_not_contact', 'test')`],
  ["emailed before from the other mailbox", "already_emailed", (d) => sql`insert into outreach.prior_contact values (${d.to}, ${B}, now() - interval '9 days', 'test')`],
  ["second draft to the same person", "duplicate_draft", (d) => sql`select * from outreach.save_version(null, 'TEST-X', ${A}, ${d.to.toUpperCase()}, 's', 'b', 'test')`],
  ["footer changed after approval", "footer_changed_since_draft", () => sql`update outreach.settings set footer_version = 'F3'`],
] as [string, string, (d: D) => Promise<unknown>][]) {
  Deno.test("blocked even when approved: " + name, opts, async () => {
    const d = await good(); assertEquals(await decide(d), "approved"); await brk(d);
    const c = await claim(d.id, d.v, A);
    assertEquals(c.release_id, null); assert(c.blocks.includes(want), c.blocks.join());
    assertEquals((await sql`select 1 from outreach.releases where draft_id = ${d.id}`).length, 0);
    assertEquals((await sql`select 1 from outreach.audit where kind = 'release_refused' and subject_ref = ${d.id}`).length, 1);
  });
}

Deno.test("no approval, declined, and declined after approved all block", opts, async () => {
  const d = await good(); assert((await blocks(d)).includes("no_exact_ceo_approval"));
  await decide(d, "declined"); assert((await blocks(d)).includes("no_exact_ceo_approval"));
  await decide(d); assertEquals(await blocks(d), []);
  await decide(d, "declined"); assert((await blocks(d)).includes("no_exact_ceo_approval"));
});

Deno.test("only the CEO can approve", opts, async () => { const d = await good(); assertEquals(await decide(d, "approved", OTHER), "not_ceo"); assert((await blocks(d)).includes("no_exact_ceo_approval")); });

Deno.test("an edit cancels the approval, and the old version can not go", opts, async () => {
  const d = await good(); await decide(d);
  const [e] = await sql`select * from outreach.save_version(${d.id}, ${d.lead}, ${A}, ${d.to}, 'Trench videos', 'Hi, made up text!', 'test')`;
  assertEquals(e.version, 2);
  assert((await claim(d.id, 1, A)).blocks.includes("stale_version"));
  assert((await claim(d.id, 2, A)).blocks.includes("no_exact_ceo_approval"));
  assertEquals(await decide(d), "stale"); // approving the old words again does nothing
  assertEquals(await decide(d, "approved", CEO, 2, e.digest), "approved");
  assertEquals((await claim(d.id, 2, A)).blocks, []);
});

Deno.test("wrong sender is blocked", opts, async () => { const d = await good(); await decide(d); assertEquals((await claim(d.id, d.v, B)).blocks, ["wrong_sender"]); assertEquals((await claim(d.id, d.v, "someone@else.com")).blocks, ["wrong_sender"]); });

Deno.test("placeholder text and a bad address are blocked", opts, async () => {
  const d = await good();
  const [e] = await sql`select * from outreach.save_version(${d.id}, ${d.lead}, ${A}, 'not an email', 'S', 'Hi. [Unsubscribe — link pending verification]', 'test')`;
  await sql`select outreach.decide(${d.id}, ${e.version}, ${e.digest}, 'approved', ${CEO})`;
  const b = await blocks(d, A, e.version); assert(b.includes("unfinished_text") && b.includes("invalid_email") && b.includes("recipient_not_on_file"), b.join());
});

Deno.test("20 presses at once claim it once", opts, async () => {
  const d = await good(); await decide(d);
  const R = await Promise.all(Array.from({ length: 20 }, () => claim(d.id, d.v, A)));
  assertEquals(R.filter((r) => r.release_id).length, 1);
  assertEquals((await sql`select 1 from outreach.releases where draft_id = ${d.id}`).length, 1);
});

Deno.test("history can not be edited or deleted", opts, async () => {
  for (const t of ["audit", "decisions", "draft_versions", "suppression"]) await assertRejects(() => sql.unsafe(`delete from outreach.${t}`));
  await assertRejects(() => sql`update outreach.decisions set decision = 'approved'`);
});

Deno.test("signed in visitors and the public key can not touch any of it", opts, async () => {
  for (const role of ["anon", "authenticated"]) {
    await assertRejects(() => sql.begin(async (t) => { await t.unsafe(`set local role ${role}`); await t`select * from outreach.suppression`; }));
    await assertRejects(() => sql.begin(async (t) => { await t.unsafe(`set local role ${role}`); await t`select outreach.unsubscribe('x', 'x')`; }));
  }
});

// ---------- unsubscribe
const un = createUnsubscribeHandler({ site: SITE, optOut: async (h, how) => (await sql`select outreach.unsubscribe(${h}, ${how}) as r`)[0].r });
const token = async (email: string) => { const t = newToken(); await sql`insert into outreach.tokens (token_hash, email) values (${await sha256(t)}, ${email})`; return t; };
const press = (t: unknown) => un(new Request("https://service.test/unsubscribe", { method: "POST", headers: { "content-type": "application/json", origin: SITE }, body: JSON.stringify({ t }) }));
const out = async (e: string) => (await sql`select 1 from outreach.suppression where who = ${e}`).length;

Deno.test("a scanner opening the link changes nothing", opts, async () => {
  const d = await good(), t = await token(d.to);
  for (const m of ["GET", "HEAD", "OPTIONS"]) await un(new Request("https://service.test/unsubscribe?t=" + t, { method: m }));
  assertEquals((await un(new Request("https://service.test/unsubscribe?t=" + t, { method: "POST" }))).status, 404); // an empty post is not a press either
  assertEquals(await out(d.to), 0);
});

Deno.test("pressing the button opts out once, blocks both mailboxes and future imports", opts, async () => {
  const d = await good(), t = await token(d.to); await decide(d);
  assertEquals(await (await press(t)).json(), { result: "done" });
  assertEquals(await (await press(t)).json(), { result: "already" });
  assertEquals(await out(d.to), 1);
  assert((await claim(d.id, d.v, A)).blocks.includes("opted_out"));
  const [e] = await sql`select * from outreach.save_version(${d.id}, ${d.lead}, ${B}, ${d.to}, 'S', 'Hello', 'test')`;
  await sql`select outreach.decide(${d.id}, ${e.version}, ${e.digest}, 'approved', ${CEO})`;
  assertEquals((await claim(d.id, e.version, B)).blocks, ["opted_out"]);
  await assertRejects(() => sql`insert into outreach.recipients (email, lead_ref, organization) values (${"new." + d.to}, 'I-1', 'x'), (${d.to}, 'I-2', 'x')`);
  await sql`delete from outreach.recipients where email = ${d.to}`;
  await assertRejects(() => sql`insert into outreach.recipients (email, lead_ref, organization) values (${d.to}, 'I-3', 'x')`);
  const kinds = (await sql`select kind from outreach.audit where subject_ref = ${(await sha256(t)).slice(0, 12)} order by id`).map((r) => r.kind);
  assertEquals(kinds, ["unsubscribed", "unsubscribe_repeat"]);
});

Deno.test("10 presses at once make 1 opt out", opts, async () => {
  const d = await good(), t = await token(d.to);
  const R = await Promise.all(Array.from({ length: 10 }, async () => (await (await press(t)).json()).result));
  assertEquals(R.filter((r) => r === "done").length, 1); assertEquals(await out(d.to), 1);
});

Deno.test("bad tokens are refused", opts, async () => {
  for (const t of ["", "abc", newToken(), "person@test.com", null, 5, { a: 1 }, "x".repeat(43) + "'"]) assertEquals((await press(t)).status, 404);
});

Deno.test("one click from a mail program (RFC 8058)", opts, async () => {
  const d = await good(), t = await token(d.to);
  const post = (b: string) => un(new Request("https://service.test/unsubscribe?t=" + t, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: b }));
  assertEquals((await post("List-Unsubscribe=No")).status, 400); assertEquals(await out(d.to), 0);
  const r = await post("List-Unsubscribe=One-Click"); assertEquals(r.status, 200); assertEquals(r.redirected, false); assertEquals(await out(d.to), 1);
});

Deno.test("if saving fails the person is not told they are off the list", opts, async () => {
  const broken = createUnsubscribeHandler({ site: SITE, optOut: () => Promise.reject(new Error("down")) });
  const r = await broken(new Request("https://service.test/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ t: newToken() }) }));
  assertEquals(r.status, 503); assertEquals(await r.json(), { result: "try_again" });
});

Deno.test("only our site may call it from a browser", opts, async () => {
  const r = await un(new Request("https://service.test/", { method: "OPTIONS", headers: { origin: "https://evil.test" } }));
  assertEquals(r.headers.get("access-control-allow-origin"), null);
  assertEquals((await press(newToken())).headers.get("access-control-allow-origin"), SITE);
});

// ---------- the email itself and the send action
const base = { from: A, to: "p@synthetic.test", subject: "Zanjas y excavación", body: "Hi,\n\n<b>5 & 6</b>", postal: "Gulf Coast Safety Solutions\n300 Enclave Drive, Suite 2410\nConroe, TX 77384\nCommercial advertisement", pageUrl: "https://gcsafetygroup.com/unsubscribe.html", oneClickUrl: "https://service.test/unsubscribe" };
const parts = (m: string) => [...m.matchAll(/base64\r\n\r\n([\s\S]*?)\r\n--/g)].map((x) => new TextDecoder().decode(Uint8Array.from(atob(x[1].replace(/\s/g, "")), (c) => c.charCodeAt(0))));

Deno.test("every email carries the footer, a real link and the one click headers", () => {
  const t = newToken(), m = buildMime({ ...base, token: t }), [text, html] = parts(m);
  assert(text.endsWith(`${base.postal}\nUnsubscribe: https://gcsafetygroup.com/unsubscribe.html#t=${t}\n`));
  assertMatch(html, new RegExp(`Conroe, TX 77384<br>Commercial advertisement<br><a href="https://gcsafetygroup\\.com/unsubscribe\\.html#t=${t}"[^>]*>Unsubscribe</a>`));
  assert(html.includes("&#60;b&#62;5 &#38; 6"));
  assert(m.includes(`List-Unsubscribe: <https://service.test/unsubscribe?t=${t}>\r\nList-Unsubscribe-Post: List-Unsubscribe=One-Click`));
  assert(!/mailto:|reply stop|text stop/i.test(m + text + html));
  assert(!(text + html).includes(base.to));
});
Deno.test("an email without its footer can not be made", () => {
  const t = newToken();
  for (const bad of [{ postal: "" }, { pageUrl: "http://a.test/x" }, { pageUrl: "" }, { oneClickUrl: "" }, { token: "" }, { subject: "a\r\nBcc: x@y.z" }]) assertThrows(() => buildMime({ ...base, token: t, ...bad }));
});

const sender = (box: string[] | null, ceo = true, fail = false) => createSendHandler({
  ceo: () => Promise.resolve(ceo), claim,
  load: async (id, v) => ({ v: (await sql`select * from outreach.draft_versions where draft_id = ${id} and version = ${v}`)[0] as never, s: (await sql`select * from outreach.settings`)[0] as never }),
  addToken: async (h, e) => { await sql`insert into outreach.tokens (token_hash, email) values (${h}, ${e})`; },
  finish: async (r, ok, p) => { await sql`select outreach.finish_release(${r}, ${ok}, ${p})`; },
  transport: box && ((from) => from === A ? (m) => fail ? Promise.reject(new Error("x")) : (box.push(m), Promise.resolve("id-1")) : null),
});
const go = (h: (r: Request) => Promise<Response>, d: D, from = A) => h(new Request("https://service.test/send", { method: "POST", body: JSON.stringify({ draft: d.id, version: d.v, from }) }));

Deno.test("staging has no sending connection, so an approved email still does not go", opts, async () => {
  const d = await good(); await decide(d); const r = await go(sender(null), d);
  assertEquals(r.status, 503); assertEquals(await r.json(), { sent: false, blocks: ["no_sending_connection"] });
  assertEquals((await sql`select 1 from outreach.releases where draft_id = ${d.id}`).length, 0);
});
Deno.test("send: not the CEO, not approved, link not verified. Nothing leaves", opts, async () => {
  const box: string[] = [], d = await good();
  assertEquals((await go(sender(box, false), d)).status, 403);
  assertEquals((await go(sender(box), d)).status, 409);
  await decide(d); await sql`update outreach.settings set link_verified_at = null`;
  assertEquals((await (await go(sender(box), d)).json()).blocks, ["unsubscribe_link_unverified"]);
  assertEquals(box.length, 0);
});
Deno.test("fake mailbox, whole trip: send once, press the link in that email, blocked everywhere after", opts, async () => {
  const box: string[] = [], d = await good(); await decide(d);
  assertEquals((await go(sender(box), d)).status, 200);
  assertEquals((await go(sender(box), d)).status, 409); // second press
  assertEquals(box.length, 1);
  const t = /#t=([\w-]{43})/.exec(parts(box[0])[0])![1];
  assertEquals(await (await press(t)).json(), { result: "done" }); assertEquals(await out(d.to), 1);
});
Deno.test("a send that breaks is marked failed and never tried again on its own", opts, async () => {
  const box: string[] = [], d = await good(); await decide(d);
  assertEquals((await go(sender(box, true, true), d)).status, 500);
  assertEquals((await sql`select state from outreach.releases where draft_id = ${d.id}`)[0].state, "failed");
  assert((await claim(d.id, d.v, A)).blocks.includes("already_released"));
});

Deno.test("opt out list: right key reads it, everything else gets nothing", opts, async () => {
  const key = newToken(), who = `list${++n}@synthetic.example`;
  const list = async (h: string) => { try { return await sql.begin("read only", async (t) => [...await t<Row[]>`select * from outreach.opt_out_list(${h})`]) as Row[]; } catch (e) { if ((e as { code?: string }).code === "28000") return null; throw e; } };
  const h = createOptOutListHandler({ list, now: () => 1_800_000_000_000 }), get = (k: string, method = "GET") => h(new Request("https://service.test/optout-list?k=" + k, { method }));
  await sql`update outreach.settings set list_key_hash = null`;
  assertEquals((await get(key)).status, 404); // no key set yet: closed
  await sql`update outreach.settings set list_key_hash = ${await sha256(key)}`;
  await sql`insert into outreach.suppression (who, reason, source) values (${who}, 'unsubscribed', 'a "quoted", source')`;
  const r = await get(key), t = await r.text(), L = t.trim().split("\n"), [{ c }] = await sql`select count(*)::int c from outreach.suppression`;
  assertEquals(r.status, 200);
  assertEquals(L[0], `gcss-optouts,1800000000,${c}`);
  assertEquals(L.length, c + 1);
  assert(t.includes(`"${who}","unsubscribed","a ""quoted"", source"`));
  for (const [k, m, s] of [[newToken(), "GET", 404], ["", "GET", 404], ["short", "GET", 404], [key, "POST", 405], [key, "DELETE", 405]] as const) {
    const x = await get(k, m); assertEquals(x.status, s); assert(!(await x.text()).includes("@"));
  }
  const down = await createOptOutListHandler({ list: () => Promise.reject(new Error("down")) })(new Request("https://service.test/?k=" + key));
  assertEquals(down.status, 503); // a broken read is never an empty list
  await sql`update outreach.settings set list_key_hash = null`;
});

Deno.test("opt out list: website visitors can not call it in the database", opts, async () => {
  for (const role of ["anon", "authenticated"]) {
    const [r] = await sql`select has_function_privilege(${role}, 'outreach.opt_out_list(text)', 'execute') as x`;
    assertEquals(r.x, false);
  }
});

Deno.test("a coworker at a company we already emailed is blocked, a stranger on a shared mail service is not", opts, async () => {
  const d = await good(), dom = d.to.split("@")[1];
  assertEquals(await decide(d), "approved");
  assertEquals(await blocks(d), []);
  await sql`insert into outreach.prior_contact values (${"someoneelse@sub." + dom}, ${B}, now(), 'test')`;
  assertEquals(await blocks(d), []); // a different domain is a different company
  await sql`insert into outreach.prior_contact values (${"someoneelse@" + dom}, ${B}, now(), 'test')`;
  assertEquals(await blocks(d), ["company_already_emailed"]);
  const c = await claim(d.id, d.v, A);
  assertEquals([c.release_id, c.blocks], [null, ["company_already_emailed"]]);
  await sql`insert into outreach.prior_contact values ('stranger.one@gmail.com', ${B}, now(), 'test')`;
  const q = async (e: string) => (await sql`select outreach.company_contacted(${e}) as r`)[0].r;
  assertEquals([await q("stranger.two@gmail.com"), await q("New@" + dom.toUpperCase()), await q("a@neveremailed.example")], [false, true, false]);
});

Deno.test("sending to 1 person at a company blocks the next person there", opts, async () => {
  const d = await good(), dom = d.to.split("@")[1], lead = "TEST-CO-" + dom, to = "second@" + dom;
  await sql`insert into outreach.recipients (email, lead_ref, organization, contact_confirmed, fit_confirmed, mailbox_status) values (${to}, ${lead}, 'Synthetic Co', true, true, 'valid')`;
  const [e] = await sql`select * from outreach.save_version(null, ${lead}, ${A}, ${to}, 'Trench videos', 'Hi, made up text.', 'test')`;
  assertEquals(await decide(d), "approved");
  assert((await claim(d.id, d.v, A)).release_id);
  assert(((await sql`select outreach.release_blocks(${e.draft_id}, ${e.version}, ${A}) as b`)[0].b as string[]).includes("company_already_emailed"));
});
