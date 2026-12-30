-- Testes SQL/RLS: papéis, capacidades, RLS por autor, numeração.
-- Executar com psql -v ON_ERROR_STOP=1 depois de 00_bootstrap.sql e das migrações 1-8.
-- Cada ficheiro corre numa transação e termina em ROLLBACK (não deixa dados).

\set ON_ERROR_STOP on
begin;

-- ---------------------------------------------------------------------------
-- 1. Proprietário inicial, gestão de autores e proteções
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"email":"ocadernodeapostas@gmail.com"}', true);
set local role authenticated;

select testes.ok(public.e_proprietario(), 'proprietário inicial é reconhecido');
select testes.ok(public.sou_admin(), 'sou_admin verdadeiro para proprietário');
select testes.ok(public.pode('admin.total'), 'proprietário tem admin.total');
select testes.ok(public.pode('plataforma.conteudo'), 'proprietário tem plataforma.conteudo');
select testes.ok(public.multi_autor_ativo(), 'multi_autor_ativo');
select testes.ok(public.agendamento_ativo(), 'agendamento_ativo');
select testes.ok(public.plataforma_ativa(), 'plataforma_ativa');
select testes.ok(public.plataforma_conteudo_ativa(), 'plataforma_conteudo_ativa');
select testes.ok(public.contas_ativas(), 'contas_ativas');
select testes.ok(public.guardar_edicao_atomica_ativa(), 'guardar_edicao_atomica_ativa');
select testes.ok((public.eu_autor() ->> 'papel') = 'proprietario', 'eu_autor devolve papel proprietario');
select testes.ok(jsonb_array_length(public.eu_autor() -> 'capacidades') >= 5, 'eu_autor inclui capacidades');

select testes.ok((public.admin_criar_autor('Tipster A', 'tipster-a', 'a@exemplo.pt', 'Bio A') ->> 'slug') = 'tipster-a', 'criar tipster A');
select testes.ok((public.admin_criar_autor('Tipster B', 'tipster-b', 'b@exemplo.pt', 'Bio B') ->> 'slug') = 'tipster-b', 'criar tipster B');
select testes.erro($$select public.admin_criar_autor('Outro', 'tipster-a', 'outro@exemplo.pt', '')$$, '23505', 'slug duplicado recusado');
select testes.erro($$select public.admin_criar_autor('Outro', 'outro', 'a@exemplo.pt', '')$$, '23505', 'email duplicado recusado');
select testes.erro($$select public.admin_criar_autor('Outro', 'slug inválido', 'outro@exemplo.pt', '')$$, '22023', 'slug inválido recusado');

select testes.erro($$
  select public.admin_atualizar_autor(
    (select id from public.autores where slug = 'redacao'),
    'Redação', 'redacao', 'ocadernodeapostas@gmail.com', '', false
  )
$$, '22023', 'proprietário não pode ser desativado');
select testes.erro($$
  select public.admin_definir_papel((select id from public.autores where slug = 'redacao'), 'tipster')
$$, '22023', 'último proprietário ativo não pode ser despromovido');

reset role;

-- ---------------------------------------------------------------------------
-- 2. Fixtures: edições em vários estados e palpites
-- ---------------------------------------------------------------------------
insert into public.editions (numero, autor_id, data, hora, manchete, intro, nota, publicado, publicado_em) values
  (1, (select id from public.autores where slug = 'tipster-a'), current_date, '10:00', 'Edição pública', 'Intro', '', true, now() - interval '1 day'),
  (2, (select id from public.autores where slug = 'tipster-b'), current_date, '10:00', 'Rascunho B', 'Intro', '', false, null),
  (3, (select id from public.autores where slug = 'tipster-b'), current_date, '10:00', 'Agendada B', 'Intro', '', true, now() + interval '2 days'),
  (4, (select id from public.autores where slug = 'tipster-a'), current_date, '10:00', 'Lixeira A', 'Intro', '', true, now() - interval '1 day'),
  (5, (select id from public.autores where slug = 'tipster-a'), current_date, '10:00', 'Rascunho A', 'Intro', '', false, null);
