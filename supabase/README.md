# Supabase — base de dados (conteúdo dinâmico, vários autores, Plataforma, contas de leitor e exportação de conteúdo)

As edições e os palpites vivem na base de dados e são publicados pela área **`/admin.html`**. O site público lê-os em tempo real pela API REST do Supabase.

**Enquanto `config.js` estiver vazio, o site continua a funcionar como antes**: mostra a cópia estática `data.js` (gerada a partir de `conteudo/`). Se a base de dados falhar depois de configurada, o site também cai para essa cópia.

## O que existe na base de dados

| Tabela / objeto | Para que serve |
|---|---|
| `autores` | Perfis públicos dos autores/tipsters: `slug`, `nome`, `bio`, `ativo`. Sem emails. Leitura pública; escrita só pelas funções do proprietário. |
| `admin_emails` | Emails autorizados a entrar no `/admin`, ligados a um autor (`autor_id`) e a um papel (`proprietario` ou `tipster`). Nunca é exposta ao público. |
| `editions` | Edições: número, autor (`autor_id`, obrigatório), data, hora, manchete, intro, nota, `publicado`, `publicado_em` (momento da publicação; no futuro = agendada), `eliminado_em` (preenchido = na lixeira). |
| `tips` | Palpites de cada edição: ID, odd de referência, estado, nota de estado, etc. |
| `edicoes_versoes` | Versões guardadas antes de cada alteração: `edicao_numero`, `motivo` (`guardar`, `antes_eliminar`, `antes_restaurar`, `antes_importar`), `snapshot` (`{edicao, tips}` sem `atualizado_em`), quem e quando. Só acessível pelas funções do proprietário. |
| `auditoria` | Registo cronológico (append-only) de quem fez o quê em edições, palpites, autores, emails, definições e exportação/importação de conteúdo. Só acessível pelas funções do proprietário. |
| `papeis_capacidades` | Capacidades de cada papel (`proprietario`, `tipster`), incluindo `plataforma.conteudo` para o proprietário (migração 6). Fonte de verdade de `pode()`/`exigir_capacidade()`. |
| `definicoes` | Definições do site (`aviso_global`, `manutencao`). Leitura pública apenas das linhas com `publico = true`; escrita só pela função do proprietário. |
| `eu_autor()` | Devolve o autor ativo da sessão (id, slug, nome, bio, papel, email, capacidades) ou `null` se o email não estiver autorizado ou o autor estiver desativado. |
| `admin_listar_autores()`, `admin_criar_autor(...)`, `admin_atualizar_autor(...)` | Gestão de autores e respetivos emails de entrada. Só o proprietário ativo as pode chamar (capacidade `autores.gerir`). |
| `admin_definir_papel(autor_id, papel)` | Muda o papel de um autor (`proprietario` ou `tipster`). Só o proprietário; impede despromover o último proprietário ativo. |
| `admin_painel_estado()` | Contagens do painel (autores, edições publicadas/agendadas/rascunhos/lixeira, palpites, versões, auditoria) e atividade recente. |
| `admin_pesquisar(termo)` | Pesquisa global por edições (incluindo as da lixeira) e autores. |
| `admin_listar_lixeira()`, `admin_eliminar_edicao(numero)`, `admin_restaurar_edicao(numero)`, `admin_eliminar_definitivamente(numero, confirmacao)` | Lixeira: listar, enviar (eliminação lógica), restaurar e eliminar definitivamente. |
| `admin_guardar_versao(numero)`, `admin_listar_versoes(numero)`, `admin_restaurar_versao(id)` | Versões: guardar o estado atual como versão antes de alterar, listar e repor. |
| `admin_listar_auditoria(limite, entidade, termo, offset)` | Auditoria paginada, com filtro por entidade e por texto. |
| `admin_listar_definicoes()`, `admin_guardar_definicao(chave, valor)` | Ler e gravar as definições do site (com validação). |
| `pode(capacidade)`, `exigir_capacidade(capacidade)` | Camada de capacidades: `pode()` testa a capacidade da sessão; `exigir_capacidade()` lança `42501 Sem permissão` se faltar. |
| `plataforma_ativa()` | Sinal de que a migração da Plataforma foi aplicada; o `/admin` consulta-a no arranque. |
| `admin_exportar_conteudo()` | Exporta o conteúdo editorial em JSON (`formato`, `versao`, `exportado_em`, `exportado_por`, autores públicos, definições conhecidas, edições incluindo a lixeira e palpites). Exige `plataforma.conteudo`; regista `conteudo.exportado`. |
| `admin_importar_conteudo(dados, modo)` | Importa o JSON exportado nos modos `atualizar` (por omissão) ou `substituir`, com validação completa antes de aplicar, operação atómica, versões `antes_importar`, guardas de apostas/proprietário e auditoria `conteudo.importado`. Exige `plataforma.conteudo`. |
| `plataforma_conteudo_ativa()` | Marcador de que a migração 6 (exportar/restaurar conteúdo) foi aplicada; o `/admin` consulta-a para mostrar a secção **Conteúdo**. Só `authenticated`. |
| `_conteudo_*` (validadores internos) | Funções auxiliares de validação/normalização da importação; `execute` revogado a `public`, `anon` e `authenticated`, usadas apenas dentro de `admin_importar_conteudo`. |
| `proximo_numero_edicao()`, `proximo_id_palpite()` | Numeração global e sem colisões entre autores; exigem sessão de autor ativo. |
| `multi_autor_ativo()` | Sinal de que a migração de autores foi aplicada. |
| `e_proprietario()` / `sou_admin()` | Indicam se a sessão é do proprietário ativo. Agora `e_proprietario()` é `pode('admin.total')` e `sou_admin()` mantém-se como sinónimo. |
| `agendamento_ativo()` | Marca que a migração de agendamento foi aplicada; o `/admin` consulta-a antes de agendar. |
| `profiles` | Perfil de cada conta de leitor (ligada a `auth.users`): `nome` (até 80 caracteres) e `banca_inicial` (até 100 000 000). Criado por gatilho em `auth.users`; o leitor só altera `nome` e `banca_inicial` do próprio perfil. |
| `bets` | Talões do Livro sincronizado: `user_id`, `tip_id`, `odd` (1.01–1000), `valor` (> 0), `criado_em`. Cada leitor lê, cria, atualiza e apaga apenas os seus; a criação exige que o palpite seja de uma edição publicada e fora da lixeira. |
| `v_apostas_resumo` | View `security_invoker` que junta cada talão ao palpite e calcula lucro/retorno; por RLS só mostra os talões do próprio leitor. |
| `palpite_publico(tip_id)` | Testa se o palpite existe numa edição `publicado = true` e `eliminado_em is null`; usada pela política de inserção de `bets`. Só `authenticated`. |
| `apagar_conta()` | Elimina o perfil, os talões (cascade) e o utilizador de `auth.users` da sessão atual (RGPD). Só `authenticated`; sem sessão lança `28000`. |
| `contas_ativas()` | Marcador de que a migração 5 das contas de leitor foi aplicada; o site público consulta-a para detetar a migração em falta. `anon` e `authenticated`. |

