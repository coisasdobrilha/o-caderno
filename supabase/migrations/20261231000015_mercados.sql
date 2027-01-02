-- O Caderno — catálogo de mercados na base de dados
--
-- Objetivo:
--   • guardar os mercados em public.mercados (por modalidade, com nome atual,
--     aliases, ativo e ordem), semeado com o catálogo atual (catalogo.js);
--   • manter tips.mercado como snapshot histórico: renomear um mercado no
--     catálogo não altera o texto dos palpites já publicados;
--   • registar automaticamente mercados personalizados escritos nos palpites
--     (incluindo os já existentes na base) para passarem a estar disponíveis
--     no editor e na gestão da Plataforma;
--   • permitir ao proprietário gerir/renomear/desativar mercados em /admin
--     sem deploy.
--
-- A aplicação às tips é feita por um trigger (AFTER INSERT OR UPDATE OF
-- modalidade, mercado), por isso cobre a gravação atómica, a importação e a
-- reposição de versões sem duplicar lógica nessas funções.
--
-- Aplicar depois de 20261231000014_liquidacao_rapida_e_remocao.sql. Idempotente.

-- ---------------------------------------------------------------------------
-- 1. Normalização de nomes (sem acentos, minúsculas, espaços colapsados)
-- ---------------------------------------------------------------------------
create or replace function public._mercado_normalizar(p_texto text)
returns text
language sql
immutable
set search_path = public
as $$
  select regexp_replace(
    lower(translate(
      btrim(coalesce(p_texto, '')),
      'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ',
      'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn'
    )),
    '\s+', ' ', 'g'
  );
$$;

comment on function public._mercado_normalizar(text) is
  'Normaliza nomes de mercados/modalidades para comparação (sem acentos, minúsculas, espaços simples).';