update public.editions set eliminado_em = now() where numero = 4;

insert into public.tips (id, edicao, ordem, unidades, competicao, evento, mercado, selecao, odd_ref, hora_ref, risco, tese) values
  ('T1', 1, 0, 1, 'Liga', 'Casa vs Fora', '1X2', 'Casa', 2.0, '12:00', 'médio', 'Tese 1'),
  ('T2', 2, 0, 1, 'Liga', 'Casa vs Fora', '1X2', 'Casa', 2.0, '12:00', 'médio', 'Tese 2'),
  ('T3', 3, 0, 1, 'Liga', 'Casa vs Fora', '1X2', 'Casa', 2.0, '12:00', 'médio', 'Tese 3'),
  ('T4', 4, 0, 1, 'Liga', 'Casa vs Fora', '1X2', 'Casa', 2.0, '12:00', 'médio', 'Tese 4'),
  ('T5', 5, 0, 1, 'Liga', 'Casa vs Fora', '1X2', 'Casa', 2.0, '12:00', 'médio', 'Tese 5');

-- ---------------------------------------------------------------------------
-- 3. Anónimo: só conteúdo público; sem RPCs de administração
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{}', true);
set local role anon;

select testes.ok((select array_agg(numero order by numero) from public.editions) = array[1], 'anónimo só vê a edição publicada e devida');
select testes.ok((select array_agg(id order by id) from public.tips) = array['T1'], 'anónimo só vê palpites da edição pública');
select testes.ok((select count(*) from public.autores) = 3, 'anónimo lê autores públicos');
select testes.ok((select count(*) from public.definicoes) = 2, 'anónimo só vê as definições públicas');
select testes.ok(not public.e_proprietario(), 'anónimo não é proprietário');
select testes.ok(public.contas_ativas(), 'anónimo consulta contas_ativas');
select testes.erro($$select count(*) from public.admin_emails$$, '42501', 'anónimo não lê admin_emails');
select testes.erro($$select public.admin_listar_autores()$$, '42501', 'anónimo sem admin_listar_autores');
select testes.erro($$select public.proximo_numero_edicao()$$, '42501', 'anónimo sem numeração de edições');
select testes.erro($$
  insert into public.tips (id, edicao, unidades, competicao, evento, mercado, selecao, odd_ref, hora_ref, risco, tese)
  values ('HACK', 1, 1, 'x', 'Casa vs Fora', 'x', 'x', 2, '12:00', 'baixo', 'x')
$$, '42501', 'anónimo não insere palpites');

reset role;

-- ---------------------------------------------------------------------------
-- 4. Tipster A: só as suas edições (e públicas); não gere autores/plataforma
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"email":"a@exemplo.pt"}', true);
set local role authenticated;

select testes.ok((public.eu_autor() ->> 'slug') = 'tipster-a', 'eu_autor devolve Tipster A');
select testes.ok((public.eu_autor() ->> 'papel') = 'tipster', 'Tipster A tem papel tipster');
select testes.ok(not public.e_proprietario(), 'Tipster A não é proprietário');
select testes.ok(not public.sou_admin(), 'sou_admin falso para Tipster A');
select testes.ok(public.pode('edicoes.proprias'), 'Tipster A tem edicoes.proprias');
select testes.ok(not public.pode('admin.total'), 'Tipster A não tem admin.total');
select testes.ok(public.autor_atual_id() = (select id from public.autores where slug = 'tipster-a'), 'autor_atual_id devolve A');
select testes.ok((select array_agg(numero order by numero) from public.editions) = array[1, 5], 'A vê a pública e o seu rascunho; não vê B nem lixeira');
select testes.ok((select count(*) from public.tips) = 2, 'A vê apenas palpites das edições visíveis');

select testes.erro($$select public.admin_listar_autores()$$, '42501', 'tipster não lista autores');
select testes.erro($$select public.admin_painel_estado()$$, '42501', 'tipster não acede ao painel');
select testes.erro($$select count(*) from public.auditoria$$, '42501', 'tipster não lê auditoria diretamente');
select testes.erro($$select count(*) from public.edicoes_versoes$$, '42501', 'tipster não lê versões diretamente');
select testes.erro($$insert into public.autores (slug, nome) values ('hack', 'Hack')$$, '42501', 'autores só via RPC do proprietário');

