-- O Caderno — exportar e restaurar conteúdo editorial (Plataforma → Conteúdo)
--
-- Complemento aos backups completos encriptados (scripts/backup.ps1): permite ao
-- proprietário exportar o conteúdo editorial num ficheiro JSON legível e voltar
-- a importá-lo (no mesmo projeto ou num projeto novo), sem passar pelo backup.
--
-- O que entra no ficheiro:
--   • autores (perfil público: slug, nome, bio e ativo — sem ids nem emails);
--   • definicoes (aviso_global e manutencao);
--   • edições (incluindo as que estão na lixeira) com os respetivos palpites.
--
-- O que NÃO entra (fica só no backup completo encriptado):
--   • contas de leitor e talões (auth.users, profiles, bets);
--   • emails de acesso da equipa (admin_emails) e sessões — a autorização de
--     autores/equipa não viaja neste JSON; num projeto novo liga-se em Autores
--     ou no backup completo;
--   • versões guardadas (edicoes_versoes), auditoria e definições desconhecidas.
--
-- Importação:
--   • admin_importar_conteudo(dados, 'atualizar') — valida tudo antes de aplicar,
--     atualiza/cria autores, definições, edições e palpites do ficheiro; as
--     edições ausentes do ficheiro ficam como estão;
--   • admin_importar_conteudo(dados, 'substituir') — além disso, remove edições e
--     autores (estes só se não tiverem acesso de equipa ligado) que não estejam
--     no ficheiro. Recusa se houver apostas de leitores ligadas a palpites/edições
--     a remover ou se algum proprietário ativo deixar de estar ativo. Exige
--     escrever SUBSTITUIR na interface.
--
-- Em qualquer modo, as edições existentes que vão ser alteradas guardam primeiro
-- o estado atual como versão (motivo 'antes_importar'), e a operação fica na
-- auditoria. Uma importação sem diferenças não cria versões nem altera dados.
-- A operação é atómica: se algo falhar, nada é alterado.
--
-- Aplicar depois de 20261228000005_contas_leitor.sql. Idempotente.

-- ---------------------------------------------------------------------------
-- 1. Capacidade nova (só proprietário)
-- ---------------------------------------------------------------------------
insert into public.papeis_capacidades (papel, capacidade)
values ('proprietario', 'plataforma.conteudo')
on conflict (papel, capacidade) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Validadores internos (usados apenas pelas funções security definer)
-- ---------------------------------------------------------------------------
create or replace function public._conteudo_objeto(p_valor jsonb, p_onde text)
returns void
language plpgsql
immutable
set search_path = public
as $$
begin
  if p_valor is null or jsonb_typeof(p_valor) <> 'object' then
    raise exception 'Ficheiro inválido: % tem de ser um objeto JSON.', p_onde using errcode = '22023';
  end if;
end;
$$;

