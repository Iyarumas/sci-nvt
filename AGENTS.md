# Guia do Agente — SESCINC Manager

## Regras Principais do Sistema

### Fonte da Verdade
- **`API_ENDPOINTS.md`** é a fonte única da verdade para todas as interações com Supabase
- **`AGENTS.md`** (este ficheiro) é o guia geral do agente — **deve ser atualizado sempre que houver alterações na estrutura do projeto**
- **Skills em `.opencode/skills/`** contêm instruções especializadas para cada módulo

### Regra de Auto-Manutenção do AGENTS.md

Sempre que fizeres alterações que afetem a estrutura do projeto, deves atualizar o `AGENTS.md` automaticamente:

| Tipo de Alteração | Secção a Atualizar |
|------------------|-------------------|
| Nova página/rota | Secção "Domínios Principais — Telas e Rotas" |
| Novo ficheiro em `src/services/` | Nenhuma (já referenciado no `API_ENDPOINTS.md`) |
| Novo diretório em `src/pages/` | Secção "Estrutura do Projeto" |
| Novo componente em `src/components/` | Secção "Estrutura do Projeto" |
| Novo hook em `src/hooks/` | Secção "Estrutura do Projeto" |
| Novo tipo em `src/types/` | Secção "Estrutura do Projeto" |
| Novo padrão de UI | Secção "Padrões de UI" |
| Novo serviço externo | Secção "Estrutura do Projeto" |
| Nova skill | Secção "Skills Disponíveis" + "Regras de Combinação de Skills" |
| Nova migration | Nenhuma (já referenciado no `API_ENDPOINTS.md`) |

**Checklist de atualização:**
- [ ] Adicionei/removi rotas no routing? → Atualizar tabelas de rotas
- [ ] Criei/removi diretórios? → Atualizar árvore do projeto
- [ ] Mudei padrões de UI? → Atualizar exemplos de código
- [ ] Mudei skills? → Atualizar lista de skills + combinações

### Regra de Escopo e Seguranca Operacional

Antes de qualquer implementacao, classificar explicitamente o pedido em uma destas areas:

| Escopo | Quando usar | Pastas/arquivos comuns |
|--------|-------------|------------------------|
| `frontend` | Telas, componentes, rotas, estilos, validacoes de UI, services do React | `frontend/src/**`, `frontend/public/**`, `frontend/Dockerfile` |
| `backend` | API NestJS, DTOs, controllers, services, migrations, consultas SQL, storage local | `backend/src/**`, `backend/database/**`, `backend/scripts/**`, `backend/Dockerfile` |
| `infra/deploy` | Docker, PostgreSQL, Caddy, Oracle VM, GitHub Actions, variaveis de ambiente, dominio/HTTPS | `docker-compose*.yml`, `deploy/**`, `.github/workflows/**`, `.env*.example`, `DEPLOY_ORACLE.md` |
| `ambos` | Mudancas que alteram contrato entre tela e API, modelo de dados usado pelo front, ou fluxo completo | `frontend/**` + `backend/**` + documentacao de API |

Regras obrigatorias:
- Se o escopo nao estiver claro e houver risco de afetar producao, banco, autenticacao, deploy ou dados, fazer uma pergunta curta antes de editar.
- Em pedido apenas de `frontend`, nao alterar migrations, Docker, GitHub Actions, VM, Caddy ou banco sem necessidade comprovada.
- Em pedido apenas de `backend`, nao alterar layout/UX do front sem necessidade comprovada de integracao.
- Em pedido `infra/deploy`, tratar VM Oracle, Docker volumes, `.env.production`, dominio DuckDNS, HTTPS e workflow do GitHub Actions como area sensivel.
- Nunca expor publicamente PostgreSQL (`5432`), pgAdmin (`5050`), backend direto (`3333`) ou Docker daemon (`2375/2376`).
- O PostgreSQL de producao deve continuar interno no Docker; acesso externo ao sistema deve passar por Caddy em `80/443`.
- Nao apagar volumes Docker, dumps, storage de PDFs, banco de producao ou arquivos em `/home/ubuntu/sci-nvt` sem autorizacao explicita e plano de backup.
- Migrations devem ser progressivas, idempotentes quando possivel e sem perda de dados. Qualquer alteracao destrutiva precisa de backup e confirmacao do usuario.
- Nunca commitar secrets, chaves SSH, senhas, tokens, dumps com dados sensiveis ou `.env.production`; usar apenas `.env.example`/`.env.production.example` com placeholders.
- Antes de mudar contrato front/back, atualizar/consultar `API_ENDPOINTS.md` e validar chamadas afetadas.
- Depois de alteracoes que possam afetar producao, validar build/typecheck/lint conforme o escopo e, quando aplicavel, confirmar API health e rota principal do front.

### Arquitetura de Dados
```
Frontend components → frontend/src/services/*.ts → frontend/src/lib/supabase.ts (HTTP adapter) → backend NestJS → PostgreSQL
```

- ❌ **Não voltar a chamar Supabase diretamente no front-end** — `frontend/src/lib/supabase.ts` é apenas um adapter de compatibilidade HTTP
- ❌ **Não usar Redux/RTK Query** — o padrão do app continua `useState` + `useEffect` + services
- ✅ Usar `useState` + `useEffect` + chamadas diretas aos services
- ✅ Backend novo em `backend/` segue NestJS (`Modules`, `Controllers`, `Services`, `DTOs`)
- ✅ Banco local em PostgreSQL via `docker-compose.yml`
- ✅ DataContext está planeado mas ainda não implementado
- ✅ Error handling: usar `handleSupabaseError(err)` — **nunca** `console.error` silencioso
- 🔒 **Autenticacao:** a API exige token (`Authorization: Bearer`) em todas as rotas, exceto as marcadas com `@Public()` em `backend/src/auth/`. Login e cadastro por convite passam pelo servidor (`/auth/*`); a funcao do usuario vem sempre do banco, nunca do navegador. Permissoes do CRUD generico ficam em `backend/src/resources/resources.policy.ts`. Nunca criar usuario/senha padrao em migration; para o primeiro acesso use `npm run create-admin --workspace=backend`. Chamadas `fetch` diretas para a API devem usar `authorizedFetch`/`authHeaders` de `frontend/src/lib/apiClient.ts`.

### Convenções de Código
- Front-end: nomes de ficheiros `camelCase.ts` para services/utils, `PascalCase.tsx` para componentes
- Front-end: tipos em `frontend/src/types/<dominio>.ts`
- Front-end: services em `frontend/src/services/<dominio>Service.ts`
- Front-end: páginas em `frontend/src/pages/<Dominio>/<Dominio>.tsx`
- Back-end: módulos em `backend/src/<dominio>/`, DTOs em `dto/`, services e controllers por domínio
- Tabelas: `snake_case` na BD → `camelCase` no TypeScript (usar helpers `rowTo*` / `*ToRow`)
- Comandos do projeto: usar `npm` na raiz (`npm run dev:frontend`, `npm run dev:backend`, `npm run db:migrate`, `npm run db:import:supabase -- -ReplaceLocalData`, `npm run db:export:local`, `npm run prod:up`, `npm run prod:migrate`); no PowerShell do Windows, preferir `npm.cmd` se `npm` cair no shim `npm.ps1`.
- Versionamento visual: só atualizar a versão do front em `frontend/package.json` e no `package-lock.json` depois de aprovação explícita do usuário para subir o número do sistema. A interface deve exibir a versão via `__APP_VERSION__`, nunca como texto fixo.

