-- Testes SQL: exportar e restaurar conteúdo editorial (Plataforma → Conteúdo).
-- Cobre exportação, modo "atualizar", modo "substituir", validação atómica,
-- rollback a meio de uma importação e preservação de contas/acessos.

\set ON_ERROR_STOP on
begin;

create table testes.ctx_04 (
  nome text primary key,
  valor jsonb not null
);
grant select, insert, update, delete on testes.ctx_04 to authenticated;

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
insert into public.autores (slug, nome, bio) values
  ('tipster-a', 'Tipster A', 'Bio A'),
  ('tipster-b', 'Tipster B', 'Bio B'),
  ('livre', 'Livre', 'Bio livre');

insert into public.admin_emails (email, autor_id, papel) values
  ('a@exemplo.pt', (select id from public.autores where slug = 'tipster-a'), 'tipster'),
  ('b@exemplo.pt', (select id from public.autores where slug = 'tipster-b'), 'tipster');

insert into public.editions (numero, autor_id, data, hora, manchete, intro, nota, publicado, publicado_em) values
  (1, (select id from public.autores where slug = 'redacao'), current_date - 3, '10:00', 'Edição 1 original', 'Intro 1', 'Nota 1', true, now() - interval '3 days'),
  (2, (select id from public.autores where slug = 'tipster-a'), current_date - 2, '10:00', 'Edição 2 rascunho', 'Intro 2', '', false, null),
  (3, (select id from public.autores where slug = 'livre'), current_date - 1, '10:00', 'Edição 3 lixeira', 'Intro 3', '', true, now() - interval '1 day'),
  (4, (select id from public.autores where slug = 'livre'), current_date, '10:00', 'Edição 4 pública', 'Intro 4', '', true, now() - interval '1 hour');
update public.editions set eliminado_em = now() where numero = 3;

insert into public.tips (id, edicao, ordem, unidades, competicao, evento, mercado, selecao, odd_ref, hora_ref, risco, tese) values
  ('T1', 1, 0, 1.50, 'Liga', 'Casa vs Fora', '1X2', 'Casa', 2.00, '12:00', 'médio', 'Tese T1 original'),
  ('T2', 1, 1, 1.00, 'Liga', 'Equipa C vs Equipa D', '1X2', 'Fora', 1.80, '14:00', 'baixo', 'Tese T2'),
  ('T3', 2, 0, 1.00, 'Liga', 'Equipa E vs Equipa F', '1X2', 'Casa', 2.10, '16:00', 'alto', 'Tese T3'),
  ('T4', 4, 0, 1.00, 'Liga', 'Equipa G vs Equipa H', '1X2', 'Casa', 1.90, '18:00', 'médio', 'Tese T4');

insert into public.definicoes (chave, valor, publico) values
  ('interna_teste', '{"segredo":true}'::jsonb, false);

-- Contas de leitor e talões (não podem viajar na exportação de conteúdo).
insert into auth.users (id, email, raw_user_meta_data) values
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'leitor@exemplo.pt', '{"nome":"Leitor"}'::jsonb),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'leitor2@exemplo.pt', '{"nome":"Leitor 2"}'::jsonb);
insert into public.bets (user_id, tip_id, odd, valor) values
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'T1', 2.0, 10),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'T4', 1.9, 5);

-- ---------------------------------------------------------------------------
-- 1. Exportação (proprietário): conteúdo editorial, sem dados de leitores
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"email":"ocadernodeapostas@gmail.com"}', true);
set local role authenticated;

do $$
declare
  v jsonb;
  n integer;
