# O Caderno

Jornal pessoal de apostas: palpites em prosa, contas em linha. Um único tipster, interface só de texto, sem logótipos nem dependências.

**Estado:** online em <https://coisasdobrilha.github.io/o-caderno/>. Edição n.º 13 (26/12/2026) publicada e liquidada (palpite 050, ganha). **Fase 1 concluída:** o site lê as edições do Supabase e o autor publica, agenda, corrige odds e liquida em `/admin.html` sem commit nem deploy. O **agendamento de publicação** está implementado (código pronto; requer aplicar a migração `20261227000002_agendamento.sql` no projeto Supabase). Se a base falhar, o site usa a cópia estática `data.js`. Contas de leitores e sincronização do Livro ficam para a Fase 2.

## Abrir localmente

Não há build nem instalação. Abre `index.html` no browser (duplo clique) ou serve a pasta:

```bash
python -m http.server 8080
# http://localhost:8080
```

O Livro, a banca e o tema ficam no `localStorage` do navegador onde abrires o site.

## Estrutura

```
index.html                  site público (SPA por hash)
admin.html                  área privada do autor: publicar, agendar, corrigir odds, liquidar
styles.css                  identidade: papel e tinta, tipografia, carimbos, responsivo
app.js                      site: conteúdo (Supabase → fallback data.js), talão, Livro, exportação
admin.js                    administração: login por ligação mágica, editor de edições e palpites
config.js                   URL + chave anon do Supabase (público; nunca a service_role)
data.js                     GERADO por scripts/gerar-data.js — cópia estática de emergência
fonts/                      Fraunces + JetBrains Mono (self-hosted, OFL)
conteudo/
  config.json               banca inicial por omissão e interruptor de demos
  demo/edicoes.json         4 edições fictícias (marcadas como demo no site)
  edicoes/                  edições em JSON (arquivo/semente do modo estático)
  modelo-edicao.json        modelo para copiar ao criar uma edição em JSON
scripts/gerar-data.js       valida conteudo/, regenera data.js e os ?v=hash dos assets (Node, sem dependências)
scripts/nova-edicao.js      cria o rascunho da próxima edição em JSON (n.º, data e IDs seguintes)
supabase/
  migrations/               esquema SQL: editions, tips, admin_emails, RLS, agendamento (+ Fase 2: profiles, bets)
  seed.sql                  copia a edição n.º 13 para a base de dados (opcional)
  README.md                 guia passo a passo do Supabase e da administração
.github/workflows/          validação automática: conteúdo, data.js/HTML em sincronia, sintaxe
_headers                    cabeçalhos de segurança/cache (Cloudflare Pages e Netlify)
.nojekyll                   diz ao GitHub Pages para servir os ficheiros tal como estão
robots.txt                  indexação
```

## Publicar pelo site (Supabase)

1. Segue o guia em [`supabase/README.md`](supabase/README.md): criar o projeto, correr as migrações e o `seed.sql`, autorizar o email em `admin_emails` e preencher `config.js`. Num projeto já existente, falta só aplicar `supabase/migrations/20261227000002_agendamento.sql`.
2. Abre `https://coisasdobrilha.github.io/o-caderno/admin.html` e entra com o email de administração (ligação mágica).
3. **Nova edição** → preenche os campos e os palpites → **Publicar edição** (ou guardar rascunho). Sem commit, sem deploy.
4. **Agendar:** no editor, preenche **Publicar em** com uma data/hora futura de Lisboa → o botão passa a **Agendar para …** → clicar. A edição fica **Agendada** (invisível no site) e aparece sozinha à hora marcada, no primeiro carregamento da página. A Data e a Hora da edição acompanham a data escolhida. Numa agendada: **Guardar alterações** reagenda, **Publicar agora** publica já e **Cancelar agendamento** volta a rascunho.
5. **Liquidar:** *Editar / liquidar* → muda o **Estado** do palpite e escreve a **Nota de estado** → **Guardar alterações**. O carimbo aparece logo a todos os leitores.
6. **Corrigir a odd:** edita o campo **Odd de referência** e guarda. Os talões já registados mantêm a odd que cada pessoa introduziu.

