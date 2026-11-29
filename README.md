# Fluxo Central — CPS de mobilidade urbana para o Quadrilátero Central de Curitiba

> **Aviso:** Todos os dados deste repositório são sintéticos, gerados por um pipeline mock para fins acadêmicos.
> Não são medições reais de tráfego, emissões ou ruído.

**Projeto:** CPS de mobilidade urbana para o Quadrilátero Central de Curitiba — Projeto 1 (Mobilidade Urbana e Sustentabilidade)
**Instituição:** UTFPR — Ciências do Ambiente, semestre 2026/1
**Especialidade:** Engenharia de Computação (modelagem, simulação e dados)

## A ideia

O Fluxo Central é um sistema ciberfísico (CPS) que usa sensores de tráfego e telemetria dos ônibus para adaptar a
sinalização semafórica de 9 nós do Quadrilátero Central de Curitiba (8 interseções veiculares e o nó do calçadão): um
controlador em Python recalcula o tempo de verde de cada interseção conforme a demanda do momento, dá prioridade aos
ônibus do corredor BRT da Av. Pres. Kennedy e reserva fases para pedestres e ciclistas no Calçadão da Rua XV de
Novembro. O objetivo é reduzir filas, atraso por veículo, emissões e ruído urbano. Este repositório traz a parte de
Computação do projeto: um pipeline que simula o cenário atual (As-Is, tempo fixo) e o cenário proposto (To-Be,
adaptativo) em 64 janelas de 15 min de um dia útil, calcula os indicadores de tráfego, emissões e ruído nos dois
cenários, publica o contrato de dados de sensores usado pelos demais subsistemas e alimenta um painel com a
comparação.

## O que está incluído

| Item | Conteúdo |
|------|----------|
| Pipeline (`pipeline/`) | 10 módulos em Python puro: cenário, tráfego, controle, simulação segundo a segundo dos controladores, calibração GEH, emissões, ruído, sensores, publicação e CLI |
| Dados (`data/`) | 12 arquivos gerados: KPIs por janela e por pico, série do corredor BRT, memorial de emissões (com o cenário de ônibus elétricos), ruído, calibração, contrato de controle, comparação de controladores e marcos |
| Controladores | `controle_simulado.json`: tempo fixo, Webster por janela, max-pressure com prioridade BRT e max-pressure puro rodando segundo a segundo, nos dois picos, com as mesmas chegadas ([Arquitetura, seção 7.6](docs/arquitetura.md)) |
| Cenário extra | To-Be + ônibus elétricos: mesmo tráfego do To-Be com a frota de ônibus eletrificada; emissões, energia e ruído ([M4, seção 6.4](docs/m4-operacao.md)) |
| Contagens | `contagens_vpd.csv`, com 16 trechos monitorados, e `malha_viaria.geojson` com a rede esquemática |
| Sensores | `sensores.jsonl`, com 300 payloads de sensores de 5 interseções (1 por minuto, das 17:30 h às 18:30 h), no contrato do manual do projeto |
| Telemetria | `telemetria_onibus.csv`, com 480 linhas de telemetria GPS dos ônibus no estilo da URBS (pico da tarde, observada no As-Is) |
| Painel (`dashboard/`) | `index.html`, `app.js`, `estilo.css` e `dados.js` (gerado): rede, interseções/BRT e controladores simulados, ambiente As-Is × To-Be (+ ônibus elétricos), sensores, calibração GEH e arquitetura |
| Documentação (`docs/`) | 5 documentos em Markdown (índice abaixo) |

## Estrutura de pastas

```text
mobilidade-curitiba/
  README.md
  docs/
    arquitetura.md                  — visão geral, camadas, diagramas, contrato de dados, tópicos MQTT, algoritmo
    m1-diagnostico.md               — Marco 1 · Conceber: diagnóstico, fontes de dados, rede, arquitetura lógica
    m2-cenario-base.md              — Marco 2 · Desenhar: cenário As-Is, calibração GEH, memorial ambiental
    m3-controle-e-sensoriamento.md  — Marco 3 · Implementar: controle, sensoriamento, MQTT, modais ativos
    m4-operacao.md                  — Marco 4 · Operar: To-Be × As-Is, impacto ambiental, viabilidade, banca
  pipeline/
    executar.py        — linha de comando: roda tudo e publica os artefatos
    cenario.py         — rede, vias, perfil horário, geração da telemetria dos ônibus
    trafego.py         — modelo de tráfego por aproximação e janela (As-Is e To-Be)
    controle.py        — planos semafóricos: tempo fixo, ciclo de Webster, calçadão, regras de prioridade BRT
    max_pressure.py    — simulação segundo a segundo: tempo fixo × Webster × max-pressure (+ prioridade BRT)
    calibracao.py      — estatística GEH
    emissoes.py        — modelo cinemático de emissões por classe de veículo
    acustica.py        — modelo de ruído por nó
    sensores.py        — payloads de sensores no contrato de dados
    publicar.py        — grava os JSON/CSV e o dashboard/dados.js
  data/                — (gerado) saídas do pipeline
  dashboard/           — painel estático; dados.js é gerado
```

