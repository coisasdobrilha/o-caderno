-- Testes SQL: migração 11 — catálogo de competições e nome histórico nos palpites.

\set ON_ERROR_STOP on
begin;

insert into public.competicoes (id, modalidade, nome, aliases, ativo, ordem)
values ('futebol-liga-teste', 'Futebol', 'Liga Teste', array['Liga Antiga'], true, 1);

insert into public.editions (numero, autor_id, data, hora, manchete, intro)
values (
  9002,
  (select id from public.autores where slug = 'redacao'),
  current_date,
  '10:00',
  'Edição de teste de competições',
  'Intro de teste'
);

insert into public.tips (
  id, edicao, ordem, unidades, modalidade, competicao_id, competicao, evento, mercado,
  selecao, odd_ref, hora_ref, risco, tese
) values (
  'CP1', 9002, 0, 1, 'Futebol', 'futebol-liga-teste', 'Liga Teste', 'Casa – Fora', '1X2',
  'Casa', 2.00, '12:00', 'médio', 'Tese de teste'
);

-- Renomear o catálogo não altera o nome histórico do palpite.
update public.competicoes set nome = 'Liga Renomeada' where id = 'futebol-liga-teste';

select testes.ok(
  (select competicao from public.tips where id = 'CP1') = 'Liga Teste',
  'renomear competição preserva o nome histórico do palpite'
);

select testes.ok(
  (select c.nome from public.tips t join public.competicoes c on c.id = t.competicao_id where t.id = 'CP1') = 'Liga Renomeada',
  'competicao_id liga ao nome atual do catálogo'
);

-- A gravação atómica guarda competicao_id e o snapshot histórico.
select set_config('request.jwt.claims', jsonb_build_object('email', 'ocadernodeapostas@gmail.com')::text, true);
set local role authenticated;

do $$
declare
  v_tok timestamptz := (select atualizado_em from public.editions where numero = 9002);
  v_tip jsonb := jsonb_build_object(
    'id', 'CP1', 'destaque', false, 'unidades', 1,
    'modalidade', 'Futebol',
    'competicao_id', 'futebol-liga-teste',
    'competicao', 'Liga Teste',
    'evento', 'Casa – Fora', 'mercado', '1X2', 'selecao', 'Casa',
    'odd_ref', 2.0, 'hora_ref', '12:00', 'risco', 'médio',
    'tese', 'Tese atualizada', 'estado', 'pendente', 'nota_estado', ''
  );
  v_dados jsonb := jsonb_build_object(
    'numero', 9002,
    'autor_id', (select id from public.autores where slug = 'redacao'),
    'data', to_char((now() at time zone 'Europe/Lisbon')::date, 'YYYY-MM-DD'),
    'hora', '10:00',
    'manchete', 'Edição de teste de competições',
    'intro', 'Intro de teste', 'nota', '',
    'publicado', false, 'publicado_em', null,
    'tips', jsonb_build_array(v_tip)
  );
  v_tip_errado jsonb := jsonb_set(v_tip, '{competicao_id}', to_jsonb('nao-existe'::text));
  v_dados_errado jsonb := jsonb_set(v_dados, '{tips}', jsonb_build_array(v_tip_errado));
begin
  perform public.admin_guardar_edicao(v_dados, 'guardar', v_tok);
  perform testes.ok(
    (select competicao = 'Liga Teste' and competicao_id = 'futebol-liga-teste'
       and tese = 'Tese atualizada'
     from public.tips where id = 'CP1'),
    'gravação atómica preserva snapshot histórico e competicao_id'
  );

  begin
    perform public.admin_guardar_edicao(v_dados_errado, 'guardar', (select atualizado_em from public.editions where numero = 9002));
    raise exception 'FALHOU: competição desconhecida devia ser recusada';
  exception when sqlstate '22023' then
    null;
  end;
end $$;

select set_config('request.jwt.claims', '{}', true);
select testes.erro(
  $$select public.admin_guardar_competicao(null, 'Futebol', 'Sem Permissão', '{}', true, 0)$$,
  '42501',
  'sessão sem proprietário não altera o catálogo de competições'
);

reset role;
rollback;
