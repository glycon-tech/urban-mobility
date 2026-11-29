# Fluxo Central — Marco 1 · Conceber: diagnóstico e caracterização do problema

> **Aviso:** Dados sintéticos gerados por pipeline mock para fins acadêmicos; não são medições reais.

**Projeto:** Fluxo Central — CPS de mobilidade urbana para o Quadrilátero Central de Curitiba
**Instituição:** UTFPR — Ciências do Ambiente, semestre 2026/1
**Especialidade:** Engenharia de Computação (modelagem, simulação e dados)
**Fase CDIO:** 1 — Conceber (Marco 1)
**Documentos irmãos:** [Arquitetura](./arquitetura.md) · [M2 · Cenário base](./m2-cenario-base.md) · [M3 · Controle e sensoriamento](./m3-controle-e-sensoriamento.md) · [M4 · Operação](./m4-operacao.md)

## 1. Objetivo do marco e entregável

O Marco 1 caracteriza o problema antes de qualquer intervenção. Consiste em levantar os dados de tráfego
disponíveis, medir os níveis de pressão sonora residual e equivalente nos cruzamentos de maior fluxo, levantar a
topologia viária para gerar a malha do simulador e descrever a arquitetura lógica de dados que as
especialidades vão compartilhar.

| Item | Conteúdo |
|------|----------|
| Atividades do manual | coleta de dados de tráfego (portal de dados abertos da Prefeitura, IPPUC e contagens manuais de VPD); medição do ruído residual e equivalente (L_eq) nos cruzamentos de maior fluxo; levantamento topológico e importação de mapas SIG/QGIS |
| Entregável | relatório técnico de diagnóstico ambiental e caracterização do problema, com o mapa viário preliminar e a arquitetura lógica de dados compartilhados |
| Este documento | o relatório de diagnóstico, visto pela especialidade de Computação |

O diagnóstico deste documento é **preliminar e baseado em dados sintéticos**: as demandas são ilustrativas e
não houve medição de campo. O documento fixa o método, as fontes e a estrutura de dados; os valores reais
entram quando as fontes da seção 3 forem ingeridas de fato.

## 2. Área de estudo

### 2.1 Delimitação do quadrilátero

O Setor Especial Estrutural é delimitado por seis vias, que formam o anel externo do perímetro, mais o eixo
diagonal do Calçadão da Rua XV de Novembro.

| Via | Lado do perímetro | VPD bidirecional (dia útil, ilustrativo) | Papel |
|-----|-------------------|------------------------------------------|-------|
| Av. Pres. Kennedy | nordeste | 32.000 | via de maior demanda; corredor de ônibus (BRT) do projeto |
| Av. Mal. Floriano Peixoto | noroeste | 26.000 | via estrutural de ligação norte-sul |
| Alameda Dr. Muricy / Martim Afonso | sudeste | 22.000 | via estrutural de ligação leste-oeste |
| Rua Mariano Torres | sudoeste | 19.000 | via estrutural de ligação oeste |
| Av. Mário Tourinho | sudoeste | 19.000 | via estrutural de ligação sul |
| Calçadão da Rua XV de Novembro | diagonal interna (Praça Tiradentes → Praça Rui Barbosa) | 4.000 (acesso restrito) | eixo de pedestres e ciclistas |

VPD = volume médio diário, em veículos por dia. Os valores são os adotados na especificação do projeto e
servem apenas para dar ordem de grandeza relativa entre as vias.

### 2.2 Papel de cada via

- **Av. Pres. Kennedy:** maior volume do perímetro. Concentra os ônibus do corredor (40 ônibus/h/sentido no
  pico, 25 fora do pico). É o eixo onde a prioridade semafórica ao transporte público tem maior efeito
  potencial. Três dos nove nós estudados ficam nela (`floriano_kennedy`, `kennedy_xv`, `kennedy_muricy`).
- **Av. Mal. Floriano Peixoto:** segundo maior volume. Intercepta o Calçadão e a Kennedy no extremo norte do
  perímetro (Praça Zacarias).