O site público lê `GET /rest/v1/editions?...&publicado=eq.true` com a chave anon. Por RLS, só recebe edições publicadas e já devidas (`publicado_em <= now()` do servidor, ou nulo em publicações antigas); as agendadas ficam escondidas até à hora. Se a base não responder em 6 segundos, mostra a cópia estática `data.js` e avisa o leitor. O agendamento não precisa de cron: é a própria base que decide quando a edição passa a ser visível.

## Fluxo estático / cópia de emergência (`conteudo/` e `data.js`)

Continua a servir para testes locais sem Supabase, para o arquivo em JSON e como rede de segurança se a base falhar. O fluxo antigo mantém-se:

1. Cria o rascunho: `node scripts/nova-edicao.js` (data de hoje) ou `node scripts/nova-edicao.js 2026-12-28 --palpites 3`.
   - O script lê as edições existentes, escolhe o próximo `numero` e os próximos `id` de palpite, e cria `conteudo/edicoes/AAAA-MM-DD.json` com `"rascunho": true`.
   - Enquanto `"rascunho": true` estiver no ficheiro, `gerar-data.js` recusa publicar.
2. Edita o ficheiro (manchete, intro, nota, equipas, mercado, seleção, odd, risco, tese) e **apaga a linha `"rascunho": true`**. Regras validadas:
   - `numero` inteiro único; `data` `AAAA-MM-DD`; `hora` `HH:MM`;
   - `id` de palpite único em todas as edições (texto, ex.: `"050"`);
   - `estado` em `pendente | ganha | perde | anulada | meia-ganha | meia-perde`;
   - `risco` em `baixo | médio | alto`; `odd >= 1.01`; `unidades > 0`.
3. Corre `node scripts/gerar-data.js`. Se houver erros, o `data.js` não é tocado. O script também atualiza os `?v=hash` de `styles.css`, `config.js`, `data.js` e `app.js` no `index.html` e os de `styles.css`, `config.js` e `admin.js` no `admin.html`.
4. Abre o site e confirma a edição de hoje, o arquivo e o talão.
5. Commit e push — o deploy publica em ~1 minuto. O GitHub Actions (`Validar conteúdo`) confirma o conteúdo e a sincronia.

Nota: uma edição publicada pelo `/admin` **não** atualiza sozinha o `data.js` de emergência; este fica com o último retrato estático. Para o atualizar, replica a edição em `conteudo/edicoes/` e corre o gerador.

As edições são ordenadas por `data` (mais recente primeiro); a primeira é a "edição de hoje". Para esconder as edições de demonstração no modo estático, põe `"incluirDemos": false` em `conteudo/config.json` e volta a correr o script.

Estados e liquidação: `ganha` → `valor × (odd − 1)`; `perde` → `−valor`; `anulada` → `0`; `meia-ganha` → metade do lucro; `meia-perde` → metade do valor perdido. No modo dinâmico o autor define o estado no `/admin` e todos os leitores o herdam; o botão "Liquidar à mão (demo)" no Livro é só uma simulação local do leitor.

## Publicar online (0 €)

**GitHub Pages (atual)**

- Site: <https://coisasdobrilha.github.io/o-caderno/> · repositório: <https://github.com/coisasdobrilha/o-caderno>
- Configuração: *Settings → Pages → Deploy from a branch*: `main`, pasta `/`. O `.nojekyll` faz o Pages servir os ficheiros sem processamento.
- Cada push para `main` publica em ~1 minuto.
- Limitações: o repositório é público e o GitHub Pages ignora o `_headers` (por isso não há CSP nem cache longo nos tipos de letra). Não há nada sensível no repositório.

**Cloudflare Pages (alternativa recomendada a prazo)**

1. Cloudflare Dashboard → *Workers & Pages* → *Create* → *Pages* → *Connect to Git* e escolhe o repositório.
2. Build command: vazio. Output directory: `/`. Deploy.
3. Benefícios: repositório privado, `_headers` aplicado (CSP com `connect-src https://*.supabase.co`, cache), domínio próprio simples.
4. Domínio próprio (opcional, ≈10 €/ano): *Custom domains* → adicionar domínio. Também funciona em GitHub Pages, com um ficheiro `CNAME`.

