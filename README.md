# O Caderno

Jornal pessoal de apostas: palpites em prosa, contas em linha. Um único tipster, interface só de texto, sem logótipos nem dependências.

**Estado:** Fase 1 concluída — site estático publicável, com conteúdo separado da demonstração, páginas legais e pegada para deploy. Contas, sincronização e liquidação automática ficam para a Fase 3.

## Abrir localmente

Não há build nem instalação. Abre `index.html` no browser (duplo clique) ou serve a pasta:

```bash
python -m http.server 8080
# http://localhost:8080
```

O Livro, a banca e o tema ficam no `localStorage` do navegador onde abrires o site.

## Estrutura

```
index.html                  esqueleto da aplicação (SPA por hash)
styles.css                  identidade: papel e tinta, tipografia, carimbos, responsivo
app.js                      router, edição, talão, Livro, liquidação demo, exportação
data.js                     GERADO por scripts/gerar-data.js — não editar à mão
fonts/                      Fraunces + JetBrains Mono (self-hosted, OFL)
conteudo/
  config.json               banca inicial por omissão e interruptor de demos
  demo/edicoes.json         4 edições fictícias (marcadas como demo no site)
  edicoes/                  edições reais (um .json por edição)
  modelo-edicao.json        modelo para copiar ao criar uma edição real
scripts/gerar-data.js       valida conteudo/ e regenera data.js (Node, sem dependências)
supabase/                   esquema SQL e notas da base de dados (Fase 3)
_headers                    cabeçalhos de segurança/cache (Cloudflare Pages e Netlify)
robots.txt                  indexação
```

## Publicar uma edição

1. Copia `conteudo/modelo-edicao.json` para `conteudo/edicoes/2026-12-27.json` (o nome é livre; usa a data).
2. Edita a edição. Regras validadas pelo script:
   - `numero` inteiro único; `data` `AAAA-MM-DD`; `hora` `HH:MM`;
   - `id` de palpite único em todas as edições (texto, ex.: `"050"`);
   - `estado` em `pendente | ganha | perde | anulada | meia-ganha | meia-perde`;
   - `risco` em `baixo | médio | alto`; `odd >= 1.01`; `unidades > 0`.
3. Corre `node scripts/gerar-data.js`. Se houver erros, o `data.js` não é tocado.
4. Abre o site e confirma a edição de hoje, o arquivo e o talão.
5. Commit e push — o deploy publica.

As edições são ordenadas por `data` (mais recente primeiro); a primeira é a "edição de hoje". Para esconder as edições de demonstração (quando existir conteúdo real), põe `"incluirDemos": false` em `conteudo/config.json` e volta a correr o script.

Estados e liquidação: `ganha` → `valor × (odd − 1)`; `perde` → `−valor`; `anulada` → `0`; `meia-ganha` → metade do lucro; `meia-perde` → metade do valor perdido. No protótipo, a liquidação de palpites em aberto é feita à mão no Livro ("Liquidar à mão (demo)") e fica guardada no navegador.

## Publicar online (0 €)

**Cloudflare Pages (recomendado)**

1. Cria um repositório no GitHub e faz push desta pasta (ver secção Git).
2. Cloudflare Dashboard → *Workers & Pages* → *Create* → *Pages* → *Connect to Git*.
3. Seleciona o repositório. Build command: vazio. Output directory: `/`.
4. Deploy. Ficas com `https://<projeto>.pages.dev` com HTTPS. Cada push publica.
5. Domínio próprio (opcional, ≈10 €/ano): *Custom domains* → adicionar domínio.

**Netlify** funciona de forma equivalente (sem build; publish directory `.`); o ficheiro `_headers` também é respeitado. Se um dia adicionares Supabase, atualiza o `connect-src` da CSP em `_headers`.

## Base de dados (quando abrirmos contas)

Ver [`supabase/README.md`](supabase/README.md). Resumo: PostgreSQL no Supabase, migração em `supabase/migrations/20261226000001_esquema_inicial.sql`, RLS por utilizador, `tips` espelhados do Git e lucro calculado numa view. Nada disto é necessário para o site atual funcionar.

## Antes de publicar a sério — checklist

- [x] Contacto público: `ocadernodeapostas@gmail.com` (Expediente e páginas legais).
- [ ] Rever os textos legais com apoio jurídico antes do lançamento comercial.
- [ ] Criar a primeira edição real em `conteudo/edicoes/` e decidir se as demos ficam visíveis.
- [ ] Definir o domínio (ou começar com o subdomínio grátis).
- [ ] Testar no telemóvel: edição, talão, Livro, arquivo.
- [ ] Confirmar que `node scripts/gerar-data.js` corre antes de cada push.
- [ ] (Fase 3) projeto Supabase, migração, Auth por magic link, CSP e sync do Livro.

## Git

```bash
git init
git add .
git commit -m "Fase 1: O Caderno publicável"
git branch -M main
git remote add origin git@github.com:<utilizador>/<repo>.git
git push -u origin main
```

## Roadmap

- **Fase 1 (feita):** conteúdo separado da demo + gerador, páginas legais, cabeçalhos de deploy, README.
- **Fase 2:** publicar, conteúdo real, 10–20 utilizadores, analítica leve sem cookies, iterar UX.
- **Fase 3:** Supabase (contas, sync do Livro, liquidação no servidor), notificações.
- **Fase 4:** subscrições, tips premium, liquidação automática por resultados, PWA.

## Notas

- Sem dependências de runtime; único requisito opcional é Node ≥ 18 para gerar `data.js`.
- As edições em `conteudo/demo/` são fictícias e aparecem com o aviso "Edição de demonstração".
- O Caderno não recebe apostas nem intermedeia pagamentos. +18. Jogo responsável.
