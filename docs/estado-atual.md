# Estado atual — handoff para nova sessão

Atualizado: 31/12/2026. Último commit de código em `main`: `0d4529d` (site público e pré-visualização com secções por modalidade, filtro com `Todas` por omissão, URL partilhável `?modalidade=...` no site público e filtro local na pré-visualização; commits anteriores: `6ca6a57` site público e pré-visualização agrupam os palpites por evento, `01e86cd` editor com vários palpites no mesmo evento agrupados por evento, aviso de repetidos no mesmo mercado/seleção, botões **Adicionar palpite neste evento** e **Adicionar novo evento**, `37ba8bc` docs do agrupamento no editor, `46ade47` docs do site uniforme, `9865de5` site público com tipografia/grelha uniformes incluindo Destaque, `84cfc18` palpites em acordeão, botões Sugerir manchete, Sugerir intro e Sugerir estrutura da tese junto aos campos, sugestões de manchete/intro, sugestões de Seleção por mercado, modalidades restringidas a Futebol, NBA, Hóquei no gelo e Ténis com migração 12 e catálogo reduzido a 58 competições, catálogo `competicoes`/migração 11, validação de Evento, opções de Risco, migrações 8–10 e liquidação 053).
Manter este ficheiro curto e atualizado no fim de cada tarefa relevante.

## Onde está o projeto

- Site: <https://coisasdobrilha.github.io/o-caderno/> (GitHub Pages, branch `main`; cada push publica em ~1 min).
- Supabase: projeto `skyfofmohhwmkhmkjhnt`, região `eu-west-1` (Irlanda, UE). Chave pública apenas em `config.js`; `service_role` nunca no browser nem no repositório.
- Cópia de emergência: `data.js` (atualizada pelo workflow `.github/workflows/atualizar-data.yml`, diariamente às 03:17 UTC, ou por `workflow_dispatch`).
- Backups: `C:\Users\Brilhante\OneDrive\Backups\o-caderno`, tarefa diária `O Caderno - backup diario` às 02:00; runbook em `supabase/BACKUPS.md`.
- Ferramentas: Node 18, Playwright (só dev/CI), PostgreSQL 18 local em `C:\Program Files\PostgreSQL\18\bin`. O site continua estático, sem build.

## Feito e validado (não repetir)

- Fase 1, Fase 2b (contas de leitor + Livro sincronizado), Plataforma, exportar/restaurar JSON, agendamento, autores e RLS por autor.
- Endurecimento H0/H1: escape XSS, CSP em `<meta>` + `tema.js`, testes Node, E2E Playwright, testes SQL/RLS no CI, `scripts/verificar-backup.ps1`, gravação atómica (`000007`), guia de tipsters e pré-visualização no `/admin`, `data.js` automático com faixa de cópia de emergência.
- **Bug do palpite 053 (edição 16, CS Marítimo – SC Braga) corrigido no repositório e publicado:**
  - “Registar no talão” só aparece em palpites `pendente` de edições com data `>= hoje` em `Europe/Lisbon`; caso contrário mostra “Registo encerrado · aguarda liquidação” (pendente) ou o carimbo (liquidado).
  - Removida a liquidação local de demonstração e o override `caderno.v1.resultados` (limpo no arranque).
  - Migração `supabase/migrations/20261230000008_taloes_so_abertos.sql`: `palpite_publico()` exige palpite `pendente`, edição pública/não eliminada/já visível e `e.data >= (now() at time zone 'Europe/Lisbon')::date`.
  - Validação: Node 17/17, E2E 24/24, suite SQL com migrações 1–8 verde, CI verde. Site publicado já tem `app.js?v=bbc5050f5c`.
