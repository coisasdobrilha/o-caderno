# Supabase — base de dados (conteúdo dinâmico e vários autores)

As edições e os palpites vivem na base de dados e são publicados pela área **`/admin.html`**. O site público lê-os em tempo real pela API REST do Supabase.

**Enquanto `config.js` estiver vazio, o site continua a funcionar como antes**: mostra a cópia estática `data.js` (gerada a partir de `conteudo/`). Se a base de dados falhar depois de configurada, o site também cai para essa cópia.

## O que existe na base de dados

| Tabela / objeto | Para que serve |
|---|---|
| `autores` | Perfis públicos dos autores/tipsters: `slug`, `nome`, `bio`, `ativo`. Sem emails. Leitura pública; escrita só pelas funções do proprietário. |
| `admin_emails` | Emails autorizados a entrar no `/admin`, ligados a um autor (`autor_id`) e a um papel (`proprietario` ou `tipster`). Nunca é exposta ao público. |
| `editions` | Edições: número, autor (`autor_id`, obrigatório), data, hora, manchete, intro, nota, `publicado`, `publicado_em` (momento da publicação; no futuro = agendada). |
| `tips` | Palpites de cada edição: ID, odd de referência, estado, nota de estado, etc. |
| `eu_autor()` | Devolve o autor ativo da sessão (id, slug, nome, bio, papel, email) ou `null` se o email não estiver autorizado ou o autor estiver desativado. |
| `admin_listar_autores()`, `admin_criar_autor(...)`, `admin_atualizar_autor(...)` | Gestão de autores e respetivos emails de entrada. Só o proprietário ativo as pode chamar. |
| `proximo_numero_edicao()`, `proximo_id_palpite()` | Numeração global e sem colisões entre autores; exigem sessão de autor ativo. |
| `multi_autor_ativo()` | Sinal de que esta migração foi aplicada; o `/admin` consulta-a no arranque. |
| `e_proprietario()` / `sou_admin()` | Indicam se a sessão é do proprietário ativo. `sou_admin()` mantém-se como sinónimo de `e_proprietario()`. |
| `agendamento_ativo()` | Marca que a migração de agendamento foi aplicada; o `/admin` consulta-a antes de agendar. |
| `profiles`, `bets`, `v_apostas_resumo` | Preparados para a Fase 2 (contas e Livro sincronizado). Ainda não usados pelo site. |

Regras de acesso (RLS):

- **Anon (leitor):** só lê edições com `publicado = true` **e** `publicado_em <= now()` (ou `publicado_em` nulo, publicação antiga sem data) e os palpites dessas edições. As agendadas (`publicado_em` no futuro) ficam invisíveis até à hora marcada. Lê também os perfis públicos em `autores` (incluindo perfis arquivados, para os nomes continuarem a aparecer nas edições antigas).
- **Autor ativo (tipster):** lê as suas edições (incluindo rascunhos e agendadas) e os seus palpites, e pode inserir/atualizar/apagar apenas esses. Vê as edições públicas dos outros como qualquer leitor. Não pode gerir autores.
- **Proprietário ativo:** lê e gere todas as edições, palpites e autores (criar, editar, desativar, reativar). Não pode ser desativado.
- **Autor desativado ou email não autorizado:** na prática é tratado como anon para escrita; não entra no `/admin` (`eu_autor()` devolve `null`). As edições já publicadas mantêm-se visíveis.
- **Qualquer outro autenticado:** não escreve nada; na Fase 2 só verá os próprios perfis/talões.
- A chave `service_role` **nunca** entra no browser nem no repositório.

## Migrações — ordem e quando correr

As migrações são idempotentes (podem ser corridas mais de uma vez). Cada uma deve ser colada no **SQL Editor → New query** e executada com **Run**.

| Ficheiro | Para que serve | Quando correr |
|---|---|---|
| `migrations/20261226000001_esquema_inicial.sql` | Esquema base (`editions`, `tips`, `admin_emails`, `profiles`, `bets`, view), RLS inicial, `sou_admin()`. | Só em projetos novos (ou que nunca correram a Fase 1). |
| `migrations/20261227000002_agendamento.sql` | Agendamento: `publicado_em <= now()` nas políticas públicas, `agendamento_ativo()`. | Projetos da Fase 1 sem agendamento. Se já está aplicada, salta. |
| `migrations/20261227000003_autores.sql` | Vários autores: `autores`, `admin_emails` com `autor_id`/`papel`, `editions.autor_id`, RLS por autor, RPCs de autores e numeração global. | **Agora**, num projeto já com as duas anteriores. |

Ordem num projeto novo: `000001` → `000002` → `000003` → `seed.sql`.

## Criar o projeto (uma vez, ~5 minutos)

