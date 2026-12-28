-- O Caderno — Plataforma (backoffice do proprietário)
--
-- A partir desta migração o proprietário tem uma terceira área no /admin:
--   • lixeira              edições apagadas ficam ocultas do site e do /admin normal
--                          (editions.eliminado_em); podem ser restauradas ou eliminadas
--                          definitivamente (só o proprietário, com confirmação do número);
--   • versões              snapshot de edição + palpites antes de cada alteração
--                          (edicoes_versoes), com reposição (a reposição guarda primeiro
--                          o estado atual como versão);
--   • auditoria            registo append-only de quem fez o quê (auditoria), alimentado
--                          por gatilhos em editions, tips, autores, admin_emails e
--                          definicoes; legível apenas pelas funções do proprietário;
--   • definições           aviso global e modo de manutenção no site público (definicoes),
--                          lidos pelo site sem autenticação e editados por RPC validada;
--   • painel e pesquisa    contagens de estado, atividade recente, pesquisa global de
--                          edições e autores;
--   • papéis               camada de capacidades (papeis_capacidades, pode(), 
--                          exigir_capacidade()) e admin_definir_papel(), com proteção
--                          para nunca ficar sem proprietário ativo.
--
-- Aplicar depois de 20261226000001_esquema_inicial.sql,
-- 20261227000002_agendamento.sql e 20261227000003_autores.sql.
-- Num projeto que já tem as migrações anteriores, correr só este ficheiro no SQL Editor.
-- É idempotente: pode ser corrido mais de uma vez sem efeitos duplicados.

-- ---------------------------------------------------------------------------
-- 1. Edições na lixeira (eliminação lógica)
-- ---------------------------------------------------------------------------
alter table public.editions add column if not exists eliminado_em timestamptz;

create index if not exists editions_ativos_idx
  on public.editions (data desc, numero desc)
  where eliminado_em is null;

-- ---------------------------------------------------------------------------
-- 2. Tabelas novas: auditoria, versões, capacidades e definições
-- ---------------------------------------------------------------------------
create table if not exists public.auditoria (
  id bigserial primary key,
  criado_em timestamptz not null default now(),
  ator_id uuid,
  ator_email text,
  acao text not null,
  entidade text not null,
  entidade_id text,
  edicao_id integer,
  dados_antes jsonb,
  dados_depois jsonb
);

create index if not exists auditoria_criado_idx on public.auditoria (criado_em desc, id desc);
create index if not exists auditoria_edicao_idx on public.auditoria (edicao_id, criado_em desc);
create index if not exists auditoria_entidade_idx on public.auditoria (entidade, criado_em desc);

create table if not exists public.edicoes_versoes (
  id bigserial primary key,
  edicao_numero integer not null,
  criado_em timestamptz not null default now(),
  criado_por uuid,
  criado_por_email text,
  motivo text not null default 'guardar',
  snapshot jsonb not null
);

create index if not exists edicoes_versoes_edicao_idx
  on public.edicoes_versoes (edicao_numero, criado_em desc, id desc);

create table if not exists public.papeis_capacidades (
  papel text not null,
  capacidade text not null,
  primary key (papel, capacidade)
);

insert into public.papeis_capacidades (papel, capacidade) values
  ('proprietario', 'admin.total'),
  ('proprietario', 'autores.gerir'),
  ('proprietario', 'autores.papel'),
  ('proprietario', 'edicoes.gerir_todas'),
  ('proprietario', 'plataforma.ver'),
  ('proprietario', 'plataforma.pesquisa'),
  ('proprietario', 'plataforma.lixeira'),
  ('proprietario', 'plataforma.purga'),
  ('proprietario', 'plataforma.versoes'),
  ('proprietario', 'plataforma.auditoria'),
  ('proprietario', 'plataforma.definicoes'),
  ('tipster', 'edicoes.proprias'),
  ('tipster', 'palpites.proprios')
on conflict (papel, capacidade) do nothing;

create table if not exists public.definicoes (
  chave text primary key
    check (chave ~ '^[a-z0-9_]+$' and length(chave) between 2 and 60),
  valor jsonb not null default 'null'::jsonb,
  publico boolean not null default false,
  atualizado_em timestamptz not null default now(),
  atualizado_por uuid,
  atualizado_por_email text
);

insert into public.definicoes (chave, valor, publico) values
  ('aviso_global', '{"ativo": false, "texto": "", "nivel": "info"}'::jsonb, true),
  ('manutencao', '{"ativa": false, "titulo": "Voltamos já.", "texto": "O Caderno está em manutenção. As edições voltam a estar disponíveis em breve."}'::jsonb, true)
on conflict (chave) do nothing;

drop trigger if exists definicoes_atualizado_em on public.definicoes;
create trigger definicoes_atualizado_em
  before update on public.definicoes
  for each row execute function public.tocar_atualizado_em();

-- Privilégios: auditoria e versões só são lidas pelas funções do proprietário;
-- definições só são lidas pelo público quando publico = true.
alter table public.auditoria enable row level security;
alter table public.edicoes_versoes enable row level security;
alter table public.papeis_capacidades enable row level security;
alter table public.definicoes enable row level security;

revoke all on public.auditoria from anon, authenticated;
revoke all on public.edicoes_versoes from anon, authenticated;
revoke all on public.papeis_capacidades from anon, authenticated;
revoke all on public.definicoes from anon, authenticated;

