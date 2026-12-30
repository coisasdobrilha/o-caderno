-- Testes SQL: migração 7 — gravação atómica de edições e palpites.
-- Cobre criação, atualização, validações, concorrência (40001), rollback total,
-- remoção de palpite com talões (23503), reatribuição de autor e regra dos
-- talões em edições agendadas (palpite_publico + RLS).

\set ON_ERROR_STOP on
begin;

create table testes.ctx_05 (
  nome text primary key,
  valor jsonb not null
);
grant select, insert, update, delete on testes.ctx_05 to authenticated;

create or replace function testes.tip_05(p_id text, p_tese text default 'Tese base', p_modalidade text default 'Futebol')
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'id', p_id,
    'destaque', false,
    'unidades', 1.00,
    'modalidade', p_modalidade,
    'competicao', 'Liga',
    'evento', 'Casa vs Fora',
    'mercado', '1X2',
    'selecao', 'Casa',
    'odd_ref', 2.000,
    'hora_ref', '12:00',
    'risco', 'médio',
    'tese', p_tese,
    'estado', 'pendente',
    'nota_estado', ''
  );
$$;

create or replace function testes.edicao_05(
  p_numero integer,
  p_autor uuid,
  p_tips jsonb,
  p_publicado boolean,
  p_publicado_em timestamptz,
  p_manchete text default 'Manchete de teste'
)
returns jsonb
language sql
as $$
  select jsonb_build_object(
    'numero', p_numero,
    'autor_id', p_autor,
    'data', to_char((now() at time zone 'Europe/Lisbon')::date, 'YYYY-MM-DD'),
    'hora', '10:00',
    'manchete', p_manchete,
    'intro', 'Introdução de teste',
    'nota', '',
    'publicado', p_publicado,
    'publicado_em', p_publicado_em,
    'tips', p_tips
  );
$$;

create or replace function testes.espera_erro_guardar(
  p_dados jsonb,
  p_modo text,
  p_esperado timestamptz,
  p_estado text,
  p_msg text
)
returns void
language plpgsql
as $$
begin
  begin
    perform public.admin_guardar_edicao(p_dados, p_modo, p_esperado);
  exception when others then
    if sqlstate <> p_estado then
      raise exception 'FALHOU: % (SQLSTATE esperado %, obtido %: %)', p_msg, p_estado, sqlstate, sqlerrm;
    end if;
    return;
  end;
  raise exception 'FALHOU: % (nenhum erro; esperado SQLSTATE %)', p_msg, p_estado;
end;
$$;

-- Acesso de leitura às versões só existe para o proprietário (RPC); estes
-- auxiliares de teste (security definer, apenas no schema testes) permitem
-- verificar o estado das versões a partir de sessões de tipster.
create or replace function testes.conta_versoes_05(p_numero integer)
returns integer
language sql
security definer
set search_path = public
as $$
  select count(*)::integer from public.edicoes_versoes where edicao_numero = p_numero;
$$;

create or replace function testes.ultima_versao_05(p_numero integer)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object('motivo', v.motivo, 'snapshot', v.snapshot)
  from public.edicoes_versoes v
  where v.edicao_numero = p_numero
  order by v.id desc
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
insert into public.autores (slug, nome, bio) values
  ('tipster-a', 'Tipster A', 'Bio A'),
  ('tipster-b', 'Tipster B', 'Bio B');
insert into public.admin_emails (email, autor_id, papel) values
  ('a@exemplo.pt', (select id from public.autores where slug = 'tipster-a'), 'tipster'),
  ('b@exemplo.pt', (select id from public.autores where slug = 'tipster-b'), 'tipster');

-- ---------------------------------------------------------------------------
-- 1. Tipster A cria uma edição (novo, sem versão)
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"email":"a@exemplo.pt"}', true);
set local role authenticated;

do $$
declare
  r jsonb;
