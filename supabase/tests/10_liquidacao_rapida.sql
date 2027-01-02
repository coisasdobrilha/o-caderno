-- Testes SQL: migração 14 — bloqueio de remoção de talões e liquidação rápida.

\set ON_ERROR_STOP on
begin;

-- ---------------------------------------------------------------------------
-- Fixtures: autores, edições (hoje, ontem, rascunho, lixeira) e palpites
-- ---------------------------------------------------------------------------
insert into public.autores (slug, nome, bio) values
  ('teste-liq-a', 'Teste Liq A', 'Bio A'),
  ('teste-liq-b', 'Teste Liq B', 'Bio B');

insert into public.admin_emails (email, autor_id, papel) values
  ('liq-a@exemplo.pt', (select id from public.autores where slug = 'teste-liq-a'), 'tipster'),
  ('liq-b@exemplo.pt', (select id from public.autores where slug = 'teste-liq-b'), 'tipster');

insert into public.editions (numero, autor_id, data, hora, manchete, intro, nota, publicado, publicado_em, atualizado_em)
select 9101, id, (now() at time zone 'Europe/Lisbon')::date, '10:00', 'Edição de hoje', 'Intro', '', true, now() - interval '1 day', now() - interval '1 day'
from public.autores where slug = 'teste-liq-a';

insert into public.editions (numero, autor_id, data, hora, manchete, intro, nota, publicado, publicado_em, atualizado_em)
select 9102, id, (now() at time zone 'Europe/Lisbon')::date - 1, '10:00', 'Edição de ontem', 'Intro', '', true, now() - interval '2 days', now() - interval '2 days'
from public.autores where slug = 'teste-liq-a';

insert into public.editions (numero, autor_id, data, hora, manchete, intro, nota, publicado, publicado_em)
select 9105, id, (now() at time zone 'Europe/Lisbon')::date, '10:00', 'Edição de outro autor', 'Intro', '', true, now() - interval '1 day'
from public.autores where slug = 'teste-liq-b';

insert into public.editions (numero, autor_id, data, hora, manchete, intro, nota, publicado, publicado_em)
select 9103, id, (now() at time zone 'Europe/Lisbon')::date, '10:00', 'Rascunho', 'Intro', '', false, null
from public.autores where slug = 'teste-liq-a';

insert into public.editions (numero, autor_id, data, hora, manchete, intro, nota, publicado, publicado_em)
select 9104, id, (now() at time zone 'Europe/Lisbon')::date, '10:00', 'Na lixeira', 'Intro', '', true, now() - interval '1 day'
from public.autores where slug = 'teste-liq-a';

update public.editions set eliminado_em = now() where numero = 9104;

insert into public.tips (
  id, edicao, ordem, unidades, modalidade, competicao, evento, mercado, selecao,
  odd_ref, hora_ref, risco, tese, estado, evento_em
) values
  ('9111', 9101, 0, 1, 'Futebol', 'Liga', 'Casa – Fora', '1X2', 'Casa', 2.00, '12:00', 'médio', 'Tese', 'pendente', now() + interval '1 hour'),
  ('9112', 9101, 1, 1, 'Futebol', 'Liga', 'Casa – Fora', '1X2', 'Casa', 2.00, '12:00', 'médio', 'Tese', 'pendente', now() - interval '1 hour'),
  ('9113', 9101, 2, 1, 'Futebol', 'Liga', 'Casa – Fora', '1X2', 'Casa', 2.00, '12:00', 'médio', 'Tese', 'pendente', null),
  ('9114', 9102, 0, 1, 'Futebol', 'Liga', 'Casa – Fora', '1X2', 'Casa', 2.00, '12:00', 'médio', 'Tese', 'pendente', null),
  ('9115', 9101, 3, 1, 'Futebol', 'Liga', 'Casa – Fora', '1X2', 'Casa', 2.00, '12:00', 'médio', 'Tese', 'pendente', now() - interval '30 minutes'),
  ('9116', 9105, 0, 1, 'Futebol', 'Liga', 'Casa – Fora', '1X2', 'Casa', 2.00, '12:00', 'médio', 'Tese', 'pendente', now() - interval '30 minutes'),
  ('9117', 9101, 4, 1, 'Futebol', 'Liga', 'Casa – Fora', '1X2', 'Casa', 2.00, '12:00', 'médio', 'Tese', 'ganha', now() - interval '2 hours'),
  ('9118', 9103, 0, 1, 'Futebol', 'Liga', 'Casa – Fora', '1X2', 'Casa', 2.00, '12:00', 'médio', 'Tese', 'pendente', now() - interval '1 hour'),
  ('9121', 9104, 0, 1, 'Futebol', 'Liga', 'Casa – Fora', '1X2', 'Casa', 2.00, '12:00', 'médio', 'Tese', 'pendente', now() - interval '1 hour');

