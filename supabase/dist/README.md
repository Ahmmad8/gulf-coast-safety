# Deployed function bundles

Generated files. Do not edit by hand.

Each file is one Supabase Edge Function, built from the source in `supabase/functions/` with:

```
deno bundle --external 'npm:*' --external 'jsr:*' -o supabase/dist/<name>.js supabase/functions/<name>/index.ts
```

These are the exact bytes deployed to Supabase in the Phase 1 deployment (DECISIONS.md D6), so the
running code can be compared with the repository. `SHA256SUMS` lists their fingerprints.
Rebuild and redeploy them together with any change to `supabase/functions/`.

`portal.ts` (the completion portal function) is a single file made by joining
`supabase/functions/portal/handler.ts` and `index.ts` with comments removed, because it was deployed
through the Supabase management API from one file. Deploy it with JWT verification off (the portal is
public; the company access code is checked inside the function).