grant select on public.definicoes to anon, authenticated;

drop policy if exists "definicoes: leitura publica" on public.definicoes;
create policy "definicoes: leitura publica"
  on public.definicoes for select to anon, authenticated
  using (publico is true);

-- ---------------------------------------------------------------------------
-- 3. Camada de capacidades (papéis -> capacidades)
-- ---------------------------------------------------------------------------
create or replace function public.pode(p_capacidade text)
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
    join public.papeis_capacidades pc on pc.papel = ae.papel
    where ae.email = lower(coalesce(auth.jwt() ->> 'email', ''))
      and a.ativo
      and pc.capacidade = p_capacidade
  );
$$;

create or replace function public.exigir_capacidade(p_capacidade text)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not coalesce(public.pode(p_capacidade), false) then
    raise exception 'Sem permissão para esta operação (%).', p_capacidade using errcode = '42501';
  end if;
end;
$$;

-- "Proprietário" passa a ser "tem a capacidade admin.total". As políticas RLS e as
-- funções das migrações anteriores que chamam e_proprietario() ficam, por isso,
-- automaticamente ligadas à camada de capacidades.
create or replace function public.e_proprietario()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.pode('admin.total'), false);
$$;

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
    'email', ae.email,
    'capacidades', coalesce((
      select jsonb_agg(pc.capacidade order by pc.capacidade)
      from public.papeis_capacidades pc
      where pc.papel = ae.papel
    ), '[]'::jsonb)
  )
  from public.admin_emails ae
  join public.autores a on a.id = ae.autor_id
  where ae.email = lower(coalesce(auth.jwt() ->> 'email', ''))
    and a.ativo
  order by (ae.papel = 'proprietario') desc, ae.email
  limit 1;
$$;

-- A lista de autores passa a contar só as edições fora da lixeira.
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
  perform public.exigir_capacidade('autores.gerir');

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
    (select count(*)::integer from public.editions e where e.autor_id = a.id and e.eliminado_em is null) as edicoes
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

-- ---------------------------------------------------------------------------
-- 4. Auditoria (registo append-only alimentado por gatilhos)
-- ---------------------------------------------------------------------------
create or replace function public.auditoria_email()
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return lower(nullif(coalesce(auth.jwt() ->> 'email', ''), ''));
exception when others then
  return null;
end;
$$;