- **Alameda Dr. Muricy / Martim Afonso:** via estrutural do lado sudeste, com demanda intermediária e uma via
  local (Rua Emiliano Perneta) cruzando-a.
- **Rua Mariano Torres e Av. Mário Tourinho:** fecham o lado sudoeste. Têm demanda idêntica entre si, o que
  torna o cruzamento `tourinho_mariano` um caso de eixos equilibrados.
- **Calçadão da Rua XV de Novembro:** eixo diagonal com acesso veicular restrito e prioridade de pedestres e
  ciclistas. Não gera fila veicular relevante, mas gera travessias em volume sobre as vias estruturais que o
  cruzam.

### 2.3 Calçadão da XV

O Calçadão liga a Praça Tiradentes à Praça Rui Barbosa. No modelo, os cruzamentos com o Calçadão recebem
contagem e tempo de espera de pedestres e ciclistas (tópico MQTT `…/presence`). O nó `xv_candido` (Rua XV de
Novembro × Rua Cândido Lopes) é interno ao calçadão e tem apenas pedestres e ciclistas: seus KPIs são o tempo
de espera de pedestre e de ciclista, sem fila veicular.

### 2.4 Corredor de ônibus da Av. Pres. Kennedy

| Item | Valor adotado |
|------|---------------|
| Nós do corredor | `floriano_kennedy`, `kennedy_xv`, `kennedy_muricy` |
| Frequência no pico | 40 ônibus/h/sentido |
| Frequência fora do pico | 25 ônibus/h/sentido |
| Dado de entrada | telemetria GPS da URBS (posição, linha, horário) → ETA do próximo ônibus por nó |
| Intervenção prevista | prioridade semafórica por ETA < 20 s, com extensão de verde ou verde antecipado |

Hoje o corredor opera sob planos de tempo fixo, sem detecção de ônibus: o ônibus espera no vermelho como
qualquer veículo e o atraso se propaga ao longo da linha.

### 2.5 Janelas de pico

| Janela | Horário | Fração do volume da hora-pico (início → fim) |
|--------|---------|----------------------------------------------|
| Pico da manhã | 06:30–09:00 | 0,75 → 0,65 (máximo de 1,00 às 07:30) |
| Pico da tarde | 17:00–19:00 | 0,85 → 0,70 (máximo de 0,93 às 17:45) |

O perfil horário completo (14 pontos de controle, das 06:00 às 22:00, interpolado linearmente) e as fórmulas de
cálculo estão em [M2](./m2-cenario-base.md). O dia é discretizado em 64 janelas de 15 min.

## 3. Fontes de dados

| Fonte | O que fornece | Uso no projeto | Forma neste repositório |
|-------|---------------|----------------|-------------------------|
| Portal de Dados Abertos da Prefeitura de Curitiba (URBS) — itinerários | linhas de ônibus, itinerários (trechos percorridos) | identificar quais linhas do corredor Kennedy passam por cada nó e em qual aproximação | CSV sintético (`data/telemetria_onibus.csv`) |
| Portal de Dados Abertos da Prefeitura de Curitiba (URBS) — telemetria GPS | posição e horário dos ônibus em tempo quase real | calcular ETA, linha e atraso do próximo ônibus (tópico `…/brt`); acionar a prioridade | CSV sintético (`data/telemetria_onibus.csv`) |
| IPPUC — shapefiles viários | geometria e hierarquia das vias, interseções, faixas | gerar a malha do SUMO (`netconvert`); validar a topologia dos 9 nós | GeoJSON esquemático (`data/malha_viaria.geojson`) |
| IPPUC — contagens volumétricas | volumes por via e por período (VPD e hora-pico) | demanda das aproximações; volumes de referência para a calibração GEH | CSV sintético (`data/contagens_vpd.csv`) |
| Contagens manuais de VPD | contagens de campo nas interseções de maior fluxo | preencher vias sem contagem do IPPUC; classificar veículos (leves, pesados, ônibus) | não realizadas; demandas ilustrativas da especificação |
| Medições de L_eq | nível equivalente e ruído residual nos cruzamentos de maior fluxo | ruído residual do modelo acústico; validação dos níveis calculados | não realizadas; L_res adotado de 58 dB(A) |

