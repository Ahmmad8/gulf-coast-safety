// Completion portal. Logic lives in handler.ts; this file connects the real Supabase client and email.
//
// Deploy with verify_jwt = false: employees are not signed in, and the browser sends only the
// publishable key. Every request is checked against a company access code inside the handler.
// Secrets (set in Supabase, never in this repo): SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS,
// PORTAL_FROM (for example "GCSG Records <records@gcsafetygroup.com>"), PORTAL_GCSG_COPY (comma list).
import { createClient } from "npm:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@6.9.16";
import { createPortalHandler } from "./handler.ts";

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const env = (k: string, f = "") => Deno.env.get(k) ?? f;

Deno.serve(createPortalHandler({
  site: env("SITE_URL", "https://gcsafetygroup.com"),
  gcsgCopy: env("PORTAL_GCSG_COPY").split(",").map((s) => s.trim()).filter(Boolean),
  async sendEmail(to, bcc, subject, text) {
    if (!env("SMTP_USER") || !env("SMTP_PASS")) throw new Error("email not configured");
    const port = Number(env("SMTP_PORT", "465"));
    const t = nodemailer.createTransport({
      host: env("SMTP_HOST", "smtp.gmail.com"), port, secure: port === 465,
      auth: { user: env("SMTP_USER"), pass: env("SMTP_PASS") },
    });
    await t.sendMail({ from: env("PORTAL_FROM", env("SMTP_USER")), to, bcc: bcc.length ? bcc : undefined, subject, text });
  },
  store: {
    async companyByHash(hash) {
      const { data, error } = await admin.from("portal_company_codes")
        .select("portal_companies!inner(id,name,admin_emails,require_employee_id,active)").eq("code_hash", hash).maybeSingle();
      if (error) throw error;
      // deno-lint-ignore no-explicit-any
      const c = (data as any)?.portal_companies;
      return c?.active ? { id: c.id, name: c.name, admin_emails: c.admin_emails, require_employee_id: c.require_employee_id } : null;
    },
    async briefingsFor(companyId) {
      const { data, error } = await admin.rpc("portal_company_quizzes", { p_company: companyId });
      if (error) throw error;
      return data ?? [];
    },
    async briefingTitle(id) {
      const { data, error } = await admin.rpc("portal_briefing_title", { p_id: id });
      if (error) throw error;
      return data?.[0] ?? null;
    },
    async recentFailures(ipHash, since) {
      const { count, error } = await admin.from("portal_code_failures").select("*", { count: "exact", head: true })
        .eq("ip_hash", ipHash).gte("at", since);
      if (error) throw error;
      return count ?? 0;
    },
    async addFailure(ipHash) {
      const { error } = await admin.from("portal_code_failures").insert({ ip_hash: ipHash });
      if (error) throw error;
    },
    async insertRecord(r) {
      const { error } = await admin.from("portal_records").insert(r);
      if (error) throw error;
    },
    async markNotified(ref, err) {
      const { error } = await admin.from("portal_records")
        .update(err ? { notify_error: err } : { notified_at: new Date().toISOString(), notify_error: null }).eq("ref", ref);
      if (error) throw error;
    },
  },
}));
