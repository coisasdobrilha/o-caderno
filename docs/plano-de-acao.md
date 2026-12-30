# Plano de ação — fechar fragilidades e consolidar a plataforma

Plano prioritário para corrigir os pontos levantados na avaliação da plataforma: segurança, verificação em produção, continuidade dos backups, testes, integridade dos dados, conformidade, desempenho, usabilidade e evolução do produto.

**Princípios:** manter custo zero, sem dependências de runtime desnecessárias, sem pedidos externos no site público e sem expor segredos no browser ou no repositório. Cada tarefa só fecha quando cumprir o critério de aceitação indicado.

**Legenda:** `P0` bloqueador; `P1` importante antes de crescer; `P2` melhoria com evidência; `P3` condicional, só com justificação.

## Estado (30/12/2026)

- **Feito no repositório e no CI:** H0.1 (escape de todos os campos editoriais no site público + testes de regressão), H1.1 (testes SQL/RLS `01`–`05` + job PostgreSQL no CI, verde em `main` a 29/12/2026), H1.2 (24 testes E2E Playwright em `tests/e2e/`, incluindo viewports de telemóvel 390×844 e 412×915 com toque, Supabase simulado e job `testes-e2e` no CI, verdes em `main` a 30/12/2026), H1.3 (migração `20261230000007_gravacao_atomica.sql` com `admin_guardar_edicao`, integração no `/admin` e testes `05`), parte de H0.2 (CSP em `<meta>`, `tema.js` externo, `_headers` pronto e [`alojamento-e-csp.md`](alojamento-e-csp.md)), parte de H0.6 (`scripts/verificar-backup.ps1`, opções da tarefa e runbook em [`supabase/BACKUPS.md`](../supabase/BACKUPS.md)), parte de H1.4 (política de privacidade com Brevo e Microsoft/OneDrive, [`rgpd-fornecedores.md`](rgpd-fornecedores.md), DPAs/termos arquivados fora do repositório em `OneDrive\Documentos\O Caderno\DPAs` e checklist [`revisao-juridica.md`](revisao-juridica.md)) e H1.6 (guia [`guia-tipsters.md`](guia-tipsters.md), pré-visualização “Pré-visualizar como leitor” no editor, avisos reforçados de alterações por guardar e erros de publicação; validado por um tipster novo a publicar uma edição de teste em menos de 15 minutos) e H2.2 (cópia de emergência `data.js` regenerada diariamente pelo workflow `.github/workflows/atualizar-data.yml` a partir do conteúdo público, com validação, recusa de regressões, faixa discreta no site e testes Node/E2E offline).
- **Validado no projeto online (29/12/2026):** migrações 6 e 7 aplicadas; H0.3 (exportar/reimportar idempotente, auditoria e JSON inválido recusado), H0.4 (isolamento dos tipsters reais `rubalex`/`spoty`, leitor só com perfil/talões próprios e sem RPCs de administração) e H1.3 (gravação atómica, conflito `40001`, versões `guardar`, `23503`/`23505`/`22023` atómicos e talões recusados em edição agendada até ficar pública).
- **Corrigido no repositório (30/12/2026, bug do palpite 053):** o registo de talões fecha quando o palpite está liquidado ou a edição tem data anterior a hoje em `Europe/Lisbon`; o Livro deixou de ter liquidação local de demonstração e o estado público é a única fonte de verdade; o site mostra "Registo encerrado · aguarda liquidação" em palpites antigos ainda pendentes; a migração `20261230000008_taloes_so_abertos.sql` (idempotente) aplica a mesma regra em `palpite_publico()` e os testes Node/E2E/SQL cobrem o caso. **Migração 8 aplicada no projeto online a 30/12/2026 (autorizada pelo proprietário) e palpite 053 liquidado como `perde` no `/admin` com nota de estado; `data.js` atualizado.**
- **Validado localmente (30/12/2026):** ensaio de restauro (H0.5) num cluster PostgreSQL 18 temporário - bootstrap + migrações 1-7 (a 8 foi adicionada depois e é coberta pelos testes SQL) + `truncate` + `dados.sql` do backup `o-caderno-20261230-020023.zip.gpg` em `--single-transaction`; contagens iguais às do manifesto, funções de capacidade `true`, `anon` sem acesso a `admin_emails` e leitor só com dados próprios. Verificação de saúde do backup passou (`verificar-backup.ps1`, tarefa com último resultado `0` e `StartWhenAvailable`).
- **Pendente em produção / pelo proprietário:** criar um projeto Supabase novo (UE) e repetir lá o restauro de ensaio (H0.5; CLI ainda sem token visível — falta `npx supabase login` num terminal interativo ou `SUPABASE_ACCESS_TOKEN`); guardar a frase-senha GPG num gestor de palavras-passe fora do PC (helper `scripts/copiar-frase-backup.ps1` pronto) — segunda cópia encriptada fora do OneDrive adiada pelo proprietário a 30/12/2026 (H0.6); testes em iPhone e Android reais adiados para mais tarde (H0.7 — viewports de telemóvel e guião [`testes-telemovel.md`](testes-telemovel.md) prontos); decisão de alojamento adiada — mantém-se GitHub Pages com CSP em `<meta>` (H0.2); fechar registo por password na Supabase, confirmar DPA do GitHub, rever logs Brevo e revisão jurídica (H1.4); H1.5 por iniciar.

