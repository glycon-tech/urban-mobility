# Fluxo Central — Marco 3 · Implementar: controle, sensoriamento e comunicação

> **Aviso:** Dados sintéticos gerados por pipeline mock para fins acadêmicos; não são medições reais.

**Projeto:** Fluxo Central — CPS de mobilidade urbana para o Quadrilátero Central de Curitiba
**Instituição:** UTFPR — Ciências do Ambiente, semestre 2026/1
**Especialidade:** Engenharia de Computação (modelagem, simulação e dados)
**Fase CDIO:** 3 — Implementar (Marco 3)
**Documentos irmãos:** [Arquitetura](./arquitetura.md) · [M1 · Diagnóstico](./m1-diagnostico.md) · [M2 · Cenário base](./m2-cenario-base.md) · [M4 · Operação](./m4-operacao.md)

## 1. Objetivo e entregável

O Marco 3 implementa o que foi desenhado no Marco 2: o código de controle dinâmico dos semáforos, a
arquitetura lógica de sensoriamento, a rede de comunicação (tópicos MQTT e diagramas de malha fechada) e a
integração dos modais ativos (travessia de pedestres no Calçadão da XV e faixas para ciclistas).

| Item | Conteúdo |
|------|----------|
| Atividades do manual | escrita do código de controle dinâmico (TraCI/Python); criação da arquitetura lógica de sensoriamento e da rede de comunicação; integração dos modais ativos |
| Entregável | repositório de código com os algoritmos de controle, os arquivos de integração MQTT e os esquemáticos dos sistemas de sensoriamento |
| Artefatos de código | [`pipeline/`](../pipeline/) — em especial `controle.py`, `sensores.py`, `publicar.py` e `executar.py` |
| Artefatos de integração MQTT | contrato de dados e JSON Schema em [Arquitetura, seção 5](./arquitetura.md); payloads gerados em `data/` |
| Esquemáticos de sensoriamento | seção 4 deste documento |

**Limite desta entrega:** o repositório contém a especificação completa do controlador e um mock determinístico.
O controlador descrito nas seções 3, 5 e 6 é o alvo de implementação em TraCI; no mock, seu efeito é
representado por planos otimizados por janela de 15 min. Nenhum broker MQTT é instanciado. O que está
implementado de fato é o cálculo dos planos, a geração dos payloads e a publicação dos resultados.

## 2. Estrutura do código e ligação ao TraCI

### 2.1 Módulos de `pipeline/`

| Módulo | Responsibilidade | Entrada | Saída |
|--------|------------------|---------|-------|
| `cenario.py` | rede (9 nós e vias), perfil horário, janelas de 15 min, demanda por aproximação | constantes da especificação | estruturas de rede e demanda |
| `trafego.py` | grau de saturação, atraso (Webster), fila máxima, tempo de viagem e vazão por aproximação | demanda e plano semafórico | métricas por nó e janela |
| `controle.py` | planos As-Is e To-Be por nó e janela; regras de prioridade BRT; registro de ônibus priorizados | y = q/s por aproximação, ETA dos ônibus | ciclo, verdes por eixo, atuações, priorizações |
| `emissoes.py` | emissões por classe de veículo e poluente, energia dos elétricos | fluxo, velocidade, atraso, paradas | kg por poluente e kWh |
| `acustica.py` | L_Aeq por nó e janela, com soma energética ao ruído residual | fluxo horário, pesados, velocidade | L_eq em dB(A) |
| `calibracao.py` | estatística GEH por trecho e taxa de aprovação | contagens e volumes simulados | `calibracao_geh` |
| `sensores.py` | payloads de sensores do contrato (1 por minuto por nó, 17:30–18:30) | série do cenário To-Be | mensagens `…/sensors` e `…/metrics` |
| `publicar.py` | gravação dos JSON em `data/` e de `dashboard/dados.js` | todos os resultados | arquivos de dados |
| `executar.py` | orquestração e resumo de sanidade | — | execução completa |

### 2.2 Ligação do controlador ao TraCI

No sistema alvo, o controlador é um processo Python que detém a conexão TraCI com o SUMO. A ligação tem três
partes: inicialização, leitura do estado da via e atuação sobre os grupos semafóricos.

