-- O Caderno — vários autores (tipsters)
--
-- A partir desta migração O Caderno é coletivo:
--   • public.autores       perfis públicos (slug, nome, bio, ativo) — sem emails;
--   • admin_emails         passa a ligar cada email autorizado a um autor e a um papel
--                          ('proprietario' ou 'tipster');
--   • editions.autor_id    cada edição pertence a um autor (obrigatório);
--   • RLS                  cada tipster só vê e edita as suas edições; o proprietário
--                          vê e gere tudo; o público só vê o que já está publicado;
--   • numeração            próximo número de edição e próximo ID de palpite são
--                          atribuídos pela base de dados, sem colisões entre autores.
--
-- Aplicar depois de 20261226000001_esquema_inicial.sql e 20261227000002_agendamento.sql.
-- Num projeto que já tem as migrações anteriores, correr só este ficheiro no SQL Editor.
-- É idempotente: pode ser corrido mais de uma vez sem efeitos duplicados.

-- ---------------------------------------------------------------------------
-- 1. Autores (perfil público; os emails ficam em admin_emails, nunca aqui)
-- ---------------------------------------------------------------------------
create table if not exists public.autores (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) between 2 and 40),
  nome text not null check (length(btrim(nome)) between 1 and 80),
  bio text not null default '' check (length(bio) <= 600),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

drop trigger if exists autores_atualizado_em on public.autores;
create trigger autores_atualizado_em
  before update on public.autores
  for each row execute function public.tocar_atualizado_em();

alter table public.autores enable row level security;
revoke all on public.autores from anon, authenticated;

-- Perfil público: qualquer pessoa lê nome, slug e bio. Escrita só pelas funções RPC
-- do proprietário (security definer), por isso não há políticas de insert/update/delete.
grant select on public.autores to anon, authenticated;

drop policy if exists "autores: leitura publica" on public.autores;
create policy "autores: leitura publica"
  on public.autores for select to anon, authenticated
  using (true);

-- ---------------------------------------------------------------------------
-- 2. admin_emails: email -> autor + papel
-- ---------------------------------------------------------------------------
alter table public.admin_emails add column if not exists autor_id uuid;
alter table public.admin_emails add column if not exists papel text;
alter table public.admin_emails add column if not exists criado_em timestamptz not null default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'admin_emails_autor_id_fkey'
      and conrelid = 'public.admin_emails'::regclass
  ) then
    alter table public.admin_emails
      add constraint admin_emails_autor_id_fkey
      foreign key (autor_id) references public.autores (id) on delete restrict;
  end if;
end $$;

-- Cria o autor inicial "Redação" (se ainda não existir) e liga os emails existentes
-- como proprietários. Numa segunda execução reutiliza o proprietário já ligado.
do $$
declare
  v_autor uuid;
begin
  select ae.autor_id into v_autor
  from public.admin_emails ae
  where ae.autor_id is not null
  order by (ae.papel = 'proprietario') desc nulls last, ae.email
  limit 1;

  if v_autor is null then
    select a.id into v_autor
    from public.autores a
    where a.slug = 'redacao'
    order by a.criado_em
    limit 1;
  end if;

  if v_autor is null then
    insert into public.autores (slug, nome, bio)
    values ('redacao', 'Redação', 'Ideias e contas de quem abre O Caderno.')
    returning id into v_autor;
  end if;

  if not exists (select 1 from public.admin_emails) then
    insert into public.admin_emails (email, autor_id, papel)
    values ('ocadernodeapostas@gmail.com', v_autor, 'proprietario')
    on conflict (email) do nothing;
  end if;

  -- Linhas antigas (de antes desta migração) passam a pertencer ao proprietário.
  update public.admin_emails
     set autor_id = v_autor,
         papel = 'proprietario'
   where autor_id is null;

  update public.admin_emails
     set papel = 'tipster'
   where papel is null;
end $$;