---

## Resumo por horizonte

| Horizonte | Período | Objetivo | Bloqueia |
| --- | --- | --- | --- |
| **H0 — Fechar riscos** | 0–2 semanas | Segurança, verificação live, backups recuperáveis | Convidar mais tipsters ou importar conteúdo externo |
| **H1 — Qualidade e validação** | 2–6 semanas | Testes repetíveis, gravação atómica, RGPD, testes com leitores | Crescimento organizado e mais automação |
| **H2 — Crescer com evidência** | 2–3 meses | Desempenho, descoberta/partilha, onboarding, métricas | Investir em aquisição ou novas fases |
| **H3 — Evolução condicional** | 3–6+ meses | PWA, notificações, liquidação automática, subscrições | Só depois dos gates definidos abaixo |

---

## H0 — Fechar riscos (0–2 semanas)

### H0.1 — Corrigir XSS armazenado no site público `P0`

**Problema:** em `app.js`, campos editoriais (manchete, intro, tese, evento, seleção, mercado, biografia, nome do autor, notas) são inseridos em `innerHTML` sem escape. Como o site público e o `/admin` partilham a mesma origem, um conteúdo injetado pode ler tokens guardados no `localStorage`, incluindo sessões de administração.

**Passos:**
1. Fazer uma auditoria a todos os pontos de `app.js` que usam `innerHTML`/interpolação de HTML.
2. Escapar todos os campos vindos da base de dados com `escaparHtml` ou construir essas partes com `textContent`/DOM.
3. Confirmar que `admin.js` mantém escape consistente em todos os campos e resumos.
4. Adicionar um teste de regressão que introduza HTML/atributos de evento nos campos editoriais e verifique que são apresentados como texto simples.
5. Revisar os campos de definições, nomes de autores, slugs e URLs para garantir que não abrem vectores equivalentes.

**Critério de aceitação:** nenhum campo editorial ou de autor é interpretado como HTML no site público; teste de regressão cobre o caso; `node --check` e restantes verificações do CI passam.

**Esforço indicativo:** 0,5–1 dia.

### H0.2 — Ativar CSP e isolar o admin `P0` (com decisão de alojamento)

**Problema:** o GitHub Pages ignora `_headers`; não há CSP ativa. O `/admin` e o site público partilham origem, ampliando o impacto de qualquer XSS.