1. Em <https://supabase.com>, cria um projeto novo (plano gratuito). Nome sugerido: `o-caderno`; região: West EU (Ireland) ou Central EU (Frankfurt). Guarda a password da base de dados.
2. **SQL Editor → New query**: corre as três migrações por ordem:
   - `migrations/20261226000001_esquema_inicial.sql`
   - `migrations/20261227000002_agendamento.sql`
   - `migrations/20261227000003_autores.sql`
   **Se o projeto já tinha a Fase 1 e o agendamento, basta correr `migrations/20261227000003_autores.sql`.**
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
   - *Site URL*: `https://coisasdobrilha.github.io/o-caderno/admin.html` (é o destino de recurso das ligações mágicas; não é usado pelos leitores).
   - *Redirect URLs*: adiciona `https://coisasdobrilha.github.io/o-caderno/admin.html`
   - (opcional, para testes locais: adiciona também o endereço exato que abres no browser, p. ex. `http://localhost:8123/admin.html`).
6. **Authentication → Providers → Email**: confirma que Email está ativo e que **Allow new users to sign up** está ligado (é preciso para criar o utilizador no primeiro acesso de cada autor). O envio de ligações mágicas funciona por omissão; o remetente gratuito da Supabase tem limite de poucos emails por hora — chega para vários autores em uso normal; em testes com muitas contas, espera entre pedidos ou liga um SMTP próprio.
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
- O proprietário não pode ser desativado nem mudar o seu próprio email pelo `/admin`.
- Os emails em `admin_emails` nunca são mostrados no site público; o público só vê `autores` (slug, nome, bio, ativo).

## Publicar, agendar e liquidar

- Abre `https://coisasdobrilha.github.io/o-caderno/admin.html` → escreve o teu email → recebes uma **ligação mágica** → ao abri-la no mesmo dispositivo, entras na administração. Cada autor usa o seu próprio email; o cabeçalho mostra o papel (Proprietário ou Tipster), o nome e o email.
- **Proprietário:** vê todas as edições, pode filtrar por autor e escolher/alterar o **Autor (assinatura)** de qualquer edição; tem o separador **Autores**.
- **Tipster:** vê e edita apenas as suas edições; a assinatura é fixa no seu próprio perfil.
- **Nova edição** → a base de dados atribui logo o número da edição e o ID do primeiro palpite; preenche manchete, intro, nota e os palpites → **Publicar edição**. Fica logo no ar; não há commit nem deploy. Cada palpite novo recebe o ID automático ao ser adicionado. Numeração global: edições e palpites nunca repetem números entre autores; rascunhos abandonados ou palpites removidos podem deixar buracos.
- **Guardar rascunho** guarda sem mostrar no site. Rascunhos e edições despublicadas só aparecem para quem os pode ver no `/admin`. Um rascunho pode ser apagado com **Apagar rascunho**; edições publicadas não se apagam pela interface (despublica-se).
- **Agendar uma edição:** em *Nova edição* (ou num rascunho), preenche o campo **Publicar em** com uma data/hora futura de Lisboa. A Data e a Hora da edição acompanham; o botão principal passa a **Agendar para …** e a edição fica com a etiqueta **Agendada** na lista do `/admin`. Não aparece no site; fica visível ao público sozinha no primeiro carregamento depois da hora marcada (sem cron, sem deploy, sem empurrar separadores já abertos).
- **Mexer numa edição agendada:** *Editar / liquidar* → **Guardar alterações** mantém ou muda a data do agendamento; **Publicar agora** publica de imediato; **Cancelar agendamento** volta a rascunho. Na lista, *Publicar agora* e *Cancelar agendamento* fazem o mesmo sem abrir o editor.
- **Liquidar um palpite:** *Editar / liquidar* → muda o campo **Estado** (`ganha`, `perde`, `anulada`, `meia-ganha`, `meia-perde`) → escreve a **Nota de estado** (ex.: resultado final) → **Guardar alterações**. Todos os leitores veem o carimbo novo de imediato.
- **Corrigir a odd antes do kickoff:** abre a edição, atualiza **Odd de referência** (e a hora da odd, se aplicares) e guarda.
- **Despublicar:** tira a edição do site sem a apagar.

A página pública pede os dados com `cache: "no-store"`; uma alteração publicada — ou uma edição agendada a chegar à hora — aparece no cliente assim que a página é carregada/recarregada (o HTML/JS em si só muda em deploys de código, não em publicações de conteúdo).

> **Ordem importante:** aplica `20261227000003_autores.sql` antes de usar o novo `/admin`. Sem ela, o `/admin` mostra "Falta uma migração" e não deixa publicar (nada é alterado). O site público continua a funcionar: deteta que a relação com `autores` ainda não existe, usa a consulta antiga e mostra a assinatura de recurso (Redação). O agendamento requer `20261227000002_agendamento.sql`; sem ela, o `/admin` recusa agendar.

