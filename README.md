# O Caderno

Jornal coletivo de apostas: palpites em prosa, contas em linha. Vários tipsters, cada um com assinatura própria, interface só de texto, sem logótipos nem dependências.

**Estado:** online em <https://coisasdobrilha.github.io/o-caderno/>. Edição n.º 13 (26/12/2026) publicada e liquidada (palpite 050, ganha), assinada por Redação. **Fase 1 concluída:** o site lê as edições do Supabase e os autores publicam, agendam, corrigem odds e liquidam em `/admin.html` sem commit nem deploy. O **agendamento de publicação** está ativo (migração `20261227000002_agendamento.sql` aplicada). O **modo de vários autores** está ativo (migração `20261227000003_autores.sql` aplicada). A **Plataforma** do proprietário está ativa (migração `20261227000004_plataforma.sql` aplicada). A **Fase 2b — contas de leitor e Livro sincronizado** está ativa e testada (migração `20261228000005_contas_leitor.sql` aplicada e Redirect URLs configuradas). O backup completo encriptado está configurado e a funcionar: `scripts/backup.ps1` corre todos os dias às 02:00 pelo Agendador de Tarefas para o OneDrive pessoal, com segredos em DPAPI, e o teste de leitura/checksums foi validado (ver [`supabase/BACKUPS.md`](supabase/BACKUPS.md)); falta apenas o restauro de ensaio num projeto Supabase novo. A exportação/importação do conteúdo editorial em JSON (Plataforma → Conteúdo) está implementada na migração `20261229000006_exportar_restaurar.sql` e validada no projeto online (exportar, reimportar idempotente e auditoria), como complemento ao backup completo. O SMTP próprio (Brevo) está configurado na Supabase com o remetente verificado `ocadernodeapostas@gmail.com` (30 emails/hora e intervalo de 60 segundos por utilizador); um tipster fora da equipa recebeu e usou uma ligação mágica. **Endurecimento (H0/H1):** os campos editoriais e de autor são escapados no site público, com testes de regressão em `tests/`; o tema passou para `tema.js` e as páginas têm CSP em `<meta>` (ver [`docs/alojamento-e-csp.md`](docs/alojamento-e-csp.md)); a migração `20261230000007_gravacao_atomica.sql` cria `admin_guardar_edicao` (gravação atómica com deteção de conflitos, já usada pelo `/admin`) e apertou `palpite_publico` para não aceitar talões em edições agendadas; os testes SQL/RLS `supabase/tests/01`-`11` correm num job PostgreSQL do CI; `scripts/verificar-backup.ps1` verifica a saúde do backup; a política de privacidade menciona Brevo e Microsoft/OneDrive (ver [`docs/rgpd-fornecedores.md`](docs/rgpd-fornecedores.md)). As migrações 1 a 15 estão aplicadas no projeto online (a gravação atómica da migração 7 e o isolamento de tipsters/leitor foram validados ao vivo a 29/12/2026; as migrações 8-11 foram aplicadas a 30/12/2026, a 12 e a 13 a 31/12/2026 — esta última adiciona `tips.evento_em` e fecha o registo/edição de talões no início do evento —, a 14 a 02/01/2027 — bloqueia a remoção de talões depois do início/liquidação/prazo e ativa a secção **Por liquidar** no `/admin`, com nota de estado obrigatória — e a 15 a 02/01/2027 — catálogo `mercados` com 49 mercados semeados e 5 mercados personalizados já existentes registados automaticamente, 54 no total, com gestão em **Plataforma → Mercados** —, com `tips.modalidade` preenchida, as RPCs de gravação/exportação/importação confirmadas, o gatilho de validação do evento ativo e o catálogo `competicoes`/`tips.competicao_id` criados e reduzidos às quatro modalidades: Futebol, NBA, Hóquei no gelo e Ténis, com 58 competições). O site já bloqueia no browser o registo em palpites liquidados e em edições cuja data passou (hora de Lisboa), mostrando "Registo encerrado · aguarda liquidação"; o Livro deixou de ter liquidação local de demonstração e o estado público é a única fonte de verdade. Os testes E2E com Playwright (`tests/e2e/`, 64 testes) correm contra o site estático com um Supabase simulado e cobrem os percursos críticos, incluindo XSS; o editor sugere **manchete** e **intro** em conjunto a partir de todos os palpites registados (mostra a proposta para aplicar, sem números, usa manchete temática quando há vários eventos, tem destaque único por edição e avisa quando a edição muda), uma **estrutura para a tese** com checklist, agrupa os **palpites por evento** (vários mercados no mesmo evento sem repetir o evento; palpites repetidos no mesmo mercado e seleção são avisados mas permitidos; **Duplicar** copia o palpite no mesmo evento com ID novo e sem estado nem destaque) e em **acordeão** (um aberto de cada vez, com resumo no cabeçalho), tem **Pré-visualizar como leitor**, avisos de alterações por guardar e o guia rápido [`docs/guia-tipsters.md`](docs/guia-tipsters.md); no site público, cada palpite com talão já registado avisa **Já tens N talão(ões) neste palpite**, o botão passa a **Registar outro talão** e o diálogo lista os talões existentes com **Editar este talão** (abre a edição do anterior) e confirmação explícita para registar outro; no Livro, talões repetidos do mesmo palpite ficam assinalados; no site público e na pré-visualização os palpites do mesmo evento aparecem agrupados debaixo de um único cabeçalho de evento e, quando a edição tem várias modalidades, aparecem em secções por modalidade com filtro no topo (`Todas` por omissão). No site público o filtro fica no URL (`?modalidade=...`), sobrevive à navegação/atualização e pode ser partilhado; na pré-visualização o filtro é local. Cada palpite tem um link direto (`#/palpite/<id>`) e um botão **Copiar link** (partilha nativa no telemóvel quando disponível) que abre a edição completa, faz scroll e destaca o palpite; o link copiado é sempre limpo, sem filtro de modalidade. A edição inclui um bloco **Como ler esta edição** com a legenda de unidades (`1u` = 1% da banca e o equivalente em euros da banca atual, com link para ajustar a banca no Livro), odd de referência, risco e a explicação de que o talão é um registo pessoal; a edição mais recente só aparece como **edição de hoje** quando a data é realmente hoje (caso contrário, **última edição**), e no Livro é possível editar a odd e o valor de cada talão enquanto o evento não tiver começado. O editor tem o campo **Início do evento** (data/hora de Lisboa; obrigatório em palpites novos) que guarda `tips.evento_em`; depois dessa hora o registo e a edição de talões ficam fechados no site, na conta e na base de dados, e o botão de remover o talão desaparece do Livro (a base de dados também recusa a remoção depois do início, da liquidação ou do prazo). Na aba **Edições** do `/admin`, a secção **Por liquidar** lista só palpites pendentes cujo evento já começou e permite liquidar num clique, com **Nota de estado** obrigatória; o editor completo continua a permitir corrigir qualquer palpite. A conta de leitor e o `/admin` usam sessões separadas no navegador (`caderno.v1.leitor.sessao` e `caderno.v1.admin.sessao`), sem partilhar tokens, o logout é local (`scope=local`) e **A minha conta** tem o link discreto **Abrir administração**. Se a base falhar, o site usa a cópia estática `data.js`, regenerada diariamente a partir do conteúdo público e assinalada com uma faixa discreta de “cópia de emergência”.