begin
  v := public.admin_exportar_conteudo();
  insert into testes.ctx_04 (nome, valor) values ('export', v);

  perform testes.ok(v ->> 'formato' = 'o-caderno-conteudo', 'formato correto');
  perform testes.ok((v ->> 'versao')::int = 1, 'versão 1 do formato');
  perform testes.ok(v ->> 'exportado_por' = 'ocadernodeapostas@gmail.com', 'exportado_por preenchido');
  perform testes.ok(jsonb_array_length(v -> 'autores') = 4, 'exporta 4 autores (sem ids nem emails)');
  perform testes.ok(jsonb_array_length(v -> 'edicoes') = 4, 'exporta 4 edições (inclui lixeira)');
  perform testes.ok(jsonb_array_length(v -> 'definicoes') = 2, 'exporta só aviso_global e manutencao');

  select sum(jsonb_array_length(e -> 'tips'))::int into n
  from jsonb_array_elements(v -> 'edicoes') e;
  perform testes.ok(n = 4, 'exporta 4 palpites');
  perform testes.ok(
    exists (
      select 1
      from jsonb_array_elements(v -> 'edicoes') e
      cross join jsonb_array_elements(e -> 'tips') t
      where t ->> 'id' = 'T1' and t ->> 'modalidade' = 'Futebol'
    ),
    'exporta a modalidade dos palpites'
  );

  perform testes.ok(not (v ? 'profiles') and not (v ? 'bets'), 'sem secções de contas/talões');
  perform testes.ok(v::text not like '%leitor@exemplo.pt%', 'sem emails de leitores');
  perform testes.ok(v::text not like '%interna_teste%', 'sem definições internas/desconhecidas');
  perform testes.ok(v::text not like '%a@exemplo.pt%' and v::text not like '%b@exemplo.pt%', 'sem emails de equipa');
  perform testes.ok(v::text not like '%dddddddd%' and v::text not like '%eeeeeeee%', 'sem ids de contas');
  perform testes.ok(
    exists (
      select 1
      from jsonb_array_elements(v -> 'edicoes') e
      where (e ->> 'numero')::int = 3 and e ->> 'eliminado_em' is not null
    ),
    'edição na lixeira viaja com eliminado_em'
  );
  perform testes.ok(
    exists (
      select 1
      from jsonb_array_elements(v -> 'autores') a
      where a ->> 'slug' = 'livre' and not (a ? 'id') and not (a ? 'email')
    ),
    'autor exportado sem id/email'
  );
end $$;

reset role;

select testes.ok(
  exists (select 1 from public.auditoria where acao = 'conteudo.exportado' and entidade = 'conteudo'),
  'auditoria regista conteudo.exportado'
);

-- Recusa para quem não é proprietário.
select set_config('request.jwt.claims', '{"email":"a@exemplo.pt"}', true);
set local role authenticated;
select testes.erro($$select public.admin_exportar_conteudo()$$, '42501', 'tipster não exporta conteúdo');
select testes.erro($$select public.admin_importar_conteudo((select valor from testes.ctx_04 where nome = 'export'), 'atualizar')$$, '42501', 'tipster não importa conteúdo');
reset role;

select set_config('request.jwt.claims', '{}', true);
set local role anon;
select testes.erro($$select public.admin_exportar_conteudo()$$, '42501', 'anónimo não exporta conteúdo');
select testes.erro($$select public.admin_importar_conteudo((select valor from testes.ctx_04 where nome = 'export'), 'atualizar')$$, '42501', 'anónimo não importa conteúdo');
reset role;

-- ---------------------------------------------------------------------------
-- 2. "atualizar" sem diferenças: idempotente, sem versões novas
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"email":"ocadernodeapostas@gmail.com"}', true);
set local role authenticated;

do $$
declare
  r jsonb;
begin
  r := public.admin_importar_conteudo((select valor from testes.ctx_04 where nome = 'export'), 'atualizar');
  perform testes.ok(r ->> 'modo' = 'atualizar', 'resumo: modo atualizar');
  perform testes.ok((r -> 'autores' ->> 'criados')::int = 0 and (r -> 'autores' ->> 'atualizados')::int = 0
    and (r -> 'autores' ->> 'sem_alteracao')::int = 4 and (r -> 'autores' ->> 'removidos')::int = 0, 'resumo: autores iguais');
  perform testes.ok((r -> 'definicoes' ->> 'atualizadas')::int = 0 and (r -> 'definicoes' ->> 'sem_alteracao')::int = 2, 'resumo: definições iguais');
  perform testes.ok((r -> 'edicoes' ->> 'criadas')::int = 0 and (r -> 'edicoes' ->> 'atualizadas')::int = 0
    and (r -> 'edicoes' ->> 'sem_alteracao')::int = 4 and (r -> 'edicoes' ->> 'removidas')::int = 0, 'resumo: edições iguais');
  perform testes.ok((r -> 'palpites' ->> 'criados')::int = 0 and (r -> 'palpites' ->> 'atualizados')::int = 0
    and (r -> 'palpites' ->> 'sem_alteracao')::int = 4 and (r -> 'palpites' ->> 'removidos')::int = 0, 'resumo: palpites iguais');
  perform testes.ok((r ->> 'versoes_guardadas')::int = 0, 'sem diferenças não guarda versões');