## Como rodar

Só é preciso Python 3; o pipeline usa apenas a biblioteca padrão e não instala nem baixa nada.

```bash
python3 pipeline/executar.py
```

O comando roda os dois cenários, calcula calibração, emissões, ruído e sensores, **regrava os arquivos de `data/` e
`dashboard/dados.js`** e imprime o resumo As-Is × To-Be com a verificação de plausibilidade. Opções:

| Opção | Padrão | Efeito |
|-------|--------|--------|
| `--seed N` | `42` | semente do gerador. Altera os desvios da calibração GEH, os payloads de sensores e a telemetria; os KPIs de tráfego não dependem da semente |
| `--saida CAMINHO` | `dashboard/dados.js` | caminho do arquivo do painel, relativo à raiz do projeto |

```bash
python3 pipeline/executar.py --seed 42 --saida dashboard/dados.js
```

Com a mesma semente, duas execuções produzem os mesmos números; só o campo `gerado_em` muda. Para arquivos
idênticos byte a byte, fixe o instante: `SOURCE_DATE_EPOCH=0 python3 pipeline/executar.py`.

## Como abrir o painel

Abra [`dashboard/index.html`](dashboard/index.html) no navegador. O painel é estático (HTML, CSS e JavaScript puros) e
lê `dashboard/dados.js` por `file://`, sem servidor nem etapa de build.

## Requisitos da especialidade [Computação]

| # | Requisito do manual | Onde está |
|---|---------------------|-----------|
| R1 | Simulação microscópica da rede com dados geográficos e de fluxo | `data/malha_viaria.geojson`, `data/contagens_vpd.csv`, `data/kpis.json`; premissas em [M2](docs/m2-cenario-base.md) (no mock, o SUMO é substituído por modelo de filas) |
| R2 | Controle algorítmico de semáforos em Python | [`pipeline/controle.py`](pipeline/controle.py) e [`pipeline/trafego.py`](pipeline/trafego.py); max-pressure executado segundo a segundo em [`pipeline/max_pressure.py`](pipeline/max_pressure.py) (sem TraCI no mock); algoritmo em [M3](docs/m3-controle-e-sensoriamento.md) |
| R2a | Priorização semafórica dos ônibus do BRT | regra em `controle.py`; resultados em `data/brt.json` e [M4, seção 5](docs/m4-operacao.md) |
| R3 | Pipeline de dados com dados abertos da URBS | `data/telemetria_onibus.csv`, [`pipeline/executar.py`](pipeline/executar.py) (no mock, a telemetria é gerada) |
| R3a | Painel interativo com os KPIs do tráfego | [`dashboard/index.html`](dashboard/index.html) |
| R4 | Contrato de dados de integração entre subsistemas | `data/sensores.jsonl`; especificação na [Arquitetura, seção 5](docs/arquitetura.md) |

A tabela completa, com a camada da arquitetura correspondente a cada requisito, está na
[Arquitetura, seção 2](docs/arquitetura.md).

## Documentação

| Documento | Fase CDIO | Conteúdo |
|-----------|-----------|----------|
| [Arquitetura do sistema](docs/arquitetura.md) | — | 8 camadas, diagramas, pipeline de dados, contrato de dados, 7 tópicos MQTT, algoritmo de controle, decisões e riscos |
| [M1 · Diagnóstico](docs/m1-diagnostico.md) | 1 — Conceber | área de estudo, fontes de dados, quadro das interseções, ruído residual |
| [M2 · Cenário base](docs/m2-cenario-base.md) | 2 — Desenhar | premissas do As-Is, calibração GEH, memorial de emissões, ruído de referência |
| [M3 · Controle e sensoriamento](docs/m3-controle-e-sensoriamento.md) | 3 — Implementar | controlador, ligação com o TraCI, sensores, rede MQTT, modais ativos, testes |
| [M4 · Operação](docs/m4-operacao.md) | 4 — Operar | relatório executivo: To-Be × As-Is, impacto ambiental, viabilidade, perguntas de banca |

## Fora do escopo

- A parte de Git do manual (repositório único e histórico de commits entre as especialidades) não entra nesta entrega.
- Os arquivos de `data/` são saídas do pipeline; edite o código, não os dados.
- Todo número do repositório vem do modelo com premissas ilustrativas. O que o projeto demonstra é o método: contrato
  de dados, cálculo rastreável e critérios declarados.
