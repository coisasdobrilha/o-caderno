# Alojamento, CSP e isolamento do admin

Estado atual (dezembro de 2026): o site está em **GitHub Pages** (`https://coisasdobrilha.github.io/o-caderno/`). O GitHub Pages **ignora o ficheiro `_headers`**, por isso os cabeçalhos HTTP definidos aí (HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, CSP e `frame-ancestors`) não chegam ao browser.

**Verificado em produção a 29/12/2026:** o HTML servido em `https://coisasdobrilha.github.io/o-caderno/` já inclui a CSP em `<meta>` e `tema.js`; os cabeçalhos HTTP `content-security-policy`, `x-frame-options` e `strict-transport-security` continuam ausentes porque o GitHub Pages ignora o `_headers`.

## O que já está ativo

- O script inline do tema saiu de `index.html` e `admin.html` para `tema.js` (externo, com `?v=` atualizado por `scripts/atualizar-data.js` ou, no modo offline, `scripts/gerar-data.js`).
- As duas páginas têm uma **CSP em `<meta http-equiv="Content-Security-Policy">`**, aplicada pelo browser mesmo em GitHub Pages:
  - `default-src 'self'`
  - `script-src 'self'` (sem `'unsafe-inline'` em scripts)
  - `style-src 'self' 'unsafe-inline'` (há atributos `style="..."` em elementos gerados por `app.js`; não há CSS externo)
  - `img-src 'self' data:` (o favicon é um SVG em `data:`)
  - `font-src 'self'`
  - `connect-src 'self' https://*.supabase.co` (só a API/auth da Supabase)
  - `object-src 'none'`, `base-uri 'self'`, `form-action 'none'`
- O `_headers` já está pronto para quando o alojamento passar a aplicá-lo (`script-src 'self'`, `frame-ancestors 'none'`, HSTS, etc.).
- Os campos editoriais e de autor são escapados no site público e há um teste de regressão (`tests/xss-regression.test.js`) no CI.

**Limites da CSP em `<meta>`:** o browser ignora `frame-ancestors`, `report-uri` e `sandbox` quando vêm em `<meta>`. Por isso, enquanto o alojamento for GitHub Pages, **não há proteção contra clickjacking** (`frame-ancestors 'none'` / `X-Frame-Options`) nem HSTS/Referrer-Policy/Permissions-Policy. O risco de XSS está mitigado pelo escape e pela CSP de scripts; o de clickjacking só fecha com cabeçalhos HTTP reais.

## Decisão pendente: manter GitHub Pages ou migrar

| Opção | Vantagens | Custo / passos |
| --- | --- | --- |
| **Manter GitHub Pages** (curto prazo) | Zero custo, deploy já a funcionar, nada a mudar | Aceitar a ausência de `frame-ancestors`/HSTS e ficar com a CSP em `<meta>` |
| **Cloudflare Pages** (recomendado se migrar) | Plano gratuito, aplica `_headers` desse repositório, domínio próprio opcional, HTTPS/HSTS | Criar projeto ligado ao GitHub, sem build (output `/`), **não** definir comando de build; testar login e Redirect URLs |
| **Netlify** | Também aplica `_headers` no plano gratuito | Idêntico, com `netlify.toml` ou configuração de publish `.` |

### Passos de migração para Cloudflare Pages (ou Netlify)

1. Criar um projeto/site ligado ao repositório `coisasdobrilha/o-caderno`, branch `main`, **sem comando de build** e com o diretório de saída na raiz do repositório (onde estão `index.html`, `admin.html`, `_headers`, `styles.css`, etc.).
2. Confirmar que `_headers` é aplicado (em Cloudflare Pages o ficheiro tem de estar na raiz do output; em Netlify também):
   ```powershell
   curl.exe -sI https://<novo-endereco>/index.html
   ```
   Devem aparecer `content-security-policy` (com `frame-ancestors 'none'`), `strict-transport-security`, `x-content-type-options`, `referrer-policy`, `permissions-policy` e `x-frame-options`.
3. Abrir o site e o `/admin.html` com a consola do browser aberta e confirmar que não há erros de CSP (nem pedidos bloqueados).
4. Na Supabase → **Authentication → URL Configuration**, adicionar o novo endereço às **Redirect URLs** (raiz, `index.html`, `admin.html`) e definir o **Site URL** para o endereço novo.
5. Testar: login de leitor (ligação mágica + Livro sincronizado), login de autor/proprietário em `/admin.html`, criação de rascunho, publicação e **Plataforma → Conteúdo**. Atualizar `docs`/README com o endereço novo.
6. Só depois de validar, apontar o endereço principal/domínio para o novo alojamento. O GitHub Pages pode ficar como espelho ou ser desativado.

### Isolar o admin num subdomínio (opcional, só com domínio próprio)

O site público e o `/admin.html` partilham a mesma origem, logo o mesmo `localStorage`. Se no futuro houver domínio próprio (ex.: `caderno.exemplo.pt`), colocar o admin em `admin.caderno.exemplo.pt` (mesmo repositório, outro projeto/página ou regra de rewrite) separa o armazenamento das sessões de administração do site público. Requer atualizar as Redirect URLs na Supabase e testar os dois logins. Não é obrigatório para avançar; o escape + CSP já cobrem o vetor XSS conhecido.

## Regras a manter

- Nada de `service_role`/chaves secretas no browser ou no repositório; só a chave `publishable`/`anon` em `config.js`.
- Nada de scripts, fontes, imagens ou analítica de terceiros no site público; a única origem externa permitida é `https://*.supabase.co`.
- Se um dia entrarem estilos inline novos, preferir classes em `styles.css`; se forem removidos os `style="..."` de `app.js`, retirar `'unsafe-inline'` de `style-src` na CSP (meta e `_headers`).
- Atualizar as duas CSP (metas em `index.html`/`admin.html` e `_headers`) sempre que mudar uma origem permitida.