begin
  perform testes.ok(public.guardar_edicao_atomica_ativa(), 'marcador da migração 7 ativo');
  perform testes.ok(public.autor_atual_id() = (select id from public.autores where slug = 'tipster-a'), 'sessão é tipster A');

  r := public.admin_guardar_edicao(
    testes.edicao_05(1, public.autor_atual_id(), jsonb_build_array(testes.tip_05('P1')), false, null, 'Edição 1 inicial'),
    'rascunho',
    null
  );
  perform testes.ok((r ->> 'criado')::boolean, 'criação: criado = true');
  perform testes.ok((r ->> 'numero')::int = 1, 'criação: número 1');
  perform testes.ok(jsonb_typeof(r -> 'versao_id') = 'null', 'criação: sem versão anterior');
  perform testes.ok(r ->> 'atualizado_em' is not null, 'criação: devolve atualizado_em');
  perform testes.ok((r ->> 'palpites')::int = 1, 'criação: 1 palpite');

  perform testes.ok((select manchete from public.editions where numero = 1) = 'Edição 1 inicial', 'edição 1 gravada');
  perform testes.ok(not (select publicado from public.editions where numero = 1), 'edição 1 é rascunho');
  perform testes.ok((select autor_id from public.editions where numero = 1) = public.autor_atual_id(), 'edição 1 pertence a A');
  perform testes.ok((select count(*) from public.tips where edicao = 1) = 1, 'palpite P1 gravado');
  perform testes.ok((select modalidade from public.tips where id = 'P1') = 'Futebol', 'modalidade padrão gravada');
  perform testes.ok((select tese from public.tips where id = 'P1') = 'Tese base', 'tese original gravada');
  perform testes.ok((select ordem from public.tips where id = 'P1') = 0, 'ordem do palpite P1 é 0');
  perform testes.ok(testes.conta_versoes_05(1) = 0, 'criação não guarda versão');
end $$;

-- ---------------------------------------------------------------------------
-- 2. Validações e permissões na criação
-- ---------------------------------------------------------------------------
do $$
declare
  v_id uuid := public.autor_atual_id();
  v_b uuid := (select id from public.autores where slug = 'tipster-b');
  r jsonb;
