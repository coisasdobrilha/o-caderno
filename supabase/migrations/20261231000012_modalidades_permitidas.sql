-- O Caderno — modalidades permitidas: Futebol, NBA, Hóquei no gelo e Ténis
--
-- O catálogo passa a ter apenas estas quatro modalidades. Esta migração:
--   • remove do catálogo de competições as linhas das modalidades retiradas
--     (os palpites que apontassem para elas ficam com competicao_id nulo,
--     mantendo o nome histórico em tips.competicao);
--   • restringe a modalidade das competições e da RPC de gestão às quatro;
--   • mantém a validação de Evento por confronto direto para as quatro
--     (texto descritivo continua aceite para valores históricos fora da lista).
--
-- Aplicar depois de 20261230000011_competicoes.sql. Idempotente.

-- ---------------------------------------------------------------------------
-- 1. Limpar competições das modalidades retiradas e restringir a coluna
-- ---------------------------------------------------------------------------
delete from public.competicoes
 where modalidade not in ('Futebol', 'NBA', 'Hóquei no gelo', 'Ténis');

alter table public.competicoes
  drop constraint if exists competicoes_modalidade_check;
alter table public.competicoes
  add constraint competicoes_modalidade_check
  check (modalidade in ('Futebol', 'NBA', 'Hóquei no gelo', 'Ténis'));

-- ---------------------------------------------------------------------------
-- 2. Gestão de competições: só as quatro modalidades
-- ---------------------------------------------------------------------------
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

  if v_modalidade not in ('Futebol', 'NBA', 'Hóquei no gelo', 'Ténis') then
    raise exception 'Escolhe uma modalidade disponível: Futebol, NBA, Hóquei no gelo ou Ténis.' using errcode = '22023';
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

revoke all on function public.admin_guardar_competicao(text, text, text, text[], boolean, integer) from public;
grant execute on function public.admin_guardar_competicao(text, text, text, text[], boolean, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Validação de Evento: as quatro modalidades são de confronto direto
-- ---------------------------------------------------------------------------
create or replace function public._validar_evento_palpite(p_modalidade text, p_evento text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v text;
  v_partes text[];
  v_a text;
  v_b text;
  v_confronto boolean;
begin
  if p_evento is null then
    raise exception 'Dados inválidos: o evento do palpite é obrigatório.' using errcode = '22023';
  end if;
  if p_evento ~ '[\n\r\t]' or p_evento ~ '[[:cntrl:]]' then
    raise exception 'Dados inválidos: o evento do palpite tem de estar numa só linha.' using errcode = '22023';
  end if;

  v := regexp_replace(btrim(p_evento), '[[:space:]]+', ' ', 'g');
  if length(v) < 3 then
    raise exception 'Dados inválidos: o evento do palpite é obrigatório.' using errcode = '22023';
  end if;
  if length(v) > 120 then
    raise exception 'Dados inválidos: o evento do palpite não pode ter mais de 120 caracteres.' using errcode = '22023';
  end if;

  v_confronto := lower(btrim(coalesce(p_modalidade, ''))) in (
    'futebol', 'nba', 'hóquei no gelo', 'ténis'
  );

  if v_confronto then
    v := regexp_replace(v, '[[:space:]]+-[[:space:]]+', ' – ', 'g');
    v := regexp_replace(v, '[[:space:]]*[–—][[:space:]]*', ' – ', 'g');
    v := regexp_replace(v, '[[:space:]]+(vs\.?|v\.?)[[:space:]]+', ' – ', 'gi');
    v := regexp_replace(btrim(v), '[[:space:]]+', ' ', 'g');
    v_partes := string_to_array(v, ' – ');
    if array_length(v_partes, 1) is distinct from 2 then
      raise exception 'Dados inválidos: o evento do palpite tem de ter o formato "Equipa A – Equipa B".' using errcode = '22023';
    end if;
    v_a := btrim(v_partes[1]);
    v_b := btrim(v_partes[2]);
    if length(v_a) < 2 or length(v_b) < 2 then
      raise exception 'Dados inválidos: cada lado do evento tem de ter pelo menos 2 caracteres.' using errcode = '22023';
    end if;
    if length(v_a) > 60 or length(v_b) > 60 then
      raise exception 'Dados inválidos: cada lado do evento não pode ter mais de 60 caracteres.' using errcode = '22023';
    end if;
    if lower(v_a) = lower(v_b) then
      raise exception 'Dados inválidos: os dois lados do evento não podem ser iguais.' using errcode = '22023';
    end if;
    return v_a || ' – ' || v_b;
  end if;

  return v;
end;
$$;

revoke all on function public._validar_evento_palpite(text, text) from public, anon, authenticated;

comment on function public._validar_evento_palpite(text, text) is
  'Valida e normaliza o evento de um palpite conforme a modalidade (Futebol, NBA, Hóquei no gelo e Ténis são confronto direto).';
