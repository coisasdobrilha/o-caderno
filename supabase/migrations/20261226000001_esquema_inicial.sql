-- O Caderno — esquema (PostgreSQL / Supabase)
-- Fase 1: edições e palpites na base de dados, publicados pela área /admin.html.
-- Fase 2 (prevista): perfis, contas e Livro sincronizado.
-- Aplicar uma única vez num projeto novo: colar no SQL Editor do Supabase e correr.
-- No fim, confirma que o teu email de administração está em public.admin_emails.

-- ---------------------------------------------------------------------------
-- 1. Administração — emails autorizados a publicar e liquidar
-- ---------------------------------------------------------------------------
create table if not exists public.admin_emails (
  email text primary key check (email = lower(email) and position('@' in email) > 1)
);

alter table public.admin_emails enable row level security;
revoke all on public.admin_emails from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Edições
-- ---------------------------------------------------------------------------
create table if not exists public.editions (
  numero integer primary key check (numero > 0),
  data date not null,
  hora text not null check (hora ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  manchete text not null check (length(btrim(manchete)) > 0),
  intro text not null check (length(btrim(intro)) > 0),
  nota text not null default '',
  publicado boolean not null default false,
  publicado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint editions_publicado_coerente check (publicado = (publicado_em is not null))
);

create index if not exists editions_data_idx on public.editions (data desc, numero desc);

-- ---------------------------------------------------------------------------
-- 3. Palpites (cada um pertence a uma edição)
-- ---------------------------------------------------------------------------
create table if not exists public.tips (
  id text primary key check (id ~ '^[A-Za-z0-9._-]+$'),
  edicao integer not null references public.editions (numero) on delete cascade,
  ordem integer not null default 0,
  destaque boolean not null default false,
  unidades numeric(5,2) not null check (unidades > 0),
  competicao text not null check (length(btrim(competicao)) > 0),
  evento text not null check (length(btrim(evento)) > 0),
  mercado text not null check (length(btrim(mercado)) > 0),
  selecao text not null check (length(btrim(selecao)) > 0),
  odd_ref numeric(7,3) not null check (odd_ref >= 1.01),
  hora_ref text not null check (hora_ref ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  risco text not null check (risco in ('baixo', 'médio', 'alto')),
  tese text not null check (length(btrim(tese)) > 0),
  estado text not null default 'pendente'
    check (estado in ('pendente', 'ganha', 'perde', 'anulada', 'meia-ganha', 'meia-perde')),
  nota_estado text not null default '',
  liquidado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint tips_liquidado_coerente check ((estado = 'pendente') = (liquidado_em is null))
);

create index if not exists tips_edicao_idx on public.tips (edicao, ordem);
create index if not exists tips_estado_idx on public.tips (estado);

-- ---------------------------------------------------------------------------
-- 4. Perfis (Fase 2 — 1 por utilizador; o id é o auth.users.id)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null default '',
  banca_inicial numeric(12,2) not null default 200 check (banca_inicial > 0),
  moeda char(3) not null default 'EUR',
  fuso text not null default 'Europe/Lisbon',
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 5. Apostas / talões (Fase 2 — um registo por palpite registado pelo utilizador)
-- ---------------------------------------------------------------------------
create table if not exists public.bets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  tip_id text not null references public.tips (id) on delete restrict,
  odd numeric(7,3) not null check (odd >= 1.01 and odd <= 1000),
  valor numeric(12,2) not null check (valor > 0),
  criado_em timestamptz not null default now()
);

create index if not exists bets_user_idx on public.bets (user_id, criado_em desc);
create index if not exists bets_tip_idx on public.bets (tip_id);

-- ---------------------------------------------------------------------------
-- 6. Resumo calculado — o lucro nunca é guardado; deriva do estado do palpite
-- ---------------------------------------------------------------------------
create or replace view public.v_apostas_resumo
with (security_invoker = true) as
select
  b.id,
  b.user_id,
  b.tip_id,
  b.odd,
  b.valor,
  b.criado_em,
  t.edicao,
  t.evento,
  t.selecao,
  t.mercado,
  t.estado,
  (t.estado <> 'pendente') as liquidada,
  calc.lucro,
  case
    when calc.lucro is null then round(b.valor * b.odd, 2)
    else round(b.valor + calc.lucro, 2)
  end as retorno
from public.bets b
join public.tips t on t.id = b.tip_id
cross join lateral (
  select
    case t.estado
      when 'ganha' then round(b.valor * (b.odd - 1), 2)
      when 'perde' then round(-b.valor, 2)
      when 'anulada' then 0::numeric
      when 'meia-ganha' then round(b.valor * (b.odd - 1) / 2, 2)
      when 'meia-perde' then round(-b.valor / 2, 2)
      else null
    end as lucro
) calc;

-- ---------------------------------------------------------------------------
-- 7. Automação: atualizado_em, liquidação coerente, perfil novo
-- ---------------------------------------------------------------------------
create or replace function public.tocar_atualizado_em()
returns trigger
language plpgsql
as $$
begin
  new.atualizado_em = now();
  return new;
end;
$$;

drop trigger if exists editions_atualizado_em on public.editions;
create trigger editions_atualizado_em
  before update on public.editions
  for each row execute function public.tocar_atualizado_em();

drop trigger if exists profiles_atualizado_em on public.profiles;
create trigger profiles_atualizado_em
  before update on public.profiles
  for each row execute function public.tocar_atualizado_em();

-- Mantém liquidado_em coerente com o estado: pendente => null; liquidado => data da
-- primeira liquidação (não muda se o palpite for corrigido de ganha para perde, etc.).
create or replace function public.tips_antes_de_gravar()
returns trigger
language plpgsql
as $$
begin
  new.atualizado_em = now();
  if new.estado = 'pendente' then
    new.liquidado_em = null;
  elsif tg_op = 'UPDATE' then
    if old.estado <> 'pendente' then
      new.liquidado_em = old.liquidado_em;
    else
      new.liquidado_em = coalesce(new.liquidado_em, now());
    end if;
  else
    new.liquidado_em = coalesce(new.liquidado_em, now());
  end if;
  return new;
end;
$$;

drop trigger if exists tips_antes_de_gravar on public.tips;
create trigger tips_antes_de_gravar
  before insert or update on public.tips
  for each row execute function public.tips_antes_de_gravar();

create or replace function public.criar_perfil_novo_utilizador()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, nome)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nome', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists ao_criar_utilizador on auth.users;
create trigger ao_criar_utilizador
  after insert on auth.users
  for each row execute function public.criar_perfil_novo_utilizador();