begin
  -- Edição já existente sem token / inexistente com token → 40001.
  perform testes.espera_erro_guardar(
    testes.edicao_05(1, v_id, jsonb_build_array(testes.tip_05('P9')), false, null),
    'rascunho', null, '40001', 'criar edição existente sem p_esperado'
  );
  perform testes.espera_erro_guardar(
    testes.edicao_05(99, v_id, jsonb_build_array(testes.tip_05('P99')), false, null),
    'rascunho', now(), '40001', 'atualizar edição inexistente com p_esperado'
  );

  -- Autor inválido / de outro autor.
  perform testes.espera_erro_guardar(
    testes.edicao_05(2, v_b, jsonb_build_array(testes.tip_05('P2')), false, null),
    'rascunho', null, '42501', 'tipster não cria edição com autor B'
  );
  perform testes.espera_erro_guardar(
    testes.edicao_05(2, gen_random_uuid(), jsonb_build_array(testes.tip_05('P2')), false, null),
    'rascunho', null, '22023', 'autor inexistente recusado'
  );
  perform testes.espera_erro_guardar(
    jsonb_set(testes.edicao_05(2, v_id, jsonb_build_array(testes.tip_05('P2')), false, null), '{autor_id}', to_jsonb('nao-e-uuid'::text)),
    'rascunho', null, '22023', 'autor com formato inválido recusado'
  );

  -- Dados da edição inválidos.
  perform testes.espera_erro_guardar(
    null, 'rascunho', null, '22023', 'dados nulos recusados'
  );
  perform testes.espera_erro_guardar(
    '[]'::jsonb, 'rascunho', null, '22023', 'dados que não são objeto recusados'
  );
  perform testes.espera_erro_guardar(
    testes.edicao_05(2, v_id, jsonb_build_array(testes.tip_05('P2')), false, null) - 'manchete',
    'rascunho', null, '22023', 'falta manchete'
  );
  perform testes.espera_erro_guardar(
    jsonb_set(testes.edicao_05(2, v_id, jsonb_build_array(testes.tip_05('P2')), false, null), '{manchete}', to_jsonb('   '::text)),
    'rascunho', null, '22023', 'manchete em branco'
  );
  perform testes.espera_erro_guardar(
    jsonb_set(testes.edicao_05(2, v_id, jsonb_build_array(testes.tip_05('P2')), false, null), '{intro}', to_jsonb('   '::text)),
    'rascunho', null, '22023', 'intro em branco'
  );
  perform testes.espera_erro_guardar(
    jsonb_set(testes.edicao_05(2, v_id, jsonb_build_array(testes.tip_05('P2')), false, null), '{data}', to_jsonb('2026-02-30'::text)),
    'rascunho', null, '22023', 'data inexistente recusada'
  );
  perform testes.espera_erro_guardar(
    jsonb_set(testes.edicao_05(2, v_id, jsonb_build_array(testes.tip_05('P2')), false, null), '{data}', to_jsonb('29-12-2026'::text)),
    'rascunho', null, '22023', 'formato de data inválido recusado'
  );
  perform testes.espera_erro_guardar(
    jsonb_set(testes.edicao_05(2, v_id, jsonb_build_array(testes.tip_05('P2')), false, null), '{hora}', to_jsonb('25:99'::text)),
    'rascunho', null, '22023', 'hora inválida recusada'
  );
  perform testes.espera_erro_guardar(
    testes.edicao_05(2, v_id, jsonb_build_array(testes.tip_05('P2')), true, null),
    'publicar', null, '22023', 'publicada sem publicado_em recusada'
  );
  perform testes.espera_erro_guardar(
    testes.edicao_05(2, v_id, jsonb_build_array(testes.tip_05('P2')), false, now()),
    'rascunho', null, '22023', 'não publicada com publicado_em recusada'
  );
  perform testes.espera_erro_guardar(
    testes.edicao_05(2, v_id, jsonb_build_array(testes.tip_05('P2')), true, now()),
    'rascunho', null, '22023', 'modo rascunho com edição publicada recusado'
  );
  perform testes.espera_erro_guardar(
    testes.edicao_05(2, v_id, jsonb_build_array(testes.tip_05('P2')), false, null),
    'publicar', null, '22023', 'modo publicar com edição não publicada recusado'
  );
  perform testes.espera_erro_guardar(
    testes.edicao_05(2, v_id, jsonb_build_array(testes.tip_05('P2')), false, null),
    'apagar', null, '22023', 'modo desconhecido recusado'
  );
  perform testes.espera_erro_guardar(
    testes.edicao_05(2, v_id, '[]'::jsonb, false, null),
    'rascunho', null, '22023', 'edição sem palpites recusada'
  );
  perform testes.espera_erro_guardar(
    jsonb_set(testes.edicao_05(2, v_id, jsonb_build_array(testes.tip_05('P2')), false, null), '{numero}', to_jsonb(0)),
    'rascunho', null, '22023', 'número de edição não positivo recusado'
  );
  perform testes.espera_erro_guardar(
    jsonb_set(testes.edicao_05(2, v_id, jsonb_build_array(testes.tip_05('P2')), false, null), '{numero}', to_jsonb(2.5)),
    'rascunho', null, '22023', 'número de edição fracionário recusado'
  );
  perform testes.espera_erro_guardar(
    jsonb_set(testes.edicao_05(2, v_id, jsonb_build_array(testes.tip_05('P2')), false, null), '{publicado}', to_jsonb('true'::text)),
    'rascunho', null, '22023', 'publicado não booleano recusado'
  );

  -- Palpites inválidos.
  perform testes.espera_erro_guardar(
    testes.edicao_05(2, v_id, jsonb_build_array(testes.tip_05('P2'), testes.tip_05('P2')), false, null),
    'rascunho', null, '22023', 'IDs de palpite repetidos recusados'
  );
  perform testes.espera_erro_guardar(
    testes.edicao_05(2, v_id, jsonb_build_array(testes.tip_05('id inválido')), false, null),
    'rascunho', null, '22023', 'ID de palpite com espaço recusado'
  );
  perform testes.espera_erro_guardar(
    testes.edicao_05(2, v_id, jsonb_build_array(testes.tip_05('P2'), to_jsonb('texto'::text)), false, null),
    'rascunho', null, '22023', 'palpite que não é objeto recusado'
  );
  perform testes.espera_erro_guardar(
    testes.edicao_05(2, v_id, jsonb_build_array(testes.tip_05('P2') - 'tese'), false, null),
    'rascunho', null, '22023', 'palpite sem tese recusado'
  );
  perform testes.espera_erro_guardar(
    testes.edicao_05(2, v_id, jsonb_build_array(jsonb_set(testes.tip_05('P2'), '{tese}', to_jsonb('   '::text))), false, null),
    'rascunho', null, '22023', 'palpite com tese em branco recusado'
  );
  perform testes.espera_erro_guardar(
    testes.edicao_05(2, v_id, jsonb_build_array(jsonb_set(testes.tip_05('P2'), '{unidades}', '0'::jsonb)), false, null),
    'rascunho', null, '22023', 'unidades 0 recusadas'
  );
  perform testes.espera_erro_guardar(
    testes.edicao_05(2, v_id, jsonb_build_array(jsonb_set(testes.tip_05('P2'), '{unidades}', '1000'::jsonb)), false, null),
    'rascunho', null, '22023', 'unidades acima de 999,99 recusadas'
  );
  perform testes.espera_erro_guardar(
    testes.edicao_05(2, v_id, jsonb_build_array(jsonb_set(testes.tip_05('P2'), '{unidades}', to_jsonb('1.5'::text))), false, null),
    'rascunho', null, '22023', 'unidades em texto recusadas'
  );
  perform testes.espera_erro_guardar(
    testes.edicao_05(2, v_id, jsonb_build_array(jsonb_set(testes.tip_05('P2'), '{odd_ref}', '1.00'::jsonb)), false, null),
    'rascunho', null, '22023', 'odd_ref abaixo de 1,01 recusada'
  );
  perform testes.espera_erro_guardar(
    testes.edicao_05(2, v_id, jsonb_build_array(jsonb_set(testes.tip_05('P2'), '{hora_ref}', to_jsonb('7:00'::text))), false, null),
    'rascunho', null, '22023', 'hora_ref fora de HH:MM recusada'
  );
  perform testes.espera_erro_guardar(
    testes.edicao_05(2, v_id, jsonb_build_array(jsonb_set(testes.tip_05('P2'), '{risco}', to_jsonb('extremo'::text))), false, null),
    'rascunho', null, '22023', 'risco inválido recusado'
  );
  perform testes.espera_erro_guardar(
    testes.edicao_05(2, v_id, jsonb_build_array(jsonb_set(testes.tip_05('P2'), '{estado}', to_jsonb('talvez'::text))), false, null),
    'rascunho', null, '22023', 'estado inválido recusado'
  );
  perform testes.espera_erro_guardar(
    testes.edicao_05(2, v_id, jsonb_build_array(jsonb_set(testes.tip_05('P2'), '{destaque}', to_jsonb('true'::text))), false, null),
    'rascunho', null, '22023', 'destaque não booleano recusado'
  );

  perform testes.ok(not exists (select 1 from public.editions where numero in (2, 99)), 'nenhuma edição criada por tentativas inválidas');
  perform testes.ok((select count(*) from public.tips) = 1, 'nenhum palpite criado por tentativas inválidas');

  -- Criação válida de edição agendada (publicada no futuro).
  r := public.admin_guardar_edicao(
    testes.edicao_05(2, v_id, jsonb_build_array(testes.tip_05('A2', 'Tese A2')), true, now() + interval '2 days', 'Edição 2 agendada'),
    'publicar',
    null
  );
  perform testes.ok((r ->> 'criado')::boolean and (r ->> 'numero')::int = 2, 'edição agendada criada');
  perform testes.ok((select publicado and publicado_em > now() from public.editions where numero = 2), 'edição 2 fica publicada no futuro');
  perform testes.ok((select count(*) from public.tips where edicao = 2) = 1, 'palpite A2 gravado na edição 2');

  -- IDs de palpite são globais: A2 não pode ser usado noutra edição.
  perform testes.espera_erro_guardar(
    testes.edicao_05(4, v_id, jsonb_build_array(testes.tip_05('A2', 'Tese A2 bis')), false, null),
    'rascunho', null, '23505', 'palpite já pertencente a outra edição recusado'
  );
  perform testes.ok(not exists (select 1 from public.editions where numero = 4), 'edição 4 não criada com palpite duplicado');
  perform testes.ok((select edicao from public.tips where id = 'A2') = 2, 'palpite A2 continua na edição 2');
