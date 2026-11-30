# 🐆 Fauna Brasileira Ameaçada — Testes de Performance com Grafana k6

[![K6 Performance Testing](https://github.com/gustavofelisbino/gustavodias-prova04-k6-performance-testing/actions/workflows/node.js.yml/badge.svg)](https://github.com/gustavofelisbino/gustavodias-prova04-k6-performance-testing/actions/workflows/node.js.yml)
![k6](https://img.shields.io/badge/Grafana%20k6-7D64FF?logo=k6&logoColor=white)
![API](https://img.shields.io/badge/API-GBIF%20Species-4E9F3D)
![Prettier](https://img.shields.io/badge/code%20style-prettier-ff69b4?logo=prettier&logoColor=white)

> **Cenário:** uma campanha nacional sobre a fauna ameaçada viraliza. Dezenas de
> pesquisadores, estudantes e curiosos consultam **ao mesmo tempo** espécies como a
> onça-pintada, o mico-leão-dourado e a ararinha-azul na maior base aberta de
> biodiversidade do planeta. A API aguenta o pico **e** continua devolvendo a espécie certa?

Este projeto responde a essa pergunta com um teste de carga em **Grafana k6**, executado
automaticamente no **GitHub Actions** a cada push.

---

## 🌎 API escolhida: GBIF Species API

O **[GBIF — Global Biodiversity Information Facility](https://www.gbif.org/)** é uma
infraestrutura científica internacional, financiada por governos, que reúne **mais de 3 bilhões
de registros de ocorrência** de espécies. Pesquisadores do mundo inteiro, inclusive de instituições brasileiras, usam
essa base em estudos de conservação.

| | |
|---|---|
| **Endpoint testado** | `GET https://api.gbif.org/v1/species/{key}` |
| **Documentação** | <https://techdocs.gbif.org/en/openapi/v1/species> |
| **Autenticação** | não precisa (API pública e aberta) |
| **Infraestrutura** | cache Varnish (`prodapicache.gbif.org`), `Cache-Control: max-age=3601` |

**Por que ela?**

- É uma API **real, científica e de produção**, e não um mock como o JSONPlaceholder.
- O retorno tem **taxonomia completa** (reino → filo → classe → ordem → família → gênero), o que permite validar o **conteúdo** de forma rigorosa, e não só o status HTTP.
- O tema tem **significado**: cada requisição consulta uma espécie real em risco de extinção no Brasil.

<details>
<summary>🔬 Como a API foi escolhida (APIs avaliadas e descartadas)</summary>

| API | Resultado | Motivo |
|---|---|---|
| JSONPlaceholder | ❌ | mock simples, sem valor de negócio |
| Rick and Morty API | ❌ | *rate limit* de ~30 req/10s por IP (HTTP 429) |
| The Met Museum API | ❌ | a CDN Imperva bloqueou os IPs do GitHub Actions como bot depois de 82 requisições (98,7% de erro) |
| Cleveland Museum of Art | ❌ | sem resposta em 2 minutos |
| Open-Meteo | ❌ | limite de 600 req/min, abaixo da carga do teste |
| **GBIF Species** | ✅ | estável sob 92 VUs, sem bloqueio de IPs de nuvem, conteúdo rico |

</details>

---

## 🧪 O que o teste faz

Cada **VU é um pesquisador**. Em cada iteração ele:

1. sorteia uma das **14 espécies ameaçadas** da massa de dados ([`src/data/especies-ameacadas.json`](src/data/especies-ameacadas.json));
2. faz `GET /v1/species/{key}` na API do GBIF;
3. valida a resposta com **7 checks**;
4. "lê a ficha da espécie" por 1 a 3 segundos (*think time*) antes da próxima consulta.

### Massa de dados

| Espécie | Nome científico | Classe | Categoria IUCN |
|---|---|---|---|
| Onça-pintada | *Panthera onca* | Mammalia | 🟢 NT — Quase ameaçada |
| Arara-azul-grande | *Anodorhynchus hyacinthinus* | Aves | 🟡 VU — Vulnerável |
| Mico-leão-dourado | *Leontopithecus rosalia* | Mammalia | 🟠 EN — Em perigo |
| Boto-cor-de-rosa | *Inia geoffrensis* | Mammalia | 🟠 EN — Em perigo |
| Tamanduá-bandeira | *Myrmecophaga tridactyla* | Mammalia | 🟡 VU — Vulnerável |
| Lobo-guará | *Chrysocyon brachyurus* | Mammalia | 🟢 NT — Quase ameaçada |
| Ariranha | *Pteronura brasiliensis* | Mammalia | 🟠 EN — Em perigo |
| Peixe-boi-da-amazônia | *Trichechus inunguis* | Mammalia | 🟡 VU — Vulnerável |
| Gavião-real (harpia) | *Harpia harpyja* | Aves | 🟡 VU — Vulnerável |
| Anta | *Tapirus terrestris* | Mammalia | 🟡 VU — Vulnerável |
| Tatu-canastra | *Priodontes maximus* | Mammalia | 🟡 VU — Vulnerável |
| Ararinha-azul | *Cyanopsitta spixii* | Aves | ⚫ EW — Extinta na natureza |
| Muriqui-do-sul | *Brachyteles arachnoides* | Mammalia | 🔴 CR — Criticamente em perigo |
| Preguiça-de-coleira | *Bradypus torquatus* | Mammalia | 🟡 VU — Vulnerável |

> As chaves (`key`) foram obtidas no endpoint `/v1/species/match` e conferidas uma a uma na API.

### Checks (validação de contrato e conteúdo)

| Check | O que garante |
|---|---|
| `status é 200` | a requisição teve sucesso |
| `responde dentro do SLA de 6800ms` | cada resposta individual respeita o SLA |
| `Content-Type é JSON` | o contrato do formato de resposta |
| `retorna a espécie solicitada (key)` | a API devolveu **a** espécie pedida, e não outra |
| `nome científico confere` | `canonicalName` bate com a massa de dados |
| `taxonomia confere (reino, classe e família)` | a classificação biológica está correta |
| `espécie aceita pela taxonomia (ACCEPTED/SPECIES)` | não é um sinônimo nem um táxon de outro nível |

> 💡 Sob carga, uma API pode responder `200` com dados errados, cacheados de outra
> requisição ou incompletos. Por isso o teste mede também a métrica **`especies_integras`**:
> a taxa de respostas em que **todos** os checks (HTTP + conteúdo) passaram.

---

## 📈 Perfil de carga (stages)

Executor `ramping-vus`, **iniciando com 7 VUs**, **pico de 92 VUs** e **duração total de 3,5 minutos**:

| Stage | Duração | VUs | Fase |
|---|---|---|---|
| 1 | 1m30s | 7 → 92 | 📈 *Ramp-up*: a campanha começa a circular |
| 2 | 1m | 92 | 🔥 Pico: carga sustentada |
| 3 | 1m | 92 → 0 | 📉 *Ramp-down*: o interesse diminui |

```mermaid
xychart-beta
    title "VUs ao longo do teste"
    x-axis "Tempo" ["0s", "30s", "1m", "1m30s", "2m", "2m30s", "3m", "3m30s"]
    y-axis "VUs" 0 --> 100
    line [7, 35, 64, 92, 92, 92, 46, 0]
```

---

## 🚦 Thresholds

| Threshold | Regra | Motivo |
|---|---|---|
| `http_req_duration` | `p(90) < 6800ms` | **90% das respostas abaixo de 6800ms** |
| `http_req_failed` | `rate < 0.25` | **menos de 25% das requisições com erro** |
| `tempo_consulta_especie` | `p(90) < 6800ms` | o mesmo SLA na métrica customizada |
| `http_req_duration{especie:<key>}` | `p(90) < 6800ms` | SLA **individual por espécie**, para achar consultas lentas |

Se qualquer threshold for violado, o k6 termina com erro e **o pipeline fica vermelho**.

---

## 🧮 Dimensionamento da carga

Sem *think time*, 92 VUs com latência de cerca de 100ms gerariam perto de **900 req/s**.
Esse teste mediria o comportamento de um ataque, e não o de usuários reais. Com *think time*
de 1 a 3s (média de 2s):

```
throughput no pico ≈ VUs / (think time médio + latência)
                   ≈ 92 / (2s + ~0,2s)
                   ≈ 42 req/s
```

Assim o teste estressa a API com um volume realista de usuários simultâneos, sem ser
confundido com abuso pela infraestrutura do GBIF.

---

## 📊 Métricas customizadas

| Métrica | Tipo | Descrição |
|---|---|---|
| `tempo_consulta_especie` | Trend | tempo de resposta de cada consulta |
| `especies_integras` | Rate | % de respostas com HTTP **e** conteúdo corretos |
| `especies_consultadas` | Counter | total de consultas, com as tags `classe` e `iucn` |

Todas as requisições usam a tag `name: GET /v1/species/{key}` (evita uma métrica por URL)
e a tag `especie: <key>`, que alimenta a tabela de latência por espécie.

---

## ⚙️ Pipeline (GitHub Actions)

```mermaid
flowchart LR
    A[push / PR / agendamento diário / manual] --> B[🧹 Lint<br/>Prettier]
    B --> C[⚡ Teste de carga<br/>k6 · 92 VUs]
    C --> D[📝 Job Summary<br/>tabela de resultados]
    C --> E[📦 Artefato<br/>relatório HTML + dashboard]
```

| Job | O que faz |
|---|---|
| **Qualidade de código** | `npm ci` e `npm run verify` (Prettier). Se falhar, o teste nem roda |
| **Teste de carga** | instala o k6, executa `src/tests`, publica o resumo e envia os relatórios |

Depois de cada execução:

- o **Job Summary** do run mostra os thresholds, a visão geral e a **latência por espécie**;
- o artefato **`relatorios-k6`** traz o relatório HTML (`index.html`), o dashboard do k6 (`dashboard.html`) e o resumo (`resumo.md`).

---

## 🗂️ Estrutura do projeto

```
.
├── .github/workflows/node.js.yml     # pipeline: lint → teste de carga → relatórios
├── src
│   ├── data/especies-ameacadas.json  # massa de dados (14 espécies)
│   ├── tests/Tests.spec.js           # cenário, stages, thresholds e checks
│   ├── utils/resumo.js               # gerador do resumo em Markdown
│   └── output/                       # relatórios gerados (HTML, dashboard, resumo)
├── package.json
└── prettier.config.js
```

---

## ▶️ Como executar localmente

1. Instale o [Node.js](https://nodejs.org/) (versão 22 ou superior)
2. Instale o [Grafana k6](https://grafana.com/docs/k6/latest/set-up/install-k6/)
3. Instale as dependências:

   ```bash
   npm ci
   ```

4. Rode a suíte completa (formatação, verificação e teste de carga):

   ```bash
   npm run ci
   ```

Os relatórios ficam em `src/output/`:

| Arquivo | Conteúdo |
|---|---|
| `index.html` | relatório HTML detalhado (k6-reporter) |
| `dashboard.html` | dashboard web do k6 com gráficos da execução |
| `resumo.md` | resumo com thresholds e latência por espécie |

---

## 🏁 Resultados

Execução de referência no GitHub Actions:
[run #46524871507](https://github.com/gustavofelisbino/gustavodias-prova04-k6-performance-testing/actions/runs/46524871507).
Os relatórios completos dessa execução estão versionados em [`src/output/`](src/output/).

| Critério | Meta | Obtido | Status |
|---|---|---|---|
| 90% das respostas abaixo de 6800ms | p(90) < 6800ms | **142,29 ms** | ✅ |
| Requisições com erro | < 25% | **0,00%** | ✅ |
| VUs máximos | 92 | **92** | ✅ |
| Duração total | 3,5 min | **210,3 s** | ✅ |

| Métrica | Valor |
|---|---|
| Requisições | 5.850 (27,8 req/s em média) |
| Checks aprovados | **100%** (40.950 de 40.950) |
| Espécies íntegras (HTTP + conteúdo) | **100%** (5.850 de 5.850) |
| Latência mediana / p(95) / máxima | 137,52 ms / 142,60 ms / 3,06 s |
| Dados recebidos | 8,95 MB |

### 🔍 Análise

- **Folga enorme no SLA:** o p(90) ficou em 142 ms, ou seja, **48 vezes abaixo** do limite de 6800 ms.
- **A latência é praticamente a da rede, não a da API.** Mediana de 137 ms e p(95) de 142 ms, com variação de apenas 5 ms, batem com o tempo de ida e volta entre o runner do GitHub (EUA) e os servidores do GBIF (Copenhague, Dinamarca). Isso indica que o cache Varnish responde em tempo próximo de zero, mesmo com 92 VUs.
- **Os picos de até 3 s são exceções:** acontecem nas primeiras requisições de cada VU (abertura de conexão TLS) e em *cache misses*. Mesmo assim, ficam bem abaixo do SLA.
- **Integridade total sob carga:** nenhuma resposta veio com espécie, nome ou taxonomia errados. A API não degradou o **conteúdo** nem no pico.
- **O modelo de carga foi confirmado:** somando os VUs ao longo dos 3 stages, o teste teve cerca de 12.735 VU·s. Dividindo pelo tempo médio de cada iteração (2 s de *think time* + 0,17 s de latência), o modelo prevê **cerca de 5.870 requisições**. O k6 registrou **5.850**, uma diferença de 0,3%. A média de 27,8 req/s inclui as rampas; no platô de 92 VUs, a taxa estimada é de ~42 req/s.