| Finalidade | Chamada TraCI (Python) |
|------------|------------------------|
| Abrir a conexão | `traci.start(["sumo", "-c", "quad.sumocfg"])` |
| Avançar a simulação | `traci.simulationStep()` |
| Inscrever arestas para leitura periódica | `traci.edge.subscribe(edge_id, [tc.LAST_STEP_VEHICLE_NUMBER, tc.LAST_STEP_HALTING_NUMBER, tc.LAST_STEP_MEAN_SPEED])` |
| Contagem de veículos sobre o laço | `traci.inductionloop.getLastStepVehicleNumber(loop_id)` |
| Ocupação do laço (estado `occupied`/`free`) | `traci.inductionloop.getLastStepOccupancy(loop_id)` |
| Veículos presentes na aproximação | `traci.edge.getLastStepVehicleNumber(edge_id)` |
| Veículos parados (fila) | `traci.edge.getLastStepHaltingNumber(edge_id)` |
| Velocidade média da aproximação | `traci.edge.getLastStepMeanSpeed(edge_id)` |
| Posição e via do veículo (ETA dos ônibus) | `traci.vehicle.getLanePosition(veh_id)`, `traci.vehicle.getRoadID(veh_id)`, `traci.vehicle.getSpeed(veh_id)` |
| Classe do veículo (ônibus) | `traci.vehicle.getTypeID(veh_id)` |
| Fase atual do semáforo | `traci.trafficlight.getPhase(tls_id)` |
| Estado dos grupos semafóricos | `traci.trafficlight.getRedYellowGreenState(tls_id)` |
| Fixar a fase | `traci.trafficlight.setPhase(tls_id, phase_index)` |
| Ajustar a duração da fase em curso | `traci.trafficlight.setPhaseDuration(tls_id, duration)` |
| Selecionar o programa controlado externamente | `traci.trafficlight.setProgram(tls_id, "0")` |
| Encerrar | `traci.close()` |

Regras de ligação:

1. O programa `0` do controlador (no `.tllogic` da rede) tem todas as durações em `-1` (fases sem duração
   própria): quem decide é o algoritmo, a cada passo.
2. As transições passam sempre pelas fases de amarelo e de limpeza da tabela de fases; `setPhase` nunca pula
   do verde de um eixo ao verde do eixo conflitante.
3. O tempo perdido de 12 s por ciclo do modelo As-Is corresponde a duas trocas com 3 s de amarelo e 3 s de
   limpeza cada uma (2 × (3 + 3) s).
4. O controlador é o **único cliente TraCI**, por meio da ponte `traci-bridge` (seção 5.4). O TraCI aceita um
   cliente por conexão; centralizar evita disputa entre a atuação e a coleta de métricas.
5. Leituras usadas em todos os passos são feitas por *subscription* (o SUMO envia os valores a cada passo), e
   não por consultas individuais, para reduzir a latência.

## 3. Algoritmo de controle

### 3.1 Plano As-Is × plano To-Be

| Aspecto | As-Is (tempo fixo) | To-Be (adaptativo + prioridade BRT) |
|---------|--------------------|-------------------------------------|
| Ciclo | 90 s, fixo | ótimo de Webster por janela, `C0 = (1,5·L + 5)/(1 − Σy)`, limitado a 60–120 s |
| Tempo perdido | 12 s por ciclo | 12 s por ciclo |
| Fases | 2 (eixo A / eixo B) | fases por grupo de aproximações, mais pedestres e ciclistas |
| Divisão do verde | split fixo por nó ao longo do dia (por exemplo, 48/30 s) | proporcional a `y = q/s`, com verde mínimo de 15 s |
| Decisão | relógio do plano | pressão por fase, decidida ao fim do verde mínimo |
| Ônibus | sem prioridade | peso de 3 equivalentes na fila; extensão de verde ou verde antecipado |
| Pedestres e ciclistas | tempo fixo embutido no ciclo | *pedestrian recall* e fase própria de ciclistas |
| Eixo A | eixo de maior demanda do nó | idem, com verde recalculado por janela |
| Eixo B | eixo transversal | idem |

### 3.2 Pseudocódigo detalhado