Regras de acesso (RLS):

- **Anon (leitor):** só lê edições com `publicado = true`, **`publicado_em <= now()`** (ou `publicado_em` nulo, publicação antiga sem data) e `eliminado_em is null`, mais os palpites dessas edições. As agendadas (`publicado_em` no futuro) e as que estão na lixeira ficam invisíveis. Lê também os perfis públicos em `autores` (incluindo perfis arquivados, para os nomes continuarem a aparecer nas edições antigas) e as definições com `publico = true` (`chave`, `valor`).
- **Autor ativo (tipster):** lê as suas edições fora da lixeira (incluindo rascunhos e agendadas) e os seus palpites, e pode inserir/atualizar/apagar apenas esses. Pode enviar para a lixeira os seus próprios rascunhos (`admin_eliminar_edicao`); não vê a lixeira, não restaura e não elimina definitivamente. Vê as edições públicas dos outros como qualquer leitor. Não pode gerir autores nem definições.
- **Proprietário ativo:** tem `admin.total` e todas as capacidades: lê e gere todas as edições (incluindo lixeira, restauro e eliminação definitiva), palpites, autores, papéis, definições, versões e auditoria. Não pode ser desativado.
- **Autor desativado ou email não autorizado:** na prática é tratado como anon para escrita; não entra no `/admin` (`eu_autor()` devolve `null`). As edições já publicadas mantêm-se visíveis.
- **Leitor autenticado (conta de leitor):** só vê e altera o próprio perfil (`profiles`, apenas `nome` e `banca_inicial`) e os próprios talões (`bets`); a inserção de talões exige `user_id = auth.uid()` e um palpite público (`palpite_publico(tip_id)`). Não tem acesso ao conteúdo privado dos autores/admin. `apagar_conta()` apaga a própria conta e os respetivos dados. As contas de leitor são criadas só pela ligação mágica do site público (`#/conta`); não há auto-registo no `/admin`.
- **Qualquer outro autenticado sem conta de leitor nem autor ativo:** na prática não escreve nada; sem perfil em `profiles` não consegue criar talões.
- `auditoria`, `edicoes_versoes` e `papeis_capacidades` não têm `select`/`insert`/`update`/`delete` para `anon` nem `authenticated`: só são alcançáveis pelas funções `security definer` que verificam capacidades. `definicoes` só tem `select` (linhas públicas); a escrita passa por `admin_guardar_definicao`. A exportação/importação de conteúdo só é alcançável por `admin_exportar_conteudo()`/`admin_importar_conteudo()`, que verificam `plataforma.conteudo`; os validadores `_conteudo_*` não têm `execute` para `anon` nem `authenticated`.
- A chave `service_role` **nunca** entra no browser nem no repositório.

## Migrações — ordem e quando correr

As migrações são idempotentes (podem ser corridas mais de uma vez). Cada uma deve ser colada no **SQL Editor → New query** e executada com **Run**.

| Ficheiro | Para que serve | Quando correr |
|---|---|---|
| `migrations/20261226000001_esquema_inicial.sql` | Esquema base (`editions`, `tips`, `admin_emails`, `profiles`, `bets`, view), RLS inicial, `sou_admin()`. | Só em projetos novos (ou que nunca correram a Fase 1). |
| `migrations/20261227000002_agendamento.sql` | Agendamento: `publicado_em <= now()` nas políticas públicas, `agendamento_ativo()`. | Projetos da Fase 1 sem agendamento. Se já está aplicada, salta. |
| `migrations/20261227000003_autores.sql` | Vários autores: `autores`, `admin_emails` com `autor_id`/`papel`, `editions.autor_id`, RLS por autor, RPCs de autores e numeração global. | Projetos sem o modo de vários autores. |
| `migrations/20261227000004_plataforma.sql` | Plataforma: `editions.eliminado_em`, `auditoria`, `edicoes_versoes`, `papeis_capacidades`, `definicoes`, RLS sem edições na lixeira, funções do painel/pesquisa/lixeira/versões/auditoria/definições/papéis e gatilhos de auditoria. | Projetos com as três anteriores; já aplicada no projeto online. |
| `migrations/20261228000005_contas_leitor.sql` | Contas de leitor: gatilho/backfill de `profiles`, atualização só de `nome`/`banca_inicial`, `palpite_publico(tip_id)` e política de inserção de `bets` só em palpites públicos, `apagar_conta()` e `contas_ativas()`. | Projetos com a `000004`; **já aplicada e testada no projeto online**. Idempotente. |
| `migrations/20261229000006_exportar_restaurar.sql` | Exportar/restaurar conteúdo editorial em JSON: capacidade `plataforma.conteudo`, `admin_exportar_conteudo()`, `admin_importar_conteudo(dados, modo)`, validadores internos `_conteudo_*` e `plataforma_conteudo_ativa()`. | Projetos com a `000005`; **implementada no repositório, falta aplicar no projeto online**. Idempotente. |

Ordem num projeto novo: `000001` → `000002` → `000003` → `000004` → `000005` → `000006` → `seed.sql`.