- **Modalidades, competições e mercados nos palpites (30/12/2026):**
  - Novo catálogo partilhado `catalogo.js` (atualmente só Futebol, NBA, Hóquei no gelo e Ténis — ver restrição de 31/12/2026), com competições e mercados por modalidade.
  - No `/admin`, o palpite passa a ter **Modalidade**, **Competição** e **Mercado** em listas que se ajustam à modalidade; **Outro (escrever)…** permite valores fora da lista e edições antigas mantêm o valor original. Ao escolher o **Mercado**, o campo **Seleção** sugere automaticamente as possibilidades desse mercado (via `CATALOGO.selecoesDe` e `<datalist>`, mantendo texto livre para jogadores/linhas/valores antigos).
  - A modalidade é guardada em `tips.modalidade`, aparece no site/preview/recibo e é preservada na gravação atómica, versões e exportação/importação de conteúdo. Migração `supabase/migrations/20261230000009_modalidade_palpites.sql` (idempotente) adiciona a coluna e atualiza as RPCs.
  - Validação local à data: Node 19/19, E2E 25/25, suite SQL com migrações 1–9 verde.
  - **Migrações 8 e 9 aplicadas no projeto online a 30/12/2026** (autorização do proprietário): verificada a coluna `tips.modalidade` preenchida nos 3 palpites existentes (todos `Futebol`), `admin_guardar_edicao`/`admin_exportar_conteudo`/`admin_importar_conteudo` com modalidade e `palpite_publico` atualizado.
  - **Validação do campo Evento e mensagens da plataforma (30/12/2026):**
    - Novo `validacao.js`: nas modalidades de confronto o evento exige `Equipa A – Equipa B` (aceita `-`, `–`, `—`, `vs` e `v` e normaliza para `–`); valores históricos fora da lista mantêm texto descritivo; limites de 3–120 caracteres e lados de 2–60; sem quebras de linha nem lados iguais.
    - O `/admin` mostra ajuda e erro inline junto ao campo Evento; a RPC/trigger `20261230000010_validacao_evento.sql` aplica a mesma regra na base de dados (aplicada em produção a 30/12/2026).
    - Todos os `window.confirm`/`prompt` do `/admin` e do Livro foram substituídos por diálogos próprios (`#dialogo-acao`) na linguagem visual do Caderno; erros de campo usam `.campo-erro`.
    - Validação local final: Node 22/22, E2E 28/28, suite SQL com migrações 1–11 verde (testes 01–07).
  - Campo **Risco** no `/admin` mostra as opções com iniciais maiúsculas: **Baixo**, **Médio** e **Alto** (os valores guardados continuam `baixo`/`médio`/`alto`).
  - **Catálogo de competições na base de dados (30/12/2026):** tabela `public.competicoes` com ID estável, modalidade, nome atual, aliases, ativo e ordem (106 competições semeadas; 58 após a migração 12); `tips.competicao_id` liga os palpites ao catálogo e `tips.competicao` continua a ser o snapshot histórico da data da publicação. Gestão/renomeação em **Plataforma → Competições** (só proprietário). Renomear não altera palpites antigos; novos palpites usam o nome atual. Migração `20261230000011_competicoes.sql` aplicada em produção a 30/12/2026 (2 de 3 palpites existentes associados automaticamente; o restante mantém snapshot sem ID). UI/editor com fallback para `catalogo.js` se a tabela não existir.
  - **Modalidades restringidas a quatro (31/12/2026):** o editor, o catálogo `catalogo.js`, a validação e a base de dados só aceitam **Futebol, NBA, Hóquei no gelo e Ténis** (a opção de modalidade "Outro" foi removida; competição e mercado continuam a aceitar "Outro (escrever)…"). O catálogo `competicoes` ficou com 58 competições (25 Futebol, 10 NBA, 10 Hóquei no gelo, 13 Ténis). Migração `20261231000012_modalidades_permitidas.sql` aplicada em produção a 31/12/2026: limpeza das competições das modalidades retiradas, restrição na coluna/RPC e validação de Evento por confronto direto para as quatro. Palpites existentes (todos Futebol) não foram alterados.
  - **Sugestões de Seleção por mercado (31/12/2026):** ao escolher o **Mercado** no editor, o campo **Seleção** passa a mostrar as possibilidades desse mercado num `<datalist>` (ex.: `Sim`/`Não` em Ambas Marcam, `Casa`/`Empate`/`Fora` em Resultado Final, `Mais de 2,5`/`Menos de 2,5` em Total de Golos), continuando a aceitar texto livre e valores históricos; funciona também com mercado personalizado (“Outro (escrever)…”) quando o texto corresponde a um mercado conhecido. Mapa em `catalogo.js` (`selecoesDe`), usado por `admin.js`. Alteração apenas de browser (sem migração).
  - **Sugestões junto aos campos (31/12/2026):** **Sugerir manchete** e **Sugerir intro** ficam junto aos respetivos campos (sem scroll até ao topo) e geram um rascunho determinístico a partir dos palpites (evento, competição, seleção, mercado, odd e tese do palpite em destaque; lista as restantes entradas). Cada campo só é preenchido se estiver vazio; se já tiver texto, pede confirmação para substituir. Cada palpite tem **Sugerir estrutura** na **Tese** (esqueleto com `Contexto`/`Confronto`/`Valor` e checklist de forma recente, confronto direto, ausências/lesões, motivação e valor da odd face ao risco), sem inventar factos. Validação local: Node 25/25, E2E 29/29, `atualizar-data.js --validar-local` válido. Alteração apenas de browser (sem migração).
  - **Palpites em acordeão (31/12/2026):** no editor, cada palpite fica fechado num resumo (destaque, evento, seleção, odd e estado) e só um abre de cada vez; **Adicionar palpite** abre o novo, guardar com erros abre o primeiro palpite inválido, e o resumo atualiza-se à medida que se escreve. Reduz o scroll em edições com vários palpites. Validação local: Node 25/25, E2E 30/30, `atualizar-data.js --validar-local` válido. Alteração apenas de browser (sem migração).
  - **Palpites uniformes no site (31/12/2026):** no site p?blico, todos os palpites usam a mesma tipografia (t?tulo e tese) e a mesma grelha de duas colunas, incluindo o palpite marcado como **Destaque** (que deixa de ter t?tulo/tese maiores e coluna de dados mais estreita). O campo Destaque continua dispon?vel no editor para as sugest?es de manchete/intro. Valida??o local: Node 25/25, E2E 31/31, `atualizar-data.js --validar-local` v?lido. Altera??o apenas de browser (sem migra??o).
  - **Vários palpites no mesmo evento (31/12/2026):** o editor agrupa os palpites por **evento** (modalidade + competição + evento partilhados no topo do bloco) e cada palpite tem só os campos próprios (ID, unidades, odd, mercado, seleção, risco, hora, estado, destaque, tese e nota). Botões **Adicionar palpite neste evento** e **Adicionar novo evento**; editar os campos do evento atualiza todos os palpites desse grupo; remover o último palpite remove o evento. Palpites com o mesmo mercado e seleção no mesmo evento são permitidos, com aviso inline no cabeçalho e junto à seleção. Ao abrir uma edição existente, os palpites são agrupados automaticamente pela chave do evento. Nada muda na base de dados (cada palpite continua uma linha independente em `tips`), nas RPCs ou na exportação/importação. Validação local: Node 25/25, E2E 33/33, `atualizar-data.js --validar-local` válido. Alteração apenas de browser (sem migração).
  - **Palpites agrupados por evento no site público (31/12/2026):** o site público e a pré-visualização do editor agrupam os palpites pelo evento (`modalidade + competição + evento`, preservando a ordem da primeira ocorrência): o cabeçalho do evento aparece uma vez (modalidade · competição, nome do evento e contagem quando há mais de um palpite) e cada palpite fica por baixo como cartão próprio (n.º, unidades, mercado, seleção, odd, risco, tese, estado/registo e nota), mantendo o registo no talão por palpite. Em edições com um só palpite o aspeto mantém-se; em eventos com vários palpites o nome do evento não se repete. O campo Destaque mantém-se por palpite e o destaque visual uniforme. Sem alterações à base de dados, RPCs ou exportação/importação. Validação local: Node 25/25, E2E 34/34, `atualizar-data.js --validar-local` válido. Alteração apenas de browser (sem migração).
  - **Filtro por modalidade no site e na pré-visualização (31/12/2026):** em edições com mais de uma modalidade, o site público e a pré-visualização agrupam os palpites em secções por modalidade (pela ordem da primeira ocorrência) e mostram uma barra de filtro no topo com contagens (`Todas` por omissão e uma opção por modalidade). Clicar numa modalidade mostra apenas essa secção, com `aria-pressed` no botão ativo e o foco mantido; as restantes ficam no HTML com `hidden` (continuam a aparecer na impressão). No site público a escolha fica no URL como `?modalidade=...` antes do `#` (ex.: `?modalidade=T%C3%A9nis#/hoje`), sobrevive a atualização/navegação e pode ser partilhada; clicar em **Todas** remove o parâmetro e uma modalidade inválida no URL cai em **Todas**. Na pré-visualização o filtro é local e não altera o URL. Edições com uma só modalidade mantêm o aspeto anterior (sem barra nem secções). Sem alterações à base de dados, RPCs ou exportação/importação. Validação local: Node 25/25, E2E 37/37, `atualizar-data.js --validar-local` válido. Alteração apenas de browser (sem migração).
  - **Palpite 053 liquidado como `perde` no projeto online a 30/12/2026** (edição 16, CS Marítimo 0-2 SC Braga): nota de estado `Resultado final: CS Marítimo 0-2 SC Braga. Palpite perdido.` guardada pela RPC do `/admin`, com auditoria e versão anterior preservada; `data.js` atualizado a partir do conteúdo público.
