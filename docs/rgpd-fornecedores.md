# RGPD, privacidade e fornecedores

Nota operacional de apoio; não substitui revisão jurídica. A política publicada está em `app.js` (`PAGINAS_LEGAIS.privacidade`, rota `#/privacidade`).

## Responsável e contacto

- Responsável pelo tratamento: proprietário do O Caderno (contacto público `ocadernodeapostas@gmail.com`).
- Encarregado de proteção de dados: não aplicável nesta escala; o contacto serve para pedidos de acesso, retificação, eliminação e portabilidade.

## Fornecedores / subcontratantes

| Fornecedor | Finalidade | Dados tratados | Estado / nota |
| --- | --- | --- | --- |
| **Supabase** | Base de dados PostgreSQL, autenticação (ligação mágica) e API | Conteúdo editorial, contas de leitor (email, perfil, banca, talões), autores/`admin_emails`, auditoria | Plano Free. **Confirmar a região do projeto** (Dashboard → Project Settings → General) e guardar prova (captura/registo) de que é UE. Aceitar/arquivar o DPA da Supabase. |
| **Brevo** | Envio dos emails de ligação mágica (SMTP próprio configurado na Supabase) | Endereço de email do destinatário e metadados do envio | Conta configurada; remetente `ocadernodeapostas@gmail.com` verificado. Arquivar DPA/termos e rever logs periodicamente. |
| **GitHub Pages** | Alojamento estático do site público e do `/admin.html` | Dados técnicos dos pedidos (IP, user-agent, hora) nos logs do fornecedor | Plano gratuito. Arquivar termos/DPA aplicável. |
| **Microsoft (OneDrive)** | Guarda as cópias de segurança completas encriptadas (AES-256) | Apenas ficheiro `.zip.gpg` cifrado; a frase-senha fica separada num gestor de palavras-passe | O backup completo é local (`scripts/backup.ps1`) e a cópia para OneDrive é sincronizada pela conta pessoal do proprietário. Convém manter também uma cópia encriptada fora do OneDrive (regra 3-2-1). |

## Medidas técnicas e organizativas

- Palavras-passe: não existem; só ligação mágica por email. O registo por email/password da Supabase Auth deve ser confirmado como fechado na configuração do projeto (ou, se a API não permitir separar, documentar o risco e monitorizar contas em **Authentication → Users**).
- Privilégios mínimos: RLS em todas as tabelas; `admin_emails` e `auditoria` sem acesso público; chaves secretas só no servidor/scripts locais.
- Backups: encriptados com GPG AES-256, retenção de 30 diários (coerente com o prazo de 30 dias divulgado na política), cópia principal em OneDrive e segunda cópia fora do OneDrive (ver [`supabase/BACKUPS.md`](../supabase/BACKUPS.md)).
- Limites de abuso: a Supabase aplica 30 emails/hora e 60 s por utilizador no SMTP próprio; rever logs da Brevo se o site abrir ao público.
- Minimização: o Livro funciona localmente sem conta; a conta é opcional e permite exportar/apagar em **A minha conta**.

## Pendências antes de lançamento comercial

- [ ] Confirmar a região UE do projeto Supabase e arquivar essa prova.
- [ ] Arquivar/verificar os DPAs aplicáveis (Supabase, Brevo, GitHub, Microsoft).
- [ ] Confirmar que o registo por email/password está fechado na API da Supabase (ou documentar o risco e monitorizar).
- [ ] Rever limites de pedidos de ligação mágica e logs da Brevo.
- [ ] Revisão jurídica dos textos legais (Termos, Privacidade, Jogo responsável) por profissional antes de lançamento comercial.
- [ ] Definir rotina de resposta a incidentes e titular alternativo (ver H2.4 do plano).