## Resolução de problemas

- **O `/admin` mostra "Falta uma migração":** falta correr `migrations/20261227000003_autores.sql` no SQL Editor. Confirma no SQL Editor que `select public.multi_autor_ativo();` devolve `true` e espera alguns segundos pelo recarregamento do esquema.
- **O login diz que o endereço de retorno não está autorizado:** falta adicionar `https://coisasdobrilha.github.io/o-caderno/admin.html` às *Redirect URLs* (passo 5). Confirmar que o endereço está escrito exatamente assim, com `https`.
- **O link do email abre uma página em branco ou com erro:** o link expira ao fim de ~1 hora e só pode ser usado uma vez; pede outro. Se abrires num navegador diferente daquele onde o pediste, a sessão fica nesse navegador (não há mal — repete o pedido onde quiseres entrar).
- **"Signups not allowed for this instance":** liga *Allow new users to sign up* em Authentication → Providers → Email.
- **"Sem permissão" depois de entrar:** o email da sessão não está em `admin_emails`, não está ligado a um autor ativo, ou o autor foi desativado. Confirma com a consulta do passo 4 e o estado em **Autores**; para reativar pelo SQL Editor: `update public.autores set ativo = true where slug = 'o-slug';` (ou usa **Reativar**). Se o autor foi acabado de reativar, sai e volta a entrar.
- **Um tipster diz que "não há edições":** é o esperado se ainda não publicou nenhuma — cada tipster só vê as suas. Se a edição existe mas foi assinada por outro autor, o proprietário pode mudar o **Autor (assinatura)** no editor.
- **"Já existe um autor com o slug/email …":** slug e email são únicos; escolhe outro slug ou confirma se o autor já existe no separador **Autores**.
- **"O proprietário não pode ser desativado." / "Para mudar o teu próprio email…":** regras esperadas; para o email do proprietário, altera `admin_emails` no SQL Editor e volta a entrar.
- **"Sessão sem autor ativo" ao criar edição ou palpite:** a sessão não pertence a um autor ativo (desativado ou email removido). Volta a entrar com um email autorizado.
- **Alteração a uma edição de outro autor não pega:** a RLS só deixa cada tipster escrever nas suas edições; o `/admin` mostra um erro em vez de confirmar. O proprietário pode editar todas.
- **"Could not find the table 'public.editions' in the schema cache" (PGRST205) ou relação `autores` em falta:** a migração não foi aplicada ou o esquema ainda não recarregou. Confirma no SQL Editor (`select * from public.editions;`, `select * from public.autores;`) e espera alguns segundos.
- **"Demasiados pedidos seguidos":** limite de emails da Supabase; espera um minuto (com vários autores, os pedidos de ligação partilham o mesmo limite).
- **"O agendamento ainda não está ativo na base de dados" (ou o botão não agenda):** falta correr `migrations/20261227000002_agendamento.sql` no SQL Editor. O `/admin` bloqueia o agendamento enquanto a função `agendamento_ativo()` não existir, para não publicar antes da hora. Nada fica guardado nessa tentativa.
- **A edição agendada não aparece à hora marcada:** confirma que o projeto não está pausado e que `publicado_em` está no passado em UTC (`select numero, autor_id, publicado, publicado_em, now() from public.editions;`). A página aberta antes da hora só mostra a edição no carregamento/recarregamento seguinte.
- **O site público mostra a cópia antiga:** se a base falhar, o site usa `data.js` e avisa no rodapé; confirma o projeto (pode estar pausado) e `config.js`.

## Notas

- O agendamento é avaliado pela base de dados (`now()`) sempre que o site ou o `/admin` pedem edições; não há cron nem função agendada. Por isso, se o projeto estiver pausado à hora marcada, a edição agendada só aparece depois de reativares o projeto.
- O plano gratuito da Supabase pausa projetos sem atividade ao fim de ~7 dias. Com publicações regulares não acontece; se acontecer, o site mostra a cópia estática `data.js` até reativares o projeto no painel.
- `conteudo/` e `data.js` continuam a ser a cópia estática de emergência/arquivo. O fluxo de JSON + `scripts/gerar-data.js` mantém-se válido para testes locais e para reconstruir a base (`seed`); cada edição JSON pode ter o seu bloco `autor` (`slug`, `nome`, `bio`).
- Fase 2 (contas de leitores e Livro sincronizado): as tabelas `profiles`, `bets` e a view `v_apostas_resumo` já estão criadas e com RLS; falta a interface de login no site e a migração dos talões locais.
