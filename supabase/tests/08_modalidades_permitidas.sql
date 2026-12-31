-- Testes SQL: migração 12 — apenas Futebol, NBA, Hóquei no gelo e Ténis.

\set ON_ERROR_STOP on
begin;

select testes.ok(
  (select count(*) from public.competicoes) = 58,
  'catálogo fica com as 58 competições das quatro modalidades'
);

select testes.ok(
  (select count(*) from public.competicoes where modalidade not in ('Futebol', 'NBA', 'Hóquei no gelo', 'Ténis')) = 0,
  'não restam competições de modalidades removidas'
);

select testes.ok(
  (select count(*) from public.competicoes where modalidade = 'Futebol') = 25
  and (select count(*) from public.competicoes where modalidade = 'NBA') = 10
  and (select count(*) from public.competicoes where modalidade = 'Hóquei no gelo') = 10
  and (select count(*) from public.competicoes where modalidade = 'Ténis') = 13,
  'competições das quatro modalidades mantêm-se'
);

select testes.erro(
  $$insert into public.competicoes (id, modalidade, nome) values ('formula-1-teste', 'Fórmula 1', 'Fórmula 1')$$,
  '23514',
  'competição de modalidade removida é recusada pela base de dados'
);

select set_config('request.jwt.claims', jsonb_build_object('email', 'ocadernodeapostas@gmail.com')::text, true);
set local role authenticated;

select testes.erro(
  $$select public.admin_guardar_competicao(null, 'Fórmula 1', 'Teste', '{}', true, 0)$$,
  '22023',
  'RPC recusa modalidade removida'
);

select testes.ok(
  (public.admin_guardar_competicao(null, 'Hóquei no gelo', 'Liga de Teste', '{}', true, 0) ->> 'id') is not null,
  'RPC aceita modalidade permitida'
);

reset role;
rollback;