do $$
declare n integer;
begin
  update public.editions set manchete = 'Hack' where numero = 2;
  get diagnostics n = row_count;
  perform testes.ok(n = 0, 'A não altera edição de B (RLS)');
  update public.tips set tese = 'Hack' where id = 'T2';
  get diagnostics n = row_count;
  perform testes.ok(n = 0, 'A não altera palpite de B (RLS)');
  delete from public.editions where numero = 4;
  get diagnostics n = row_count;
  perform testes.ok(n = 0, 'A não apaga edição na lixeira (RLS)');
  update public.editions set manchete = 'Rascunho A editado' where numero = 5;
  get diagnostics n = row_count;
  perform testes.ok(n = 1, 'A altera a sua própria edição');
end $$;

select testes.ok((select manchete from public.editions where numero = 5) = 'Rascunho A editado', 'alteração de A ficou visível');
select testes.erro($$
  insert into public.editions (numero, autor_id, data, hora, manchete, intro)
  values (6, (select id from public.autores where slug = 'tipster-b'), current_date, '10:00', 'Hack', 'x')
$$, '42501', 'A não cria edição com autor B');
select testes.erro($$
  insert into public.tips (id, edicao, unidades, competicao, evento, mercado, selecao, odd_ref, hora_ref, risco, tese)
  values ('HACK2', 2, 1, 'x', 'Casa vs Fora', 'x', 'x', 2, '12:00', 'baixo', 'x')
$$, '42501', 'A não cria palpite em edição de B');
insert into public.tips (id, edicao, unidades, competicao, evento, mercado, selecao, odd_ref, hora_ref, risco, tese)
values ('TA1', 5, 1, 'Liga', 'Casa X vs Fora Y', '1X2', 'Casa', 2, '12:00', 'baixo', 'Tese A1');
select testes.ok((select count(*) from public.tips) = 3, 'A criou um palpite na sua edição');
select testes.erro($$
  insert into public.tips (id, edicao, unidades, competicao, evento, mercado, selecao, odd_ref, hora_ref, risco, tese)
  values ('T4B', 4, 1, 'Liga', 'Casa X vs Fora Y', '1X2', 'Casa', 2, '12:00', 'baixo', 'Tese')
$$, '42501', 'A não cria palpite numa edição na lixeira');

reset role;

-- ---------------------------------------------------------------------------
-- 5. Tipster B: vê as suas (rascunho/agendada) e as públicas, não as de A
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"email":"b@exemplo.pt"}', true);
set local role authenticated;

select testes.ok((public.eu_autor() ->> 'slug') = 'tipster-b', 'eu_autor devolve Tipster B');
select testes.ok((select array_agg(numero order by numero) from public.editions) = array[1, 2, 3], 'B vê públicas (1) e as suas (2, 3); não vê A nem lixeira');
select testes.ok((select count(*) from public.tips) = 3, 'B vê apenas palpites das edições visíveis');
select testes.ok(not public.e_proprietario(), 'Tipster B não é proprietário');

reset role;

-- ---------------------------------------------------------------------------
-- 6. Proprietário: vê e gere tudo (incluindo lixeira e edições de outros)
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"email":"ocadernodeapostas@gmail.com"}', true);
set local role authenticated;

select testes.ok((select count(*) from public.editions) = 5, 'proprietário vê todas as edições incluindo a lixeira');
select testes.ok((select count(*) from public.tips) = 6, 'proprietário vê todos os palpites');
select testes.ok((select count(*) from public.admin_listar_autores()) = 3, 'proprietário lista os três autores');
select testes.ok((select count(*) from public.definicoes) = 2, 'proprietário vê as definições públicas (RLS de leitura pública)');