alter table public.admin_emails alter column autor_id set not null;
alter table public.admin_emails alter column papel set default 'tipster';
alter table public.admin_emails alter column papel set not null;
alter table public.admin_emails drop constraint if exists admin_emails_papel_check;
alter table public.admin_emails
  add constraint admin_emails_papel_check check (papel in ('proprietario', 'tipster'));

-- ---------------------------------------------------------------------------
-- 3. editions.autor_id (obrigatório; edições antigas ficam com o proprietário)
-- ---------------------------------------------------------------------------
alter table public.editions add column if not exists autor_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'editions_autor_id_fkey'
      and conrelid = 'public.editions'::regclass
  ) then
    alter table public.editions
      add constraint editions_autor_id_fkey
      foreign key (autor_id) references public.autores (id) on delete restrict;
  end if;
end $$;

do $$
declare
  v_owner uuid;
begin
  select ae.autor_id into v_owner
  from public.admin_emails ae
  join public.autores a on a.id = ae.autor_id
  where ae.papel = 'proprietario'
  order by (a.ativo is true) desc, ae.email
  limit 1;

  if v_owner is null then
    select a.id into v_owner from public.autores a order by a.criado_em limit 1;
  end if;

  if v_owner is null then
    raise exception 'Não há nenhum autor para associar às edições.';
  end if;

  update public.editions
     set autor_id = v_owner
   where autor_id is null;
end $$;

alter table public.editions alter column autor_id set not null;
create index if not exists editions_autor_idx
  on public.editions (autor_id, data desc, numero desc);

-- ---------------------------------------------------------------------------
-- 4. Quem está autenticado (usado pelas políticas RLS e pelo /admin)
-- ---------------------------------------------------------------------------
-- Devolve o autor ativo correspondente ao email da sessão, ou null.
create or replace function public.autor_atual_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select a.id
  from public.admin_emails ae
  join public.autores a on a.id = ae.autor_id
  where ae.email = lower(coalesce(auth.jwt() ->> 'email', ''))
    and a.ativo
  limit 1;
$$;

create or replace function public.e_proprietario()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admin_emails ae
    join public.autores a on a.id = ae.autor_id
    where ae.email = lower(coalesce(auth.jwt() ->> 'email', ''))
      and ae.papel = 'proprietario'
      and a.ativo
  );
$$;

-- Mantida por compatibilidade (versões antigas do /admin e documentação):
-- passa a significar "é o proprietário ativo".
create or replace function public.sou_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.e_proprietario();
$$;

-- Dados do autor da sessão (o /admin usa no arranque). Null se não autorizado/desativado.
create or replace function public.eu_autor()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', a.id,
    'slug', a.slug,
    'nome', a.nome,
    'bio', a.bio,
    'papel', ae.papel,
    'email', ae.email
  )
  from public.admin_emails ae
  join public.autores a on a.id = ae.autor_id
  where ae.email = lower(coalesce(auth.jwt() ->> 'email', ''))
    and a.ativo
  order by (ae.papel = 'proprietario') desc, ae.email
  limit 1;
$$;

-- Sinal de que esta migração foi aplicada.
create or replace function public.multi_autor_ativo()
returns boolean
language sql
stable
as $$
  select true;
$$;

-- ---------------------------------------------------------------------------
-- 5. Numeração global (sem colisões entre autores)
-- ---------------------------------------------------------------------------
create sequence if not exists public.editions_numero_seq;
create sequence if not exists public.tips_numero_seq;

-- Próximo número de edição. A sequência é sincronizada com o maior número já
-- existente (inclui o seed 13 e edições antigas). O lock evita corridas.
create or replace function public.proximo_numero_edicao()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v integer;
  m integer;
begin
  if public.autor_atual_id() is null then
    raise exception 'Sessão sem autor ativo.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(728391001);

  select coalesce(max(numero), 0) into m from public.editions;
  select nextval('public.editions_numero_seq') into v;

  if v <= m then
    v := m + 1;
    perform setval('public.editions_numero_seq', v, true);
  end if;

  return v;
