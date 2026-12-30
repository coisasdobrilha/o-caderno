# RGPD, privacidade e fornecedores

Nota operacional de apoio; não substitui revisão jurídica. A política publicada está em `app.js` (`PAGINAS_LEGAIS.privacidade`, rota `#/privacidade`).

## Responsável e contacto

- Responsável pelo tratamento: proprietário do O Caderno (contacto público `ocadernodeapostas@gmail.com`).
- Encarregado de proteção de dados: não aplicável nesta escala; o contacto serve para pedidos de acesso, retificação, eliminação e portabilidade.

## Fornecedores / subcontratantes

| Fornecedor | Finalidade | Dados tratados | Estado / nota |
| --- | --- | --- | --- |
| **Supabase** | Base de dados PostgreSQL, autenticação (ligação mágica) e API | Conteúdo editorial, contas de leitor (email, perfil, banca, talões), autores/`admin_emails`, auditoria | Plano Free. **Região UE confirmada por evidência técnica (30/12/2026):** host do Session pooler `aws-1-eu-west-1.pooler.supabase.com` (eu-west-1, Irlanda); falta guardar captura do dashboard como prova visual. DPA arquivado em `OneDrive\Documentos\O Caderno\DPAs` (ver abaixo). |
| **Brevo** | Envio dos emails de ligação mágica (SMTP próprio configurado na Supabase) | Endereço de email do destinatário e metadados do envio | Conta configurada; remetente `ocadernodeapostas@gmail.com` verificado. DPA (Anexo 2, versão 15/02/2026) arquivado em `OneDrive\Documentos\O Caderno\DPAs`; falta confirmar logs/limites no painel Brevo. |
| **GitHub Pages** | Alojamento estático do site público e do `/admin.html` | Dados técnicos dos pedidos (IP, user-agent, hora) nos logs do fornecedor | Plano gratuito. Política de privacidade e lista de subcontratantes arquivadas em 30/12/2026; a página do DPA do GitHub devolveu 404/500 nessa data — falta obter/confirmar o DPA aplicável na conta GitHub. |
| **Microsoft (OneDrive)** | Guarda as cópias de segurança completas encriptadas (AES-256) | Apenas ficheiro `.zip.gpg` cifrado; a frase-senha fica separada num gestor de palavras-passe | O backup completo é local (`scripts/backup.ps1`) e a cópia para OneDrive é sincronizada pela conta pessoal do proprietário. Arquivados o DPA Microsoft (nov/2026, EN/PT), a Declaração de Privacidade e o Contrato de Serviços Microsoft (o OneDrive pessoal rege-se por estes dois últimos). Falta a segunda cópia encriptada fora do OneDrive (regra 3-2-1). |

## Medidas técnicas e organizativas

- Palavras-passe: não existem; só ligação mágica por email. O registo por email/password da Supabase Auth deve ser confirmado como fechado na configuração do projeto (ou, se a API não permitir separar, documentar o risco e monitorizar contas em **Authentication → Users**).
- Privilégios mínimos: RLS em todas as tabelas; `admin_emails` e `auditoria` sem acesso público; chaves secretas só no servidor/scripts locais.
- Backups: encriptados com GPG AES-256, retenção de 30 diários (coerente com o prazo de 30 dias divulgado na política), cópia principal em OneDrive e segunda cópia fora do OneDrive (ver [`supabase/BACKUPS.md`](../supabase/BACKUPS.md)).
- Limites de abuso: a Supabase aplica 30 emails/hora e 60 s por utilizador no SMTP próprio; rever logs da Brevo se o site abrir ao público.
- Minimização: o Livro funciona localmente sem conta; a conta é opcional e permite exportar/apagar em **A minha conta**.

## Evidências arquivadas (30/12/2026)

Pasta local fora do repositório: `C:\Users\Brilhante\OneDrive\Documentos\O Caderno\DPAs` (índice, origens, datas e SHA-256 em `README.md` dessa pasta).

- Supabase: DPA atual (PDF impresso da página oficial em 30/12/2026).
- Brevo: Anexo 2 — DPA (versão 15/02/2026).
- Microsoft: DPA novembro/2026 (EN e PT-PT), Declaração de Privacidade e Contrato de Serviços Microsoft.
- GitHub: Política de Privacidade e lista de Subcontratantes; DPA não acessível em 30/12/2026 (404/500) — pendente.
- Região do projeto: `eu-west-1` (Irlanda, UE), evidenciada pelo host do pooler no manifesto do backup de 30/12/2026.

## Pendências antes de lançamento comercial

- [ ] Guardar captura do dashboard da Supabase com a região do projeto (prova visual complementar à evidência técnica).
- [ ] Confirmar/arquivar o DPA do GitHub aplicável ao plano gratuito (página oficial indisponível em 30/12/2026) e registar a aceitação dos DPAs nos painéis dos fornecedores.
- [ ] Fechar o registo por email/password na Supabase: `GET /auth/v1/settings` devolveu `disable_signup: false` em 30/12/2026. Desligar "Allow new users to sign up" em Authentication → Providers → Email (ou Management API) e confirmar que passa a `true`.
- [ ] Rever limites de pedidos de ligação mágica e logs da Brevo no painel.
- [ ] Revisão jurídica dos textos legais (Termos, Privacidade, Jogo responsável) por profissional antes de lançamento comercial (checklist de apoio em [`revisao-juridica.md`](revisao-juridica.md)).
- [ ] Definir rotina de resposta a incidentes e titular alternativo (ver H2.4 do plano).
