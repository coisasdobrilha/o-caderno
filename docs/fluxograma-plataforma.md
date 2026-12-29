# Fluxograma hierárquico da plataforma

Visão geral da estrutura do **O Caderno**: site público, área privada, papéis de acesso, secções da Plataforma e infraestrutura.

```mermaid
flowchart TD
    ROOT["O Caderno<br/>GitHub Pages · HTML/CSS/JS estático"]

    ROOT --> PUBLICO["Site público<br/>index.html"]
    ROOT --> ADMIN["Área privada<br/>admin.html"]
    ROOT --> INFRA["Infraestrutura e operação"]

    %% ---------- Site público ----------
    PUBLICO --> PUB_EDICAO["Edição<br/>#/hoje · #/edicao/n.º"]
    PUBLICO --> PUB_ARQUIVO["Arquivo<br/>#/arquivo"]
    PUBLICO --> PUB_AUTORES["Autores<br/>#/autores · #/autor/slug"]
    PUBLICO --> PUB_LIVRO["Livro<br/>#/livro"]
    PUBLICO --> PUB_CONTA["A minha conta<br/>#/conta"]
    PUBLICO --> PUB_EXPEDIENTE["Expediente e páginas legais<br/>#/expediente · termos · privacidade · jogo-responsável"]
    PUBLICO --> PUB_ESTADO["Aviso global e modo de manutenção<br/>definicoes (Supabase)"]

    PUB_EDICAO --> PUB_TALAO["Ler palpites · registar talão · acompanhar resultados"]
    PUB_LIVRO --> LIVRO_LOCAL["Sem conta<br/>localStorage do navegador"]
    PUB_LIVRO --> LIVRO_SYNC["Com conta de leitor<br/>profiles + bets no Supabase"]
    PUB_CONTA --> CONTA_MAGIC["Entrar por ligação mágica<br/>email via Brevo SMTP"]
    PUB_CONTA --> CONTA_ACOES["Migrar talões locais · exportar dados · apagar conta"]

    %% ---------- Área privada ----------
    ADMIN --> LOGIN["Entrada por ligação mágica<br/>email tem de estar em admin_emails"]
    LOGIN --> PAPEL{"Papel em admin_emails"}

    PAPEL -->|tipster| TIP_ED["Edições<br/>só as suas"]
    PAPEL -->|proprietario| PROP_ED["Edições<br/>todas as edições"]
    PAPEL -->|proprietario| AUTORES["Autores<br/>criar, editar, desativar e gerir papéis"]
    PAPEL -->|proprietario| PLATAFORMA["Plataforma<br/>sete secções"]

    TIP_ED --> ED_GESTAO["Criar rascunho · agendar/publicar · corrigir odds · liquidar · enviar rascunho para a lixeira"]
    PROP_ED --> ED_GESTAO

    PLATAFORMA --> PL_PAINEL["Painel<br/>totais de edições, palpites, autores e apostas"]
    PLATAFORMA --> PL_PESQUISA["Pesquisa<br/>global no conteúdo"]
    PLATAFORMA --> PL_LIXEIRA["Lixeira<br/>restaurar ou eliminar definitivamente"]
    PLATAFORMA --> PL_VERSOES["Versões<br/>histórico e reposição de edições"]
    PLATAFORMA --> PL_AUDITORIA["Auditoria<br/>registos com filtros e antes/depois"]
    PLATAFORMA --> PL_DEFINICOES["Definições<br/>aviso global e manutenção do site"]
    PLATAFORMA --> PL_CONTEUDO["Conteúdo<br/>exportar/importar JSON editorial<br/>modos Atualizar e Substituir<br/>(após migração 000006)"]

    %% ---------- Infraestrutura ----------
    INFRA --> SUPABASE["Supabase<br/>PostgreSQL + Auth + RLS"]
    SUPABASE --> DADOS["Tabelas<br/>editions · tips · autores · admin_emails<br/>definicoes · profiles · bets · auditoria · versoes"]
    SUPABASE --> RPCS["RPCs security definer<br/>validação de capacidades e operações atómicas"]
    INFRA --> BREVO["Brevo SMTP<br/>ligações mágicas de autor e leitor"]
    INFRA --> BACKUP["Backup completo diário encriptado<br/>GPG AES-256 · OneDrive pessoal"]
    INFRA --> FALLBACK["Fallback estático<br/>data.js se a base falhar"]

    PUBLICO -.-> SUPABASE
    LOGIN -.-> SUPABASE
    ED_GESTAO -.-> SUPABASE
    AUTORES -.-> SUPABASE
    PLATAFORMA -.-> SUPABASE
```

## Árvore hierárquica (resumo em texto)

```text
O Caderno
├── Site público (index.html)
│   ├── Edição de hoje / edição n.º
│   ├── Arquivo
│   ├── Autores e perfil público do autor
│   ├── Livro (localStorage ou sincronizado com conta)
│   ├── A minha conta (ligação mágica, migração, exportar, apagar)
│   ├── Expediente e páginas legais
│   └── Aviso global e manutenção
├── Área privada (admin.html)
│   ├── Entrada por ligação mágica (email em admin_emails)
│   ├── Tipster
│   │   └── Edições próprias (rascunho, agendar, publicar, liquidar)
│   └── Proprietário
│       ├── Todas as edições
│       ├── Autores e papéis
│       └── Plataforma
│           ├── Painel
│           ├── Pesquisa
│           ├── Lixeira
│           ├── Versões
│           ├── Auditoria
│           ├── Definições
│           └── Conteúdo (JSON; após migração 000006)
└── Infraestrutura
    ├── Supabase (PostgreSQL + Auth + RLS + RPCs)
    ├── Brevo SMTP (ligações mágicas)
    ├── Backup encriptado diário (OneDrive)
    └── Fallback estático data.js
```

## Regras de acesso em resumo

| Entrada | Quem entra | O que pode fazer |
| --- | --- | --- |
| Site público | Qualquer visitante | Ler edições e autores, usar o Livro local e páginas legais. |
| `#/conta` | Leitor com ligação mágica | Sincronizar o Livro, migrar talões locais, exportar dados e apagar a conta. |
| `/admin.html` como `tipster` | Email ativo em `admin_emails` com papel `tipster` | Criar e editar apenas as suas edições e palpites. |
| `/admin.html` como `proprietario` | Email ativo em `admin_emails` com papel `proprietario` | Gerir todas as edições, autores e a Plataforma. |
| **Conteúdo** | Proprietário, após a migração 6 | Exportar/importar o conteúdo editorial em JSON; complemento, não substitui o backup completo. |