create or replace function public.registar_auditoria(
  p_acao text,
  p_entidade text,
  p_entidade_id text,
  p_edicao_id integer,
  p_antes jsonb default null,
  p_depois jsonb default null
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id bigint;
begin
  insert into public.auditoria (
    ator_id, ator_email, acao, entidade, entidade_id, edicao_id, dados_antes, dados_depois
  ) values (
    public.autor_atual_id(), public.auditoria_email(),
    p_acao, p_entidade, p_entidade_id, p_edicao_id, p_antes, p_depois
  )
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.auditar_editions()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform public.registar_auditoria('edicao.criada', 'edition', new.numero::text, new.numero, null, to_jsonb(new));
    return new;
  elsif tg_op = 'UPDATE' then
    if (to_jsonb(new) - 'atualizado_em') is not distinct from (to_jsonb(old) - 'atualizado_em') then
      return new;
    end if;
    if old.eliminado_em is null and new.eliminado_em is not null then
      perform public.registar_auditoria('edicao.eliminada', 'edition', new.numero::text, new.numero, to_jsonb(old), to_jsonb(new));
    elsif old.eliminado_em is not null and new.eliminado_em is null then
      perform public.registar_auditoria('edicao.restaurada', 'edition', new.numero::text, new.numero, to_jsonb(old), to_jsonb(new));
    else
      perform public.registar_auditoria('edicao.atualizada', 'edition', new.numero::text, new.numero, to_jsonb(old), to_jsonb(new));
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    delete from public.edicoes_versoes v where v.edicao_numero = old.numero;
    perform public.registar_auditoria(
      case when old.eliminado_em is not null then 'edicao.eliminada_definitivamente' else 'edicao.apagada' end,
      'edition', old.numero::text, old.numero, to_jsonb(old), null
    );
    return old;
  end if;
  return null;
end;
$$;

create or replace function public.auditar_tips()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform public.registar_auditoria('palpite.criado', 'tip', new.id, new.edicao, null, to_jsonb(new));
    return new;
  elsif tg_op = 'UPDATE' then
    if to_jsonb(new) is not distinct from to_jsonb(old) then
      return new;
    end if;
    perform public.registar_auditoria('palpite.atualizado', 'tip', new.id, new.edicao, to_jsonb(old), to_jsonb(new));
    return new;
  elsif tg_op = 'DELETE' then
    perform public.registar_auditoria('palpite.apagado', 'tip', old.id, old.edicao, to_jsonb(old), null);
    return old;
  end if;
  return null;
end;
$$;

create or replace function public.auditar_autores()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform public.registar_auditoria('autor.criado', 'autor', new.id::text, null, null, to_jsonb(new));
    return new;
  elsif tg_op = 'UPDATE' then
    if (to_jsonb(new) - 'atualizado_em') is not distinct from (to_jsonb(old) - 'atualizado_em') then
      return new;
    end if;
    perform public.registar_auditoria('autor.atualizado', 'autor', new.id::text, null, to_jsonb(old), to_jsonb(new));
    return new;
  elsif tg_op = 'DELETE' then
    perform public.registar_auditoria('autor.apagado', 'autor', old.id::text, null, to_jsonb(old), null);
    return old;
  end if;
  return null;
end;
$$;

create or replace function public.auditar_admin_emails()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform public.registar_auditoria('email.adicionado', 'admin_email', new.email, null, null, to_jsonb(new));
    return new;
  elsif tg_op = 'UPDATE' then
    if to_jsonb(new) is not distinct from to_jsonb(old) then
      return new;
    end if;
    perform public.registar_auditoria('email.atualizado', 'admin_email', new.email, null, to_jsonb(old), to_jsonb(new));
    return new;
  elsif tg_op = 'DELETE' then
    perform public.registar_auditoria('email.removido', 'admin_email', old.email, null, to_jsonb(old), null);
    return old;
  end if;
  return null;
end;
$$;

create or replace function public.auditar_definicoes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform public.registar_auditoria('definicao.criada', 'definicao', new.chave, null, null, to_jsonb(new));
    return new;
  elsif tg_op = 'UPDATE' then
    if (to_jsonb(new) - 'atualizado_em') is not distinct from (to_jsonb(old) - 'atualizado_em') then
      return new;
    end if;
    perform public.registar_auditoria('definicao.atualizada', 'definicao', new.chave, null, to_jsonb(old), to_jsonb(new));
    return new;
  elsif tg_op = 'DELETE' then
    perform public.registar_auditoria('definicao.apagada', 'definicao', old.chave, null, to_jsonb(old), null);
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists editions_auditoria on public.editions;
create trigger editions_auditoria
  after insert or update or delete on public.editions
  for each row execute function public.auditar_editions();

drop trigger if exists tips_auditoria on public.tips;
create trigger tips_auditoria
  after insert or update or delete on public.tips
  for each row execute function public.auditar_tips();

drop trigger if exists autores_auditoria on public.autores;
create trigger autores_auditoria
  after insert or update or delete on public.autores
  for each row execute function public.auditar_autores();

drop trigger if exists admin_emails_auditoria on public.admin_emails;
create trigger admin_emails_auditoria
  after insert or update or delete on public.admin_emails
  for each row execute function public.auditar_admin_emails();

drop trigger if exists definicoes_auditoria on public.definicoes;
create trigger definicoes_auditoria
  after insert or update or delete on public.definicoes
  for each row execute function public.auditar_definicoes();

-- ---------------------------------------------------------------------------
-- 5. Versões (snapshots de edição + palpites)
-- ---------------------------------------------------------------------------
-- Fotografa o estado atual da edição e dos seus palpites. Não duplica se for igual
-- à versão mais recente. Uso interno (chamada por funções security definer).
create or replace function public._snapshot_edicao(p_numero integer, p_motivo text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_snap jsonb;
  v_edicao jsonb;
  v_ultimo jsonb;
  v_id bigint;
begin
  select to_jsonb(e) - 'atualizado_em' into v_edicao
  from public.editions e
  where e.numero = p_numero;

  if v_edicao is null or jsonb_typeof(v_edicao) = 'null' then
    return null;
  end if;

  select jsonb_build_object(
    'edicao', v_edicao,
    'tips', coalesce((
      select jsonb_agg((to_jsonb(t) - 'atualizado_em') order by t.ordem nulls last, t.id)
      from public.tips t
      where t.edicao = p_numero
    ), '[]'::jsonb)
  ) into v_snap;

  select v.snapshot into v_ultimo
  from public.edicoes_versoes v
  where v.edicao_numero = p_numero
  order by v.criado_em desc, v.id desc
  limit 1;

  if v_ultimo is not distinct from v_snap then
    return null;
  end if;

  insert into public.edicoes_versoes (edicao_numero, criado_por, criado_por_email, motivo, snapshot)
  values (
    p_numero,
    public.autor_atual_id(),
    public.auditoria_email(),
    coalesce(nullif(btrim(coalesce(p_motivo, '')), ''), 'guardar'),
    v_snap
  )
  returning id into v_id;

  return v_id;
end;
$$;

-- Chamada pelo /admin antes de guardar alterações numa edição existente.
create or replace function public.admin_guardar_versao(p_numero integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ed public.editions%rowtype;
  v_id bigint;
begin
  if public.autor_atual_id() is null then
    raise exception 'Sessão sem autor ativo.' using errcode = '42501';
  end if;

  select * into v_ed from public.editions where numero = p_numero for update;
  if not found then
    raise exception 'Edição não encontrada.' using errcode = 'P0002';
  end if;

  if not (public.pode('edicoes.gerir_todas') or v_ed.autor_id = public.autor_atual_id()) then
    raise exception 'Sem permissão para guardar versões desta edição.' using errcode = '42501';
  end if;

  if v_ed.eliminado_em is not null then
    raise exception 'A edição n.º % está na lixeira. Restaura-a primeiro.', p_numero using errcode = '22023';
  end if;

  v_id := public._snapshot_edicao(p_numero, 'guardar');
  return jsonb_build_object('numero', p_numero, 'versao_id', v_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. RLS: edições e palpites (lixeira oculta para o público e para os tipsters)
-- ---------------------------------------------------------------------------
drop policy if exists "editions: ler publicadas ou admin" on public.editions;
drop policy if exists "editions: ler publicadas ou autor" on public.editions;
create policy "editions: ler publicadas ou autor"
  on public.editions for select to anon, authenticated
  using (
    (
      eliminado_em is null
      and (
        (publicado and (publicado_em is null or publicado_em <= now()))
        or autor_id = public.autor_atual_id()
      )
    )
    or public.e_proprietario()
  );

drop policy if exists "editions: admin insere" on public.editions;
drop policy if exists "editions: autor insere" on public.editions;
create policy "editions: autor insere"
  on public.editions for insert to authenticated
  with check (
    eliminado_em is null
    and public.autor_atual_id() is not null
    and (public.e_proprietario() or autor_id = public.autor_atual_id())
  );

drop policy if exists "editions: admin atualiza" on public.editions;
drop policy if exists "editions: autor atualiza" on public.editions;
create policy "editions: autor atualiza"
  on public.editions for update to authenticated
  using (
    public.e_proprietario()
    or (eliminado_em is null and autor_id = public.autor_atual_id())
  )
  with check (
    public.e_proprietario()
    or (eliminado_em is null and autor_id = public.autor_atual_id())
  );

drop policy if exists "editions: admin apaga" on public.editions;
drop policy if exists "editions: autor apaga" on public.editions;
drop policy if exists "editions: proprietario apaga" on public.editions;
create policy "editions: proprietario apaga"
  on public.editions for delete to authenticated
  using (public.e_proprietario());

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
        and e.eliminado_em is null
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
        and e.eliminado_em is null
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
        and e.eliminado_em is null
        and e.autor_id = public.autor_atual_id()
    )
  )
  with check (
    public.e_proprietario()
    or exists (
      select 1
      from public.editions e
      where e.numero = tips.edicao
        and e.eliminado_em is null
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
        and e.eliminado_em is null
        and e.autor_id = public.autor_atual_id()
    )
  );

-- ---------------------------------------------------------------------------
-- 7. Papéis: definir proprietário / tipster (protege o último proprietário ativo)
-- ---------------------------------------------------------------------------
create or replace function public.admin_definir_papel(p_autor_id uuid, p_papel text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_papel text := lower(btrim(coalesce(p_papel, '')));
  v_nome text;
  v_ativo boolean;
  v_papel_atual text;
  v_outros integer;
begin
  perform public.exigir_capacidade('autores.papel');

  if v_papel not in ('proprietario', 'tipster') then
    raise exception 'Papel inválido: usa "proprietario" ou "tipster".' using errcode = '22023';
  end if;

  select a.nome, a.ativo into v_nome, v_ativo
  from public.autores a
  where a.id = p_autor_id;

  if not found then
    raise exception 'Autor não encontrado.' using errcode = 'P0002';
  end if;

  select ae.papel into v_papel_atual
  from public.admin_emails ae
  where ae.autor_id = p_autor_id
  order by (ae.papel = 'proprietario') desc, ae.email
  limit 1;

  if not found then
    raise exception 'O autor não tem email ligado.' using errcode = 'P0002';
  end if;

  if v_papel_atual = v_papel then
    return jsonb_build_object('id', p_autor_id, 'nome', v_nome, 'papel', v_papel, 'ativo', v_ativo, 'sem_alteracao', true);
  end if;

  if v_papel_atual = 'proprietario' and v_papel <> 'proprietario' then
    select count(distinct ae.autor_id)::integer into v_outros
    from public.admin_emails ae
    join public.autores a on a.id = ae.autor_id
    where ae.papel = 'proprietario'
      and a.ativo
      and ae.autor_id <> p_autor_id;

    if v_outros = 0 then
      raise exception 'Tem de existir pelo menos um proprietário ativo. Promove primeiro outro autor a proprietário.' using errcode = '22023';
    end if;
  end if;

  update public.admin_emails set papel = v_papel where autor_id = p_autor_id;

  perform public.registar_auditoria(
    'autor.papel_alterado', 'autor', p_autor_id::text, null,
    jsonb_build_object('nome', v_nome, 'papel', v_papel_atual),
    jsonb_build_object('nome', v_nome, 'papel', v_papel)
  );

  return jsonb_build_object('id', p_autor_id, 'nome', v_nome, 'papel', v_papel, 'ativo', v_ativo);
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Lixeira: listar, enviar, restaurar e eliminar definitivamente edições
-- ---------------------------------------------------------------------------
create or replace function public.admin_listar_lixeira()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.exigir_capacidade('plataforma.lixeira');

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'numero', x.numero,
      'manchete', x.manchete,
      'intro', x.intro,
      'data', x.data,
      'hora', x.hora,
      'publicado', x.publicado,
      'publicado_em', x.publicado_em,
      'eliminado_em', x.eliminado_em,
      'autor_nome', coalesce(x.autor_nome, '—'),
      'autor_slug', x.autor_slug,
      'n_tips', x.n_tips
    ) order by x.eliminado_em desc, x.numero desc)
    from (
      select
        e.numero, e.manchete, e.intro, e.data, e.hora,
        e.publicado, e.publicado_em, e.eliminado_em,
        a.nome as autor_nome, a.slug as autor_slug,
        (select count(*)::integer from public.tips t where t.edicao = e.numero) as n_tips
      from public.editions e
      left join public.autores a on a.id = e.autor_id
      where e.eliminado_em is not null
    ) x
  ), '[]'::jsonb);
