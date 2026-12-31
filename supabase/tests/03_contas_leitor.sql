-- Testes SQL: Fase 2b — contas de leitor, perfis, talões e apagar conta (RGPD).
-- Inclui as regras das migrações 7 e 8: talões só em palpites de edições já visíveis,
-- pendentes e com data de hoje ou futura em Europe/Lisbon
-- (uma edição publicada mas agendada para o futuro não aceita talões).

\set ON_ERROR_STOP on
begin;

-- ---------------------------------------------------------------------------
-- Fixtures: autores, edições em todos os estados, contas de leitores
-- ---------------------------------------------------------------------------
insert into public.autores (slug, nome, bio) values
  ('autor-a', 'Autor A', 'Bio A');

insert into public.editions (numero, autor_id, data, hora, manchete, intro, nota, publicado, publicado_em) values
  (1, (select id from public.autores where slug = 'autor-a'), (now() at time zone 'Europe/Lisbon')::date, '10:00', 'Pública', 'Intro', '', true, now() - interval '1 day'),
  (2, (select id from public.autores where slug = 'autor-a'), (now() at time zone 'Europe/Lisbon')::date, '10:00', 'Rascunho', 'Intro', '', false, null),
  (3, (select id from public.autores where slug = 'autor-a'), (now() at time zone 'Europe/Lisbon')::date, '10:00', 'Agendada', 'Intro', '', true, now() + interval '2 days'),
  (4, (select id from public.autores where slug = 'autor-a'), (now() at time zone 'Europe/Lisbon')::date, '10:00', 'Na lixeira', 'Intro', '', true, now() - interval '1 day'),
  (5, (select id from public.autores where slug = 'autor-a'), (now() at time zone 'Europe/Lisbon')::date - 1, '10:00', 'Edição de ontem', 'Intro', '', true, now() - interval '2 days');
update public.editions set eliminado_em = now() where numero = 4;

insert into public.tips (id, edicao, ordem, unidades, competicao, evento, mercado, selecao, odd_ref, hora_ref, risco, tese) values
  ('L1', 1, 0, 1, 'Liga', 'Casa vs Fora', '1X2', 'Casa', 2.0, '12:00', 'médio', 'Tese pública'),
  ('L5', 1, 1, 1, 'Liga', 'Equipa I vs Equipa J', '1X2', 'Casa', 2.0, '12:00', 'médio', 'Tese pública 2'),
  ('L2', 2, 0, 1, 'Liga', 'Equipa C vs Equipa D', '1X2', 'Casa', 2.0, '12:00', 'médio', 'Tese rascunho'),
  ('L3', 3, 0, 1, 'Liga', 'Equipa E vs Equipa F', '1X2', 'Casa', 2.0, '12:00', 'médio', 'Tese agendada'),
  ('L4', 4, 0, 1, 'Liga', 'Equipa G vs Equipa H', '1X2', 'Casa', 2.0, '12:00', 'médio', 'Tese lixeira'),
  ('L6', 5, 0, 1, 'Liga', 'Equipa K vs Equipa L', '1X2', 'Casa', 2.0, '12:00', 'médio', 'Tese de ontem');

-- Duas leitoras e um leitor; nome de 90 caracteres é truncado a 80 pelo gatilho.
insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'ana@exemplo.pt',
   jsonb_build_object('nome', repeat('A', 90))),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'bruno@exemplo.pt', '{"nome":"Bruno"}'::jsonb),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'carla@exemplo.pt', '{"nome":"Carla"}'::jsonb);

-- ---------------------------------------------------------------------------
-- 1. Gatilho de perfil: criado automaticamente, nome truncado a 80
-- ---------------------------------------------------------------------------
do $$
declare
  v_nome text;