-- Leitor com talões em palpites removíveis e bloqueados (os de rascunho/lixeira
-- são inseridos como dono da base, tal como aconteceria com edições depois
-- despublicadas ou enviadas para a lixeira).
insert into auth.users (id, email, raw_user_meta_data) values
  ('f0000000-0000-4000-8000-000000000001', 'liq-leitor@exemplo.pt', '{"nome":"Leitor Liq"}'::jsonb),
  ('f0000000-0000-4000-8000-000000000002', 'outro-leitor@exemplo.pt', '{"nome":"Outro Leitor"}'::jsonb);

insert into public.bets (id, user_id, tip_id, odd, valor) values
  ('10000000-0000-4000-8000-000000000001', 'f0000000-0000-4000-8000-000000000001', '9111', 2.00, 10),
  ('10000000-0000-4000-8000-000000000002', 'f0000000-0000-4000-8000-000000000001', '9112', 2.00, 10),
  ('10000000-0000-4000-8000-000000000003', 'f0000000-0000-4000-8000-000000000001', '9113', 2.00, 10),
  ('10000000-0000-4000-8000-000000000004', 'f0000000-0000-4000-8000-000000000001', '9114', 2.00, 10),
  ('10000000-0000-4000-8000-000000000005', 'f0000000-0000-4000-8000-000000000001', '9117', 2.00, 10),
  ('10000000-0000-4000-8000-000000000006', 'f0000000-0000-4000-8000-000000000001', '9118', 2.00, 10),
  ('10000000-0000-4000-8000-000000000007', 'f0000000-0000-4000-8000-000000000001', '9121', 2.00, 10);

-- ---------------------------------------------------------------------------
-- 1. Remoção de talões (RLS): só com o palpite ainda registável ou invisível
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000001","email":"liq-leitor@exemplo.pt"}', true);
set local role authenticated;

select testes.ok(public.palpite_removivel('9111'), 'evento futuro permite remover');
select testes.ok(not public.palpite_removivel('9112'), 'evento iniciado bloqueia remoção');
select testes.ok(public.palpite_removivel('9113'), 'legado de hoje ainda permite remover');
select testes.ok(not public.palpite_removivel('9114'), 'edição de ontem bloqueia remoção');
select testes.ok(not public.palpite_removivel('9117'), 'palpite já liquidado bloqueia remoção');
select testes.ok(public.palpite_removivel('9118'), 'palpite em rascunho é removível');
select testes.ok(public.palpite_removivel('9121'), 'palpite na lixeira é removível');
select testes.ok(public.palpite_removivel('NAOEXISTE'), 'palpite inexistente é removível');

-- Outro leitor não apaga o talão alheio, mesmo sendo removível para o dono.
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000002","email":"outro-leitor@exemplo.pt"}', true);
with apagados as (delete from public.bets where id = '10000000-0000-4000-8000-000000000003' returning 1)
select testes.ok((select count(*) from apagados) = 0, 'outro leitor não apaga talão alheio');
reset role;
select testes.ok((select count(*) from public.bets where id = '10000000-0000-4000-8000-000000000003') = 1, 'talão alheio mantém-se');
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000001","email":"liq-leitor@exemplo.pt"}', true);
set local role authenticated;
with apagados as (delete from public.bets where id = '10000000-0000-4000-8000-000000000001' returning 1)
select testes.ok((select count(*) from apagados) = 1, 'remove talão de evento futuro');

with apagados as (delete from public.bets where id = '10000000-0000-4000-8000-000000000003' returning 1)
select testes.ok((select count(*) from apagados) = 1, 'remove talão legado de hoje');

with apagados as (delete from public.bets where id = '10000000-0000-4000-8000-000000000006' returning 1)
select testes.ok((select count(*) from apagados) = 1, 'remove talão de rascunho');

with apagados as (delete from public.bets where id = '10000000-0000-4000-8000-000000000007' returning 1)
select testes.ok((select count(*) from apagados) = 1, 'remove talão de edição na lixeira');

with apagados as (delete from public.bets where id = '10000000-0000-4000-8000-000000000002' returning 1)
select testes.ok((select count(*) from apagados) = 0, 'não remove talão de evento iniciado');
select testes.ok((select count(*) from public.bets where id = '10000000-0000-4000-8000-000000000002') = 1, 'talão de evento iniciado mantém-se');