end;
$$;

create or replace function public.admin_eliminar_edicao(p_numero integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ed public.editions%rowtype;
begin
  if public.autor_atual_id() is null then
    raise exception 'Sessão sem autor ativo.' using errcode = '42501';
  end if;

  select * into v_ed from public.editions where numero = p_numero for update;
  if not found or v_ed.eliminado_em is not null then
    raise exception 'Edição não encontrada ou já está na lixeira.' using errcode = 'P0002';
  end if;

  if not (
    public.pode('edicoes.gerir_todas')
    or (v_ed.autor_id = public.autor_atual_id() and not v_ed.publicado)
  ) then
    raise exception 'Só o proprietário pode enviar esta edição para a lixeira.' using errcode = '42501';
  end if;

  perform public._snapshot_edicao(p_numero, 'antes_eliminar');
  update public.editions set eliminado_em = now() where numero = p_numero;

  return jsonb_build_object('numero', p_numero, 'eliminado', true);
end;
$$;

create or replace function public.admin_restaurar_edicao(p_numero integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ed public.editions%rowtype;
begin
  perform public.exigir_capacidade('plataforma.lixeira');

  select * into v_ed from public.editions where numero = p_numero for update;
  if not found then
    raise exception 'Edição não encontrada.' using errcode = 'P0002';
  end if;
  if v_ed.eliminado_em is null then
    raise exception 'A edição n.º % não está na lixeira.', p_numero using errcode = '22023';
  end if;

  perform public._snapshot_edicao(p_numero, 'antes_restaurar');
  update public.editions set eliminado_em = null where numero = p_numero;

  return jsonb_build_object('numero', p_numero, 'restaurado', true, 'publicado', v_ed.publicado);
end;
$$;

create or replace function public.admin_eliminar_definitivamente(p_numero integer, p_confirmacao text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ed public.editions%rowtype;
begin
  perform public.exigir_capacidade('plataforma.purga');

  select * into v_ed from public.editions where numero = p_numero for update;
  if not found then
    raise exception 'Edição não encontrada.' using errcode = 'P0002';
  end if;
  if v_ed.eliminado_em is null then
    raise exception 'Só é possível eliminar definitivamente edições que estejam na lixeira.' using errcode = '22023';
  end if;
  if btrim(coalesce(p_confirmacao, '')) <> p_numero::text then
    raise exception 'Confirmação inválida: escreve o número da edição (%).', p_numero using errcode = '22023';
  end if;

  -- Verificação prévia: a FK restrict das apostas só dispararia no fim do
  -- comando (fora do handler abaixo), por isso testa-se já.
  if exists (
    select 1 from public.bets b
    join public.tips t on t.id = b.tip_id
    where t.edicao = p_numero
  ) then
    raise exception 'Não é possível eliminar: há apostas de leitores ligadas a palpites desta edição.' using errcode = '23503';
  end if;

  delete from public.edicoes_versoes where edicao_numero = p_numero;

  begin
    delete from public.editions where numero = p_numero;
  exception when foreign_key_violation then
    raise exception 'Não é possível eliminar: há apostas de leitores ligadas a palpites desta edição.' using errcode = '23503';
  end;

  -- Eliminação definitiva: o rasto de auditoria fica (quem, quando, o quê),
  -- mas o conteúdo da edição e dos seus palpites é apagado.
  update public.auditoria
     set dados_antes = null,
         dados_depois = null
   where edicao_id = p_numero
     and (dados_antes is not null or dados_depois is not null);

  return jsonb_build_object('numero', p_numero, 'eliminado_definitivamente', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. Versões: listar e repor
-- ---------------------------------------------------------------------------
create or replace function public.admin_listar_versoes(p_numero integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.exigir_capacidade('plataforma.versoes');

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', v.id,
      'criado_em', v.criado_em,
      'criado_por_email', v.criado_por_email,
      'criado_por_nome', a.nome,
      'motivo', v.motivo,
      'manchete', v.snapshot -> 'edicao' ->> 'manchete',
      'intro', v.snapshot -> 'edicao' ->> 'intro',
      'data', v.snapshot -> 'edicao' ->> 'data',
      'hora', v.snapshot -> 'edicao' ->> 'hora',
      'publicado', coalesce((v.snapshot -> 'edicao' ->> 'publicado')::boolean, false),
      'eliminado', (v.snapshot -> 'edicao' ->> 'eliminado_em') is not null,
      'n_tips', jsonb_array_length(case when jsonb_typeof(v.snapshot -> 'tips') = 'array' then v.snapshot -> 'tips' else '[]'::jsonb end),
      'tips', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', t.valor ->> 'id',
          'evento', t.valor ->> 'evento',
          'selecao', t.valor ->> 'selecao',
          'estado', t.valor ->> 'estado',
          'unidades', t.valor ->> 'unidades',
          'odd', t.valor ->> 'odd_ref'
        ) order by (t.valor ->> 'ordem')::integer nulls last, t.valor ->> 'id')
        from jsonb_array_elements(case when jsonb_typeof(v.snapshot -> 'tips') = 'array' then v.snapshot -> 'tips' else '[]'::jsonb end) as t(valor)
      ), '[]'::jsonb)
    ) order by v.criado_em desc, v.id desc)
    from (
      select * from public.edicoes_versoes
      where edicao_numero = p_numero
      order by criado_em desc, id desc
      limit 50
    ) v
    left join public.autores a on a.id = v.criado_por
  ), '[]'::jsonb);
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
      id, edicao, ordem, destaque, unidades, competicao, evento, mercado, selecao,
      odd_ref, hora_ref, risco, tese, estado, nota_estado, liquidado_em, criado_em
    ) values (
      v_tip ->> 'id',
      v_numero,
      coalesce((v_tip ->> 'ordem')::integer, 0),
      coalesce(case when jsonb_typeof(v_tip -> 'destaque') = 'boolean' then (v_tip ->> 'destaque')::boolean else false end, false),
      (v_tip ->> 'unidades')::numeric,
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

-- ---------------------------------------------------------------------------
-- 10. Painel, pesquisa, auditoria e definições (só proprietário / capacidades)
-- ---------------------------------------------------------------------------
create or replace function public.admin_painel_estado()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  perform public.exigir_capacidade('plataforma.ver');

  select jsonb_build_object(
    'autores', jsonb_build_object(
      'ativos', (select count(*)::integer from public.autores where ativo),
      'inativos', (select count(*)::integer from public.autores where not ativo),
      'total', (select count(*)::integer from public.autores)
    ),
    'edicoes', jsonb_build_object(
      'publicadas', (select count(*)::integer from public.editions where eliminado_em is null and publicado and (publicado_em is null or publicado_em <= now())),
      'agendadas', (select count(*)::integer from public.editions where eliminado_em is null and publicado and publicado_em > now()),
      'rascunhos', (select count(*)::integer from public.editions where eliminado_em is null and not publicado),
      'lixeira', (select count(*)::integer from public.editions where eliminado_em is not null),
      'total', (select count(*)::integer from public.editions)
    ),
    'palpites', jsonb_build_object(
      'abertos', (select count(*)::integer from public.tips t join public.editions e on e.numero = t.edicao where e.eliminado_em is null and t.estado = 'pendente'),
      'liquidados', (select count(*)::integer from public.tips t join public.editions e on e.numero = t.edicao where e.eliminado_em is null and t.estado <> 'pendente'),
      'total', (select count(*)::integer from public.tips t join public.editions e on e.numero = t.edicao where e.eliminado_em is null)
    ),
    'versoes', (select count(*)::integer from public.edicoes_versoes),
    'auditoria_total', (select count(*)::integer from public.auditoria),
    'atividade', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', x.id,
        'criado_em', x.criado_em,
        'ator_email', x.ator_email,
        'ator_nome', x.ator_nome,
        'acao', x.acao,
        'entidade', x.entidade,
        'entidade_id', x.entidade_id,
        'edicao_id', x.edicao_id
      ) order by x.criado_em desc, x.id desc)
      from (
        select au.id, au.criado_em, au.ator_email, a.nome as ator_nome,
               au.acao, au.entidade, au.entidade_id, au.edicao_id
        from public.auditoria au
        left join public.autores a on a.id = au.ator_id
        order by au.criado_em desc, au.id desc
        limit 10
      ) x
    ), '[]'::jsonb)
  ) into v;

  return v;