end $$;

-- ---------------------------------------------------------------------------
-- 3. Tipster B cria uma edição já publicada no passado
-- ---------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims', '{"email":"b@exemplo.pt"}', true);
set local role authenticated;

do $$
declare
  r jsonb;
begin
  r := public.admin_guardar_edicao(
    testes.edicao_05(3, public.autor_atual_id(), jsonb_build_array(testes.tip_05('B1', 'Tese B1')), true, now() - interval '1 hour', 'Edição 3 de B'),
    'publicar',
    null
  );
  perform testes.ok((r ->> 'criado')::boolean and (r ->> 'numero')::int = 3, 'B criou a edição 3');
  perform testes.ok((select autor_id from public.editions where numero = 3) = public.autor_atual_id(), 'edição 3 pertence a B');
end $$;

-- ---------------------------------------------------------------------------
-- 4. Concorrência (40001) e atualização com versões
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"email":"a@exemplo.pt"}', true);
set local role authenticated;

insert into testes.ctx_05 (nome, valor)
select 'token_ed1', to_jsonb(e.atualizado_em)
from public.editions e
where e.numero = 1;

-- Simula outra sessão a alterar a edição 1 (e o respetivo atualizado_em).
reset role;
alter table public.editions disable trigger editions_atualizado_em;
update public.editions
   set manchete = 'Alterada noutra sessão',
       atualizado_em = clock_timestamp() + interval '5 seconds'
 where numero = 1;