**Passos:**
1. Decidir se o site passa para **Cloudflare Pages** ou **Netlify** (planos gratuitos) para aplicar `_headers` com CSP, HSTS, `X-Content-Type-Options`, `Referrer-Policy` e `Permissions-Policy`.
2. Retirar o script inline do tema em `index.html`/`admin.html` para um ficheiro externo, eliminando a necessidade de `'unsafe-inline'` na CSP.
3. Definir a CSP mínima: `default-src 'self'`; `connect-src` apenas para a Supabase; `font-src 'self'`; `img-src 'self' data:`; `frame-ancestors 'none'`; `form-action 'none'`; sem `unsafe-inline` em scripts.
4. Se for escolhido domínio próprio, avaliar separar o admin num subdomínio (ex.: `admin.exemplo.pt`) para isolar o `localStorage`.
5. Atualizar Redirect URLs na Supabase e testar login de autor e de leitor no novo endereço.

**Critério de aceitação:** cabeçalhos de segurança ativos e verificados em produção; login e leitor funcionam após a mudança; nenhum pedido externo novo é introduzido.

**Dependência:** decisão do proprietário sobre manter GitHub Pages (aceitando risco mitigado por escape) ou migrar para Cloudflare Pages/Netlify.

**Esforço indicativo:** 0,5–1 dia.

### H0.3 — Fechar verificação live da migração 6 `P0`

**Problema:** a exportação/importação de conteúdo está implementada e testada localmente, mas a migração `20261229000006_exportar_restaurar.sql` ainda não está aplicada no projeto online.

**Passos:**
1. Aplicar a migração no SQL Editor da Supabase e confirmar `select public.plataforma_conteudo_ativa();` → `true`.
2. Abrir **Plataforma → Conteúdo**, exportar o JSON e confirmar autores, definições, edições e palpites.
3. Reimportar o mesmo ficheiro em modo **Atualizar** e confirmar “sem alterações”, sem versões novas.
4. Testar um erro de validação com um JSON deliberadamente inválido e confirmar que nada muda.
5. Confirmar que os registos `conteudo.exportado` e `conteudo.importado` aparecem na Auditoria.

**Critério de aceitação:** migração aplicada, idempotência confirmada, auditoria registada e checklist do `README.md` atualizado.

**Esforço indicativo:** 1–2 horas.

### H0.4 — Confirmar isolamento do tipster e permissões `P0`

**Passos:**
1. Entrar com o tipster real e confirmar que só vê/edita as edições dele.
2. Confirmar que não tem acesso a **Autores**, **Plataforma** nem a edições de outros autores (incluindo rascunhos).
3. Testar desativar e reativar o tipster; confirmar que o acesso é cortado e reposto.
4. Confirmar que um leitor autenticado não consegue ler rascunhos nem chamar RPCs de administração.
5. Registar o resultado no checklist do `README.md`.

**Critério de aceitação:** todas as tentativas de acesso indevido são recusadas; checklist atualizado.

**Esforço indicativo:** 1–2 horas.

### H0.5 — Restauro de ensaio num projeto Supabase novo `P0`

**Passos:**
1. Criar um projeto Supabase novo (região UE) e aplicar as migrações 1-8 por ordem.
2. Não correr `seed.sql`; limpar as linhas de exemplo de `public`.
3. Restaurar o backup mais recente com `psql --single-transaction -v ON_ERROR_STOP=1 -f dados.sql` conforme `supabase/BACKUPS.md`.
4. Confirmar contagens do manifesto e testar: site público, login de leitor com Livro sincronizado, login de proprietário, Plataforma e Conteúdo.
5. Registar data, ficheiro usado, resultado e apagar o projeto de ensaio no fim.

**Critério de aceitação:** restauro completo bem-sucedido e registado; repetição agendada para o próximo trimestre.

**Dependência:** backups diários a funcionar.

**Estado (30/12/2026):** ensaio local feito com o backup `o-caderno-20261230-020023.zip.gpg` num cluster PostgreSQL 18 temporário (bootstrap + extensão de colunas `auth`, migrações 1-7 na altura; hoje o restauro aplica 1-10, `truncate public`, `dados.sql --single-transaction`): contagens iguais às do manifesto (`auth.users=4`, `auth.identities=4`, `editions=3`, `tips=3`, `bets=8`, etc.), `contas_ativas()`, `plataforma_conteudo_ativa()` e `plataforma_ativa()` a `true`, `anon` sem acesso a `admin_emails` e leitor autenticado só com perfil/talões próprios. Falta repetir num projeto Supabase novo real (requer `npx supabase login`/dashboard), registar no livro de restauros e apagar o projeto de ensaio.

