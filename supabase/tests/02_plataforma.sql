-- Testes SQL: Plataforma — painel, pesquisa, definições, versões, lixeira,
-- auditoria, papéis e privilégios do proprietário vs tipster.

\set ON_ERROR_STOP on
begin;

-- ---------------------------------------------------------------------------
-- Fixtures
-- ---------------------------------------------------------------------------
insert into public.autores (slug, nome, bio) values
  ('tipster-a', 'Tipster A', 'Bio A'),
  ('tipster-b', 'Tipster B', 'Bio B');
insert into public.admin_emails (email, autor_id, papel) values
  ('a@exemplo.pt', (select id from public.autores where slug = 'tipster-a'), 'tipster'),
  ('b@exemplo.pt', (select id from public.autores where slug = 'tipster-b'), 'tipster');

insert into public.editions (numero, autor_id, data, hora, manchete, intro, nota, publicado, publicado_em) values
  (10, (select id from public.autores where slug = 'tipster-a'), current_date - 2, '10:00', 'Rascunho plataforma', 'Intro 10', '', false, null),
  (11, (select id from public.autores where slug = 'tipster-a'), current_date - 1, '10:00', 'Edição publicada', 'Intro 11', '', true, now() - interval '1 day'),
  (12, (select id from public.autores where slug = 'tipster-b'), current_date, '10:00', 'Rascunho B', 'Intro 12', '', false, null);

insert into public.tips (id, edicao, ordem, unidades, competicao, evento, mercado, selecao, odd_ref, hora_ref, risco, tese) values
  ('P10', 10, 0, 1, 'Liga', 'Casa vs Fora', '1X2', 'Casa', 2.0, '12:00', 'médio', 'Tese P10'),
  ('P11', 10, 1, 1, 'Liga', 'Equipa C vs Equipa D', '1X2', 'Fora', 2.1, '12:00', 'médio', 'Tese P11'),
  ('P20', 11, 0, 1, 'Liga', 'Equipa E vs Equipa F', '1X2', 'Casa', 1.8, '12:00', 'baixo', 'Tese P20'),
  ('P30', 12, 0, 1, 'Liga', 'Equipa G vs Equipa H', '1X2', 'Casa', 2.2, '12:00', 'alto', 'Tese P30');

-- Leitor com talão no palpite P20 (para testar recusa de eliminação).
insert into auth.users (id, email, raw_user_meta_data)
values ('33333333-3333-4333-8333-333333333333', 'leitor@exemplo.pt', '{"nome":"Leitor"}'::jsonb);
insert into public.bets (user_id, tip_id, odd, valor)
values ('33333333-3333-4333-8333-333333333333', 'P20', 1.8, 10);

-- ---------------------------------------------------------------------------
-- Proprietário: painel, pesquisa, definições, versões, auditoria
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"email":"ocadernodeapostas@gmail.com"}', true);
set local role authenticated;

do $$
declare
  p jsonb;
  r jsonb;
  v_id bigint;