### Regras de Negócio — Corrente de Substituição (Férias)

```
Hierarquia: GS(0) → BA-CE(1) → BA-LR(2) → BA-MC(3) → BA-2(4) → Ferista(5)
```

- **Substituto obrigatório** para BA-CE, BA-LR, BA-MC, GS
- **BA-2** só pode ser substituído por BA-2 ou Ferista
- **Ferista** é fim de linha (não precisa de substituto)
- Pessoas da equipe `Ferista` podem cadastrar férias sem substituto, inclusive com cargo `BA-2` ou `BA-MC`; essa exceção também se aplica ao cadastro manual e à Escala Anual.
- **Corrente**: A(férias) → B substitui A → C substitui B → D substitui C → ... até Ferista
- Cada substituto **herda o cargo** de quem está a substituir
- A corrente aparece na **Escala Diária** e no **LRO** (secção "Cadeia de Substituições")

Helpers em `src/types/ferias.ts`:
- `HIERARCHY` — array ordenado: GS, BA-CE, BA-LR, BA-MC, BA-2
- `getNextCargoNaCadeia(cargo)` — próximo cargo na hierarquia
- `isSubstitutoObrigatorio(cargo)` — se precisa de substituto
- `getCargosPermitidosSubstituto(cargo)` — cargos que podem substituir
- `EloCorrenteSubstituicao` — interface para elo da corrente

Serviço em `src/services/vigenciaSubstituicaoService.ts`:
- `processarCadeiaSubstituicao()` — novo algoritmo que cria a corrente completa na BD
- `calcularCorrenteSubstituicao()` — pré-visualiza a corrente (sem guardar)
- `resolverEfetivo()` — calcula o efetivo real considerando substituições (já existente)
- `processarCascata()` — mantida para compatibilidade (deprecated)

---

## Skills Disponíveis

### Como usar
Sempre que iniciares uma tarefa, carrega a skill correspondente:

```
rtk skill <nome-da-skill>
```

### Lista de Skills

| Skill | Comando | Quando Usar |
|-------|---------|-------------|
| Consistência de API | `rtk skill api-consistency` | Qualquer alteração que afete dados |
| Novo Endpoint API | `rtk skill api-endpoint` | Criar um novo endpoint Supabase |
| Desenvolvimento de Feature | `rtk skill feature` | Desenvolvimento completo de funcionalidade |
| Correção de Bug | `rtk skill bug-fix` | Investigar e corrigir bugs |
| Geração de PDF | `rtk skill pdf` | Trabalhos com PDF |
| Testes UI/QA | `rtk skill ui-qa` | Testar funcionalidades |
| Release Check | `rtk skill release-check` | Verificação pré-deploy |
| Bombeiros/APOCs | `rtk skill bombeiros-apocs` | CRUD de bombeiros e APOCs |
| Escalas | `rtk skill escalas` | Escalas diárias e mensais |
| Filtros/Relatórios | `rtk skill filtros-relatorios` | Padrões de filtro e relatório |
| LRO | `rtk skill lro` | Módulo LRO |
| PTR-BA | `rtk skill ptr-ba` | Módulo PTR-BA |

### Regras de Combinação de Skills

Podes combinar múltiplas skills carregando-as em sequência. A ordem importa:

| Combinação | Quando Usar |
|------------|-------------|
| `api-consistency` + `feature` | Criar nova feature que mexe com dados |
| `api-endpoint` + `feature` | Criar feature com nova tabela Supabase |
| `api-consistency` + `bug-fix` | Corrigir bug que afeta o fluxo de dados |
| `feature` + `pdf` | Feature que gera PDFs |
| `feature` + `ui-qa` | Feature que precisa de testes |
| `escalas` + `feature` | Feature específica de escalas |
| `ptr-ba` + `feature` | Feature específica de PTR-BA |
| `lro` + `pdf` | Geração de LRO em PDF |
| `bombeiros-apocs` + `api-endpoint` | Novo endpoint para bombeiros/APOCs |
| `filtros-relatorios` + `feature` | Feature com filtros e relatórios |
| `release-check` + `ui-qa` | Verificação final antes de deploy |
| `bug-fix` + `ui-qa` | Corrigir bug e verificar se funciona |

**Regra geral:** Carrega primeiro a skill mais específica do domínio, depois a skill genérica.

---

## Domínios Principais — Telas e Rotas

### Dashboard
| Rota | Tela | Descrição |
|------|------|-----------|
| `/` | Dashboard | Visão geral com KPIs e métricas operacionais |

### Tutoriais
| Rota | Tela | Descrição |
|------|------|-----------|
| `/tutorial/dia-a-dia` | Tutorial do Dia a Dia | Tutorial animado da rotina operacional do plantão, mostrando a sequência Escala Mensal → Escala Diária → PTR-BA → registros diários → Gerar LRO |

### Cadastro (Admin/Desenvolvedor)
| Rota | Tela | Descrição |
|------|------|-----------|
| `/cadastro/bombeiros` | Bombeiros | Cadastro de bombeiros e equipas operacionais |
| `/cadastro/apoc` | APOCs | Pessoal do Centro de Operações Aeroportuárias (ASUR) |
| `/cadastro/viaturas` | Viaturas | Cadastro de veículos operacionais |
| `/cadastro/equipamentos` | Equipamentos | Inventário de equipamentos |
| `/cadastro/extintores` | Extintores | Cadastro e manutenção de extintores |
| `/cadastro/agentes-extintores` | Agentes Extintores | Estoque de LGE, PQS, nitrogênio e demais agentes extintores |
| `/cadastro/hidrantes` | Hidrantes | Pontos de água e hidrantes |
| `/cadastro/documentos` | Gerenciar Documentos | Templates de documentos para preenchimento e assinatura |
| `/cadastro/ferias` | Férias | Controlo de férias, escala anual e substituições do efetivo; botão Gerar Relatório de Férias ao lado de Quadro de Efetivos, com mês/ano, afastados opcionais, prévia, impressão e PDF; também aparece como item próprio na sidebar |
| `/usuarios` | Usuários | Gestão de utilizadores do sistema |

### Funcionários
| Rota | Tela | Descrição |
|------|------|-----------|
| `/funcionarios` | Todos | Visualizar todos os funcionários |
| `/funcionarios/substituicoes` | Substituições | Substituições temporárias de funcionários |
| `/epis` | EPIs | Controlo de Equipamentos de Proteção Individual |
| `/certificacoes` | Certificações | Certificações NR e cursos |

### Registos Diários
| Rota | Tela | Descrição |
|------|------|-----------|
| `/registros-diarios/ptr-ba` | PTR-BA por Instrução | Registro de PTR-BA por assunto ministrado; sem item na sidebar, com acesso direto exclusivo do desenvolvedor preservado |
| `/registros-diarios/ptr-ba-completo` | PTR-BA | Lista única de PTR-BAs normais/EXTRA, filtro Com participação de APOC e pesquisa pelo nome do APOC combinados com mês/ano/equipe. Sem geração de documento exclusivo; cópias históricas permanecem preservadas e fora da listagem e da contagem. Horas APOC somente nos assuntos da coluna OC |
| `/registros-diarios/lro-ocorrencias` | LRO/Ocorrências | Registo de ocorrências do turno; lista ordenada por criação (`createdAt`), da mais nova para a mais antiga, mantendo os filtros |
| `/registros-diarios/bona-rea` | BONA/REA | Registos de ocorrências operacionais — BONA e REA |
| `/registros-diarios/inspecoes` | Inspeções | Registos de inspeções operacionais |
| `/registros-diarios/solicitacoes` | Solicitações | Registos de solicitações operacionais |
| `/registros-diarios/inspecoes/check` | Check | Checklist de verificação de inspeção |
| `/registros-diarios/gerar-lro` | Gerar LRO | Gerar Livro de Registo Operacional; o admin marca como finalizado ou arquiva |
| `/registros-diarios/preview-lro` | Preview LRO | Pré-visualizar LRO antes de finalizar |

