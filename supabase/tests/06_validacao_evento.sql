-- Testes SQL: migração 10 — validação e normalização do evento dos palpites.

\set ON_ERROR_STOP on
begin;

insert into public.autores (slug, nome, bio)
values ('teste-evento', 'Teste Evento', 'Bio de teste');

insert into public.editions (numero, autor_id, data, hora, manchete, intro)
values (
  9001,
  (select id from public.autores where slug = 'teste-evento'),
  current_date,
  '10:00',
  'Edição de teste de evento',
  'Intro de teste'
);

insert into public.tips (
  id, edicao, ordem, unidades, modalidade, competicao, evento, mercado, selecao,
  odd_ref, hora_ref, risco, tese
) values (
  'EV1', 9001, 0, 1, 'Futebol', 'Liga', 'Casa - Fora', '1X2', 'Casa',
  2.00, '12:00', 'médio', 'Tese de teste'
);

select testes.ok(
  (select evento from public.tips where id = 'EV1') = 'Casa – Fora',
  'separador "-" normalizado para " – " em modalidade de confronto'
);

select testes.ok(
  public._validar_evento_palpite('Ténis', 'Jogador A vs Jogador B') = 'Jogador A – Jogador B',
  'separador "vs" normalizado em ténis'
);

select testes.ok(
  public._validar_evento_palpite('Hóquei no gelo', 'Equipa A vs Equipa B') = 'Equipa A – Equipa B',
  'hóquei no gelo é modalidade de confronto'
);

select testes.ok(
  public._validar_evento_palpite('Fórmula 1', 'GP de Portugal') = 'GP de Portugal',
  'valor histórico fora da lista continua aceite como texto descritivo'
);

select testes.erro(
  $$insert into public.tips (id, edicao, ordem, unidades, modalidade, competicao, evento, mercado, selecao, odd_ref, hora_ref, risco, tese) values ('EV2', 9001, 1, 1, 'Futebol', 'Liga', 'Casa', '1X2', 'Casa', 2.00, '12:00', 'médio', 'Tese')$$,
  '22023',
  'evento de confronto sem separador é recusado'
);

select testes.erro(
  $$insert into public.tips (id, edicao, ordem, unidades, modalidade, competicao, evento, mercado, selecao, odd_ref, hora_ref, risco, tese) values ('EV3', 9001, 2, 1, 'NBA', 'NBA', 'Casa - Casa', '1X2', 'Casa', 2.00, '12:00', 'médio', 'Tese')$$,
  '22023',
  'evento com os dois lados iguais é recusado'
);

select testes.erro(
  $$insert into public.tips (id, edicao, ordem, unidades, modalidade, competicao, evento, mercado, selecao, odd_ref, hora_ref, risco, tese) values ('EV4', 9001, 3, 1, 'Futebol', 'Liga', 'Casa - Fora' || chr(10) || 'Outra', '1X2', 'Casa', 2.00, '12:00', 'médio', 'Tese')$$,
  '22023',
  'evento com quebra de linha é recusado'
);

-- Atualizar apenas o estado de um palpite antigo não volta a validar o evento.
update public.tips set estado = 'ganha' where id = 'EV1';

select testes.ok(
  (select estado from public.tips where id = 'EV1') = 'ganha'
    and (select evento from public.tips where id = 'EV1') = 'Casa – Fora',
  'atualização de estado mantém evento normalizado'
);

rollback;
