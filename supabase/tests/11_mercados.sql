-- Testes SQL: migração 15 — catálogo de mercados e registo automático.

\set ON_ERROR_STOP on
begin;

-- ---------------------------------------------------------------------------
-- 1. Semente e leitura pública
-- ---------------------------------------------------------------------------
select testes.ok(
  (select count(*) from public.mercados) = 49,
  'catálogo fica com os 49 mercados atuais'
);

select testes.ok(
  (select count(*) from public.mercados where modalidade = 'Futebol') = 17
  and (select count(*) from public.mercados where modalidade = 'NBA') = 11
  and (select count(*) from public.mercados where modalidade = 'Hóquei no gelo') = 12
  and (select count(*) from public.mercados where modalidade = 'Ténis') = 9,
  'mercados das quatro modalidades mantêm-se'
);

select testes.ok(
  (select nome from public.mercados where id = 'futebol-resultado-final') = 'Resultado Final',
  'ID estável do mercado semeado'
);

set local role anon;
select testes.ok(
  (select count(*) from public.mercados) = 49,
  'anónimo lê o catálogo de mercados'
);
select testes.ok(public.mercados_ativa(), 'marcador do catálogo de mercados ativo');
select testes.erro(
  $$insert into public.mercados (id, modalidade, nome) values ('x-a', 'Futebol', 'Sem Permissão')$$,
  '42501',
  'anónimo não escreve no catálogo de mercados'
);
select testes.erro(
  $$select public.admin_guardar_mercado(null, 'Futebol', 'Sem Permissão', '{}', true, 0)$$,
  '42501',
  'anónimo não executa a gestão de mercados'
);
reset role;

select testes.erro(
  $$insert into public.mercados (id, modalidade, nome) values ('formula-1-teste', 'Fórmula 1', 'Teste')$$,
  '23514',
  'mercado de modalidade removida é recusado pela base de dados'
);

-- ---------------------------------------------------------------------------
-- 2. Gestão de mercados (só proprietário / plataforma.ver)
-- ---------------------------------------------------------------------------
insert into public.autores (slug, nome, bio) values
  ('teste-merc-tipster', 'Teste Merc Tipster', 'Bio');
insert into public.admin_emails (email, autor_id, papel) values
  ('merc-tipster@exemplo.pt', (select id from public.autores where slug = 'teste-merc-tipster'), 'tipster');

select set_config('request.jwt.claims', jsonb_build_object('email', 'merc-tipster@exemplo.pt')::text, true);
set local role authenticated;

select testes.erro(
  $$select public.admin_guardar_mercado(null, 'Futebol', 'Sem Permissão', '{}', true, 0)$$,
  '42501',
  'tipster sem plataforma.ver não gere mercados'
);
select testes.erro(
  $$insert into public.mercados (id, modalidade, nome) values ('x-b', 'Futebol', 'Sem Permissão')$$,
  '42501',
  'sessão autenticada sem permissão não escreve diretamente no catálogo'
);
select testes.erro(
  $$update public.mercados set nome = 'Alterado' where id = 'futebol-resultado-final'$$,
  '42501',
  'sessão autenticada não altera diretamente o catálogo'
);
select testes.erro(
  $$delete from public.mercados where id = 'futebol-resultado-final'$$,
  '42501',
  'sessão autenticada não apaga diretamente o catálogo'
);

reset role;
select set_config('request.jwt.claims', jsonb_build_object('email', 'ocadernodeapostas@gmail.com')::text, true);
set local role authenticated;

select testes.erro(
  $$select public.admin_guardar_mercado(null, 'Fórmula 1', 'Teste', '{}', true, 0)$$,
  '22023',
  'RPC recusa modalidade removida'
);
select testes.erro(
  $$select public.admin_guardar_mercado(null, 'Futebol', '   ', '{}', true, 0)$$,
  '22023',
  'RPC recusa nome vazio'
);
select testes.erro(
  $$select public.admin_guardar_mercado(null, 'Futebol', '1x2', '{}', true, 0)$$,
  '23505',
  'RPC recusa nome duplicado sem distinguir maiúsculas'
);

do $$
declare
  v_novo jsonb;
  v_renomeado jsonb;