begin
  p := public.admin_painel_estado();
  perform testes.ok((p -> 'autores' ->> 'total')::int = 3, 'painel: 3 autores');
  perform testes.ok((p -> 'autores' ->> 'ativos')::int = 3, 'painel: 3 autores ativos');
  perform testes.ok((p -> 'edicoes' ->> 'total')::int = 3, 'painel: 3 edições');
  perform testes.ok((p -> 'edicoes' ->> 'publicadas')::int = 1, 'painel: 1 publicada');
  perform testes.ok((p -> 'edicoes' ->> 'rascunhos')::int = 2, 'painel: 2 rascunhos');
  perform testes.ok((p -> 'edicoes' ->> 'lixeira')::int = 0, 'painel: lixeira vazia');
  perform testes.ok((p -> 'palpites' ->> 'total')::int = 4, 'painel: 4 palpites');
  perform testes.ok((p -> 'palpites' ->> 'abertos')::int = 4, 'painel: 4 palpites abertos');
  perform testes.ok((p -> 'palpites' ->> 'liquidados')::int = 0, 'painel: 0 liquidados');
  perform testes.ok(jsonb_array_length(p -> 'atividade') >= 1, 'painel: atividade recente');

  r := public.admin_pesquisar('plataforma');
  perform testes.ok(jsonb_array_length(r -> 'edicoes') = 1 and (r -> 'edicoes' -> 0 ->> 'numero')::int = 10, 'pesquisa encontra edição pela manchete');
  r := public.admin_pesquisar('P20');
  perform testes.ok(jsonb_array_length(r -> 'edicoes') = 1 and (r -> 'edicoes' -> 0 ->> 'numero')::int = 11, 'pesquisa encontra edição pelo ID do palpite');
  r := public.admin_pesquisar('a@exemplo.pt');
  perform testes.ok(jsonb_array_length(r -> 'autores') = 1 and (r -> 'autores' -> 0 ->> 'slug') = 'tipster-a', 'pesquisa encontra autor pelo email');
  r := public.admin_pesquisar('x');
  perform testes.ok(jsonb_array_length(r -> 'edicoes') = 0 and jsonb_array_length(r -> 'autores') = 0, 'pesquisa curta devolve vazio');

  -- Definições
  r := public.admin_guardar_definicao('aviso_global', jsonb_build_object('ativo', true, 'texto', 'Aviso de teste', 'nivel', 'destaque'));
  perform testes.ok((r -> 'valor' ->> 'texto') = 'Aviso de teste' and (r -> 'valor' ->> 'nivel') = 'destaque', 'definição aviso_global guardada');
  r := public.admin_guardar_definicao('aviso_global', jsonb_build_object('ativo', true, 'texto', 'Aviso atualizado', 'nivel', 'info'));
  perform testes.ok((r -> 'valor' ->> 'texto') = 'Aviso atualizado' and (r -> 'valor' ->> 'nivel') = 'info', 'aviso_global atualizado');
  r := public.admin_guardar_definicao('manutencao', '{}'::jsonb);
  perform testes.ok((r -> 'valor' ->> 'ativa')::boolean = false, 'manutencao inativa por omissão');
  perform testes.ok((r -> 'valor' ->> 'titulo') = 'Voltamos já.', 'manutencao normaliza título');
  perform testes.ok((r -> 'valor' ->> 'texto') like 'O Caderno está em manutenção%', 'manutencao normaliza texto');

  r := public.admin_listar_auditoria(200, 'definicao', null, 0);
  perform testes.ok((r ->> 'total')::int >= 3, 'auditoria filtra definições');
  perform testes.ok(r -> 'itens' @> '[{"acao":"definicao.atualizada"}]'::jsonb, 'auditoria contém definicao.atualizada');
  perform testes.ok(r -> 'itens' <@ '[{"entidade":"definicao","acao":"definicao.atualizada"}]'::jsonb
    or not exists (
      select 1 from jsonb_array_elements(r -> 'itens') x
      where x ->> 'entidade' <> 'definicao'
    ), 'auditoria filtrada só traz definições');

  r := public.admin_listar_auditoria(2, 'edition', null, 0);
  perform testes.ok(jsonb_array_length(r -> 'itens') <= 2 and (r ->> 'total')::int >= jsonb_array_length(r -> 'itens'), 'auditoria pagina e limita');
  perform testes.ok(r -> 'itens' @> '[{"entidade":"edition"}]'::jsonb, 'auditoria filtra por entidade');

  -- Versões
  r := public.admin_guardar_versao(10);
  perform testes.ok((r ->> 'versao_id') is not null, 'primeira versão da edição 10 guardada');
  r := public.admin_guardar_versao(10);
  perform testes.ok((r ->> 'versao_id') is null, 'versão repetida sem alterações não duplica');

  update public.editions set manchete = 'Rascunho plataforma v2' where numero = 10;
  r := public.admin_guardar_versao(10);
  perform testes.ok((r ->> 'versao_id') is not null, 'versão após alteração guardada');

  r := public.admin_listar_versoes(10);
  perform testes.ok(jsonb_array_length(r) = 2, 'duas versões listadas para a edição 10');
  select v.id into v_id
  from jsonb_to_recordset(r) as v(id bigint, manchete text)
  where v.manchete = 'Rascunho plataforma'
  limit 1;
  perform testes.ok(v_id is not null, 'versão com a manchete original existe');

  r := public.admin_restaurar_versao(v_id);
  perform testes.ok((r ->> 'restaurada')::boolean, 'versão restaurada');
  perform testes.ok((select manchete from public.editions where numero = 10) = 'Rascunho plataforma', 'manchete original reposta');
  perform testes.ok(jsonb_array_length(public.admin_listar_versoes(10)) = 2, 'reposição não duplica uma versão já existente do estado atual');
  perform testes.ok((select count(*) from public.tips where edicao = 10) = 2, 'palpites da edição 10 mantidos após reposição');