end;
$$;

create or replace function public.admin_pesquisar(p_termo text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_termo text := lower(btrim(coalesce(p_termo, '')));
begin
  perform public.exigir_capacidade('plataforma.pesquisa');

  if length(v_termo) < 2 then
    return jsonb_build_object('termo', v_termo, 'edicoes', '[]'::jsonb, 'autores', '[]'::jsonb);
  end if;

  return jsonb_build_object(
    'termo', v_termo,
    'edicoes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'numero', e.numero,
        'manchete', e.manchete,
        'intro', e.intro,
        'data', e.data,
        'hora', e.hora,
        'publicado', e.publicado,
        'publicado_em', e.publicado_em,
        'eliminado_em', e.eliminado_em,
        'autor_nome', coalesce(a.nome, '—'),
        'autor_slug', a.slug,
        'n_tips', (select count(*)::integer from public.tips t where t.edicao = e.numero)
      ) order by e.data desc, e.numero desc)
      from (
        select e.* from public.editions e
        where position(v_termo in lower(e.manchete)) > 0
           or position(v_termo in lower(coalesce(e.intro, ''))) > 0
           or position(v_termo in lower(coalesce(e.nota, ''))) > 0
           or e.numero::text = v_termo
           or exists (
             select 1 from public.tips t
             where t.edicao = e.numero
               and (
                 position(v_termo in lower(t.id)) > 0
                 or position(v_termo in lower(t.evento)) > 0
                 or position(v_termo in lower(t.competicao)) > 0
                 or position(v_termo in lower(t.selecao)) > 0
                 or position(v_termo in lower(t.tese)) > 0
               )
           )
        order by e.data desc, e.numero desc
        limit 30
      ) e
      left join public.autores a on a.id = e.autor_id
    ), '[]'::jsonb),
    'autores', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id,
        'slug', a.slug,
        'nome', a.nome,
        'bio', a.bio,
        'ativo', a.ativo,
        'email', p.email,
        'papel', p.papel,
        'edicoes', (select count(*)::integer from public.editions e where e.autor_id = a.id and e.eliminado_em is null)
      ) order by (p.papel = 'proprietario') desc, a.ativo desc, a.nome)
      from (
        select a.* from public.autores a
        where position(v_termo in lower(a.nome)) > 0
           or position(v_termo in lower(a.slug)) > 0
           or position(v_termo in lower(coalesce(a.bio, ''))) > 0
           or exists (
             select 1 from public.admin_emails ae
             where ae.autor_id = a.id and position(v_termo in lower(ae.email)) > 0
           )
        order by a.nome
        limit 20
      ) a
      join lateral (
        select ae.email, ae.papel
        from public.admin_emails ae
        where ae.autor_id = a.id
        order by (ae.papel = 'proprietario') desc, ae.email
        limit 1
      ) p on true
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.admin_listar_auditoria(
  p_limite integer default 50,
  p_entidade text default null,
  p_termo text default null,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_limite integer := least(greatest(coalesce(p_limite, 50), 1), 200);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_entidade text := nullif(btrim(coalesce(p_entidade, '')), '');
  v_termo text := lower(btrim(coalesce(p_termo, '')));
  v_total integer;
  v_itens jsonb;
begin
  perform public.exigir_capacidade('plataforma.auditoria');

  select count(*)::integer into v_total
  from public.auditoria au
  where (v_entidade is null or au.entidade = v_entidade)
    and (
      v_termo = ''
      or position(v_termo in lower(
        coalesce(au.ator_email, '') || ' ' ||
        coalesce(au.acao, '') || ' ' ||
        coalesce(au.entidade, '') || ' ' ||
        coalesce(au.entidade_id, '') || ' ' ||
        coalesce(au.edicao_id::text, '')
      )) > 0
    );

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', x.id,
      'criado_em', x.criado_em,
      'ator_email', x.ator_email,
      'ator_nome', x.ator_nome,
      'acao', x.acao,
      'entidade', x.entidade,
      'entidade_id', x.entidade_id,
      'edicao_id', x.edicao_id,
      'dados_antes', x.dados_antes,
      'dados_depois', x.dados_depois
    ) order by x.criado_em desc, x.id desc), '[]'::jsonb) into v_itens
  from (
    select au.*, a.nome as ator_nome
    from public.auditoria au
    left join public.autores a on a.id = au.ator_id
    where (v_entidade is null or au.entidade = v_entidade)
      and (
        v_termo = ''
        or position(v_termo in lower(
          coalesce(au.ator_email, '') || ' ' ||
          coalesce(au.acao, '') || ' ' ||
          coalesce(au.entidade, '') || ' ' ||
          coalesce(au.entidade_id, '') || ' ' ||
          coalesce(au.edicao_id::text, '')
        )) > 0
      )
    order by au.criado_em desc, au.id desc
    limit v_limite offset v_offset
  ) x;

  return jsonb_build_object('total', v_total, 'limite', v_limite, 'offset', v_offset, 'itens', v_itens);
