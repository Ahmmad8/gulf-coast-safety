// Deploy with verify_jwt = false: a workbook can not sign in, so the private key in the address is the check.
import postgres from "npm:postgres@3.4.5";
import { createOptOutListHandler, type Row } from "./handler.ts";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });
Deno.serve(createOptOutListHandler({
  list: async (h) => {
    try {
      return await sql.begin("read only", async (t) => [...await t<Row[]>`select * from outreach.opt_out_list(${h})`]) as Row[];
    } catch (e) {
      if ((e as { code?: string }).code === "28000") return null;
      throw e;
    }
  },
}));