## Criar o projeto (uma vez, ~5 minutos)

1. Em <https://supabase.com>, cria um projeto novo (plano gratuito). Nome sugerido: `o-caderno`; região: West EU (Ireland) ou Central EU (Frankfurt). Guarda a password da base de dados.
2. **SQL Editor → New query**: corre as seis migrações por ordem:
   - `migrations/20261226000001_esquema_inicial.sql`
   - `migrations/20261227000002_agendamento.sql`
   - `migrations/20261227000003_autores.sql`
   - `migrations/20261227000004_plataforma.sql`
   - `migrations/20261228000005_contas_leitor.sql`
   - `migrations/20261229000006_exportar_restaurar.sql`
   **O projeto online já tem as migrações 1 a 5 aplicadas**, tal como as Redirect URLs do passo 5; a migração 6 está implementada no repositório e falta aplicá-la no projeto online. Num projeto novo, corre as seis por ordem. Num projeto que só tenha as migrações 1 a 4, faltam a `migrations/20261228000005_contas_leitor.sql` e a `migrations/20261229000006_exportar_restaurar.sql`.
3. **SQL Editor → New query**: cola `seed.sql` e corre. Copia a edição n.º 13 e o palpite 050 (já publicados no site estático), assinada pelo autor proprietário. Podes saltar este passo se preferires criar a edição no `/admin`.
4. **Email de proprietário:** confirma em `admin_emails` que está o teu email ligado ao autor Redação com papel `proprietario`:
   ```sql
   select ae.email, ae.papel, a.slug, a.nome, a.ativo
   from public.admin_emails ae
   join public.autores a on a.id = ae.autor_id
   order by ae.papel, a.nome;
   ```
   A migração de autores liga automaticamente os emails que já existiam em `admin_emails` e, num projeto novo, cria `ocadernodeapostas@gmail.com`. Se o teu email for outro:
   ```sql
   update public.admin_emails
      set email = 'o-teu@email.com'
    where email = 'ocadernodeapostas@gmail.com';
   ```
   O email tem de estar em minúsculas e ser exatamente o mesmo com que pedes a ligação mágica.
5. **Authentication → URL Configuration**:
   - *Site URL*: `https://coisasdobrilha.github.io/o-caderno/` (endereço público do caderno).
   - *Redirect URLs*: adiciona `https://coisasdobrilha.github.io/o-caderno/`, `https://coisasdobrilha.github.io/o-caderno/admin.html` e, se abrires o site por `index.html`, também `https://coisasdobrilha.github.io/o-caderno/index.html`. O site público pede a ligação de leitor com o endereço exato onde está aberto (`location.origin + location.pathname`); o `/admin` usa `/admin.html`.
   - (opcional, para testes locais: adiciona também o endereço exato que abres no browser, p. ex. `http://localhost:8123/`, `http://localhost:8123/index.html` e `http://localhost:8123/admin.html`).
6. **Authentication → Providers → Email**: confirma que Email está ativo e que **Allow new users to sign up** está ligado (é preciso para criar o utilizador no primeiro acesso de cada autor e no primeiro pedido de ligação de cada leitor). O envio de ligações mágicas funciona por omissão, mas o **remetente gratuito da Supabase** tem limites muito apertados: cerca de 2 emails por hora (partilhados entre autores e leitores) e só entrega a endereços da equipa do projeto. **No projeto online, o SMTP próprio está configurado** em **Authentication → SMTP Settings** (Brevo, remetente `ocadernodeapostas@gmail.com` verificado, 30 emails/hora por omissão e intervalo de 60 segundos por utilizador); podes ajustar o limite em **Authentication → Rate Limits** (o intervalo de 60 segundos mantém-se). Num projeto novo, configura SMTP próprio (Brevo, Resend, etc.). As ligações de leitor e de autor usam o mesmo provider e o mesmo SMTP.
7. **Project Settings → API**: copia o **Project URL** e a chave **anon / publishable** para `config.js` na raiz do repositório:
   ```js
   window.CADERNO_CONFIG = {
     supabaseUrl: "https://xxxxxxxxxxxx.supabase.co",
     supabaseAnonKey: "sb_publishable_... ou eyJ..."
   };
   ```
8. Corre `node scripts/gerar-data.js` (atualiza os `?v=hash` de `config.js` em `index.html` e `admin.html`), faz commit e push.

## Autores e convites

- **Proprietário inicial:** perfil `Redação` (`#redacao`), biografia "Ideias e contas de quem abre O Caderno.", editável no separador **Autores** do `/admin`. Para mudar o próprio email, altera `admin_emails` no SQL Editor (o formulário bloqueia essa alteração).
- **Criar um tipster:** `/admin.html` → separador **Autores** (só visível para o proprietário) → **Novo autor** → nome (é a assinatura que aparece nas edições), slug (endereço público `#/autor/:slug`, só minúsculas, números e hífens, 2–40 caracteres), email de entrada e biografia curta (opcional, até 600 caracteres). Não há emails automáticos de convite: diz ao tipster para abrir `https://coisasdobrilha.github.io/o-caderno/admin.html` e pedir a ligação mágica com esse email.
- **Editar um autor:** nome, slug, email e biografia podem ser alterados; o slug muda o endereço público e as assinaturas antigas passam a apontar para o novo slug. Slug e email são únicos.
- **Desativar:** o autor deixa de conseguir entrar no `/admin` ("Sem permissão"), o perfil sai da lista pública `#/autores` e `#/autor/:slug` mostra "Perfil arquivado". As edições publicadas continuam no site e o autor continua a poder ser escolhido em edições antigas (só o proprietário pode reatribuir assinaturas). **Reativar** volta a dar acesso e repõe o perfil na lista pública.
- **Segundo proprietário:** no formulário de edição de um autor, muda o **Papel** para `Proprietário` e guarda. A partir daí esse autor vê o separador **Plataforma**, gere autores e pode tudo o que o proprietário inicial faz. A base de dados impede despromover o último proprietário ativo ("Tem de existir pelo menos um proprietário ativo…"); para despromover um proprietário, promove primeiro outro. Qualquer proprietário não pode ser desativado — despromove-o primeiro para `tipster` e só depois desativa.
- O proprietário não pode ser desativado nem mudar o seu próprio email pelo `/admin`.
- Os emails em `admin_emails` nunca são mostrados no site público; o público só vê `autores` (slug, nome, bio, ativo).