do $$
declare n integer;
begin
  update public.editions set manchete = 'Rascunho B editado' where numero = 2;
  get diagnostics n = row_count;
  perform testes.ok(n = 1, 'proprietário altera edição de outro autor');
  update public.tips set tese = 'Tese 2 editada' where id = 'T2';
  get diagnostics n = row_count;
  perform testes.ok(n = 1, 'proprietário altera palpite de outro autor');
  update public.editions set manchete = 'Rascunho A editado' where numero = 5;
  get diagnostics n = row_count;
  perform testes.ok(n = 1, 'proprietário altera edição de A');
end $$;

reset role;

-- ---------------------------------------------------------------------------
-- 7. Tipster desativado perde acesso; reativado recupera
-- ---------------------------------------------------------------------------
update public.autores set ativo = false where slug = 'tipster-b';

select set_config('request.jwt.claims', '{"email":"b@exemplo.pt"}', true);
set local role authenticated;

select testes.ok(public.eu_autor() is null, 'tipster desativado não tem eu_autor');
select testes.ok(public.autor_atual_id() is null, 'tipster desativado não tem autor_atual_id');
select testes.ok(not public.e_proprietario(), 'tipster desativado não é proprietário');
select testes.ok((select array_agg(numero order by numero) from public.editions) = array[1], 'tipster desativado só vê a edição pública');
select testes.ok((select count(*) from public.tips) = 1, 'tipster desativado só vê palpites públicos');

do $$
declare n integer;
begin
  update public.editions set manchete = 'Hack desativado' where numero = 2;
  get diagnostics n = row_count;
  perform testes.ok(n = 0, 'tipster desativado não altera a sua edição');
end $$;
select testes.erro($$
  insert into public.editions (numero, autor_id, data, hora, manchete, intro)
  values (7, (select id from public.autores where slug = 'tipster-b'), current_date, '10:00', 'Hack', 'x')
$$, '42501', 'tipster desativado não cria edições');

reset role;

update public.autores set ativo = true where slug = 'tipster-b';

select set_config('request.jwt.claims', '{"email":"b@exemplo.pt"}', true);
set local role authenticated;
select testes.ok((select count(*) from public.editions) = 3, 'tipster reativado volta a ver as suas edições');
select testes.ok(public.eu_autor() ->> 'slug' = 'tipster-b', 'tipster reativado recupera eu_autor');
reset role;

-- ---------------------------------------------------------------------------
-- 8. Numeração global: sem colisões, sincronizada com o máximo existente
-- ---------------------------------------------------------------------------
insert into public.tips (id, edicao, unidades, competicao, evento, mercado, selecao, odd_ref, hora_ref, risco, tese)
values ('999', 5, 1, 'Liga', 'Casa X vs Fora Y', '1X2', 'Casa', 2, '12:00', 'baixo', 'Tese limite');

select set_config('request.jwt.claims', '{"email":"a@exemplo.pt"}', true);
set local role authenticated;

do $$
declare
  n1 integer;
  n2 integer;
  i1 text;
  i2 text;
begin
  n1 := public.proximo_numero_edicao();
  n2 := public.proximo_numero_edicao();
  perform testes.ok(n1 > 5, 'próximo número de edição fica acima do máximo existente (obtido ' || n1 || ')');
  perform testes.ok(n2 = n1 + 1, 'números de edição consecutivos');
  i1 := public.proximo_id_palpite();
  i2 := public.proximo_id_palpite();
  perform testes.ok(i1 ~ '^[0-9]+$' and i1::int > 999, 'próximo ID de palpite fica acima de 999 (obtido ' || coalesce(i1, 'null') || ')');
  perform testes.ok(i2::int = i1::int + 1, 'IDs de palpite consecutivos (obtidos ' || coalesce(i1, 'null') || ' e ' || coalesce(i2, 'null') || ')');
end $$;

reset role;

-- Utilizador autenticado sem autor ativo (por exemplo, leitor) não numera.
select set_config('request.jwt.claims', '{"email":"leitor@exemplo.pt","sub":"11111111-1111-4111-8111-111111111111"}', true);
set local role authenticated;
select testes.erro($$select public.proximo_numero_edicao()$$, '42501', 'leitor não obtém número de edição');
select testes.erro($$select public.proximo_id_palpite()$$, '42501', 'leitor não obtém ID de palpite');
reset role;

rollback;