-- ---------------------------------------------------------------------------
-- 2. Tabela de mercados
-- ---------------------------------------------------------------------------
create table if not exists public.mercados (
  id text primary key check (length(btrim(id)) between 2 and 140),
  modalidade text not null check (length(btrim(modalidade)) > 0 and length(modalidade) <= 80),
  nome text not null check (length(btrim(nome)) > 0 and length(nome) <= 120),
  aliases text[] not null default '{}'::text[],
  ativo boolean not null default true,
  ordem integer not null default 0,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

alter table public.mercados
  drop constraint if exists mercados_modalidade_check;
alter table public.mercados
  add constraint mercados_modalidade_check
  check (modalidade in ('Futebol', 'NBA', 'Hóquei no gelo', 'Ténis'));

create unique index if not exists mercados_modalidade_nome_idx
  on public.mercados (public._mercado_normalizar(modalidade), public._mercado_normalizar(nome));

drop trigger if exists mercados_atualizado_em on public.mercados;
create trigger mercados_atualizado_em
  before update on public.mercados
  for each row execute function public.tocar_atualizado_em();

alter table public.mercados enable row level security;
grant select on public.mercados to anon, authenticated;
revoke insert, update, delete on public.mercados from anon, authenticated;

drop policy if exists "mercados: leitura publica" on public.mercados;
create policy "mercados: leitura publica"
  on public.mercados
  for select
  to anon, authenticated
  using (true);

comment on table public.mercados is
  'Catálogo de mercados por modalidade. tips.mercado continua a guardar o nome histórico de cada palpite.';
comment on column public.mercados.aliases is
  'Nomes antigos/alternativos reconhecidos como o mesmo mercado (comparação sem acentos nem maiúsculas).';

-- ---------------------------------------------------------------------------
-- 3. Semente do catálogo atual (catalogo.js)
-- ---------------------------------------------------------------------------
insert into public.mercados (id, modalidade, nome, ordem) values
  ('futebol-resultado-final', 'Futebol', 'Resultado Final', 1),
  ('futebol-1x2', 'Futebol', '1X2', 2),
  ('futebol-dupla-chance', 'Futebol', 'Dupla Chance', 3),
  ('futebol-handicap-asiatico', 'Futebol', 'Handicap Asiático', 4),
  ('futebol-handicap-europeu', 'Futebol', 'Handicap Europeu', 5),
  ('futebol-total-de-golos', 'Futebol', 'Total de Golos', 6),
  ('futebol-ambas-marcam', 'Futebol', 'Ambas Marcam', 7),
  ('futebol-primeira-equipa-a-marcar', 'Futebol', 'Primeira Equipa a Marcar', 8),
  ('futebol-ultima-equipa-a-marcar', 'Futebol', 'Última Equipa a Marcar', 9),
  ('futebol-intervalo-final', 'Futebol', 'Intervalo / Final', 10),
  ('futebol-resultado-ao-intervalo', 'Futebol', 'Resultado ao Intervalo', 11),
  ('futebol-total-de-golos-no-1-tempo', 'Futebol', 'Total de Golos no 1.º Tempo', 12),
  ('futebol-total-de-golos-no-2-tempo', 'Futebol', 'Total de Golos no 2.º Tempo', 13),
  ('futebol-total-de-cantos', 'Futebol', 'Total de Cantos', 14),
  ('futebol-total-de-cartoes', 'Futebol', 'Total de Cartões', 15),
  ('futebol-jogador-a-marcar', 'Futebol', 'Jogador a Marcar', 16),
  ('futebol-marcador-de-golos', 'Futebol', 'Marcador de Golos', 17),
  ('nba-vencedor-moneyline', 'NBA', 'Vencedor (Moneyline)', 1),
  ('nba-total-de-pontos', 'NBA', 'Total de Pontos', 2),
  ('nba-handicap-de-pontos', 'NBA', 'Handicap de Pontos', 3),
  ('nba-vencedor-do-1-quarto', 'NBA', 'Vencedor do 1.º Quarto', 4),
  ('nba-total-do-1-quarto', 'NBA', 'Total do 1.º Quarto', 5),
  ('nba-vencedor-da-1-parte', 'NBA', 'Vencedor da 1.ª Parte', 6),
  ('nba-total-da-1-parte', 'NBA', 'Total da 1.ª Parte', 7),
  ('nba-total-de-pontos-do-jogador', 'NBA', 'Total de Pontos do Jogador', 8),
  ('nba-total-de-ressaltos-do-jogador', 'NBA', 'Total de Ressaltos do Jogador', 9),
  ('nba-total-de-assistencias-do-jogador', 'NBA', 'Total de Assistências do Jogador', 10),
  ('nba-margem-de-vitoria', 'NBA', 'Margem de Vitória', 11),
  ('hoquei-no-gelo-vencedor-3-vias', 'Hóquei no gelo', 'Vencedor (3 vias)', 1),
  ('hoquei-no-gelo-resultado-final-3-vias', 'Hóquei no gelo', 'Resultado Final (3 vias)', 2),
  ('hoquei-no-gelo-total-de-golos', 'Hóquei no gelo', 'Total de Golos', 3),
  ('hoquei-no-gelo-handicap-de-golos', 'Hóquei no gelo', 'Handicap de Golos', 4),
  ('hoquei-no-gelo-ambas-marcam', 'Hóquei no gelo', 'Ambas Marcam', 5),
  ('hoquei-no-gelo-vencedor-no-tempo-regulamentar', 'Hóquei no gelo', 'Vencedor no Tempo Regulamentar', 6),
  ('hoquei-no-gelo-vencedor-no-prolongamento-grande-penalidade', 'Hóquei no gelo', 'Vencedor no Prolongamento/Grande Penalidade', 7),
  ('hoquei-no-gelo-total-de-golos-no-1-periodo', 'Hóquei no gelo', 'Total de Golos no 1.º Período', 8),
  ('hoquei-no-gelo-total-de-golos-no-2-periodo', 'Hóquei no gelo', 'Total de Golos no 2.º Período', 9),
  ('hoquei-no-gelo-total-de-golos-no-3-periodo', 'Hóquei no gelo', 'Total de Golos no 3.º Período', 10),
  ('hoquei-no-gelo-total-de-penalizacoes', 'Hóquei no gelo', 'Total de Penalizações', 11),
  ('hoquei-no-gelo-jogador-a-marcar', 'Hóquei no gelo', 'Jogador a Marcar', 12),
  ('tenis-vencedor-do-encontro', 'Ténis', 'Vencedor do Encontro', 1),
  ('tenis-handicap-de-sets', 'Ténis', 'Handicap de Sets', 2),
  ('tenis-total-de-sets', 'Ténis', 'Total de Sets', 3),
  ('tenis-handicap-de-jogos', 'Ténis', 'Handicap de Jogos', 4),
  ('tenis-total-de-jogos', 'Ténis', 'Total de Jogos', 5),
  ('tenis-vencedor-do-1-set', 'Ténis', 'Vencedor do 1.º Set', 6),
  ('tenis-total-de-jogos-no-1-set', 'Ténis', 'Total de Jogos no 1.º Set', 7),
  ('tenis-dupla-de-encontros', 'Ténis', 'Dupla de Encontros', 8),
  ('tenis-vencedor-do-torneio', 'Ténis', 'Vencedor do Torneio', 9)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 4. Gestão de mercados (só proprietário / capacidade plataforma.ver)
-- ---------------------------------------------------------------------------
create or replace function public.mercados_ativa()
returns boolean
language sql
stable
as $$
  select true;
$$;

create or replace function public.admin_guardar_mercado(
  p_id text default null,
  p_modalidade text default null,
  p_nome text default null,
  p_aliases text[] default '{}',
  p_ativo boolean default true,
  p_ordem integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text := nullif(btrim(coalesce(p_id, '')), '');
  v_modalidade text := btrim(coalesce(p_modalidade, ''));
  v_nome text := btrim(coalesce(p_nome, ''));
  v_aliases text[];
  v_ativo boolean := coalesce(p_ativo, true);
  v_ordem integer := coalesce(p_ordem, 0);
  v_existente public.mercados%rowtype;
begin
  perform public.exigir_capacidade('plataforma.ver');

  if v_modalidade not in ('Futebol', 'NBA', 'Hóquei no gelo', 'Ténis') then
    raise exception 'Escolhe uma modalidade disponível: Futebol, NBA, Hóquei no gelo ou Ténis.' using errcode = '22023';
  end if;
  if length(v_nome) < 1 or length(v_nome) > 120 then
    raise exception 'O nome do mercado tem de ter entre 1 e 120 caracteres.' using errcode = '22023';
  end if;

  select coalesce(array_agg(distinct left(btrim(x), 120)), '{}'::text[])
    into v_aliases
    from unnest(coalesce(p_aliases, '{}'::text[])) as x
   where length(btrim(coalesce(x, ''))) > 0;

  if v_id is null then
    v_id := 'mercado-' || substring(replace(gen_random_uuid()::text, '-', '') from 1 for 12);
  end if;

  select * into v_existente from public.mercados m where m.id = v_id for update;
  if found then
    -- Ao renomear, o nome antigo fica como alias para que palpites históricos
    -- com esse texto não voltem a criar um mercado duplicado no registo automático.
    if public._mercado_normalizar(v_existente.nome) <> public._mercado_normalizar(v_nome)
       and not exists (
         select 1 from unnest(v_aliases) as a(alias)
         where public._mercado_normalizar(a.alias) = public._mercado_normalizar(v_existente.nome)
       ) then
      v_aliases := array_append(v_aliases, v_existente.nome);
    end if;
    update public.mercados
       set modalidade = v_modalidade,
           nome = v_nome,
           aliases = v_aliases,
           ativo = v_ativo,
           ordem = v_ordem
     where id = v_id;
  else
    insert into public.mercados (id, modalidade, nome, aliases, ativo, ordem)
    values (v_id, v_modalidade, v_nome, v_aliases, v_ativo, v_ordem);
  end if;

  return (
    select jsonb_build_object(
      'id', m.id, 'modalidade', m.modalidade, 'nome', m.nome,
      'aliases', m.aliases, 'ativo', m.ativo, 'ordem', m.ordem,
      'atualizado_em', m.atualizado_em
    )
    from public.mercados m where m.id = v_id
  );
exception
  when unique_violation then
    raise exception 'Já existe um mercado com esse nome nessa modalidade.' using errcode = '23505';
end;
$$;

revoke all on function public.mercados_ativa() from public;
revoke all on function public.admin_guardar_mercado(text, text, text, text[], boolean, integer) from public;
grant execute on function public.mercados_ativa() to anon, authenticated;
grant execute on function public.admin_guardar_mercado(text, text, text, text[], boolean, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Registo automático de mercados personalizados vindos dos palpites
-- ---------------------------------------------------------------------------
create or replace function public._garantir_mercado(p_modalidade text, p_mercado text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_modalidade text := btrim(coalesce(p_modalidade, ''));
  v_nome text := left(btrim(coalesce(p_mercado, '')), 120);
  v_norm_mod text;
  v_norm_nome text;
  v_ordem integer;
begin
  -- Modalidades históricas fora das quatro atuais não entram no catálogo.
  if v_modalidade not in ('Futebol', 'NBA', 'Hóquei no gelo', 'Ténis') then
    return;
  end if;
  if v_nome = '' then
    return;
  end if;

  v_norm_mod := public._mercado_normalizar(v_modalidade);
  v_norm_nome := public._mercado_normalizar(v_nome);

  if exists (
    select 1
    from public.mercados m
    where public._mercado_normalizar(m.modalidade) = v_norm_mod
      and (
        public._mercado_normalizar(m.nome) = v_norm_nome
        or exists (
          select 1 from unnest(m.aliases) as a(alias)
          where public._mercado_normalizar(a.alias) = v_norm_nome
        )
      )
  ) then
    return;
  end if;

  select coalesce(max(m.ordem), 0) + 1
    into v_ordem
    from public.mercados m
   where public._mercado_normalizar(m.modalidade) = v_norm_mod;

  insert into public.mercados (id, modalidade, nome, aliases, ativo, ordem)
  values (
    'mercado-' || substring(md5(v_norm_mod || '|' || v_norm_nome) from 1 for 12),
    v_modalidade,
    v_nome,
    '{}'::text[],
    true,
    v_ordem
  )
  on conflict do nothing;
end;
$$;

revoke all on function public._garantir_mercado(text, text) from public, anon, authenticated;

create or replace function public.tips_registar_mercado()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._garantir_mercado(new.modalidade, new.mercado);
  return new;
end;
$$;

revoke all on function public.tips_registar_mercado() from public, anon, authenticated;

drop trigger if exists tips_registar_mercado on public.tips;
create trigger tips_registar_mercado
  after insert or update of modalidade, mercado on public.tips
  for each row execute function public.tips_registar_mercado();

comment on function public.tips_registar_mercado() is
  'Regista automaticamente em public.mercados um mercado personalizado escrito em tips.mercado (por modalidade), sem alterar o snapshot histórico da tip.';

-- Mercados personalizados já existentes nos palpites passam a constar do catálogo.
do $$
declare
  v_linha record;
begin
  for v_linha in
    select distinct t.modalidade, btrim(t.mercado) as mercado
    from public.tips t
    where t.modalidade in ('Futebol', 'NBA', 'Hóquei no gelo', 'Ténis')
      and length(btrim(coalesce(t.mercado, ''))) > 0
  loop
    perform public._garantir_mercado(v_linha.modalidade, v_linha.mercado);
  end loop;
end $$;

notify pgrst, 'reload schema';