end $$;

reset role;

select testes.ok((select count(*) from public.edicoes_versoes) = 0, 'nenhuma versão criada na importação idempotente');
select testes.ok(
  exists (select 1 from public.auditoria where acao = 'conteudo.importado' and entidade = 'conteudo'),
  'auditoria regista conteudo.importado'
);

-- ---------------------------------------------------------------------------
-- 3. "atualizar" com alterações: aplica, guarda versão "antes_importar"
-- ---------------------------------------------------------------------------
do $$
declare
  v jsonb;
  v_ed1 jsonb;
  v_ed2 jsonb;
  v_ed3 jsonb;
  v_ed4 jsonb;
  v_tips jsonb;
begin
  v := (select valor from testes.ctx_04 where nome = 'export');
  select x into v_ed1 from jsonb_array_elements(v -> 'edicoes') x where (x ->> 'numero')::int = 1;
  select x into v_ed2 from jsonb_array_elements(v -> 'edicoes') x where (x ->> 'numero')::int = 2;
  select x into v_ed3 from jsonb_array_elements(v -> 'edicoes') x where (x ->> 'numero')::int = 3;
  select x into v_ed4 from jsonb_array_elements(v -> 'edicoes') x where (x ->> 'numero')::int = 4;

  v_tips := (
    select jsonb_agg(
      case when t ->> 'id' = 'T1' then jsonb_set(t, '{tese}', to_jsonb('Tese T1 importada'::text)) else t end
      order by o
    )
    from jsonb_array_elements(v_ed1 -> 'tips') with ordinality as tt(t, o)
  );
  v_ed1 := jsonb_set(jsonb_set(v_ed1, '{manchete}', to_jsonb('Edição 1 importada'::text)), '{tips}', v_tips);
  v := jsonb_set(v, '{edicoes}', jsonb_build_array(v_ed1, v_ed2, v_ed3, v_ed4));
  insert into testes.ctx_04 (nome, valor) values ('modificado', v)
  on conflict (nome) do update set valor = excluded.valor;
end $$;

select set_config('request.jwt.claims', '{"email":"ocadernodeapostas@gmail.com"}', true);
set local role authenticated;

do $$
declare
  r jsonb;
  v_versoes jsonb;
begin
  r := public.admin_importar_conteudo((select valor from testes.ctx_04 where nome = 'modificado'), 'atualizar');
  perform testes.ok((r -> 'edicoes' ->> 'atualizadas')::int = 1 and (r -> 'edicoes' ->> 'sem_alteracao')::int = 3
    and (r -> 'edicoes' ->> 'criadas')::int = 0, 'resumo: 1 edição atualizada');
  perform testes.ok((r -> 'palpites' ->> 'atualizados')::int = 1 and (r -> 'palpites' ->> 'sem_alteracao')::int = 3, 'resumo: 1 palpite atualizado');
  perform testes.ok((r ->> 'versoes_guardadas')::int = 1, 'guardou 1 versão antes de importar');
  perform testes.ok((select manchete from public.editions where numero = 1) = 'Edição 1 importada', 'manchete importada aplicada');
  perform testes.ok((select tese from public.tips where id = 'T1') = 'Tese T1 importada', 'tese importada aplicada');
  perform testes.ok((select tese from public.tips where id = 'T2') = 'Tese T2', 'palpite não alterado mantém-se');
  perform testes.ok((select manchete from public.editions where numero = 2) = 'Edição 2 rascunho', 'outras edições intactas');
  v_versoes := public.admin_listar_versoes(1);
  perform testes.ok(jsonb_array_length(v_versoes) = 1, 'lista de versões da edição 1 tem 1 entrada');
  perform testes.ok(
    v_versoes -> 0 ->> 'motivo' = 'antes_importar'
      and v_versoes -> 0 ->> 'manchete' = 'Edição 1 original'
      and (v_versoes -> 0 ->> 'n_tips')::int = 2,
    'versão antes_importar guarda o estado anterior (edição + palpites)'
  );
end $$;

reset role;