end $$;

select testes.erro($$select public.admin_guardar_definicao('aviso_global', '{"ativo":true,"texto":"   "}'::jsonb)$$, '22023', 'aviso ativo sem texto recusado');
select testes.erro($$select public.admin_guardar_definicao('desconhecida', '{}'::jsonb)$$, '22023', 'definição desconhecida recusada');
select testes.erro($$select public.admin_guardar_definicao('aviso_global', '[]'::jsonb)$$, '22023', 'valor não objeto recusado');

-- Lixeira: enviar, listar, bloquear versão na lixeira, restaurar
do $bloco$
declare
  r jsonb;
begin
  r := public.admin_eliminar_edicao(10);
  perform testes.ok((r ->> 'eliminado')::boolean, 'edição 10 enviada para a lixeira');
  r := public.admin_listar_lixeira();
  perform testes.ok(jsonb_array_length(r) = 1 and (r -> 0 ->> 'numero')::int = 10, 'lixeira lista a edição 10');
  perform testes.ok(not exists (select 1 from public.editions where numero = 10 and eliminado_em is null), 'edição 10 fica marcada como eliminada');
  perform testes.erro($$select public.admin_guardar_versao(10)$$, '22023', 'edição na lixeira recusa nova versão');
  r := public.admin_restaurar_edicao(10);
  perform testes.ok((r ->> 'restaurado')::boolean, 'edição 10 restaurada');
  perform testes.ok(jsonb_array_length(public.admin_listar_lixeira()) = 0, 'lixeira fica vazia');
end $bloco$;

-- Promover e despromover um segundo proprietário
do $$
declare
  r jsonb;
begin
  r := public.admin_definir_papel((select id from public.autores where slug = 'tipster-a'), 'proprietario');
  perform testes.ok((r ->> 'papel') = 'proprietario', 'tipster A promovido a proprietário');
end $$;

reset role;
select set_config('request.jwt.claims', '{"email":"a@exemplo.pt"}', true);
set local role authenticated;
select testes.ok(public.e_proprietario(), 'A promovido é proprietário');
select testes.ok((public.admin_painel_estado() -> 'autores' ->> 'total')::int = 3, 'A promovido acede ao painel');
reset role;
select set_config('request.jwt.claims', '{"email":"ocadernodeapostas@gmail.com"}', true);
set local role authenticated;
select testes.ok((public.admin_definir_papel((select id from public.autores where slug = 'tipster-a'), 'tipster') ->> 'papel') = 'tipster', 'A despromovido a tipster');
reset role;
select set_config('request.jwt.claims', '{"email":"a@exemplo.pt"}', true);
set local role authenticated;
select testes.ok(not public.e_proprietario(), 'A despromovido deixa de ser proprietário');
select testes.erro($$select public.admin_painel_estado()$$, '42501', 'A despromovido sem painel');

-- Tipster A: só as suas; sem Plataforma
select testes.ok((public.admin_guardar_versao(10) ->> 'numero')::int = 10, 'tipster guarda versão da sua edição');
select testes.erro($$select public.admin_guardar_versao(12)$$, '42501', 'tipster não guarda versão de edição de outro');
select testes.erro($$select public.admin_eliminar_edicao(11)$$, '42501', 'tipster não envia edição publicada para lixeira');
select testes.erro($$select public.admin_listar_lixeira()$$, '42501', 'tipster não lista lixeira');
select testes.erro($$select public.admin_restaurar_edicao(10)$$, '42501', 'tipster não restaura lixeira');
select testes.erro($$select public.admin_eliminar_definitivamente(10, '10')$$, '42501', 'tipster não elimina definitivamente');
select testes.erro($$select public.admin_listar_versoes(10)$$, '42501', 'tipster não lista versões');
select testes.erro($$select public.admin_restaurar_versao(1)$$, '42501', 'tipster não restaura versões');
select testes.erro($$select public.admin_listar_auditoria()$$, '42501', 'tipster não lê auditoria');
select testes.erro($$select public.admin_listar_definicoes()$$, '42501', 'tipster não lista definições');
select testes.erro($$select public.admin_guardar_definicao('aviso_global', '{}'::jsonb)$$, '42501', 'tipster não guarda definições');
select testes.erro($$select public.admin_pesquisar('plataforma')$$, '42501', 'tipster não pesquisa na Plataforma');
select testes.erro($$select public.admin_definir_papel((select id from public.autores where slug = 'tipster-a'), 'proprietario')$$, '42501', 'tipster não altera papéis');

