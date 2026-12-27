# Supabase — base de dados (Fase 1: conteúdo dinâmico)

A partir da Fase 1, as edições e os palpites vivem na base de dados e são publicados pela área **`/admin.html`**. O site público lê-os em tempo real pela API REST do Supabase.

**Enquanto `config.js` estiver vazio, o site continua a funcionar como antes**: mostra a cópia estática `data.js` (gerada a partir de `conteudo/`). Se a base de dados falhar depois de configurada, o site também cai para essa cópia.

## O que existe na base de dados

| Tabela / objeto | Para que serve |
|---|---|
| `editions` | Edições: número, data, hora, manchete, intro, nota, `publicado`, `publicado_em` (momento da publicação; no futuro = agendada). |
| `tips` | Palpites de cada edição: ID, odd de referência, estado, nota de estado, etc. |
| `admin_emails` | Emails autorizados a publicar/liquidar (só o autor). |
| `sou_admin()` | Função que diz se a sessão atual pertence a um email de `admin_emails`. Usada nas políticas RLS. |
| `agendamento_ativo()` | Marca que a migração de agendamento foi aplicada; o `/admin` consulta-a antes de agendar. |
| `profiles`, `bets`, `v_apostas_resumo` | Preparados para a Fase 2 (contas e Livro sincronizado). Ainda não usados pelo site. |

Regras de acesso (RLS):

- **Anon (leitor):** só lê edições com `publicado = true` **e** `publicado_em <= now()` (ou `publicado_em` nulo, publicação antiga sem data) e os palpites dessas edições. As agendadas (`publicado_em` no futuro) ficam invisíveis até à hora marcada.
- **Autenticado cujo email está em `admin_emails`:** lê tudo (incluindo rascunhos e agendadas) e pode inserir/atualizar/apagar edições e palpites.
- **Qualquer outro autenticado:** não escreve nada; na Fase 2 só verá os próprios perfis/talões.
- A chave `service_role` **nunca** entra no browser nem no repositório.

## Criar o projeto (uma vez, ~5 minutos)

1. Em <https://supabase.com>, cria um projeto novo (plano gratuito). Nome sugerido: `o-caderno`; região: West EU (Ireland) ou Central EU (Frankfurt). Guarda a password da base de dados.
2. **SQL Editor → New query**: cola todo o conteúdo de `migrations/20261226000001_esquema_inicial.sql` e corre (**Run**). Deve terminar sem erros.
3. **SQL Editor → New query**: cola `migrations/20261227000002_agendamento.sql` e corre (**Run**). Ativa o agendamento (políticas RLS com `publicado_em <= now()` e a função `agendamento_ativo()`). **Se o projeto já tinha a Fase 1, basta correr esta segunda migração.** É idempotente.
4. **SQL Editor → New query**: cola `seed.sql` e corre. Copia a edição n.º 13 e o palpite 050 (já publicados no site estático). Podes saltar este passo se preferires criar a edição no `/admin`.
5. **Email de administração:** confirma em `admin_emails` que está o email com que vais entrar:
   ```sql
   select * from public.admin_emails;
   -- trocar, se for outro:
   update public.admin_emails set email = 'o-teu@email.com';
   ```
   O email tem de ser exatamente o mesmo com que pedes a ligação mágica.
6. **Authentication → URL Configuration**:
   - *Site URL*: `https://coisasdobrilha.github.io/o-caderno/admin.html` (é o destino de recurso das ligações mágicas; não é usado pelos leitores).
   - *Redirect URLs*: adiciona `https://coisasdobrilha.github.io/o-caderno/admin.html`
   - (opcional, para testes locais: adiciona também o endereço exato que abres no browser, p. ex. `http://localhost:8123/admin.html`).
7. **Authentication → Providers → Email**: confirma que Email está ativo e que **Allow new users to sign up** está ligado (é preciso para criar o utilizador no primeiro acesso). O envio de ligações mágicas funciona por omissão; o remetente gratuito da Supabase tem limite de poucos emails por hora — chega para um autor. Mais tarde podes ligar um SMTP próprio.
8. **Project Settings → API**: copia o **Project URL** e a chave **anon / publishable** para `config.js` na raiz do repositório:
   ```js
   window.CADERNO_CONFIG = {
     supabaseUrl: "https://xxxxxxxxxxxx.supabase.co",
     supabaseAnonKey: "sb_publishable_... ou eyJ..."
   };
   ```
9. Corre `node scripts/gerar-data.js` (atualiza os `?v=hash` de `config.js` em `index.html` e `admin.html`), faz commit e push.

## Publicar, agendar e liquidar