begin
  v_novo := public.admin_guardar_mercado(
    null, 'Ténis', 'Mercado de Teste', array['Nome Antigo', 'Outro Nome', ''], true, 99
  );
  perform testes.ok(
    (v_novo ->> 'id') like 'mercado-%'
    and (v_novo ->> 'nome') = 'Mercado de Teste'
    and (v_novo ->> 'modalidade') = 'Ténis'
    and (v_novo ->> 'ordem')::int = 99
    and (v_novo ->> 'ativo')::boolean
    and jsonb_array_length(v_novo -> 'aliases') = 2
    and (v_novo -> 'aliases') @> '["Nome Antigo", "Outro Nome"]'::jsonb,
    'RPC cria mercado novo com aliases normalizados'
  );

  v_renomeado := public.admin_guardar_mercado(
    'futebol-resultado-final', 'Futebol', 'Resultado Final Atual', '{}', true, 1
  );
  perform testes.ok(
    (v_renomeado ->> 'nome') = 'Resultado Final Atual'
    and (v_renomeado -> 'aliases') ? 'Resultado Final',
    'ao renomear, o nome antigo fica como alias'
  );
end $$;

reset role;

select testes.ok(
  (select nome from public.mercados where id = 'futebol-resultado-final') = 'Resultado Final Atual',
  'nome atual do mercado atualizado no catálogo'
);

-- ---------------------------------------------------------------------------
-- 3. Registo automático a partir dos palpites
-- ---------------------------------------------------------------------------
insert into public.editions (numero, autor_id, data, hora, manchete, intro)
values (
  9201,
  (select id from public.autores where slug = 'redacao'),
  current_date,
  '10:00',
  'Edição de teste de mercados',
  'Intro de teste'
);

insert into public.tips (
  id, edicao, ordem, unidades, modalidade, competicao, evento, mercado,
  selecao, odd_ref, hora_ref, risco, tese
) values
  (
    'M1', 9201, 0, 1, 'Futebol', 'Liga', 'Casa – Fora', 'Mercado Personalizado XYZ',
    'Casa', 2.00, '12:00', 'médio', 'Tese de teste'
  ),
  (
    'M2', 9201, 1, 1, 'Futebol', 'Liga', 'Casa – Fora', 'Resultado Final',
    'Casa', 2.00, '12:00', 'médio', 'Tese de teste'
  ),
  (
    'M3', 9201, 2, 1, 'Fórmula 1', 'Circuito', 'Piloto A – Piloto B', 'Pódio',
    'Primeiro', 2.00, '12:00', 'médio', 'Tese de teste'
  );

select testes.ok(
  exists (
    select 1 from public.mercados
    where modalidade = 'Futebol'
      and nome = 'Mercado Personalizado XYZ'
      and ativo
  ),
  'mercado personalizado escrito no palpite é registado no catálogo'
);

select testes.ok(
  (select count(*) from public.mercados where modalidade = 'Futebol') = 18,
  'o mercado personalizado é acrescentado uma única vez'
);

select testes.ok(
  (select count(*) from public.mercados where nome = 'Resultado Final') = 0,
  'nome antigo (alias) não cria mercado duplicado'
);

select testes.ok(
  (select count(*) from public.mercados where modalidade = 'Fórmula 1') = 0,
  'modalidade histórica fora das quatro não entra no catálogo'
);

-- Renomear o catálogo não altera o nome histórico dos palpites já guardados.
select testes.ok(
  (select mercado from public.tips where id = 'M2') = 'Resultado Final',
  'renomear o mercado preserva o texto histórico do palpite'
);

-- O trigger também regista mercados que chegam por atualização.
update public.tips set mercado = 'Mercado Atualizado ABC' where id = 'M1';

select testes.ok(
  exists (
    select 1 from public.mercados
    where modalidade = 'Futebol' and nome = 'Mercado Atualizado ABC'
  ),
  'mercado escrito ao atualizar um palpite também é registado'
);

select testes.ok(
  (select mercado from public.tips where id = 'M1') = 'Mercado Atualizado ABC',
  'o palpite mantém o texto que foi escrito'
);

select testes.ok(
  (select count(*) from public.mercados where modalidade = 'Ténis' and nome = 'Mercado de Teste') = 1,
  'mercado criado pela RPC mantém-se disponível'
);

select set_config('request.jwt.claims', '{}', true);
select testes.erro(
  $$select public.admin_guardar_mercado(null, 'Futebol', 'Sem Sessão', '{}', true, 0)$$,
  '42501',
  'sessão sem proprietário não altera o catálogo de mercados'
);

reset role;
rollback;