## Publicar, agendar e liquidar

- Abre `https://coisasdobrilha.github.io/o-caderno/admin.html` → escreve o teu email → recebes uma **ligação mágica** → ao abri-la no mesmo dispositivo, entras na administração. Cada autor usa o seu próprio email; o cabeçalho mostra o papel (Proprietário ou Tipster), o nome e o email.
- **Proprietário:** vê todas as edições, pode filtrar por autor e escolher/alterar o **Autor (assinatura)** de qualquer edição; tem os separadores **Autores** e **Plataforma**.
- **Tipster:** vê e edita apenas as suas edições; a assinatura é fixa no seu próprio perfil. Não vê **Autores** nem **Plataforma**.
- **Nova edição** → a base de dados atribui logo o número da edição e o ID do primeiro palpite; preenche manchete, intro, nota e os palpites → **Publicar edição**. Fica logo no ar; não há commit nem deploy. Cada palpite novo recebe o ID automático ao ser adicionado. Numeração global: edições e palpites nunca repetem números entre autores; rascunhos abandonados ou palpites removidos podem deixar buracos.
- **Guardar rascunho** guarda sem mostrar no site. Rascunhos e edições despublicadas só aparecem para quem os pode ver no `/admin`. Um rascunho pode ser apagado com **Enviar para a lixeira**: sai da lista normal e vai para a **Lixeira** da Plataforma (só o proprietário a vê e pode restaurar ou eliminar definitivamente). O proprietário pode enviar para a lixeira qualquer edição, publicada ou não; um tipster apenas os seus rascunhos (edições publicadas ou agendadas despublicam-se ou aguardam correção pelo proprietário).
- **Guardar alterações** guarda primeiro o estado atual como versão (se a migração da Plataforma estiver aplicada); o mesmo acontece ao enviar para a lixeira, restaurar e repor versões.
- **Agendar uma edição:** em *Nova edição* (ou num rascunho), preenche o campo **Publicar em** com uma data/hora futura de Lisboa. A Data e a Hora da edição acompanham; o botão principal passa a **Agendar para …** e a edição fica com a etiqueta **Agendada** na lista do `/admin`. Não aparece no site; fica visível ao público sozinha no primeiro carregamento depois da hora marcada (sem cron, sem deploy, sem empurrar separadores já abertos).
- **Mexer numa edição agendada:** *Editar / liquidar* → **Guardar alterações** mantém ou muda a data do agendamento; **Publicar agora** publica de imediato; **Cancelar agendamento** volta a rascunho. Na lista, *Publicar agora* e *Cancelar agendamento* fazem o mesmo sem abrir o editor.
- **Liquidar um palpite:** *Editar / liquidar* → muda o campo **Estado** (`ganha`, `perde`, `anulada`, `meia-ganha`, `meia-perde`) → escreve a **Nota de estado** (ex.: resultado final) → **Guardar alterações**. Todos os leitores veem o carimbo novo de imediato.
- **Corrigir a odd antes do kickoff:** abre a edição, atualiza **Odd de referência** (e a hora da odd, se aplicares) e guarda.
- **Despublicar:** tira a edição do site sem a apagar (continua no `/admin`).

A página pública pede os dados com `cache: "no-store"`; uma alteração publicada — ou uma edição agendada a chegar à hora — aparece no cliente assim que a página é carregada/recarregada (o HTML/JS em si só muda em deploys de código, não em publicações de conteúdo).

> **Ordem importante:** aplica as migrações pela ordem `000001` → `000002` → `000003` → `000004` → `000005` → `000006`. Sem a `000003`, o `/admin` mostra "Falta uma migração" e o site público usa a consulta antiga com a assinatura de recurso (Redação). Sem a `000004`, o `/admin` mostra "Falta uma migração" (não deixa publicar nem abrir a Plataforma) e o site público continua a funcionar normalmente, com o aviso global e a manutenção desligados. Sem a `000005`, a página pública **A minha conta** explica que falta a migração das contas de leitor e o Livro local continua a funcionar; o `/admin` e o site público não são afetados. Sem a `000006`, a Plataforma continua a funcionar sem a secção **Conteúdo** e o site público não é afetado. O agendamento requer a `000002`; sem ela, o `/admin` recusa agendar.

## Contas de leitor e Livro sincronizado

A página pública **A minha conta** (`#/conta`) e o botão **Entrar** do cabeçalho usam a Supabase Auth com **ligação mágica por email** (sem palavras-passe). As contas de leitor são independentes das contas de autores/admin: qualquer email pode pedir uma ligação, que cria o utilizador em `auth.users` e, por gatilho (`criar_perfil_novo_utilizador`), o respetivo perfil em `profiles`. O site público lê e grava diretamente pela API REST com o token do leitor:

- `GET /rest/v1/profiles?id=eq.<uid>` e `GET /rest/v1/bets?order=criado_em.asc` ao entrar (RLS devolve só os dados do próprio);
- `POST /rest/v1/bets` ao registar um talão, `DELETE /rest/v1/bets?id=eq.<id>` ao remover, `PATCH /rest/v1/profiles?id=eq.<uid>` ao ajustar a banca inicial;
- `POST /rest/v1/rpc/apagar_conta` para apagar a conta (perfil, talões e utilizador de autenticação);
- `POST /rest/v1/rpc/contas_ativas` para detetar se a migração `000005` está aplicada.