Hierarquia de uso: contagens do IPPUC definem a demanda sempre que existirem; contagens manuais cobrem as
lacunas; a telemetria da URBS entra somente no fluxo dos ônibus; as medições de ruído calibram o modelo
acústico de Mecânica. Todas as fontes passam pela camada de ingestão (limpeza, padronização e versionamento)
antes de entrar na simulação; o fluxo completo está em [Arquitetura, seção 4](./arquitetura.md).

## 4. Diagnóstico preliminar

### 4.1 Mapa viário preliminar

Mapa esquemático da topologia estudada (não é cartografia; as posições relativas estão no GeoJSON com
coordenadas normalizadas de 0 a 100, x para leste e y para norte).

```mermaid
flowchart LR
    TIR["floriano_mariano<br/>Floriano Peixoto × Mariano Torres<br/>Praça Tiradentes"]
    XVF["xv_floriano<br/>XV de Novembro × Floriano Peixoto"]
    ZAC["floriano_kennedy<br/>Floriano Peixoto × Kennedy<br/>Praça Zacarias"]
    RUI["kennedy_xv<br/>Kennedy × XV de Novembro<br/>Praça Rui Barbosa"]
    KMU["kennedy_muricy<br/>Kennedy × Alameda Dr. Muricy"]
    MPE["muricy_perneta<br/>Alameda Dr. Muricy × Emiliano Perneta"]
    MTO["muricy_tourinho<br/>Muricy / Martim Afonso × Mário Tourinho"]
    TMA["tourinho_mariano<br/>Mário Tourinho × Mariano Torres"]
    XCA["xv_candido<br/>XV de Novembro × Cândido Lopes<br/>calçadão"]
    TIR -->|Av. Mal. Floriano Peixoto| XVF --> ZAC
    ZAC -->|Av. Pres. Kennedy — corredor BRT| RUI --> KMU
    KMU -->|Alameda Dr. Muricy| MPE --> MTO
    MTO -->|Av. Mário Tourinho| TMA
    TMA -->|Rua Mariano Torres| TIR
    TIR -->|Calçadão da XV| XCA --> RUI
```

| id | Nome | (x, y) | Corredor BRT | Tipo |
|----|------|--------|--------------|------|
| `floriano_mariano` | Av. Mal. Floriano Peixoto × Rua Mariano Torres (Praça Tiradentes) | (8, 30) | não | veicular |
| `xv_floriano` | Rua XV de Novembro (calçadão) × Av. Mal. Floriano Peixoto | (17, 63) | não | veicular |
| `floriano_kennedy` | Av. Mal. Floriano Peixoto × Av. Pres. Kennedy (Praça Zacarias) | (25, 92) | sim | veicular |
| `kennedy_xv` | Av. Pres. Kennedy × Rua XV de Novembro (Praça Rui Barbosa) | (88, 76) | sim | veicular |
| `kennedy_muricy` | Av. Pres. Kennedy × Alameda Dr. Muricy | (95, 62) | sim | veicular |
| `muricy_perneta` | Alameda Dr. Muricy × Rua Emiliano Perneta | (72, 35) | não | veicular |
| `muricy_tourinho` | Alameda Dr. Muricy / Martim Afonso × Av. Mário Tourinho | (78, 8) | não | veicular |
| `tourinho_mariano` | Av. Mário Tourinho × Rua Mariano Torres | (18, 10) | não | veicular |
| `xv_candido` | Rua XV de Novembro × Rua Cândido Lopes (calçadão) | (50, 50) | não | calçadão |

A visualização do mapa com a rede e as séries está em [dashboard/index.html](../dashboard/index.html).

### 4.2 Quadro das interseções

Demandas VPD ilustrativas (seção 2.1). A participação é a fração do volume horário que cada eixo representa no
nó. O As-Is adota ciclo fixo de 90 s e split fixo por nó, da ordem de 48/30 s entre eixos.