**Esforço indicativo:** 2–4 horas.

### H0.6 — Tornar o backup recuperável e monitorizado `P0/P1`

**Problema:** o backup está encriptado e validado na leitura, mas depende de uma única máquina/OneDrive e de segredos DPAPI; uma falha das 02:00 pode passar despercebida.

**Passos:**
1. Guardar a **frase-senha GPG** num gestor de palavras-passe independente do PC (e confirmar que é recuperável sem a máquina).
2. Guardar periodicamente uma **segunda cópia encriptada** fora do OneDrive pessoal (disco externo ou segundo serviço), mantendo a mesma política de retenção/eliminação.
3. Configurar a tarefa do Agendador para **executar logo que possível após uma execução falhada** e confirmar que corre com o PC ligado/sessão iniciada.
4. Criar uma verificação simples de saúde: falha se não existir um `o-caderno-*.zip.gpg` com menos de 36 horas ou se a última execução da tarefa tiver resultado diferente de `0`.
5. Definir rotina trimestral de restauro de ensaio e registo do resultado.

**Critério de aceitação:** frase-senha recuperável fora do PC; duas cópias encriptadas verificadas; verificação de atraso/erro documentada e testada; próximo ensaio de restauro calendarizado.

**Estado (30/12/2026):** tarefa diária ativa com `StartWhenAvailable`, repetição (3× a cada 10 min) e limite de 1 h; último backup `o-caderno-20261230-020023.zip.gpg` com resultado `0`; `verificar-backup.ps1` testado; procedimento da segunda cópia e do próximo ensaio trimestral documentado em [`supabase/BACKUPS.md`](../supabase/BACKUPS.md). Falta guardar a frase-senha num gestor fora do PC e criar a segunda cópia encriptada fora do OneDrive.

**Esforço indicativo:** 1–2 horas de configuração + teste.

### H0.7 — Testes reais no telemóvel `P0`

**Passos:**
1. Percorrer no telemóvel: edição de hoje, arquivo, autores, registo de talão, Livro local, exportação, conta de leitor com ligação mágica, migração de talões locais e páginas legais.
2. Testar também o `/admin` no telemóvel (login, criar rascunho, editar palpite, guardar) ou assumir explicitamente que a edição é só em desktop.
3. Registar problemas de toque, overflow, foco, diálogos e desempenho.
4. Corrigir bloqueadores e repetir.

**Critério de aceitação:** pelo menos os percursos de leitor funcionam sem bloqueios num iPhone e num Android; resultados registados.

**Estado (30/12/2026):** adicionados 3 testes E2E em viewport de telemóvel (390×844 e 412×915, toque, sem overflow horizontal): leitor (edição, talão, Livro, exportação, conta, páginas legais), leitor com ligação mágica e Livro sincronizado, e `/admin` (editor + pré-visualização). Falta a execução em iPhone e Android físicos e o registo de resultados; guião e tabela de registo em [`testes-telemovel.md`](testes-telemovel.md).

**Esforço indicativo:** 2–3 horas.

---

## H1 — Qualidade e validação (2–6 semanas)

### H1.1 — Testes SQL/RLS versionados no repositório `P1`

**Problema:** o teste da migração 6 foi executado apenas num PostgreSQL temporário e não ficou no projeto.

**Passos:**
1. Criar `supabase/tests/` com testes SQL executáveis numa base nova.
2. Cobrir: RLS por papel (anónimo, leitor, tipster, proprietário), funções de capacidade, numeração, lixeira/versões, contas de leitor, `apagar_conta()` e importação/exportação de conteúdo (casos válidos e inválidos).
3. Adicionar job de CI com serviço PostgreSQL que aplica as migrações 1-8 e corre os testes.
4. Manter os testes determinísticos, sem depender de dados de produção.