A sessão do leitor fica em `localStorage` (`caderno.v1.leitor.sessao`), separada da sessão do `/admin`. O token é renovado automaticamente quando expira; se a renovação falhar, o site limpa a sessão e pede novo link. Sem sessão, o Livro continua guardado no `localStorage` (`caderno.v1.apostas`, `caderno.v1.banca`, `caderno.v1.resultados`); ao entrar, o Livro passa a ler a conta e os talões locais podem ser migrados com confirmação (sem duplicar; os que falharem ficam locais; a banca local é proposta ao perfil). O botão **Liquidar à mão (demo)** é sempre local. O leitor pode exportar os dados em JSON, sair (volta ao Livro local desse navegador) e apagar a conta escrevendo `APAGAR`.

## Plataforma (proprietário)

O separador **Plataforma** só aparece a quem tem a capacidade `plataforma.ver` (papel `proprietario`) e tem sete sub-secções; a última, **Conteúdo**, só aparece depois de aplicada a migração `20261229000006_exportar_restaurar.sql` (capacidade `plataforma.conteudo`):

- **Painel** (`admin_painel_estado`): autores ativos/inativos, edições publicadas, agendadas e na lixeira, palpites em aberto/liquidados, versões guardadas, total de registos de auditoria e atividade recente (últimas alterações com autor).
- **Pesquisa** (`admin_pesquisar`): termo com pelo menos 2 caracteres; procura em edições (número, manchete, intro, nota, palpites — incluindo as da lixeira) e em autores (nome, slug, biografia, email). Permite abrir a edição no editor ou nas versões.
- **Lixeira** (`admin_listar_lixeira`): edições com `eliminado_em` preenchido, com autor, número de palpites e motivo/data. **Restaurar** (`admin_restaurar_edicao`) volta a pôr `eliminado_em = null` e guarda uma versão `antes_restaurar`; se a edição estava publicada, volta ao site; se era rascunho, volta à lista de quem a pode ver. **Eliminar definitivamente** (`admin_eliminar_definitivamente`) exige escrever o número da edição e é irreversível: apaga a edição, os palpites (cascade) e as versões; o registo de auditoria fica, mas `dados_antes`/`dados_depois` dessa edição passam a `null`. Se houver apostas de leitores (`bets`) ligadas a palpites da edição, a eliminação é recusada (`23503`) e nada é apagado.
- **Versões** (`admin_listar_versoes`, `admin_restaurar_versao`): lista as versões guardadas de cada edição (manchete, data, estado, nº de palpites e respetivos palpites). `admin_guardar_versao(numero)` é chamado pelo `/admin` antes de cada gravação da edição; não duplica se o snapshot for igual ao último. A reposição de uma versão guarda primeiro o estado atual como versão `antes_restaurar`, repõe os campos da edição (autor, data, hora, manchete, intro, nota, publicação) e os palpites (cria/atualiza os da versão e apaga os que já não existem), sem mexer em `eliminado_em`. Recusa se um palpite da versão pertencer a outra edição ou se houver apostas ligadas a um palpite que a versão já não tem.
- **Auditoria** (`admin_listar_auditoria`): registo cronológico append-only com filtro por entidade (`edition`, `tip`, `autor`, `admin_email`, `definicao`, `plataforma`, `conteudo`), filtro por texto e paginação de 50 em 50. As alterações a edições e palpites mostram o antes/depois campo a campo. São registados por gatilhos: criação/atualização/eliminação para a lixeira/restauro/eliminação definitiva de edições; criação/atualização/remoção de palpites; criação/atualização/remoção de autores e emails; criação/atualização/remoção de definições; e por RPC: alteração de papel, purga e reposição de versão, exportação e importação de conteúdo (`conteudo.exportado`/`conteudo.importado`). Atualizações que só mudam `atualizado_em` não geram registo.
- **Definições** (`admin_listar_definicoes`, `admin_guardar_definicao`):
  - `aviso_global`: `{ ativo, texto, nivel }` — faixa no topo do site público. Quando ativo, o texto é obrigatório (até 300 caracteres); `nivel` é `info` ou `destaque` (outro valor normaliza para `info`).
  - `manutencao`: `{ ativa, titulo, texto }` — com `ativa = true`, o site público mostra apenas a página de manutenção (título até 120 caracteres e texto até 600, ambos obrigatórios quando ativa; por omissão "Voltamos já." e o texto padrão) com uma ligação para `/admin`; o banner global fica escondido e o `/admin` continua acessível. Com `ativa = false`, o título/texto vazios voltam aos valores por omissão.
- **Conteúdo** (`admin_exportar_conteudo`, `admin_importar_conteudo`; `/rest/v1/rpc/admin_exportar_conteudo` e `/rest/v1/rpc/admin_importar_conteudo` com `{p_dados, p_modo}`): exporta um ficheiro JSON legível `o-caderno-conteudo-AAAA-MM-DD-HHMM.json` com `formato: "o-caderno-conteudo"`, `versao: 1`, `exportado_em`, `exportado_por`, autores públicos (`slug`, `nome`, `bio`, `ativo` — sem IDs nem emails), definições conhecidas (`aviso_global`, `manutencao`), edições (incluindo as da lixeira) e palpites (com datas em `AAAA-MM-DD`). A importação valida o ficheiro inteiro (estrutura, campos, limites — máximo 10 MB, 500 autores, 10 definições, 5000 edições, 500 palpites por edição e 50000 palpites) antes de alterar a base e é atómica: se algo falhar, nada muda. Modos: **`atualizar`** cria ou atualiza autores, definições, edições e palpites listados (sincronizando os palpites de cada edição listada) e deixa edições/autores/definições não listados como estão; **`substituir`** faz o mesmo e remove as edições e os autores não listados (exceto autores ligados a `admin_emails`, que ficam preservados e contados em `autores.preservados_com_acesso`), recusando se houver `bets` de leitores em palpites a remover ou se algum proprietário ativo (incluindo a sessão atual) deixar de ter acesso. A interface exige escrever `SUBSTITUIR` para esse modo e confirma antes de importar. Antes de alterar uma edição existente, guarda o estado atual como versão com motivo `antes_importar`; importações sem diferenças não criam versões nem alteram dados. Exportação e importação ficam na auditoria (`conteudo.exportado` / `conteudo.importado`, com o resumo em `dados_depois`). **Exclui** contas de leitor, `profiles`, `bets`, `admin_emails`, sessões, `edicoes_versoes`, `auditoria` e definições desconhecidas; não substitui o backup completo encriptado. Datas de edições são exportadas e importadas em `AAAA-MM-DD`; `liquidado_em`/`criado_em` são exportados e usados na criação, mas não são comparados/alterados ao atualizar palpites existentes.