### Viaturas CCI
| Rota | Tela | Descrição |
|------|------|-----------|
| `/viaturas` | Viaturas CCI | Monitorização de viaturas do Centro de Controlo Integrado; lista todos os carros cadastrados e histórico de panes por viatura |

### Documentos
| Rota | Tela | Descrição |
|------|------|-----------|
| `/documentos` | Documentos | Listagem geral de documentos |
| `/documentos/trocas` | Trocas de Serviço | Formulário de Permuta de Serviço |
| `/documentos/agentes-extintores` | Agentes Extintores | Relatórios mensais com snapshot do cadastro, movimentações, testes e PDF no timbrado Med+ 2026 |
| `/checklists` | Checklists | Criação e aplicação de checklists operacionais, incluindo modelo quinzenal CHECK LIST TOTAL e modelos personalizados com colunas/linhas editáveis |
| `/escalas` | Escalas | Gestão de escalas de trabalho |
| `/relatorios/ordem-servico` | Ordens de Serviço | Controlo de ordens de serviço |

### Treinamentos
| Rota | Tela | Descrição |
|------|------|-----------|
| `/treinamentos` | Outros | Controlo geral de treinamentos e qualificações |
| `/treinamentos/tp-epr` | TP/EPR | Teste de Proficiência / Exame de Proficiência de Resgate |
| `/treinamentos/taf` | TAF | Teste de Aptidão Física |

### Estatísticas
| Rota | Tela | Descrição |
|------|------|-----------|
| `/estatisticas` | Estatísticas | Análise de dados e estatísticas operacionais |

### Relatórios
| Rota | Tela | Descrição |
|------|------|-----------|
| `/relatorios/lro` | LRO | Relatório de LRO |
| `/relatorios/bona` | BONA/REA | Boletim de Ocorrência Não Aeronáutico e Relatório de Registro de Emergências Aeronáuticas (puxa BONAs com `numero` BONA-... e REAs de `rea_registros`; não inclui ocorrências do LRO) |
| `/relatorios/ptr-ba` | PTR-BA | Relatório de PTR-BA baseado no módulo atual (`ptrba_completo_registros`) | 
| `/relatorios/ptr-ba-registros` | PTR-BA Registros | Lista dos PTR-BAs do módulo atual por ordem de data, com filtros de mês/ano/equipe e impressão |
| `/relatorios/exercicios` | Exercícios | Relatório de exercícios gerais |
| `/relatorios/exercicios/taf` | TAF | Relatório de TAF |
| `/relatorios/exercicios/tp-epr` | TP/EPR | Relatório de TP/EPR |
| `/relatorios/exercicios/posicionamento` | Exercício de Posicionamento | Relatório de Exercício de Posicionamento |
| `/relatorios/exercicios/tempo-resposta` | Tempo Resposta | Relatório de Tempo Resposta |
| `/relatorios/substituicoes` | Substituições | Relatório mensal de substituições, afastamentos e extras |
| `/relatorios/trocas` | Trocas | Registos de trocas de serviço |

### Arquivo (somente Desenvolvedor)
| Rota | Tela | Descrição |
|------|------|-----------|
| `/arquivo/:tipo?` | Arquivo | Sem item na sidebar; acesso direto exclusivo do desenvolvedor preservado para documentos arquivados por categoria (trocas, férias, EPIs, certificações, ocorrências, ordem_servico, lro, ptrba, treinamentos, dds, checklists) |

### Configurações / Perfil
| Rota | Tela | Descrição |
|------|------|-----------|
| `/configuracoes` | Configurações | Definições do sistema |
| `/auditoria` | Auditoria de exclusões | Histórico de exclusões com conta autenticada, data/hora, módulo e identificação do registro; somente admin/desenvolvedor, com pesquisa, período e paginação |
| `/dds` | DDS | Diálogo de segurança do mês: folha da empresa + lista de presença conferida, envio para assinatura e quem falta assinar; somente o desenvolvedor e quem ele liberar em Permissões → DDS (os outros administradores não veem). O próximo DDS repete as marcações feitas à mão no anterior |
| `/pre-preenchimentos` | Pré-preenchimentos | Modelos de Tipo e Descrição por seção (LRO/Ocorrências, Inspeções ou Solicitações — uma por modelo); somente admin/desenvolvedor. Nas três telas, `src/components/ui/PrePreenchimentoSelect.tsx` ("Usar pré-preenchimento") copia o modelo para o formulário e a pessoa completa os trechos com "...."; sem modelos da seção, o seletor não aparece |
| `/perfil` | Perfil | Perfil do utilizador |

### Autenticação
| Rota | Tela | Descrição |
|------|------|-----------|
| `/login` | Login | Autenticação |
| `/cadastro/convite/:codigo` | Registro por Convite | Registo via código de convite |
| `/aguardando-funcao` | Aguardando Função | Ecrã de espera sem função atribuída |

---

## Estrutura do Projeto