**Critério de aceitação:** CI falha se uma regra de RLS/RPC regredir; suite verde em `main`.

**Esforço indicativo:** 2–3 dias.

### H1.2 — Testes de browser/E2E mínimos `P1`

**Passos:**
1. Adicionar Playwright (apenas em desenvolvimento/CI; o site continua sem build).
2. Cobrir os percursos críticos: carregar edição, registar talão local, exportar Livro, login de leitor, login admin, criar/guardar rascunho, publicar, importar JSON inválido.
3. Correr no CI com a base de testes ou um mock controlado.
4. Incluir teste de regressão XSS (conteúdo com HTML aparece como texto).

**Critério de aceitação:** percursos críticos protegidos por testes automáticos; execução estável e rápida.

**Estado (30/12/2026):** feito no repositório e no CI — `playwright.config.js`, `tests/e2e/` (servidor estático local + `supabase-mock.js` sem rede externa) e job `testes-e2e`; 24 testes cobrem os percursos pedidos, conta de leitor, pré-visualização/avisos, XSS, bloqueio de talões em palpites liquidados/edições passadas e viewports de telemóvel (390×844 e 412×915 com toque). Suite local: 24/24; CI `testes-e2e` verde em `main` a 30/12/2026. O site continua sem build nem dependências de runtime.

**Esforço indicativo:** 2–4 dias.

### H1.3 — Gravação atómica de edição e palpites `P1`

**Problema:** guardar no `/admin` faz vários pedidos REST separados; uma falha a meio pode deixar estado parcial. Também não há deteção de edição concorrente.

**Passos:**
1. Criar uma RPC transacional, por exemplo `admin_guardar_edicao(dados, modo)`, que valide edição e palpites, guarde a versão `guardar` antes de alterar e aplique tudo ou nada.
2. Manter as regras de autorização: tipster só nas próprias edições; proprietário em todas; ID de palpite de outra edição continua a falhar.
3. Introduzir deteção simples de concorrência (versão/`atualizado_em` esperado) para avisar em vez de sobrescrever silenciosamente.
4. Adicionar testes SQL/E2E para falhas a meio e para remoção de palpite com `bets` associadas.

**Critério de aceitação:** nenhum estado parcial em caso de erro; concorrência devolve mensagem clara e não perde trabalho.

**Esforço indicativo:** 1–2 dias.

### H1.4 — RGPD, privacidade e fornecedores `P1`

**Passos:**
1. Atualizar a política de privacidade para mencionar **Brevo** (envio de emails) e **Microsoft/OneDrive** (backups encriptados), além de Supabase e GitHub Pages.
2. Confirmar a região UE do projeto Supabase e arquivar/verificar os DPAs aplicáveis (Supabase, Brevo, GitHub/Microsoft).
3. Confirmar se o registo por email/password está fechado na API da Supabase; se não for possível separar, documentar o risco e monitorizar contas.
4. Rever limites de pedidos de ligação mágica e logs da Brevo; ponderar proteção contra abuso se o site abrir ao público.
5. Marcar revisão jurídica dos textos legais com apoio profissional antes de lançamento comercial.

**Critério de aceitação:** política atualizada e publicada; fornecedores e região documentados; pendências legais registadas no checklist.

**Estado (30/12/2026):** política publicada com Brevo e Microsoft/OneDrive; [`rgpd-fornecedores.md`](rgpd-fornecedores.md) com fornecedores, evidências e pendências; DPAs/termos da Supabase, Brevo e Microsoft e política/subcontratantes do GitHub arquivados em `C:\Users\Brilhante\OneDrive\Documentos\O Caderno\DPAs`; região `eu-west-1` evidenciada pelo host do pooler; checklist de apoio à revisão jurídica em [`revisao-juridica.md`](revisao-juridica.md). Falta: `disable_signup: true` (API ainda devolve `false`), DPA do GitHub (página oficial 404/500 em 30/12/2026), captura do dashboard da região, revisão dos logs/limites Brevo e revisão jurídica profissional.