| id | Vias (VPD ilustrativo) | Participação A/B | BRT | Problema esperado |
|----|------------------------|------------------|-----|-------------------|
| `floriano_kennedy` | Kennedy (32.000) × Floriano Peixoto (26.000) | 55/45 | sim | **Saturação** (maior demanda do perímetro) nos dois eixos no pico; **prioridade ausente ao ônibus** no nó mais carregado do corredor |
| `kennedy_xv` | Kennedy (32.000) × XV de Novembro (4.000) | 89/11 | sim | **Tempo fixo defasado**: o split fixo reserva cerca de 38 % do verde útil a um eixo com 11 % da demanda; **prioridade ausente ao ônibus**; **conflito com pedestres** na Praça Rui Barbosa, extremo do Calçadão |
| `kennedy_muricy` | Kennedy (32.000) × Muricy (22.000) | 59/41 | sim | **Saturação** no pico; **prioridade ausente ao ônibus** |
| `floriano_mariano` | Floriano Peixoto (26.000) × Mariano Torres (19.000) | 58/42 | não | **Saturação** moderada; **conflito com pedestres** na Praça Tiradentes, extremo do Calçadão |
| `xv_floriano` | Floriano Peixoto (26.000) × XV de Novembro (4.000) | 87/13 | não | **Tempo fixo defasado**: verde ocioso no eixo da XV; **conflito com pedestres** na travessia sobre o calçadão |
| `muricy_tourinho` | Muricy / Martim Afonso (22.000) × Tourinho (19.000) | 54/46 | não | **Saturação** no pico; split fixo pouco aderente a eixos quase equilibrados |
| `muricy_perneta` | Muricy (22.000) × Emiliano Perneta (via local, sem VPD na especificação) | assimétrico | não | **Tempo fixo defasado**; via local com uma faixa por aproximação |
| `tourinho_mariano` | Tourinho (19.000) × Mariano Torres (19.000) | 50/50 | não | **Tempo fixo defasado**: eixos equilibrados com split desigual; saturação moderada |
| `xv_candido` | XV de Novembro × Cândido Lopes | só pedestres e ciclistas | não | Sem fila veicular; KPIs próprios: espera de pedestre e de ciclista |

Leitura do quadro:

- **Saturação:** os três nós da Kennedy concentram a maior demanda absoluta; o grau de saturação `x = q/(s·g/C)`
  deve ser calculado por janela em [M2](./m2-cenario-base.md) para quantificar.
- **Tempo fixo defasado:** o split fixo ao longo do dia não acompanha a variação do perfil horário (a demanda
  das 07:30 é 2,5 vezes a das 22:00) nem a assimetria entre eixos. O efeito é maior em `kennedy_xv` e
  `xv_floriano`.
- **Prioridade ausente ao ônibus:** os três nós do corredor não têm detecção de ônibus; o atraso de cada ônibus
  é integralmente repassado aos passageiros da linha.
- **Conflito com pedestres na XV:** as travessias sobre o Calçadão competem com o verde veicular dos eixos
  estruturais sem detecção de pedestres.

## 5. Ruído residual

### 5.1 Referência normativa

A **ABNT NBR 10151** fixa o procedimento de medição e avaliação do ruído em áreas habitadas, visando o
conforto da comunidade. Ela define os níveis de avaliação por tipo de zona e por período do dia (diurno e
noturno). Neste projeto adota-se como referência o limite de **65 dB(A) para área urbana mista, período
diurno**, avaliado sobre o nível equivalente L_eq.

### 5.2 Ruído residual × ruído equivalente

| Conceito | Definição | Uso no projeto |
|----------|-----------|----------------|
| **Ruído equivalente (L_eq)** | nível médio de energia ao longo do intervalo de medição; ponderação A | grandeza de avaliação, comparada ao limite da norma |
| **Ruído residual (L_res)** | nível que permanece quando a fonte específica em estudo (o tráfego do cruzamento) não está atuando | base sobre a qual o ruído de tráfego se soma |