alter table public.editions enable trigger editions_atualizado_em;

select set_config('request.jwt.claims', '{"email":"a@exemplo.pt"}', true);
set local role authenticated;

do $$
declare
  v_id uuid := public.autor_atual_id();
  v_stale timestamptz := (select (valor #>> '{}')::timestamptz from testes.ctx_05 where nome = 'token_ed1');
  v_tok timestamptz;
  r jsonb;
  v_snap jsonb;
  v_motivo text;
  v_versao jsonb;
begin
  -- Token antigo: conflito 40001 e nada muda.
  perform testes.espera_erro_guardar(
    testes.edicao_05(1, v_id, jsonb_build_array(testes.tip_05('P1', 'Tese não aplicada')), false, null, 'Não aplicar'),
    'guardar', v_stale, '40001', 'token antigo deteta edição alterada noutra sessão'
  );
  perform testes.ok((select manchete from public.editions where numero = 1) = 'Alterada noutra sessão', 'conflito não altera a edição');
  perform testes.ok((select tese from public.tips where id = 'P1') = 'Tese base', 'conflito não altera palpites');
  perform testes.ok(testes.conta_versoes_05(1) = 0, 'conflito não guarda versões');

  -- Token atual: guarda versão anterior e aplica alterações.
  v_tok := (select atualizado_em from public.editions where numero = 1);
  r := public.admin_guardar_edicao(
    testes.edicao_05(1, v_id, jsonb_build_array(
      jsonb_set(testes.tip_05('P1', 'Tese P1 v2', 'Hóquei no gelo'), '{unidades}', '2.5'::jsonb)
    ), false, null, 'Edição 1 atualizada'),
    'guardar', v_tok
  );
  perform testes.ok(not (r ->> 'criado')::boolean, 'atualização: criado = false');
  perform testes.ok(jsonb_typeof(r -> 'versao_id') = 'number', 'atualização: versão guardada');
  perform testes.ok((r ->> 'palpites')::int = 1, 'atualização: 1 palpite');
  perform testes.ok((select manchete from public.editions where numero = 1) = 'Edição 1 atualizada', 'manchete atualizada');
  perform testes.ok((select tese from public.tips where id = 'P1') = 'Tese P1 v2', 'tese do palpite atualizada');
  perform testes.ok((select modalidade from public.tips where id = 'P1') = 'Hóquei no gelo', 'modalidade do palpite atualizada');
  perform testes.ok((select unidades from public.tips where id = 'P1') = 2.5, 'unidades do palpite atualizadas');
  perform testes.ok(testes.conta_versoes_05(1) = 1, 'uma versão guardada antes de alterar');

  v_versao := testes.ultima_versao_05(1);
  v_snap := v_versao -> 'snapshot';
  v_motivo := v_versao ->> 'motivo';
  perform testes.ok(v_motivo = 'guardar', 'versão com motivo guardar');
  perform testes.ok(v_snap -> 'edicao' ->> 'manchete' = 'Alterada noutra sessão', 'snapshot guarda manchete anterior');
  perform testes.ok(jsonb_array_length(v_snap -> 'tips') = 1, 'snapshot guarda 1 palpite anterior');
  perform testes.ok(v_snap -> 'tips' -> 0 ->> 'tese' = 'Tese base', 'snapshot guarda tese anterior');

  -- Segunda atualização: acrescenta P2 e reordena.
  v_tok := (select atualizado_em from public.editions where numero = 1);
  r := public.admin_guardar_edicao(
    testes.edicao_05(1, v_id, jsonb_build_array(
      testes.tip_05('P1', 'Tese P1 v2'),
      testes.tip_05('P2', 'Tese P2')
    ), false, null, 'Edição 1 com dois'),
    'guardar', v_tok
  );
  perform testes.ok(jsonb_typeof(r -> 'versao_id') = 'number', 'segunda atualização guarda versão');
  perform testes.ok((r ->> 'palpites')::int = 2, 'segunda atualização: 2 palpites');
  perform testes.ok((select manchete from public.editions where numero = 1) = 'Edição 1 com dois', 'manchete da segunda atualização');
  perform testes.ok((select count(*) from public.tips where edicao = 1) = 2, 'dois palpites na edição 1');
  perform testes.ok((select ordem from public.tips where id = 'P1') = 0, 'P1 fica em primeiro');
  perform testes.ok((select ordem from public.tips where id = 'P2') = 1, 'P2 fica em segundo');
  perform testes.ok(testes.conta_versoes_05(1) = 2, 'duas versões após segunda alteração');

  v_versao := testes.ultima_versao_05(1);
  v_snap := v_versao -> 'snapshot';
  v_motivo := v_versao ->> 'motivo';
  perform testes.ok(v_snap -> 'edicao' ->> 'manchete' = 'Edição 1 atualizada', 'snapshot mais recente guarda estado anterior');
  perform testes.ok(v_motivo = 'guardar', 'snapshot mais recente com motivo guardar');
  perform testes.ok(jsonb_array_length(v_snap -> 'tips') = 1 and v_snap -> 'tips' -> 0 ->> 'tese' = 'Tese P1 v2', 'snapshot mais recente tem só P1 atualizado');

  -- Palpite inválido a meio: rollback total, sem versão nova.
  v_tok := (select atualizado_em from public.editions where numero = 1);
  perform testes.espera_erro_guardar(
    testes.edicao_05(1, v_id, jsonb_build_array(
      testes.tip_05('P1', 'Tese não aplicada'),
      jsonb_set(testes.tip_05('P3'), '{unidades}', '0'::jsonb)
    ), false, null, 'Não aplicar'),
    'guardar', v_tok, '22023', 'palpite inválido a meio reverte tudo'
  );
  perform testes.ok((select manchete from public.editions where numero = 1) = 'Edição 1 com dois', 'rollback: manchete intacta');
  perform testes.ok((select tese from public.tips where id = 'P1') = 'Tese P1 v2', 'rollback: P1 intacto');
  perform testes.ok(not exists (select 1 from public.tips where id = 'P3'), 'rollback: P3 não criado');
  perform testes.ok((select count(*) from public.tips where edicao = 1) = 2, 'rollback: continuam 2 palpites');
  perform testes.ok(testes.conta_versoes_05(1) = 2, 'rollback: sem versão nova');

  -- Palpite de outra edição (A2) a meio: rollback total.
  perform testes.espera_erro_guardar(
    testes.edicao_05(1, v_id, jsonb_build_array(
      testes.tip_05('P1', 'Tese não aplicada'),
      testes.tip_05('A2', 'Tese A2 bis'),
      testes.tip_05('P2', 'Tese P2')
    ), false, null, 'Não aplicar'),
    'guardar', v_tok, '23505', 'palpite de outra edição recusado'
  );
  perform testes.ok((select manchete from public.editions where numero = 1) = 'Edição 1 com dois', 'rollback duplicado: manchete intacta');
  perform testes.ok((select tese from public.tips where id = 'P1') = 'Tese P1 v2', 'rollback duplicado: P1 intacto');
  perform testes.ok((select edicao from public.tips where id = 'A2') = 2, 'rollback duplicado: A2 continua na edição 2');
  perform testes.ok(testes.conta_versoes_05(1) = 2, 'rollback duplicado: sem versão nova');

  -- A não edita a edição 3 de B (pública, visível) nem reatribui a sua edição 1.
  perform testes.espera_erro_guardar(
    testes.edicao_05(3, v_id, jsonb_build_array(testes.tip_05('B1', 'Tese B1')), true, now() - interval '1 hour', 'Hack'),
    'guardar', (select atualizado_em from public.editions where numero = 3), '42501', 'tipster não edita edição de outro'
  );
  perform testes.ok((select manchete from public.editions where numero = 3) = 'Edição 3 de B', 'edição de B intacta');
  perform testes.ok((select edicao from public.tips where id = 'B1') = 3, 'palpite de B intacto');

  perform testes.espera_erro_guardar(
    testes.edicao_05(1, (select id from public.autores where slug = 'tipster-b'), jsonb_build_array(
      testes.tip_05('P1', 'Tese P1 v2'),
      testes.tip_05('P2', 'Tese P2')
    ), false, null, 'Edição 1 com dois'),
    'guardar', v_tok, '42501', 'tipster não reatribui edição a outro autor'
  );
  perform testes.ok((select autor_id from public.editions where numero = 1) = v_id, 'autor da edição 1 mantém-se A');
end $$;

-- ---------------------------------------------------------------------------
-- 5. Remover palpite com talão de leitor: recusa atómica (23503)
-- ---------------------------------------------------------------------------
reset role;
insert into auth.users (id, email, raw_user_meta_data) values
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'leitor@exemplo.pt', '{"nome":"Leitor"}'::jsonb);
insert into public.bets (user_id, tip_id, odd, valor) values
  ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'P1', 2.5, 10);