No site público, o aviso e a manutenção são lidos de `GET /rest/v1/definicoes?select=chave,valor&publico=eq.true` (chave anon, `cache: "no-store"`), em paralelo com as edições e com tolerância a falhas: se essa leitura falhar (por exemplo, antes de a migração `000004` estar aplicada), o site mostra as edições normalmente, sem aviso e sem manutenção.

## Backups e restauro

O plano gratuito da Supabase **não tem backups automáticos**. Para proteger o conteúdo editorial e os dados dos leitores a custo zero, o repositório inclui:

- `scripts/backup.ps1` — faz o dump das tabelas de `public` e de `auth.users`/`auth.identities` (contas de leitor), junta um `manifest.json` com contagens e checksums, comprime em ZIP e encripta com GPG (AES-256) para `o-caderno-AAAAMMDD-HHMMSS.zip.gpg`, fora do repositório (por omissão em `<OneDrive pessoal>\Backups\o-caderno`), mantendo os 30 backups mais recentes.
- `scripts/decifrar-backup.ps1` — pede a frase-senha e extrai o `dados.sql`, `schema-public.sql` e `manifest.json` para uma pasta de restauro (fora do repositório).
- [`BACKUPS.md`](BACKUPS.md) — guia completo: preparação única (`-Configurar` com segredos DPAPI), Agendador de Tarefas, restauro num projeto Supabase novo e teste periódico.

O backup inclui esquema/dados de `public`, `auth.users` e `auth.identities`; **exclui** sessões e refresh tokens (basta um novo pedido de ligação mágica), bem como as definições do painel da Supabase (SMTP, Redirect URLs, chaves), que estão documentadas neste README. A chave `service_role` nunca é usada no browser nem guardada no repositório. Os backups encriptados contêm dados pessoais e são destruídos pela retenção de 30 dias; a política de privacidade menciona esse prazo.

A exportação/importação de conteúdo em **Plataforma → Conteúdo** é um **complemento** para copiar, migrar ou recuperar apenas a camada editorial (autores públicos, definições, edições e palpites). Não inclui `admin_emails`, contas de leitor, `profiles`, `bets`, sessões, versões nem auditoria, por isso **não substitui o backup completo** — para recuperação total (incluindo contas e acessos da equipa) usa o backup encriptado. Num restauro completo o `dados.sql` já traz todo o conteúdo, os acessos e os dados dos leitores; o JSON editorial é útil sobretudo para passar conteúdo entre projetos ou para um restauro parcial.

> **Importante:** o restauro completo faz-se num projeto novo (migrações 1–6 → limpar as linhas de exemplo de `public` → `psql --single-transaction -f dados.sql`), nunca por cima do projeto online. O `schema-public.sql` é cópia de referência/emergência; o caminho normal usa as migrações do Git. Um JSON editorial exportado também pode ser importado num projeto novo com as migrações 1–6 e sem `seed.sql`, mas restaura só o conteúdo: as contas de leitor, os talões, `admin_emails` e as versões não viajam nesse ficheiro (num projeto novo o proprietário inicial é `ocadernodeapostas@gmail.com`, ligado a `redacao` pela migração 3, e a importação não altera `admin_emails`).

## Resolução de problemas

