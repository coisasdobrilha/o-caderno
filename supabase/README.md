# Supabase — desenho e migrações (Fase 3)

Esta pasta guarda o esquema da base de dados para quando abrirmos contas e sincronização. **Ainda não é necessária para o site funcionar**: o protótipo usa `localStorage`.

## Decisão

- **PostgreSQL gerido no Supabase** (plano gratuito): Auth por *magic link*, Row Level Security e API auto-gerada.
- **Git** continua a ser a fonte editorial (edições, teses, odds de referência). A tabela `tips` é um espelho operacional, sincronizado no deploy; as edições `demo` nunca entram na base.
- **Lucro e retorno não se guardam**: a view `v_apostas_resumo` calcula-os a partir de `tips.estado`, `bets.odd` e `bets.valor`, com as mesmas regras do `app.js`.

## Migrações

- `migrations/20261226000001_esquema_inicial.sql` — tabelas `profiles`, `tips`, `bets`, view de resumo, triggers, grants e políticas RLS.

Aplicar quando o projeto existir (uma vez):

```bash
supabase link --project-ref <ref-do-projeto>
supabase db push
```

Alternativa sem CLI: colar o SQL no **SQL Editor** do painel Supabase.

## Contas e Auth (a configurar no painel)

- Ativar **Email OTP / Magic Link** e desativar signups que não interessem.
- Definir o URL do site publicado em *Authentication → URL Configuration*.
- No browser só entram `SUPABASE_URL` e a chave `anon` (pública). A chave `service_role` só é usada em scripts locais/deploy para sincronizar `tips` e nunca vai para o frontend.

## Sincronização prevista

1. Script de deploy lê o `data.js` gerado (ou `conteudo/`), ignora edições `demo` e faz *upsert* dos palpites em `tips` via `service_role` (id, edição, data, competição, evento, mercado, seleção, odd de referência, unidades, risco, tese, `publicado_em = data + hora`).
2. Ao liquidar, atualiza `tips.estado` e `tips.liquidado_em`; todos os talões desse palpite herdam o estado na view.
3. No primeiro login, o cliente envia os talões do `localStorage` para `bets` (uma vez) e passa a ler a view.

## Próximos passos quando chegarmos aqui

- Criar o projeto Supabase e aplicar a migração.
- Criar `supabase/functions` ou script de seed dos palpites.
- Adaptar o `app.js`: camada de dados (local vs. conta), Auth UI, RLS a funcionar de ponta a ponta.
- Só depois: subscrições e tips premium protegidas no servidor.
