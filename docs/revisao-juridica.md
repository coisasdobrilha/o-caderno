# Revisão jurídica — checklist de apoio

Documento de trabalho para levar a um profissional (advogado/jurista) antes do lançamento comercial. **Não é parecer jurídico.** Contexto operacional em [`rgpd-fornecedores.md`](rgpd-fornecedores.md); textos publicados no site em `#/termos`, `#/privacidade`, `#/jogo-responsavel` e `#/expediente`.

## 1. Enquadramento do projeto

- O Caderno publica análises e palpites desportivos (+18), **não recebe apostas nem intermedeia pagamentos**; o Livro é um registo pessoal do leitor (local ou conta opcional).
- Sem publicidade, sem subscrições na Fase 1–3 (Fase 4 adiada). Custo zero de operação.
- Responsável pelo tratamento: proprietário individual; contacto `ocadernodeapostas@gmail.com`.

## 2. Textos a rever

- [ ] **Termos:** natureza editorial/informativa, ausência de garantia de resultados, uso do Livro, idade mínima (+18), responsabilidade, alterações, lei aplicável e foro.
- [ ] **Privacidade:** finalidades e bases legais (execução do serviço/conta, consentimento no que aplicável, legítimo interesse na segurança), categorias de dados (email, perfil, banca, talões), prazos de conservação (incluindo backups encriptados até 30 dias), fornecedores (Supabase, Brevo, GitHub Pages, Microsoft/OneDrive), direitos e como exercê-los, autoridade de controlo (CNPD).
- [ ] **Jogo responsável:** avisos +18, sinais de alerta, autoexclusão/SNS, ausência de incentivo ao jogo, links úteis e linguagem não enganosa.
- [ ] **Expediente:** identificação do responsável e contacto; verificar se é exigível identificação adicional (NIF/endereço) para o tipo de projeto.
- [ ] **Ligações aos fornecedores** nos textos e eventual referência à transferência internacional (EUA) com garantias (SCC/DPA) — confirmar redação.

## 3. Publicidade e regras do jogo

- [ ] Confirmar se a publicação de palpites desportivos e a menção a casas de apostas exigem algum regime específico (publicidade a jogos de fortuna ou azar, proteção de menores, código de conduta publicitário em Portugal).
- [ ] Confirmar que não há afirmações de rendimento garantido ou promessas de lucro nos textos e no guia de tipsters.
- [ ] Avaliar aviso sobre apostas apenas para maiores de 18 anos e eventual registo/política de menores.

## 4. RGPD e segurança

- [ ] Política de privacidade em linguagem clara e acessível; caminho de exportação e eliminação da conta descrito e funcional (`A minha conta`).
- [ ] Contratos/DPAs arquivados: Supabase, Brevo, Microsoft (OneDrive); obter o DPA do GitHub (pendente em 30/12/2026).
- [ ] Registo de atividades de tratamento (art. 30.º) — este documento + `rgpd-fornecedores.md` servem de base.
- [ ] Avaliar necessidade de avaliação de impacto (AIPD): provavelmente não aplicável nesta escala, confirmar.
- [ ] Procedimento de resposta a titulares (prazo de 1 mês) e a violações de dados (72 h) — ver H2.4 do plano.
- [ ] Idade mínima: confirmar redação (serviço reservado a +18) e mecanismo de controlo mínimo.

## 5. Decisões pendentes do proprietário

- [ ] Confirmar `disable_signup: true` na Supabase Auth (registo apenas por ligação mágica).
- [ ] Confirmar região UE do projeto com captura do dashboard.
- [ ] Confirmar segunda cópia de backups fora do OneDrive e atualizar a política se mudar de fornecedor.
- [ ] Aceitar/arquivar os DPAs nos painéis dos fornecedores e guardar data.
- [ ] Data e nome de quem fez a revisão jurídica; versão dos textos revista e publicação.

## Registo

| Data | Revisor | Âmbito | Resultado / ações | Próxima revisão |
| --- | --- | --- | --- | --- |
| _pendente_ | — | — | — | — |