-- ---------------------------------------------------------------------------
-- 8. Quem é administrador (lê admin_emails; usado pelas políticas RLS)
-- ---------------------------------------------------------------------------
create or replace function public.sou_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.admin_emails a
    where a.email = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

revoke all on function public.tocar_atualizado_em() from public, anon, authenticated;
revoke all on function public.tips_antes_de_gravar() from public, anon, authenticated;
revoke all on function public.criar_perfil_novo_utilizador() from public, anon, authenticated;
revoke all on function public.sou_admin() from public;
grant execute on function public.sou_admin() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 9. Privilégios e Row Level Security
-- ---------------------------------------------------------------------------
alter table public.editions enable row level security;
alter table public.tips enable row level security;
alter table public.profiles enable row level security;
alter table public.bets enable row level security;

-- A Supabase dá privilégios largos por omissão a anon/authenticated; retiram-se
-- todos e concedem-se apenas os necessários (as políticas RLS limitam as linhas).
revoke all on public.editions, public.tips, public.profiles, public.bets from anon, authenticated;
revoke all on public.v_apostas_resumo from anon, authenticated;
grant select on public.editions, public.tips to anon, authenticated;
grant insert, update, delete on public.editions, public.tips to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.bets to authenticated;
grant select on public.v_apostas_resumo to authenticated;

-- Edições: leitura pública das publicadas; administração total para o autor.
drop policy if exists "editions: ler publicadas ou admin" on public.editions;
create policy "editions: ler publicadas ou admin"
  on public.editions for select to anon, authenticated
  using (publicado or public.sou_admin());

drop policy if exists "editions: admin insere" on public.editions;
create policy "editions: admin insere"
  on public.editions for insert to authenticated
  with check (public.sou_admin());

drop policy if exists "editions: admin atualiza" on public.editions;
create policy "editions: admin atualiza"
  on public.editions for update to authenticated
  using (public.sou_admin())
  with check (public.sou_admin());

drop policy if exists "editions: admin apaga" on public.editions;
create policy "editions: admin apaga"
  on public.editions for delete to authenticated
  using (public.sou_admin());

-- Palpites: leitura pública dos que pertencem a edições publicadas; administração total para o autor.
drop policy if exists "tips: ler de edicoes publicadas ou admin" on public.tips;
create policy "tips: ler de edicoes publicadas ou admin"
  on public.tips for select to anon, authenticated
  using (
    public.sou_admin()
    or exists (
      select 1 from public.editions e
      where e.numero = tips.edicao and e.publicado
    )
  );

drop policy if exists "tips: admin insere" on public.tips;
create policy "tips: admin insere"
  on public.tips for insert to authenticated
  with check (public.sou_admin());

drop policy if exists "tips: admin atualiza" on public.tips;
create policy "tips: admin atualiza"
  on public.tips for update to authenticated
  using (public.sou_admin())
  with check (public.sou_admin());

drop policy if exists "tips: admin apaga" on public.tips;
create policy "tips: admin apaga"
  on public.tips for delete to authenticated
  using (public.sou_admin());

-- Perfis: cada um lê e atualiza apenas o seu.
drop policy if exists "perfis: ler o proprio" on public.profiles;
create policy "perfis: ler o proprio"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "perfis: atualizar o proprio" on public.profiles;
create policy "perfis: atualizar o proprio"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Talões: cada utilizador só vê e mexe nos seus.
drop policy if exists "bets: ler os proprios" on public.bets;
create policy "bets: ler os proprios"
  on public.bets for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "bets: criar os proprios" on public.bets;
create policy "bets: criar os proprios"
  on public.bets for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "bets: atualizar os proprios" on public.bets;
create policy "bets: atualizar os proprios"
  on public.bets for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "bets: apagar os proprios" on public.bets;
create policy "bets: apagar os proprios"
  on public.bets for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- 10. Email de administração (o mesmo usado para pedir a ligação mágica)
--     Para trocar: update public.admin_emails set email = 'novo@exemplo.com';
-- ---------------------------------------------------------------------------
insert into public.admin_emails (email)
values ('ocadernodeapostas@gmail.com')
on conflict (email) do nothing;