**Netlify** funciona de forma equivalente à Cloudflare (sem build; publish directory `.`; `_headers` respeitado).

## Base de dados (Supabase)

Guia completo em [`supabase/README.md`](supabase/README.md). Resumo: PostgreSQL no Supabase; `editions`/`tips` são a fonte de verdade do conteúdo e `admin_emails` + `sou_admin()` + RLS restringem a escrita ao autor. O agendamento usa `publicado_em` no futuro: a política pública só mostra edições com `publicado_em <= now()`, por isso a edição aparece sozinha à hora marcada sem cron. `profiles`/`bets`/`v_apostas_resumo` ficam prontos para a Fase 2 (contas e Livro sincronizado). A chave `anon` é pública; a `service_role` nunca vai para o browser.

## Antes de publicar a sério — checklist

- [x] Contacto público: `ocadernodeapostas@gmail.com` (Expediente e páginas legais).
- [x] Publicado em GitHub Pages: <https://coisasdobrilha.github.io/o-caderno/>.
- [x] Primeira edição real (n.º 13) publicada e liquidada; demos escondidas (`incluirDemos: false`).
- [ ] Rever os textos legais com apoio jurídico antes do lançamento comercial.
- [ ] Testar no telemóvel: edição, talão, Livro, arquivo.
- [x] (Fase 1) criar projeto Supabase, correr migração + seed, preencher `config.js`, testar `/admin` (login, publicar rascunho, editar odd, liquidar, despublicar).
- [ ] (Agendamento) aplicar `supabase/migrations/20261227000002_agendamento.sql` no Supabase e testar uma edição agendada (invisível até à hora, visível depois).
- [ ] (Fase 2) contas de leitores, sync do Livro e proteção de dados pessoais.
- [ ] Domínio próprio (opcional).
- [ ] Mover `_headers` para Cloudflare Pages/Netlify se quiseres CSP ativa (o GitHub Pages ignora `_headers`).

## Git

Repositório já inicializado e ligado ao GitHub (`origin = https://github.com/coisasdobrilha/o-caderno.git`). Ciclo normal:

```bash
node scripts/gerar-data.js      # se mexeste em conteudo/, config.js ou assets
git add -A
git commit -m "Edição n.º 14"
git push
```

Depois de ligado o Supabase, publicar conteúdo **não** precisa de Git: é tudo no `/admin.html`. O Git só muda quando alteras código, `config.js` ou a cópia estática.

## Roadmap

- **Fase 1 (feita):** site editorial, páginas legais, publicação em GitHub Pages, fluxo de edição e validação automática.
- **Fase 1b — conteúdo dinâmico (feita):** Supabase com `editions`/`tips`, `/admin.html` com ligação mágica, publicar/corrigir odd/liquidar sem deploy, fallback para `data.js`.
- **Fase 1c — agendamento (código pronto; falta aplicar a migração):** campo **Publicar em** no `/admin`; a edição aparece sozinha à hora marcada por RLS (`publicado_em <= now()`), sem cron nem chave de publicação dedicada.
- **Fase 2 (em curso):** primeira edição real (feita), testes no telemóvel, 10–20 utilizadores, feedback, iterar UX.
- **Fase 2b:** contas de leitores, Livro sincronizado, migração dos talões locais.
- **Fase 3:** notificações, liquidação automática por resultados (opcional, só se o volume o justificar), PWA.
- **Fase 4:** subscrições, tips premium, domínio próprio.

## Notas

- Sem dependências de runtime; único requisito opcional é Node ≥ 18 para gerar `data.js` / versões de assets.
- `conteudo/demo/` são edições fictícias (só aparecem se `incluirDemos` estiver ligado no modo estático).
- O plano gratuito da Supabase pausa após ~7 dias sem atividade; nesse caso o site cai para `data.js`.
- O Caderno não recebe apostas nem intermedeia pagamentos. +18. Jogo responsável.