```text
# ---------- inicialização ----------
traci.start(config); para cada controlador tls: setProgram(tls, "0"); phase_index = 0
inscrever arestas e laços das aproximações; conectar ao broker Mosquitto
assinar: curitiba/quad/+/sensors/#, curitiba/quad/+/presence, curitiba/quad/+/brt

# ---------- estado por nó ----------
# fila[a]            veículos-equivalentes parados na aproximação a
# onibus_parados[a]  ônibus parados em a
# espera_ped[f], espera_cicl[f]   esperas acumuladas (pessoa·s) das faixas servidas pela fase f
# eta_onibus         ETA do próximo ônibus do corredor (s)
# fase_atual, verde_decorrido, gap_contador, onibus_priorizados_no_ciclo

# ---------- laço principal: a cada passo de simulação (dt = 1 s) ----------
enquanto traci.simulation.getMinExpectedNumber() > 0 ou tempo < fim:
    traci.simulationStep()
    para cada nó:
        # 1. Sensoriamento (MQTT)
        para cada aproximação a:
            veic[a]  = somar getLastStepHaltingNumber das arestas de a
            onibus[a] = contar veículos com getTypeID == "bus" parados em a
            fila[a]  = veic[a] + PESO_ONIBUS * onibus[a]
        ped, cicl = ler presence (contagem e espera)
        para cada fase f: espera_ped[f] += ped_servidos_por_f * dt
                          espera_cicl[f] += cicl_servidos_por_f * dt
        eta_onibus = ler brt (ETA do próximo ônibus, linha, atraso)

        # 2. Prioridade BRT (somente nós do corredor Kennedy)
        se nó pertence ao corredor
           e eta_onibus < ETA_BRT
           e fila da aproximação transversal em metros < LIM_FILA_TRANSVERSAL
           e identificador do ônibus não está em onibus_priorizados_no_ciclo:
              se fase_atual serve o corredor:
                  setPhaseDuration(tls, mínimo(verde_decorrido + EXT_BRT, VERDE_MAX))
              senão:
                  reduzir o tempo restante da fase transversal ao mínimo de travessia segura
                  (a transição segue pelo amarelo e pela limpeza)
              registrar o ônibus em onibus_priorizados_no_ciclo
              priorizacao_ativa = verdadeiro

        # 3. Modais ativos
        se o nó tem faixa sobre o Calçadão da XV: recall_pedestre = verdadeiro
           (a fase de pedestres é servida em todo ciclo, com ou sem detecção)
        se ciclistas aguardando: recall_ciclista = verdadeiro

        # 4. Max-pressure
        para cada fase f:
            pressao[f] = soma(fila[a] para a nas aproximações de f) + espera_ped[f] + espera_cicl[f]
        verde_min = VERDE_MIN            # VERDE_MIN_CICLISTA se a fase é de ciclistas
        se recall_pedestre: verde_min = máximo(verde_min, travessia_pedestre)   # fixa o mínimo de travessia

        se verde_decorrido >= verde_min e não priorizacao_ativa:
            melhor = fase de maior pressão, diferente da fase_atual
            se pressao[fase_atual] < pressao[melhor]:
                gap_contador += dt
            senão:
                gap_contador = 0
            se gap_contador >= GAP_OUT ou verde_decorrido >= VERDE_MAX:
                fase_atual = fase de maior pressão, alcançada pela sequência de transição (amarelo e limpeza)
                setPhase(tls, fase_atual); verde_decorrido = 0; gap_contador = 0
                zerar esperas acumuladas servidas; onibus_priorizados_no_ciclo = vazio se fechou o ciclo
        verde_decorrido += dt

        # 5. Publicação
        publicar em curitiba/quad/{id}/phase: fase_atual, tempo restante, priorizacao_ativa (QoS 1, retido)

    a cada 60 s: publicar metrics (fila, atraso, CO₂ instantâneo) e noise (L_eq de 1 min)
traci.close()
```

### 3.3 Parâmetros

| Parâmetro | Valor | Papel |
|-----------|-------|-------|
| `VERDE_MIN` | 15 s | verde mínimo antes de qualquer troca |
| `VERDE_MAX` | 60 s | teto do verde, inclusive o estendido por prioridade |
| `GAP_OUT` | 3 s | tempo consecutivo com pressão inferior à concorrente que dispara a troca |
| `ETA_BRT` | 20 s | ETA que dispara a prioridade |
| `EXT_BRT` | 10 s | extensão máxima de verde por prioridade |
| `LIM_FILA_TRANSVERSAL` | 80 m | fila da via transversal acima da qual a prioridade é inibida |
| `PESO_ONIBUS` | 3 | equivalentes por ônibus na fila |
| `VERDE_MIN_CICLISTA` | 10 s | verde mínimo da fase de ciclistas |
| Peso da espera acumulada | a calibrar | converte pessoa·s em equivalentes na pressão |