```
/
├── backend/                # API NestJS + PostgreSQL + storage local
│   ├── database/
│   │   ├── migrations/     # Migrations SQL executadas por backend/scripts/migrate.mjs
│   │   ├── legacy-scripts/ # Scripts Supabase antigos preservados como referência
│   │   └── supabase-legacy/# Config/schema Supabase antigo preservado
│   ├── legacy-vercel-api/  # Funções Vercel antigas preservadas como referência
│   ├── scripts/            # Runner de migrations
│   ├── src/
│   │   ├── app.module.ts
│   │   ├── main.ts
│   │   ├── autentique/     # Proxy Autentique GraphQL
│   │   ├── auditoria/      # Consulta administrativa do histórico imutável de exclusões
│   │   ├── common/         # DTOs/utilitários compartilhados
│   │   ├── database/       # Pool PostgreSQL
│   │   ├── health/         # Health check
│   │   ├── resources/      # CRUD REST genérico; PTR-BA sem geração automática de cópias APOC
│   │   ├── rpc/            # RPCs usados pelo front (login/hash/aprovação férias)
│   │   └── storage/        # Storage local de PDFs
│   ├── Dockerfile          # Imagem de produção da API NestJS
│   └── package.json
├── frontend/               # Aplicação React/Vite existente
│   ├── public/             # Assets estáticos
│   ├── scripts/            # Scripts de UI/teste que não acessam Supabase direto
│   ├── src/
│   │   ├── App.tsx         # Provider hierarchy (Auth → Theme → Sidebar → Router)
│   │   ├── main.tsx        # Entry point
│   │   ├── components/     # chat, documentos, layout, ui (inclui AnimatedPageTour/PageTour, DailyOperationsTutorial, ChefeVencimentosAlert e CardCarousel)
│   │   ├── context/        # Auth, GlobalAlert, Theme, Sidebar
│   │   ├── data/           # Dados estáticos
│   │   ├── hooks/          # Hooks compartilhados
│   │   ├── lib/            # apiClient.ts + adapter HTTP supabase.ts + pdfjs
│   │   ├── pages/          # Páginas por domínio
│   │   │   ├── Ferias/     # Gestão de férias + RelatorioFeriasModal (filtros e prévia PDF)
│   │   │   ├── Auditoria/  # Histórico de exclusões, restrito a admin/desenvolvedor
│   │   │   └── Tutorial/   # Tutorial animado da rotina do plantão
│   │   ├── routes/         # React Router
│   │   ├── services/       # Services do front consumindo o adapter HTTP
│   │   ├── types/          # Interfaces TypeScript (inclui relatorioFerias.ts e auditoria.ts)
│   │   └── utils/          # Regras/utilitários de UI/domínio ainda consumidos no front
│   ├── Dockerfile          # Build Vite + Caddy para produção
│   └── package.json
├── deploy/                 # Configuração e scripts de deploy em VPS/Oracle
│   ├── Caddyfile           # Front estático + reverse proxy para /api
│   ├── deploy-production.sh # Script executado pelo GitHub Actions para sincronizar main, buildar e validar produção
│   └── restore-data.sh     # Restore de dump SQL no PostgreSQL de produção
├── .github/
│   └── workflows/
│       └── deploy-oracle.yml # Deploy automático na VM Oracle via GitHub Actions
├── docker-compose.yml      # PostgreSQL + pgAdmin
├── docker-compose.prod.yml # Stack de produção: web + backend + PostgreSQL
├── .env.production.example # Template de variáveis para produção
├── DEPLOY_ORACLE.md        # Passo a passo de deploy na Oracle Always Free
├── package-lock.json       # Lockfile npm dos workspaces frontend/backend
├── AGENTS.md               # Este ficheiro — guia do agente
├── API_ENDPOINTS.md         # Fonte da verdade para contratos de dados/endpoints
├── CLAUDE.md               # Instruções RTK (histórico)
└── .opencode/
    └── skills/             # Skills especializadas
        ├── api-consistency/
        ├── api-endpoint/
        ├── bombeiros-apocs/
        ├── bug-fix/
        ├── escalas/
        ├── feature/
        ├── filtros-relatorios/
        ├── lro/
        ├── pdf/
        ├── ptr-ba/
        ├── release-check/
        └── ui-qa/
```

---

## Padrões de UI

### Auditoria de exclusões

O menu `Auditoria de exclusões` abre `/auditoria`, com `<AuthGuard adminOnly>` e autorização equivalente no backend (`admin`/`desenvolvedor`, pelo papel real da conta). A tela consulta `auditoriaService.ts`, com pesquisa por registro/ID/login, módulo, datas de Brasília e páginas de 50 itens. Mostra data e hora, login e função no momento da ação, módulo e identificação preservada do registro; não permite editar ou apagar eventos. A auditoria começa na migration 074 e não atribui autoria retroativa.

`ResourcesService.delete` usa uma transação com `app.audit_actor` definido exclusivamente por `request.authUser`; triggers `AFTER DELETE` gravam `auditoria_exclusoes` na mesma transação, inclusive em cascatas. Falhar ao registrar impede a exclusão. Sem contexto autenticado (por exemplo SQL direto), o evento fica explicitamente sem usuário identificado. São preservados apenas ID/identificação operacional e autoria, nunca senhas, tokens, CPF, fotos ou payloads completos. O histórico não faz parte do CRUD genérico e tem triggers contra UPDATE/DELETE/TRUNCATE. Ao criar novas tabelas públicas em migrations futuras, instalar também o trigger `auditar_exclusao`. Testes: `npm run test:auditoria`, `npm run test:auditoria:db` (requer `DATABASE_URL`, schema sintético revertido) e `npm run test:auditoria:ui` (pode usar `E2E_BROWSER_EXECUTABLE`).

### Números e ordenação das ordens de serviço

`numero` é a identificação interna da SCI; `numeroCliente` (`numero_cliente` no banco) guarda separadamente o número recebido do cliente, como texto. O número do cliente aparece no cadastro/edição, pesquisa, cartões, detalhes e impressão interna/pública. Ordens importadas mantêm o número SCI e o histórico; os números dos clientes explícitos nas observações são recuperados pela migration 072. Não usar o número SCI como fallback de número do cliente. A lista usa `compararOrdensServicoPorData` de `frontend/src/utils/ordemServico.ts`: emissão da mais nova para a mais antiga, cadastro como fallback/desempate, sem ordenar o array do estado diretamente. Essa regra também vale para `Todos os meses` e para a consulta pública.

### Relatório mensal de férias

Ao lado de Quadro de Efetivos, `RelatorioFeriasModal` abre filtros de mês, ano e inclusão opcional de afastados (desmarcada por padrão). `feriasRelatorioService.ts` consulta os services existentes e `utils/relatorioFerias.ts` aplica o mesmo recorte do quadro: férias iniciadas no mês, incluindo registros históricos, somente de pessoas ativas e itens vinculados a escalas aprovadas. O PDF mantém o gozo completo e o período aquisitivo identificado pelo número/admissão; mostra ausência de dados quando não houver admissão válida. Por equipe, exibe a cadeia real de vigências, cargo de origem, função/equipe exercida e quem está sendo substituído; a cobertura é limitada ao mês e desconta férias/afastamentos aprovados do substituto. Sem vigência, usa os vínculos salvos do gozo/item aprovado, sem inventar pessoas/funções. A seção opcional de afastados fica ao final, agrupa episódios contínuos de INSS e apresenta tipo de afastamento, motivo (descrição cadastrada), período e retorno. A descrição preserva suas linhas e separa os metadados CID/Prazo/Extras, conforme o campo Descrição do cadastro; sem descrição, exibe Não informado. `feriasRelatorioPdfService.ts` gera A4 paisagem com paginação e cabeçalhos repetidos, logo Med+ sem contorno à esquerda e logo SCI NVT (mesmo `/sci-nvt-logo.png` da sidebar) à direita, preservando as proporções; a mesma Blob alimenta `PdfPreview`, `imprimirPdfBlob` e o download `Relatorio_Ferias_MM-AAAA.pdf`. Não grava dados. Testes: `npm run test:ferias-relatorio --workspace=frontend` e `npm run test:e2e:ferias-relatorio --workspace=frontend`.

### Extras por dia no Quadro de Efetivos

O Quadro de Efetivos de Férias mostra cards roxos de extras de afastamentos aprovados somente no dia local atual, quando o mês/ano selecionado corresponde a esse dia. `montarExtrasAfastamentoDoDia` em `frontend/src/utils/efetivoOperacional.ts` reutiliza a resolução da Escala Diária por data e equipe efetiva, inclusive quando o afastado é ferista cobrindo férias. Usa as vigências completas do período antes do recorte mensal de férias. O card mostra quem cobre, quem está afastado e a data; hover/foco de teclado revela nome e foto do afastado, e toque/clique alterna a mesma informação. A contagem considera a cobertura sem duplicar a pessoa no mesmo card da equipe. Os demais afastamentos/férias mantêm o recorte mensal existente. Teste: `npm run test:e2e:quadro-extras --workspace=frontend` (aceita `E2E_BROWSER_EXECUTABLE`).

### Voltar entre páginas