select set_config('request.jwt.claims', '{"email":"a@exemplo.pt"}', true);
set local role authenticated;

do $$
declare
  v_id uuid := public.autor_atual_id();
  v_tok timestamptz;
begin
  v_tok := (select atualizado_em from public.editions where numero = 1);
  perform testes.espera_erro_guardar(
    testes.edicao_05(1, v_id, jsonb_build_array(testes.tip_05('P2', 'Tese P2')), false, null, 'Não aplicar remoção'),
    'guardar', v_tok, '23503', 'remover palpite com talão de leitor é recusado'
  );
  perform testes.ok((select manchete from public.editions where numero = 1) = 'Edição 1 com dois', 'remoção recusada: manchete intacta');
  perform testes.ok(exists (select 1 from public.tips where id = 'P1' and edicao = 1), 'remoção recusada: P1 continua');
  perform testes.ok((select count(*) from public.tips where edicao = 1) = 2, 'remoção recusada: 2 palpites');
  perform testes.ok(testes.conta_versoes_05(1) = 2, 'remoção recusada: sem versão nova');
end $$;

-- ---------------------------------------------------------------------------
-- 6. Proprietário pode reatribuir a edição (e o tipster antigo perde acesso)
-- ---------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims', '{"email":"ocadernodeapostas@gmail.com"}', true);
set local role authenticated;