**Esforço indicativo:** 2–4 horas + revisão externa.

### H1.5 — Validação com leitores e métricas base `P1`

**Passos:**
1. Sessões de teste com 10–20 leitores usando o guião em `docs/partilha-e-feedback.md`.
2. Medir sem rastreio: contas criadas, contas que registam pelo menos um talão, talões por conta, regresso em 7 dias (contagens agregadas na base), edições publicadas por semana, erros de envio de email.
3. Registar tempo até ao primeiro talão e principais dúvidas.
4. Definir uma linha de base e uma revisão mensal simples.

**Critério de aceitação:** baseline registada; pelo menos 8/10 participantes concluem as tarefas principais sem ajuda; prioridades de UX tiradas dos dados.

**Esforço indicativo:** 1–2 semanas de recolha + 1 dia de análise.

### H1.6 — Onboarding de tipster e pré-visualização `P1/P2`

**Passos:**
1. Escrever um guia curto (1 página) para tipsters: entrar, criar rascunho, agendar, publicar, liquidar e pedir ajuda.
2. Adicionar no editor uma pré-visualização “ver como leitor” antes de publicar (ou abrir a edição em rascunho num modo de leitura seguro).
3. Reforçar avisos de alterações não guardadas e mensagens de erro de publicação.
4. Confirmar que o tipster não vê áreas de administração desnecessárias.

**Critério de aceitação:** um tipster novo publica uma edição de teste sem ajuda em menos de 15 minutos; guia disponível no repositório.

**Estado (30/12/2026):** **concluído.** Guia disponível em [`guia-tipsters.md`](guia-tipsters.md); editor com **Pré-visualizar como leitor** (lê o formulário, escapa tudo, não guarda nem publica), indicador/aviso de alterações por guardar (inclui `beforeunload`), erros de publicação com acção explícita e ligação de ajuda; isolamento do tipster coberto em E2E. Validado com um tipster novo, que publicou uma edição de teste em menos de 15 minutos sem ajuda (confirmado pelo proprietário a 30/12/2026).

**Esforço indicativo:** 1–2 dias.

---

## H2 — Crescer com evidência (2–3 meses)

### H2.1 — Desempenho do arquivo e payload público `P2`

**Problema:** o site público descarrega todas as edições e palpites em cada carregamento, com `no-store`.

**Passos:**
1. Medir o tamanho atual da resposta pública e o tempo de carregamento em 4G simulado.
2. Quando o arquivo se aproximar de ~100–200 edições ou o payload público ultrapassar ~300 KB, dividir: edição atual + resumos do arquivo + detalhe por edição.
3. Adicionar cache HTTP adequado para conteúdo publicado (ETag/`Cache-Control`) sem comprometer atualizações imediatas.
4. Adicionar `preload` da fonte principal e avaliar reduzir variantes de fonte.

**Critério de aceitação:** LCP aceitável em telemóvel intermédio; payload inicial controlado mesmo com arquivo grande.

**Esforço indicativo:** 1–3 dias (condicional ao volume).

### H2.2 — Fallback `data.js` previsível `P2`

**Problema:** `data.js` é uma cópia estática antiga e pode mostrar conteúdo desatualizado se a Supabase falhar.

**Passos:**
1. Adicionar um script seguro para regenerar `data.js` a partir do conteúdo público atual (sem segredos), com validação e sem substituir silenciosamente o arquivo.
2. Definir periodicidade (por exemplo, semanal) ou executar após edições importantes.
3. Se a base falhar, mostrar um aviso discreto de “cópia de emergência” para não induzir em erro.

**Critério de aceitação:** fallback atualizado periodicamente e teste de regressão do modo offline.