## Abrir localmente

Não há build nem instalação. Abre `index.html` no browser (duplo clique) ou serve a pasta:

```bash
python -m http.server 8080
# http://localhost:8080
```

Sem conta, o Livro, a banca e o tema ficam no `localStorage` do navegador onde abrires o site. Com uma conta de leitor (ligação mágica por email), o Livro e a banca passam a sincronizar-se pela base de dados entre dispositivos.

## Estrutura

```
index.html                  site público (SPA por hash): edição, arquivo, autores, Livro, expediente e páginas legais
admin.html                  área privada: edições, agendamento, liquidação, Autores e Plataforma (proprietário)
styles.css                  identidade: papel e tinta, tipografia, carimbos, responsivo
tema.js                     tema escuro aplicado no <head> (script externo, sem inline; CSP sem 'unsafe-inline' em scripts)
app.js                      site: conteúdo (Supabase → fallback data.js), assinaturas, autores, talão, Livro (local ou sincronizado), conta de leitor (ligação mágica, migração, exportação, apagar), aviso global e manutenção
admin.js                    administração: login por ligação mágica, editor de edições e palpites, Autores, Plataforma (painel, pesquisa, lixeira, versões, auditoria, definições, competições, mercados, conteúdo)
catalogo.js                 catálogo das quatro modalidades (Futebol, NBA, Hóquei no gelo, Ténis), competições, mercados e sugestões de seleção usado pelo editor (fallback do catálogo Supabase)
validacao.js                validação/normalização do campo Evento (partilhada pelo editor e pelos testes Node)
config.js                   URL + chave anon do Supabase (público; nunca a service_role)
data.js                     GERADO por scripts/atualizar-data.js (conteúdo público) ou scripts/gerar-data.js (offline) — cópia estática de emergência com autores e data de atualização
fonts/                      Fraunces + JetBrains Mono (self-hosted, OFL)
conteudo/
  config.json               banca inicial, interruptor de demos e autor por omissão (fallback)
  demo/edicoes.json         4 edições fictícias (marcadas como demo no site; usam o autor por omissão)
  edicoes/                  edições em JSON (arquivo/semente do modo estático), cada uma com o seu autor
  modelo-edicao.json        modelo para copiar ao criar uma edição em JSON
scripts/atualizar-data.js   regenera data.js a partir do conteúdo público do Supabase (chave publicável), valida, recusa regressões e atualiza os ?v=hash
scripts/gerar-data.js       valida conteudo/, regenera data.js e os ?v=hash dos assets no modo offline/semente (Node, sem dependências)
scripts/nova-edicao.js      cria o rascunho da próxima edição em JSON (n.º, data, IDs e autor por omissão)
scripts/backup.ps1          backup completo encriptado (GPG AES-256) da base Supabase (public + auth.users/identities)
scripts/decifrar-backup.ps1 decifra e extrai um backup para restauro (pede a frase-senha)
scripts/verificar-backup.ps1 verifica a saúde do backup (idade, tarefa agendada, segunda cópia opcional)
scripts/copiar-frase-backup.ps1 copia a frase-senha guardada (DPAPI) para a área de transferência, sem a mostrar (-Limpar esvazia)
tests/                      testes de regressão Node (XSS/escape, fallback estático, CSP/_headers, segredos)
tests/e2e/                  testes E2E Playwright (site estático + mock controlado do Supabase, sem rede externa)
playwright.config.js        configuração dos testes E2E (servidor estático local, Chromium)
package.json / package-lock.json  apenas ferramentas de desenvolvimento/CI (@playwright/test; o site não tem build)
docs/
  fluxograma-plataforma.md  fluxograma hierárquico: site público, área privada, papéis, Plataforma e infraestrutura
  guia-tipsters.md          guia rápido para tipsters: entrar, rascunho, pré-visualizar, agendar, publicar, liquidar e ajuda
  plano-de-acao.md          plano prioritário para fechar fragilidades e evoluir a plataforma
  partilha-e-feedback.md    plano de partilha e guião de feedback da primeira semana
  alojamento-e-csp.md       decisão GitHub Pages vs Cloudflare/Netlify, CSP em <meta> e limites de cabeçalhos
  rgpd-fornecedores.md      fornecedores (Supabase, Brevo, GitHub, Microsoft/OneDrive) e pendências RGPD
supabase/
  migrations/               esquema SQL: base, agendamento, autores, Plataforma, contas de leitor, exportar/restaurar conteúdo, gravação atómica, talões só abertos, modalidade dos palpites, competições e mercados (editions, tips, autores, admin_emails, auditoria, versões, definições, profiles, bets, competicoes, mercados, RLS, RPCs)
  tests/                    testes SQL/RLS executados em PostgreSQL: 00_bootstrap.sql (auth/roles simulados) e 01-11 (RLS, Plataforma, contas, conteúdo, gravação atómica, modalidades, competições, validação do evento, início do evento, liquidação rápida/remoção de talões e mercados)
  seed.sql                  copia a edição n.º 13 para a base de dados (opcional, assinada pelo proprietário)
  README.md                 guia passo a passo do Supabase, das migrações, dos testes e da administração
  BACKUPS.md                backup diário, segredos DPAPI, Agendador de Tarefas, verificação de saúde e restauro num projeto novo
.github/workflows/          validação automática (data.js/versões, sintaxe, testes Node, E2E Playwright com mock e testes SQL) e atualização diária da cópia de emergência
_headers                    cabeçalhos de segurança/cache prontos para Cloudflare Pages e Netlify (o GitHub Pages ignora-o)
.nojekyll                   diz ao GitHub Pages para servir os ficheiros tal como estão
robots.txt                  indexação
```

## Publicar pelo site (Supabase)