reset role;

-- Tipster B envia o seu rascunho para a lixeira (permitido); não restaura.
select set_config('request.jwt.claims', '{"email":"b@exemplo.pt"}', true);
set local role authenticated;
select testes.ok((public.admin_eliminar_edicao(12) ->> 'eliminado')::boolean, 'tipster B envia o seu rascunho para a lixeira');
select testes.erro($$select public.admin_restaurar_edicao(12)$$, '42501', 'tipster não restaura da lixeira');
reset role;

-- Proprietário restaura a edição de B; depois elimina a 11 (com e sem talões)
select set_config('request.jwt.claims', '{"email":"ocadernodeapostas@gmail.com"}', true);
set local role authenticated;
select testes.erro($$select public.admin_guardar_versao(12)$$, '22023', 'edição na lixeira recusa versão');
select testes.ok((public.admin_restaurar_edicao(12) ->> 'restaurado')::boolean, 'proprietário restaura edição de B');
select testes.ok((public.admin_eliminar_edicao(11) ->> 'eliminado')::boolean, 'proprietário envia edição publicada 11 para lixeira');
select testes.erro($$select public.admin_eliminar_definitivamente(11, '12')$$, '22023', 'confirmação errada recusada');
select testes.erro($$select public.admin_eliminar_definitivamente(11, '11')$$, '23503', 'eliminação definitiva recusada com talões de leitores');
select testes.ok(exists (select 1 from public.editions where numero = 11), 'edição 11 mantém-se após recusa');
select testes.ok(exists (select 1 from public.tips where id = 'P20'), 'palpite P20 mantém-se após recusa');
reset role;

delete from public.bets where tip_id = 'P20';

select set_config('request.jwt.claims', '{"email":"ocadernodeapostas@gmail.com"}', true);
set local role authenticated;
select testes.ok((public.admin_eliminar_definitivamente(11, '11') ->> 'eliminado_definitivamente')::boolean, 'eliminação definitiva sem talões');
select testes.ok(not exists (select 1 from public.editions where numero = 11), 'edição 11 apagada');
select testes.ok(not exists (select 1 from public.tips where id = 'P20'), 'palpite P20 apagado');
reset role;

select testes.ok((select count(*) from public.auditoria where edicao_id = 11 and (dados_antes is not null or dados_depois is not null)) = 0, 'auditoria da edição 11 sem conteúdo após eliminação definitiva');
select testes.ok(exists (select 1 from public.auditoria where acao = 'edicao.eliminada_definitivamente' and edicao_id = 11), 'auditoria mantém registo da eliminação definitiva');
select testes.ok(exists (select 1 from public.auditoria where acao = 'edicao.versao_restaurada' and edicao_id = 10), 'auditoria regista reposição de versão');
select testes.ok(exists (select 1 from public.auditoria where acao = 'edicao.eliminada' and edicao_id = 10), 'auditoria regista envio para lixeira');
select testes.ok(exists (select 1 from public.auditoria where acao = 'edicao.restaurada' and edicao_id = 10), 'auditoria regista restauro');
select testes.ok(exists (select 1 from public.auditoria where acao = 'palpite.apagado' and edicao_id = 11), 'auditoria regista palpites apagados');
select testes.ok(exists (select 1 from public.auditoria where acao = 'autor.papel_alterado'), 'auditoria regista alteração de papel');

-- Definições internas não públicas ficam escondidas do público
insert into public.definicoes (chave, valor, publico) values ('interna_teste', '{"x":1}'::jsonb, false);

select set_config('request.jwt.claims', '{"email":"ocadernodeapostas@gmail.com"}', true);
set local role authenticated;
select testes.ok(jsonb_array_length(public.admin_listar_definicoes()) = 3, 'proprietário vê também definições internas');
reset role;

select set_config('request.jwt.claims', '{}', true);
set local role anon;
select testes.ok((select count(*) from public.definicoes) = 2, 'público só vê definições públicas');
select testes.ok(not exists (select 1 from public.definicoes where chave = 'interna_teste'), 'definição interna escondida do público');
select testes.erro($$insert into public.definicoes (chave, valor, publico) values ('hack', '{}'::jsonb, true)$$, '42501', 'público não escreve definições');
reset role;

rollback;