O `Header` comum do `Layout` inclui um botão de voltar em todas as rotas internas exceto `/` (Dashboard). Usa o histórico do React Router (`window.history.state.idx > 0` e `navigate(-1)`); sem histórico interno, retorna ao Dashboard com `replace`, evitando sair do sistema em acessos diretos. No celular mostra a seta com nome acessível e, em telas maiores, também o texto `Voltar`; fica oculto na impressão. Botões locais que fecham formulários, detalhes ou etapas mantêm seus próprios comportamentos.

### Navegação exclusiva do desenvolvedor

`MenuItem.developerOnly` restringe itens e grupos da sidebar ao usuário com `role === 'desenvolvedor'`. As rotas protegidas usam `<AuthGuard developerOnly>` e redirecionam outros perfis para `/` antes de montar a página. PTR-BA por Instrução e as categorias de Arquivo não aparecem na sidebar e mantêm a proteção de acesso direto. A regra usa o papel da conta, não cargo operacional ou substituição.

### Layout de Página
```
<PageContainer>
  <PageTitle icon={IconComponent} title="..." subtitle="..." />
  <FilterBar />           {/* se necessário */}
  <StatsCards />           {/* se necessário */}
  <DataList />             {/* lista ou tabela */}
</PageContainer>
```

### Estilos de Card
```tsx
// Card padrão
<div className="rounded-2xl border border-graphite-200/60 bg-white/80 p-6 shadow-sm dark:border-border-dark dark:bg-surface-card">

// Card de estatísticas
<div className="rounded-xl border border-<color>-200 bg-<color>-50 p-3 text-center dark:border-<color>-800 dark:bg-<color>-900/20">

// Card de item na lista
<div className="rounded-xl border border-graphite-200 bg-white p-3 dark:border-border-dark dark:bg-surface-hover">
```

### Carrossel em Cards

`src/components/ui/CardCarousel.tsx` recebe `pages`, `ariaLabel` e `resetKey`. O componente usa páginas horizontais com pontos clicáveis, arraste com mouse, toque e navegação por teclado (setas, Home/End). Páginas inativas ficam fora da interação e da leitura assistiva. Trocar `resetKey` volta à primeira página; o consumidor define quantos itens há em cada página.

### Assuntos do PTR-BA

Os selects de assunto na diária e nos PTR-BAs usam `opcoesAssuntoPTRBA(valorSalvo)` de `frontend/src/types/ptrb.ts`: oferecem os títulos atuais e preservam a opção histórica na edição. Atualizar a lista não regrava registros antigos. Relatórios podem agrupar títulos equivalentes com `canonicalizarAssuntoPTRBA`.

### Tabela de Rádio Mensal

A Escala Mensal reserva 84px para a coluna de horários, sem alterar a largura total da tabela, fontes ou alturas das linhas. Na exportação PNG, as células mantêm `overflow: hidden` mesmo quando a captura libera o overflow dos demais elementos, evitando sobreposição entre horários e nomes.

O PNG sempre usa as cores do tema claro, inclusive nos títulos, guarnições, faxina, responsabilidades, bordas e avisos. A captura remove temporariamente as classes `dark:` apenas da área do documento e restaura seus atributos ao terminar, inclusive em caso de erro; o tema escolhido pelo usuário é preservado.

### Estilos de Input
```tsx
const inputCls = 'w-full rounded-xl border border-graphite-300 bg-white px-3 py-2.5 text-sm text-graphite-900 transition-all hover:border-graphite-400 focus:border-aviation-500 focus:ring-2 focus:ring-aviation-500/10 dark:border-border-dark dark:bg-surface-card dark:text-graphite-100 dark:hover:border-graphite-500 dark:focus:border-aviation-400/50 dark:focus:bg-surface-elevated dark:focus:ring-aviation-400/10 dark:scheme-dark';

const selectCls = 'w-full rounded-xl border border-graphite-300 bg-white px-3 py-2.5 text-sm text-graphite-900 transition-all hover:border-graphite-400 focus:border-aviation-500 focus:ring-2 focus:ring-aviation-500/10 dark:border-border-dark dark:bg-surface-card dark:text-graphite-100 dark:hover:border-graphite-500 dark:focus:border-aviation-400/50 dark:focus:bg-surface-elevated dark:focus:ring-aviation-400/10 dark:scheme-dark';

const labelCls = 'block mb-1.5 text-xs font-semibold uppercase tracking-wider text-graphite-500 dark:text-graphite-400';
```

### Estilos de Botão
| Tipo | Classes |
|------|---------|
| Primary | `rounded-xl bg-gradient-to-r from-aviation-600 to-aviation-700 px-4 py-2.5 text-sm font-medium text-white shadow-lg shadow-aviation-500/20` |
| Secondary | `rounded-xl border border-aviation-300 bg-white px-4 py-2.5 text-sm font-medium text-aviation-700 dark:border-aviation-700 dark:bg-aviation-900/20 dark:text-aviation-300` |
| Back/Voltar | `rounded-xl border border-graphite-300/60 bg-white/80 px-3 py-1.5 text-sm font-medium text-graphite-700 dark:border-border-dark dark:bg-surface-card dark:text-graphite-200` |
| Danger | `rounded-xl border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100 dark:border-red-800 dark:bg-red-900/20 dark:text-red-400` |
| Small Icon | `shrink-0 rounded-xl p-1.5 text-alert-red transition-all hover:bg-red-50 dark:hover:bg-red-900/20` |

### Ícones
Usar `lucide-react` para todos os ícones. Importar apenas os necessários:
```tsx
import { Calendar, Plus, Search, Pencil, Trash2, X, Save, User, Users, ChevronDown, ChevronRight, AlertTriangle, ArrowRightLeft, Check, Eye, FileText, BarChart3, Clock, CalendarDays, CheckCircle2, XCircle, Send, Sparkles, Copy, Printer, Radio, Shield, ClipboardList, Image } from 'lucide-react';
```

### Estado Vazio
```tsx
<div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-graphite-300 bg-white p-12 text-center dark:border-border-dark dark:bg-surface-card">
  <IconComponent className="mb-4 h-12 w-12 text-graphite-300 dark:text-graphite-600" />
  <h3 className="mb-2 text-lg font-semibold text-graphite-700 dark:text-graphite-300">Nenhum item encontrado</h3>
  <p className="text-sm text-graphite-400 dark:text-graphite-500">Mensagem descritiva aqui.</p>
</div>
```

### Estado de Carregamento
```tsx
<div className="flex items-center justify-center py-20">
  <div className="h-8 w-8 animate-spin rounded-full border-4 border-aviation-500 border-t-transparent" />
</div>
```

### Modal
```tsx
// Confirmações/alertas reutilizáveis
<AlertModal
  open={!!confirmDeleteId}
  title="Confirmar exclusão"
  message="Tem certeza que deseja excluir este item? Esta ação não pode ser desfeita."
  variant="danger"
  confirmLabel="Excluir"
  loading={deleting}
  onClose={() => setConfirmDeleteId(null)}
  onConfirm={handleDelete}
/>

// Modal customizado
<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
  <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl dark:bg-surface-elevated">
    {/* conteúdo */}
  </div>
</div>
```

### SearchSelect (Componente de Pesquisa)
Usar `<SearchSelect>` de `src/components/ui/SearchSelect` para seleção com pesquisa:
```tsx
<SearchSelect
  value={selectedValue}
  equipe={equipe}
  cargo={cargoFilter}
  showCargo={true}
  disabledIds={usedIds}
  onChange={handleChange}
  placeholder="Selecione..."
/>
```