1. Segue o guia em [`supabase/README.md`](supabase/README.md): criar o projeto, correr as migrações por ordem (`20261226000001_esquema_inicial.sql`, `20261227000002_agendamento.sql`, `20261227000003_autores.sql`, `20261227000004_plataforma.sql`, `20261228000005_contas_leitor.sql`, `20261229000006_exportar_restaurar.sql`, `20261230000007_gravacao_atomica.sql`, `20261230000008_taloes_so_abertos.sql`, `20261230000009_modalidade_palpites.sql`, `20261230000010_validacao_evento.sql`, `20261230000011_competicoes.sql`, `20261231000012_modalidades_permitidas.sql`, `20261231000013_inicio_evento.sql`, `20261231000014_liquidacao_rapida_e_remocao.sql`, `20261231000015_mercados.sql`), o `seed.sql` e preencher `config.js`. O projeto online já tem as migrações 1 a 15 aplicadas e as Redirect URLs configuradas. Num projeto novo, segue o guia todo. No editor de palpites escolhes a **Modalidade** (Futebol, NBA, Hóquei no gelo ou Ténis) e as listas de **Competição** e **Mercado** ajustam-se; ao escolher o mercado, o campo **Seleção** sugere automaticamente as possibilidades desse mercado (ex.: `Sim`/`Não` em Ambas Marcam, `Casa`/`Empate`/`Fora` em Resultado Final), continuando a aceitar texto livre. Para competição ou mercado fora da lista podes usar **Outro (escrever)…** (catálogo em `catalogo.js`).
2. Abre `https://coisasdobrilha.github.io/o-caderno/admin.html` e entra com o email de administração (ligação mágica). O proprietário inicial é **Redação** (`#redacao`), ligado a `ocadernodeapostas@gmail.com`.
3. **Convidar um tipster:** separador **Autores** (só o proprietário vê) → **Novo autor** → nome (assinatura), slug (endereço público em `#/autor/:slug`), email de entrada e biografia curta → **Criar autor**. Não há emails automáticos: diz ao tipster para pedir a ligação mágica em `/admin.html` com esse email e para seguir o [`docs/guia-tipsters.md`](docs/guia-tipsters.md). O email nunca aparece no site público. O próprio proprietário pode editar o seu perfil em **Autores** (para mudar o próprio email, altera `admin_emails` no SQL Editor).
4. **Nova edição** → o proprietário escolhe o **Autor (assinatura)**; cada tipster assina sempre com o seu próprio perfil. Preenche os campos e os palpites → **Publicar edição** (ou guardar rascunho). Sem commit, sem deploy.
5. **Numeração automática:** ao abrir *Nova edição* e ao adicionar palpites, a base de dados atribui o próximo número de edição e o próximo ID de palpite (`proximo_numero_edicao()` / `proximo_id_palpite()`), numa sequência global partilhada por todos os autores. O campo do ID é só de leitura. Rascunhos abandonados e palpites removidos podem deixar buracos na numeração (é aceite).
6. **Quem vê o quê:** o proprietário vê e gere todas as edições (com filtro por autor e possibilidade de mudar a assinatura de qualquer edição); cada tipster só vê e edita as suas. Os números e IDs nunca colidem entre autores.
7. **Agendar:** no editor, preenche **Publicar em** com uma data/hora futura de Lisboa → o botão passa a **Agendar para …** → clicar. A edição fica **Agendada** (invisível no site) e aparece sozinha à hora marcada, no primeiro carregamento da página. A Data e a Hora da edição acompanham a data escolhida. Numa agendada: **Guardar alterações** reagenda, **Publicar agora** publica já e **Cancelar agendamento** volta a rascunho.
8. **Liquidar:** *Editar / liquidar* → muda o **Estado** do palpite e escreve a **Nota de estado** → **Guardar alterações**. O carimbo aparece logo a todos os leitores.
9. **Corrigir a odd:** edita o campo **Odd de referência** e guarda. Os talões já registados mantêm a odd que cada pessoa introduziu.
10. **Desativar um autor:** separador **Autores** → **Desativar**. Deixa de conseguir entrar no `/admin` (mostra "Sem permissão"), o perfil sai da lista pública de autores e `#/autor/:slug` passa a mostrar "Perfil arquivado". As edições publicadas continuam no site. **Reativar** repõe o acesso. O proprietário não pode ser desativado.
11. **Páginas públicas:** `#/autores` lista os autores ativos (com contagem de edições e biografia); `#/autor/:slug` mostra a biografia e as edições publicadas desse autor; cada edição, linha do arquivo e talão do Livro indica o autor.
12. **Enviar para a lixeira:** no editor de uma edição, **Enviar para a lixeira** (só o proprietário em qualquer edição; o tipster apenas nos seus rascunhos) tira a edição do site e do `/admin` normal e guarda-a em **Plataforma → Lixeira**, de onde o proprietário a pode restaurar.

## Plataforma (só proprietário)

Ver também o [fluxograma hierárquico da plataforma](docs/fluxograma-plataforma.md) (site público, área privada, papéis, secções e infraestrutura).

O separador **Plataforma** do `/admin` (visível apenas para quem tem papel `proprietario`) tem nove secções; a de **Conteúdo** só aparece depois de aplicada a migração `20261229000006_exportar_restaurar.sql`:

- **Painel:** contagens em tempo real (autores ativos, edições publicadas/agendadas, edições na lixeira, palpites em aberto/liquidados, versões guardadas e registos de auditoria) e a atividade recente.
- **Pesquisa:** procura por número, manchete, intro, nota ou palpites (edições, incluindo as da lixeira) e por nome, slug, biografia ou email (autores). Abre a edição no editor ou nas versões.
- **Lixeira:** edições apagadas ficam aqui (fora do site e do `/admin` normal). **Restaurar** devolve a edição ao estado em que estava (se estava publicada, volta ao ar). **Eliminar definitivamente** apaga a edição, os palpites e as versões, e pede que escrevas o número da edição para confirmar; o rasto de auditoria fica (sem o conteúdo da edição). Se existirem apostas de leitores ligadas a palpites dessa edição, a eliminação é recusada.
- **Versões:** antes de cada gravação (guardar, enviar para a lixeira, restaurar, repor versão), o estado anterior da edição e dos palpites fica guardado como versão (sem duplicar se nada mudou). **Restaurar esta versão** repõe a edição e os palpites; o estado atual é guardado primeiro como versão, por isso dá sempre para voltar atrás.
- **Auditoria:** registo cronológico (só de leitura) de quem fez o quê: edições, palpites, autores, emails de entrada e definições. Tem filtro por entidade e por texto, paginação (**Carregar mais**) e mostra as alterações campo a campo.
- **Definições:** **aviso global** (faixa no topo do site público; ligado/desligado, texto até 300 caracteres, nível `info` ou `destaque`) e **modo de manutenção** (o site público mostra apenas a página de manutenção com o título, o texto e uma ligação para `/admin`; o `/admin` continua a funcionar). Enquanto o site público não conseguir ler as definições, mostra o site normal sem aviso.
- **Competições** (`admin_guardar_competicao`, migração 11): catálogo de competições por modalidade (Futebol, NBA, Hóquei no gelo e Ténis), com nome atual, aliases, ativo e ordem. Renomear uma competição não altera o nome histórico dos palpites já publicados (`tips.competicao`); os novos palpites usam o nome atual. Se a tabela não existir, o editor usa o catálogo estático `catalogo.js`.
- **Mercados** (`admin_guardar_mercado`, migração 15): catálogo de mercados por modalidade, com nome atual, aliases, ativo e ordem. Renomear um mercado não altera `tips.mercado` dos palpites já publicados; os mercados personalizados escritos nos palpites são registados automaticamente. Se a tabela não existir, o editor usa `catalogo.js` e a Plataforma avisa que falta aplicar a migração 15.
- **Conteúdo** (`admin_exportar_conteudo`, `admin_importar_conteudo`; capacidade `plataforma.conteudo`, atribuída ao proprietário pela migração 6): exporta o conteúdo editorial para um ficheiro JSON legível (`o-caderno-conteudo-AAAA-MM-DD-HHMM.json`) com autores públicos (`slug`, `nome`, `bio`, `ativo`), definições (`aviso_global`, `manutencao`), edições (incluindo as da lixeira) e palpites. Importa o mesmo formato em dois modos: **Atualizar** cria ou atualiza o que está no ficheiro e deixa o resto como está; **Substituir** (exige escrever `SUBSTITUIR`) remove também as edições e os autores que não estão no ficheiro, preservando autores com acesso em `admin_emails`, e é recusado se houver talões de leitores em palpites a remover ou se algum proprietário ativo (incluindo a sessão atual) deixar de ter acesso. A validação é feita antes de aplicar e a operação é atómica: se algo falhar, nada muda; as edições existentes alteradas guardam primeiro uma versão `antes_importar`; uma importação sem diferenças não altera dados nem cria versões; exportações e importações ficam na auditoria (`conteudo.exportado` / `conteudo.importado`). **Não é um backup completo:** não inclui contas de leitor, talões, `admin_emails`, sessões, versões, auditoria nem definições desconhecidas; para recuperação total usa o backup encriptado ([`supabase/BACKUPS.md`](supabase/BACKUPS.md)). Num projeto novo, o JSON não cria `admin_emails`: o acesso do proprietário tem de existir pela via normal.