**Estado (30/12/2026):** concluído. `scripts/atualizar-data.js` reconstrói `data.js` a partir das edições publicadas e autores públicos (só chave publicável, validação completa, recusa de arquivo vazio ou em regressão sem `--forcar`); o workflow `.github/workflows/atualizar-data.yml` corre diariamente às 03:17 UTC e aceita execução manual com `forcar`; o site mostra a faixa “cópia de emergência” com a data da última atualização; os testes Node (`tests/fallback-data.test.js`) e E2E (`tests/e2e/publico.spec.js`) cobrem o modo offline.

**Esforço indicativo:** 1–2 dias.

### H2.3 — Descoberta, partilha e SEO `P2`

**Problema:** rotas com `#/...` num único HTML têm fraca indexação por edição e metadados genéricos de partilha.

**Passos:**
1. Definir se o crescimento orgânico é prioridade.
2. Se sim, gerar páginas estáticas por edição (ou usar edge/Cloudflare Pages) com `title`, `description`, canonical, Open Graph e sitemap.
3. Manter o SPA ou migrar progressivamente, sem duplicar fontes de verdade.
4. Se não for prioridade, documentar a limitação e não investir agora.

**Critério de aceitação:** cada edição publicada tem URL partilhável com título/descrição próprios e pré-visualização social.

**Esforço indicativo:** 3–5 dias (condicional).

### H2.4 — Continuidade organizacional `P2`

**Passos:**
1. Adicionar um segundo proprietário ativo quando houver pessoa de confiança.
2. Criar runbook de emergência: onde estão as chaves, como restaurar, como desligar manutenção, como responder a incidente.
3. Confirmar que o proprietário consegue recuperar acesso sem depender de um único email/sessão.
4. Rever trimestralmente acessos, backups e checklist.

**Critério de aceitação:** outra pessoa consegue executar restauro e operações básicas seguindo o runbook.

**Esforço indicativo:** 0,5–1 dia.

### H2.5 — Domínio próprio e entregabilidade `P2`

**Passos:**
1. Registar domínio próprio quando fizer sentido (custo anual baixo).
2. Autenticar o domínio na Brevo (SPF/DKIM/DMARC) para melhorar entrega e reduzir spam.
3. Migrar URLs e atualizar Redirect URLs na Supabase.
4. Manter HTTPS e HSTS através do alojamento escolhido.

**Critério de aceitação:** emails de autores e leitores entregues com domínio autenticado; site no domínio próprio sem quebras.

**Esforço indicativo:** 0,5–1 dia + custo do domínio.

---

## H3 — Evolução condicional (3–6+ meses)

Só avançar com os gates definidos abaixo.

### H3.1 — PWA e experiência offline `P3`

- Adicionar manifest/service worker apenas se os dados de telemóvel mostrarem retorno recorrente e necessidade offline.
- Cuidado com cache de conteúdo dinâmico e com o fallback `data.js`.

### H3.2 — Notificações `P3`

- Email ou push para novas edições/palpites apenas se houver base de leitores recorrente.
- Definir consentimento, frequência e opção de cancelamento; evitar custo e spam.

### H3.3 — Liquidação automática de palpites `P3`

- Só com fonte de resultados fiável/licenciada, regras claras de mercados e tratamento de erros/auditoria.
- Manter sempre aprovação ou revisão humana numa primeira fase.

### H3.4 — Subscrições e faturação (Fase 4) `P3`

- Adiar até existir evidência de retenção e valor percebido.
- Antes de construir: definir entidade/fiscalidade, fornecedor de pagamentos, reembolsos, suporte, requisitos legais, Edge Functions para segredos, webhooks idempotentes e entitlement por RLS.
- Critério ilustrativo a definir com o proprietário: 4 semanas consecutivas de uso recorrente, um núcleo estável de leitores ativos e conversão para conta/talões que torne plausível cobrar.

---

## Gates de decisão

| Gate | Condição para avançar |
| --- | --- |
| **Convidar mais tipsters / importar JSON externo** | H0.1, H0.3, H0.4 e H0.6 concluídos |
| **Divulgar publicamente e crescer** | H0 completo + H1.1, H1.3 e H1.4 concluídos |
| **Investir em SEO/performance/PWA** | Métricas de H1.5 recolhidas e prioridade confirmada |
| **Iniciar Fase 4 (subscrições)** | H1 completo, H2.4 concluído e evidência de retenção/valor |

