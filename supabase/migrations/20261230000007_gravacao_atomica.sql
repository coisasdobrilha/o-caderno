-- O Caderno — gravação atómica de edições e palpites
--
-- Até aqui o /admin guardava uma edição em vários pedidos REST separados (versão,
-- edição, palpites novos, palpites alterados, palpites removidos). Uma falha a meio
-- podia deixar estado parcial e não havia deteção de edição concorrente.
--
-- Esta migração cria public.admin_guardar_edicao(p_dados, p_modo, p_esperado):
--   • valida edição e palpites antes de alterar o que quer que seja;
--   • exige autor ativo; cada tipster só guarda as suas edições (e não muda o
--     autor); o proprietário gere todas e pode reatribuir a assinatura;
--   • deteta concorrência comparando editions.atualizado_em com p_esperado
--     (devolve erro 40001 com mensagem clara, sem apagar trabalho);
--   • guarda a versão 'guardar' do estado atual antes de alterar uma edição
--     existente (sem duplicar se o estado já foi fotografado);
--   • aplica edição + palpites + remoções numa única transação: se algo falhar
--     (por exemplo, remover um palpite com talões de leitores), nada muda;
--   • recusa IDs de palpites que já pertencem a outra edição;
--   • mantém a auditoria e os gatilhos existentes (edições e palpites).
--
-- Também fecha a regra dos talões: public.palpite_publico() passa a exigir que a
-- edição já esteja visível ao público (publicado_em <= now()), e não apenas
-- publicado = true, para impedir talões em edições agendadas.
--
-- Aplicar depois de 20261229000006_exportar_restaurar.sql. Idempotente.

-- ---------------------------------------------------------------------------
-- 1. Talões só em palpites de edições já públicas (inclui agendamento)
-- ---------------------------------------------------------------------------
create or replace function public.palpite_publico(p_tip_id text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.tips t
    join public.editions e on e.numero = t.edicao
    where t.id = p_tip_id
      and e.publicado
      and e.eliminado_em is null
      and (e.publicado_em is null or e.publicado_em <= now())
  );
$$;