**Segundo proprietário:** em **Autores**, no formulário de um autor existente, muda o **Papel** para `Proprietário` e guarda. Os dois proprietários têm acesso total (incluindo à Plataforma). A base de dados impede despromover o último proprietário ativo e desativar qualquer proprietário; para trocar o email do proprietário, usa o SQL Editor (`update public.admin_emails set email='...' where papel='proprietario';`).

O site público lê `GET /rest/v1/editions?...&publicado=eq.true&select=...,autor:autores(...)` com a chave anon. Por RLS, só recebe edições publicadas e já devidas (`publicado_em <= now()` do servidor, ou nulo em publicações antigas) e fora da lixeira; as agendadas ficam escondidas até à hora. Lê também `definicoes?select=chave,valor&publico=eq.true` (aviso global e manutenção), em separado e com tolerância a falhas: se essa leitura falhar, o site aparece normal. Se a base não responder em 6 segundos, mostra a cópia estática `data.js`, avisa o leitor e apresenta a faixa discreta de “cópia de emergência” com a data da última atualização. O agendamento não precisa de cron: é a própria base que decide quando a edição passa a ser visível. Antes da migração de autores, o site público deteta a ausência da relação com `autores` e usa a consulta antiga (sem assinatura da base; mostra Redação como recurso).

## Conta de leitor e Livro sincronizado

O Livro funciona sem conta (guardado no `localStorage`). Para sincronizar entre dispositivos, o leitor entra em **A minha conta** (`#/conta`) ou no botão **Entrar** do cabeçalho: escreve o email e recebe uma ligação mágica da Supabase Auth (sem palavras-passe). As contas de leitor são separadas das contas de autores/admin (`admin_emails`/`autores`); os dados ficam em `profiles` e `bets`, com RLS que dá a cada leitor acesso apenas aos seus próprios registos. A sessão fica em `localStorage` (`caderno.v1.leitor.sessao`).

Com sessão iniciada:

- os talões novos são gravados em `bets` e só são aceites em palpites de edições publicadas e fora da lixeira (`palpite_publico(tip_id)`);
- remover talão, ajustar a banca inicial (`profiles.banca_inicial`) e exportar o Livro usam a base de dados; os talões já existentes sem palpite público continuam visíveis como "Palpite removido";
- ao sair, o Livro volta ao estado local desse navegador (os talões locais não são apagados);
- **migração dos talões locais:** se houver talões guardados neste navegador antes de entrar, o Livro e a Conta pedem confirmação para os juntar à conta (**Migrar talão/talões** ou **Manter só neste navegador**). A migração não duplica talões já existentes, tenta migrar também a banca local e mantém localmente os que falharem; a recusa é recordada por conta neste navegador;
- **Conta:** exportar os dados em JSON (**Exportar os meus dados**), sair ou **Apagar conta** (pede escrever `APAGAR`; chama `apagar_conta()`, que elimina perfil, talões e utilizador de autenticação, e limpa também os dados locais do Livro neste navegador).

Sem a migração `000005` aplicada, `contas_ativas()` não existe e o site deteta a ausência: a Conta explica que falta aplicar o ficheiro e o Livro continua local. Se a base/Supabase falhar com sessão guardada, o site mostra o Livro local e avisa que a conta está offline. O registo de talões só é permitido em palpites `pendente` de edições cuja data seja hoje ou futura em `Europe/Lisbon` e antes do início do evento (`evento_em`); num palpite liquidado aparece o carimbo, numa edição passada ainda pendente aparece "Registo encerrado · aguarda liquidação" e depois de o evento começar aparece "Registo encerrado · evento começou às HH:MM" (o botão de registo e a edição do talão no Livro desaparecem; a remoção do talão também fica bloqueada no browser e na base de dados). O estado público do palpite é a única fonte de verdade (não há liquidação local de demonstração). Os textos de Expediente, Termos e Privacidade descrevem estes tratamentos (RGPD: acesso, exportação, eliminação e contacto).

## Fluxo estático / cópia de emergência (`data.js` e `conteudo/`)

**Cópia de emergência a partir do conteúdo público (rotina):** `node scripts/atualizar-data.js` lê as edições publicadas e os autores através da API pública do Supabase, usando apenas a chave publicável de `config.js` (nunca `service_role`). O script valida todos os campos, ordena as edições, acrescenta `atualizadoEm`, recusa respostas vazias/inválidas e recusa substituir `data.js` por um arquivo com menos edições ou com a edição mais recente mais antiga, salvo com `--forcar`; só depois escreve `data.js` e atualiza os `?v=hash` dos assets. Opções: `--seco` (valida sem escrever), `--forcar` (aceita remoção/recuo intencional), `--validar-local` (valida `data.js` e versões sem rede) e `--ajuda`.

O workflow `.github/workflows/atualizar-data.yml` corre todos os dias às 03:17 UTC (e por `workflow_dispatch`, com opção `forcar`) para manter `data.js` atualizado sem intervenção; se o conteúdo mudar, valida, corre os testes de regressão do fallback e faz commit em `main`. Se a consulta falhar ou o arquivo empobrecer, o job falha sem alterar `data.js`. Quando a base está em baixo, o site usa esta cópia e mostra a faixa de “cópia de emergência” com a data de atualização.

