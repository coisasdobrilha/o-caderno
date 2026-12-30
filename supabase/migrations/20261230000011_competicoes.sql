-- O Caderno — catálogo de competições na base de dados e nome histórico nos palpites
--
-- Objetivo:
--   • guardar as competições em public.competicoes com um ID estável (slug),
--     modalidade, nome atual, aliases, ativo e ordem;
--   • ligar cada palpite novo a uma competição através de tips.competicao_id;
--   • manter tips.competicao como snapshot do nome na data da publicação: se a
--     competição for renomeada no catálogo, os palpites antigos não mudam;
--   • permitir ao proprietário gerir/renomear competições em /admin sem deploy.
--
-- A tabela é semeada com o catálogo atual (catalogo.js). Os palpites existentes
-- são associados por nome/alias quando há correspondência na mesma modalidade;
-- os restantes ficam com competicao_id nulo e mantêm o texto histórico.
--
-- Aplicar depois de 20261230000010_validacao_evento.sql. Idempotente.

-- ---------------------------------------------------------------------------
-- 1. Tabela de competições
-- ---------------------------------------------------------------------------
create table if not exists public.competicoes (
  id text primary key check (length(btrim(id)) between 2 and 120),
  modalidade text not null check (length(btrim(modalidade)) > 0 and length(modalidade) <= 80),
  nome text not null check (length(btrim(nome)) > 0 and length(nome) <= 120),
  aliases text[] not null default '{}'::text[],
  ativo boolean not null default true,
  ordem integer not null default 0,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create unique index if not exists competicoes_modalidade_nome_idx
  on public.competicoes (lower(btrim(modalidade)), lower(btrim(nome)));

drop trigger if exists competicoes_atualizado_em on public.competicoes;
create trigger competicoes_atualizado_em
  before update on public.competicoes
  for each row execute function public.tocar_atualizado_em();

alter table public.competicoes enable row level security;
grant select on public.competicoes to anon, authenticated;
revoke insert, update, delete on public.competicoes from anon, authenticated;

drop policy if exists "competicoes: leitura publica" on public.competicoes;
create policy "competicoes: leitura publica"
  on public.competicoes
  for select
  to anon, authenticated
  using (true);

-- ---------------------------------------------------------------------------
-- 2. Semente do catálogo atual (catalogo.js)
-- ---------------------------------------------------------------------------
insert into public.competicoes (id, modalidade, nome, ordem) values
  ('futebol-premier-league', 'Futebol', 'Premier League', 1),
  ('futebol-championship', 'Futebol', 'Championship', 2),
  ('futebol-la-liga', 'Futebol', 'La Liga', 3),
  ('futebol-serie-a', 'Futebol', 'Serie A', 4),
  ('futebol-bundesliga', 'Futebol', 'Bundesliga', 5),
  ('futebol-ligue-1', 'Futebol', 'Ligue 1', 6),
  ('futebol-liga-portugal', 'Futebol', 'Liga Portugal', 7),
  ('futebol-primeira-liga', 'Futebol', 'Primeira Liga', 8),
  ('futebol-taca-de-portugal', 'Futebol', 'Taça de Portugal', 9),
  ('futebol-taca-da-liga', 'Futebol', 'Taça da Liga', 10),
  ('futebol-champions-league', 'Futebol', 'Champions League', 11),
  ('futebol-europa-league', 'Futebol', 'Europa League', 12),
  ('futebol-conference-league', 'Futebol', 'Conference League', 13),
  ('futebol-fa-cup', 'Futebol', 'FA Cup', 14),
  ('futebol-carabao-cup', 'Futebol', 'Carabao Cup', 15),
  ('futebol-copa-del-rey', 'Futebol', 'Copa del Rey', 16),
  ('futebol-coppa-italia', 'Futebol', 'Coppa Italia', 17),
  ('futebol-dfb-pokal', 'Futebol', 'DFB-Pokal', 18),
  ('futebol-coupe-de-france', 'Futebol', 'Coupe de France', 19),
  ('futebol-copa-libertadores', 'Futebol', 'Copa Libertadores', 20),
  ('futebol-copa-sul-americana', 'Futebol', 'Copa Sul-Americana', 21),
  ('futebol-eliminatorias-do-mundial', 'Futebol', 'Eliminatórias do Mundial', 22),
  ('futebol-europeu', 'Futebol', 'Europeu', 23),
  ('futebol-mundial', 'Futebol', 'Mundial', 24),
  ('futebol-liga-dos-campeoes-feminina', 'Futebol', 'Liga dos Campeões Feminina', 25),
  ('nba-nba', 'NBA', 'NBA', 1),
  ('nba-nba-playoffs', 'NBA', 'NBA Playoffs', 2),
  ('nba-nba-cup', 'NBA', 'NBA Cup', 3),
  ('nba-nba-summer-league', 'NBA', 'NBA Summer League', 4),
  ('nba-g-league', 'NBA', 'G League', 5),
  ('nba-wnba', 'NBA', 'WNBA', 6),
  ('nba-euroliga', 'NBA', 'Euroliga', 7),
  ('nba-liga-acb', 'NBA', 'Liga ACB', 8),
  ('nba-liga-portuguesa-de-basquetebol', 'NBA', 'Liga Portuguesa de Basquetebol', 9),
  ('nba-ncaa', 'NBA', 'NCAA', 10),
  ('hoquei-no-gelo-nhl', 'Hóquei no gelo', 'NHL', 1),
  ('hoquei-no-gelo-khl', 'Hóquei no gelo', 'KHL', 2),
  ('hoquei-no-gelo-shl', 'Hóquei no gelo', 'SHL', 3),
  ('hoquei-no-gelo-liiga', 'Hóquei no gelo', 'Liiga', 4),
  ('hoquei-no-gelo-del', 'Hóquei no gelo', 'DEL', 5),
  ('hoquei-no-gelo-champions-hockey-league', 'Hóquei no gelo', 'Champions Hockey League', 6),
  ('hoquei-no-gelo-ligue-magnus', 'Hóquei no gelo', 'Ligue Magnus', 7),
  ('hoquei-no-gelo-liga-portuguesa-de-hoquei-no-gelo', 'Hóquei no gelo', 'Liga Portuguesa de Hóquei no Gelo', 8),
  ('hoquei-no-gelo-mundial-de-hoquei-no-gelo', 'Hóquei no gelo', 'Mundial de Hóquei no Gelo', 9),
  ('hoquei-no-gelo-olimpiadas', 'Hóquei no gelo', 'Olimpíadas', 10),
  ('tenis-atp', 'Ténis', 'ATP', 1),
  ('tenis-wta', 'Ténis', 'WTA', 2),
  ('tenis-atp-challenger', 'Ténis', 'ATP Challenger', 3),
  ('tenis-itf', 'Ténis', 'ITF', 4),
  ('tenis-grand-slam', 'Ténis', 'Grand Slam', 5),
  ('tenis-australian-open', 'Ténis', 'Australian Open', 6),
  ('tenis-roland-garros', 'Ténis', 'Roland Garros', 7),
  ('tenis-wimbledon', 'Ténis', 'Wimbledon', 8),
  ('tenis-us-open', 'Ténis', 'US Open', 9),
  ('tenis-united-cup', 'Ténis', 'United Cup', 10),
  ('tenis-davis-cup', 'Ténis', 'Davis Cup', 11),
  ('tenis-billie-jean-king-cup', 'Ténis', 'Billie Jean King Cup', 12),
  ('tenis-next-gen-atp-finals', 'Ténis', 'Next Gen ATP Finals', 13),
  ('futebol-americano-nfl', 'Futebol americano', 'NFL', 1),
  ('futebol-americano-ncaa-futebol-americano', 'Futebol americano', 'NCAA Futebol Americano', 2),
  ('futebol-americano-super-bowl', 'Futebol americano', 'Super Bowl', 3),
  ('futebol-americano-afc', 'Futebol americano', 'AFC', 4),
  ('futebol-americano-nfc', 'Futebol americano', 'NFC', 5),
  ('basebol-mlb', 'Basebol', 'MLB', 1),
  ('basebol-world-baseball-classic', 'Basebol', 'World Baseball Classic', 2),
  ('basebol-npb', 'Basebol', 'NPB', 3),
  ('basebol-kbo', 'Basebol', 'KBO', 4),
  ('andebol-liga-portugal-de-andebol', 'Andebol', 'Liga Portugal de Andebol', 1),
  ('andebol-ehf-champions-league', 'Andebol', 'EHF Champions League', 2),
  ('andebol-ehf-european-league', 'Andebol', 'EHF European League', 3),
  ('andebol-mundial-de-andebol', 'Andebol', 'Mundial de Andebol', 4),
  ('andebol-europeu-de-andebol', 'Andebol', 'Europeu de Andebol', 5),
  ('voleibol-liga-portugal-de-voleibol', 'Voleibol', 'Liga Portugal de Voleibol', 1),
  ('voleibol-cev-champions-league', 'Voleibol', 'CEV Champions League', 2),
  ('voleibol-cev-cup', 'Voleibol', 'CEV Cup', 3),
  ('voleibol-liga-das-nacoes', 'Voleibol', 'Liga das Nações', 4),
  ('voleibol-mundial-de-voleibol', 'Voleibol', 'Mundial de Voleibol', 5),
  ('voleibol-europeu-de-voleibol', 'Voleibol', 'Europeu de Voleibol', 6),
  ('rugbi-six-nations', 'Rugbi', 'Six Nations', 1),
  ('rugbi-champions-cup', 'Rugbi', 'Champions Cup', 2),
  ('rugbi-challenge-cup', 'Rugbi', 'Challenge Cup', 3),
  ('rugbi-super-rugby', 'Rugbi', 'Super Rugby', 4),
  ('rugbi-mundial-de-rugbi', 'Rugbi', 'Mundial de Rugbi', 5),
  ('rugbi-top-14', 'Rugbi', 'Top 14', 6),
  ('rugbi-premiership-rugby', 'Rugbi', 'Premiership Rugby', 7),
  ('formula-1-formula-1', 'Fórmula 1', 'Fórmula 1', 1),
  ('formula-1-mundial-de-pilotos', 'Fórmula 1', 'Mundial de Pilotos', 2),
  ('formula-1-mundial-de-construtores', 'Fórmula 1', 'Mundial de Construtores', 3),
  ('formula-1-grande-premio', 'Fórmula 1', 'Grande Prémio', 4),
  ('ciclismo-tour-de-france', 'Ciclismo', 'Tour de France', 1),
  ('ciclismo-giro-d-italia', 'Ciclismo', 'Giro d''Italia', 2),
  ('ciclismo-vuelta-a-espana', 'Ciclismo', 'Vuelta a España', 3),
  ('ciclismo-mundial-de-ciclismo', 'Ciclismo', 'Mundial de Ciclismo', 4),
  ('ciclismo-volta-a-portugal', 'Ciclismo', 'Volta a Portugal', 5),
  ('ciclismo-classicas', 'Ciclismo', 'Clássicas', 6),
  ('mma-ufc', 'MMA', 'UFC', 1),
  ('mma-pfl', 'MMA', 'PFL', 2),
  ('mma-bellator', 'MMA', 'Bellator', 3),
  ('mma-one-championship', 'MMA', 'ONE Championship', 4),
  ('mma-cage-warriors', 'MMA', 'Cage Warriors', 5),
  ('boxe-boxe-profissional', 'Boxe', 'Boxe Profissional', 1),
  ('boxe-wba', 'Boxe', 'WBA', 2),
  ('boxe-wbc', 'Boxe', 'WBC', 3),
  ('boxe-ibf', 'Boxe', 'IBF', 4),
  ('boxe-wbo', 'Boxe', 'WBO', 5),
  ('boxe-olimpiadas', 'Boxe', 'Olimpíadas', 6)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 3. Gestão de competições (só proprietário / capacidade plataforma.ver)
-- ---------------------------------------------------------------------------
create or replace function public.competicoes_ativa()
returns boolean
language sql
stable
as $$
  select true;
$$;

create or replace function public.admin_guardar_competicao(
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
  v_existente public.competicoes%rowtype;
begin
  perform public.exigir_capacidade('plataforma.ver');

  if length(v_modalidade) < 1 or length(v_modalidade) > 80 then
    raise exception 'Escolhe uma modalidade válida.' using errcode = '22023';
  end if;
  if length(v_nome) < 1 or length(v_nome) > 120 then
    raise exception 'O nome da competição tem de ter entre 1 e 120 caracteres.' using errcode = '22023';
  end if;

  select coalesce(array_agg(distinct left(btrim(x), 120)), '{}'::text[])
    into v_aliases
    from unnest(coalesce(p_aliases, '{}'::text[])) as x
   where length(btrim(coalesce(x, ''))) > 0;

  if v_id is null then
    v_id := 'comp-' || substring(replace(gen_random_uuid()::text, '-', '') from 1 for 12);
  end if;

  select * into v_existente from public.competicoes c where c.id = v_id for update;
  if found then
    update public.competicoes
       set modalidade = v_modalidade,
           nome = v_nome,
           aliases = v_aliases,
           ativo = v_ativo,
           ordem = v_ordem
     where id = v_id;
  else
    insert into public.competicoes (id, modalidade, nome, aliases, ativo, ordem)
    values (v_id, v_modalidade, v_nome, v_aliases, v_ativo, v_ordem);
  end if;

  return (
    select jsonb_build_object(
      'id', c.id, 'modalidade', c.modalidade, 'nome', c.nome,
      'aliases', c.aliases, 'ativo', c.ativo, 'ordem', c.ordem,
      'atualizado_em', c.atualizado_em
    )
    from public.competicoes c where c.id = v_id
  );
exception
  when unique_violation then
    raise exception 'Já existe uma competição com esse nome nessa modalidade.' using errcode = '23505';
end;
$$;

revoke all on function public.competicoes_ativa() from public;
revoke all on function public.admin_guardar_competicao(text, text, text, text[], boolean, integer) from public;
grant execute on function public.competicoes_ativa() to anon, authenticated;
grant execute on function public.admin_guardar_competicao(text, text, text, text[], boolean, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. tips.competicao_id (ID estável; tips.competicao continua snapshot histórico)
-- ---------------------------------------------------------------------------
alter table public.tips
  add column if not exists competicao_id text references public.competicoes (id) on delete set null;

create index if not exists tips_competicao_id_idx on public.tips (competicao_id);

update public.tips t
   set competicao_id = c.id
  from public.competicoes c
 where t.competicao_id is null
   and lower(btrim(c.modalidade)) = lower(btrim(t.modalidade))
   and (
     lower(btrim(c.nome)) = lower(btrim(t.competicao))
     or exists (
       select 1 from unnest(c.aliases) a
       where lower(btrim(a)) = lower(btrim(t.competicao))
     )
   );

comment on column public.tips.competicao_id is
  'Ligação estável à competição no catálogo; tips.competicao preserva o nome na data da publicação.';

-- ---------------------------------------------------------------------------
-- 5. Exportar/importar conteúdo: preservar competicao_id e o snapshot do nome
-- ---------------------------------------------------------------------------
create or replace function public._conteudo_palpite_difere(p_atual public.tips, p_novo jsonb)
returns boolean
language sql
immutable
set search_path = public
as $$
  select p_atual.ordem is distinct from (p_novo ->> 'ordem')::integer
      or p_atual.destaque is distinct from (p_novo ->> 'destaque')::boolean
      or p_atual.unidades is distinct from (p_novo ->> 'unidades')::numeric
      or p_atual.modalidade is distinct from (p_novo ->> 'modalidade')
      or p_atual.competicao_id is distinct from (p_novo ->> 'competicao_id')
      or p_atual.competicao is distinct from (p_novo ->> 'competicao')
      or p_atual.evento is distinct from (p_novo ->> 'evento')
      or p_atual.mercado is distinct from (p_novo ->> 'mercado')
      or p_atual.selecao is distinct from (p_novo ->> 'selecao')
      or p_atual.odd_ref is distinct from (p_novo ->> 'odd_ref')::numeric
      or p_atual.hora_ref is distinct from (p_novo ->> 'hora_ref')
      or p_atual.risco is distinct from (p_novo ->> 'risco')
      or p_atual.tese is distinct from (p_novo ->> 'tese')
      or p_atual.estado is distinct from (p_novo ->> 'estado')
      or p_atual.nota_estado is distinct from (p_novo ->> 'nota_estado')
  ;
$$;


create or replace function public.admin_exportar_conteudo()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dados jsonb;
  v_resumo jsonb;
begin
  perform public.exigir_capacidade('plataforma.conteudo');

  select jsonb_build_object(
    'formato', 'o-caderno-conteudo',
    'versao', 1,
    'exportado_em', now(),
    'exportado_por', public.auditoria_email(),
    'autores', coalesce((
      select jsonb_agg(jsonb_build_object(
        'slug', a.slug,
        'nome', a.nome,
        'bio', a.bio,
        'ativo', a.ativo
      ) order by a.slug)
      from public.autores a
    ), '[]'::jsonb),
    'definicoes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'chave', d.chave,
        'valor', d.valor
      ) order by d.chave)
      from public.definicoes d
      where d.chave in ('aviso_global', 'manutencao')
    ), '[]'::jsonb),
    'edicoes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'numero', e.numero,
        'autor_slug', au.slug,
        'data', to_char(e.data, 'YYYY-MM-DD'),
        'hora', e.hora,
        'manchete', e.manchete,
        'intro', e.intro,
        'nota', e.nota,
        'publicado', e.publicado,
        'publicado_em', e.publicado_em,
        'eliminado_em', e.eliminado_em,
        'criado_em', e.criado_em,
        'tips', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', t.id,
            'ordem', t.ordem,
            'destaque', t.destaque,
            'unidades', t.unidades,
            'modalidade', t.modalidade,
            'competicao_id', t.competicao_id,
            'competicao', t.competicao,
            'evento', t.evento,
            'mercado', t.mercado,
            'selecao', t.selecao,
            'odd_ref', t.odd_ref,
            'hora_ref', t.hora_ref,
            'risco', t.risco,
            'tese', t.tese,
            'estado', t.estado,
            'nota_estado', t.nota_estado,
            'liquidado_em', t.liquidado_em,
            'criado_em', t.criado_em
          ) order by t.ordem nulls last, t.id)
          from public.tips t
          where t.edicao = e.numero
        ), '[]'::jsonb)
      ) order by e.numero)
      from public.editions e
      join public.autores au on au.id = e.autor_id
    ), '[]'::jsonb)
  ) into v_dados;

  v_resumo := jsonb_build_object(
    'edicoes', jsonb_array_length(v_dados -> 'edicoes'),
    'palpites', (select count(*)::integer from public.tips),
    'autores', jsonb_array_length(v_dados -> 'autores'),
    'definicoes', jsonb_array_length(v_dados -> 'definicoes')
  );

  perform public.registar_auditoria('conteudo.exportado', 'conteudo', null, null, null, v_resumo);
  return v_dados;
