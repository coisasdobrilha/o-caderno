-- O Caderno — dados iniciais (opcional, mas recomendado)
-- Copia para a base de dados a edição n.º 13 já publicada no site estático,
-- assinada pelo autor proprietário (criado na migração 20261227000003_autores.sql).
-- Correr no SQL Editor do Supabase depois de TODAS as migrações por ordem.
-- Pode ser corrido mais de uma vez.

insert into public.editions (numero, autor_id, data, hora, manchete, intro, nota, publicado, publicado_em)
select
  13,
  ae.autor_id,
  '2026-12-26',
  '19:20',
  'Uma entrada para fechar o Boxing Day: o City em Newcastle.',
  'O Boxing Day fecha-se no St. James'' Park, com o Newcastle a receber o Manchester City às 20:00. É a única entrada da edição: uma unidade no City, risco médio, no jogo que opõe a equipa mais em forma à equipa com mais qualidade.',
  'O Newcastle não manteve a baliza a zero em casa esta época para o campeonato.',
  true,
  '2026-12-26T19:20:00Z'
from public.admin_emails ae
where ae.papel = 'proprietario'
order by (ae.email = 'ocadernodeapostas@gmail.com') desc, ae.email
limit 1
on conflict (numero) do nothing;

insert into public.tips (
  id, edicao, ordem, destaque, unidades, modalidade, competicao, evento, mercado, selecao,
  odd_ref, hora_ref, risco, tese, estado, nota_estado
)
values (
  '050',
  13,
  0,
  true,
  1,
  'Futebol',
  'Premier League',
  'Newcastle – Manchester City',
  'Resultado Final',
  'Manchester City',
  1.88,
  '19:20',
  'médio',
  'O Newcastle chega com quatro vitórias nos últimos seis jogos, mas em casa só ganhou dois dos oito que disputou na liga. O Manchester City é terceiro classificado, marca quase dois golos por jogo fora e venceu cinco dos últimos sete confrontos entre os dois. A 1.88, a diferença de qualidade paga o risco médio.',
  'ganha',
  'Resultado final: Newcastle 1–2 Manchester City (Haaland 17'', Murphy 41'', Doku 44''). Palpite ganho.'
)
on conflict (id) do nothing;