O fluxo antigo com `conteudo/` continua para testes locais sem Supabase, para o arquivo em JSON e como semente offline:

1. Cria o rascunho: `node scripts/nova-edicao.js` (data de hoje) ou `node scripts/nova-edicao.js 2026-12-28 --palpites 3`.
   - O script lê as edições existentes, escolhe o próximo `numero` e os próximos `id` de palpite, copia o autor por omissão de `conteudo/config.json` e cria `conteudo/edicoes/AAAA-MM-DD.json` com `"rascunho": true`.
   - Enquanto `"rascunho": true` estiver no ficheiro, `gerar-data.js` recusa publicar.
2. Edita o ficheiro (manchete, intro, nota, equipas, mercado, seleção, odd, risco, tese e, se quiseres, o bloco `autor` com `slug`, `nome` e `bio`) e **apaga a linha `"rascunho": true`**. Regras validadas:
   - `numero` inteiro único; `data` `AAAA-MM-DD`; `hora` `HH:MM`;
   - `autor` opcional (por omissão usa o de `conteudo/config.json`): `slug` em minúsculas/números/hífens (2–40 caracteres), `nome` (1–80) e `bio` (até 600); o mesmo `slug` tem de ter o mesmo `nome` e a mesma `bio` em todas as edições;
   - `id` de palpite único em todas as edições (texto, ex.: `"050"`);
   - `modalidade`, `competicao`, `evento`, `mercado`, `selecao` e `tese` obrigatórios (ex.: `"modalidade": "Futebol"`; as modalidades disponíveis são `"Futebol"`, `"NBA"`, `"Hóquei no gelo"` e `"Ténis"`);
   - `estado` em `pendente | ganha | perde | anulada | meia-ganha | meia-perde`;
   - `risco` em `baixo | médio | alto`; `odd >= 1.01`; `unidades > 0`.
3. Corre `node scripts/gerar-data.js`. Se houver erros, o `data.js` não é tocado. O script gera também a lista `autores` (um perfil por slug) e atualiza os `?v=hash` de `styles.css`, `tema.js`, `config.js`, `data.js` e `app.js` no `index.html` e os de `styles.css`, `tema.js`, `config.js`, `catalogo.js` e `admin.js` no `admin.html`.
4. Abre o site e confirma a edição de hoje, a assinatura, o arquivo, `#/autores` e o talão.
5. Commit e push — o deploy publica em ~1 minuto. O GitHub Actions (`Validar conteúdo`) confirma o conteúdo e a sincronia.

Nota: uma edição publicada pelo `/admin` já não deixa `data.js` permanentemente desatualizado — o workflow diário reconstrói a cópia a partir do conteúdo público. Para atualizar já, corre `node scripts/atualizar-data.js`; o fluxo com `conteudo/` fica como arquivo/semente offline e não é necessário para publicar online.

As edições são ordenadas por `data` (mais recente primeiro); a mais recente é a "edição de hoje". Para esconder as edições de demonstração no modo estático, põe `"incluirDemos": false` em `conteudo/config.json` e volta a correr o script.

Estados e liquidação: `ganha` → `valor × (odd - 1)`; `perde` → `-valor`; `anulada` → `0`; `meia-ganha` → metade do lucro; `meia-perde` → metade do valor perdido. O autor da edição define o estado no `/admin` e todos os leitores o herdam; já não existe liquidação local no Livro. O registo de talões fecha quando o palpite é liquidado ou quando a data da edição já passou (hora de Lisboa), tanto no site como na base de dados (migração 8).

## Publicar online (0 €)

**GitHub Pages (atual)**

- Site: <https://coisasdobrilha.github.io/o-caderno/> · repositório: <https://github.com/coisasdobrilha/o-caderno>
- Configuração: *Settings → Pages → Deploy from a branch*: `main`, pasta `/`. O `.nojekyll` faz o Pages servir os ficheiros sem processamento.
- Cada push para `main` publica em ~1 minuto.
- Limitações: o repositório é público e o GitHub Pages ignora o `_headers` (por isso não há `frame-ancestors`/HSTS nem cache longo nos tipos de letra). O site tem CSP ativa em `<meta>` (scripts só de `'self'`, `tema.js` externo, sem script inline) e o `_headers` fica pronto para quando o alojamento o aplicar; limites e passos de migração em [`docs/alojamento-e-csp.md`](docs/alojamento-e-csp.md). Não há nada sensível no repositório.

**Cloudflare Pages (alternativa recomendada a prazo)**

1. Cloudflare Dashboard → *Workers & Pages* → *Create* → *Pages* → *Connect to Git* e escolhe o repositório.
2. Build command: vazio. Output directory: `/`. Deploy.
3. Benefícios: repositório privado, `_headers` aplicado (CSP com `connect-src https://*.supabase.co`, cache), domínio próprio simples.
4. Domínio próprio (opcional, ≈10 €/ano): *Custom domains* → adicionar domínio. Também funciona em GitHub Pages, com um ficheiro `CNAME`.

**Netlify** funciona de forma equivalente à Cloudflare (sem build; publish directory `.`; `_headers` respeitado).

## Base de dados (Supabase)

