// Schémas Supabase simulés pour PGlite (tests SQL et audit des droits).
// Identité : auth.uid() = test.uid. Jeton auth.jwt() : niveau test.aal (aal2 par
// défaut), session test.session (par défaut : la session ouverte à l'inscription,
// de même identifiant que l'utilisateur), dernier code à 6 chiffres test.mfa_at
// (secondes Unix, défaut : maintenant), complété par request.jwt.claims.
export const supabaseMock = `
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, last_sign_in_at timestamptz, email_confirmed_at timestamptz, created_at timestamptz default now(), raw_user_meta_data jsonb, raw_app_meta_data jsonb, banned_until timestamptz);
  create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id) on delete cascade, created_at timestamptz default now());
  create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id) on delete cascade, friendly_name text, factor_type text default 'totp', status text default 'verified', created_at timestamptz default now(), updated_at timestamptz default now());
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as $$
    select jsonb_build_object(
      'aal', coalesce(nullif(current_setting('test.aal', true), ''), 'aal2'),
      'session_id', coalesce(nullif(current_setting('test.session', true), ''), nullif(current_setting('test.uid', true), '')),
      'amr', jsonb_build_array(
        jsonb_build_object('method', 'totp', 'timestamp', coalesce(nullif(current_setting('test.mfa_at', true), '')::bigint, extract(epoch from now())::bigint)),
        jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint)))
      || coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
  $$;
  create function auth.open_default_session() returns trigger language plpgsql as $$
    begin insert into auth.sessions (id, user_id) values (new.id, new.id) on conflict do nothing; return new; end $$;
  create trigger open_default_session after insert on auth.users for each row execute function auth.open_default_session();
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid(), auth.jwt() to anon, authenticated;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, created_at timestamptz default now());
  grant usage on schema storage to authenticated; grant select, insert, delete on storage.objects to authenticated;
  alter table storage.objects enable row level security;
`;