- Decisões do proprietário (30/12/2026): H0.2 alojamento adiado (mantém GitHub Pages); H0.6 segunda cópia fora do OneDrive adiada; H0.7 testes em telemóvel físico adiados; H0.5 ensaio local de restauro concluído, falta projeto Supabase novo real.
- Scripts úteis: `scripts/backup.ps1`, `scripts/decifrar-backup.ps1`, `scripts/verificar-backup.ps1`, `scripts/copiar-frase-backup.ps1`, `scripts/atualizar-data.js`.

## Pendente — ações do proprietário / produção

1. **H0.5:** repetir o restauro de ensaio num projeto Supabase novo real (exige `npx supabase login` interativo ou `SUPABASE_ACCESS_TOKEN`; CLI sem sessão na última tentativa), registar no livro de restauros em `supabase/BACKUPS.md` e apagar o projeto de ensaio.
2. **H0.6:** passar a frase-senha GPG do DPAPI para telemóvel/gestor de palavras-passe externo com `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\copiar-frase-backup.ps1` e depois `-Limpar`. Segunda cópia encriptada fora do OneDrive continua adiada.
3. **H1.4:** `disable_signup: true` na Supabase (API ainda devolvia `false`); DPA do GitHub indisponível (404/500) a rever; captura do dashboard da região; logs/limites Brevo; revisão jurídica (`docs/revisao-juridica.md`).
4. **H0.7:** testes em iPhone/Android reais adiados; guia em `docs/testes-telemovel.md`.
5. **H1.5:** validação com 10–20 leitores reais por iniciar.
6. **H0.2 / H2:** decisão de alojamento adiada; H2.1/H2.3/H2.4/H2.5 dependem de volume, prioridade ou pessoa de confiança; Fase 4 (subscrições/pagamentos) adiada.

