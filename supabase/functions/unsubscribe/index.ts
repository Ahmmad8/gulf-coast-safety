// Deploy with verify_jwt = false: the person is not signed in. NOT DEPLOYED: needs the owner's approval first.
import postgres from "npm:postgres@3.4.5";
import { createUnsubscribeHandler } from "./handler.ts";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });
Deno.serve(createUnsubscribeHandler({
  site: Deno.env.get("SITE_URL") ?? "https://gcsafetygroup.com",
  optOut: async (h, how) => (await sql`select outreach.unsubscribe(${h}, ${how}) as r`)[0].r,
}));