Guia completo em [`supabase/README.md`](supabase/README.md). Resumo: PostgreSQL no Supabase; `editions`/`tips` são a fonte de verdade do conteúdo; `autores` guarda os perfis públicos (slug, nome, bio, ativo; sem emails); `admin_emails` liga cada email autorizado a um autor (`autor_id`) e a um papel (`proprietario` ou `tipster`). As políticas RLS deixam cada tipster ler e escrever apenas as suas edições e palpites, o proprietário gere tudo e o público só vê o que já está publicado e fora da lixeira. A gestão de autores passa por RPCs (`eu_autor`, `admin_listar_autores`, `admin_criar_autor`, `admin_atualizar_autor`, `multi_autor_ativo`); a numeração global por `proximo_numero_edicao()` e `proximo_id_palpite()`. O agendamento usa `publicado_em` no futuro: a política pública só mostra edições com `publicado_em <= now()`, por isso a edição aparece sozinha à hora marcada sem cron. A Plataforma acrescenta a eliminação lógica (`editions.eliminado_em`), `edicoes_versoes` (versões), `auditoria`, `definicoes` (aviso global e manutenção, leitura pública) e a camada de capacidades `papeis_capacidades` + `pode()`/`exigir_capacidade()`; todas as operações passam por RPCs validadas. As contas de leitor usam `auth.users` (Supabase Auth, ligação mágica) e as tabelas `profiles` e `bets`: o trigger `criar_perfil_novo_utilizador()` cria o perfil, o leitor só pode alterar `nome` e `banca_inicial`, os talões só entram em palpites públicos (`palpite_publico(tip_id)`), `apagar_conta()` elimina o perfil, os talões e o utilizador de autenticação, e `contas_ativas()` serve de marcador da migração 5 para o site. A view `v_apostas_resumo` agrega os talões por leitor. A exportação/importação do conteúdo editorial usa `admin_exportar_conteudo()` e `admin_importar_conteudo(dados, modo)` (capacidade `plataforma.conteudo`; marcador `plataforma_conteudo_ativa()`), com validação atómica, versões `antes_importar` e auditoria; é um complemento do backup completo e não leva contas de leitor nem `admin_emails`. A gravação de uma edição no `/admin` usa `admin_guardar_edicao(dados, modo, esperado)` (migração 7; marcador `guardar_edicao_atomica_ativa()`): valida tudo antes de escrever, guarda a versão `guardar`, aplica edição e palpites na mesma transação, deteta alterações concorrentes (`40001`) e recusa remover palpites com talões de leitores (`23503`); sem a migração 7 o `/admin` mantém o caminho REST antigo. `palpite_publico(tip_id)` exige agora que a edição já esteja visível (`publicado_em <= now()`), pelo que não se criam talões em edições agendadas. Os testes SQL/RLS em `supabase/tests/` cobrem RLS, Plataforma, contas de leitor, exportação/importação e gravação atómica. A chave `anon` é pública; a `service_role` nunca vai para o browser. **Backups:** o plano gratuito não tem backups automáticos; `scripts/backup.ps1` faz um backup completo encriptado (dados de `public` + `auth.users`/`auth.identities`, sem sessões) para fora da Supabase, e [`supabase/BACKUPS.md`](supabase/BACKUPS.md) descreve a configuração, o agendamento diário e o restauro testado num projeto novo.

## Testes

O CI (`.github/workflows/validar.yml`) corre quatro verificações a cada push/PR:

1. **Conteúdo e estáticos:** `node scripts/atualizar-data.js --validar-local` confirma `data.js` e os `?v=hash` de `index.html`/`admin.html`, `node --check` a todos os JS e o parser PowerShell aos scripts em `scripts/`. O workflow separado `.github/workflows/atualizar-data.yml` atualiza `data.js` diariamente (03:17 UTC) a partir do conteúdo público, valida e corre os testes do fallback.
2. **Regressão Node** (`node --test tests/*.test.js`): escape/XSS no site público e no Livro, gerador/validação do fallback `data.js` (incluindo recusa de dados vazios ou regressões), CSP/`_headers` e ausência de segredos.
3. **E2E Playwright** (`npm ci`, `npx playwright install --with-deps chromium`, `npx playwright test`): sobe um servidor estático local (`tests/e2e/servidor.js`) e intercepta a API Supabase com `tests/e2e/supabase-mock.js`, sem rede externa. Cobre edição publicada e modo offline com `data.js` e faixa de cópia de emergência, talão local e exportação do Livro, conta de leitor (ligação mágica, sincronização, migração, exportação, sair e apagar), admin (login, rascunho, publicação atómica, conflito, JSON inválido, isolamento do tipster), pré-visualização/avisos de alterações e XSS (HTML como texto). O site continua sem build; o Playwright só existe como ferramenta de desenvolvimento/CI.
4. **Testes SQL/RLS** num serviço PostgreSQL: aplica `supabase/tests/00_bootstrap.sql` (simula `auth.users`, `auth.jwt()`/`auth.uid()`, papéis `anon`/`authenticated` e funções de asserção no schema `testes`), depois as migrações `000001`-`000015` por ordem e os ficheiros `supabase/tests/01`-`11` (cada um corre numa transação e termina com `rollback`).

Para correr os testes E2E localmente (Node ≥ 18; o browser só é descarregado uma vez):

```bash
npm ci
npx playwright install chromium
npm run test:e2e
```

Para correr localmente os testes SQL (PostgreSQL 17/18, base vazia):

```bash
psql -v ON_ERROR_STOP=1 -f supabase/tests/00_bootstrap.sql
for f in supabase/migrations/*.sql; do psql -v ON_ERROR_STOP=1 -f "$f"; done
for f in supabase/tests/0[1-9]*.sql supabase/tests/1*.sql; do psql -v ON_ERROR_STOP=1 -f "$f"; done
```

## Antes de publicar a sério — checklist