end;
$$;

-- Próximo ID de palpite (texto com pelo menos 3 dígitos: 050 -> 051 -> ... -> 1000).
create or replace function public.proximo_id_palpite()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v bigint;
  m bigint;
begin
  if public.autor_atual_id() is null then
    raise exception 'Sessão sem autor ativo.' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(728391002);

  select coalesce(max(case when id ~ '^[0-9]+$' then id::bigint end), 0) into m
  from public.tips;
  select nextval('public.tips_numero_seq') into v;

  if v <= m then
    v := m + 1;
    perform setval('public.tips_numero_seq', v, true);
  end if;

  if length(v::text) < 3 then
    return lpad(v::text, 3, '0');
  end if;
  return v::text;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Gestão de autores (só o proprietário; os emails nunca saem de admin_emails
--    exceto para o próprio proprietário através destas funções)
-- ---------------------------------------------------------------------------
create or replace function public.admin_listar_autores()
returns table (
  id uuid,
  slug text,
  nome text,
  bio text,
  ativo boolean,
  email text,
  papel text,
  criado_em timestamptz,
  edicoes integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.e_proprietario() then
    raise exception 'Só o proprietário pode gerir autores.' using errcode = '42501';
  end if;

  return query
  select
    a.id,
    a.slug,
    a.nome,
    a.bio,
    a.ativo,
    p.email,
    p.papel,
    a.criado_em,
    (select count(*)::integer from public.editions e where e.autor_id = a.id) as edicoes
  from public.autores a
  join lateral (
    select ae.email, ae.papel
    from public.admin_emails ae
    where ae.autor_id = a.id
    order by (ae.papel = 'proprietario') desc, ae.email
    limit 1
  ) p on true
  order by (p.papel = 'proprietario') desc, a.ativo desc, a.nome;
end;
$$;

create or replace function public.admin_criar_autor(
  p_nome text,
  p_slug text,
  p_email text,
  p_bio text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_nome text := btrim(coalesce(p_nome, ''));
  v_slug text := lower(btrim(coalesce(p_slug, '')));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_bio text := btrim(coalesce(p_bio, ''));
begin
  if not public.e_proprietario() then
    raise exception 'Só o proprietário pode criar autores.' using errcode = '42501';
  end if;

  if length(v_nome) < 1 or length(v_nome) > 80 then
    raise exception 'O nome tem de ter entre 1 e 80 caracteres.' using errcode = '22023';
  end if;
  if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(v_slug) < 2 or length(v_slug) > 40 then
    raise exception 'O slug só pode ter minúsculas, números e hífens (2 a 40 caracteres).' using errcode = '22023';
  end if;
  if v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Email inválido.' using errcode = '22023';
  end if;
  if length(v_bio) > 600 then
    raise exception 'A biografia não pode ter mais de 600 caracteres.' using errcode = '22023';
  end if;

  if exists (select 1 from public.autores a where a.slug = v_slug) then
    raise exception 'Já existe um autor com o slug "%".', v_slug using errcode = '23505';
  end if;
  if exists (select 1 from public.admin_emails ae where ae.email = v_email) then
    raise exception 'Já existe um autor com o email "%".', v_email using errcode = '23505';
  end if;

  insert into public.autores (slug, nome, bio)
  values (v_slug, v_nome, v_bio)
  returning id into v_id;

  insert into public.admin_emails (email, autor_id, papel)
  values (v_email, v_id, 'tipster');

  return jsonb_build_object(
    'id', v_id, 'slug', v_slug, 'nome', v_nome, 'bio', v_bio,
    'email', v_email, 'papel', 'tipster', 'ativo', true
  );
end;
$$;

create or replace function public.admin_atualizar_autor(
  p_id uuid,
  p_nome text,
  p_slug text,
  p_email text,
  p_bio text,
  p_ativo boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nome text := btrim(coalesce(p_nome, ''));
  v_slug text := lower(btrim(coalesce(p_slug, '')));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_bio text := btrim(coalesce(p_bio, ''));
  v_ativo boolean := coalesce(p_ativo, true);
  v_owner boolean;
  v_email_atual text;
  v_papel text;
  v_jwt_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if not public.e_proprietario() then
    raise exception 'Só o proprietário pode gerir autores.' using errcode = '42501';
  end if;

  select
    (ae.papel = 'proprietario'),
    ae.email,
    ae.papel
  into v_owner, v_email_atual, v_papel
  from public.admin_emails ae
  where ae.autor_id = p_id
  order by (ae.papel = 'proprietario') desc, ae.email
  limit 1;

  if not found then
    raise exception 'Autor não encontrado.' using errcode = 'P0002';
  end if;

  if v_owner and not v_ativo then
    raise exception 'O proprietário não pode ser desativado.' using errcode = '22023';
  end if;

  if v_email_atual = v_jwt_email and v_email <> v_email_atual then
    raise exception 'Para mudar o teu próprio email, altera admin_emails no SQL Editor e volta a entrar.' using errcode = '22023';
  end if;

  if length(v_nome) < 1 or length(v_nome) > 80 then
    raise exception 'O nome tem de ter entre 1 e 80 caracteres.' using errcode = '22023';
  end if;
  if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(v_slug) < 2 or length(v_slug) > 40 then
    raise exception 'O slug só pode ter minúsculas, números e hífens (2 a 40 caracteres).' using errcode = '22023';
  end if;
  if v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Email inválido.' using errcode = '22023';
  end if;
  if length(v_bio) > 600 then
    raise exception 'A biografia não pode ter mais de 600 caracteres.' using errcode = '22023';
  end if;

  if exists (select 1 from public.autores a where a.slug = v_slug and a.id <> p_id) then
    raise exception 'Já existe um autor com o slug "%".', v_slug using errcode = '23505';
  end if;
  if exists (
    select 1 from public.admin_emails ae
    where ae.email = v_email and ae.email <> v_email_atual
  ) then
    raise exception 'Já existe um autor com o email "%".', v_email using errcode = '23505';
  end if;

  update public.autores
     set nome = v_nome, slug = v_slug, bio = v_bio, ativo = v_ativo
   where id = p_id;

  update public.admin_emails
     set email = v_email
   where email = v_email_atual
     and autor_id = p_id;

  return jsonb_build_object(
    'id', p_id, 'slug', v_slug, 'nome', v_nome, 'bio', v_bio,
    'email', v_email, 'papel', v_papel, 'ativo', v_ativo
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Políticas RLS — edições e palpites
-- ---------------------------------------------------------------------------
-- Edições:
--   • público: só as publicadas e já devidas (publicado_em <= now() ou nulo);
--   • tipster ativo: as suas (incluindo rascunhos/agendadas) + públicas dos outros;
--   • proprietário ativo: todas.
drop policy if exists "editions: ler publicadas ou admin" on public.editions;
drop policy if exists "editions: ler publicadas ou autor" on public.editions;
create policy "editions: ler publicadas ou autor"
  on public.editions for select to anon, authenticated
  using (
    (publicado and (publicado_em is null or publicado_em <= now()))
    or autor_id = public.autor_atual_id()
    or public.e_proprietario()
  );

drop policy if exists "editions: admin insere" on public.editions;
drop policy if exists "editions: autor insere" on public.editions;
create policy "editions: autor insere"
  on public.editions for insert to authenticated
  with check (
    public.autor_atual_id() is not null
    and (public.e_proprietario() or autor_id = public.autor_atual_id())
  );

drop policy if exists "editions: admin atualiza" on public.editions;
drop policy if exists "editions: autor atualiza" on public.editions;
create policy "editions: autor atualiza"
  on public.editions for update to authenticated
  using (public.e_proprietario() or autor_id = public.autor_atual_id())
  with check (public.e_proprietario() or autor_id = public.autor_atual_id());

drop policy if exists "editions: admin apaga" on public.editions;
drop policy if exists "editions: autor apaga" on public.editions;
create policy "editions: autor apaga"
  on public.editions for delete to authenticated
  using (public.e_proprietario() or autor_id = public.autor_atual_id());

-- Palpites: seguem a edição a que pertencem.
drop policy if exists "tips: ler de edicoes publicadas ou admin" on public.tips;
drop policy if exists "tips: ler de edicoes publicadas ou autor" on public.tips;
create policy "tips: ler de edicoes publicadas ou autor"
  on public.tips for select to anon, authenticated
  using (
    public.e_proprietario()
    or exists (
      select 1
      from public.editions e
      where e.numero = tips.edicao
        and (
          e.autor_id = public.autor_atual_id()
          or (e.publicado and (e.publicado_em is null or e.publicado_em <= now()))
        )
    )
  );

drop policy if exists "tips: admin insere" on public.tips;
drop policy if exists "tips: autor insere" on public.tips;
create policy "tips: autor insere"
  on public.tips for insert to authenticated
  with check (
    public.e_proprietario()
    or exists (
      select 1
      from public.editions e
      where e.numero = tips.edicao
        and e.autor_id = public.autor_atual_id()
    )
  );

drop policy if exists "tips: admin atualiza" on public.tips;
drop policy if exists "tips: autor atualiza" on public.tips;
create policy "tips: autor atualiza"
  on public.tips for update to authenticated
  using (
    public.e_proprietario()
    or exists (
      select 1
      from public.editions e
      where e.numero = tips.edicao
        and e.autor_id = public.autor_atual_id()
    )
  )
  with check (
    public.e_proprietario()
    or exists (
      select 1
      from public.editions e
      where e.numero = tips.edicao
        and e.autor_id = public.autor_atual_id()
    )
  );

drop policy if exists "tips: admin apaga" on public.tips;
drop policy if exists "tips: autor apaga" on public.tips;
create policy "tips: autor apaga"
  on public.tips for delete to authenticated
  using (
    public.e_proprietario()
    or exists (
      select 1
      from public.editions e
      where e.numero = tips.edicao
        and e.autor_id = public.autor_atual_id()
    )
  );

-- ---------------------------------------------------------------------------
-- 8. Privilégios das funções
-- ---------------------------------------------------------------------------
revoke all on function public.autor_atual_id() from public;
revoke all on function public.e_proprietario() from public;
revoke all on function public.sou_admin() from public, anon;
revoke all on function public.eu_autor() from public;
revoke all on function public.multi_autor_ativo() from public;
revoke all on function public.proximo_numero_edicao() from public;
revoke all on function public.proximo_id_palpite() from public;
revoke all on function public.admin_listar_autores() from public;
revoke all on function public.admin_criar_autor(text, text, text, text) from public;
revoke all on function public.admin_atualizar_autor(uuid, text, text, text, text, boolean) from public;

grant execute on function public.autor_atual_id() to anon, authenticated;
grant execute on function public.e_proprietario() to anon, authenticated;
grant execute on function public.sou_admin() to authenticated;
grant execute on function public.eu_autor() to authenticated;
grant execute on function public.multi_autor_ativo() to authenticated;
grant execute on function public.proximo_numero_edicao() to authenticated;
grant execute on function public.proximo_id_palpite() to authenticated;
grant execute on function public.admin_listar_autores() to authenticated;
grant execute on function public.admin_criar_autor(text, text, text, text) to authenticated;
grant execute on function public.admin_atualizar_autor(uuid, text, text, text, text, boolean) to authenticated;

comment on table public.autores is
  'Perfis públicos dos autores (tipsters). Emails e papéis ficam em admin_emails.';
comment on column public.editions.autor_id is
  'Autor da edição. Cada tipster só edita as suas; o proprietário gere todas.';

-- Faz o PostgREST apanhar já tabelas, relações e funções novas.
notify pgrst, 'reload schema';