select testes.ok(
  exists (
    select 1
    from public.edicoes_versoes v
    where v.edicao_numero = 1
      and v.motivo = 'antes_importar'
      and v.snapshot -> 'edicao' ->> 'manchete' = 'Edição 1 original'
      and v.snapshot ->> 'tips' like '%Tese T1 original%'
  ),
  'snapshot antes_importar contém os palpites anteriores'
);
select testes.ok((select count(*) from public.bets) = 2, 'talões de leitores intactos');
select testes.ok((select count(*) from auth.users) = 2, 'contas de leitores intactas');
select testes.ok(
  exists (select 1 from public.auditoria where acao = 'conteudo.importado' and entidade = 'conteudo' and dados_depois ->> 'modo' = 'atualizar'),
  'auditoria da importação guarda o modo e o resumo'
);

-- ---------------------------------------------------------------------------
-- 4. Ficheiros inválidos: recusados sem alterar nada
-- ---------------------------------------------------------------------------
do $$
declare
  v jsonb;
  v_ed1 jsonb;
  v_ed2 jsonb;
  v_ed3 jsonb;
  v_ed4 jsonb;
  v_tip1 jsonb;
  v_tips3 jsonb;
begin
  v := (select valor from testes.ctx_04 where nome = 'export');

  insert into testes.ctx_04 (nome, valor) values
    ('bad_formato', jsonb_set(v, '{formato}', to_jsonb('outro'::text)));

  insert into testes.ctx_04 (nome, valor) values
    ('bad_versao', jsonb_set(v, '{versao}', '2'::jsonb));

  insert into testes.ctx_04 (nome, valor) values
    ('dup_autor', jsonb_set(v, '{autores}', (v -> 'autores') || jsonb_build_array((v -> 'autores') -> 0)));

  insert into testes.ctx_04 (nome, valor) values
    ('sem_autores', jsonb_set(v, '{autores}', '[]'::jsonb));

  insert into testes.ctx_04 (nome, valor) values
    ('def_desconhecida', jsonb_set(v, '{definicoes}', jsonb_build_array(
      jsonb_build_object('chave', 'desconhecida', 'valor', '{}'::jsonb)
    )));

  -- Desativar o proprietário no ficheiro é proibido.
  insert into testes.ctx_04 (nome, valor) values (
    'desativar_proprietario',
    jsonb_set(v, '{autores}', (
      select jsonb_agg(
        case when a ->> 'slug' = 'redacao' then jsonb_set(a, '{ativo}', 'false'::jsonb) else a end
        order by o
      )
      from jsonb_array_elements(v -> 'autores') with ordinality as aa(a, o)
    ))
  );

  -- Estado inválido num palpite.
  select x into v_ed1 from jsonb_array_elements(v -> 'edicoes') x where (x ->> 'numero')::int = 1;
  select x into v_ed2 from jsonb_array_elements(v -> 'edicoes') x where (x ->> 'numero')::int = 2;
  select x into v_ed3 from jsonb_array_elements(v -> 'edicoes') x where (x ->> 'numero')::int = 3;
  select x into v_ed4 from jsonb_array_elements(v -> 'edicoes') x where (x ->> 'numero')::int = 4;

  insert into testes.ctx_04 (nome, valor) values (
    'estado_invalido',
    jsonb_set(v, '{edicoes}', jsonb_build_array(
      jsonb_set(v_ed1, '{tips}', (
        select jsonb_agg(
          case when t ->> 'id' = 'T1' then jsonb_set(t, '{estado}', to_jsonb('talvez'::text)) else t end
          order by o
        )
        from jsonb_array_elements(v_ed1 -> 'tips') with ordinality as tt(t, o)
      )),
      v_ed2, v_ed3, v_ed4
    ))
  );

  -- T1 (que na base pertence à edição 1) aparece na edição 2: conflito 23505.
  select t into v_tip1 from jsonb_array_elements(v_ed1 -> 'tips') t where t ->> 'id' = 'T1';
  v_ed2 := jsonb_set(v_ed2, '{tips}', jsonb_build_array(v_tip1));
  insert into testes.ctx_04 (nome, valor) values (
    'tip_outra_edicao',
    jsonb_set(v, '{edicoes}', jsonb_build_array(v_ed2, v_ed3, v_ed4))
  );
end $$;

select set_config('request.jwt.claims', '{"email":"ocadernodeapostas@gmail.com"}', true);
set local role authenticated;