### 3.4 Representação no mock

No mock não há laço passo a passo. Para cada nó e janela de 15 min, `controle.py` calcula o plano To-Be
(ciclo de Webster e split proporcional a y) e aplica o efeito de prioridade BRT definido na especificação:
atraso de ônibus reduzido em 60 % nos nós do corredor e atraso dos carros na via transversal acrescido de 5 %
nesses nós, com registro do número de ônibus priorizados e da espera média de ônibus por sinal. Esses
percentuais são **hipóteses de modelagem**, não resultados medidos.

## 4. Sensoriamento

### 4.1 Tipos de sensor

| Sensor | Grandeza medida | Publicação |
|--------|-----------------|------------|
| Laço indutivo de presença (linha de parada) | veículo parado sobre a linha de retenção, por faixa | `…/sensors/{sensor_id}` (`state`, `vehicle_speed_kmh`) |
| Laço indutivo de contagem (a montante) | passagem e fila a 80 m da linha de parada | `…/sensors/{sensor_id}` (`vehicle_count`) |
| Câmera de contagem | contagem por faixa, classificação (leve, ônibus) | `…/sensors/{sensor_id}` |
| Câmera de presença | pedestres e ciclistas aguardando, com tempo de espera | `…/presence` |
| Sensor de ruído | L_eq de 1 minuto em dB(A) | `…/noise` |

### 4.2 Premissas de dimensionamento

- Duas faixas por aproximação nas vias estruturais do perímetro (Kennedy, Floriano Peixoto, Muricy /
  Martim Afonso, Mariano Torres, Mário Tourinho); uma faixa por aproximação nas vias locais (Emiliano
  Perneta) e na XV de Novembro (acesso restrito).
- Um laço de presença por faixa, terminando na linha de parada (2 m).
- Um laço de contagem por faixa, a 80 m a montante: a mesma distância do limite de fila transversal, de modo
  que o sensor sinaliza exatamente quando a inibição da prioridade deve entrar em ação.
- Uma câmera por nó para contagem e classificação; mais uma câmera nos nós com travessia sobre o Calçadão.
- Um sensor de ruído por nó, na borda da calçada, a 7,5 m da via (distância d do modelo acústico).
- Ônibus do corredor são detectados pela telemetria GPS da URBS (tópico `…/brt`); a câmera de contagem faz a
  classificação complementar.

### 4.3 Dimensionamento por interseção

| nó | Faixas por aproximação | Laços na parada | Laços a montante | Câmeras | Sensor de ruído | Laços no total |
|----|------------------------|-----------------|------------------|---------|-----------------|----------------|
| `floriano_mariano` | Floriano 2 × 2 + Mariano Torres 2 × 2 = 8 | 8 | 8 | 1 | 1 | 16 |
| `xv_floriano` | Floriano 2 × 2 + XV 1 × 2 = 6 | 6 | 6 | 2 | 1 | 12 |
| `floriano_kennedy` | Floriano 2 × 2 + Kennedy 2 × 2 = 8 | 8 | 8 | 1 | 1 | 16 |
| `kennedy_xv` | Kennedy 2 × 2 + XV 1 × 2 = 6 | 6 | 6 | 2 | 1 | 12 |
| `kennedy_muricy` | Kennedy 2 × 2 + Muricy 2 × 2 = 8 | 8 | 8 | 1 | 1 | 16 |
| `muricy_perneta` | Muricy 2 × 2 + Perneta 1 × 2 = 6 | 6 | 6 | 1 | 1 | 12 |
| `muricy_tourinho` | Muricy 2 × 2 + Tourinho 2 × 2 = 8 | 8 | 8 | 1 | 1 | 16 |
| `tourinho_mariano` | Tourinho 2 × 2 + Mariano Torres 2 × 2 = 8 | 8 | 8 | 1 | 1 | 16 |
| `xv_candido` | sem faixa veicular | 0 | 0 | 2 | 1 | 0 |
| **Total** | 58 | **58** | **58** | **12** | **9** | **116** |