begin
  perform testes.ok((select count(*) from public.profiles) = 3, 'cada conta nova ganha perfil');
  select nome into v_nome from public.profiles where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  perform testes.ok(length(v_nome) = 80, 'nome do perfil truncado a 80 caracteres');
  perform testes.ok((select banca_inicial from public.profiles where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') = 200, 'banca inicial por omissão é 200');
  perform testes.ok((select nome from public.profiles where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') = 'Bruno', 'nome do perfil vem dos metadados');
end $$;

-- ---------------------------------------------------------------------------
-- 2. Anónimo: sem perfis, sem talões, sem apagar contas
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{}', true);
set local role anon;

select testes.erro($$select count(*) from public.profiles$$, '42501', 'anónimo não tem acesso a perfis');
select testes.erro($$select count(*) from public.bets$$, '42501', 'anónimo não tem acesso a talões');
select testes.erro($$select count(*) from public.v_apostas_resumo$$, '42501', 'anónimo não tem acesso ao resumo de apostas');
select testes.ok(public.contas_ativas(), 'anónimo consulta contas_ativas');
select testes.erro($$
  insert into public.bets (user_id, tip_id, odd, valor)
  values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'L1', 2.0, 10)
$$, '42501', 'anónimo não cria talões');
select testes.erro($$select public.apagar_conta()$$, '42501', 'anónimo não apaga contas');

reset role;

-- ---------------------------------------------------------------------------
-- 3. Ana: gere apenas o seu perfil e os seus talões
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","email":"ana@exemplo.pt"}', true);
set local role authenticated;

select testes.ok((select count(*) from public.profiles) = 1, 'Ana só vê o seu perfil');
select testes.ok((select nome from public.profiles where id = auth.uid()) = repeat('A', 80), 'Ana vê o seu nome');
select testes.ok(public.eu_autor() is null, 'leitora não é autora/admin');
select testes.ok(not public.e_proprietario(), 'leitora não é proprietária');
select testes.erro($$select public.admin_exportar_conteudo()$$, '42501', 'leitora não exporta conteúdo');
select testes.erro($$select public.admin_painel_estado()$$, '42501', 'leitora não acede ao painel');

-- Perfil: só nome e banca_inicial; nunca outro perfil.
do $$
declare n integer;
begin
  update public.profiles set nome = 'Ana Maria', banca_inicial = 500 where id = auth.uid();
  get diagnostics n = row_count;
  perform testes.ok(n = 1, 'Ana atualiza o seu nome e banca');
  perform testes.ok((select nome from public.profiles where id = auth.uid()) = 'Ana Maria', 'nome atualizado');
  perform testes.ok((select banca_inicial from public.profiles where id = auth.uid()) = 500, 'banca atualizada');

  update public.profiles set nome = 'Intrusa' where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  get diagnostics n = row_count;
  perform testes.ok(n = 0, 'Ana não altera o perfil de Bruno (RLS)');
end $$;

select testes.erro($$update public.profiles set moeda = 'USD' where id = auth.uid()$$, '42501', 'Ana não altera campos do sistema (moeda)');
select testes.erro($$update public.profiles set banca_inicial = 0 where id = auth.uid()$$, '23514', 'banca inicial tem de ser positiva');
select testes.erro($q$
  insert into public.profiles (id, nome) values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Sem conta')
$q$, '42501', 'não se cria perfis diretamente');

-- Talões: só em palpites públicos e já visíveis.
select testes.erro($$
  insert into public.bets (user_id, tip_id, odd, valor) values (auth.uid(), 'L2', 2.0, 10)
$$, '42501', 'talão em rascunho é recusado');
select testes.erro($$
  insert into public.bets (user_id, tip_id, odd, valor) values (auth.uid(), 'L3', 2.0, 10)
$$, '42501', 'talão em edição agendada é recusado');
select testes.erro($$
  insert into public.bets (user_id, tip_id, odd, valor) values (auth.uid(), 'L4', 2.0, 10)
$$, '42501', 'talão em edição na lixeira é recusado');
select testes.ok(not public.palpite_publico('L6'), 'palpite de edição de ontem não aceita talão');
select testes.erro($$
  insert into public.bets (user_id, tip_id, odd, valor) values (auth.uid(), 'L6', 2.0, 10)
$$, '42501', 'talão em edição de ontem é recusado');
select testes.erro($$
  insert into public.bets (user_id, tip_id, odd, valor) values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'L1', 2.0, 10)
$$, '42501', 'Ana não cria talão em nome de Bruno');
select testes.erro($$
  insert into public.bets (user_id, tip_id, odd, valor) values (auth.uid(), 'NAO-EXISTE', 2.0, 10)
$$, '42501', 'talão em palpite inexistente é recusado');

insert into public.bets (tip_id, odd, valor) values ('L1', 2.0, 10);
select testes.ok((select count(*) from public.bets where user_id = auth.uid()) = 1, 'Ana criou um talão em palpite público');

-- Resumo (pendente): retorno = valor * odd; lucro ainda nulo.
select testes.ok(
  (select lucro is null and retorno = 20 from public.v_apostas_resumo where user_id = auth.uid() and tip_id = 'L1'),
  'resumo pendente: retorno 20 e lucro nulo'
);

-- Ana altera o talão enquanto o palpite está pendente.
do $$
declare n integer;
begin
  update public.bets set valor = 20 where user_id = auth.uid() and tip_id = 'L1';
  get diagnostics n = row_count;
  perform testes.ok(n = 1, 'Ana altera o seu talão');
  perform testes.ok(
    (select valor = 20 and lucro is null and retorno = 40 from public.v_apostas_resumo where user_id = auth.uid() and tip_id = 'L1'),
    'resumo pendente atualiza após alteração do talão'
  );
end $$;

-- PATCH/DELETE de talões alheios fica bloqueado pela RLS.
reset role;
update public.tips set estado = 'ganha' where id = 'L1';
set local role authenticated;

select testes.ok(
  (select lucro = 20 and retorno = 40 and liquidada from public.v_apostas_resumo where user_id = auth.uid() and tip_id = 'L1'),
  'resumo ganha: lucro 20 e retorno 40'
);
select testes.ok(not public.palpite_publico('L1'), 'palpite liquidado não aceita novos talões');
select testes.erro($$
  insert into public.bets (user_id, tip_id, odd, valor) values (auth.uid(), 'L1', 2.0, 10)
$$, '42501', 'talão em palpite liquidado é recusado');
do $$
declare n integer;
begin
  update public.bets set valor = 30 where user_id = auth.uid() and tip_id = 'L1';
  get diagnostics n = row_count;
  perform testes.ok(n = 0, 'Ana não altera o talão depois da liquidação');
end $$;

-- ---------------------------------------------------------------------------
-- 4. Bruno: não vê nem mexe nos talões de Ana
-- ---------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","email":"bruno@exemplo.pt"}', true);
set local role authenticated;

select testes.ok((select count(*) from public.bets) = 0, 'Bruno não vê os talões de Ana');
select testes.ok((select count(*) from public.v_apostas_resumo) = 0, 'Bruno não vê o resumo de Ana');

do $$
declare n integer;
begin
  update public.bets set valor = 999 where tip_id = 'L1';
  get diagnostics n = row_count;
  perform testes.ok(n = 0, 'Bruno não altera o talão de Ana');
  delete from public.bets where tip_id = 'L1';
  get diagnostics n = row_count;
  perform testes.ok(n = 0, 'Bruno não apaga o talão de Ana');
  update public.profiles set nome = 'Hack' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  get diagnostics n = row_count;
  perform testes.ok(n = 0, 'Bruno não altera o perfil de Ana');
end $$;

insert into public.bets (tip_id, odd, valor) values ('L5', 2.0, 5);
select testes.ok((select count(*) from public.bets) = 1, 'Bruno só vê o seu talão');
do $$
declare n integer;
begin
  delete from public.bets where user_id = auth.uid();
  get diagnostics n = row_count;
  perform testes.ok(n = 1, 'Bruno apaga o seu próprio talão');
end $$;

-- Sessão autenticada sem `sub` (não deve acontecer em produção, mas é defesa).
reset role;
select set_config('request.jwt.claims', '{"email":"sem-sub@exemplo.pt"}', true);
set local role authenticated;
select testes.ok(auth.uid() is null, 'sem sub não há auth.uid()');
select testes.erro($$select public.apagar_conta()$$, '28000', 'apagar_conta exige sessão com uid');
reset role;

-- ---------------------------------------------------------------------------
-- 5. Apagar a própria conta (RGPD): perfil, talões e auth.users
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","email":"carla@exemplo.pt"}', true);
set local role authenticated;

insert into public.bets (tip_id, odd, valor) values ('L5', 2.0, 7);
select testes.ok((select count(*) from public.bets) = 1, 'Carla criou um talão');
select testes.ok(public.apagar_conta(), 'Carla apaga a própria conta');
select testes.ok((select count(*) from public.profiles) = 0, 'perfil de Carla apagado');
select testes.ok((select count(*) from public.bets) = 0, 'talões de Carla apagados');

reset role;

select testes.ok(not exists (select 1 from auth.users where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'), 'utilizador de autenticação de Carla apagado');
select testes.ok(not exists (select 1 from public.profiles where id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'), 'perfil de Carla não existe');
select testes.ok(not exists (select 1 from public.bets where user_id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'), 'talões de Carla não existem');
select testes.ok((select count(*) from auth.users) = 2, 'as outras contas ficam intactas');
select testes.ok((select count(*) from public.profiles) = 2, 'os outros perfis ficam intactos');
select testes.ok(exists (select 1 from public.bets where user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and tip_id = 'L1'), 'talão de Ana fica intacto');
select testes.ok((select nome from public.profiles where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') = 'Bruno', 'perfil de Bruno fica intacto');

rollback;