- **O `/admin` mostra "Falta uma migração":** o texto indica o ficheiro em falta. Se aponta `20261227000004_plataforma.sql`, corre-o no SQL Editor e confirma que `select public.plataforma_ativa();` devolve `true`; se aponta `20261227000003_autores.sql`, confirma `select public.multi_autor_ativo();`. Espera alguns segundos pelo recarregamento do esquema e volta a entrar. O site público não é afetado.
- **O `/admin` mostra "Falta uma migração" para `000004`, mas eu não a quero aplicar já:** é o comportamento esperado; o `/admin` continua a bloquear a publicação até a migração ser aplicada, e o site público funciona normalmente (consulta antiga de edições + definições por omissão).
- **O aviso global ou a manutenção não aparecem no site:** confirma em **Plataforma → Definições** que estão ativos e guardados; no SQL Editor, `select chave, publico, valor from public.definicoes;` (as duas linhas têm de ter `publico = true`); recarrega a página (o site pede os dados com `no-store`, mas separadores já abertos só atualizam ao recarregar). Se a leitura das definições falhar, o site ignora-as de propósito e mostra o site normal.
- **O site público está em manutenção e não consigo desligar:** o `/admin` continua a funcionar durante a manutenção; entra em `/admin.html` → **Plataforma → Definições** → desliga **Modo de manutenção** → **Guardar**. Em último recurso, no SQL Editor: `update public.definicoes set valor = jsonb_set(valor, '{ativa}', 'false') where chave = 'manutencao';`.
- **"Confirmação inválida: escreve o número da edição (N).":** a eliminação definitiva exige escrever exatamente o número da edição; nada foi apagado.
- **"Não é possível eliminar: há apostas de leitores ligadas a palpites desta edição.":** a edição tem talões em `bets` ligadas aos seus palpites (de contas de leitor). A FK `bets_tip_id_fkey` é `on delete restrict`; a edição continua na lixeira e nada foi apagado. Só é possível eliminá-la definitivamente depois de esses leitores apagarem os talões ou a conta (em **A minha conta → Apagar conta**); o proprietário pode consultar os talões afetados pelo SQL Editor.
- **"Tem de existir pelo menos um proprietário ativo. Promove primeiro outro autor a proprietário.":** proteção do último proprietário; promove outro autor em **Autores → Papel → Proprietário** antes de despromover o atual.
- **"O proprietário não pode ser desativado.":** um autor com papel `proprietario` tem de ser primeiro despromovido para `tipster` (com outro proprietário ativo) antes de poder ser desativado.
- **"Sem permissão para esta operação (…)" ou 403 numa chamada à Plataforma:** a sessão não tem a capacidade necessária (p. ex. um tipster a tentar `admin_painel_estado` ou `admin_listar_lixeira`). Só o proprietário ativo tem acesso à Plataforma.
- **"A edição n.º N está na lixeira. Restaura-a primeiro.":** não se guardam versões nem se editam edições na lixeira; restaura primeiro em **Plataforma → Lixeira**.
- **Um palpite apagado "desapareceu" mas a edição continua igual:** cada gravação guarda o estado anterior como versão; vê em **Plataforma → Versões → escolher edição** e repõe a versão pretendida.
- **A reposição de uma versão falha com "O palpite X desta versão já pertence a outra edição" ou "…há apostas de leitores ligadas a um palpite que esta versão já não tem":** validação prévia da reposição; nada foi alterado. Remove/ajusta o palpite em conflito ou escolhe outra versão.
- **Depois de eliminar definitivamente, alguns registos de auditoria aparecem sem dados:** é esperado — o rasto (quem, quando, ação) fica, mas `dados_antes`/`dados_depois` dessa edição são apagados.
- **O login diz que o endereço de retorno não está autorizado:** falta adicionar o endereço às *Redirect URLs* da Supabase Auth (passo 5). No `/admin`, é `https://coisasdobrilha.github.io/o-caderno/admin.html`; no site público (**A minha conta**), é o endereço exato onde o site está aberto: `https://coisasdobrilha.github.io/o-caderno/` (ou `.../index.html` se abrires por esse caminho). Confirmar que o endereço está escrito exatamente assim, com `https` e a barra final quando aplicável.
- **A minha conta mostra "Contas de leitor indisponíveis. Falta aplicar a migração…":** a migração `20261228000005_contas_leitor.sql` ainda não foi aplicada (ou o esquema ainda não recarregou). Corre-a no SQL Editor e confirma que `select public.contas_ativas();` devolve `true`. Até lá, o Livro local e o `/admin` continuam a funcionar.
- **A minha conta mostra "Não foi possível confirmar o estado das contas de leitor":** a chamada a `contas_ativas()` falhou por rede ou o projeto Supabase está pausado. O site está a usar o Livro local; tenta novamente quando a ligação voltar.
- **O link do email abre uma página em branco ou com erro:** o link expira ao fim de ~1 hora e só pode ser usado uma vez; pede outro. Se abrires num navegador diferente daquele onde o pediste, a sessão fica nesse navegador (não há mal — repete o pedido onde quiseres entrar).
- **A conta de leitor entra mas o Livro não aparece / "Perfil não encontrado":** o perfil não foi criado (por exemplo, o utilizador foi criado antes da migração `000005`). A migração faz backfill dos utilizadores existentes; corre-a de novo ou confirma `select * from public.profiles where id = '<uid>';`. Em último recurso, o leitor apaga a conta e volta a entrar.
- **Um talão local não migra e a mensagem diz "o palpite já não está publicado":** a migração só aceita talões de palpites de edições publicadas e fora da lixeira (`palpite_publico(tip_id)`). O talão fica guardado localmente (podes exportá-lo no Livro) e o restante é migrado; se a edição for republicada, tenta novamente em **A minha conta**.
- **A migração de talões locais não duplica:** o site compara palpite/odd/valor/data com os talões já na conta e reutiliza o ID local; se a resposta se perder, uma nova tentativa não cria duplicados.
- **"Não foi possível apagar a conta":** a função `apagar_conta()` exige sessão de leitor válida; se a sessão tiver expirado, pede novo link e tenta outra vez. A conta só é considerada apagada quando a mensagem de confirmação aparece; nesse momento o email, o perfil, os talões e os dados locais do Livro nesse navegador são removidos.
- **"Signups not allowed for this instance":** liga *Allow new users to sign up* em Authentication → Providers → Email (necessário para autores e para o primeiro acesso de cada leitor).
- **"Sem permissão" depois de entrar:** o email da sessão não está em `admin_emails`, não está ligado a um autor ativo, ou o autor foi desativado. Confirma com a consulta do passo 4 e o estado em **Autores**; para reativar pelo SQL Editor: `update public.autores set ativo = true where slug = 'o-slug';` (ou usa **Reativar**). Se o autor foi acabado de reativar, sai e volta a entrar.
- **Um tipster diz que "não há edições":** é o esperado se ainda não publicou nenhuma — cada tipster só vê as suas. Se a edição existe mas foi assinada por outro autor, o proprietário pode mudar o **Autor (assinatura)** no editor. Se o tipster enviou um rascunho para a lixeira, deixa de o ver na lista; só o proprietário o pode restaurar.
- **"Já existe um autor com o slug/email …":** slug e email são únicos; escolhe outro slug ou confirma se o autor já existe no separador **Autores**.
- **"O proprietário não pode ser desativado." / "Para mudar o teu próprio email…":** regras esperadas; para o email do proprietário, altera `admin_emails` no SQL Editor e volta a entrar. A importação de conteúdo também recusa desativar um autor com acesso de proprietário em `admin_emails` e recusa qualquer operação que deixe a tua sessão sem proprietário ativo.
- **"Sessão sem autor ativo" ao criar edição ou palpite:** a sessão não pertence a um autor ativo (desativado ou email removido). Volta a entrar com um email autorizado.
- **Não aparece a secção Conteúdo na Plataforma:** falta aplicar `migrations/20261229000006_exportar_restaurar.sql` no SQL Editor. Confirma que `select public.plataforma_conteudo_ativa();` devolve `true` e volta a carregar o `/admin`. Sem a migração, o resto da Plataforma e o site público continuam a funcionar normalmente.
- **A importação de conteúdo é recusada com "Ficheiro inválido…":** a validação é feita antes de qualquer escrita e nada foi alterado. Confirma que o ficheiro é um JSON exportado pelo próprio Caderno (`formato: "o-caderno-conteudo"`, `versao: 1`), com as listas `autores`, `definicoes` e `edicoes` e a lista `tips` em cada edição; vê a mensagem concreta (campo, edição ou palpite em falta/inválido) e o limite de 10 MB.
- **A importação é recusada com "Nada foi alterado" (apostas ou proprietário):** no modo **Substituir**, há `bets` de leitores ligadas a palpites de uma edição a remover; no modo **Atualizar**, o ficheiro deixou de incluir um palpite que tem apostas; ou a importação deixaria o último proprietário ativo (ou a tua própria sessão de proprietário) sem acesso. Corrige o ficheiro (ou remove primeiro as apostas/conta do leitor em **A minha conta**) e tenta outra vez; a operação é atómica.
- **Depois de importar num projeto novo não consigo entrar no `/admin` ou falta um email da equipa:** o JSON de conteúdo **não inclui** `admin_emails` (de propósito). Confirma/define os acessos em `public.admin_emails` ou no separador **Autores** com uma sessão de proprietário; num projeto novo, a migração 3 cria o proprietário inicial `ocadernodeapostas@gmail.com` ligado a `redacao` e a importação preserva esse vínculo.
- **O modo Substituir apagou edições que não queria:** o estado anterior das edições alteradas fica em **Plataforma → Versões** (motivo `antes_importar`) e o resumo da operação fica na auditoria (`conteudo.importado`). O ficheiro JSON só remove edições que não estão nele; confirma sempre que exportaste o Caderno completo antes de usar **Substituir** (e usa o backup completo para uma recuperação total).
- **Alteração a uma edição de outro autor não pega:** a RLS só deixa cada tipster escrever nas suas edições; o `/admin` mostra um erro em vez de confirmar. O proprietário pode editar todas.
- **"Could not find the table 'public.editions' in the schema cache" (PGRST205) ou relação `autores` em falta:** a migração não foi aplicada ou o esquema ainda não recarregou. Confirma no SQL Editor (`select * from public.editions;`, `select * from public.autores;`) e espera alguns segundos.
- **"Demasiados pedidos seguidos" / não chega a ligação a um email fora da equipa:** o remetente gratuito da Supabase tem limites muito baixos (cerca de 2 emails/hora por projeto e só entrega a endereços da equipa do projeto). No projeto online já está configurado SMTP próprio (Brevo) em **Authentication → SMTP Settings**; num projeto novo, configura SMTP próprio (Brevo, Resend, etc.) e ajusta os limites em **Authentication → Rate Limits** se for preciso. Confirma também o intervalo de 60 segundos por utilizador e os logs em **Brevo → Transactional → Email logs** / **Supabase → Authentication → Logs**.
- **Os backups não estão a ser criados / não sei restaurar:** vê `backup.log` na pasta de destino e o guia [`BACKUPS.md`](BACKUPS.md) (instalação, Agendador de Tarefas, erros comuns e restauro).
- **"O agendamento ainda não está ativo na base de dados" (ou o botão não agenda):** falta correr `migrations/20261227000002_agendamento.sql` no SQL Editor. O `/admin` bloqueia o agendamento enquanto a função `agendamento_ativo()` não existir, para não publicar antes da hora. Nada fica guardado nessa tentativa.
- **A edição agendada não aparece à hora marcada:** confirma que o projeto não está pausado e que `publicado_em` está no passado em UTC (`select numero, autor_id, publicado, publicado_em, now() from public.editions;`). A página aberta antes da hora só mostra a edição no carregamento/recarregamento seguinte.
- **O site público mostra a cópia antiga:** se a base falhar, o site usa `data.js` e avisa no rodapé; confirma o projeto (pode estar pausado) e `config.js`.

