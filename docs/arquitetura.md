# Fluxo Central — Arquitetura do sistema

> **Aviso:** Dados sintéticos gerados por pipeline mock para fins acadêmicos; não são medições reais.

**Projeto:** Fluxo Central — CPS de mobilidade urbana para o Quadrilátero Central de Curitiba
**Instituição:** UTFPR — Ciências do Ambiente, semestre 2026/1
**Especialidade:** Engenharia de Computação (modelagem, simulação e dados)
**Documentos irmãos:** [M1 · Diagnóstico](./m1-diagnostico.md) · [M2 · Cenário base](./m2-cenario-base.md) · [M3 · Controle e sensoriamento](./m3-controle-e-sensoriamento.md) · [M4 · Operação](./m4-operacao.md)
**Painel:** [dashboard/index.html](../dashboard/index.html)

## 1. Contexto e objetivo

O Quadrilátero Central de Curitiba (Setor Especial Estrutural) é delimitado pela Av. Pres. Kennedy, pelo
Calçadão da Rua XV de Novembro, pela Av. Mal. Floriano Peixoto, pela Alameda Dr. Muricy / Martim Afonso, pela
Rua Mariano Torres e pela Av. Mário Tourinho. É uma das zonas de maior complexidade de tráfego da cidade e
opera acima da capacidade nos picos das 06:30 às 09:00 e das 17:00 às 19:00. O controle semafórico atual é de
tempo fixo, com planos defasados em relação à demanda de cada janela, sem prioridade para os ônibus do corredor
da Av. Pres. Kennedy e sem tratamento específico para pedestres e ciclistas do Calçadão da XV.

O consórcio propõe um **Sistema Ciber-Físico (CPS)** para esse perímetro. Sensores na via (laços indutivos,
câmeras, sensores de ruído) publicam ocupação e presença por MQTT; um gerenciador semafórico em Python,
ligado ao simulador pela interface TraCI, usa esses dados para **controle adaptativo por pressão
(max-pressure)**, com **prioridade para ônibus** e para **modais ativos**; o SUMO devolve a resposta da rede
veicular; um pipeline de analytics calcula KPIs, emissões e ruído e publica os resultados em um dashboard. O
mesmo pipeline roda dois cenários — **As-Is** (tempo fixo) e **To-Be** (adaptativo + prioridade BRT) — e
permite compará-los ao longo dos marcos M1–M4 do framework CDIO.

A entrega de Computação tem três frentes: (i) o modelo de simulação da rede e da demanda; (ii) o algoritmo de
controle semafórico e sua integração por TraCI e MQTT; (iii) o pipeline de dados que consome dados abertos,
calcula KPIs (tempo de viagem, filas, atraso, velocidade, vazão) e alimenta o painel. Neste repositório o
pipeline é um *mock* determinístico: a estrutura de módulos, os contratos de dados e os tópicos são os de um
sistema real, mas a simulação microscópica, o broker MQTT e o hardware são substituídos por modelos
simplificados em Python (biblioteca padrão) que geram dados sintéticos. A seção 4 discrimina o que é real e o
que é substituto.

## 2. Requisitos da especialidade [Computação]