create or replace function public._conteudo_texto(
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
    raise exception 'Ficheiro inválido: o campo "%" tem de ser texto.', p_campo using errcode = '22023';
  end if;
  v := btrim(p_valor #>> '{}');
  if length(v) < p_min or (p_max is not null and length(v) > p_max) then
    if p_max is null then
      raise exception 'Ficheiro inválido: o campo "%" tem de ter pelo menos % caractere(s).', p_campo, p_min using errcode = '22023';
    else
      raise exception 'Ficheiro inválido: o campo "%" tem de ter entre % e % caracteres.', p_campo, p_min, p_max using errcode = '22023';
    end if;
  end if;
  return v;
end;
$$;

create or replace function public._conteudo_booleano(p_valor jsonb, p_campo text)
returns boolean
language plpgsql
immutable
set search_path = public
as $$
begin
  if p_valor is null or jsonb_typeof(p_valor) <> 'boolean' then
    raise exception 'Ficheiro inválido: o campo "%" tem de ser true ou false.', p_campo using errcode = '22023';
  end if;
  return (p_valor #>> '{}')::boolean;
end;
$$;

create or replace function public._conteudo_numero(p_valor jsonb, p_campo text)
returns numeric
language plpgsql
immutable
set search_path = public
as $$
declare
  v numeric;
begin
  if p_valor is null or jsonb_typeof(p_valor) <> 'number' then
    raise exception 'Ficheiro inválido: o campo "%" tem de ser um número.', p_campo using errcode = '22023';
  end if;
  begin
    v := (p_valor #>> '{}')::numeric;
  exception when others then
    raise exception 'Ficheiro inválido: o campo "%" tem de ser um número.', p_campo using errcode = '22023';
  end;
  return v;
end;
$$;

create or replace function public._conteudo_inteiro(p_valor jsonb, p_campo text)
returns integer
language plpgsql
immutable
set search_path = public
as $$
declare
  v numeric;
begin
  v := public._conteudo_numero(p_valor, p_campo);
  if v <> trunc(v) then
    raise exception 'Ficheiro inválido: o campo "%" tem de ser um número inteiro.', p_campo using errcode = '22023';
  end if;
  if v < -2147483648 or v > 2147483647 then
    raise exception 'Ficheiro inválido: o campo "%" está fora do intervalo permitido.', p_campo using errcode = '22023';
  end if;
  return v::integer;
end;
$$;

create or replace function public._conteudo_data(p_valor jsonb, p_campo text)
returns date
language plpgsql
stable
set search_path = public
as $$
declare
  v text;
  r date;
begin
  v := public._conteudo_texto(p_valor, p_campo, 10, 10);
  if v !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'Ficheiro inválido: o campo "%" tem de ter uma data AAAA-MM-DD.', p_campo using errcode = '22023';
  end if;
  begin
    r := v::date;
  exception when others then
    raise exception 'Ficheiro inválido: o campo "%" tem uma data inválida.', p_campo using errcode = '22023';
  end;
  return r;
end;
$$;

create or replace function public._conteudo_hora(p_valor jsonb, p_campo text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v text;
begin
  v := public._conteudo_texto(p_valor, p_campo, 5, 5);
  if v !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    raise exception 'Ficheiro inválido: o campo "%" tem de ter uma hora HH:MM.', p_campo using errcode = '22023';
  end if;
  return v;
end;
$$;

create or replace function public._conteudo_slug(p_valor jsonb, p_campo text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  v text;
begin
  v := lower(public._conteudo_texto(p_valor, p_campo, 2, 40));
  if v !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'Ficheiro inválido: o campo "%" tem de ser um slug (minúsculas, números e hífens).', p_campo using errcode = '22023';
  end if;
  return v;
end;
$$;

create or replace function public._conteudo_timestamptz(
  p_valor jsonb,
  p_campo text,
  p_obrigatorio boolean default false
)
returns timestamptz
language plpgsql
stable
set search_path = public
as $$
declare
  v timestamptz;
begin
  if p_valor is null or jsonb_typeof(p_valor) = 'null' then
    if p_obrigatorio then
      raise exception 'Ficheiro inválido: o campo "%" é obrigatório.', p_campo using errcode = '22023';
    end if;
    return null;
  end if;
  if jsonb_typeof(p_valor) <> 'string' then
    raise exception 'Ficheiro inválido: o campo "%" tem de ser uma data/hora em texto.', p_campo using errcode = '22023';
  end if;
  begin
    v := (p_valor #>> '{}')::timestamptz;
  exception when others then
    raise exception 'Ficheiro inválido: o campo "%" tem uma data/hora inválida.', p_campo using errcode = '22023';
  end;
  return v;
end;
$$;

create or replace function public._conteudo_palpite_difere(p_atual public.tips, p_novo jsonb)
returns boolean
language sql
immutable
set search_path = public
as $$
  select p_atual.ordem is distinct from (p_novo ->> 'ordem')::integer
      or p_atual.destaque is distinct from (p_novo ->> 'destaque')::boolean
      or p_atual.unidades is distinct from (p_novo ->> 'unidades')::numeric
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

-- ---------------------------------------------------------------------------
-- 3. Exportar conteúdo editorial
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- 4. Importar / restaurar conteúdo
-- ---------------------------------------------------------------------------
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
          id, edicao, ordem, destaque, unidades, competicao, evento, mercado, selecao,
          odd_ref, hora_ref, risco, tese, estado, nota_estado, liquidado_em, criado_em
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
              id, edicao, ordem, destaque, unidades, competicao, evento, mercado, selecao,
              odd_ref, hora_ref, risco, tese, estado, nota_estado, liquidado_em, criado_em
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
-- 5. Marcador da migração (a Plataforma → Conteúdo consulta no arranque da secção)
-- ---------------------------------------------------------------------------
create or replace function public.plataforma_conteudo_ativa()
returns boolean
language sql
stable
as $$
  select true;
$$;

-- ---------------------------------------------------------------------------
-- 6. Privilégios e comentários
-- ---------------------------------------------------------------------------
revoke all on function public._conteudo_objeto(jsonb, text) from public, anon, authenticated;
revoke all on function public._conteudo_texto(jsonb, text, integer, integer) from public, anon, authenticated;
revoke all on function public._conteudo_booleano(jsonb, text) from public, anon, authenticated;
revoke all on function public._conteudo_numero(jsonb, text) from public, anon, authenticated;
revoke all on function public._conteudo_inteiro(jsonb, text) from public, anon, authenticated;
revoke all on function public._conteudo_data(jsonb, text) from public, anon, authenticated;
revoke all on function public._conteudo_hora(jsonb, text) from public, anon, authenticated;
revoke all on function public._conteudo_slug(jsonb, text) from public, anon, authenticated;
revoke all on function public._conteudo_timestamptz(jsonb, text, boolean) from public, anon, authenticated;
revoke all on function public._conteudo_palpite_difere(public.tips, jsonb) from public, anon, authenticated;
revoke all on function public.admin_exportar_conteudo() from public;
revoke all on function public.admin_importar_conteudo(jsonb, text) from public;
revoke all on function public.plataforma_conteudo_ativa() from public;

grant execute on function public.admin_exportar_conteudo() to authenticated;
grant execute on function public.admin_importar_conteudo(jsonb, text) to authenticated;
grant execute on function public.plataforma_conteudo_ativa() to authenticated;

comment on function public.admin_exportar_conteudo() is
  'Exporta o conteúdo editorial (autores públicos, definições, edições e palpites) em JSON. Sem contas de leitor nem emails de equipa. Só proprietário.';
comment on function public.admin_importar_conteudo(jsonb, text) is
  'Importa/substitui conteúdo editorial a partir do JSON exportado, com validação, versões e auditoria. Só proprietário.';
comment on function public.plataforma_conteudo_ativa() is
  'Sinal de que a migração 6 (exportar/restaurar conteúdo) foi aplicada.';

-- Faz o PostgREST apanhar já as funções novas.
notify pgrst, 'reload schema';
