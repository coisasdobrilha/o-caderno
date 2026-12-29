-- Apoio APENAS aos testes SQL/RLS locais e ao CI (PostgreSQL simples).
-- NÃO correr no Supabase de produção: lá o schema auth, os papéis e auth.uid()/auth.jwt()
-- já existem e são geridos pela plataforma.
--
-- Reproduz o mínimo que as migrações usam:
--   • papéis anon e authenticated;
--   • schema auth com auth.users (id, email, raw_user_meta_data);
--   • auth.jwt() e auth.uid() lidos de definições de sessão:
--       select set_config('request.jwt.claims', '{"email":"...","sub":"..."}', true);
--       set local role authenticated;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'create role anon nologin';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'create role authenticated nologin';
  end if;
end $$;

create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  criado_em timestamptz not null default now()
);

create or replace function auth.jwt()
returns jsonb
language sql
stable
as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
$$;

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(
    coalesce(
      nullif(current_setting('request.jwt.claim.sub', true), ''),
      nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
    ),
    ''
  )::uuid;
$$;

grant usage on schema auth to anon, authenticated;
grant select on auth.users to anon, authenticated;

-- Apoio de asserções (só nos testes).
create schema if not exists testes;
grant usage on schema testes to public;

create or replace function testes.ok(p_cond boolean, p_msg text)
returns void
language plpgsql
as $$
begin
  if p_cond is distinct from true then
    raise exception 'FALHOU: %', p_msg;
  end if;
end;
$$;

create or replace function testes.erro(p_sql text, p_estado text, p_msg text)
returns void
language plpgsql
as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlstate <> p_estado then
      raise exception 'FALHOU: % (SQLSTATE esperado %, obtido %: %)', p_msg, p_estado, sqlstate, sqlerrm;
    end if;
    return;
  end;
  raise exception 'FALHOU: % (nenhum erro; esperado SQLSTATE %)', p_msg, p_estado;
end;
$$;