A segunda câmera em `xv_floriano` e `kennedy_xv` cobre as travessias de pedestres e ciclistas do Calçadão; em
`xv_candido` as duas câmeras cobrem pedestres e ciclistas, únicos modais do nó.

**Divergência com o mock:** os payloads gerados por `sensores.py` usam 4 laços por nó (`sensor_indutivo_lane_{1..4}`),
conforme o contrato do manual. O dimensionamento acima é o do sistema alvo.

### 4.4 Esquemático de sensoriamento por interseção

```text
                       aproximação transversal (B)
                    ───────────────────────────────►
                              ▲  [C3] 80 m
                              │  [C4] linha de parada
   aproximação A  [L3] 80 m   │
   ───────────────►[L4]───────┼──── cruzamento ────►
                              │
   aproximação A  ◄───────────┼───[L1]──────────[L2] 80 m
                              │  linha de parada
                    ◄─────────┴───────────────────────
                              │  [C1] linha de parada
                              │  [C2] 80 m

   [L1..L4]  laços de presença (parada) e de contagem (80 m), 1 por faixa
   câmera de contagem no canto, cobrindo as quatro aproximações
   câmera de presença sobre as faixas de travessia (nós com Calçadão)
   sensor de ruído na borda da calçada, a 7,5 m da via
```

## 5. Rede de comunicação

### 5.1 Topologia

Broker **Eclipse Mosquitto** local (porta 1883, sem TLS por ser rede local de laboratório). Publicam no broker:
os nós de sensoriamento (Automação), a telemetria da URBS, o controlador e o analytics. Assinam: o
controlador, os atuadores, o analytics e o dashboard. O SUMO não fala MQTT: a ponte `traci-bridge` traduz
entre o TraCI e o broker.

### 5.2 Tópicos e QoS

| Tópico | Direção | Conteúdo | QoS | Retido | Periodicidade |
|--------|---------|----------|-----|--------|---------------|
| `curitiba/quad/{intersection_id}/sensors/{sensor_id}` | sensores → controlador | `state`, `vehicle_speed_kmh`, contagem | 0 | não | a cada mudança de estado e pulso a cada 5 s |
| `curitiba/quad/{intersection_id}/presence` | câmeras → controlador | pedestres e ciclistas aguardando (contagem, tempo de espera) | 0 | não | a cada 5 s |
| `curitiba/quad/{intersection_id}/brt` | telemetria URBS → controlador | ETA do próximo ônibus, linha, atraso | 0 | não | a cada 5 s |
| `curitiba/quad/{intersection_id}/phase` | controlador → simulador/atuadores | fase atual, tempo restante, priorização ativa | 1 | sim | a cada troca ou extensão |
| `curitiba/quad/{intersection_id}/noise` | sensor de ruído → analytics | L_eq de 1 minuto em dB(A) | 0 | não | 1 min |
| `curitiba/quad/{intersection_id}/metrics` | simulador → analytics | fila, atraso, emissões instantâneas | 0 | não | 1 min |
| `curitiba/quad/network/kpi` | analytics → dashboard | KPIs agregados por janela | 0 | sim | 15 min |

Regras: QoS 0 para métricas e telemetria (amostras renovadas; perda aceitável); QoS 1 para o comando de fase
(única mensagem que altera estado, idempotente); retenção apenas em `phase` e `network/kpi`. Justificativa
completa em [Arquitetura, seção 6](./arquitetura.md).

### 5.3 Contrato de dados

As mensagens de `…/sensors` e `…/metrics` seguem o payload da seção 5 do manual, com o JSON Schema em
[Arquitetura, seção 5](./arquitetura.md). Toda mensagem é validada contra o schema antes do consumo; uma
mensagem inválida é descartada e registrada, nunca interpretada parcialmente.

### 5.4 Ponte MQTT ↔ TraCI (`traci-bridge`)

A ponte é o único processo conectado ao SUMO e o único que assina os tópicos de sensor e publica o de fase.

| Responsabilidade | Entrada | Saída |
|------------------|---------|-------|
| Emular os sensores a partir do estado da via | *subscriptions* TraCI (halting number, mean speed, laços) | `…/sensors/{sensor_id}`, `…/presence` |
| Produzir métricas instantâneas | *subscriptions* TraCI + modelo de emissões | `…/metrics` |
| Entregar a telemetria dos ônibus | dados da URBS | `…/brt` |
| Executar a decisão do controlador | `…/phase` | `traci.trafficlight.setPhase`, `setPhaseDuration` |
| Alimentar o analytics | `…/metrics`, `…/noise` | séries por janela → `…/network/kpi` |