end;
$$;

create or replace function public.admin_listar_definicoes()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.exigir_capacidade('plataforma.definicoes');

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'chave', d.chave,
      'valor', d.valor,
      'publico', d.publico,
      'atualizado_em', d.atualizado_em,
      'atualizado_por_email', d.atualizado_por_email
    ) order by d.chave)
    from public.definicoes d
  ), '[]'::jsonb);
end;
$$;

create or replace function public.admin_guardar_definicao(p_chave text, p_valor jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_chave text := lower(btrim(coalesce(p_chave, '')));
  v_valor jsonb := coalesce(p_valor, '{}'::jsonb);
  v_norm jsonb;
  v_ativo boolean;
  v_texto text;
  v_titulo text;
begin
  perform public.exigir_capacidade('plataforma.definicoes');

  if jsonb_typeof(v_valor) <> 'object' then
    raise exception 'O valor da definição tem de ser um objeto JSON.' using errcode = '22023';
  end if;

  if v_chave = 'aviso_global' then
    v_ativo := case when jsonb_typeof(v_valor -> 'ativo') = 'boolean' then (v_valor ->> 'ativo')::boolean else false end;
    v_texto := btrim(coalesce(v_valor ->> 'texto', ''));
    if length(v_texto) > 300 then
      raise exception 'O aviso global não pode ter mais de 300 caracteres.' using errcode = '22023';
    end if;
    if v_ativo and v_texto = '' then
      raise exception 'Escreve o texto do aviso antes de o ativar.' using errcode = '22023';
    end if;
    v_norm := jsonb_build_object(
      'ativo', v_ativo,
      'texto', v_texto,
      'nivel', case when coalesce(v_valor ->> 'nivel', 'info') = 'destaque' then 'destaque' else 'info' end
    );
  elsif v_chave = 'manutencao' then
    v_ativo := case when jsonb_typeof(v_valor -> 'ativa') = 'boolean' then (v_valor ->> 'ativa')::boolean else false end;
    v_titulo := btrim(coalesce(v_valor ->> 'titulo', ''));
    v_texto := btrim(coalesce(v_valor ->> 'texto', ''));
    if length(v_titulo) > 120 then
      raise exception 'O título da manutenção não pode ter mais de 120 caracteres.' using errcode = '22023';
    end if;
    if length(v_texto) > 600 then
      raise exception 'O texto da manutenção não pode ter mais de 600 caracteres.' using errcode = '22023';
    end if;
    if v_ativo and (v_titulo = '' or v_texto = '') then
      raise exception 'Indica o título e o texto da manutenção antes de a ativar.' using errcode = '22023';
    end if;
    if v_titulo = '' then v_titulo := 'Voltamos já.'; end if;
    if v_texto = '' then v_texto := 'O Caderno está em manutenção. As edições voltam a estar disponíveis em breve.'; end if;
    v_norm := jsonb_build_object('ativa', v_ativo, 'titulo', v_titulo, 'texto', v_texto);
  else
    raise exception 'Definição desconhecida: "%".', v_chave using errcode = '22023';
  end if;

  insert into public.definicoes (chave, valor, publico, atualizado_por, atualizado_por_email)
  values (v_chave, v_norm, true, public.autor_atual_id(), public.auditoria_email())
  on conflict (chave) do update
     set valor = excluded.valor,
         atualizado_por = excluded.atualizado_por,
         atualizado_por_email = excluded.atualizado_por_email;

  return jsonb_build_object('chave', v_chave, 'valor', v_norm, 'publico', true);
end;
$$;

-- Sinal de que esta migração foi aplicada (o /admin consulta no arranque).
create or replace function public.plataforma_ativa()
returns boolean
language sql
stable
as $$
  select true;
$$;

-- ---------------------------------------------------------------------------
-- 11. Privilégios das funções
-- ---------------------------------------------------------------------------
revoke all on function public.pode(text) from public;
revoke all on function public.exigir_capacidade(text) from public;
revoke all on function public.e_proprietario() from public;
revoke all on function public.eu_autor() from public;
revoke all on function public.admin_listar_autores() from public;
revoke all on function public.auditoria_email() from public, anon, authenticated;
revoke all on function public.registar_auditoria(text, text, text, integer, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.auditar_editions() from public, anon, authenticated;
revoke all on function public.auditar_tips() from public, anon, authenticated;
revoke all on function public.auditar_autores() from public, anon, authenticated;
revoke all on function public.auditar_admin_emails() from public, anon, authenticated;
revoke all on function public.auditar_definicoes() from public, anon, authenticated;
revoke all on function public._snapshot_edicao(integer, text) from public, anon, authenticated;
revoke all on function public.admin_guardar_versao(integer) from public;
revoke all on function public.admin_definir_papel(uuid, text) from public;
revoke all on function public.admin_listar_lixeira() from public;
revoke all on function public.admin_eliminar_edicao(integer) from public;
revoke all on function public.admin_restaurar_edicao(integer) from public;
revoke all on function public.admin_eliminar_definitivamente(integer, text) from public;
revoke all on function public.admin_listar_versoes(integer) from public;
revoke all on function public.admin_restaurar_versao(bigint) from public;
revoke all on function public.admin_painel_estado() from public;
revoke all on function public.admin_pesquisar(text) from public;
revoke all on function public.admin_listar_auditoria(integer, text, text, integer) from public;
revoke all on function public.admin_listar_definicoes() from public;
revoke all on function public.admin_guardar_definicao(text, jsonb) from public;
revoke all on function public.plataforma_ativa() from public;

grant execute on function public.pode(text) to anon, authenticated;
grant execute on function public.exigir_capacidade(text) to authenticated;
grant execute on function public.e_proprietario() to anon, authenticated;
grant execute on function public.eu_autor() to authenticated;
grant execute on function public.admin_listar_autores() to authenticated;
grant execute on function public.admin_guardar_versao(integer) to authenticated;
grant execute on function public.admin_definir_papel(uuid, text) to authenticated;
grant execute on function public.admin_listar_lixeira() to authenticated;
grant execute on function public.admin_eliminar_edicao(integer) to authenticated;
grant execute on function public.admin_restaurar_edicao(integer) to authenticated;
grant execute on function public.admin_eliminar_definitivamente(integer, text) to authenticated;
grant execute on function public.admin_listar_versoes(integer) to authenticated;
grant execute on function public.admin_restaurar_versao(bigint) to authenticated;
grant execute on function public.admin_painel_estado() to authenticated;
grant execute on function public.admin_pesquisar(text) to authenticated;
grant execute on function public.admin_listar_auditoria(integer, text, text, integer) to authenticated;
grant execute on function public.admin_listar_definicoes() to authenticated;
grant execute on function public.admin_guardar_definicao(text, jsonb) to authenticated;
grant execute on function public.plataforma_ativa() to authenticated;

comment on column public.editions.eliminado_em is
  'Eliminação lógica: quando preenchido, a edição está na lixeira e não aparece no site nem no /admin normal.';
comment on table public.auditoria is
  'Registo append-only das alterações (quem, quando, o quê). Lido apenas por funções do proprietário.';
comment on table public.edicoes_versoes is
  'Versões (snapshot de edição + palpites) guardadas antes de alterações, para reposição.';
comment on table public.papeis_capacidades is
  'Capacidades por papel (proprietario, tipster). Fonte de verdade de pode()/e_proprietario().';
comment on table public.definicoes is
  'Definições do site (aviso_global, manutencao). Lidas pelo público quando publico = true.';

-- Faz o PostgREST apanhar já tabelas, relações e funções novas.
notify pgrst, 'reload schema';