- [x] Contacto público: `ocadernodeapostas@gmail.com` (Expediente e páginas legais).
- [x] Publicado em GitHub Pages: <https://coisasdobrilha.github.io/o-caderno/>.
- [x] Primeira edição real (n.º 13) publicada e liquidada; demos escondidas (`incluirDemos: false`).
- [ ] Rever os textos legais com apoio jurídico antes do lançamento comercial.
- [x] (Segurança) escapar todos os campos editoriais e de autor no site público, com testes de regressão (`tests/`); `tema.js` externo e CSP em `<meta>` ativa e verificada em produção a 29/12/2026 (ver [`docs/alojamento-e-csp.md`](docs/alojamento-e-csp.md)).
- [ ] (Segurança) decidir se mantém GitHub Pages (sem `frame-ancestors`/HSTS nem cache longo) ou migra para Cloudflare Pages/Netlify para aplicar o `_headers`.
- [x] (Privacidade) política de privacidade atualizada com Brevo e Microsoft/OneDrive; fornecedores, evidências e pendências em [`docs/rgpd-fornecedores.md`](docs/rgpd-fornecedores.md); DPAs/termos arquivados fora do repositório em `C:\Users\Brilhante\OneDrive\Documentos\O Caderno\DPAs`; região UE confirmada por evidência técnica (`eu-west-1`).
- [ ] (Privacidade) fechar registo por email/password na Supabase (`disable_signup: true`; API ainda devolve `false`), confirmar/arquivar o DPA do GitHub (página oficial 404/500 em 30/12/2026), guardar captura do dashboard da região, rever logs/limites Brevo e obter revisão jurídica ([`docs/revisao-juridica.md`](docs/revisao-juridica.md)).
- [x] (Testes) testes SQL/RLS em `supabase/tests/01`–`05` e job PostgreSQL no CI, verdes em `main` a 29/12/2026 (e localmente).
- [x] (Testes) testes E2E Playwright em `tests/e2e/` (64 testes com Supabase simulado, sem rede externa, incluindo viewports de telemóvel 390×844 e 412×915 com toque) e job `testes-e2e` no CI; verdes em `main` a 02/01/2027.
- [x] (Eventos) validação/normalização do campo Evento por modalidade no editor e na base de dados (`validacao.js`, migração `20261230000010_validacao_evento.sql`), mensagens inline e diálogos próprios em vez de `confirm`/`prompt` nativos; testes Node/E2E/SQL verdes.
- [x] (Competições) tabela `competicoes` com ID estável, `tips.competicao_id` e snapshot histórico em `tips.competicao`; gestão/renomeação em **Plataforma → Competições**; migração `20261230000011_competicoes.sql` aplicada em produção.
- [x] (Mercados) tabela `mercados` com ID estável, nome atual, aliases, ativo e ordem, semeada com as 49 entradas atuais; snapshot histórico em `tips.mercado`, registo automático de mercados personalizados vindos dos palpites e gestão/renomeação em **Plataforma → Mercados**; migração `20261231000015_mercados.sql` no repositório, testes SQL `01`-`11` verdes.
- [x] (Mercados) aplicar `supabase/migrations/20261231000015_mercados.sql` no projeto online (feito a 02/01/2027; 49 mercados semeados + 5 personalizados existentes = 54, `mercados`, `admin_guardar_mercado`, gatilho `tips_registar_mercado` e `mercados_ativa()` confirmados na base e no PostgREST).
- [x] (Modalidades) catálogo restrito a **Futebol, NBA, Hóquei no gelo e Ténis** (`catalogo.js`, editor, validação e base de dados); migração `20261231000012_modalidades_permitidas.sql` aplicada em produção, com o catálogo de competições reduzido a 58 entradas.
- [x] (Início do evento) campo **Início do evento** no editor (data/hora de Lisboa, obrigatório em palpites novos), `tips.evento_em` e bloqueio de registo/edição de talões depois do início do evento no site, na conta e na base de dados; migração `20261231000013_inicio_evento.sql` aplicada em produção a 31/12/2026; testes SQL `01`-`09` verdes.
- [x] (Liquidação rápida e remoção de talões) bloqueio da remoção de talões depois do início do evento/liquidação/prazo no site e na base de dados (`palpite_removivel`) e secção **Por liquidar** no `/admin` (só palpites pendentes com evento iniciado, **Nota de estado** obrigatória, versão `liquidar` e auditoria); migração `20261231000014_liquidacao_rapida_e_remocao.sql` no repositório, testes SQL `01`-`10` verdes.
- [x] (Sessões e guia) sessões de leitor e de administração independentes no mesmo navegador, logout com `scope=local`, link **Abrir administração** em **A minha conta**, e bloco público renomeado para **Como ler esta edição**.
- [x] (Liquidação rápida e remoção de talões) aplicar `supabase/migrations/20261231000014_liquidacao_rapida_e_remocao.sql` no projeto online (feito a 02/01/2027; `admin_liquidar_palpite`, `palpite_removivel` e `liquidar_palpite_ativa()` confirmados na base e no PostgREST, com nota de estado obrigatória).
- [x] (Taloes) bloqueio de talões em palpites liquidados e em edições cuja data passou (hora de Lisboa), no browser e na base de dados (`20261230000008_taloes_so_abertos.sql`); liquidação demo local removida; testes Node/E2E/SQL de regressão.
- [x] (Taloes) aplicar `supabase/migrations/20261230000008_taloes_so_abertos.sql` no projeto online e liquidar o palpite 053 (CS Marítimo - SC Braga, edição 16) como `perde` no `/admin` (feito a 30/12/2026, com nota de estado e `data.js` atualizado).
- [x] (Modalidades) aplicar `supabase/migrations/20261230000009_modalidade_palpites.sql` no projeto online (feito a 30/12/2026).
- [x] (H1.6) onboarding de tipster: guia [`docs/guia-tipsters.md`](docs/guia-tipsters.md), **Pré-visualizar como leitor**, avisos de alterações por guardar e erros de publicação; validado com um tipster novo, que publicou uma edição de teste em menos de 15 minutos sem ajuda (30/12/2026).
- [x] (Gravação atómica) aplicar `supabase/migrations/20261230000007_gravacao_atomica.sql` no Supabase e testar no `/admin` guardar uma edição e o aviso de edição alterada noutra sessão — aplicada e validada ao vivo a 29/12/2026 (RPC, conflito 40001, versões, 23503/23505/22023 atómicos).
- [ ] Testar em telemóvel físico (iPhone e Android): edição, talão, Livro, arquivo, autores, conta com ligação mágica; e no `/admin` (ou assumir que a edição é só em desktop). Viewports de telemóvel já cobertos em E2E (5 testes em `tests/e2e/mobile.spec.js`); guião e registo em [`docs/testes-telemovel.md`](docs/testes-telemovel.md).
- [x] (Fase 1) criar projeto Supabase, correr migração + seed, preencher `config.js`, testar `/admin` (login, publicar rascunho, editar odd, liquidar, despublicar).
- [x] (Agendamento) aplicar `supabase/migrations/20261227000002_agendamento.sql` no Supabase.
- [x] (Vários autores) aplicar `supabase/migrations/20261227000003_autores.sql` no Supabase e confirmar no `/admin` o separador **Autores**, a numeração automática e as páginas `#/autores` e `#/autor/redacao`.
- [x] (Vários autores) criar um tipster de teste no separador **Autores**.
- [x] (Vários autores) entrar com o tipster de teste e confirmar que só vê e edita as suas edições; testar desativar e reativar — isolamento validado ao vivo com os tipsters reais (RLS/RPC); desativar/reativar coberto nos testes SQL `01`.
- [x] (Conteúdo) aplicar `supabase/migrations/20261229000006_exportar_restaurar.sql` no Supabase e testar na Plataforma → Conteúdo exportar JSON, importar o mesmo ficheiro e confirmar que não duplica nem altera dados — aplicada e validada ao vivo a 29/12/2026 (idempotente, auditoria +2, JSON inválido recusado).
- [x] (Plataforma) aplicar `supabase/migrations/20261227000004_plataforma.sql` no Supabase e confirmar no `/admin` o separador **Plataforma** (Painel, Pesquisa, Lixeira, Versões, Auditoria, Definições); `definicoes` já responde ao site público.
- [x] (Plataforma) testar enviar um rascunho para a lixeira, restaurar e eliminar definitivamente (com a confirmação pelo número); testar o segundo proprietário em **Autores** (promover e despromover).
- [x] (Contas de leitor) aplicar `supabase/migrations/20261228000005_contas_leitor.sql` no Supabase.
- [x] (Contas de leitor) em Supabase → Authentication → URL Configuration, adicionar `https://coisasdobrilha.github.io/o-caderno/` (e `https://coisasdobrilha.github.io/o-caderno/index.html` se abrires o site por esse endereço) às Redirect URLs; confirmar que o provider Email está ativo.
- [x] (Contas de leitor) testar: Entrar → receber ligação mágica → abrir no mesmo dispositivo → Livro sincronizado; registar talão e removê-lo; ajustar banca (sincroniza entre dois dispositivos); migrar/recusar talões locais sem duplicar; exportar dados; sair; apagar conta com `APAGAR` e confirmar que perfil, talões e email desaparecem; confirmar o aviso de migração em falta antes de aplicar a `000005`; confirmar que o Livro local continua a funcionar sem conta e com a base offline.
- [x] (Backups) correr `scripts\backup.ps1 -Configurar`, fazer o primeiro backup, testar `scripts\decifrar-backup.ps1` (checksums do manifesto conferidos) e agendar no Agendador de Tarefas (diário às 02:00 para o OneDrive pessoal).
- [x] (Backups) criar `scripts/verificar-backup.ps1` (idade do último backup, último resultado da tarefa, execuções falhadas e `-SegundaCopia` opcional) e testá-lo; documentar opções `StartWhenAvailable`/repetição e o registo trimestral de restauros em [`supabase/BACKUPS.md`](supabase/BACKUPS.md); tarefa diária com `StartWhenAvailable`, repetição (3× a cada 10 min) e limite de 1 h; último backup de 30/12/2026 com resultado `0`.
- [ ] (Backups) guardar a frase-senha GPG num gestor de palavras-passe recuperável fora do PC e manter uma segunda cópia encriptada fora do OneDrive (agendar também `verificar-backup.ps1` com `-SegundaCopia`).
- [ ] (Backups) restauro de ensaio num projeto Supabase novo real: ensaio local em PostgreSQL 18 concluído a 30/12/2026 (contagens do manifesto, funções de capacidade e RLS conferidas); falta repetir na Supabase, registar e repetir trimestralmente (ver [`supabase/BACKUPS.md`](supabase/BACKUPS.md)).
- [x] (Email) configurar SMTP próprio na Supabase (Brevo) para produção, com o remetente `ocadernodeapostas@gmail.com` verificado, e testar uma ligação mágica para um email fora da equipa do projeto (o tipster recebeu e entrou na Plataforma).
- [ ] (Fase 2) testes no telemóvel com 10–20 utilizadores, feedback e iteração de UX.
- [ ] Domínio próprio (opcional).
- [ ] Migrar para Cloudflare Pages/Netlify se quiseres `_headers` ativo (`frame-ancestors`, HSTS, cache); no GitHub Pages a CSP em `<meta>` já está ativa mas esses cabeçalhos não (ver [`docs/alojamento-e-csp.md`](docs/alojamento-e-csp.md)).