end;
$$;


create or replace function public.admin_importar_conteudo(
  p_dados jsonb,
  p_modo text default 'atualizar'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_modo text := lower(btrim(coalesce(p_modo, 'atualizar')));
  v_versao numeric;
  v_autores jsonb;
  v_defs jsonb;
  v_edicoes jsonb;
  v_autores_norm jsonb := '[]'::jsonb;
  v_defs_norm jsonb := '[]'::jsonb;
  v_edicoes_norm jsonb := '[]'::jsonb;
  v_item jsonb;
  v_tip jsonb;
  v_tips_norm jsonb;
  v_slugs text[] := '{}';
  v_chaves_vistas text[] := '{}';
  v_numeros integer[] := '{}';
  v_tip_ids text[] := '{}';
  v_slug text;
  v_nome text;
  v_bio text;
  v_ativo boolean;
  v_chave text;
  v_valor jsonb;
  v_norm jsonb;
  v_def_ativo boolean;
  v_def_texto text;
  v_def_titulo text;
  v_numero integer;
  v_autor_slug text;
  v_autor_id uuid;
  v_data date;
  v_hora text;
  v_manchete text;
  v_intro text;
  v_nota text;
  v_publicado boolean;
  v_publicado_em timestamptz;
  v_eliminado_em timestamptz;
  v_criado_em timestamptz;
  v_tip_id text;
  v_ordem integer;
  v_destaque boolean;
  v_unidades numeric;
  v_modalidade text;
  v_competicao_id text;
  v_competicao text;
  v_evento text;
  v_mercado text;
  v_selecao text;
  v_odd_ref numeric;
  v_hora_ref text;
  v_risco text;
  v_tese text;
  v_estado text;
  v_nota_estado text;
  v_liquidado_em timestamptz;
  v_tip_criado_em timestamptz;
  v_total_palpites integer := 0;
  v_ator_email text;
  v_autor public.autores%rowtype;
  v_ed public.editions%rowtype;
  v_tip_row public.tips%rowtype;
  v_def_valor jsonb;
  v_ed_difere boolean;
  v_tem_alteracao boolean;
  v_snap_id bigint;
  v_removidos integer;
  v_existente_edicao integer;
  v_autores_criados integer := 0;
  v_autores_atualizados integer := 0;
  v_autores_iguais integer := 0;
  v_autores_removidos integer := 0;
  v_autores_preservados integer := 0;
  v_defs_atualizadas integer := 0;
  v_defs_iguais integer := 0;
  v_edicoes_criadas integer := 0;
  v_edicoes_atualizadas integer := 0;
  v_edicoes_iguais integer := 0;
  v_edicoes_removidas integer := 0;
  v_tips_criados integer := 0;
  v_tips_atualizados integer := 0;
  v_tips_iguais integer := 0;
  v_tips_removidos integer := 0;
  v_versoes_guardadas integer := 0;
begin
  perform public.exigir_capacidade('plataforma.conteudo');
  v_ator_email := public.auditoria_email();

  if p_dados is null or jsonb_typeof(p_dados) <> 'object' then
    raise exception 'Ficheiro inválido: o conteúdo tem de ser um objeto JSON.' using errcode = '22023';
  end if;
  if pg_column_size(p_dados) > 10 * 1024 * 1024 then
    raise exception 'Ficheiro demasiado grande para importar (máximo 10 MB).' using errcode = '22023';
  end if;
  if v_modo not in ('atualizar', 'substituir') then
    raise exception 'Modo de importação inválido: usa "atualizar" ou "substituir".' using errcode = '22023';
  end if;
  if (p_dados ->> 'formato') is distinct from 'o-caderno-conteudo' then
    raise exception 'Ficheiro inválido: não é uma exportação de conteúdo do O Caderno.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_dados -> 'versao') is distinct from 'number' then
    raise exception 'Ficheiro inválido: falta a versão do formato.' using errcode = '22023';
  end if;
  begin
    v_versao := (p_dados ->> 'versao')::numeric;
  exception when others then
    raise exception 'Ficheiro inválido: versão de formato inválida.' using errcode = '22023';
  end;
  if v_versao <> 1 then
    raise exception 'Ficheiro inválido: versão de formato não suportada (esperada: 1).' using errcode = '22023';
  end if;

  v_autores := p_dados -> 'autores';
  v_defs := p_dados -> 'definicoes';
  v_edicoes := p_dados -> 'edicoes';

  if jsonb_typeof(v_autores) is distinct from 'array' then
    raise exception 'Ficheiro inválido: falta a lista "autores".' using errcode = '22023';
  end if;
  if jsonb_typeof(v_defs) is distinct from 'array' then
    raise exception 'Ficheiro inválido: falta a lista "definicoes".' using errcode = '22023';
  end if;
  if jsonb_typeof(v_edicoes) is distinct from 'array' then
    raise exception 'Ficheiro inválido: falta a lista "edicoes".' using errcode = '22023';
  end if;
  if jsonb_array_length(v_autores) > 500 then
    raise exception 'Ficheiro inválido: demasiados autores (máximo 500).' using errcode = '22023';
  end if;
  if jsonb_array_length(v_defs) > 10 then
    raise exception 'Ficheiro inválido: demasiadas definições (máximo 10).' using errcode = '22023';
  end if;
  if jsonb_array_length(v_edicoes) > 5000 then
    raise exception 'Ficheiro inválido: demasiadas edições (máximo 5000).' using errcode = '22023';
  end if;

  -- 4.1 Autores
  for v_item in select value from jsonb_array_elements(v_autores) loop
    perform public._conteudo_objeto(v_item, 'um autor');
    v_slug := public._conteudo_slug(v_item -> 'slug', 'autores.slug');
    if v_slug = any(v_slugs) then
      raise exception 'Ficheiro inválido: autor "%" duplicado.', v_slug using errcode = '22023';
    end if;
    v_nome := public._conteudo_texto(v_item -> 'nome', 'autores.nome', 1, 80);
    v_bio := public._conteudo_texto(v_item -> 'bio', 'autores.bio', 0, 600);
    v_ativo := public._conteudo_booleano(v_item -> 'ativo', 'autores.ativo');
    v_slugs := array_append(v_slugs, v_slug);
    v_autores_norm := v_autores_norm || jsonb_build_array(jsonb_build_object(
      'slug', v_slug, 'nome', v_nome, 'bio', v_bio, 'ativo', v_ativo
    ));
  end loop;
  if array_length(v_slugs, 1) is null then
    raise exception 'Ficheiro inválido: tem de incluir pelo menos um autor.' using errcode = '22023';
  end if;

  -- 4.2 Definições (aviso global e manutenção)
  for v_item in select value from jsonb_array_elements(v_defs) loop
    perform public._conteudo_objeto(v_item, 'uma definição');
    v_chave := lower(public._conteudo_texto(v_item -> 'chave', 'definicoes.chave', 2, 60));
    if v_chave = any(v_chaves_vistas) then
      raise exception 'Ficheiro inválido: definição "%" duplicada.', v_chave using errcode = '22023';
    end if;
    v_valor := v_item -> 'valor';
    if jsonb_typeof(v_valor) is distinct from 'object' then
      raise exception 'Ficheiro inválido: o valor da definição "%" tem de ser um objeto JSON.', v_chave using errcode = '22023';
    end if;
    if v_chave = 'aviso_global' then
      v_def_ativo := case when jsonb_typeof(v_valor -> 'ativo') = 'boolean' then (v_valor ->> 'ativo')::boolean else false end;
      v_def_texto := btrim(coalesce(v_valor ->> 'texto', ''));
      if length(v_def_texto) > 300 then
        raise exception 'Ficheiro inválido: o aviso global não pode ter mais de 300 caracteres.' using errcode = '22023';
      end if;
      if v_def_ativo and v_def_texto = '' then
        raise exception 'Ficheiro inválido: o aviso global ativo precisa de texto.' using errcode = '22023';
      end if;
      v_norm := jsonb_build_object(
        'ativo', v_def_ativo,
        'texto', v_def_texto,
        'nivel', case when coalesce(v_valor ->> 'nivel', 'info') = 'destaque' then 'destaque' else 'info' end
      );
    elsif v_chave = 'manutencao' then
      v_def_ativo := case when jsonb_typeof(v_valor -> 'ativa') = 'boolean' then (v_valor ->> 'ativa')::boolean else false end;
      v_def_titulo := btrim(coalesce(v_valor ->> 'titulo', ''));
      v_def_texto := btrim(coalesce(v_valor ->> 'texto', ''));
      if length(v_def_titulo) > 120 then
        raise exception 'Ficheiro inválido: o título da manutenção não pode ter mais de 120 caracteres.' using errcode = '22023';
      end if;
      if length(v_def_texto) > 600 then
        raise exception 'Ficheiro inválido: o texto da manutenção não pode ter mais de 600 caracteres.' using errcode = '22023';
      end if;
      if v_def_ativo and (v_def_titulo = '' or v_def_texto = '') then
        raise exception 'Ficheiro inválido: a manutenção ativa precisa de título e texto.' using errcode = '22023';
      end if;
      if v_def_titulo = '' then v_def_titulo := 'Voltamos já.'; end if;
      if v_def_texto = '' then v_def_texto := 'O Caderno está em manutenção. As edições voltam a estar disponíveis em breve.'; end if;
      v_norm := jsonb_build_object('ativa', v_def_ativo, 'titulo', v_def_titulo, 'texto', v_def_texto);
    else
      raise exception 'Ficheiro inválido: definição desconhecida "%".', v_chave using errcode = '22023';
    end if;
    v_chaves_vistas := array_append(v_chaves_vistas, v_chave);
    v_defs_norm := v_defs_norm || jsonb_build_array(jsonb_build_object('chave', v_chave, 'valor', v_norm));
  end loop;

  -- 4.3 Edições e palpites
  for v_item in select value from jsonb_array_elements(v_edicoes) loop
    perform public._conteudo_objeto(v_item, 'uma edição');
    v_numero := public._conteudo_inteiro(v_item -> 'numero', 'edicoes.numero');
    if v_numero <= 0 then
      raise exception 'Ficheiro inválido: o número da edição tem de ser positivo.' using errcode = '22023';
    end if;
    if v_numero = any(v_numeros) then
      raise exception 'Ficheiro inválido: edição n.º % duplicada.', v_numero using errcode = '22023';
    end if;
    v_autor_slug := public._conteudo_slug(v_item -> 'autor_slug', 'edicoes.autor_slug');
    if not (v_autor_slug = any(v_slugs)) then
      raise exception 'Ficheiro inválido: a edição n.º % refere o autor "%", que não está na lista de autores.', v_numero, v_autor_slug using errcode = '22023';
    end if;
    v_data := public._conteudo_data(v_item -> 'data', 'edicoes.data');
    v_hora := public._conteudo_hora(v_item -> 'hora', 'edicoes.hora');
    v_manchete := public._conteudo_texto(v_item -> 'manchete', 'edicoes.manchete', 1);
    v_intro := public._conteudo_texto(v_item -> 'intro', 'edicoes.intro', 1);
    v_nota := public._conteudo_texto(v_item -> 'nota', 'edicoes.nota', 0);
    v_publicado := public._conteudo_booleano(v_item -> 'publicado', 'edicoes.publicado');
    v_publicado_em := public._conteudo_timestamptz(v_item -> 'publicado_em', 'edicoes.publicado_em', false);
    if v_publicado and v_publicado_em is null then
      raise exception 'Ficheiro inválido: a edição n.º % está publicada mas não tem "publicado_em".', v_numero using errcode = '22023';
    end if;
    if not v_publicado and v_publicado_em is not null then
      raise exception 'Ficheiro inválido: a edição n.º % não está publicada mas tem "publicado_em".', v_numero using errcode = '22023';
    end if;
    v_eliminado_em := public._conteudo_timestamptz(v_item -> 'eliminado_em', 'edicoes.eliminado_em', false);
    v_criado_em := public._conteudo_timestamptz(v_item -> 'criado_em', 'edicoes.criado_em', false);
    if jsonb_typeof(v_item -> 'tips') is distinct from 'array' then
      raise exception 'Ficheiro inválido: a edição n.º % tem de ter a lista "tips".', v_numero using errcode = '22023';
    end if;
    if jsonb_array_length(v_item -> 'tips') > 500 then
      raise exception 'Ficheiro inválido: a edição n.º % tem demasiados palpites (máximo 500).', v_numero using errcode = '22023';
    end if;

    v_tips_norm := '[]'::jsonb;
    for v_tip in select value from jsonb_array_elements(v_item -> 'tips') loop
      perform public._conteudo_objeto(v_tip, 'um palpite');
      v_tip_id := public._conteudo_texto(v_tip -> 'id', 'tips.id', 1, 100);
      if v_tip_id !~ '^[A-Za-z0-9._-]+$' then
        raise exception 'Ficheiro inválido: ID de palpite inválido "%".', v_tip_id using errcode = '22023';
      end if;
      if v_tip_id = any(v_tip_ids) then
        raise exception 'Ficheiro inválido: palpite "%" duplicado.', v_tip_id using errcode = '22023';
      end if;
      v_tip_ids := array_append(v_tip_ids, v_tip_id);
      v_ordem := public._conteudo_inteiro(v_tip -> 'ordem', 'tips.ordem');
      v_destaque := public._conteudo_booleano(v_tip -> 'destaque', 'tips.destaque');
      v_unidades := round(public._conteudo_numero(v_tip -> 'unidades', 'tips.unidades'), 2);
      if v_unidades <= 0 or v_unidades > 999.99 then
        raise exception 'Ficheiro inválido: o palpite % tem "unidades" fora do intervalo (0,01 a 999,99).', v_tip_id using errcode = '22023';
      end if;
      if v_tip ? 'modalidade' and jsonb_typeof(v_tip -> 'modalidade') <> 'null' then
        v_modalidade := public._conteudo_texto(v_tip -> 'modalidade', 'tips.modalidade', 1, 80);
      else
        v_modalidade := 'Futebol';
      end if;
      if v_tip ? 'competicao_id' and jsonb_typeof(v_tip -> 'competicao_id') <> 'null' then
        v_competicao_id := public._conteudo_texto(v_tip -> 'competicao_id', 'tips.competicao_id', 1, 120);
        if not exists (select 1 from public.competicoes c where c.id = v_competicao_id) then
          raise exception 'Ficheiro inválido: o palpite % refere uma competição desconhecida.', v_tip_id using errcode = '22023';
        end if;
      else
        v_competicao_id := null;
      end if;
      v_competicao := public._conteudo_texto(v_tip -> 'competicao', 'tips.competicao', 1);
      v_evento := public._conteudo_texto(v_tip -> 'evento', 'tips.evento', 1);
      v_mercado := public._conteudo_texto(v_tip -> 'mercado', 'tips.mercado', 1);
      v_selecao := public._conteudo_texto(v_tip -> 'selecao', 'tips.selecao', 1);
      v_odd_ref := round(public._conteudo_numero(v_tip -> 'odd_ref', 'tips.odd_ref'), 3);
      if v_odd_ref < 1.01 or v_odd_ref > 9999.999 then
        raise exception 'Ficheiro inválido: o palpite % tem "odd_ref" fora do intervalo (1,01 a 9999,999).', v_tip_id using errcode = '22023';
      end if;
      v_hora_ref := public._conteudo_hora(v_tip -> 'hora_ref', 'tips.hora_ref');
      v_risco := public._conteudo_texto(v_tip -> 'risco', 'tips.risco', 1, 10);
      if v_risco not in ('baixo', 'médio', 'alto') then
        raise exception 'Ficheiro inválido: o palpite % tem um risco inválido (usa baixo, médio ou alto).', v_tip_id using errcode = '22023';
      end if;
      v_tese := public._conteudo_texto(v_tip -> 'tese', 'tips.tese', 1);
      v_estado := public._conteudo_texto(v_tip -> 'estado', 'tips.estado', 1, 20);
      if v_estado not in ('pendente', 'ganha', 'perde', 'anulada', 'meia-ganha', 'meia-perde') then
        raise exception 'Ficheiro inválido: o palpite % tem um estado inválido.', v_tip_id using errcode = '22023';
      end if;
      v_nota_estado := public._conteudo_texto(v_tip -> 'nota_estado', 'tips.nota_estado', 0);
      v_liquidado_em := public._conteudo_timestamptz(v_tip -> 'liquidado_em', 'tips.liquidado_em', false);
      if v_estado = 'pendente' and v_liquidado_em is not null then
        raise exception 'Ficheiro inválido: o palpite % está pendente mas tem "liquidado_em".', v_tip_id using errcode = '22023';
      end if;
      v_tip_criado_em := public._conteudo_timestamptz(v_tip -> 'criado_em', 'tips.criado_em', false);
      v_tips_norm := v_tips_norm || jsonb_build_array(jsonb_build_object(
        'id', v_tip_id,
        'ordem', v_ordem,
        'destaque', v_destaque,
        'unidades', v_unidades,
        'modalidade', v_modalidade,
        'competicao_id', v_competicao_id,
        'competicao', v_competicao,
        'evento', v_evento,
        'mercado', v_mercado,
        'selecao', v_selecao,
        'odd_ref', v_odd_ref,
        'hora_ref', v_hora_ref,
        'risco', v_risco,
        'tese', v_tese,
        'estado', v_estado,
        'nota_estado', v_nota_estado,
        'liquidado_em', v_liquidado_em,
        'criado_em', v_tip_criado_em
      ));
    end loop;

    v_total_palpites := v_total_palpites + jsonb_array_length(v_tips_norm);
    if v_total_palpites > 50000 then
      raise exception 'Ficheiro inválido: demasiados palpites (máximo 50000).' using errcode = '22023';
    end if;

    v_numeros := array_append(v_numeros, v_numero);
    v_edicoes_norm := v_edicoes_norm || jsonb_build_array(jsonb_build_object(
      'numero', v_numero,
      'autor_slug', v_autor_slug,
      'data', to_char(v_data, 'YYYY-MM-DD'),
      'hora', v_hora,
      'manchete', v_manchete,
      'intro', v_intro,
      'nota', v_nota,
      'publicado', v_publicado,
      'publicado_em', v_publicado_em,
      'eliminado_em', v_eliminado_em,
      'criado_em', v_criado_em,
      'tips', v_tips_norm
    ));
  end loop;

  -- Um palpite do ficheiro não pode pertencer a outra edição na base.
  for v_item in select value from jsonb_array_elements(v_edicoes_norm) loop
    for v_tip in select value from jsonb_array_elements(v_item -> 'tips') loop
      select t.edicao into v_existente_edicao
      from public.tips t
      where t.id = v_tip ->> 'id';
      if found and v_existente_edicao <> (v_item ->> 'numero')::integer then
        raise exception 'Não é possível importar: o palpite % já pertence à edição n.º %. Nada foi alterado.',
          v_tip ->> 'id', v_existente_edicao using errcode = '23505';
      end if;
    end loop;
  end loop;

  -- 4.5 Aplicar autores
  for v_item in select value from jsonb_array_elements(v_autores_norm) loop
    v_slug := v_item ->> 'slug';
    v_nome := v_item ->> 'nome';
    v_bio := v_item ->> 'bio';
    v_ativo := (v_item ->> 'ativo')::boolean;

    select * into v_autor from public.autores a where a.slug = v_slug for update;
    if not found then
      insert into public.autores (slug, nome, bio, ativo)
      values (v_slug, v_nome, v_bio, v_ativo);
      v_autores_criados := v_autores_criados + 1;
    else
      if v_autor.ativo is distinct from v_ativo and not v_ativo and exists (
        select 1 from public.admin_emails ae
        where ae.autor_id = v_autor.id and ae.papel = 'proprietario'
      ) then
        raise exception 'Não é possível importar: o autor "%" é proprietário e não pode ser desativado.', v_slug using errcode = '22023';
      end if;
      if v_autor.nome is distinct from v_nome
         or v_autor.bio is distinct from v_bio
         or v_autor.ativo is distinct from v_ativo then
        update public.autores
           set nome = v_nome, bio = v_bio, ativo = v_ativo
         where id = v_autor.id;
        v_autores_atualizados := v_autores_atualizados + 1;
      else
        v_autores_iguais := v_autores_iguais + 1;
      end if;
    end if;
  end loop;

  -- 4.6 Aplicar definições
  for v_item in select value from jsonb_array_elements(v_defs_norm) loop
    v_chave := v_item ->> 'chave';
    v_norm := v_item -> 'valor';

    v_def_valor := null;
    select d.valor into v_def_valor from public.definicoes d where d.chave = v_chave for update;
    if not found then
      insert into public.definicoes (chave, valor, publico, atualizado_por, atualizado_por_email)
      values (v_chave, v_norm, true, public.autor_atual_id(), v_ator_email);
      v_defs_atualizadas := v_defs_atualizadas + 1;
    elsif v_def_valor is distinct from v_norm then
      update public.definicoes
         set valor = v_norm,
             atualizado_por = public.autor_atual_id(),
             atualizado_por_email = v_ator_email
       where chave = v_chave;
      v_defs_atualizadas := v_defs_atualizadas + 1;
    else
      v_defs_iguais := v_defs_iguais + 1;
    end if;
  end loop;

  -- 4.7 Aplicar edições e palpites
  for v_item in select value from jsonb_array_elements(v_edicoes_norm) loop
    v_numero := (v_item ->> 'numero')::integer;
    v_autor_slug := v_item ->> 'autor_slug';
    v_autor_id := null;
    select id into v_autor_id from public.autores where slug = v_autor_slug;
    if not found then
      raise exception 'Não foi possível encontrar o autor "%" durante a importação.', v_autor_slug using errcode = 'P0002';
    end if;
    v_data := (v_item ->> 'data')::date;
    v_hora := v_item ->> 'hora';
    v_manchete := v_item ->> 'manchete';
    v_intro := v_item ->> 'intro';
    v_nota := v_item ->> 'nota';
    v_publicado := (v_item ->> 'publicado')::boolean;
    v_publicado_em := (v_item ->> 'publicado_em')::timestamptz;
    v_eliminado_em := (v_item ->> 'eliminado_em')::timestamptz;
    v_criado_em := (v_item ->> 'criado_em')::timestamptz;
    v_tips_norm := v_item -> 'tips';

    select * into v_ed from public.editions e where e.numero = v_numero for update;
    if not found then
      insert into public.editions (
        numero, autor_id, data, hora, manchete, intro, nota,
        publicado, publicado_em, eliminado_em, criado_em
      ) values (
        v_numero, v_autor_id, v_data, v_hora, v_manchete, v_intro, v_nota,
        v_publicado, v_publicado_em, v_eliminado_em, coalesce(v_criado_em, now())
      );
      v_edicoes_criadas := v_edicoes_criadas + 1;
      for v_tip in select value from jsonb_array_elements(v_tips_norm) loop
        v_tip_id := v_tip ->> 'id';
        insert into public.tips (
          id, edicao, ordem, destaque, unidades, modalidade, competicao_id, competicao, evento, mercado, selecao,
          odd_ref, hora_ref, risco, tese, estado, nota_estado, liquidado_em, criado_em
        ) values (
          v_tip_id, v_numero,
          (v_tip ->> 'ordem')::integer,
          (v_tip ->> 'destaque')::boolean,
          (v_tip ->> 'unidades')::numeric,
          v_tip ->> 'modalidade',
          nullif(v_tip ->> 'competicao_id', ''),
          v_tip ->> 'competicao',
          v_tip ->> 'evento',
          v_tip ->> 'mercado',
          v_tip ->> 'selecao',
          (v_tip ->> 'odd_ref')::numeric,
          v_tip ->> 'hora_ref',
          v_tip ->> 'risco',
          v_tip ->> 'tese',
          v_tip ->> 'estado',
          v_tip ->> 'nota_estado',
          (v_tip ->> 'liquidado_em')::timestamptz,
          coalesce((v_tip ->> 'criado_em')::timestamptz, now())
        );
        v_tips_criados := v_tips_criados + 1;
      end loop;
    else
      v_ed_difere := (
        v_ed.autor_id is distinct from v_autor_id
        or v_ed.data is distinct from v_data
        or v_ed.hora is distinct from v_hora
        or v_ed.manchete is distinct from v_manchete
        or v_ed.intro is distinct from v_intro
        or v_ed.nota is distinct from v_nota
        or v_ed.publicado is distinct from v_publicado
        or v_ed.publicado_em is distinct from v_publicado_em
        or v_ed.eliminado_em is distinct from v_eliminado_em
      );

      -- Um palpite removido não pode ter apostas de leitores (FK restrict).
      if exists (
        select 1
        from public.tips t
        where t.edicao = v_numero
          and not exists (
            select 1 from jsonb_array_elements(v_tips_norm) x where x ->> 'id' = t.id
          )
          and exists (select 1 from public.bets b where b.tip_id = t.id)
      ) then
        raise exception 'Não é possível importar: há apostas de leitores ligadas a um palpite da edição n.º % que não está no ficheiro. Nada foi alterado.',
          v_numero using errcode = '23503';
      end if;

      v_tem_alteracao := v_ed_difere;
      if not v_tem_alteracao and exists (
        select 1
        from public.tips t
        where t.edicao = v_numero
          and not exists (
            select 1 from jsonb_array_elements(v_tips_norm) x where x ->> 'id' = t.id
          )
      ) then
        v_tem_alteracao := true;
      end if;
      if not v_tem_alteracao then
        for v_tip in select value from jsonb_array_elements(v_tips_norm) loop
          select * into v_tip_row from public.tips t where t.id = v_tip ->> 'id';
          if not found or public._conteudo_palpite_difere(v_tip_row, v_tip) then
            v_tem_alteracao := true;
            exit;
          end if;
        end loop;
      end if;

      if not v_tem_alteracao then
        v_edicoes_iguais := v_edicoes_iguais + 1;
        v_tips_iguais := v_tips_iguais + jsonb_array_length(v_tips_norm);
      else
        v_snap_id := public._snapshot_edicao(v_numero, 'antes_importar');
        if v_snap_id is not null then
          v_versoes_guardadas := v_versoes_guardadas + 1;
        end if;

        if v_ed_difere then
          update public.editions
             set autor_id = v_autor_id,
                 data = v_data,
                 hora = v_hora,
                 manchete = v_manchete,
                 intro = v_intro,
                 nota = v_nota,
                 publicado = v_publicado,
                 publicado_em = v_publicado_em,
                 eliminado_em = v_eliminado_em
           where numero = v_numero;
          v_edicoes_atualizadas := v_edicoes_atualizadas + 1;
        else
          v_edicoes_iguais := v_edicoes_iguais + 1;
        end if;

        delete from public.tips t
         where t.edicao = v_numero
           and not exists (
             select 1 from jsonb_array_elements(v_tips_norm) x where x ->> 'id' = t.id
           );
        get diagnostics v_removidos = row_count;
        v_tips_removidos := v_tips_removidos + v_removidos;

        for v_tip in select value from jsonb_array_elements(v_tips_norm) loop
          v_tip_id := v_tip ->> 'id';
          select * into v_tip_row from public.tips t where t.id = v_tip_id;
          if not found then
            insert into public.tips (
              id, edicao, ordem, destaque, unidades, modalidade, competicao_id, competicao, evento, mercado, selecao,
              odd_ref, hora_ref, risco, tese, estado, nota_estado, liquidado_em, criado_em
            ) values (
              v_tip_id, v_numero,
              (v_tip ->> 'ordem')::integer,
              (v_tip ->> 'destaque')::boolean,
              (v_tip ->> 'unidades')::numeric,
              v_tip ->> 'modalidade',
              nullif(v_tip ->> 'competicao_id', ''),
              v_tip ->> 'competicao',
              v_tip ->> 'evento',
              v_tip ->> 'mercado',
              v_tip ->> 'selecao',
              (v_tip ->> 'odd_ref')::numeric,
              v_tip ->> 'hora_ref',
              v_tip ->> 'risco',
              v_tip ->> 'tese',
              v_tip ->> 'estado',
              v_tip ->> 'nota_estado',
              (v_tip ->> 'liquidado_em')::timestamptz,
              coalesce((v_tip ->> 'criado_em')::timestamptz, now())
            );
            v_tips_criados := v_tips_criados + 1;
          elsif public._conteudo_palpite_difere(v_tip_row, v_tip) then
            update public.tips
               set ordem = (v_tip ->> 'ordem')::integer,
                   destaque = (v_tip ->> 'destaque')::boolean,
                   unidades = (v_tip ->> 'unidades')::numeric,
                   modalidade = v_tip ->> 'modalidade',
                   competicao_id = nullif(v_tip ->> 'competicao_id', ''),
                   competicao = v_tip ->> 'competicao',
                   evento = v_tip ->> 'evento',
                   mercado = v_tip ->> 'mercado',
                   selecao = v_tip ->> 'selecao',
                   odd_ref = (v_tip ->> 'odd_ref')::numeric,
                   hora_ref = v_tip ->> 'hora_ref',
                   risco = v_tip ->> 'risco',
                   tese = v_tip ->> 'tese',
                   estado = v_tip ->> 'estado',
                   nota_estado = v_tip ->> 'nota_estado'
             where id = v_tip_id;
            v_tips_atualizados := v_tips_atualizados + 1;
          else
            v_tips_iguais := v_tips_iguais + 1;
          end if;
        end loop;
      end if;
    end if;
  end loop;

  -- 4.8 Modo "substituir": remover o que não está no ficheiro
  if v_modo = 'substituir' then
    for v_numero in
      select e.numero from public.editions e
      where not (e.numero = any(v_numeros))
      order by e.numero
    loop
      if exists (
        select 1 from public.tips t
        join public.bets b on b.tip_id = t.id
        where t.edicao = v_numero
      ) then
        raise exception 'Não é possível substituir: há apostas de leitores ligadas a palpites da edição n.º %. Nada foi alterado.',
          v_numero using errcode = '23503';
      end if;
      select count(*)::integer into v_removidos from public.tips t where t.edicao = v_numero;
      v_tips_removidos := v_tips_removidos + v_removidos;
      delete from public.editions where numero = v_numero;
      v_edicoes_removidas := v_edicoes_removidas + 1;
    end loop;

    -- Autores com acesso de equipa nunca são apagados por importação; ficam
    -- preservados e contam para o resumo.
    select count(*)::integer into v_autores_preservados
    from public.autores a
    where not (a.slug = any(v_slugs))
      and exists (select 1 from public.admin_emails ae where ae.autor_id = a.id);

    delete from public.autores a
    where not (a.slug = any(v_slugs))
      and not exists (select 1 from public.admin_emails ae where ae.autor_id = a.id);
    get diagnostics v_removidos = row_count;
    v_autores_removidos := v_autores_removidos + v_removidos;
  end if;

  -- 4.9 Guardas finais: nunca deixar o Caderno (nem a sessão atual) sem proprietário ativo
  if not exists (
    select 1
    from public.admin_emails ae
    join public.autores a on a.id = ae.autor_id
    where ae.papel = 'proprietario' and a.ativo
  ) then
    raise exception 'A importação deixaria o Caderno sem proprietário ativo. Nada foi alterado.' using errcode = '22023';
  end if;
  if v_ator_email is not null and not exists (
    select 1
    from public.admin_emails ae
    join public.autores a on a.id = ae.autor_id
    where ae.email = v_ator_email and ae.papel = 'proprietario' and a.ativo
  ) then
    raise exception 'A importação deixaria a tua conta (%) sem acesso de proprietário ativo. Nada foi alterado.', v_ator_email using errcode = '22023';
  end if;

  -- 4.10 Resumo + auditoria
  v_norm := jsonb_build_object(
    'modo', v_modo,
    'exportado_em', p_dados -> 'exportado_em',
    'exportado_por', p_dados -> 'exportado_por',
    'autores', jsonb_build_object(
      'criados', v_autores_criados,
      'atualizados', v_autores_atualizados,
      'sem_alteracao', v_autores_iguais,
      'removidos', v_autores_removidos,
      'preservados_com_acesso', v_autores_preservados
    ),
    'definicoes', jsonb_build_object(
      'atualizadas', v_defs_atualizadas,
      'sem_alteracao', v_defs_iguais
    ),
    'edicoes', jsonb_build_object(
      'criadas', v_edicoes_criadas,
      'atualizadas', v_edicoes_atualizadas,
      'sem_alteracao', v_edicoes_iguais,
      'removidas', v_edicoes_removidas
    ),
    'palpites', jsonb_build_object(
      'criados', v_tips_criados,
      'atualizados', v_tips_atualizados,
      'sem_alteracao', v_tips_iguais,
      'removidos', v_tips_removidos
    ),
    'versoes_guardadas', v_versoes_guardadas
  );

  perform public.registar_auditoria('conteudo.importado', 'conteudo', null, null, null, v_norm);
  return v_norm;
end;
$$;



-- ---------------------------------------------------------------------------
-- 6. Gravação atómica e reposição de versões: preservar competicao_id
-- ---------------------------------------------------------------------------
create or replace function public.admin_guardar_edicao(
  p_dados jsonb,
  p_modo text default 'guardar',
  p_esperado timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_modo text := lower(btrim(coalesce(p_modo, 'guardar')));
  v_autor_atual uuid := public.autor_atual_id();
  v_eh_proprietario boolean := public.e_proprietario();
  v_numero integer;
  v_autor_id_txt text;
  v_autor_id uuid;
  v_data date;
  v_hora text;
  v_manchete text;
  v_intro text;
  v_nota text;
  v_publicado boolean;
  v_publicado_em timestamptz;
  v_ed public.editions%rowtype;
  v_existe boolean := false;
  v_tips jsonb;
  v_tip jsonb;
  v_tip_norm jsonb;
  v_tips_norm jsonb := '[]'::jsonb;
  v_ids text[] := '{}';
  v_tip_id text;
  v_outra_edicao integer;
  v_ordem integer := 0;
  v_destaque boolean;
  v_unidades numeric;
  v_modalidade text;
  v_competicao_id text;
  v_competicao text;
  v_evento text;
  v_mercado text;
  v_selecao text;
  v_odd_ref numeric;
  v_hora_ref text;
  v_risco text;
  v_tese text;
  v_estado text;
  v_nota_estado text;
  v_versao_id bigint;
  v_atualizado_em timestamptz;
  v_removidos text[] := '{}';
  v_removido text;
  v_linhas integer;
begin
  if v_autor_atual is null then
    raise exception 'Sessão sem autor ativo.' using errcode = '42501';
  end if;

  if v_modo not in ('guardar', 'rascunho', 'publicar', 'publicar_agora', 'cancelar_agendamento', 'despublicar') then
    raise exception 'Modo de gravação inválido.' using errcode = '22023';
  end if;

  if p_dados is null or jsonb_typeof(p_dados) <> 'object' then
    raise exception 'Dados da edição inválidos.' using errcode = '22023';
  end if;

  v_numero := public._edicao_inteiro(p_dados -> 'numero', 'numero');
  if v_numero <= 0 then
    raise exception 'Dados inválidos: "numero" tem de ser positivo.' using errcode = '22023';
  end if;

  v_autor_id_txt := btrim(coalesce(p_dados ->> 'autor_id', ''));
  if v_autor_id_txt = '' then
    raise exception 'Falta escolher o autor.' using errcode = '22023';
  end if;
  if v_autor_id_txt !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'Dados inválidos: autor desconhecido.' using errcode = '22023';
  end if;
  v_autor_id := v_autor_id_txt::uuid;
  if not exists (select 1 from public.autores a where a.id = v_autor_id) then
    raise exception 'Dados inválidos: o autor indicado não existe.' using errcode = '22023';
  end if;

  -- Bloqueia a linha da edição (se existir) antes de validar autorização e concorrência.
  select * into v_ed from public.editions e where e.numero = v_numero for update;
  v_existe := found;

  if v_existe then
    if v_ed.eliminado_em is not null then
      raise exception 'A edição n.º % está na lixeira. Restaura-a primeiro.', v_numero using errcode = '22023';
    end if;
    if not (v_eh_proprietario or v_ed.autor_id = v_autor_atual) then
      raise exception 'Sem permissão para alterar a edição n.º %.', v_numero using errcode = '42501';
    end if;
    if p_esperado is null then
      raise exception 'A edição n.º % já existe (pode ter sido criada noutra sessão). Recarrega a lista antes de tentar novamente.', v_numero using errcode = '40001';
    end if;
    if v_ed.atualizado_em is distinct from p_esperado then
      raise exception 'A edição n.º % foi alterada noutra sessão. Recarrega a edição antes de guardar; as tuas alterações não foram aplicadas.', v_numero using errcode = '40001';
    end if;
    if not v_eh_proprietario and v_autor_id is distinct from v_ed.autor_id then
      raise exception 'Só o proprietário pode mudar o autor de uma edição.' using errcode = '42501';
    end if;
  else
    if p_esperado is not null then
      raise exception 'A edição n.º % já não existe (pode ter sido eliminada noutra sessão). Recarrega a lista.', v_numero using errcode = '40001';
    end if;
    if not v_eh_proprietario and v_autor_id is distinct from v_autor_atual then
      raise exception 'Sem permissão para criar edições com outro autor.' using errcode = '42501';
    end if;
  end if;

  -- Validar campos da edição antes de alterar qualquer coisa.
  v_data := public._edicao_data(p_dados -> 'data', 'data');
  v_hora := public._edicao_hora(p_dados -> 'hora', 'hora');
  v_manchete := public._edicao_texto(p_dados -> 'manchete', 'manchete', 1);
  v_intro := public._edicao_texto(p_dados -> 'intro', 'intro', 1);
  v_nota := public._edicao_texto_opcional(p_dados -> 'nota', 'nota');
  v_publicado := public._edicao_booleano(p_dados -> 'publicado', 'publicado');
  v_publicado_em := public._edicao_timestamptz(p_dados -> 'publicado_em', 'publicado_em');

  if v_publicado and v_publicado_em is null then
    raise exception 'Dados inválidos: uma edição publicada precisa de data de publicação.' using errcode = '22023';
  end if;
  if not v_publicado and v_publicado_em is not null then
    raise exception 'Dados inválidos: uma edição não publicada não pode ter data de publicação.' using errcode = '22023';
  end if;
  if v_modo in ('rascunho', 'cancelar_agendamento', 'despublicar') and v_publicado then
    raise exception 'Dados inválidos: a operação "%" exige uma edição não publicada.', v_modo using errcode = '22023';
  end if;
  if v_modo in ('publicar', 'publicar_agora') and not v_publicado then
    raise exception 'Dados inválidos: a operação "%" exige uma edição publicada.', v_modo using errcode = '22023';
  end if;

  -- Validar todos os palpites antes de alterar qualquer coisa.
  v_tips := p_dados -> 'tips';
  if jsonb_typeof(v_tips) is distinct from 'array' then
    raise exception 'Dados inválidos: falta a lista de palpites.' using errcode = '22023';
  end if;
  if jsonb_array_length(v_tips) < 1 then
    raise exception 'A edição precisa de pelo menos um palpite.' using errcode = '22023';
  end if;
  if jsonb_array_length(v_tips) > 500 then
    raise exception 'Dados inválidos: demasiados palpites (máximo 500).' using errcode = '22023';
  end if;

  for v_tip in select value from jsonb_array_elements(v_tips) loop
    if jsonb_typeof(v_tip) <> 'object' then
      raise exception 'Dados inválidos: cada palpite tem de ser um objeto JSON.' using errcode = '22023';
    end if;
    v_tip_id := public._edicao_texto(v_tip -> 'id', 'palpite.id', 1, 100);
    if v_tip_id !~ '^[A-Za-z0-9._-]+$' then
      raise exception 'Dados inválidos: ID de palpite inválido "%".', v_tip_id using errcode = '22023';
    end if;
    if v_tip_id = any(v_ids) then
      raise exception 'ID de palpite repetido nesta edição: %.', v_tip_id using errcode = '22023';
    end if;
    v_ids := array_append(v_ids, v_tip_id);

    select t.edicao into v_outra_edicao from public.tips t where t.id = v_tip_id;
    if found and v_outra_edicao <> v_numero then
      raise exception 'O palpite % já pertence à edição n.º %. Nada foi alterado.', v_tip_id, v_outra_edicao using errcode = '23505';
    end if;

    v_destaque := public._edicao_booleano(v_tip -> 'destaque', 'palpite.destaque');

    v_unidades := round(public._edicao_numero(v_tip -> 'unidades', 'palpite.unidades'), 2);
    if v_unidades <= 0 or v_unidades > 999.99 then
      raise exception 'Dados inválidos: o palpite % tem "unidades" fora do intervalo (0,01 a 999,99).', v_tip_id using errcode = '22023';
    end if;

    if v_tip ? 'modalidade' and jsonb_typeof(v_tip -> 'modalidade') <> 'null' then
      v_modalidade := public._edicao_texto(v_tip -> 'modalidade', 'palpite.modalidade', 1, 80);
    else
      v_modalidade := 'Futebol';
    end if;
    if v_tip ? 'competicao_id' and jsonb_typeof(v_tip -> 'competicao_id') <> 'null' then
      v_competicao_id := public._edicao_texto(v_tip -> 'competicao_id', 'palpite.competicao_id', 1, 120);
      if not exists (select 1 from public.competicoes c where c.id = v_competicao_id) then
        raise exception 'Dados inválidos: o palpite % refere uma competição desconhecida.', v_tip_id using errcode = '22023';
      end if;
    else
      v_competicao_id := null;
    end if;
    v_competicao := public._edicao_texto(v_tip -> 'competicao', 'palpite.competicao', 1);
    v_evento := public._edicao_texto(v_tip -> 'evento', 'palpite.evento', 1);
    v_mercado := public._edicao_texto(v_tip -> 'mercado', 'palpite.mercado', 1);
    v_selecao := public._edicao_texto(v_tip -> 'selecao', 'palpite.selecao', 1);

    v_odd_ref := round(public._edicao_numero(v_tip -> 'odd_ref', 'palpite.odd_ref'), 3);
    if v_odd_ref < 1.01 or v_odd_ref > 9999.999 then
      raise exception 'Dados inválidos: o palpite % tem "odd_ref" fora do intervalo (1,01 a 9999,999).', v_tip_id using errcode = '22023';
    end if;

    v_hora_ref := public._edicao_hora(v_tip -> 'hora_ref', 'palpite.hora_ref');

    v_risco := public._edicao_texto(v_tip -> 'risco', 'palpite.risco', 1, 10);
    if v_risco not in ('baixo', 'médio', 'alto') then
      raise exception 'Dados inválidos: o palpite % tem um risco inválido (usa baixo, médio ou alto).', v_tip_id using errcode = '22023';
    end if;

    v_tese := public._edicao_texto(v_tip -> 'tese', 'palpite.tese', 1);

    v_estado := public._edicao_texto(v_tip -> 'estado', 'palpite.estado', 1, 20);
    if v_estado not in ('pendente', 'ganha', 'perde', 'anulada', 'meia-ganha', 'meia-perde') then
      raise exception 'Dados inválidos: o palpite % tem um estado inválido.', v_tip_id using errcode = '22023';
    end if;

    v_nota_estado := public._edicao_texto_opcional(v_tip -> 'nota_estado', 'palpite.nota_estado');

    v_tip_norm := jsonb_build_object(
      'id', v_tip_id,
      'ordem', v_ordem,
      'destaque', v_destaque,
      'unidades', v_unidades,
      'modalidade', v_modalidade,
      'competicao_id', v_competicao_id,
      'competicao', v_competicao,
      'evento', v_evento,
      'mercado', v_mercado,
      'selecao', v_selecao,
      'odd_ref', v_odd_ref,
      'hora_ref', v_hora_ref,
      'risco', v_risco,
      'tese', v_tese,
      'estado', v_estado,
      'nota_estado', v_nota_estado
    );
    v_tips_norm := v_tips_norm || jsonb_build_array(v_tip_norm);
    v_ordem := v_ordem + 1;
  end loop;

  -- A partir daqui tudo é aplicado na mesma transação: qualquer erro reverte tudo.
  if v_existe then
    v_versao_id := public._snapshot_edicao(v_numero, 'guardar');
    update public.editions
       set autor_id = v_autor_id,
           data = v_data,
           hora = v_hora,
           manchete = v_manchete,
           intro = v_intro,
           nota = v_nota,
           publicado = v_publicado,
           publicado_em = v_publicado_em
     where numero = v_numero
     returning atualizado_em into v_atualizado_em;

    select coalesce(array_agg(t.id order by t.id), '{}')
      into v_removidos
      from public.tips t
     where t.edicao = v_numero
       and not exists (
         select 1
         from jsonb_array_elements(v_tips_norm) as x(valor)
         where x.valor ->> 'id' = t.id
       );

    select b.tip_id into v_removido
      from public.bets b
     where b.tip_id = any(v_removidos)
     order by b.tip_id
     limit 1;
    if found then
      raise exception 'Não é possível remover o palpite %: há talões de leitores associados. Nada foi alterado.', v_removido using errcode = '23503';
    end if;

    delete from public.tips
     where edicao = v_numero
       and id = any(v_removidos);
  else
    insert into public.editions (
      numero, autor_id, data, hora, manchete, intro, nota, publicado, publicado_em
    ) values (
      v_numero, v_autor_id, v_data, v_hora, v_manchete, v_intro, v_nota, v_publicado, v_publicado_em
    )
    returning atualizado_em into v_atualizado_em;
  end if;

  for v_tip in select value from jsonb_array_elements(v_tips_norm) loop
    v_tip_id := v_tip ->> 'id';
    update public.tips
       set ordem = (v_tip ->> 'ordem')::integer,
           destaque = (v_tip ->> 'destaque')::boolean,
           unidades = (v_tip ->> 'unidades')::numeric,
           modalidade = v_tip ->> 'modalidade',
           competicao_id = nullif(v_tip ->> 'competicao_id', ''),
           competicao = v_tip ->> 'competicao',
           evento = v_tip ->> 'evento',
           mercado = v_tip ->> 'mercado',
           selecao = v_tip ->> 'selecao',
           odd_ref = (v_tip ->> 'odd_ref')::numeric,
           hora_ref = v_tip ->> 'hora_ref',
           risco = v_tip ->> 'risco',
           tese = v_tip ->> 'tese',
           estado = v_tip ->> 'estado',
           nota_estado = v_tip ->> 'nota_estado'
     where id = v_tip_id
       and edicao = v_numero;
    get diagnostics v_linhas = row_count;
    if v_linhas = 0 then
      insert into public.tips (
        id, edicao, ordem, destaque, unidades, modalidade, competicao_id, competicao, evento, mercado, selecao,
        odd_ref, hora_ref, risco, tese, estado, nota_estado
      ) values (
        v_tip_id, v_numero,
        (v_tip ->> 'ordem')::integer,
        (v_tip ->> 'destaque')::boolean,
        (v_tip ->> 'unidades')::numeric,
        v_tip ->> 'modalidade',
        nullif(v_tip ->> 'competicao_id', ''),
        v_tip ->> 'competicao',
        v_tip ->> 'evento',
        v_tip ->> 'mercado',
        v_tip ->> 'selecao',
        (v_tip ->> 'odd_ref')::numeric,
        v_tip ->> 'hora_ref',
        v_tip ->> 'risco',
        v_tip ->> 'tese',
        v_tip ->> 'estado',
        v_tip ->> 'nota_estado'
      );
    end if;
  end loop;

  return jsonb_build_object(
    'numero', v_numero,
    'criado', not v_existe,
    'versao_id', v_versao_id,
    'atualizado_em', v_atualizado_em,
    'palpites', jsonb_array_length(v_tips_norm)
  );
end;
$$;


create or replace function public.admin_restaurar_versao(p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_versao public.edicoes_versoes%rowtype;
  v_ed public.editions%rowtype;
  v_snap jsonb;
  v_ed_snap jsonb;
  v_tips jsonb;
  v_tip jsonb;
  v_numero integer;
  v_autor uuid;
  v_publicado boolean;
begin
  perform public.exigir_capacidade('plataforma.versoes');

  select * into v_versao from public.edicoes_versoes where id = p_id;
  if not found then
    raise exception 'Versão não encontrada.' using errcode = 'P0002';
  end if;

  v_numero := v_versao.edicao_numero;
  v_snap := v_versao.snapshot;
  v_ed_snap := v_snap -> 'edicao';
  v_tips := case when jsonb_typeof(v_snap -> 'tips') = 'array' then v_snap -> 'tips' else '[]'::jsonb end;

  if v_ed_snap is null or jsonb_typeof(v_ed_snap) <> 'object' then
    raise exception 'A versão está corrompida (sem dados da edição).' using errcode = '22023';
  end if;

  select * into v_ed from public.editions where numero = v_numero for update;
  if not found then
    raise exception 'A edição n.º % já não existe (foi eliminada definitivamente).', v_numero using errcode = 'P0002';
  end if;

  -- Validar antes de alterar: IDs de palpites da versão não podem pertencer a outra edição.
  for v_tip in select t.valor from jsonb_array_elements(v_tips) as t(valor) loop
    if exists (
      select 1 from public.tips x
      where x.id = v_tip ->> 'id' and x.edicao <> v_numero
    ) then
      raise exception 'O palpite % desta versão já pertence a outra edição. Não foi reposto nada.', v_tip ->> 'id' using errcode = '23505';
    end if;
  end loop;

  v_autor := coalesce(nullif(v_ed_snap ->> 'autor_id', '')::uuid, v_ed.autor_id);
  if not exists (select 1 from public.autores a where a.id = v_autor) then
    raise exception 'O autor desta versão já não existe. Não foi reposto nada.' using errcode = '23503';
  end if;

  -- A reposição guarda primeiro o estado atual como versão.
  perform public._snapshot_edicao(v_numero, 'antes_restaurar');

  v_publicado := coalesce(case when jsonb_typeof(v_ed_snap -> 'publicado') = 'boolean' then (v_ed_snap ->> 'publicado')::boolean else false end, false);

  update public.editions
     set autor_id = v_autor,
         data = (v_ed_snap ->> 'data')::date,
         hora = v_ed_snap ->> 'hora',
         manchete = v_ed_snap ->> 'manchete',
         intro = v_ed_snap ->> 'intro',
         nota = coalesce(v_ed_snap ->> 'nota', ''),
         publicado = v_publicado,
         publicado_em = case when v_publicado
                             then coalesce(nullif(v_ed_snap ->> 'publicado_em', '')::timestamptz, v_ed.publicado_em, now())
                             else null end
   where numero = v_numero;

  -- Verificação prévia (a FK restrict só dispararia no fim do comando):
  -- palpites que a versão já não tem e que têm apostas ligadas bloqueiam a reposição.
  if exists (
    select 1 from public.tips t
     where t.edicao = v_numero
       and not exists (
         select 1
         from jsonb_array_elements(v_tips) as x(valor)
         where (x.valor ->> 'id') = t.id
       )
       and exists (select 1 from public.bets b where b.tip_id = t.id)
  ) then
    raise exception 'Não é possível repor: há apostas de leitores ligadas a um palpite que esta versão já não tem. Não foi reposto nada.' using errcode = '23503';
  end if;

  begin
    delete from public.tips t
     where t.edicao = v_numero
       and not exists (
         select 1
         from jsonb_array_elements(v_tips) as x(valor)
         where (x.valor ->> 'id') = t.id
       );
  exception when foreign_key_violation then
    raise exception 'Não é possível repor: há apostas de leitores ligadas a um palpite que esta versão já não tem. Não foi reposto nada.' using errcode = '23503';
  end;

  for v_tip in select t.valor from jsonb_array_elements(v_tips) as t(valor) loop
    insert into public.tips (
      id, edicao, ordem, destaque, unidades, modalidade, competicao_id, competicao, evento, mercado, selecao,
      odd_ref, hora_ref, risco, tese, estado, nota_estado, liquidado_em, criado_em
    ) values (
      v_tip ->> 'id',
      v_numero,
      coalesce((v_tip ->> 'ordem')::integer, 0),
      coalesce(case when jsonb_typeof(v_tip -> 'destaque') = 'boolean' then (v_tip ->> 'destaque')::boolean else false end, false),
      (v_tip ->> 'unidades')::numeric,
      coalesce(nullif(btrim(v_tip ->> 'modalidade'), ''), 'Futebol'),
      nullif(v_tip ->> 'competicao_id', ''),
      v_tip ->> 'competicao',
      v_tip ->> 'evento',
      v_tip ->> 'mercado',
      v_tip ->> 'selecao',
      (v_tip ->> 'odd_ref')::numeric,
      v_tip ->> 'hora_ref',
      v_tip ->> 'risco',
      v_tip ->> 'tese',
      coalesce(nullif(v_tip ->> 'estado', ''), 'pendente'),
      coalesce(v_tip ->> 'nota_estado', ''),
      nullif(v_tip ->> 'liquidado_em', '')::timestamptz,
      coalesce(nullif(v_tip ->> 'criado_em', '')::timestamptz, now())
    )
    on conflict (id) do update
      set ordem = excluded.ordem,
          destaque = excluded.destaque,
          unidades = excluded.unidades,
          modalidade = excluded.modalidade,
          competicao_id = excluded.competicao_id,
          competicao = excluded.competicao,
          evento = excluded.evento,
          mercado = excluded.mercado,
          selecao = excluded.selecao,
          odd_ref = excluded.odd_ref,
          hora_ref = excluded.hora_ref,
          risco = excluded.risco,
          tese = excluded.tese,
          estado = excluded.estado,
          nota_estado = excluded.nota_estado
      where tips.edicao = v_numero;

    if not found then
      raise exception 'O palpite % não pôde ser reposto (já pertence a outra edição). Não foi reposto nada.', v_tip ->> 'id' using errcode = '23505';
    end if;
  end loop;

  perform public.registar_auditoria(
    'edicao.versao_restaurada', 'edition', v_numero::text, v_numero, null,
    jsonb_build_object('versao_id', p_id, 'versao_criada_em', v_versao.criado_em, 'motivo_versao', v_versao.motivo)
  );

  return jsonb_build_object('numero', v_numero, 'versao_id', p_id, 'restaurada', true);
end;
$$;


notify pgrst, 'reload schema';