## Cuidados com segredos

- Nunca colar ou guardar no repositório/chat: `service_role`, tokens da Supabase/GitHub, frase-senha GPG ou conteúdo do DPAPI.
- A chave em `config.js` é a pública (`sb_publishable_...`), própria para o browser.
- Se a CLI da Supabase for autenticada, confirmar antes de aplicar migrações em produção e nunca usar `seed.sql` por cima de dados reais.

## Verificação antes de push

```powershell
node scripts/atualizar-data.js --validar-local
node --test tests/*.test.js
npx playwright test --reporter=list
```

Testes SQL: aplicar `supabase/tests/00_bootstrap.sql`, as migrações `000001`–`000012` e `supabase/tests/01`–`08` numa base PostgreSQL vazia (como no job `testes-sql` do CI). O CI `.github/workflows/validar.yml` corre `validar`, `testes-e2e` e `testes-sql`.

## Como começar a nova sessão

Abrir sessão nova nesta pasta e dizer algo como:

> Lê `docs/estado-atual.md` (e só o detalhe necessário do resto). Estado: commit `bf0bfb2`, CI verde. Quero agora: [tarefa concreta]. Critério de aceitação: [o que tem de ficar verdadeiro]. Podes atualizar testes/docs afetados, fazer commit e push sem pedir confirmação; só pergunta se houver decisão de produto/legal/produção.

No fim da tarefa, atualizar este ficheiro com o novo commit, o que mudou e as pendências.