do $$
declare
  v_a uuid := (select id from public.autores where slug = 'tipster-a');
  v_b uuid := (select id from public.autores where slug = 'tipster-b');
  v_tok timestamptz;
  r jsonb;
begin
  perform testes.ok(public.e_proprietario(), 'proprietário reconhecido');
  v_tok := (select atualizado_em from public.editions where numero = 1);
  r := public.admin_guardar_edicao(
    testes.edicao_05(1, v_b, jsonb_build_array(
      testes.tip_05('P1', 'Tese P1 v2'),
      testes.tip_05('P2', 'Tese P2')
    ), false, null, 'Edição 1 com dois'),
    'guardar', v_tok
  );
  perform testes.ok(not (r ->> 'criado')::boolean, 'proprietário atualiza edição de A');
  perform testes.ok((select autor_id from public.editions where numero = 1) = v_b, 'proprietário reatribui a edição 1 a B');
end $$;

select set_config('request.jwt.claims', '{"email":"a@exemplo.pt"}', true);
set local role authenticated;

do $$
declare
  v_a uuid := public.autor_atual_id();
begin
  perform testes.espera_erro_guardar(
    testes.edicao_05(1, v_a, jsonb_build_array(
      testes.tip_05('P1', 'Tese P1 v2'),
      testes.tip_05('P2', 'Tese P2')
    ), false, null, 'Edição 1 com dois'),
    'guardar', (select atualizado_em from public.editions where numero = 1), '42501', 'tipster antigo perde acesso após reatribuição'
  );
end $$;

reset role;
select set_config('request.jwt.claims', '{"email":"ocadernodeapostas@gmail.com"}', true);
set local role authenticated;

do $$
declare
  v_a uuid := (select id from public.autores where slug = 'tipster-a');
  v_tok timestamptz;
begin
  v_tok := (select atualizado_em from public.editions where numero = 1);
  perform public.admin_guardar_edicao(
    testes.edicao_05(1, v_a, jsonb_build_array(
      testes.tip_05('P1', 'Tese P1 v2'),
      testes.tip_05('P2', 'Tese P2')
    ), false, null, 'Edição 1 com dois'),
    'guardar', v_tok
  );
  perform testes.ok((select autor_id from public.editions where numero = 1) = v_a, 'proprietário devolve a edição 1 a A');
end $$;

-- ---------------------------------------------------------------------------
-- 7. Público, agendamento e talões (palpite_publico)
-- ---------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims', '{}', true);
set local role anon;

select testes.ok((select array_agg(numero order by numero) from public.editions) = array[3], 'anónimo só vê a edição publicada no passado');
select testes.ok((select array_agg(id order by id) from public.tips) = array['B1'], 'anónimo só vê palpites públicos');
select testes.erro($$select public.palpite_publico('B1')$$, '42501', 'anónimo não executa palpite_publico');
select testes.erro($$select public.guardar_edicao_atomica_ativa()$$, '42501', 'anónimo não lê o marcador da migração');
select testes.erro($$select public.admin_guardar_edicao('{}'::jsonb, 'guardar', null)$$, '42501', 'anónimo não guarda edições');

