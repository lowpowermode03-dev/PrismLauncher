# Optional: syncing Prism Web state with Supabase

Prism Web is deliberately backend-free: instances live in `localStorage` and
export to Prism-compatible zips. If you want multi-device sync, the whole app
state is already a single serialisable document, so a tiny Supabase layer is
enough.

This is **not** wired up by default — no keys, no network calls. Use it as a
starting point.

## Schema

```sql
-- One row per user holding the entire AppState document.
create table public.prism_snapshots (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  state      jsonb not null,
  revision   bigint not null default 1,
  updated_at timestamptz not null default now()
);

alter table public.prism_snapshots enable row level security;

create policy "own snapshot read"   on public.prism_snapshots
  for select using (auth.uid() = user_id);

create policy "own snapshot write"  on public.prism_snapshots
  for insert with check (auth.uid() = user_id);

create policy "own snapshot update" on public.prism_snapshots
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Keep updated_at fresh.
create or replace function public.touch_revision()
returns trigger language plpgsql as $$
begin
  new.revision   := old.revision + 1;
  new.updated_at := now();
  return new;
end $$;

create trigger prism_snapshots_touch
  before update on public.prism_snapshots
  for each row execute function public.touch_revision();
```

Optional: store instance files (exported zips) in a private bucket instead of
`jsonb`, using the same `user_id` prefix.

```sql
insert into storage.buckets (id, name, public) values ('prism-exports', 'prism-exports', false);
```

## Client adapter sketch

`src/lib/types.ts → AppState` is the document; `exportWholeState` and
`hydrateImportedState` are the existing serialise/validate pair.

```ts
import { createClient } from "@supabase/supabase-js";
import type { AppState } from "../lib/types";
import { hydrateImportedState } from "../lib/importer";

const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY);

export async function pullState(): Promise<AppState | null> {
  const { data, error } = await supabase.from("prism_snapshots").select("state").maybeSingle();
  if (error) throw error;
  return data ? hydrateImportedState(data.state) : null;
}

export async function pushState(state: AppState) {
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return; // offline-only mode
  await supabase
    .from("prism_snapshots")
    .upsert({ user_id: userData.user.id, state }, { onConflict: "user_id" });
}
```

Wire it in `StoreProvider`:

1. on mount, `pullState()`; if it returns a document, dispatch a `reset` and
   replay the imported instances/accounts/settings (the same path the Settings
   → Restore backup flow uses);
2. debounce `pushState(state)` on reducer changes (e.g. 2 s);
3. keep `localStorage` as the fallback so the app still works signed out.

## Environment

```
VITE_SUPABASE_URL=https://<project>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key>
```

Only the anon key belongs in the browser; RLS above restricts rows to the
signed-in user. Never ship a service-role key.
