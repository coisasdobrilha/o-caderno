-- Testes SQL: migração 13 — início do evento e fecho do registo/edição de talões.

\set ON_ERROR_STOP on
begin;

insert into public.autores (slug, nome, bio)
values ('teste-inicio', 'Teste Início', 'Bio de teste');

insert into public.editions (numero, autor_id, data, hora, manchete, intro, nota, publicado, publicado_em)
select
  9101,
  id,
  (now() at time zone 'Europe/Lisbon')::date,
  '10:00',
  'Edição de teste de início',
  'Intro de teste',
  '',
  true,
  now() - interval '1 day'
from public.autores where slug = 'teste-inicio';

insert into public.editions (numero, autor_id, data, hora, manchete, intro, nota, publicado, publicado_em)
select
  9102,
  id,
  (now() at time zone 'Europe/Lisbon')::date - 1,
  '10:00',
  'Edição de ontem',
  'Intro de teste',
  '',
  true,
  now() - interval '2 days'
from public.autores where slug = 'teste-inicio';

insert into public.tips (
  id, edicao, ordem, unidades, modalidade, competicao, evento, mercado, selecao,
  odd_ref, hora_ref, risco, tese, evento_em
) values
  ('INI1', 9101, 0, 1, 'Futebol', 'Liga', 'Casa – Fora', '1X2', 'Casa', 2.00, '12:00', 'médio', 'Tese futura', now() + interval '1 hour'),
  ('INI2', 9101, 1, 1, 'Futebol', 'Liga', 'Casa – Fora', '1X2', 'Casa', 2.00, '12:00', 'médio', 'Tese passada', now() - interval '1 hour'),
  ('INI3', 9101, 2, 1, 'Futebol', 'Liga', 'Casa – Fora', '1X2', 'Casa', 2.00, '12:00', 'médio', 'Tese sem hora', null),
  ('INI4', 9102, 0, 1, 'Futebol', 'Liga', 'Casa – Fora', '1X2', 'Casa', 2.00, '12:00', 'médio', 'Tese de ontem', now() + interval '1 hour');

select testes.ok(public.palpite_publico('INI1'), 'evento futuro permite registo');
select testes.ok(not public.palpite_publico('INI2'), 'evento já começado bloqueia registo');
select testes.ok(public.palpite_publico('INI3'), 'sem evento_em mantém a regra pelo dia da edição');
select testes.ok(not public.palpite_publico('INI4'), 'edição de ontem continua bloqueada mesmo com evento futuro');

-- Leitor: cria talão antes do início; não cria nem edita depois.
insert into auth.users (id, email, raw_user_meta_data)
values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'inicio@exemplo.pt', '{"nome":"Início"}'::jsonb);

select set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-4ddd-8ddd-dddddddddddd","email":"inicio@exemplo.pt"}', true);
set local role authenticated;

insert into public.bets (id, user_id, tip_id, odd, valor) values
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'INI1', 2.00, 10),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'INI1', 2.20, 5);

select testes.ok((select count(*) from public.bets where tip_id = 'INI1') = 2, 'cria dois talões em evento futuro');
select testes.ok(public.palpite_removivel('INI1'), 'talão de evento futuro é removível');

delete from public.bets where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1';
select testes.ok((select count(*) from public.bets where tip_id = 'INI1') = 1, 'remove talão antes do início do evento');
select testes.erro(
  $$insert into public.bets (user_id, tip_id, odd, valor) values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'INI2', 2.00, 10)$$,
  '42501',
  'não cria talão em evento já começado'
);

update public.bets set odd = 2.05 where tip_id = 'INI1';
select testes.ok((select odd from public.bets where tip_id = 'INI1') = 2.05, 'edita talão antes do início do evento');

reset role;
update public.tips set evento_em = now() - interval '1 hour' where id = 'INI1';
set local role authenticated;

with alterados as (
  update public.bets set odd = 2.50 where tip_id = 'INI1' returning 1
)
select testes.ok((select count(*) from alterados) = 0, 'não edita talão depois de o evento começar');
select testes.ok((select odd from public.bets where tip_id = 'INI1') = 2.05, 'odd do talão mantém-se depois do início');

select testes.ok(not public.palpite_removivel('INI1'), 'talão de evento iniciado deixa de ser removível');

with apagados as (
  delete from public.bets where tip_id = 'INI1' returning 1
)
select testes.ok((select count(*) from apagados) = 0, 'não remove talão depois de o evento começar');
select testes.ok((select count(*) from public.bets where tip_id = 'INI1') = 1, 'talão mantém-se depois do início do evento');

-- Proprietário: admin_guardar_edicao preserva evento_em; exportar/importar também.
reset role;
select set_config('request.jwt.claims', '{"email":"ocadernodeapostas@gmail.com"}', true);
set local role authenticated;

do $$
declare
  v_autor uuid;
  v_res jsonb;
begin
  select id into v_autor from public.autores where slug = 'redacao';
  v_res := public.admin_guardar_edicao(
    jsonb_build_object(
      'numero', 9103,
      'autor_id', v_autor,
      'data', to_char((now() at time zone 'Europe/Lisbon')::date, 'YYYY-MM-DD'),
      'hora', '10:00',
      'manchete', 'Edição guardada com início',
      'intro', 'Intro de teste',
      'nota', '',
      'publicado', false,
      'publicado_em', null,
      'tips', jsonb_build_array(jsonb_build_object(
        'id', 'INI5',
        'destaque', false,
        'unidades', 1,
        'modalidade', 'Futebol',
        'competicao', 'Liga',
        'evento', 'Casa – Fora',
        'evento_em', '2030-01-01T20:00:00Z',
        'mercado', '1X2',
        'selecao', 'Casa',
        'odd_ref', 2.00,
        'hora_ref', '12:00',
        'risco', 'médio',
        'tese', 'Tese guardada',
        'estado', 'pendente',
        'nota_estado', ''
      ))
    ),
    'rascunho',
    null
  );
  perform testes.ok((v_res ->> 'numero')::int = 9103, 'admin_guardar_edicao grava edição de teste');
end $$;

select testes.ok(
  (select evento_em = '2030-01-01T20:00:00Z'::timestamptz from public.tips where id = 'INI5'),
  'admin_guardar_edicao preserva evento_em'
);

do $$
declare
  v jsonb;
  v_tip jsonb;
  v_res jsonb;
begin
  v := public.admin_exportar_conteudo();
  select t into v_tip
  from jsonb_array_elements(v -> 'edicoes') e,
       jsonb_array_elements(e -> 'tips') t
  where t ->> 'id' = 'INI5';
  perform testes.ok(v_tip is not null and v_tip ? 'evento_em', 'exportação inclui evento_em');

  v_res := public.admin_importar_conteudo(v, 'atualizar');
  perform testes.ok((v_res -> 'edicoes' ->> 'atualizadas')::int = 0, 'reimportar exportação com evento_em não altera edições');
end $$;

reset role;
rollback;