with apagados as (delete from public.bets where id = '10000000-0000-4000-8000-000000000004' returning 1)
select testes.ok((select count(*) from apagados) = 0, 'não remove talão de edição de ontem');
select testes.ok((select count(*) from public.bets where id = '10000000-0000-4000-8000-000000000004') = 1, 'talão de edição de ontem mantém-se');

with apagados as (delete from public.bets where id = '10000000-0000-4000-8000-000000000005' returning 1)
select testes.ok((select count(*) from apagados) = 0, 'não remove talão de palpite já liquidado');
select testes.ok((select count(*) from public.bets where id = '10000000-0000-4000-8000-000000000005') = 1, 'talão de palpite liquidado mantém-se');

-- ---------------------------------------------------------------------------
-- 2. Liquidação rápida: autor da edição (tipster A)
-- ---------------------------------------------------------------------------
reset role;
select set_config('request.jwt.claims', '{"email":"liq-a@exemplo.pt"}', true);
set local role authenticated;

select testes.ok(public.liquidar_palpite_ativa(), 'marcador da liquidação rápida ativo');

select testes.erro(
  $$select public.admin_liquidar_palpite('9112', 'pendente', '')$$,
  '22023',
  'recusa liquidar com estado pendente'
);
select testes.erro(
  $$select public.admin_liquidar_palpite('9112', 'empate', '')$$,
  '22023',
  'recusa estado desconhecido'
);
select testes.erro(
  $$select public.admin_liquidar_palpite('', 'ganha', '')$$,
  '22023',
  'recusa palpite vazio'
);
select testes.erro(
  $$select public.admin_liquidar_palpite('9111', 'ganha', '')$$,
  '22023',
  'recusa liquidar evento futuro'
);
select testes.erro(
  $$select public.admin_liquidar_palpite('9113', 'ganha', '')$$,
  '22023',
  'recusa liquidar legado de hoje sem evento_em'
);
select testes.erro(
  $$select public.admin_liquidar_palpite('9117', 'perde', '')$$,
  '22023',
  'recusa liquidar palpite já liquidado'
);
select testes.erro(
  $$select public.admin_liquidar_palpite('NAOEXISTE', 'ganha', '')$$,
  'P0002',
  'recusa palpite inexistente'
);

do $$
declare
  v_res jsonb;
begin
  v_res := public.admin_liquidar_palpite('9112', 'ganha', '  Resultado final: 2–0. Palpite ganho.  ');
  perform testes.ok((v_res ->> 'tip_id') = '9112', 'resposta identifica o palpite');
  perform testes.ok((v_res ->> 'edicao')::int = 9101, 'resposta identifica a edição');
  perform testes.ok((v_res ->> 'estado') = 'ganha', 'resposta devolve o estado');
  perform testes.ok((v_res ->> 'nota_estado') = 'Resultado final: 2–0. Palpite ganho.', 'nota é limpa de espaços');
  perform testes.ok((v_res ->> 'versao_id')::bigint is not null, 'resposta devolve a versão guardada');
  perform testes.ok(v_res ? 'atualizado_em', 'resposta devolve o carimbo da edição');
end $$;

reset role;
select testes.ok((select estado from public.tips where id = '9112') = 'ganha', 'palpite fica ganha');
select testes.ok((select nota_estado from public.tips where id = '9112') = 'Resultado final: 2–0. Palpite ganho.', 'nota de estado guardada');
select testes.ok((select liquidado_em is not null from public.tips where id = '9112'), 'liquidado_em preenchido');
select testes.ok((select atualizado_em > now() - interval '1 minute' from public.editions where numero = 9101), 'carimbo da edição atualizado');
select testes.ok(
  exists (
    select 1 from public.edicoes_versoes v
    where v.edicao_numero = 9101
      and v.motivo = 'liquidar'
      and v.criado_por = (select id from public.autores where slug = 'teste-liq-a')
      and exists (
        select 1 from jsonb_array_elements(v.snapshot -> 'tips') t
        where t ->> 'id' = '9112' and t ->> 'estado' = 'pendente'
      )
  ),
  'versão guardada com o estado anterior e motivo liquidar'
);
select testes.ok(
  exists (
    select 1 from public.auditoria a
    where a.acao = 'palpite.atualizado'
      and a.entidade = 'tip'
      and a.entidade_id = '9112'
      and a.edicao_id = 9101
  ),
  'auditoria regista palpite atualizado'
);

-- Repetir sobre já liquidado não cria nova versão e volta a recusar.
reset role;
select set_config('request.jwt.claims', '{"email":"liq-a@exemplo.pt"}', true);
set local role authenticated;
select testes.erro(
  $$select public.admin_liquidar_palpite('9112', 'perde', '')$$,
  '22023',
  'não religa palpite já liquidado'
);