---

## Checklist Rápido

### Antes de qualquer alteração
- [ ] Classifiquei o escopo: `frontend`, `backend`, `infra/deploy` ou `ambos`
- [ ] Se houver impacto em VM, Docker, banco, migrations, GitHub Actions, dominio/HTTPS ou dados de producao, confirmei o risco antes de editar
- [ ] Verifiquei que a mudanca nao abre portas internas (`5432`, `5050`, `3333`, `2375/2376`) nem expoe secrets
- [ ] Li `API_ENDPOINTS.md` para entender o estado atual
- [ ] Carreguei a skill adequada (preferir `rtk skill <nome>` quando disponível; se não existir, ler `.opencode/skills/<nome>/SKILL.md`)
- [ ] Identifiquei os domínios afetados (types, services, pages)

### Durante a implementação
- [ ] Types atualizados em `src/types/`
- [ ] Service segue o padrão (rowTo*, *ToRow, handleSupabaseError)
- [ ] Componente usa `useState` + `useEffect` (não RTK Query)
- [ ] snake_case ↔ camelCase mapeado corretamente
- [ ] `.select().single()` apenas em lookups únicos
- [ ] Error handling com `handleSupabaseError(err)` — sem `console.error` silencioso

### Depois da implementação
- [ ] `npm run typecheck` — sem erros de tipo
- [ ] `npm run lint` — sem erros de lint
- [ ] Versão visual atualizada em `frontend/package.json` e `package-lock.json`
- [ ] `API_ENDPOINTS.md` atualizado se houve alteração de API
- [ ] Testei o fluxo completo (criar, listar, editar, excluir)

### Antes de commit/push
- [ ] Se o push for para `main`, lembrei que isso dispara deploy automatico na VM Oracle
- [ ] Para mudancas de risco (`infra/deploy`, migrations, auth, banco), validei backup/plano de rollback antes do push
- [ ] `git status` — só os ficheiros esperados
- [ ] `git diff` — sem secrets ou debug code
- [ ] Mensagem de commit clara e concisa

---

## Conhecimento Permanente do Sistema

**Contagem dos APOCs no PTR-BA normal:** somente participantes incluídos no registro e assuntos marcados na coluna OC da tabela de referência contam para o APOC: familiarização com o aeródromo/aeronaves, sistemas de comunicação e alarme, emergências com artigos perigosos, PLEM, PCINC e operações em baixa visibilidade. A regra em `frontend/src/types/ptrb.ts` usa somente os números 01, 02, 06, 12, 13, 14 e 17 (coluna OC). Assuntos acima de 17 não contam para APOC. Equivalências de grafia preservam o número salvo e não alteram elegibilidade. Filtro por pessoa, detalhes e impressão respeitam a mesma elegibilidade. Estatísticas filtram participações/instrutores APOC, preservando horas globais da equipe. Exclusivos APOC nunca contam. As opções 01, 03, 06, 07, 16 e 17 foram alinhadas à tabela, mantendo compatibilidade com títulos salvos. Testes `test:ptrba-apoc` e `test:e2e:ptrba-apoc` incluem numeração da coluna OC, exclusão dos números 18 a 31, assuntos mistos, APOC não incluído, estatísticas e impressão.

**Participação APOC no PTR-BA:** lista única dos normais/EXTRA, sem abas. O filtro Com participação de APOC e a pesquisa por nome usam `possuiParticipacaoAPOCPTRBA` (função APOC com nome preenchido; busca sem acentos, sem distinção de maiúsculas, ignorando espaços nas pontas), combinados com mês/ano/equipe. Localizam registros de qualquer assunto sem modificar a regra de horas da coluna OC. Criar/editar normal não gera, sincroniza nem remove documento exclusivo. `isApoc`/`is_apoc` (migration 070) e `origemPtrbaId`/`origem_ptrba_id` (migration 071) permanecem para históricos: não apagar dados ou migrations. Cópias vinculadas são somente para consulta pela API e não entram na tela, nos relatórios, nas estatísticas ou no LRO; edição da origem não modifica essas cópias. Exclusão explícita da origem mantém a FK em cascata existente. Service mantém modalidades normal/apoc/todos para compatibilidade, com padrão normal em todos os consumidores operacionais. Backend preserva validação e imutabilidade de modalidade e vínculo. PDF histórico permanece compatível. `npm run test:ptrba-apoc` e `npm run test:e2e:ptrba-apoc --workspace=frontend` cobrem ausência de geração/sincronização, preservação histórica, filtros, elegibilidade de horas, relatórios e impressão com API/SQL sintéticos.

**Coordenador do LRO:** a assinatura "COORD DE PREV E EMERG" usa o cadastro com função `COORDENADOR`, pelo helper `assinaturaCoordenadorLRO` em `frontend/src/types/lro.ts`, priorizando Rinaldo ou o único coordenador cadastrado. Não selecionar supervisores APOC. Snapshots incluem `coordenadorAssinatura` e `coordenadorFuncao`; drafts legados sem função ou cadastro indisponível/ambíguo usam a alternativa `RINALDO SANTOS RACHADEL`. A regra vale para prévia, impressão e PDF; PDFs já armazenados ou assinados não são reescritos.

### Autentique (assinatura eletrônica) — PTR-BA e LRO

A API do Autentique está integrada no **PTR-BA** (desde 06/11/2026) e no **LRO** (desde 07/11/2026). TAF, TP/EPR, Posicionamento, Tempo Resposta e BONA continuam sendo assinados à mão pelo painel do Autentique. O **DDS** (`/dds`, tabela `dds`) também vai pelo sistema: só o desenvolvedor e quem ele liberar (Permissões → aba DDS, `backend/src/permissoes/dds-acesso.ts`) entram e enviam, todos os que assinam recebem juntos e cada um assina e data na própria linha (`posicoes-dds.ts` acompanha as colunas de `ddsPdfService.ts`). Quem não está no efetivo pode ser incluído à mão, com e-mail digitado que vale só para o DDS.