A ponte não contém lógica de controle: apenas traduz. No mock, suas funções são exercidas em lote por
`sensores.py` (emulação e publicação das mensagens) e por `controle.py` (decisão de fase por janela).

### 5.5 Diagrama da malha fechada

```mermaid
flowchart TB
    URBS["Telemetria URBS<br/>ETA, linha, atraso"]
    SUMO["SUMO<br/>simulação microscópica"]
    EMU["Emulador de sensores (traci-bridge)<br/>laços, câmeras, ruído"]
    BRO{{"Broker Mosquitto<br/>curitiba/quad/#"}}
    GC["Gerenciador semafórico<br/>max-pressure + BRT + modais ativos"]
    APP["Aplicador TraCI (traci-bridge)"]
    ANA["Analytics<br/>KPIs, emissões e ruído por janela"]
    DASH["dashboard/index.html"]
    SUMO -->|"subscriptions: veículos, filas, velocidade"| EMU
    EMU -->|"sensors, presence, noise — QoS 0"| BRO
    URBS -->|"brt — QoS 0"| BRO
    BRO -->|"sensors, presence, brt"| GC
    GC -->|"phase — QoS 1, retido"| BRO
    BRO -->|"phase"| APP
    APP -->|"setPhase, setPhaseDuration"| SUMO
    EMU -->|"metrics — QoS 0"| BRO
    BRO -->|"metrics, noise"| ANA
    ANA -->|"network/kpi — QoS 0, retido"| BRO
    BRO -->|"network/kpi"| DASH
```

## 6. Modais ativos

### 6.1 Pedestres no Calçadão da XV

| Aspecto | Solução |
|---------|---------|
| Onde | travessias do Calçadão sobre as vias estruturais: `floriano_mariano` (Praça Tiradentes), `xv_floriano`, `kennedy_xv` (Praça Rui Barbosa); `xv_candido` é interno ao calçadão |
| Faixas | uma faixa de travessia por ramo do cruzamento, alinhada ao eixo do Calçadão |
| Detecção | câmera de presença (tópico `…/presence`), com contagem e tempo de espera |
| *Pedestrian recall* | a fase de pedestres é servida em todo ciclo, mesmo sem detecção; quando há pedestres detectados, a espera acumulada soma-se à pressão da fase |
| Verde mínimo | o maior entre 15 s e o tempo de travessia da faixa à velocidade de projeto |
| KPI | espera média de pedestre (`espera_pedestre_s`) |

### 6.2 Ciclistas

| Aspecto | Solução |
|---------|---------|
| Onde | cruzamentos do Calçadão e `xv_candido` |
| Detecção | câmera de presença (tópico `…/presence`), com contagem e tempo de espera |
| Fase | fase própria de ciclistas, com verde mínimo de 10 s |
| Pressão | a espera acumulada dos ciclistas soma-se à pressão da fase |
| KPI | espera média de ciclista (`espera_ciclista_s`) |

### 6.3 Ônibus do corredor Kennedy

| Aspecto | Solução |
|---------|---------|
| Detecção | telemetria GPS da URBS (tópico `…/brt`): ETA, linha e atraso |
| Na fila | cada ônibus vale 3 veículos-equivalentes |
| Prioridade | ETA < 20 s: extensão de verde (até +10 s) ou verde antecipado; no máximo 1 priorização por ônibus por ciclo; inibida com fila transversal acima de 80 m |
| KPIs | `onibus_priorizados`, `espera_media_s`, `atraso_medio_onibus_s` |

## 7. Testes e critérios de aceite do controlador