select testes.erro($$select public.admin_importar_conteudo((select valor from testes.ctx_04 where nome = 'bad_formato'), 'atualizar')$$, '22023', 'formato errado recusado');
select testes.erro($$select public.admin_importar_conteudo((select valor from testes.ctx_04 where nome = 'bad_versao'), 'atualizar')$$, '22023', 'versão não suportada recusada');
select testes.erro($$select public.admin_importar_conteudo((select valor from testes.ctx_04 where nome = 'dup_autor'), 'atualizar')$$, '22023', 'autor duplicado recusado');
select testes.erro($$select public.admin_importar_conteudo((select valor from testes.ctx_04 where nome = 'sem_autores'), 'atualizar')$$, '22023', 'ficheiro sem autores recusado');
select testes.erro($$select public.admin_importar_conteudo((select valor from testes.ctx_04 where nome = 'def_desconhecida'), 'atualizar')$$, '22023', 'definição desconhecida recusada');
select testes.erro($$select public.admin_importar_conteudo((select valor from testes.ctx_04 where nome = 'desativar_proprietario'), 'atualizar')$$, '22023', 'desativar proprietário recusado');
select testes.erro($$select public.admin_importar_conteudo((select valor from testes.ctx_04 where nome = 'estado_invalido'), 'atualizar')$$, '22023', 'estado inválido recusado');
select testes.erro($$select public.admin_importar_conteudo((select valor from testes.ctx_04 where nome = 'tip_outra_edicao'), 'atualizar')$$, '23505', 'palpite de outra edição recusado');
select testes.erro($$select public.admin_importar_conteudo((select valor from testes.ctx_04 where nome = 'export'), 'apagar_tudo')$$, '22023', 'modo de importação inválido recusado');

reset role;

select testes.ok((select manchete from public.editions where numero = 1) = 'Edição 1 importada', 'após ficheiros inválidos, edição 1 mantém-se');
select testes.ok((select count(*) from public.editions) = 4, 'após ficheiros inválidos, 4 edições mantêm-se');
select testes.ok((select count(*) from public.autores) = 4, 'após ficheiros inválidos, 4 autores mantêm-se');
select testes.ok((select ativo from public.autores where slug = 'redacao'), 'redacao continua ativa');
select testes.ok((select count(*) from public.edicoes_versoes) = 1, 'nenhuma versão criada por importações recusadas');

-- ---------------------------------------------------------------------------
-- 5. "substituir" com talões: falha atómica, mesmo depois de já ter apagado
-- ---------------------------------------------------------------------------
-- Payload: mantém a edição 1 e cria um autor novo; remove as edições 2, 3 e 4
-- (a 4 tem um talão de leitor). As remoções começam na 2 e 3; ao chegar à 4
-- falha e tudo tem de voltar atrás (incluindo o autor novo e edições 2 e 3).
select set_config('request.jwt.claims', '{"email":"ocadernodeapostas@gmail.com"}', true);
set local role authenticated;

do $$
declare
  v jsonb;
  v_ed1 jsonb;
begin
  v := (select valor from testes.ctx_04 where nome = 'export');
  select x into v_ed1 from jsonb_array_elements(v -> 'edicoes') x where (x ->> 'numero')::int = 1;
  v := jsonb_set(v, '{autores}', jsonb_build_array(
    (select a from jsonb_array_elements(v -> 'autores') a where a ->> 'slug' = 'redacao'),
    (select a from jsonb_array_elements(v -> 'autores') a where a ->> 'slug' = 'tipster-a'),
    jsonb_build_object('slug', 'novo-autor', 'nome', 'Novo Autor', 'bio', '', 'ativo', true)
  ));
  v := jsonb_set(v, '{edicoes}', jsonb_build_array(v_ed1));
  insert into testes.ctx_04 (nome, valor) values ('substituir_com_talao', v)
  on conflict (nome) do update set valor = excluded.valor;
end $$;

select testes.erro($$select public.admin_importar_conteudo((select valor from testes.ctx_04 where nome = 'substituir_com_talao'), 'substituir')$$, '23503', 'substituir com talões em edição a remover é recusado');

reset role;

