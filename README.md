# O Caderno

Jornal pessoal de apostas: palpites em prosa, contas em linha. Um único tipster, interface só de texto, sem logótipos nem dependências.

**Estado:** Fase 1 concluída e publicada em <https://coisasdobrilha.github.io/o-caderno/> (pré-visualização com as edições demo). A primeira edição real entra pelo fluxo abaixo. Contas, sincronização e liquidação automática ficam para a Fase 3.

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
scripts/nova-edicao.js      cria o rascunho da próxima edição (n.º, data e IDs seguintes)
supabase/                   esquema SQL e notas da base de dados (Fase 3)
.github/workflows/          validação automática: conteúdo, data.js em sincronia, sintaxe
_headers                    cabeçalhos de segurança/cache (Cloudflare Pages e Netlify)
.nojekyll                   diz ao GitHub Pages para servir os ficheiros tal como estão
robots.txt                  indexação
```

## Publicar uma edição

1. Cria o rascunho: `node scripts/nova-edicao.js` (data de hoje) ou `node scripts/nova-edicao.js 2026-12-28 --palpites 3`.
   - O script lê as edições existentes (demo incluídas), escolhe o próximo `numero` e os próximos `id` de palpite, e cria `conteudo/edicoes/AAAA-MM-DD.json` com `"rascunho": true`.
   - Enquanto `"rascunho": true` estiver no ficheiro, `gerar-data.js` recusa publicar. Assim não há risco de ir para o ar com texto de exemplo.
2. Edita o ficheiro (manchete, intro, nota, equipas, mercado, seleção, odd, risco, tese) e **apaga a linha `"rascunho": true`**. Regras validadas:
   - `numero` inteiro único; `data` `AAAA-MM-DD`; `hora` `HH:MM`;
   - `id` de palpite único em todas as edições (texto, ex.: `"050"`);
   - `estado` em `pendente | ganha | perde | anulada | meia-ganha | meia-perde`;
   - `risco` em `baixo | médio | alto`; `odd >= 1.01`; `unidades > 0`.
3. Corre `node scripts/gerar-data.js`. Se houver erros, o `data.js` não é tocado. O script também atualiza em `index.html` as versões (`?v=hash`) de `styles.css`, `data.js` e `app.js`, para ultrapassar a cache de 10 minutos do GitHub Pages.
4. Abre o site e confirma a edição de hoje, o arquivo e o talão.
5. Commit e push — o deploy publica em ~1 minuto. O GitHub Actions (`Validar conteúdo`) confirma que o conteúdo é válido e que o `data.js` foi regenerado.

As edições são ordenadas por `data` (mais recente primeiro); a primeira é a "edição de hoje". Para esconder as edições de demonstração (quando existir conteúdo real), põe `"incluirDemos": false` em `conteudo/config.json` e volta a correr o script.

Estados e liquidação: `ganha` → `valor × (odd − 1)`; `perde` → `−valor`; `anulada` → `0`; `meia-ganha` → metade do lucro; `meia-perde` → metade do valor perdido. No protótipo, a liquidação de palpites em aberto é feita à mão no Livro ("Liquidar à mão (demo)") e fica guardada no navegador.

## Publicar online (0 €)

**GitHub Pages (atual)**

- Site: <https://coisasdobrilha.github.io/o-caderno/> · repositório: <https://github.com/coisasdobrilha/o-caderno>
- Configuração: *Settings → Pages → Deploy from a branch*: `main`, pasta `/`. O `.nojekyll` faz o Pages servir os ficheiros sem processamento.
- Cada push para `main` publica em ~1 minuto.
- Limitações: o repositório é público e o GitHub Pages ignora o `_headers` (por isso não há CSP nem cache longo nos tipos de letra). Não há nada sensível no repositório.

**Cloudflare Pages (alternativa recomendada a prazo)**

1. Cloudflare Dashboard → *Workers & Pages* → *Create* → *Pages* → *Connect to Git* e escolhe o repositório.
2. Build command: vazio. Output directory: `/`. Deploy.
3. Benefícios: repositório privado, `_headers` aplicado (CSP, cache), domínio próprio simples. Se um dia adicionares Supabase, atualiza o `connect-src` da CSP em `_headers`.
4. Domínio próprio (opcional, ≈10 €/ano): *Custom domains* → adicionar domínio. Também funciona em GitHub Pages, com um ficheiro `CNAME`.

**Netlify** funciona de forma equivalente à Cloudflare (sem build; publish directory `.`; `_headers` respeitado).

## Base de dados (quando abrirmos contas)

Ver [`supabase/README.md`](supabase/README.md). Resumo: PostgreSQL no Supabase, migração em `supabase/migrations/20261226000001_esquema_inicial.sql`, RLS por utilizador, `tips` espelhados do Git e lucro calculado numa view. Nada disto é necessário para o site atual funcionar.

## Antes de publicar a sério — checklist

- [x] Contacto público: `ocadernodeapostas@gmail.com` (Expediente e páginas legais).
- [x] Publicado em GitHub Pages: <https://coisasdobrilha.github.io/o-caderno/>.
- [ ] Rever os textos legais com apoio jurídico antes do lançamento comercial.
- [ ] Criar a primeira edição real com `node scripts/nova-edicao.js` e decidir se as demos ficam visíveis.
- [ ] Testar no telemóvel: edição, talão, Livro, arquivo.
- [ ] Domínio próprio (opcional).
- [ ] (Fase 3) projeto Supabase, migração, Auth por magic link, CSP e sync do Livro.

## Git

Repositório já inicializado e ligado ao GitHub (`origin = https://github.com/coisasdobrilha/o-caderno.git`). Ciclo normal:

```bash
node scripts/gerar-data.js      # se mexeste em conteudo/
git add -A
git commit -m "Edição n.º 13"
git push
```

## Roadmap

- **Fase 1 (feita):** conteúdo separado da demo + gerador, páginas legais, publicação em GitHub Pages, fluxo de edição e validação automática.
- **Fase 2 (em curso):** primeira edição real, testes no telemóvel, 10–20 utilizadores, analítica leve sem cookies, iterar UX.
- **Fase 3:** Supabase (contas, sync do Livro, liquidação no servidor), notificações.
- **Fase 4:** subscrições, tips premium, liquidação automática por resultados, PWA.

## Notas

- Sem dependências de runtime; único requisito opcional é Node ≥ 18 para gerar `data.js`.
- As edições em `conteudo/demo/` são fictícias e aparecem com o aviso "Edição de demonstração".
- O Caderno não recebe apostas nem intermedeia pagamentos. +18. Jogo responsável.