revoke all on function public.palpite_publico(text) from public;
grant execute on function public.palpite_publico(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Validadores internos (só usados por admin_guardar_edicao)
-- ---------------------------------------------------------------------------
create or replace function public._edicao_texto(
  p_valor jsonb,
  p_campo text,
  p_min integer,
  p_max integer default null
)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v text;
begin
  if p_valor is null or jsonb_typeof(p_valor) <> 'string' then
    raise exception 'Dados inválidos: "%" tem de ser texto.', p_campo using errcode = '22023';
  end if;
  v := btrim(p_valor #>> '{}');
  if length(v) < p_min then
    raise exception 'Dados inválidos: "%" é obrigatório.', p_campo using errcode = '22023';
  end if;
  if p_max is not null and length(v) > p_max then
    raise exception 'Dados inválidos: "%" não pode ter mais de % caracteres.', p_campo, p_max using errcode = '22023';
  end if;
  return v;
end;
$$;

create or replace function public._edicao_texto_opcional(p_valor jsonb, p_campo text)
returns text
language plpgsql
immutable
set search_path = public
as $$
begin
  if p_valor is null or jsonb_typeof(p_valor) = 'null' then
    return '';
  end if;
  if jsonb_typeof(p_valor) <> 'string' then
    raise exception 'Dados inválidos: "%" tem de ser texto.', p_campo using errcode = '22023';
  end if;
  return btrim(p_valor #>> '{}');
end;
$$;

create or replace function public._edicao_booleano(p_valor jsonb, p_campo text)
returns boolean
language plpgsql
immutable
set search_path = public
as $$
begin
  if p_valor is null or jsonb_typeof(p_valor) <> 'boolean' then
    raise exception 'Dados inválidos: "%" tem de ser true ou false.', p_campo using errcode = '22023';
  end if;
  return (p_valor #>> '{}')::boolean;
end;
$$;

create or replace function public._edicao_numero(p_valor jsonb, p_campo text)
returns numeric
language plpgsql
immutable
set search_path = public
as $$
declare
  v numeric;
begin
  if p_valor is null or jsonb_typeof(p_valor) <> 'number' then
    raise exception 'Dados inválidos: "%" tem de ser um número.', p_campo using errcode = '22023';
  end if;
  begin
    v := (p_valor #>> '{}')::numeric;
  exception when others then
    raise exception 'Dados inválidos: "%" tem de ser um número.', p_campo using errcode = '22023';
  end;
  if v = 'NaN'::numeric or v = 'Infinity'::numeric or v = '-Infinity'::numeric then
    raise exception 'Dados inválidos: "%" tem de ser um número.', p_campo using errcode = '22023';
  end if;
  return v;
end;
$$;

create or replace function public._edicao_inteiro(p_valor jsonb, p_campo text)
returns integer
language plpgsql
immutable
set search_path = public
as $$
declare
  v numeric;
begin
  v := public._edicao_numero(p_valor, p_campo);
  if v <> trunc(v) then
    raise exception 'Dados inválidos: "%" tem de ser um número inteiro.', p_campo using errcode = '22023';
  end if;
  if v < -2147483648 or v > 2147483647 then
    raise exception 'Dados inválidos: "%" está fora do intervalo permitido.', p_campo using errcode = '22023';
  end if;
  return v::integer;
end;
$$;

create or replace function public._edicao_data(p_valor jsonb, p_campo text)
returns date
language plpgsql
stable
set search_path = public
as $$
declare
  v text;
  r date;
begin
  v := public._edicao_texto(p_valor, p_campo, 1);
  if v !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'Dados inválidos: "%" tem de ser uma data AAAA-MM-DD.', p_campo using errcode = '22023';
  end if;
  begin
    r := v::date;
  exception when others then
    raise exception 'Dados inválidos: "%" tem uma data inválida.', p_campo using errcode = '22023';
  end;
  return r;
end;
$$;

create or replace function public._edicao_hora(p_valor jsonb, p_campo text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v text;
begin
  v := public._edicao_texto(p_valor, p_campo, 1);
  if v !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    raise exception 'Dados inválidos: "%" tem de ser uma hora HH:MM.', p_campo using errcode = '22023';
  end if;
  return v;
end;
$$;

create or replace function public._edicao_timestamptz(p_valor jsonb, p_campo text)
returns timestamptz
language plpgsql
stable
set search_path = public
as $$
declare
  v timestamptz;
begin
  if p_valor is null or jsonb_typeof(p_valor) = 'null' then
    return null;
  end if;
  if jsonb_typeof(p_valor) <> 'string' then
    raise exception 'Dados inválidos: "%" tem de ser uma data/hora em texto.', p_campo using errcode = '22023';
  end if;
  begin
    v := (p_valor #>> '{}')::timestamptz;
  exception when others then
    raise exception 'Dados inválidos: "%" tem uma data/hora inválida.', p_campo using errcode = '22023';
  end;
  return v;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Gravação atómica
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
        id, edicao, ordem, destaque, unidades, competicao, evento, mercado, selecao,
        odd_ref, hora_ref, risco, tese, estado, nota_estado
      ) values (
        v_tip_id, v_numero,
        (v_tip ->> 'ordem')::integer,
        (v_tip ->> 'destaque')::boolean,
        (v_tip ->> 'unidades')::numeric,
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

-- ---------------------------------------------------------------------------
-- 4. Marcador da migração e privilégios
-- ---------------------------------------------------------------------------
create or replace function public.guardar_edicao_atomica_ativa()
returns boolean
language sql
stable
as $$
  select true;
$$;

revoke all on function public._edicao_texto(jsonb, text, integer, integer) from public, anon, authenticated;
revoke all on function public._edicao_texto_opcional(jsonb, text) from public, anon, authenticated;
revoke all on function public._edicao_booleano(jsonb, text) from public, anon, authenticated;
revoke all on function public._edicao_numero(jsonb, text) from public, anon, authenticated;
revoke all on function public._edicao_inteiro(jsonb, text) from public, anon, authenticated;
revoke all on function public._edicao_data(jsonb, text) from public, anon, authenticated;
revoke all on function public._edicao_hora(jsonb, text) from public, anon, authenticated;
revoke all on function public._edicao_timestamptz(jsonb, text) from public, anon, authenticated;
revoke all on function public.admin_guardar_edicao(jsonb, text, timestamptz) from public;
revoke all on function public.guardar_edicao_atomica_ativa() from public;

grant execute on function public.admin_guardar_edicao(jsonb, text, timestamptz) to authenticated;
grant execute on function public.guardar_edicao_atomica_ativa() to authenticated;

comment on function public.admin_guardar_edicao(jsonb, text, timestamptz) is
  'Guarda edição e palpites numa transação (versão antes de alterar, deteção de concorrência por atualizado_em, autorização por autor).';

-- Faz o PostgREST apanhar já a função nova.
notify pgrst, 'reload schema';