## Notas

- O agendamento é avaliado pela base de dados (`now()`) sempre que o site ou o `/admin` pedem edições; não há cron nem função agendada. Por isso, se o projeto estiver pausado à hora marcada, a edição agendada só aparece depois de reativares o projeto.
- O plano gratuito da Supabase pausa projetos sem atividade ao fim de ~7 dias. Com publicações regulares não acontece; se acontecer, o site mostra a cópia estática `data.js` até reativares o projeto no painel.
- A Plataforma é a base do backoffice antes de qualquer fase de subscrições: nesta fase não há pagamentos, planos nem faturação. Quando essa fase avançar, os segredos do fornecedor de pagamento ficam só em Edge Functions, os dados de pagamento ficam no fornecedor e as tabelas de planos/subscrições/eventos de faturação serão próprias, com webhooks idempotentes e entitlement verificado por RLS.
- O ficheiro JSON de conteúdo usa `formato: "o-caderno-conteudo"` e `versao: 1`; datas de edição em `AAAA-MM-DD` e horas em `HH:MM`. Exportar é uma operação de leitura da base (com registo na auditoria), pelo que pode ser repetido sem alterar conteúdo; importar o mesmo ficheiro em modo `atualizar` é idempotente (sem alterações nem versões novas).
- `conteudo/` e `data.js` continuam a ser a cópia estática de emergência/arquivo. O fluxo de JSON + `scripts/gerar-data.js` mantém-se válido para testes locais e para reconstruir a base (`seed`); cada edição JSON pode ter o seu bloco `autor` (`slug`, `nome`, `bio`).
- Contas de leitor e Livro sincronizado (Fase 2b): a migração `20261228000005_contas_leitor.sql` está aplicada e as *Redirect URLs* configuradas no projeto online; a página **A minha conta** está ativa. Sem a migração (por exemplo, num projeto novo antes de a correr), a página **A minha conta** avisa da migração em falta e o resto do site continua igual.
- Backups: o guia [`BACKUPS.md`](BACKUPS.md) cobre o backup completo encriptado diário e o restauro; não há backups automáticos no plano gratuito da Supabase.
- Conteúdo editorial em JSON: a exportação/importação (`admin_exportar_conteudo()`/`admin_importar_conteudo()`, migração `20261229000006_exportar_restaurar.sql`) serve para copiar, migrar ou recuperar apenas autores públicos, definições, edições e palpites; não substitui o backup completo encriptado (contas de leitor, talões, `admin_emails`, sessões, versões e auditoria ficam fora).