| # | Requisito do manual | Componente da arquitetura | Artefato neste projeto |
|---|---------------------|---------------------------|------------------------|
| R1 | **Simulação microscópica:** criação e calibração da rede viária no SUMO ou AnyLogic, importando dados geográficos (GIS) e de fluxo | Camada 1 (fontes), camada 2 (ingestão), camada 3 (simulação) | `data/malha_viaria.geojson`, `data/contagens_vpd.csv`, `data/calibracao_geh.json`, `data/kpis.json`; descrito em [M1](./m1-diagnostico.md) e [M2](./m2-cenario-base.md) |
| R2 | **Controle algorítmico via API (TraCI/Python):** algoritmos em Python pela interface TraCI para controle dinâmico de semáforos, com atuação pela ocupação das vias em tempo real | Camada 4 (controle) + camada 5 (sensoriamento virtual) | `pipeline/controle.py`; `pipeline/max_pressure.py` (controlador segundo a segundo, sem TraCI); algoritmo na [seção 7](#7-algoritmo-de-controle); detalhamento em [M3](./m3-controle-e-sensoriamento.md) |
| R2a | **Priorização semafórica para ônibus do sistema BRT** | Camada 4 (regra de prioridade BRT) + tópico `…/brt` | Tópico `curitiba/quad/{intersection_id}/brt`; chave `nos[*].onibus_priorizados_dia` em `data/controle.json` |
| R3 | **Pipeline de dados (analytics):** consumo de dados abertos da URBS (itinerários e telemetria de ônibus) | Camada 1 + camada 2 + camada 7 | `data/telemetria_onibus.csv`; módulos `sensores.py` e `executar.py` |
| R3a | **Painel interativo simples** para exibição em tempo real dos KPIs do tráfego (tempo de viagem, filas, atraso médio) | Camada 8 (apresentação) | [`dashboard/index.html`](../dashboard/index.html) alimentado por `dashboard/dados.js` |
| R4 | **Contrato de dados de integração** entre subsistemas (seção 5 do manual) | Camada 5 → camada 4; camada 3 → camada 7 | Payload e JSON Schema da [seção 5](#5-contrato-de-dados-de-integração) |

O manual cita Streamlit ou Dash para o painel. Este projeto usa um dashboard em HTML, CSS e JavaScript puros,
sem etapa de build (justificativa na [seção 8](#8-decisões-técnicas-e-trade-offs)). A parte de Git do manual
(repositório único e histórico de commits) não está no escopo desta entrega.

## 3. Arquitetura em camadas

### 3.1 Camadas

| # | Camada | Responsabilidade | Tecnologias (reais) / Mock |
|---|--------|------------------|-----------------------------|
| 1 | Fontes de dados | Dados abertos URBS (linhas, itinerários, telemetria GPS dos ônibus), IPPUC (shapefiles viários, contagens VPD), contagens manuais, medições de ruído | CSV/GeoJSON sintéticos |
| 2 | Ingestão | Download, limpeza, padronização e versionamento dos dados brutos em zona curada | Python + pandas/geopandas; Parquet/GeoJSON |
| 3 | Simulação | Rede viária (`netconvert` a partir de OSM/IPPUC), demanda por período, cenários As-Is/To-Be; TraCI como barramento em tempo real | Modelo de filas + teoria de tráfego (Webster) |
| 4 | Controle | Gerenciador semafórico Python via TraCI: max-pressure por ocupação, prioridade BRT, fases de pedestres/ciclistas | `pipeline/controle.py` |
| 5 | Sensoriamento virtual (Automação) | Nós IoT (Wokwi/Node-RED) publicando estado dos sensores; laço de malha fechada com o controlador | payloads MQTT no contrato do manual (§5) |
| 6 | Emissões e acústica (Mecânica) | Classes de emissão do SUMO (PHEMlight/HBEFA), perfil da frota, modelo de propagação de ruído | Modelo cinemático simplificado + modelo acústico semi-empírico |
| 7 | Analytics / streaming | Coletor MQTT → armazenamento de séries → cálculo de KPIs por janela | `pipeline/executar.py` agrega e publica |
| 8 | Apresentação | Dashboard HTML em tempo real: KPIs, mapa, emissões, ruído, stream de sensores, marcos | `dashboard/index.html` |

### 3.2 Diagrama das camadas e dos fluxos

```mermaid
flowchart LR
    subgraph L1["1 · Fontes de dados"]
        URBS["Dados abertos URBS<br/>linhas, itinerários, telemetria GPS"]
        IPPUC["IPPUC<br/>shapefiles viários, contagens VPD"]
        CAMPO["Contagens manuais<br/>medições de L_eq"]
    end
    subgraph L2["2 · Ingestão"]
        ING["Python + pandas/geopandas<br/>CSV, Parquet, GeoJSON"]
    end
    subgraph L3["3 · Simulação"]
        SUMO["SUMO + TraCI<br/>mock: filas + Webster"]
    end
    subgraph L4["4 · Controle"]
        CTRL["controle.py<br/>max-pressure + prioridade BRT"]
    end
    subgraph L5["5 · Sensoriamento virtual"]
        IOT["Nós IoT<br/>Wokwi / Node-RED"]
    end
    subgraph L6["6 · Emissões e acústica"]
        EMI["PHEMlight/HBEFA<br/>propagação de ruído"]
    end
    subgraph L7["7 · Analytics"]
        AN["executar.py<br/>séries e KPIs por janela"]
    end
    subgraph L8["8 · Apresentação"]
        DASH["dashboard/index.html"]
    end
    L1 -->|arquivos| L2
    L2 -->|demanda e rede| L3
    L2 -->|itinerários e telemetria| L5
    L5 -->|MQTT sensors, presence, brt| L4
    L4 -->|TraCI: troca de fase| L3
    L3 -->|TraCI / tripinfo e MQTT metrics| L7
    L3 -->|fluxo, velocidade, atraso| L6
    L5 -->|MQTT noise| L7
    L6 -->|emissões e L_eq| L7
    L7 -->|MQTT network/kpi e dados.js| L8
```

Fluxos principais:

| De → para | Dado | Protocolo / meio |
|-----------|------|------------------|
| 1 → 2 | itinerários, telemetria GPS, shapefiles, contagens, medições | arquivos CSV, GeoJSON, planilhas |
| 2 → 3 | rede viária e demanda por período | arquivos de rede e de demanda do SUMO |
| 2 → 5 | itinerários e telemetria dos ônibus | arquivos curados |
| 5 → 4 | estado dos sensores, presença, ETA do ônibus | MQTT `…/sensors`, `…/presence`, `…/brt` |
| 4 → 3 | troca de fase e duração | TraCI |
| 3 → 7 | fila, atraso, emissões instantâneas | TraCI, `tripinfo`, MQTT `…/metrics` |
| 5 → 7 | L_eq de 1 minuto | MQTT `…/noise` |
| 6 → 7 | emissões por poluente e nível de ruído | chamada de biblioteca / arquivos |
| 7 → 8 | KPIs agregados por janela | MQTT `network/kpi` e `dashboard/dados.js` |

### 3.3 Diagrama de sequência do laço de malha fechada

```mermaid
sequenceDiagram
    autonumber
    participant SUMO as SUMO
    participant SEN as Sensor virtual
    participant BRO as Broker Mosquitto
    participant CTL as Controlador TraCI
    participant ANA as Analytics
    participant DASH as Dashboard
    loop a cada passo de simulação
        SUMO->>SEN: posição e velocidade dos veículos na via
        SEN->>BRO: PUBLISH sensors, presence e brt (QoS 0)
        BRO-->>CTL: payload do contrato (seção 5)
        CTL->>CTL: calcula pressão por fase
        CTL->>BRO: PUBLISH phase (QoS 1, retido)
        CTL->>SUMO: trafficlight.setPhase / setPhaseDuration
        SUMO->>SUMO: simulationStep
    end
    loop a cada minuto
        SUMO->>BRO: PUBLISH metrics (QoS 0)
        SEN->>BRO: PUBLISH noise (QoS 0)
        BRO-->>ANA: métricas e ruído
        ANA->>ANA: agrega por janela de 15 min
        ANA->>BRO: PUBLISH network/kpi (QoS 0, retido)
        BRO-->>DASH: KPIs da janela
    end
```

## 4. Pipeline de dados

### 4.1 Estágios

Discretização: janelas de 15 min, das 06:00 às 22:00 (64 janelas), para dois cenários (128 registros por série).
Todo o pipeline é determinístico, com semente fixa (`random.Random(seed)`), e usa apenas a biblioteca padrão
do Python. Execução: `python3 pipeline/executar.py`.

| Estágio | Módulo | Entrada | Saída | Cadência |
|---------|--------|---------|-------|----------|
| Cenário | `cenario.py` | nós, vias e perfil horário da especificação | rede (9 nós), demandas por janela, janelas de pico | lote |
| Tráfego | `trafego.py` | demanda por aproximação, planos semafóricos | grau de saturação, atraso, fila, tempo de viagem, vazão | lote |
| Controle | `controle.py` | y = q/s por aproximação, ETA dos ônibus | planos As-Is e To-Be por nó e janela, ônibus priorizados | lote (streaming via TraCI no sistema real) |
| Emissões | `emissoes.py` | fluxo por classe, velocidade, atraso, paradas | CO₂, CO, NOx, PM2.5, PM10 (kg) e energia (kWh) | lote |
| Acústica | `acustica.py` | fluxo horário, percentual de pesados, velocidade média | L_Aeq por nó e janela | lote |
| Calibração | `calibracao.py` | contagens e volumes simulados por trecho | GEH por trecho e taxa de aprovação | lote |
| Sensores | `sensores.py` | série To-Be das 17:30 às 18:30 | payloads de sensores (1 por minuto por nó) | streaming simulado |
| Publicação | `publicar.py` | todos os resultados | `data/*.json` e `dashboard/dados.js` | lote |
| Orquestração | `executar.py` | — | execução completa e resumo de sanidade | lote |

### 4.2 Formatos de entrada e saída

| Artefato | Formato | Produzido por | Consumido por |
|----------|---------|---------------|---------------|
| `data/contagens_vpd.csv` | CSV | geração sintética (camada 1) | `cenario.py`, `calibracao.py` |
| `data/telemetria_onibus.csv` | CSV | geração sintética (camada 1) | `controle.py`, `sensores.py` |
| `data/malha_viaria.geojson` | GeoJSON | geração sintética (camada 1) | `cenario.py`, dashboard (mapa) |
| `data/kpis.json` | JSON | `executar.py` | `publicar.py` |
| `dashboard/dados.js` | `window.DADOS = { … }` (JSON válido) | `publicar.py` | `dashboard/index.html` |
| mensagens `…/sensors`, `…/metrics` | JSON (contrato da seção 5) | `sensores.py` | `controle.py`, analytics |

### 4.3 Cadência: lote versus streaming

| Fluxo | Tipo | Periodicidade | Justificativa |
|-------|------|---------------|---------------|
| Ingestão de dados abertos | lote | sob demanda (execução única) | arquivos estáticos versionados |
| Cenários As-Is e To-Be | lote | janelas de 15 min | demanda tratada como constante dentro da janela |
| `…/sensors`, `…/presence`, `…/brt` | streaming | a cada mudança de estado, com pulso periódico | entrada do laço de malha fechada |
| `…/phase` | streaming | a cada troca ou extensão de fase | comando do controlador |
| `…/metrics`, `…/noise` | streaming | 1 mensagem por minuto | métricas instantâneas e L_eq de 1 minuto |
| `…/network/kpi` | streaming agregado | 1 mensagem por janela de 15 min | KPIs consolidados |
| `dashboard/dados.js` | lote | a cada execução do pipeline | arquivo estático, aberto por `file://` |

No mock, os fluxos de streaming são **materializados em lote**: `sensores.py` gera as mensagens de 1 em 1
minuto para a faixa das 17:30 às 18:30, nos nós do corredor Kennedy mais `xv_floriano` e `muricy_perneta`
(5 nós × 60 minutos = 300 mensagens, acima do mínimo de 240), e `publicar.py` as grava em arquivo.

### 4.4 O que é real e o que é mock

| Item | Sistema real (alvo) | Neste repositório (mock) |
|------|---------------------|--------------------------|
| Dados abertos URBS (itinerários, telemetria GPS) | portal de dados abertos | CSV sintético com a mesma semântica de colunas |
| IPPUC (shapefiles, contagens VPD) | acervo geográfico do IPPUC | GeoJSON esquemático (9 nós, coordenadas normalizadas de 0 a 100) e VPD ilustrativos |
| Rede viária | `netconvert` a partir de OSM/IPPUC | grafos de 9 interseções com coordenadas aproximadas |
| Simulação microscópica | SUMO | modelo de filas + fórmulas de Webster (`trafego.py`) |
| Interface de controle | TraCI (Python) | não é utilizada; `controle.py` gera planos por janela |
| Controle adaptativo | max-pressure em tempo real | nos KPIs: split e ciclo de Webster por janela + efeito de prioridade BRT; o max-pressure com prioridade BRT roda segundo a segundo, por nó, em `max_pressure.py` (seção 7.6) |
| Broker MQTT | Eclipse Mosquitto local | não é instanciado; tópicos e payloads ficam definidos e materializados |
| Sensores IoT | Wokwi / Node-RED | 4 laços indutivos virtuais por nó |
| Emissões | PHEMlight / HBEFA do SUMO | modelo cinemático simplificado, com classes no estilo HBEFA |
| Ruído | CoRTN / FHWA, com medição de campo | modelo semi-empírico simplificado, sem campo |
| KPIs e séries | cálculo real | cálculo real **sobre dados sintéticos** |
| Dashboard | HTML, CSS e JavaScript puros | igual ao alvo (sem build, sem CDN) |

## 5. Contrato de dados de integração

### 5.1 Payload de sensores por interseção

Payload emitido pela simulação de hardware (Automação) para o gerenciador semafórico (Computação) e para o
modelo de emissões (Mecânica). Os campos obrigatórios são exatamente os do manual (seção 5). A nomenclatura
de `intersection_id` segue o padrão `cruzamento_<id do nó>` (por exemplo, `cruzamento_xv_floriano`).

```json
{
  "timestamp": "2026-08-21T17:30:00Z",
  "intersection_id": "cruzamento_xv_floriano",
  "scenario": "to_be",
  "window_start": "17:30",
  "sensors": [
    {
      "sensor_id": "sensor_indutivo_lane_1",
      "state": "occupied",
      "vehicle_speed_kmh": 14.5,
      "vehicle_count": 1
    }
  ],
  "instantaneous_metrics": {
    "queue_length_meters": 32.0,
    "co2_grams_per_second": 12.4
  }
}
```

| Campo | Obrigatório | Origem | Descrição |
|-------|-------------|--------|-----------|
| `timestamp` | sim | manual | instante da amostra, em UTC (ISO 8601) |
| `intersection_id` | sim | manual | identificador da interseção, `cruzamento_<id do nó>` |
| `sensors[]` | sim | manual | lista de sensores da interseção (laços indutivos `sensor_indutivo_lane_{1..4}`) |
| `sensors[].sensor_id` | sim | manual | identificador do sensor |
| `sensors[].state` | sim | manual | `occupied` ou `free` |
| `sensors[].vehicle_speed_kmh` | sim | manual | velocidade do veículo sobre o laço, em km/h (0,0 quando `free`) |
| `sensors[].vehicle_count` | não | este projeto | veículos contados pelo sensor no último minuto |
| `instantaneous_metrics.queue_length_meters` | sim | manual | fila na aproximação, em metros |
| `instantaneous_metrics.co2_grams_per_second` | sim | manual | emissão instantânea de CO₂, em g/s |
| `instantaneous_metrics.delay_seconds` | não | este projeto | atraso médio por veículo, em segundos |
| `instantaneous_metrics.mean_speed_kmh` | não | este projeto | velocidade média na aproximação, em km/h |
| `scenario` | não | este projeto | `as_is` ou `to_be` |
| `window_start` | não | este projeto | início da janela de 15 min, `HH:MM` |

Regras de compatibilidade: campos opcionais podem ser omitidos pelo emissor e devem ser ignorados pelo
consumidor quando ausentes; `required` no schema abaixo contém apenas os campos do manual; rejeita-se toda
mensagem que não valide o schema.

### 5.2 JSON Schema do payload de sensores

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://mobilidade-curitiba.local/schema/payload-sensores-v1.json",
  "title": "Payload de sensores por interseção",
  "description": "Contrato de dados de integração (manual, seção 5) com extensões opcionais do projeto.",
  "type": "object",
  "required": ["timestamp", "intersection_id", "sensors", "instantaneous_metrics"],
  "additionalProperties": false,
  "properties": {
    "timestamp": { "type": "string", "format": "date-time" },
    "intersection_id": { "type": "string", "pattern": "^cruzamento_[a-z0-9_]+$" },
    "scenario": { "type": "string", "enum": ["as_is", "to_be"] },
    "window_start": { "type": "string", "pattern": "^[0-2][0-9]:[0-5][0-9]$" },
    "sensors": {
      "type": "array",
      "minItems": 1,
      "items": {
        "type": "object",
        "required": ["sensor_id", "state", "vehicle_speed_kmh"],
        "additionalProperties": false,
        "properties": {
          "sensor_id": { "type": "string", "pattern": "^[a-z0-9_]+$" },
          "state": { "type": "string", "enum": ["occupied", "free"] },
          "vehicle_speed_kmh": { "type": "number", "minimum": 0 },
          "vehicle_count": { "type": "integer", "minimum": 0 }
        }
      }
    },
    "instantaneous_metrics": {
      "type": "object",
      "required": ["queue_length_meters", "co2_grams_per_second"],
      "additionalProperties": false,
      "properties": {
        "queue_length_meters": { "type": "number", "minimum": 0 },
        "co2_grams_per_second": { "type": "number", "minimum": 0 },
        "delay_seconds": { "type": "number", "minimum": 0 },
        "mean_speed_kmh": { "type": "number", "minimum": 0 }
      }
    }
  }
}
```

### 5.3 Tópico agregado `curitiba/quad/network/kpi`

Mensagem publicada pelo analytics a cada janela de 15 min, com os KPIs consolidados da rede, por nó, do BRT e
das emissões. Os nomes dos campos são os mesmos usados em `dashboard/dados.js`, para que o painel consuma
indistintamente o tópico ou o arquivo.

| Campo | Tipo | Descrição |
|-------|------|-----------|
| `timestamp` | string (date-time) | instante de publicação |
| `scenario` | `as_is` ou `to_be` | cenário da janela |
| `window.start`, `window.end` | `HH:MM` | limites da janela |
| `window.t_min` | inteiro | minutos desde 00:00 |
| `rede` | objeto | `tempo_viagem_s`, `fila_m`, `atraso_s`, `velocidade_kmh`, `vazao_vph` da rede (média ponderada pelo fluxo) |
| `nos` | mapa `id do nó → KPI` | veicular: `tempo_viagem_s`, `fila_m`, `atraso_s`, `velocidade_kmh`, `x_grau_sat`, `ciclo_s`, `verde_a_s`, `verde_b_s`; calçadão: `espera_pedestre_s`, `espera_ciclista_s` |
| `brt` | objeto | `onibus_priorizados`, `espera_media_s`, `atraso_medio_onibus_s` |
| `emissoes` | objeto | `co2_kg`, `co_kg`, `nox_kg`, `pm25_kg`, `pm10_kg`, `energia_kwh` |
| `synthetic_data` | `true` | marca os dados como sintéticos |
| `seed` | inteiro | semente do gerador |

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://mobilidade-curitiba.local/schema/network-kpi-v1.json",
  "title": "KPIs agregados da rede por janela",
  "description": "Schema do tópico curitiba/quad/network/kpi.",
  "type": "object",
  "required": ["timestamp", "scenario", "window", "rede", "nos", "synthetic_data"],
  "properties": {
    "timestamp": { "type": "string", "format": "date-time" },
    "scenario": { "type": "string", "enum": ["as_is", "to_be"] },
    "window": {
      "type": "object",
      "required": ["start", "end", "t_min"],
      "additionalProperties": false,
      "properties": {
        "start": { "type": "string", "pattern": "^[0-2][0-9]:[0-5][0-9]$" },
        "end": { "type": "string", "pattern": "^[0-2][0-9]:[0-5][0-9]$" },
        "t_min": { "type": "integer", "minimum": 0 }
      }
    },
    "rede": { "$ref": "#/$defs/kpi_rede" },
    "nos": {
      "type": "object",
      "minProperties": 1,
      "propertyNames": { "pattern": "^[a-z][a-z0-9_]+$" },
      "additionalProperties": { "$ref": "#/$defs/kpi_no" }
    },
    "brt": { "$ref": "#/$defs/kpi_brt" },
    "emissoes": { "$ref": "#/$defs/kpi_emissoes" },
    "synthetic_data": { "const": true },
    "seed": { "type": "integer" }
  },
  "$defs": {
    "kpi_rede": {
      "type": "object",
      "required": ["tempo_viagem_s", "fila_m", "atraso_s", "velocidade_kmh", "vazao_vph"],
      "additionalProperties": false,
      "properties": {
        "tempo_viagem_s": { "type": "number", "minimum": 0 },
        "fila_m": { "type": "number", "minimum": 0 },
        "atraso_s": { "type": "number", "minimum": 0 },
        "velocidade_kmh": { "type": "number", "minimum": 0 },
        "vazao_vph": { "type": "number", "minimum": 0 }
      }
    },
    "kpi_no": {
      "type": "object",
      "oneOf": [
        { "required": ["tempo_viagem_s", "fila_m", "atraso_s", "velocidade_kmh"] },
        { "required": ["espera_pedestre_s", "espera_ciclista_s"] }
      ],
      "additionalProperties": false,
      "properties": {
        "tempo_viagem_s": { "type": "number", "minimum": 0 },
        "fila_m": { "type": "number", "minimum": 0 },
        "atraso_s": { "type": "number", "minimum": 0 },
        "velocidade_kmh": { "type": "number", "minimum": 0 },
        "x_grau_sat": { "type": "number", "minimum": 0 },
        "ciclo_s": { "type": "number", "exclusiveMinimum": 0 },
        "verde_a_s": { "type": "number", "minimum": 0 },
        "verde_b_s": { "type": "number", "minimum": 0 },
        "espera_pedestre_s": { "type": "number", "minimum": 0 },
        "espera_ciclista_s": { "type": "number", "minimum": 0 }
      }
    },
    "kpi_brt": {
      "type": "object",
      "required": ["onibus_priorizados", "espera_media_s", "atraso_medio_onibus_s"],
      "additionalProperties": false,
      "properties": {
        "onibus_priorizados": { "type": "integer", "minimum": 0 },
        "espera_media_s": { "type": "number", "minimum": 0 },
        "atraso_medio_onibus_s": { "type": "number" }
      }
    },
    "kpi_emissoes": {
      "type": "object",
      "required": ["co2_kg", "co_kg", "nox_kg", "pm25_kg", "pm10_kg", "energia_kwh"],
      "additionalProperties": false,
      "properties": {
        "co2_kg": { "type": "number", "minimum": 0 },
        "co_kg": { "type": "number", "minimum": 0 },
        "nox_kg": { "type": "number", "minimum": 0 },
        "pm25_kg": { "type": "number", "minimum": 0 },
        "pm10_kg": { "type": "number", "minimum": 0 },
        "energia_kwh": { "type": "number", "minimum": 0 }
      }
    }
  }
}
```

## 6. Tópicos MQTT

Broker local Eclipse Mosquitto. `{intersection_id}` segue o padrão `cruzamento_<id do nó>` (por exemplo,
`cruzamento_floriano_kennedy`); `{sensor_id}` segue `sensor_indutivo_lane_{1..4}`.

| Tópico | Direção | Conteúdo | QoS | Retido |
|--------|---------|----------|-----|--------|
| `curitiba/quad/{intersection_id}/sensors/{sensor_id}` | sensores → controlador | `state` (`occupied`/`free`), `vehicle_speed_kmh`, contagem | 0 | não |
| `curitiba/quad/{intersection_id}/presence` | câmeras → controlador | pedestres e ciclistas aguardando (contagem, tempo de espera) | 0 | não |
| `curitiba/quad/{intersection_id}/brt` | telemetria URBS → controlador | ETA do próximo ônibus, linha, atraso | 0 | não |
| `curitiba/quad/{intersection_id}/phase` | controlador → simulador/atuadores | fase atual, tempo restante, priorização ativa | 1 | sim |
| `curitiba/quad/{intersection_id}/noise` | sensor de ruído → analytics | L_eq de 1 minuto em dB(A) | 0 | não |
| `curitiba/quad/{intersection_id}/metrics` | simulador → analytics | fila, atraso, emissões instantâneas (payload da seção 5.1) | 0 | não |
| `curitiba/quad/network/kpi` | analytics → dashboard | KPIs agregados por janela (seção 5.3) | 0 | sim |

Regras:

- **QoS 0 para métricas e telemetria** (`sensors`, `presence`, `brt`, `noise`, `metrics`, `network/kpi`): são
  amostras renovadas a cada ciclo; uma mensagem perdida é substituída pela seguinte, e o custo de
  retransmissão não compensa.
- **QoS 1 para o comando de fase** (`phase`): é o único tópico que altera estado no simulador e nos atuadores;
  uma perda deixaria o atuador em fase divergente do controlador. `phase` é idempotente (a mensagem carrega a
  fase e o tempo restante), então a duplicação possível no QoS 1 não causa efeito colateral.
- **Retenção** apenas em `phase` e `network/kpi`: um assinante que entra tarde recebe o último estado. Nos
  tópicos de sensores a retenção é proibida, porque um estado ocupado defasado valeria mais que a realidade.
- Propriedades MQTT 5 em todas as mensagens: *payload format indicator* `1`, *content type*
  `application/json`, *message expiry interval* igual a duas vezes a periodicidade do tópico (evita retidos
  defasados) e *user properties* `scenario` e `synthetic=true`.

## 7. Algoritmo de controle

### 7.1 Descrição

O controlador decide a fase de cada interseção pela **pressão** das aproximações. A cada decisão, a pressão de
uma fase é a soma das filas, em veículos-equivalentes, das aproximações que ela serve: cada ônibus vale 3
equivalentes, e pedestres e ciclistas entram pela espera acumulada. Escolhe-se a fase de maior pressão; o verde
se estende enquanto a pressão da fase em curso ficar acima da da segunda maior (critério *gap-out*), limitado a
60 s. A decisão só ocorre após o verde mínimo de 15 s.

Sobre essa base atuam duas regras: a **prioridade BRT**, que age pela telemetria dos ônibus do corredor da
Av. Pres. Kennedy, e o tratamento dos **modais ativos**, com *pedestrian recall* nas faixas do Calçadão da XV
e fase própria para ciclistas.

### 7.2 Pseudocódigo

```text
# Estado por nó: fila por aproximação (veículos-equivalentes), ônibus parados por aproximação,
# espera acumulada de pedestres e de ciclistas, ETA do próximo ônibus, fase atual, verde decorrido.
CONSTANTES
  VERDE_MIN = 15 s            VERDE_MAX = 60 s           GAP_OUT = 3 s
  ETA_BRT = 20 s              EXT_BRT = 10 s             LIM_FILA_TRANSVERSAL = 80 m
  PESO_ONIBUS = 3 equivalentes           VERDE_MIN_CICLISTA = 10 s

A CADA PASSO DE SIMULAÇÃO (dt):
  ler sensores (MQTT …/sensors): estado e velocidade por laço
  ler presença  (MQTT …/presence): pedestres e ciclistas aguardando e suas esperas
  ler telemetria (MQTT …/brt): ETA, linha e atraso do próximo ônibus

  para cada aproximação a:
      fila[a] = veículos parados + PESO_ONIBUS × ônibus parados em a
  atualizar espera_acum_ped[f] e espera_acum_cicl[f] das fases f que servem cada faixa

  # 1. Prioridade BRT (só nos nós do corredor Kennedy)
  priorizar = ETA < ETA_BRT
              e fila da aproximação transversal < LIM_FILA_TRANSVERSAL
              e este ônibus ainda não foi priorizado neste ciclo
  se priorizar:
      se a fase atual serve o corredor: estender o verde em até EXT_BRT s (máximo VERDE_MAX)
      senão: reduzir o tempo restante da fase transversal ao mínimo de travessia segura
             e antecipar a fase do corredor
      registrar a priorização do ônibus neste ciclo

  # 2. Modais ativos
  se a interseção tem faixa sobre o Calçadão da XV: pedestrian recall (fase de pedestres
      sempre servida no ciclo)
  se há ciclista detectado: garantir verde de ciclistas >= VERDE_MIN_CICLISTA

  # 3. Max-pressure
  para cada fase f:
      pressao[f] = Σ fila[a] para a nas aproximações de f
                 + espera_acum_ped[f] + espera_acum_cicl[f]
  verde_mínimo = VERDE_MIN (VERDE_MIN_CICLISTA na fase de ciclistas)

  se verde_decorrido >= verde_mínimo:
      se pressao[fase_atual] <= LIMIAR_GAP_OUT e pressao[fase_atual] < max(pressao[f], f ≠ atual)
         durante GAP_OUT s consecutivos:            # a fase atual esvaziou e há demanda esperando
          trocar para a fase de maior pressão; zerar as esperas acumuladas servidas
      senão se verde_decorrido >= VERDE_MAX:
          trocar para a fase de segunda maior pressão

  publicar fase (MQTT …/phase, QoS 1, retido)
  aplicar no simulador (TraCI): setPhase, setPhaseDuration
```

### 7.3 Parâmetros

| Parâmetro | Valor | Efeito |
|-----------|-------|--------|
| Verde mínimo | 15 s | tempo mínimo de verde antes de qualquer decisão |
| Verde máximo | 60 s | teto do verde estendido por pressão ou por prioridade |
| *Gap-out* | 3 s | tempo consecutivo com a fase atual esvaziada (pressão ≤ 2 equivalentes e menor que a concorrente) que dispara a troca |
| ETA para prioridade | < 20 s | janela em que um ônibus do corredor dispara a prioridade |
| Extensão por prioridade | até +10 s | acréscimo de verde quando o ônibus está na aproximação em verde |
| Limite de fila transversal | 80 m | inibe a prioridade se a via transversal já estiver saturada |
| Peso do ônibus | 3 equivalentes | peso de cada ônibus na fila da aproximação |
| Verde mínimo de ciclistas | 10 s | verde próprio da fase de ciclistas |
| Ônibus por priorização | no máximo 1 por ônibus por ciclo | evita priorização repetida no mesmo ciclo |

### 7.4 Como os modais ativos entram

| Modal | Detecção | Mecanismo no controlador |
|-------|----------|---------------------------|
| Pedestre (Calçadão da XV) | câmera nos cruzamentos com a XV (tópico `…/presence`) | *pedestrian recall*: a faixa é sempre servida no ciclo; a espera acumulada soma-se à pressão da fase |
| Ciclista | câmera (tópico `…/presence`) | fase própria com verde mínimo de 10 s; espera acumulada soma-se à pressão |
| Ônibus (corredor Kennedy) | telemetria URBS (tópico `…/brt`) | peso de 3 equivalentes na fila + prioridade por ETA (seção 7.2) |

### 7.5 Representação do To-Be no mock

No mock não há laço em tempo real. O efeito do To-Be é representado por um plano otimizado **por janela de
15 min**: split proporcional aos `y = q/s` das aproximações (respeitado o verde mínimo de 15 s) e ciclo ótimo
de Webster `C0 = (1,5·L + 5) / (1 − Σy)`, limitado a 60–120 s, mais o efeito de prioridade BRT nos nós do
corredor Kennedy. O plano As-Is é de tempo fixo: ciclo de 90 s, 12 s de tempo perdido por ciclo, 2 fases
(eixo A / eixo B) e split fixo por nó ao longo do dia (por exemplo, 48/30 s). Os parâmetros e fórmulas do mock
estão em [M2](./m2-cenario-base.md) e a implementação do controlador em [M3](./m3-controle-e-sensoriamento.md).

### 7.6 Simulação segundo a segundo dos controladores

Os KPIs do painel continuam vindo do plano por janela (seção 7.5). Para mostrar o algoritmo funcionando,
[`pipeline/max_pressure.py`](../pipeline/max_pressure.py) executa os controladores um segundo de cada vez em cada nó
veicular e em cada pico: chegadas de Poisson na demanda do perfil horário (ônibus do corredor à parte),
descarga no fluxo de saturação durante o verde e 6 s de entreverdes por troca. Os controladores recebem
**exatamente as mesmas chegadas**, então a diferença entre eles vem só do controle. Saída em
[`controle_simulado.json`](../data/controle_simulado.json) e no painel, seção 02.

| Controlador | O que faz |
|-------------|-----------|
| Tempo fixo (As-Is) | plano legado de 90 s por nó |
| Webster por janela | o plano do To-Be do mock, recalculado a cada 15 min |
| Max-pressure com *gap-out* + prioridade BRT | o algoritmo da seção 7.2 com os parâmetros da seção 7.3 |
| Max-pressure puro | primeira versão da regra: troca quando a pressão concorrente passa a atual por 3 s, sem *gap-out* nem BRT |

A versão pura ficou na comparação porque mostra por que a regra de *gap-out* existe: perto da saturação
(Praça Zacarias no pico da manhã) ela troca de fase a cada poucos segundos, perde capacidade nos entreverdes e
fica pior que o tempo fixo. Com *gap-out*, o max-pressure tem o menor atraso médio da rede nos dois picos e
reduz o atraso dos ônibus do corredor. Limitação: é um modelo de fila por nó, sem propagação de fila entre
cruzamentos; o passo seguinte é o mesmo controlador no SUMO via TraCI.

## 8. Decisões técnicas e trade-offs

| Decisão | Alternativas | Justificativa | Custo assumido |
|---------|--------------|---------------|----------------|
| **SUMO** como simulador alvo | AnyLogic | aberto, gratuito, formato de rede aberto, API TraCI em Python, modelo de emissões embutido (PHEMlight/HBEFA) | exige construir a rede; curva de aprendizado dos arquivos `.sumocfg`, `.net.xml` e `.rou.xml` |
| **Python + TraCI** para o controle | lógica de controle embutida no SUMO (VSS), C++ | algoritmo max-pressure e prioridade BRT são simples de expressar e testar em Python; a mesma linguagem serve ao pipeline | latência de chamadas TraCI por passo; mitigada com *subscriptions* e passos de 1 s |
| **MQTT + Mosquitto** como barramento | ROS, Kafka, WebSocket direto | protocolo leve pub/sub, citado no manual; Mosquitto é broker local simples; tópicos hierárquicos por interseção | sem garantia de entrega no QoS 0; aceitável para métricas (seção 6) |
| **Gerenciador é o único cliente TraCI** (via ponte `traci-bridge`) | vários clientes ligados ao SUMO | TraCI aceita um cliente por conexão; centralizar evita condição de corrida entre controle e coleta de métricas | a ponte é um ponto único de falha |
| **Dashboard HTML puro, sem build** | Streamlit, Dash (citados no manual) | abre por `file://` sem servidor, sem dependências nem instalação de software; gráficos em SVG/canvas escritos à mão | menos componentes prontos; eixo temporal e mapa exigem código próprio |
| **Mock com biblioteca padrão** | pandas, geopandas, numpy | ambiente sem instalação de software; determinismo com `random.Random(seed)` | ingestão real (GeoJSON/Parquet grandes) fica só especificada |
| **Lote de 15 min para os cenários** | simulação contínua de 16 h | a demanda é tratada como constante na janela; reduz o custo e mantém comparabilidade As-Is × To-Be | transições entre janelas são descontínuas |
| **Dados sintéticos com semente fixa** | dados reais baixados | reprodutibilidade e ausência de dependência de rede | os resultados não valem como medição; rotulados em todo lugar |

### Riscos e mitigações

| Risco | Impacto | Mitigação |
|-------|---------|-----------|
| Dados sintéticos serem lidos como medição | conclusões inválidas | aviso em todo documento, no dashboard (`meta.aviso`) e em todo payload (`synthetic_data`) |
| Coordenadas esquemáticas divergirem da geografia real | mapa e comprimentos de trecho irreais | rotular o mapa como esquemático; usar shapefiles do IPPUC quando houver ingestão real |
| Aproximações com uma única faixa nos locais e duas nos corredores serem premissas | capacidade das vias locais distorcida | registrar a premissa em [M2](./m2-cenario-base.md) e revisar com contagens do IPPUC |
| VPD ilustrativos não corresponderem às contagens reais | calibração GEH sem sentido físico | substituir `contagens_vpd.csv` por contagens reais mantendo o formato |
| Calibração "forçada" (2 trechos com desvio maior) ser confundida com validação | validação aparente | declarar explicitamente em [M2](./m2-cenario-base.md) que os desvios são impostos para demonstrar o critério |
| Prioridade BRT degradar a via transversal | atraso deslocado para o tráfego geral | limite de fila transversal de 80 m e, no máximo, 1 priorização por ônibus por ciclo |
| Perda de mensagens no QoS 0 | amostra ausente na série | renovação periódica; agregação por janela tolera amostras ausentes |
| TraCI com um único cliente | bloqueio de coleta e controle | ponte `traci-bridge` como único dono da conexão |
| Prioridade desbalanceada em demanda assimétrica | fase esvaziada estendida | verde máximo de 60 s e *gap-out* de 3 s |

## 9. Traço com as rubricas do manual

| Critério (peso) | Pergunta de avaliação | Como a parte de Computação atende | Evidência |
|-----------------|-----------------------|-----------------------------------|-----------|
| 1. Rigor técnico e calibração (30 %) | O modelo As-Is foi validado estatisticamente com o índice GEH? | `calibracao.py` calcula `GEH = sqrt(2(M−C)²/(M+C))` para 16 trechos e aplica o critério `GEH < 5` com aprovação mínima de 85 % | `data/calibracao_geh.json`; [M2](./m2-cenario-base.md) |
| 1. Rigor técnico e calibração (30 %) | As premissas físicas de consumo e emissão correspondem a dados consolidados? | Premissas declaradas: fluxo de saturação de 1800 veíc/h/faixa, fórmulas de Webster, classes no estilo HBEFA/PHEMlight (responsabilidade compartilhada com Mecânica) | [M2](./m2-cenario-base.md); seção 4.4 |
| 2. Qualidade da solução (30 %) | Os algoritmos de controle gerenciam o fluxo dinamicamente? | Max-pressure com *gap-out*, teto de verde e prioridade BRT, executado segundo a segundo contra tempo fixo e Webster com as mesmas chegadas (seção 7.6) | `pipeline/max_pressure.py`; `controle_simulado.json`; [M3](./m3-controle-e-sensoriamento.md) |
| 2. Qualidade da solução (30 %) | A arquitetura de comunicação IoT/MQTT é estruturada corretamente? | Tópicos hierárquicos por interseção, QoS e retenção definidos por tipo de fluxo, contrato com JSON Schema (seções 5 e 6) | seções 5 e 6; [M3](./m3-controle-e-sensoriamento.md) |
| 2. Qualidade da solução (30 %) | Há integração e prioridade para transporte público e mobilidade ativa? | Prioridade BRT por ETA, com inibição por fila transversal; *pedestrian recall* e fase de ciclistas (seção 7.4) | `data/brt.json`, `data/controle.json` |
| 3. Análise de impacto ambiental (20 %) | As provas de redução de CO₂, poeiras e ruído são sólidas? | Computação fornece a base quantitativa: fluxo, velocidade, atraso e paradas por aproximação e janela, nos dois cenários; a modelagem física é de Mecânica | `data/emissoes.json`, `data/ruido.json`; [M4](./m4-operacao.md) |
| 4. Colaboração e processo (20 %) | Clareza da documentação (Markdown), padrões e defesa | Documentos M1–M4 em Markdown, contrato de dados versionado, diagramas Mermaid, acentuação correta | pasta `docs/` |
| 4. Colaboração e processo (20 %) | Histórico de commits consistente | fora do escopo desta entrega | — |

**Nota de honestidade:** todas as evidências numéricas citadas provêm do pipeline mock. Atendem à rubrica pela
**estrutura do método** (cálculo, critério e rastreabilidade), não pela validade dos valores.