---

## Checklist de acompanhamento

### H0
- [x] H0.1 Corrigir XSS no site público + teste de regressão
- [ ] H0.2 Ativar CSP e isolar o admin — CSP em `<meta>` e `tema.js` feitos e verificados em produção (29/12/2026); falta decidir se mantém GitHub Pages (sem `frame-ancestors`/HSTS) ou migra para Cloudflare Pages/Netlify para aplicar `_headers` (ver [`alojamento-e-csp.md`](alojamento-e-csp.md))
- [x] H0.3 Aplicar migração 6 e testar exportar/reimportar — já aplicada no projeto online e validada (idempotência + auditoria).
- [x] H0.4 Confirmar isolamento de tipster e permissões — validado no projeto online (RLS/RPC, 40001/23503/23505/22023, talões agendados).
- [ ] H0.5 Restauro de ensaio num projeto novo — ensaio local com PostgreSQL 18 concluído (contagens, funções de capacidade e RLS conferidas); falta repetir num projeto Supabase novo real (requer login/dashboard), registar e apagar o projeto.
- [ ] H0.6 Frase-senha recuperável, segunda cópia e alerta de backup — `scripts/verificar-backup.ps1` feito e testado, tarefa com `StartWhenAvailable`/repetição e último resultado `0`; falta guardar frase-senha num gestor de palavras-passe independente do PC e criar segunda cópia encriptada fora do OneDrive.
- [ ] H0.7 Testes reais no telemóvel — 3 testes E2E em viewport de telemóvel adicionados (leitor, Livro sincronizado, `/admin`); falta executar em iPhone e Android físicos e registar.

### H1
- [x] H1.1 Testes SQL/RLS no repositório e CI (testes `01`–`05`, bootstrap e job PostgreSQL; verde em `main` a 29/12/2026)
- [x] H1.2 Testes E2E mínimos - 24 testes Playwright em `tests/e2e/` com Supabase simulado (percursos críticos, conta de leitor, pré-visualização/avisos, XSS, bloqueio de talões em palpites fechados e viewports de telemóvel), job `testes-e2e` no CI; 24/24 verdes localmente a 30/12/2026
- [x] H1.3 Gravação atómica de edições e palpites — migração 7, integração no `/admin`, testes SQL e validação ao vivo a 29/12/2026 (RPC, conflito 40001, versões, 23503/23505/22023, edição agendada)
- [ ] H1.4 RGPD, privacidade e fornecedores — política e [`rgpd-fornecedores.md`](rgpd-fornecedores.md) atualizados; DPAs/termos arquivados fora do repositório e região `eu-west-1` evidenciada; faltam `disable_signup: true`, DPA do GitHub, captura do dashboard, logs Brevo e revisão jurídica ([`revisao-juridica.md`](revisao-juridica.md))
- [ ] H1.5 Validação com leitores e métricas base
- [x] H1.6 Onboarding de tipster e pré-visualização — guia `docs/guia-tipsters.md`, **Pré-visualizar como leitor**, avisos de alterações por guardar e erros de publicação no repositório; validado com um tipster novo a publicar uma edição de teste em menos de 15 minutos (30/12/2026)

### H2
- [ ] H2.1 Desempenho do arquivo e payload público
- [x] H2.2 Fallback `data.js` previsível - `scripts/atualizar-data.js`, workflow diário `.github/workflows/atualizar-data.yml` (03:17 UTC), faixa de cópia de emergência com data e testes Node/E2E offline (30/12/2026)
- [ ] H2.3 Descoberta, partilha e SEO
- [ ] H2.4 Continuidade organizacional
- [ ] H2.5 Domínio próprio e entregabilidade

### H3
- [ ] H3.1 PWA/offline (condicional)
- [ ] H3.2 Notificações (condicional)
- [ ] H3.3 Liquidação automática (condicional)
- [ ] H3.4 Subscrições/faturação (condicional)