A contribuição do tráfego não se soma aritmeticamente ao residual: a soma é energética.

```text
L_total = 10 · log10( 10^(L_trafego/10) + 10^(L_res/10) )
```

Procedimento de medição previsto no manual (decibelímetros ou aplicativos móveis em pontos de referência):

1. Medir o L_eq no ponto de referência com o tráfego normal (nível total).
2. Medir o ruído residual no mesmo ponto, em intervalo sem passagem de veículos relevantes.
3. Aplicar a correção da norma conforme a diferença entre os dois níveis: com diferença pequena demais, a
   contribuição do tráfego não pode ser isolada; com diferença intermediária, subtrai-se a correção tabelada;
   com diferença grande, o residual é desprezível.
4. Comparar o nível corrigido ao limite da NBR 10151.

### 5.3 No modelo

| Parâmetro | Valor adotado |
|-----------|---------------|
| Ruído residual L_res | 58 dB(A) |
| Ponto de referência | borda da calçada, a d = 7,5 m da via |
| Limite de referência | 65 dB(A) (NBR 10151, área urbana mista, diurno) |
| Modelo | semi-empírico simplificado, inspirado em CoRTN/FHWA; fórmula em [M2](./m2-cenario-base.md) |

Não houve medição de campo: o L_res de 58 dB(A) é premissa do modelo, não medição.

## 6. Arquitetura lógica de dados compartilhados

Resumo; o documento completo é [Arquitetura](./arquitetura.md).

- **Oito camadas:** fontes de dados → ingestão → simulação → controle → sensoriamento virtual → emissões e
  acústica → analytics → apresentação.
- **Contrato de dados:** payload JSON por interseção (`timestamp`, `intersection_id`, `sensors[]`,
  `instantaneous_metrics`) com JSON Schema, definido na [seção 5 de Arquitetura](./arquitetura.md).
- **Barramento:** broker MQTT local (Eclipse Mosquitto) com tópicos por interseção
  `curitiba/quad/{intersection_id}/<tipo>`, em que `<tipo>` é um de `sensors`, `presence`, `brt`, `phase`,
  `noise`, `metrics`; e o tópico agregado `curitiba/quad/network/kpi`.
- **Interfaces entre especialidades:**

| De → para | Dado | Interface |
|-----------|------|-----------|
| Automação → Computação e Mecânica | estado dos sensores e métricas instantâneas | tópico `…/sensors` e `…/metrics` (contrato da seção 5) |
| Computação → Automação | fase atual e priorização ativa | tópico `…/phase` (QoS 1) |
| Computação → Mecânica | fluxo, velocidade, atraso e paradas por aproximação | `kpis.json` e tópico `…/metrics` |
| Mecânica → Computação | emissões por poluente e L_eq por nó | `kpis.json` (chaves `emissoes` e `ruido`) |
| Computação → todas | KPIs agregados por janela | tópico `network/kpi` e `dashboard/dados.js` |

## 7. Próximos passos → M2

| Passo | Conteúdo | Documento |
|-------|----------|-----------|
| Construir o cenário As-Is | plano de tempo fixo (ciclo de 90 s, tempo perdido de 12 s, split fixo por nó) aplicado às 64 janelas | [M2](./m2-cenario-base.md) |
| Calibrar por GEH | comparar volumes simulados e contados em 16 trechos; aprovar com `GEH < 5` em pelo menos 85 % dos trechos | [M2](./m2-cenario-base.md) |
| Memorial ambiental de referência | emissões (CO₂, CO, NOx, PM2.5, PM10) e ruído do cenário As-Is nos picos | [M2](./m2-cenario-base.md), com Mecânica |
| Substituir dados ilustrativos | ingerir contagens do IPPUC e telemetria da URBS reais quando disponíveis | [Arquitetura, seção 4](./arquitetura.md) |
| Especificar o controlador | algoritmo max-pressure, prioridade BRT e modais ativos | [M3](./m3-controle-e-sensoriamento.md) |