- Abre `https://coisasdobrilha.github.io/o-caderno/admin.html` → escreve o email de administração → recebes uma **ligação mágica** → ao abri-la no mesmo dispositivo, entras na administração.
- **Nova edição** → preenche manchete, intro, nota e os palpites → **Publicar edição**. Fica logo no ar; não há commit nem deploy.
- **Guardar rascunho** guarda sem mostrar no site. Rascunhos e edições despublicadas só aparecem no `/admin`.
- **Agendar uma edição:** em *Nova edição* (ou num rascunho), preenche o campo **Publicar em** com uma data/hora futura de Lisboa. A Data e a Hora da edição acompanham; o botão principal passa a **Agendar para …** e a edição fica com a etiqueta **Agendada** na lista do `/admin`. Não aparece no site; fica visível ao público sozinha no primeiro carregamento depois da hora marcada (sem cron, sem deploy, sem empurrar separadores já abertos).
- **Mexer numa edição agendada:** *Editar / liquidar* → **Guardar alterações** mantém ou muda a data do agendamento; **Publicar agora** publica de imediato; **Cancelar agendamento** volta a rascunho. Na lista, *Publicar agora* e *Cancelar agendamento* fazem o mesmo sem abrir o editor.
- **Liquidar um palpite:** *Editar / liquidar* → muda o campo **Estado** (`ganha`, `perde`, `anulada`, `meia-ganha`, `meia-perde`) → escreve a **Nota de estado** (ex.: resultado final) → **Guardar alterações**. Todos os leitores veem o carimbo novo de imediato.
- **Corrigir a odd antes do kickoff:** abre a edição, atualiza **Odd de referência** (e a hora da odd, se aplicares) e guarda.
- **Despublicar:** tira a edição do site sem a apagar.

A página pública pede os dados com `cache: "no-store"`; uma alteração publicada — ou uma edição agendada a chegar à hora — aparece no cliente assim que a página é carregada/recarregada (o HTML/JS em si só muda em deploys de código, não em publicações de conteúdo).

> **Ordem importante:** aplica a migração de agendamento (`20261227000002_agendamento.sql`) **antes** de agendar. Sem ela, as políticas RLS antigas mostrariam uma edição agendada de imediato. O `/admin` consulta `agendamento_ativo()` e recusa agendar enquanto a migração não estiver aplicada, para não haver surpresas.

## Resolução de problemas

- **O login diz que o endereço de retorno não está autorizado:** falta adicionar `https://coisasdobrilha.github.io/o-caderno/admin.html` às *Redirect URLs* (passo 5). Confirmar que o endereço está escrito exatamente assim, com `https`.
- **O link do email abre uma página em branco ou com erro:** o link expira ao fim de ~1 hora e só pode ser usado uma vez; pede outro. Se abrires num navegador diferente daquele onde o pediste, a sessão fica nesse navegador (não há mal — repete o pedido onde quiseres entrar).
- **"Signups not allowed for this instance":** liga *Allow new users to sign up* em Authentication → Providers → Email.
- **"Sem permissão" depois de entrar:** o email da sessão não está em `admin_emails`. Corre `select * from public.admin_emails;` e atualiza para o email exato.
- **"Could not find the table 'public.editions' in the schema cache" (PGRST205):** a migração não foi aplicada ou o esquema ainda não recarregou. Confirma no SQL Editor (`select * from public.editions;`) e espera alguns segundos.
- **"Demasiados pedidos seguidos":** limite de emails da Supabase; espera um minuto.
- **"O agendamento ainda não está ativo na base de dados" (ou o botão não agenda):** falta correr `migrations/20261227000002_agendamento.sql` no SQL Editor. O `/admin` bloqueia o agendamento enquanto a função `agendamento_ativo()` não existir, para não publicar antes da hora. Nada fica guardado nessa tentativa.
- **A edição agendada não aparece à hora marcada:** confirma que o projeto não está pausado e que `publicado_em` está no passado em UTC (`select numero, publicado, publicado_em, now() from public.editions;`). A página aberta antes da hora só mostra a edição no carregamento/recarregamento seguinte.
- **O site público mostra a cópia antiga:** se a base falhar, o site usa `data.js` e avisa no rodapé; confirma o projeto (pode estar pausado) e `config.js`.

## Notas

- O agendamento é avaliado pela base de dados (`now()`) sempre que o site ou o `/admin` pedem edições; não há cron nem função agendada. Por isso, se o projeto estiver pausado à hora marcada, a edição agendada só aparece depois de reativares o projeto.
- O plano gratuito da Supabase pausa projetos sem atividade ao fim de ~7 dias. Com publicações regulares não acontece; se acontecer, o site mostra a cópia estática `data.js` até reativares o projeto no painel.
- `conteudo/` e `data.js` continuam a ser a cópia estática de emergência/arquivo. O fluxo de JSON + `scripts/gerar-data.js` mantém-se válido para testes locais e para reconstruir a base (`seed`).
- Fase 2 (contas de leitores e Livro sincronizado): as tabelas `profiles`, `bets` e a view `v_apostas_resumo` já estão criadas e com RLS; falta a interface de login no site e a migração dos talões locais.