- Fluxo: PTR-BA salvo como rascunho; "Enviar para assinatura" fica em Ver detalhes, com confirmação dos e-mails do cadastro. Depois de enviado, o PTR-BA não pode ser editado nem excluído (tela e servidor). Só administrador cancela o envio.
- Código: `backend/src/autentique/` (`autentique-api.service.ts`, `envios.service.ts`, `posicoes-ptrba.ts`), migration `075_autentique_envios.sql`; tela em `frontend/src/pages/RegistrosDiarios/PTRBAAssinaturas.tsx` e `PTRBACompleto.tsx`.
- Posições calibradas no sandbox: linha da tabela x 142,5 mm, y = 43,5 + 6,7·i − 4,95 mm, escala 0,75; linha do chefe x 79,9 mm, y 276,35 mm, escala 1,0. Nome do documento = nome do arquivo do sistema; pasta NAVEGANTES/{ano}/PTRBA/{MÊS aa}.
- Regra: o PTR-BA fica assinado quando todos os BA (CE, LR, MC, BA-2) assinaram; APOC não segura. O PDF assinado é guardado no servidor; Ver documento mostra o PDF completo e o Download traz só a 1ª página (relatório da empresa).
- PTR-BA com plantão antes de 06/11/2026 não são enviados pelo sistema. Os de 01 a 05/11 foram vinculados aos documentos já existentes no Autentique.
- LRO: o assistente termina em "Salvar" (fica rascunho); "Enviar para assinatura" nos detalhes; assinam o chefe de equipe e o gerente (cargo GS no cadastro). O gerador (`lroGenerator.gerarPDFComAssinaturas`) mede a página e a altura das linhas CHEFE DE EQUIPE e GERENTE DO SESCINC SBNF e o servidor (`posicoes-lro.ts`, escala 0,8) marca ali — funciona com qualquer número de páginas (testado com 2 e 5). No envio as ocorrências do LRO são finalizadas e ele fica Aguardando; com as duas assinaturas fica Assinado sozinho (sem Finalizar). Cancelar volta para rascunho. LRO antes de 07/11/2026 segue o fluxo antigo. Migration `076_autentique_envios_lro.sql`. Pasta NAVEGANTES/{ano}/LRO/{MÊS aa}; download do LRO assinado = documento inteiro.
- O PDF assinado é atualizado a cada assinatura nova (Ver documento mostra as assinaturas já feitas). A tela atualiza sozinha a cada 30 s enquanto houver documento aguardando; o webhook só "cutuca" uma consulta segura no Autentique.
- Env: `AUTENTIQUE_TOKEN`, `AUTENTIQUE_MODO` (`simulado` | `sandbox` | vazio = produção), `AUTENTIQUE_WEBHOOK_SECRET` (webhook em `/api/autentique/webhook`, cadastrado no painel com document.updated e document.finished).
- Próximos documentos: TAF e TP/EPR (2 assinam + 9 reconhecem), Posicionamento e Tempo Resposta (rubricas e assinaturas), BONA (quem participou). Cada um precisa calibrar as posições no sandbox e definir quem assina.

### Tempo Resposta e Posicionamento

A numeração é anual e independente por modelo, com referência histórica somente em 2026: Tempo Resposta nº 24 → próximo 025; Posicionamento nº 42 → próximo 043. Números maiores salvos prevalecem; nos demais anos começa em 001. Quem cria/edita pode ajustar o número manualmente, respeitando as permissões de equipe/aprovação. O backend reserva o modo automático (`numero: 0` na criação) em transação com advisory lock e bloqueia duplicatas manuais/edições no modelo/ano, sem migrations ou renumeração de históricos. `npm run test:exercicios` verifica frontend/adapter e backend com HTTP/pool em memória.
Somente os textos dos PDFs de referência entram como valores iniciais editáveis em novos documentos (constantes nos tipos existentes); nomes, datas, tempos, conceitos e assinaturas históricas não são copiados. `resolverEquipagemExercicio` em `efetivoOperacionalService.ts` e `montarGuarnicoesExercicio` em `utils/efetivoOperacional.ts` preenchem CCI02, CCI03 e CRS pela diária (consulta `listarEscalas` com equipe/data/fresh) ou pela mensal do plantão, resolvendo coberturas no efetivo. Quem estiver criando pode trocar as seleções; valores salvos e alterações manuais no mesmo plantão são preservados. Posicionamento preenche o comunicante da escala de rádio conforme o horário. Os tempos aferidos são preenchidos para cada exercício.

### Empresa aeroportuária

A empresa aeroportuária exibida no sistema é **ASUR**. APOC e Supervisor são funções de pessoas, não nomes de empresa. Novos APOCs usam `ASUR` no campo equipe. O mapper aceita as equipes antigas até a aplicação da migration `068_apocs_empresa_asur.sql`. O código persistido `cvaMotiva` e a chave de backup `solicitacoesCCR` são mantidos por compatibilidade; textos de UI, LRO e checklist usam ASUR. PDFs históricos e migrations antigas são preservados.

**Funções ASUR:** o cadastro APOC permite `APOC`, `SUPERVISOR` e `COORDENADOR`. A migration 069 classifica o Rinaldo existente como Coordenador sem duplicar a pessoa. Coordenador e Supervisor mapeiam para o papel `gerente` ao criar usuários. As seleções de responsáveis em documentos devem respeitar a função cadastrada.

### Regime de Plantões

Referência: **21/07/2026** = Alfa + Bravo

| Dia (a partir de 21/07/2026) | Equipas em Serviço |
|------------------------------|-------------------|
| Dia 0 (21/07) | **Alfa** + **Bravo** |
| Dia 1 (22/07) | **Charlie** + **Delta** |
| Dia 2 (23/07) | **Alfa** + **Bravo** |
| ... | Alterna diariamente entre os pares |

**Helper**: `src/utils/equipes.ts` — `equipesNoDia(data)` devolve `['Alfa', 'Bravo']` ou `['Charlie', 'Delta']`; `horarioPlantaoPorEquipe(equipe)` devolve horários oficiais; `dataSaidaPlantao(equipe, data)` calcula saída do turno noturno.
**Regras operacionais**: `src/utils/regrasOperacionais.ts` centraliza validações puras de férias, escala anual, escala diária e substituições temporárias; `npm run test:domain` cobre os cenários críticos.
**Smoke E2E**: `npm run test:e2e:operational` valida login, sidebar e rotas críticas sem criar dados.

**Trocas de Servico e exclusao:** a validacao de duplicidade consulta todos os templates ativos de troca e seus preenchimentos com `fresh: true` antes de visualizar, salvar ou aprovar. Usa o retorno atualizado da API, sem depender do estado React anterior ou do cache HTTP. Trocas excluidas, canceladas ou arquivadas nao bloqueiam; rascunhos, pendentes e aprovadas existentes continuam bloqueando a mesma pessoa nas datas envolvidas. Falha de consulta interrompe a acao. `frontend/scripts/trocas-service.test.mjs`, incluido em `test:domain`, cobre exclusao em outra sessao, cache, consultas em andamento, edicao e conflitos reais, com HTTP em memoria.

**Escala Mensal e retorno de férias**: `frontend/src/utils/efetivoMensal.ts` resolve nomes e cargos pela data de referência do formulário (hoje no mês corrente; primeiro dia nos demais). Cada plantão gerado respeita suas próprias datas de férias/vigências, inclusive quando o status atual das férias já é `Gozadas`. No dia seguinte ao término, o titular retoma sua função e o substituto volta ao cargo de cadastro. A guarnição da parada do dia prevalece sobre `config.pessoas` na Escala Diária e no LRO; referências antigas não prorrogam cargos temporários. `frontend/scripts/efetivo-mensal.test.mjs`, incluído em `test:domain`, cobre o retorno e os plantões históricos.

**Quadro de Efetivos (Férias)**: férias e suas correntes pertencem ao mês/ano de início do gozo; terminar no início do mês seguinte não as inclui no quadro desse mês. Afastamentos e substituições temporárias continuam aparecendo por sobreposição de vigência. Esse recorte é exclusivo do quadro mensal; Escala Diária, LRO e permissões continuam respeitando as datas reais.
O quadro conta pessoas por ID e omite a vaga nominal de quem já aparece cobrindo outra vaga da mesma equipe. Vagas com cobertura própria são preservadas para manter a corrente completa (A → B → C), sem repetir o último substituto na própria posição.
O quadro consulta também os afastamentos aprovados que cruzam o mês selecionado, mesmo sem substituto ou vigência. Um card próprio "Afastados", após o card de Feristas no grid, reúne essas pessoas em seções por equipe, inclusive quando há cobertura. Cada pessoa exibe motivo, início original (preservado nas trocas contínuas de INSS), retorno previsto no dia seguinte ao término e tempo afastado até hoje, limitado ao término nos períodos encerrados; períodos futuros aparecem como ainda não iniciados e INSS indeterminado tem retorno "Sem previsão". A pessoa afastada não entra na contagem de efetivos; seu substituto válido ocupa a vaga. Solicitações pendentes/rejeitadas e afastamentos encerrados antes do mês não retiram pessoas do quadro.
O card "Férias do mês", após "Afastados", reúne por equipe as pessoas com férias que começam no mês selecionado, com início, retorno previsto, duração e status (Programadas, Em gozo ou Gozadas). Inclui quem tem cobertura, preserva os períodos históricos desse mês e conta cada pessoa uma vez. Os dois cards mostram no máximo quatro pessoas por página; quando há mais, cada card tem seu próprio carrossel por arraste/toque e um ponto clicável por página. A navegação de ambos volta ao início ao trocar mês/ano ou as pessoas exibidas.