## Git

Repositório já inicializado e ligado ao GitHub (`origin = https://github.com/coisasdobrilha/o-caderno.git`). Ciclo normal:

```bash
node scripts/atualizar-data.js   # atualiza data.js público e os ?v=hash dos assets (precisa de rede)
node scripts/gerar-data.js      # só no fluxo offline/semente com conteudo/
git add -A
git commit -m "Edição n.º 14"
git push
```

Depois de ligado o Supabase, publicar conteúdo **não** precisa de Git: é tudo no `/admin.html`. O Git só muda quando alteras código, `config.js`, migrações ou a cópia estática.

## Roadmap

- **Fase 1 (feita):** site editorial, páginas legais, publicação em GitHub Pages, fluxo de edição e validação automática.
- **Fase 1b — conteúdo dinâmico (feita):** Supabase com `editions`/`tips`, `/admin.html` com ligação mágica, publicar/corrigir odd/liquidar sem deploy, fallback para `data.js`.
- **Fase 1c — agendamento (feita):** campo **Publicar em** no `/admin`; a edição aparece sozinha à hora marcada por RLS (`publicado_em <= now()`), sem cron nem chave de publicação dedicada.
- **Fase 1d — vários autores (feita):** autores com perfil público, assinaturas nas edições, `/admin` por autor com RLS, gestão de autores pelo proprietário, numeração global automática (migração `20261227000003_autores.sql` aplicada).
- **Fase 1e — Plataforma (feita):** painel, pesquisa global, lixeira (eliminação lógica, restauro e eliminação definitiva), versões com reposição, auditoria de alterações, definições do site (aviso global e manutenção) e papéis com segundo proprietário (migração `20261227000004_plataforma.sql` aplicada). É a base do backoffice antes das subscrições.
- **Conteúdo editorial em JSON (implementado; falta aplicar no projeto online):** exportar/importar autores públicos, definições, edições e palpites em **Plataforma → Conteúdo**, com validação atómica, versões `antes_importar`, auditoria e modos Atualizar/Substituir (migração `20261229000006_exportar_restaurar.sql`); complemento ao backup completo encriptado, não substitui contas de leitor nem `admin_emails`.
- **Endurecimento e fiabilidade (H0/H1, em curso):** escape de campos editoriais no site público e testes de regressão Node, CSP em `<meta>` com `tema.js` externo, política de privacidade com Brevo e Microsoft/OneDrive, testes SQL/RLS e E2E Playwright (64 testes com Supabase simulado, incluindo viewports de telemóvel) no CI, bloqueio de talões em palpites liquidados/edições passadas (`20261230000008_taloes_so_abertos.sql`, browser + base de dados) e remoção da liquidação local demo, `scripts/verificar-backup.ps1`, gravação atómica de edições/palpites com deteção de conflitos (migração `20261230000007_gravacao_atomica.sql`, integrada no `/admin` e aplicada no projeto online) e pré-visualização/guia de tipsters no `/admin`. Plano e estado em [`docs/plano-de-acao.md`](docs/plano-de-acao.md).
- **Fase 2 (em curso):** testes no telemóvel, 10–20 utilizadores, feedback, iterar UX.
- **Fase 2b — contas de leitor e Livro sincronizado (feita):** ligação mágica por email, Livro e banca sincronizados em `profiles`/`bets`, migração confirmada dos talões locais sem duplicar, exportação e eliminação da conta, textos legais e de privacidade atualizados; migração `20261228000005_contas_leitor.sql` aplicada e testada.
- **Operação - backups (configurado e testado):** backup completo encriptado diário com `scripts/backup.ps1` (tarefa do Windows às 02:00 para o OneDrive pessoal), extração com `scripts/decifrar-backup.ps1`, Agendador de Tarefas e restauro documentado em [`supabase/BACKUPS.md`](supabase/BACKUPS.md); falta o restauro de ensaio num projeto novo.
- **Fase 3:** notificações, liquidação automática por resultados (opcional, só se o volume o justificar), PWA.
- **Fase 4 (adiada):** subscrições, tips premium, faturação, domínio próprio. Só depois de a Fase 2b estar aplicada e testada; segredos de pagamento só em Edge Functions, dados de pagamento no fornecedor e planos/subscrições/webhooks idempotentes em tabelas próprias.

## Notas

- Sem dependências de runtime; Node ≥ 18 é necessário apenas para gerar `data.js` / versões de assets e para as ferramentas de desenvolvimento/CI (`@playwright/test`, instalado com `npm ci`; o site continua sem build).
- `conteudo/demo/` são edições fictícias (só aparecem se `incluirDemos` estiver ligado no modo estático).
- O plano gratuito da Supabase pausa após ~7 dias sem atividade; nesse caso o site cai para `data.js`, que é atualizado diariamente a partir do último conteúdo público e sinalizado como cópia de emergência.
- O Caderno não recebe apostas nem intermedeia pagamentos. +18. Jogo responsável.