| ID | Teste | Procedimento | Critério de aceite |
|----|-------|--------------|--------------------|
| T1 | Verde mínimo | demanda alta em todas as aproximações | nenhuma fase tem verde inferior a 15 s (10 s na fase de ciclistas) |
| T2 | Verde máximo | pressão da fase em curso sempre maior que a concorrente | nenhuma fase ultrapassa 60 s, inclusive com extensão BRT |
| T3 | *Gap-out* | retirar a demanda da fase em curso após o verde mínimo | a troca ocorre 3 s depois que a pressão concorrente passa a ser maior |
| T4 | Escolha por pressão | demanda assimétrica entre fases | a fase escolhida é a de maior pressão |
| T5 | Prioridade BRT por extensão | ônibus com ETA < 20 s na aproximação em verde | verde estendido em até 10 s; no máximo 1 priorização por ônibus por ciclo |
| T6 | Prioridade BRT por antecipação | ônibus com ETA < 20 s com a fase transversal em verde | a fase transversal cai ao mínimo de travessia e a fase do corredor antecipa |
| T7 | Inibição da prioridade | fila transversal acima de 80 m | nenhuma priorização ocorre |
| T8 | *Pedestrian recall* | nó do Calçadão sem detecção de pedestres | a fase de pedestres é servida em todo ciclo |
| T9 | Segurança das transições | qualquer sequência de decisões | toda troca passa por amarelo e limpeza; nenhum grupo conflitante em verde simultâneo |
| T10 | Determinismo | executar duas vezes com a mesma semente | saídas idênticas |
| T11 | Contrato de dados | validar todas as mensagens de `sensores.py` contra o JSON Schema | 100 % válidas; no mínimo 240 mensagens |
| T12 | Sanidade do To-Be | comparar To-Be e As-Is nos picos | atraso −20 a −30 %, fila −20 a −35 %, tempo de viagem −10 a −15 %, velocidade +8 a +15 % |

T12 é uma **faixa de plausibilidade** definida na especificação, para detectar erro de modelagem; não é uma
meta de desempenho nem um resultado medido. Os valores obtidos entram em [M4](./m4-operacao.md).

## 8. Interfaces com as outras especialidades

### 8.1 Elétrica e Automação (Wokwi / Node-RED)

| Item | Interface |
|------|-----------|
| Nó de sensoriamento no Wokwi | microcontrolador emulado; entradas digitais e analógicas emulam o laço (estado), a câmera (contagem) e o microfone (dB(A)); o firmware monta o payload da seção 5 e publica via MQTT |
| Fluxo no Node-RED | nós `mqtt out` apontados para o broker local (`localhost:1883`); função de formatação gera o payload; nos testes sem hardware, um nó `inject` faz o papel do sensor |
| Sentido das mensagens | Automação publica `sensors`, `presence`, `noise`; assina `phase` para acionar as réplicas semafóricas |
| Payload | contrato da seção 5 do manual, com JSON Schema em [Arquitetura](./arquitetura.md) |
| Cadência | `sensors` a cada mudança de estado e pulso de 5 s; `noise` a cada 1 min |
| Malha fechada | sensor → MQTT → controlador → `phase` → atuador → via (diagrama da seção 5.5) |

### 8.2 Mecânica (classes de emissão)

O controlador fornece, por aproximação e janela, o que o modelo de emissões precisa: fluxo por classe,
velocidade média, atraso e proporção de veículos que param. A Mecânica devolve as emissões por poluente.

| Classe | Participação | Combustível |
|--------|--------------|-------------|
| `carro_gasolina` | 0,40 | gasolina |
| `carro_flex` | 0,22 | flex |
| `moto` | 0,10 | gasolina |
| `van_diesel` | 0,10 | diesel |
| `caminhao_diesel` | 0,03 | diesel |
| `carro_hibrido` | 0,08 | híbrido |
| `carro_eletrico` | 0,02 | elétrico |
| `onibus_diesel` | 0,04 | diesel |
| `onibus_eletrico` | 0,01 | elétrico |

| Dado | Sentido | Meio |
|------|---------|------|
| Fluxo, velocidade, atraso, paradas por aproximação | Computação → Mecânica | `…/metrics`, `kpis.json` |
| Emissões instantâneas (CO₂ em g/s) | simulador → analytics | campo `instantaneous_metrics.co2_grams_per_second` |
| Emissões por poluente (kg) e energia (kWh) | Mecânica → Computação | `kpis.json` (chave `emissoes`) |
| L_eq por nó e janela | Mecânica → Computação | `…/noise`, `kpis.json` (chave `ruido`) |

No sistema alvo as emissões vêm das classes PHEMlight/HBEFA do SUMO (`--emission-output`); no mock, do modelo
cinemático simplificado de `emissoes.py`, com as classes da tabela acima.
