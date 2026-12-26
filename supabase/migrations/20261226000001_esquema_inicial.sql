-- O Caderno — esquema inicial (PostgreSQL / Supabase)
-- Fase 3: contas, sincronização do Livro e liquidação dos palpites.
-- Aplicar uma única vez por projeto: `supabase db push` ou colar no SQL Editor.

-- ---------------------------------------------------------------------------
-- 1. Perfis (1 por utilizador; o id é o auth.users.id)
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
-- 2. Palpites (espelho do conteúdo editorial publicado; escrito só pelo servidor)
-- ---------------------------------------------------------------------------
create table if not exists public.tips (
  id text primary key,
  edicao integer not null check (edicao > 0),
  data_edicao date not null,
  desporto text,
  competicao text not null,
  evento text not null,
  mercado text not null,
  selecao text not null,
  odd_ref numeric(7,3) not null check (odd_ref >= 1.01),
  unidades numeric(5,2) not null check (unidades > 0),
  risco text not null check (risco in ('baixo', 'médio', 'alto')),
  tese text not null,
  publicado_em timestamptz not null,
  estado text not null default 'pendente'
    check (estado in ('pendente', 'ganha', 'perde', 'anulada', 'meia-ganha', 'meia-perde')),
  liquidado_em timestamptz,
  criado_em timestamptz not null default now(),
  constraint tips_liquidado_coerente check ((estado = 'pendente') = (liquidado_em is null))
);

create index if not exists tips_edicao_idx on public.tips (edicao);
create index if not exists tips_estado_idx on public.tips (estado);

-- ---------------------------------------------------------------------------
-- 3. Apostas / talões (um registo por palpite registado pelo utilizador)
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
-- 4. Resumo calculado — o lucro nunca é guardado; deriva do estado do palpite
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
-- 5. Automação: perfil novo e atualizado_em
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

drop trigger if exists profiles_atualizado_em on public.profiles;
create trigger profiles_atualizado_em
  before update on public.profiles
  for each row execute function public.tocar_atualizado_em();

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

revoke execute on function public.tocar_atualizado_em() from public, anon, authenticated;
revoke execute on function public.criar_perfil_novo_utilizador() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Privilégios e Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.tips enable row level security;
alter table public.bets enable row level security;

grant select, update on public.profiles to authenticated;
grant select on public.tips to anon, authenticated;
grant select, insert, update, delete on public.bets to authenticated;
grant select on public.v_apostas_resumo to authenticated;

-- Perfis: cada um lê e atualiza apenas o seu.
create policy "perfis: ler o proprio"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

create policy "perfis: atualizar o proprio"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Palpites: leitura pública; escrita apenas com service_role (que ignora RLS).
create policy "tips: leitura publica"
  on public.tips for select to anon, authenticated
  using (true);

-- Talões: cada utilizador só vê e mexe nos seus.
create policy "bets: ler os proprios"
  on public.bets for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "bets: criar os proprios"
  on public.bets for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "bets: atualizar os proprios"
  on public.bets for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "bets: apagar os proprios"
  on public.bets for delete to authenticated
  using ((select auth.uid()) = user_id);