### Permissões por Cargo/Equipa Efetivos

**Helper**: `src/utils/permissoes.ts` — resolve cargo/equipa efetivos a partir de `vigencia_substituicoes` para aplicar permissões quando há férias, substituições temporárias ou cascatas.

| Área | Regra |
|------|-------|
| Cadastro completo | Administradores do sistema (`admin`/`desenvolvedor`) e bombeiros exercendo `GS` |
| Cadastro visível aos demais | Equipamentos, Extintores, Agentes Extintores, Hidrantes e Viaturas |
| Equipamentos e Viaturas | Criar/editar/excluir: Admin/GS ou `BA-CE`/`BA-LR` exercendo função na equipa `Bravo` |
| Extintores, Agentes Extintores e Hidrantes | Criar/editar/excluir: Admin/GS ou `BA-CE`/`BA-LR` exercendo função na equipa `Alfa` |
| Dados pessoais auxiliares | Listas de bombeiros/APOCs para vínculos ficam restritas a Admin/GS |
| Arquivo | Visualizar: Admin/GS/`BA-CE`/`BA-LR`; editar/excluir/restaurar: apenas Admin/GS |
| Funcionários > Todos | Todos visualizam a listagem; modal de detalhes e colunas pessoais: apenas Admin/GS |
| EPIs | Todos visualizam e operam estoque/pagamento/devolução; excluir EPI/estoque: apenas Admin/GS |
| Certificações | Admin/GS visualizam e editam tudo; `BA-CE`/`BA-LR` visualizam somente a equipe efetiva; demais cargos sem acesso |
| Férias | Botões de cadastro manual, bombeiros e aprovações: apenas Admin/GS; escalas e cards ficam globais para Admin/GS e por equipe efetiva para os demais; Quadro de Efetivos é visível a todos |
| Registos Diários (PTR-BA, PTR-BA por Instrução, Gerar LRO) | Todos visualizam todas as equipes; criar/editar/excluir em qualquer equipe: apenas Admin/dev e `BA-CE`/`BA-LR` (trocas de plantão); `BA-CE`/`BA-LR` só alteram/excluem o que criaram (e o `BA-LR` também o que o `BA-CE` da equipe criou); bombeiros com `autorizadoRegistrosDiarios` no cadastro podem criar/editar apenas a equipe definida em `autorizacaoRegistrosDiariosEquipe`, mediante aprovação do BA-CE dessa equipe, inclusive para Feristas/apoios; essa autorização nunca libera exclusão e não acompanha troca/substituição; GS apenas visualiza; finalizar/arquivar LRO: apenas Admin/dev |
| Viaturas CCI | Todos visualizam |
| Documentos > Trocas | Todos visualizam; editar/excluir/arquivar/enviar: apenas quando a troca envolve a equipe efetiva, exceto Admin/GS |
| Documentos > Checklists | Todos visualizam e imprimem; modelo quinzenal/CHECK LIST TOTAL é alterado apenas por Admin/desenvolvedor; usuários podem criar e alterar seus próprios checklists personalizados |
| Documentos > Escalas | Todos visualizam; editar/excluir/salvar: apenas a equipe efetiva, exceto Admin/GS |
| Documentos > Ordens de Serviço | Todos visualizam; criar/editar/excluir: apenas a equipe efetiva, exceto Admin/GS |
| Treinamentos | Todos visualizam; registros com equipe podem ser criados/editados/excluídos apenas pela equipe efetiva, exceto Admin/GS; registros locais sem equipe usam `createdBy` e legados sem dono só são editáveis por Admin/GS |
| Relatórios | Relatórios gerais: acesso à sidebar e rotas diretas apenas para Admin/GS; exceção PTR-BA e PTR-BA Registros: Admin/GS/`BA-CE`/`BA-LR` e equipe `Embaixador` visualizam |

### Troca de Substituto em INSS Indeterminado

- Em afastamento `INSS/Indeterminado` aprovado e ativo, a troca de substituto cria uma nova movimentação `Pendente`.
- A listagem reúne os períodos contínuos do mesmo INSS em um único afastamento, mantendo a data inicial e o histórico de coberturas. Episódios separados por retorno ao trabalho continuam separados. O helper `frontend/src/utils/afastamentos.ts` centraliza esse agrupamento.
- A substituição anterior continua valendo até a nova movimentação ser aprovada.
- Ao aprovar a nova movimentação, o sistema encerra a anterior na véspera da nova data de início, reprocessa a vigência histórica e cria a nova vigência a partir da data aprovada quando há substituto.
- Os detalhes do afastamento exibem o histórico de substitutos do mesmo afastado, incluindo solicitações pendentes.
- Afastamentos podem ser registrados sem substituto e sem extras; a pessoa continua afastada e nenhuma cobertura é criada. No INSS indeterminado é possível encerrar a cobertura ou definir um substituto posteriormente, sempre com data e aprovação. Substituições comuns continuam exigindo substituto.

### Horários por Equipa

| Equipa | Horário | Turno |
|--------|---------|-------|
| Alfa | 07:00–19:00 | Diurno |
| Bravo | 19:00–07:00 | Noturno |
| Charlie | 07:00–19:00 | Diurno |
| Delta | 19:00–07:00 | Noturno |

### Validação de Cursos para Funções

| Função | Requisitos | Restrições |
|--------|-----------|------------|
| **BA-CE** (Chefe de Equipa) | `cursoChefeEquipe = true` | Sem curso → bloqueado |
| **BA-LR** (Líder de Resgate) | `cursoChefeEquipe = true` | Sem curso → bloqueado |
| **BA-MC (CRS)** | CNH Cat D ou E + `cursoCVE = true` + CNH válida + CVE válido | Sem CVE → bloqueado. Só pode CRS se não tiver MotoristaCCI |
| **BA-MC (CCI)** | CNH Cat D ou E + `cursoCVE = true` + `cursoMotoristaCCI = true` + CNH válida + CVE válido | Sem MotoristaCCI → bloqueado para CCI |

#### Alertas de Vencimento

| Documento | Antecedência do Aviso | Origem |
|-----------|----------------------|--------|
| CNH | ≤ 8 meses (240 dias) | `notificacaoService.ts` |
| CVE | ≤ 1 ano (365 dias) | `notificacaoService.ts` |

**Campos na BD**: `bombeiros.cnh_validade` (já existia), `bombeiros.cve_validade` (migration 032)

**Validação centralizada**: `src/utils/validacaoCursos.ts` — `validarCursoParaFuncao(bombeiro, funcao, veiculo?)`