reset role;
select set_config('request.jwt.claims', '{"sub":"ffffffff-ffff-4fff-8fff-ffffffffffff","email":"leitor@exemplo.pt"}', true);
set local role authenticated;

select testes.ok(public.palpite_publico('B1'), 'palpite de edição pública aceita talão');
select testes.ok(not public.palpite_publico('A2'), 'palpite de edição agendada não aceita talão');
select testes.ok(not public.palpite_publico('P1'), 'palpite de rascunho não aceita talão');
select testes.ok(not public.palpite_publico('NAO-EXISTE'), 'palpite inexistente não aceita talão');
select testes.erro($$insert into public.bets (tip_id, odd, valor) values ('A2', 2.0, 10)$$, '42501', 'leitor não cria talão em edição agendada');
select testes.erro($$select public.admin_guardar_edicao(testes.edicao_05(1, gen_random_uuid(), '[]'::jsonb, false, null), 'rascunho', null)$$, '42501', 'leitor sem autor ativo não guarda edições');
insert into public.bets (tip_id, odd, valor) values ('B1', 2.0, 10);
select testes.ok((select count(*) from public.bets where tip_id = 'B1') = 1, 'leitor cria talão em palpite público');

-- Quando chega a hora agendada, a edição e os seus palpites passam a ser públicos.
reset role;
update public.editions set publicado_em = now() - interval '1 minute' where numero = 2;

select set_config('request.jwt.claims', '{}', true);
set local role anon;
select testes.ok((select array_agg(numero order by numero) from public.editions) = array[2, 3], 'edição agendada fica visível quando chega a hora');
select testes.ok((select array_agg(id order by id) from public.tips) = array['A2', 'B1'], 'palpites da edição agendada ficam visíveis');
reset role;

select set_config('request.jwt.claims', '{"sub":"ffffffff-ffff-4fff-8fff-ffffffffffff","email":"leitor@exemplo.pt"}', true);
set local role authenticated;
select testes.ok(public.palpite_publico('A2'), 'palpite passa a aceitar talão depois de ficar visível');
insert into public.bets (tip_id, odd, valor) values ('A2', 2.0, 10);
select testes.ok((select count(*) from public.bets where tip_id = 'A2') = 1, 'leitor cria talão em palpite que acabou de ficar visível');

-- ---------------------------------------------------------------------------
-- 8. Autor desativado não guarda; edição na lixeira não guarda
-- ---------------------------------------------------------------------------
reset role;
update public.autores set ativo = false where slug = 'tipster-a';

select set_config('request.jwt.claims', '{"email":"a@exemplo.pt"}', true);
set local role authenticated;

select testes.erro(
  $$select public.admin_guardar_edicao(testes.edicao_05(1, gen_random_uuid(), jsonb_build_array(testes.tip_05('P1', 'Tese P1 v2'), testes.tip_05('P2', 'Tese P2')), false, null, 'Edição 1 com dois'), 'guardar', (select atualizado_em from public.editions where numero = 1))$$,
  '42501',
  'autor desativado não guarda edições'
);

reset role;
update public.autores set ativo = true where slug = 'tipster-a';

select set_config('request.jwt.claims', '{"email":"ocadernodeapostas@gmail.com"}', true);
set local role authenticated;

do $$
declare
  v_tok timestamptz;
begin
  perform public.admin_eliminar_edicao(2);
  perform testes.ok(exists (select 1 from public.editions where numero = 2 and eliminado_em is not null), 'edição 2 enviada para a lixeira');
  v_tok := (select atualizado_em from public.editions where numero = 2);
  perform testes.espera_erro_guardar(
    testes.edicao_05(2, public.autor_atual_id(), jsonb_build_array(testes.tip_05('A2', 'Tese A2')), true, now() - interval '1 minute', 'Reescrever lixeira'),
    'guardar', v_tok, '22023', 'edição na lixeira não é gravada pela RPC'
  );
  perform testes.ok((select manchete from public.editions where numero = 2) = 'Edição 2 agendada', 'lixeira: manchete intacta');
end $$;

reset role;
select set_config('request.jwt.claims', '{}', true);
set local role anon;
select testes.ok((select array_agg(numero order by numero) from public.editions) = array[3], 'edição na lixeira deixa de ser visível');
reset role;

select set_config('request.jwt.claims', '{"sub":"ffffffff-ffff-4fff-8fff-ffffffffffff","email":"leitor@exemplo.pt"}', true);
set local role authenticated;
select testes.ok(not public.palpite_publico('A2'), 'palpite de edição na lixeira não aceita talão');

reset role;
rollback;