-- Legado de ontem sem evento_em aceita liquidação, mas exige nota de estado.
select testes.erro(
  $$select public.admin_liquidar_palpite('9114', 'meia-ganha')$$,
  '22023',
  'recusa liquidar sem nota de estado'
);
select testes.erro(
  $$select public.admin_liquidar_palpite('9114', 'meia-ganha', '   ')$$,
  '22023',
  'recusa liquidar com nota de estado vazia'
);
do $$
declare
  v_res jsonb;
begin
  v_res := public.admin_liquidar_palpite('9114', 'meia-ganha', '  Resultado ao intervalo: 1–0.  ');
  perform testes.ok((v_res ->> 'estado') = 'meia-ganha', 'legado de ontem aceita liquidação');
  perform testes.ok((v_res ->> 'nota_estado') = 'Resultado ao intervalo: 1–0.', 'nota de estado é guardada sem espaços');
end $$;

-- Tipster B não liquida edição de A.
reset role;
select testes.ok((select estado from public.tips where id = '9114') = 'meia-ganha', 'palpite legado fica meia-ganha');
select testes.ok((select liquidado_em is not null from public.tips where id = '9114'), 'legado fica com liquidado_em');
select set_config('request.jwt.claims', '{"email":"liq-b@exemplo.pt"}', true);
set local role authenticated;
select testes.erro(
  $$select public.admin_liquidar_palpite('9115', 'ganha', '')$$,
  '42501',
  'tipster não liquida edição de outro autor'
);
reset role;
select testes.ok((select estado from public.tips where id = '9115') = 'pendente', 'palpite negado mantém-se pendente');
select testes.ok((select count(*) from public.edicoes_versoes where motivo = 'liquidar') = 2, 'tentativas recusadas não guardam versões');

-- Proprietário liquida edição de outro autor (B).
select set_config('request.jwt.claims', '{"email":"ocadernodeapostas@gmail.com"}', true);
set local role authenticated;
do $$
declare
  v_res jsonb;
begin
  v_res := public.admin_liquidar_palpite('9116', 'anulada', '  Jogo adiado.  ');
  perform testes.ok((v_res ->> 'edicao')::int = 9105, 'proprietário liquida palpite de outro autor');
  perform testes.ok((v_res ->> 'estado') = 'anulada', 'estado aplicado pelo proprietário');
  perform testes.ok((v_res ->> 'nota_estado') = 'Jogo adiado.', 'nota do proprietário é limpa');
end $$;
reset role;
select testes.ok((select estado from public.tips where id = '9116') = 'anulada', 'palpite da edição de B fica anulada');
select testes.ok((select estado from public.tips where id = '9115') = 'pendente', 'palpite da edição de A mantém-se pendente');
select set_config('request.jwt.claims', '{"email":"ocadernodeapostas@gmail.com"}', true);
set local role authenticated;

-- Edição na lixeira não aceita liquidação.
select testes.erro(
  $$select public.admin_liquidar_palpite('9121', 'perde', '')$$,
  '22023',
  'não liquida palpite de edição na lixeira'
);

-- Leitor autenticado sem autor ativo não liquida.
reset role;
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000001","email":"liq-leitor@exemplo.pt"}', true);
set local role authenticated;
select testes.erro(
  $$select public.admin_liquidar_palpite('9115', 'perde', '')$$,
  '42501',
  'leitor sem autor ativo não liquida'
);

-- Anónimo não executa as funções novas.
reset role;
set local role anon;
select testes.erro($$select public.admin_liquidar_palpite('9115', 'perde', '')$$, '42501', 'anónimo não liquida');
select testes.erro($$select public.liquidar_palpite_ativa()$$, '42501', 'anónimo não consulta o marcador');

-- Depois de liquidado, o talão de 9112 continua bloqueado.
reset role;
select set_config('request.jwt.claims', '{"sub":"f0000000-0000-4000-8000-000000000001","email":"liq-leitor@exemplo.pt"}', true);
set local role authenticated;
select testes.ok(not public.palpite_removivel('9112'), 'palpite liquidado continua sem remoção');
with apagados as (delete from public.bets where id = '10000000-0000-4000-8000-000000000002' returning 1)
select testes.ok((select count(*) from apagados) = 0, 'não remove talão de palpite liquidado');
select testes.ok((select count(*) from public.bets where id = '10000000-0000-4000-8000-000000000002') = 1, 'talão mantém-se depois da liquidação');

reset role;
rollback;