select testes.ok(not exists (select 1 from public.autores where slug = 'novo-autor'), 'rollback: autor novo não ficou criado');
select testes.ok((select count(*) from public.editions) = 4, 'rollback: as 4 edições continuam');
select testes.ok(exists (select 1 from public.editions where numero = 2), 'rollback: edição 2 restaurada');
select testes.ok(exists (select 1 from public.editions where numero = 3 and eliminado_em is not null), 'rollback: edição 3 continua na lixeira');
select testes.ok(exists (select 1 from public.editions where numero = 4), 'rollback: edição 4 continua');
select testes.ok(exists (select 1 from public.tips where id = 'T4'), 'rollback: palpite T4 continua');
select testes.ok((select count(*) from public.edicoes_versoes) = 1, 'rollback: nenhuma versão criada');
select testes.ok((select count(*) from public.auditoria where acao = 'conteudo.importado') = 2, 'rollback: importação falhada não fica na auditoria');

-- ---------------------------------------------------------------------------
-- 6. "substituir" válido: remove edições/autores ausentes, preserva acessos
-- ---------------------------------------------------------------------------
reset role;
delete from public.bets where tip_id = 'T4';

select set_config('request.jwt.claims', '{"email":"ocadernodeapostas@gmail.com"}', true);
set local role authenticated;

do $$
declare
  v jsonb;
  r jsonb;
begin
  -- Exportação fresca (já com a edição 1 importada) e filtrada para owners + edição 1.
  v := public.admin_exportar_conteudo();
  v := jsonb_set(v, '{autores}', (
    select jsonb_agg(a order by o)
    from jsonb_array_elements(v -> 'autores') with ordinality as aa(a, o)
    where a ->> 'slug' in ('redacao', 'tipster-a')
  ));
  v := jsonb_set(v, '{edicoes}', (
    select jsonb_agg(e order by o)
    from jsonb_array_elements(v -> 'edicoes') with ordinality as ee(e, o)
    where (e ->> 'numero')::int = 1
  ));
  v := jsonb_set(v, '{definicoes}', '[]'::jsonb);
  insert into testes.ctx_04 (nome, valor) values ('substituir_valido', v)
  on conflict (nome) do update set valor = excluded.valor;

  r := public.admin_importar_conteudo(v, 'substituir');
  perform testes.ok(r ->> 'modo' = 'substituir', 'resumo: modo substituir');
  perform testes.ok((r -> 'autores' ->> 'removidos')::int = 1, 'resumo: 1 autor removido (livre)');
  perform testes.ok((r -> 'autores' ->> 'preservados_com_acesso')::int = 1, 'resumo: 1 autor preservado por ter acesso (tipster-b)');
  perform testes.ok((r -> 'autores' ->> 'sem_alteracao')::int = 2, 'resumo: 2 autores iguais');
  perform testes.ok((r -> 'edicoes' ->> 'removidas')::int = 3, 'resumo: 3 edições removidas');
  perform testes.ok((r -> 'edicoes' ->> 'sem_alteracao')::int = 1, 'resumo: 1 edição igual');
  perform testes.ok((r -> 'palpites' ->> 'removidos')::int = 2 and (r -> 'palpites' ->> 'sem_alteracao')::int = 2, 'resumo: 2 palpites removidos, 2 iguais');
  perform testes.ok((r ->> 'versoes_guardadas')::int = 0, 'substituir sem alterações não guarda versões');
end $$;

reset role;

select testes.ok(
  (select array_agg(numero order by numero) from public.editions) = array[1],
  'só fica a edição 1'
);
select testes.ok(
  (select count(*) from public.tips) = 2,
  'só ficam os palpites T1 e T2'
);
select testes.ok(not exists (select 1 from public.autores where slug = 'livre'), 'autor sem acesso removido');
select testes.ok(exists (select 1 from public.autores where slug = 'tipster-b'), 'autor com acesso preservado');
select testes.ok(exists (select 1 from public.autores where slug = 'redacao'), 'proprietário preservado');
select testes.ok((select count(*) from public.admin_emails) = 3, 'emails de equipa intactos');
select testes.ok((select count(*) from public.bets) = 1, 'talão restante intacto');
select testes.ok(
  exists (select 1 from public.auditoria where acao = 'conteudo.importado' and dados_depois ->> 'modo' = 'substituir'),
  'auditoria regista importação em modo substituir'
);

-- Confirmar que o autor preservado (tipster-b) continua a entrar no /admin.
select set_config('request.jwt.claims', '{"email":"b@exemplo.pt"}', true);
set local role authenticated;
select testes.ok((public.eu_autor() ->> 'slug') = 'tipster-b', 'tipster-b preservado continua a entrar');
reset role;

rollback;
