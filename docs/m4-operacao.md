# Fluxo Central — Marco 4 · Operar: comparação To-Be × As-Is, impacto ambiental e viabilidade

> **Aviso:** Dados sintéticos gerados por pipeline mock para fins acadêmicos; não são medições reais.

**Projeto:** Fluxo Central — CPS de mobilidade urbana para o Quadrilátero Central de Curitiba
**Instituição:** UTFPR — Ciências do Ambiente, semestre 2026/1
**Especialidade:** Engenharia de Computação (modelagem, simulação e dados)
**Fase CDIO:** 4 — Operar (Marco 4)
**Documentos irmãos:** [Arquitetura](./arquitetura.md) · [M1 · Diagnóstico](./m1-diagnostico.md) · [M2 · Cenário base](./m2-cenario-base.md) · [M3 · Controle e sensoriamento](./m3-controle-e-sensoriamento.md)
**Painel:** [dashboard/index.html](../dashboard/index.html)

## 1. Objetivo e entregável

O Marco 4 fecha o ciclo: executa o cenário To-Be sobre a linha de base do [M2](./m2-cenario-base.md), compara os dois
cenários nos KPIs de tráfego, no transporte público, nos modais ativos e nas variáveis ambientais, e discute a
viabilidade de levar a solução para Curitiba. Este documento é o relatório executivo final do ponto de vista da
especialidade de Computação.

| Item | Conteúdo |
|------|----------|
| Atividades do manual | execução do cenário To-Be; simulação integrada com redução de filas, atraso por veículo e velocidade média da rede; quantificação da redução de emissões e do ruído urbano |
| Entregável | relatório executivo final com a comparação As-Is × To-Be, análise de viabilidade para Curitiba e preparação para a defesa em banca |
| Este documento | resumo executivo, resultados de tráfego, transporte público e modais ativos, impacto ambiental, interpretação, viabilidade, perguntas de banca, traço com as rubricas |
| Artefatos de dados | `data/kpis.json`, `data/brt.json`, `data/controle.json`, `data/emissoes.json`, `data/ruido.json`, `data/marcos.json` |
| Artefatos de código | [`pipeline/`](../pipeline/) — `executar.py` roda os dois cenários e publica os arquivos |

**Limite desta entrega:** a comparação é feita entre dois cenários do mesmo modelo determinístico de filas e de
teoria de tráfego, com demanda idêntica nos dois. Toda redução percentual desta página mede o efeito do plano
semafórico **dentro desse modelo**. Os efeitos de prioridade BRT são hipóteses de modelagem (seção 3.2). Nenhum valor
vale como previsão do ganho que Curitiba teria com a implantação.

## 2. Resumo executivo

O To-Be substitui o plano de tempo fixo (ciclo de 90 s, split fixo) por um plano recalculado a cada janela de 15 min,
com ciclo ótimo de Webster e verde proporcional à razão `y = q/s` de cada eixo, mais prioridade para os ônibus do
corredor da Av. Pres. Kennedy e fases próprias para pedestres e ciclistas no nó do calçadão. Nos dois picos o atraso
médio cai de 26,55 para 19,35 s/veíc na manhã (−27,1 %) e de 24,56 para 17,73 s/veíc na tarde (−27,8 %); a fila máxima
varia −21,4 % e −26,7 %, o tempo de viagem −13,4 % e −13,2 % e a velocidade média +11,5 % e +11,8 %: as 8 variações
ficam dentro da faixa de plausibilidade definida na especificação. A vazão quase não muda (+0,22 % na manhã e +0,00 %
na tarde), porque a demanda é a mesma nos dois cenários; o ganho está no tempo perdido por veículo, não no número de
veículos atendidos. O maior ganho está em `xv_floriano`, onde o split fixo reservava verde à Rua XV de Novembro
(atraso −51,0 %). Em `floriano_kennedy`, o nó mais carregado, a fila máxima sobe 12,4 % na manhã: o ciclo ótimo de
Webster cresce de 90 s para até 114,72 s (alongando o tempo de vermelho nos dois eixos) e a prioridade BRT fica inibida em 7 das 10 janelas do pico. Para os
ônibus, o atraso médio no dia útil cai de 16,42 para 7,28 s (−55,7 %) e, no pico da manhã, de 19,40 para 14,07 s
(−27,5 %), com 1.264,06 ônibus priorizados. No dia útil, o CO₂ varia −5,5 % (43.721,5 para 41.305,4 kg), CO e NOx −6,8 %
e a energia dos elétricos +0,0 %. O L_eq médio dos nós varia de 69,06 para 68,20 dB(A) no pico da tarde (0,86 dB em
média por nó), e os 8 nós continuam acima do limite de 65 dB(A) da NBR 10151.

## 3. Cenário To-Be no mock

### 3.1 Plano por janela

Para cada nó veicular e cada janela de 15 min, `controle.py` calcula:

| Elemento | Regra | Observação |
|----------|-------|------------|
| Ciclo | `C0 = (1,5·L + 5) / (1 − Σy)`, com `L = 12 s` e `y = q/s` por aproximação | limitado a 60–120 s; `Σy` é a soma dos `y` do nó |
| Split | verde de cada eixo proporcional ao maior `y` do eixo | verde mínimo de 15 s por fase |
| Tempo perdido | 12 s por ciclo | igual ao As-Is |
| Ônibus | prioridade BRT nos nós do corredor Kennedy | seção 3.2 |
| Calçadão | `xv_candido` mantém o ciclo de 90 s com fases de pedestres e de ciclistas | seção 3.3 |

Plano do As-Is e plano do To-Be na janela de maior demanda (07:30 h). Fonte: [`controle.json`](../data/controle.json).

| nó | Ciclo As-Is (s) | Verde A / B As-Is (s) | Ciclo To-Be (s) | Verde A / B To-Be (s) | Participação do eixo A no verde |
|----|-----------------|-----------------------|-----------------|-----------------------|--------------------------------|
| `floriano_mariano` | 90 | 39 / 39 | 60,58 | 28,07 / 20,51 | 43,3 % → 46,3 % |
| `xv_floriano` | 90 | 39 / 39 | 60 | 33,00 / 15,00 | 43,3 % → 55,0 % |
| `floriano_kennedy` | 90 | 48 / 30 | 114,72 | 56,67 / 46,05 | 53,3 % → 49,4 % |
| `kennedy_xv` | 90 | 48 / 30 | 60 | 33,00 / 15,00 | 53,3 % → 55,0 % |
| `kennedy_muricy` | 90 | 48 / 30 | 89,98 | 46,21 / 31,77 | 53,3 % → 51,4 % |
| `muricy_perneta` | 90 | 48 / 30 | 60 | 31,06 / 16,94 | 53,3 % → 51,8 % |
| `muricy_tourinho` | 90 | 39 / 39 | 60 | 25,76 / 22,24 | 43,3 % → 42,9 % |
| `tourinho_mariano` | 90 | 48 / 30 | 60 | 24,00 / 24,00 | 53,3 % → 40,0 % |
| `xv_candido` | 90 | 30 / 15 | 90 | 40 / 20 | — |

No pico, 5 dos 8 nós veiculares operam com o ciclo mínimo de 60 s, um fica logo acima (`floriano_mariano`, 60,58 s),
um fica próximo de 90 s (`kennedy_muricy`, 89,98 s) e 1 fica acima de 90 s (`floriano_kennedy`, 114,72 s). O ciclo
curto aparece onde a soma `Σy` é baixa: a Rua XV de Novembro e a Rua Emiliano Perneta têm demanda pequena e o ciclo de
90 s do As-Is alongava o vermelho das aproximações carregadas sem necessidade. Em `floriano_kennedy` os dois eixos têm
demanda alta, `Σy` se aproxima de 1 e o ciclo ótimo cresce; o split passa a ser quase equilibrado (participação do
eixo A de 53,3 % para 49,4 %).

### 3.2 Prioridade BRT

A regra é a do [M3, seção 3](./m3-controle-e-sensoriamento.md): com um ônibus do corredor a menos de 20 s do nó, o
verde do corredor é estendido ou antecipado, com no máximo uma priorização por ônibus por ciclo, e a prioridade é
**inibida quando a fila da via transversal passa de 80 m**. No mock, o efeito é aplicado por nó e janela
(`trafego.py`, função `_prioridade_brt`):

- prioridade ativa: atraso dos ônibus do corredor reduzido em 60 %, atraso dos carros da via transversal acrescido de
  5 %; o número de ônibus priorizados é a contagem de ônibus por sentido na janela que chegam no vermelho;
- prioridade inibida: nenhum efeito é aplicado e nenhum ônibus é contado como priorizado.

Os percentuais de 60 % e 5 % são hipóteses da especificação, não resultados medidos.

### 3.3 Modais ativos

No nó `xv_candido`, o To-Be mantém o ciclo de 90 s e realoca o verde do seguinte modo
([M3, seção 6](./m3-controle-e-sensoriamento.md)):

| Fase | As-Is (s) | To-Be (s) | Vermelho As-Is / To-Be (s) |
|------|-----------|-----------|----------------------------|
| Pedestres (Calçadão da XV) | 30 | 40 | 60 / 50 |
| Ciclistas | 15 | 20 | 75 / 70 |
| Rua Cândido Lopes | 33 | 18 | — |

No To-Be o verde de ciclistas fica em 20 s, o dobro do mínimo de 10 s previsto no
[M3](./m3-controle-e-sensoriamento.md). A espera é `r² / (2C)`, com chegada uniforme no ciclo. A série do nó dá:

| Indicador | As-Is | To-Be | Variação |
|-----------|-------|-------|----------|
| Espera do pedestre (s) | 20,00 | 13,89 | −30,6 % |
| Espera do ciclista (s) | 31,25 | 27,22 | −12,9 % |

### 3.4 O que o mock não representa

| Item no projeto | No mock |
|-----------------|---------|
| Controlador max-pressure decidido a cada fim de verde mínimo | nos KPIs, plano de Webster por janela; o max-pressure roda segundo a segundo só na comparação de controladores ([Arquitetura, seção 7.6](./arquitetura.md)), com fila por nó |
| Extensão ou antecipação de verde por ônibus detectado | redução fixa de 60 % no atraso dos ônibus quando a prioridade está ativa |
| Fila medida pelos laços | fila calculada pela fórmula de fila máxima da janela |
| *Pedestrian recall* e detecção de ciclistas | verdes fixos maiores para pedestres e ciclistas |
| Transbordo de demanda entre janelas e propagação de fila entre trechos | cada janela é independente |

Por isso os resultados seguintes comparam **políticas de repartição de verde**, e não duas implementações de
controlador em competição.

## 4. Resultados de tráfego

### 4.1 Rede por pico

Médias ponderadas pelo fluxo sobre as janelas de cada pico. Fonte: [`kpis.json`](../data/kpis.json) (chave `picos`).

| KPI | Manhã As-Is | Manhã To-Be | Variação | Tarde As-Is | Tarde To-Be | Variação |
|----|-------------|-------------|----------|-------------|-------------|----------|
| Tempo de viagem (s) | 53,55 | 46,35 | −13,4 % | 51,56 | 44,73 | −13,2 % |
| Fila máxima (m) | 92,01 | 72,32 | −21,4 % | 85,00 | 62,28 | −26,7 % |
| Atraso médio (s/veíc) | 26,55 | 19,35 | −27,1 % | 24,56 | 17,73 | −27,8 % |
| Velocidade média (km/h) | 21,40 | 23,86 | +11,5 % | 21,93 | 24,51 | +11,8 % |
| Vazão da rede (veíc/h) | 29.438 | 29.502 | +0,2 % | 28.194 | 28.194 | +0,0 % |
| Proporção de veículos que param (—) | 0,86 | 0,87 | +1,2 % | 0,84 | 0,86 | +2,4 % |

### 4.2 Por nó no pico da manhã

| nó | Atraso As-Is (s/veíc) | Atraso To-Be (s/veíc) | Variação | Fila As-Is (m) | Fila To-Be (m) | Variação | Tempo de viagem (s) | Variação | Velocidade (km/h) | Variação | x |
|----|-----------------------|-----------------------|----------|----------------|----------------|----------|---------------------|----------|-------------------|----------|---|
| `floriano_mariano` | 23,31 | 17,98 | −22,8 % | 93,29 | 59,09 | −36,7 % | 50,31 → 44,98 | −10,6 % | 21,55 → 24,12 | +11,9 % | 0,752 → 0,704 |
| `xv_floriano` | 24,25 | 11,88 | −51,0 % | 93,29 | 49,39 | −47,1 % | 51,25 → 38,88 | −24,1 % | 21,19 → 28,00 | +32,2 % | 0,752 → 0,594 |
| `floriano_kennedy` | 45,50 | 29,91 | −34,3 % | 109,75 | 123,36 | +12,4 % | 72,50 → 56,91 | −21,5 % | 17,87 → 19,29 | +8,0 % | 0,939 → 0,845 |
| `kennedy_xv` | 20,05 | 13,76 | −31,4 % | 106,85 | 68,69 | −35,7 % | 47,05 → 40,76 | −13,4 % | 23,01 → 26,53 | +15,3 % | 0,752 → 0,732 |
| `kennedy_muricy` | 26,62 | 24,38 | −8,4 % | 106,85 | 98,14 | −8,2 % | 53,62 → 51,38 | −4,2 % | 20,70 → 21,28 | +2,8 % | 0,829 → 0,807 |
| `muricy_perneta` | 17,04 | 13,26 | −22,2 % | 60,39 | 41,62 | −31,1 % | 44,04 → 40,26 | −8,6 % | 24,77 → 27,16 | +9,6 % | 0,519 → 0,533 |
| `muricy_tourinho` | 21,34 | 16,85 | −21,0 % | 73,33 | 49,24 | −32,9 % | 48,34 → 43,85 | −9,3 % | 22,36 → 24,66 | +10,3 % | 0,636 → 0,645 |
| `tourinho_mariano` | 22,00 | 16,10 | −26,8 % | 70,75 | 42,45 | −40,0 % | 49,00 → 43,10 | −12,0 % | 22,71 → 25,07 | +10,4 % | 0,714 → 0,594 |

### 4.3 Por nó no pico da tarde

| nó | Atraso As-Is (s/veíc) | Atraso To-Be (s/veíc) | Variação | Fila As-Is (m) | Fila To-Be (m) | Variação | Tempo de viagem (s) | Variação | Velocidade (km/h) | Variação | x |
|----|-----------------------|-----------------------|----------|----------------|----------------|----------|---------------------|----------|-------------------|----------|---|
| `floriano_mariano` | 22,30 | 17,09 | −23,4 % | 86,32 | 54,61 | −36,7 % | 49,30 → 44,09 | −10,6 % | 21,95 → 24,59 | +12,0 % | 0,715 → 0,671 |
| `xv_floriano` | 23,02 | 11,49 | −50,1 % | 86,32 | 45,70 | −47,1 % | 50,02 → 38,49 | −23,0 % | 21,66 → 28,29 | +30,6 % | 0,715 → 0,564 |
| `floriano_kennedy` | 39,47 | 25,47 | −35,5 % | 101,56 | 96,96 | −4,5 % | 66,47 → 52,47 | −21,1 % | 18,81 → 20,70 | +10,0 % | 0,927 → 0,822 |
| `kennedy_xv` | 18,90 | 12,93 | −31,6 % | 97,80 | 62,87 | −35,7 % | 45,90 → 39,93 | −13,0 % | 23,57 → 27,08 | +14,9 % | 0,715 → 0,695 |
| `kennedy_muricy` | 24,38 | 21,74 | −10,8 % | 97,80 | 80,86 | −17,3 % | 51,38 → 48,74 | −5,1 % | 21,45 → 22,30 | +4,0 % | 0,789 → 0,785 |
| `muricy_perneta` | 16,66 | 12,88 | −22,7 % | 56,21 | 38,73 | −31,1 % | 43,66 → 39,88 | −8,6 % | 24,99 → 27,40 | +9,6 % | 0,493 → 0,508 |
| `muricy_tourinho` | 20,75 | 16,24 | −21,7 % | 68,26 | 45,83 | −32,9 % | 47,75 → 43,24 | −9,4 % | 22,63 → 25,00 | +10,5 % | 0,606 → 0,612 |
| `tourinho_mariano` | 21,27 | 15,63 | −26,5 % | 66,10 | 39,66 | −40,0 % | 48,27 → 42,63 | −11,7 % | 22,99 → 25,34 | +10,2 % | 0,680 → 0,567 |

### 4.4 Leitura

- **Atraso:** cai nos 8 de 8 nós nos dois picos. A maior redução da manhã é a de `xv_floriano` (−51,0 %) e a menor, a
  de `kennedy_muricy` (−8,4 %); na tarde, `xv_floriano` (−50,1 %) e `kennedy_muricy` (−10,8 %).
- **Fila:** cai em 7 de 8 nós na manhã e em 8 de 8 na tarde. A exceção da manhã é `floriano_kennedy` (109,75 → 123,36
  m, +12,4 %).
- **Grau de saturação:** diminui em 6 de 8 nós; sobe um pouco em `muricy_perneta` (0,519 → 0,533) e `muricy_tourinho`
  (0,636 → 0,645), nós de demanda baixa em que o ciclo encurtou para 60 s.
- **Proporção de veículos que param** sobe de 0,86 para 0,87 na manhã e de 0,84 para 0,86 na tarde: com ciclo mais
  curto há mais trocas de fase por hora, e cada troca para quem está na aproximação em vermelho. É o efeito colateral
  do ciclo mínimo de 60 s e entra no modelo de emissões pela parada (seção 6.1).
- Ao longo do dia, o To-Be tem atraso menor em 64 das 64 janelas e fila menor em 64 das 64.

**Por que a vazão quase não muda.** A vazão do modelo é `min(q, c · g/C)`: ela só difere da demanda quando a
capacidade da aproximação é menor que o fluxo demandado. Às 07:30 h, a rede demanda 32.752 veíc/h; o As-Is atende
32.572 veíc/h e o To-Be, 32.752 veíc/h, 180 veíc/h a mais (+0,55 %). Só uma aproximação era limitada por capacidade: a
Av. Mal. Floriano Peixoto em `floriano_kennedy`, que passa a atender 1.290 veíc/h de 1.290,25 demandados, contra 1.200 veíc/h
no As-Is. No dia útil, a vazão das duas versões é a mesma em 58 janelas, nunca é menor no To-Be (0 janelas) e é maior
em 6, no máximo +0,55 % (às 07:30 h). O ganho do To-Be está no tempo que cada veículo perde no sinal, não no número de
veículos atendidos.

### 4.5 Faixa de plausibilidade

O teste T12 do [M3](./m3-controle-e-sensoriamento.md) compara as variações com faixas definidas antes da execução,
para detectar erro de modelagem. Fonte: `kpis.json` (chave `sanity`).

| KPI | Faixa | Pico da manhã | Pico da tarde |
|-----|-------|---------------|---------------|
| Atraso médio | −30 % a −20 % | −27,1 % (dentro) | −27,8 % (dentro) |
| Fila máxima | −35 % a −20 % | −21,4 % (dentro) | −26,7 % (dentro) |
| Tempo de viagem | −15 % a −10 % | −13,4 % (dentro) | −13,2 % (dentro) |
| Velocidade média | +8 % a +15 % | +11,5 % (dentro) | +11,8 % (dentro) |

Resultado: 8 de 8 variações dentro da faixa. A faixa é um teste de sanidade, não uma meta de desempenho.

## 5. Transporte público e modais ativos

### 5.1 Corredor BRT por pico

Média simples das janelas de cada pico, sobre os três nós do corredor. Fonte: [`brt.json`](../data/brt.json) (64 janelas
por cenário, 128 registros).

| Janela | Espera do ônibus As-Is (s) | Espera To-Be (s) | Variação | Atraso do ônibus As-Is (s) | Atraso To-Be (s) | Variação | Ônibus priorizados As-Is | Ônibus priorizados To-Be | Janelas |
|--------|----------------------------|------------------|----------|----------------------------|------------------|----------|--------------------------|--------------------------|---------|
| Pico da manhã (06:30–09:00) | 9,80 | 6,35 | −35,2 % | 19,40 | 14,07 | −27,5 % | 0,00 | 185,13 | 10 |
| Pico da tarde (17:00–19:00) | 9,80 | 4,62 | −52,9 % | 18,25 | 9,62 | −47,3 % | 0,00 | 198,15 | 8 |

No dia útil: espera média do ônibus de 9,80 para 3,86 s (−60,6 %) e atraso médio de 16,42 para 7,28 s (−55,7 %). O
As-Is não tem prioridade, logo o número de ônibus priorizados é 0,00 nos dois picos.

**Número de ônibus priorizados no dia.** `brt.json` soma 1.264,06 (valores arredondados por janela) e a
soma por nó de `controle.json` dá 1.264,13 (`floriano_kennedy` 396,85, `kennedy_xv` 420,75, `kennedy_muricy` 446,53).
A diferença de 0,07 é arredondamento: sem arredondar, a soma é 1.264,13. O mesmo ocorre no pico da tarde (198,15 pela
soma das janelas e 198,16 pelo valor não arredondado de `kpis.json`).

### 5.2 Corredor BRT por nó

| nó | Pico | Janelas com prioridade ativa | Fila transversal no To-Be (m) | Atraso do ônibus As-Is → To-Be (s) | Variação | Espera do ônibus As-Is → To-Be (s) | Ônibus priorizados no pico |
|----|-----|------------------------------|-------------------------------|------------------------------------|----------|------------------------------------|----------------------------|
| `floriano_kennedy` | Pico da manhã | 3/10 | 48,8–143,9 | 19,40 → 23,21 | +19,7 % | 9,80 → 10,38 | 33,19 |
| `kennedy_xv` | Pico da manhã | 10/10 | 14,2–20,9 | 19,40 → 5,09 | −73,8 % | 9,80 → 2,43 | 90,00 |
| `kennedy_muricy` | Pico da manhã | 6/10 | 41,3–95,0 | 19,40 → 13,89 | −28,4 % | 9,80 → 6,26 | 61,94 |
| `floriano_kennedy` | Pico da tarde | 4/8 | 51,4–103,8 | 18,25 → 16,85 | −7,7 % | 9,80 → 7,91 | 43,82 |
| `kennedy_xv` | Pico da tarde | 8/8 | 14,8–19,3 | 18,25 → 4,77 | −73,9 % | 9,80 → 2,43 | 72,00 |
| `kennedy_muricy` | Pico da tarde | 8/8 | 43,4–73,0 | 18,25 → 7,25 | −60,3 % | 9,80 → 3,53 | 82,33 |

A espera e o atraso do ônibus As-Is são iguais nos três nós (19,40 s de atraso na média do pico da manhã) porque o
corredor tem a mesma demanda e o mesmo split 48/30 nos três nós do As-Is.

### 5.3 Efeito da inibição por fila transversal

Estado da prioridade no To-Be, por janela e por nó. Fonte: `kpis.json` (chave `nos_picos`).

| Horário | `floriano_kennedy`: fila transversal (m) | Estado | `kennedy_xv`: fila transversal (m) | Estado | `kennedy_muricy`: fila transversal (m) | Estado |
|---------|------------------------------------------|--------|-----------------------------------|--------|-----------------------------------------|--------|
| 06:30 h | 62,6 | ativa | 16,5 | ativa | 49,1 | ativa |
| 06:45 h | 93,0 | inibida | 18,8 | ativa | 66,6 | ativa |
| 07:00 h | 123,6 | inibida | 20,2 | ativa | 84,2 | inibida |
| 07:15 h | 140,1 | inibida | 20,8 | ativa | 93,1 | inibida |
| 07:30 h | 143,9 | inibida | 20,9 | ativa | 95,0 | inibida |
| 07:45 h | 133,1 | inibida | 20,6 | ativa | 89,4 | inibida |
| 08:00 h | 111,1 | inibida | 19,7 | ativa | 77,2 | ativa |
| 08:15 h | 85,5 | inibida | 18,3 | ativa | 62,0 | ativa |
| 08:30 h | 62,6 | ativa | 16,5 | ativa | 49,1 | ativa |
| 08:45 h | 48,8 | ativa | 14,2 | ativa | 41,3 | ativa |
| 17:00 h | 79,9 | ativa | 17,9 | ativa | 58,5 | ativa |
| 17:15 h | 89,2 | inibida | 18,5 | ativa | 64,3 | ativa |
| 17:30 h | 100,0 | inibida | 19,1 | ativa | 70,8 | ativa |
| 17:45 h | 103,8 | inibida | 19,3 | ativa | 73,0 | ativa |
| 18:00 h | 90,1 | inibida | 18,6 | ativa | 64,8 | ativa |
| 18:15 h | 72,2 | ativa | 17,3 | ativa | 53,6 | ativa |
| 18:30 h | 58,6 | ativa | 16,1 | ativa | 47,7 | ativa |
| 18:45 h | 51,4 | ativa | 14,8 | ativa | 43,4 | ativa |

| nó | Pico | Janelas inibidas | Horários inibidos | Fila transversal no pico (m) | Atraso do ônibus com prioridade ativa / inibida (s) |
|----|-----|------------------|-------------------|------------------------------|-----------------------------------------------------|
| `floriano_kennedy` | manhã | 7 | 06:45 h, 07:00 h, 07:15 h, 07:30 h, 07:45 h, 08:00 h, 08:15 h | 48,8–143,9 | 7,35 / 30,01 |
| `floriano_kennedy` | tarde | 4 | 17:15 h, 17:30 h, 17:45 h, 18:00 h | 51,4–103,8 | 7,96 / 25,73 |
| `kennedy_xv` | manhã | 0 | nenhuma | 14,2–20,9 | 5,09 / — |
| `kennedy_xv` | tarde | 0 | nenhuma | 14,8–19,3 | 4,77 / — |
| `kennedy_muricy` | manhã | 4 | 07:00 h, 07:15 h, 07:30 h, 07:45 h | 41,3–95,0 | 7,08 / 24,12 |
| `kennedy_muricy` | tarde | 0 | nenhuma | 43,4–73,0 | 7,25 / — |

Leitura:

- **`kennedy_xv`** tem a via transversal de demanda baixa (Rua XV de Novembro, fila de 14,2 a 20,9 m): a prioridade
  fica ativa em todas as janelas dos dois picos e o atraso do ônibus cai 73,8 % na manhã.
- **`kennedy_muricy`** fica inibida nas 4 janelas centrais do pico da manhã (07:00 h, 07:15 h, 07:30 h, 07:45 h),
  quando a fila da Alameda Dr. Muricy chega a 95,0 m, e fica ativa o pico da tarde inteiro.
- **`floriano_kennedy`** é o caso difícil. A Av. Mal. Floriano Peixoto tem demanda alta (1.300 veíc/h por sentido na
  hora-pico); embora seu verde suba no plano de Webster (de 30 s para 46,05 s às 07:30 h), o ciclo cresce de 90 s para 114,72 s, alongando o tempo de vermelho (60 s → 68,7 s) e fazendo a fila transversal passar de 80 m em 7 das 10 janelas da
  manhã. Com a prioridade inibida, o atraso do ônibus nesse nó sobe de 19,40 para 23,21 s (+19,7 %) na média do pico.
  Na janela das 07:30 h, a espera do ônibus vai de 9,80 para 14,69 s (+49,9 %) em `controle.json`.

O que acontece às 07:30 h em `floriano_kennedy`:

| Aproximação | Indicador | As-Is | To-Be |
|-------------|-----------|-------|-------|
| Av. Pres. Kennedy (eixo A) | Atraso | 22,02 s | 34,72 s |
| Av. Pres. Kennedy (eixo A) | Fila | 124,3 m | 171,8 m |
| Av. Pres. Kennedy (eixo A) | x | 0,830 | 0,890 |
| Av. Mal. Floriano Peixoto (eixo B) | Atraso | 96,69 s | 42,42 s |
| Av. Mal. Floriano Peixoto (eixo B) | Fila | 125,7 m | 143,9 m |
| Av. Mal. Floriano Peixoto (eixo B) | x | 0,980 | 0,890 |

O plano de Webster tira capacidade do eixo mais carregado (Kennedy, `x` de 0,830 para 0,890) e devolve ao eixo
saturado (Floriano, `x` de 0,980 para 0,890). O atraso médio do nó cai porque a média é ponderada pelo fluxo e a
aproximação Floriano ganha mais do que a Kennedy perde; o corredor de ônibus, porém, está no eixo que perde. Em
`kennedy_muricy` o mesmo mecanismo aparece mais leve: a espera do ônibus às 07:30 h vai de 9,80 para 10,65 s (+8,7 %).

**Consequência para o projeto:** a regra de inibição protege a via transversal e, nesse nó, deixa de proteger o
ônibus. Um controlador real precisaria de uma regra intermediária entre "prioridade plena" e "nenhuma prioridade" (por
exemplo, só antecipação, sem extensão de verde, ou inibição apenas acima de fila mais longa).

## 6. Impacto ambiental

### 6.1 Emissões e energia

Totais por janela, em kg (kWh para energia). Fonte: [`emissoes.json`](../data/emissoes.json). Modelo e fatores de
emissão no [M2, seção 4](./m2-cenario-base.md).

| Poluente | Manhã As-Is | Manhã To-Be | Variação | Tarde As-Is | Tarde To-Be | Variação | Dia As-Is | Dia To-Be | Variação |
|----------|-------------|-------------|----------|-------------|-------------|----------|-----------|-----------|----------|
| CO₂ (kg) | 8.793,2 | 8.247,5 | −6,2 % | 6.590,6 | 6.168,4 | −6,4 % | 43.721,5 | 41.305,4 | −5,5 % |
| CO (kg) | 110,7 | 102,6 | −7,3 % | 83,2 | 76,9 | −7,6 % | 557,0 | 519,2 | −6,8 % |
| NOx (kg) | 17,0 | 15,7 | −7,3 % | 12,8 | 11,8 | −7,6 % | 85,4 | 79,6 | −6,8 % |
| PM2.5 (kg) | 0,47 | 0,44 | −6,4 % | 0,35 | 0,33 | −5,7 % | 2,37 | 2,21 | −6,8 % |
| PM10 (kg) | 0,60 | 0,56 | −6,7 % | 0,45 | 0,42 | −6,7 % | 3,03 | 2,83 | −6,6 % |
| Energia dos veículos elétricos (kWh) | 353,26 | 354,02 | +0,2 % | 270,66 | 270,67 | +0,0 % | 1.867,36 | 1.868,13 | +0,0 % |
| Distância rodada (veículo-km) | 22.078,8 | 22.126,5 | +0,2 % | 16.916,2 | 16.916,6 | +0,0 % | 116.710,1 | 116.758,1 | +0,0 % |

- **CO₂:** varia −6,2 % no pico da manhã (545,7 kg), −6,4 % no pico da tarde (422,2 kg) e −5,5 % no dia útil (2.416,1
  kg). O modelo tem três termos: o fator de velocidade `(30/v)^0,6` cai porque a velocidade sobe; o tempo parado cai
  porque o atraso cai; o termo de paradas sobe um pouco, porque a proporção de veículos que param aumenta (seção 4.4).
  Os dois primeiros predominam.
- **CO e NOx:** variam −7,3 % e −7,3 % no pico da manhã e −6,8 % e −6,8 % no dia. No modelo esses poluentes só reagem
  à velocidade média (os termos de parada e de tempo parado são só em CO₂), por isso caem menos que o atraso.
- **Material particulado:** PM2.5 de 2,37 para 2,21 kg e PM10 de 3,03 para 2,83 kg no dia útil (−6,6 %).
- **Energia dos veículos elétricos e distância rodada:** sem variação (+0,0 %). A energia depende só de `kWh/km` e da
  distância rodada, que é praticamente a mesma nos dois cenários; a diferença no dia (116.710,1 → 116.758,1
  veículo-km) vem das janelas em que o To-Be atende veículos que o As-Is deixava retidos por capacidade (seção 4.4).

### 6.2 Ruído

L_eq por nó e por pico, em dB(A). Fonte: [`ruido.json`](../data/ruido.json). Modelo no
[M2, seção 5](./m2-cenario-base.md).

| id | Nó | Manhã As-Is | Manhã To-Be | Variação | Tarde As-Is | Tarde To-Be | Variação | Excesso sobre o limite no pior pico do To-Be (dB) |
|----|----|-------------|-------------|----------|-------------|-------------|----------|--------------------------------------------------|
| `floriano_mariano` | Av. Mal. Floriano Peixoto × Rua Mariano Torres (Praça Tiradentes) | 69,72 | 69,08 | −0,64 | 69,43 | 68,77 | −0,66 | 4,08 |
| `xv_floriano` | Rua XV de Novembro (calçadão) × Av. Mal. Floriano Peixoto | 68,20 | 66,53 | −1,67 | 67,90 | 66,29 | −1,61 | 1,53 |
| `floriano_kennedy` | Av. Mal. Floriano Peixoto × Av. Pres. Kennedy (Praça Zacarias) | 72,77 | 71,37 | −1,40 | 72,16 | 70,79 | −1,37 | 6,37 |
| `kennedy_xv` | Av. Pres. Kennedy × Rua XV de Novembro (Praça Rui Barbosa) | 68,45 | 67,54 | −0,91 | 68,13 | 67,23 | −0,90 | 2,54 |
| `kennedy_muricy` | Av. Pres. Kennedy × Alameda Dr. Muricy | 70,84 | 70,58 | −0,26 | 70,43 | 70,10 | −0,33 | 5,58 |
| `muricy_perneta` | Alameda Dr. Muricy × Rua Emiliano Perneta | 67,10 | 66,53 | −0,57 | 66,88 | 66,30 | −0,58 | 1,53 |
| `muricy_tourinho` | Alameda Dr. Muricy / Martim Afonso × Av. Mário Tourinho | 69,12 | 68,54 | −0,58 | 68,87 | 68,27 | −0,60 | 3,54 |
| `tourinho_mariano` | Av. Mário Tourinho × Rua Mariano Torres | 68,95 | 68,13 | −0,82 | 68,69 | 67,88 | −0,81 | 3,13 |

| Indicador | As-Is | To-Be |
|-----------|-------|-------|
| Média dos nós, pico da manhã (dB(A)) | 69,39 | 68,54 |
| Média dos nós, pico da tarde (dB(A)) | 69,06 | 68,20 |
| Nós acima de 65 dB(A) | 8 de 8 | 8 de 8 |

A redução média por nó, nos dois picos, é de 0,86 dB(A). No pico da manhã a variação vai de −1,67 dB (`xv_floriano`) a
−0,26 dB (`kennedy_muricy`); no pico da tarde, de −1,61 a −0,33 dB.

### 6.3 Leitura honesta dos números ambientais

- **As reduções de CO₂, CO, NOx e PM são relativas e dependentes dos fatores.** Os fatores de emissão são ilustrativos
  ([M2, seção 4.1](./m2-cenario-base.md)); os percentuais dizem como o modelo reage ao plano semafórico, não quantos
  quilogramas Curitiba deixaria de emitir.
- **A redução de ruído é pequena e vem de um só termo.** No modelo, o ruído é dominado pelo termo de fluxo
  `10·log10(Q_h)`, que quase não muda porque a vazão quase não muda. O ganho vem do termo de atraso `10·log10(1 +
  d_atraso/4)`, que cai porque o atraso cai; o termo de velocidade `5·log10(V_h)` atua em sentido contrário, porque a
  velocidade sobe. Em `xv_floriano`, no pico da manhã, o termo de atraso vale −2,50 dB, o de velocidade +0,61 dB e a
  variação total é de −1,67 dB, com a pequena diferença devida ao termo de fluxo. Os 0,86 dB(A) médios ficam abaixo da
  variação que começa a ser perceptível em medição de campo, em geral cerca de 3 dB. O resultado deve ser lido como
  **ganho marginal**: o plano adaptativo melhora pouco o conforto acústico e não substitui medidas de redução de
  fluxo, de participação de pesados ou de pavimento.
- **O limite da NBR 10151 não é atendido em nenhum nó.** Os 8 nós veiculares ficam acima de 65 dB(A) nos dois
  cenários, com excesso de 1,29 a 6,37 dB no To-Be (ante 1,88 a 7,77 dB no As-Is). O ruído residual de 58 dB(A) é
  premissa do modelo; sem medição de campo não é possível dizer se os valores absolutos correspondem ao Quadrilátero
  Central.

### 6.4 Cenário extra: To-Be + ônibus elétricos

A seção 6.3 mostra que o plano semafórico sozinho reduz pouco as emissões (−5,5 % de CO₂) e o ruído (menos de
1 dB) e não tira nenhum nó de cima do limite da NBR 10151. O cenário extra testa a medida seguinte: **manter o
tráfego e a sinalização do To-Be e trocar todos os ônibus a diesel por ônibus elétricos a bateria**. Fonte:
`emissoes.json` (`cenarios.to_be_eletrico` e `eletrificacao`) e `ruido.json` (`leq_dba.to_be_eletrico`).

| Indicador (dia útil) | As-Is | To-Be | To-Be + elétricos | Elétricos vs As-Is |
|----------------------|-------|-------|-------------------|--------------------|
| CO₂ no escapamento (kg) | 43.721 | 41.305 | 32.162 | −26,4 % |
| CO₂ total, com a geração elétrica (kg) | 43.796 | 41.380 | 32.480 | −25,8 % |
| NOx (kg) | 85,4 | 79,6 | 38,1 | −55,5 % |
| PM2,5 (kg) | 2,37 | 2,21 | 1,43 | −39,6 % |
| Energia elétrica (kWh) | 1.867 | 1.868 | 7.940 | +6.073 kWh |
| L_eq médio dos nós, pico da tarde (dB(A)) | 69,1 | 68,2 | 67,1 | −1,9 dB |
| Nós acima de 65 dB(A), pico da tarde | 8 de 8 | 8 de 8 | 8 de 8 | — |

Hipóteses: a participação de ônibus na frota não muda; o CO₂ indireto usa um fator médio de 0,04 kg/kWh para a
matriz elétrica brasileira (ordem de grandeza, majoritariamente renovável); no modelo de ruído os ônibus
convertidos deixam de contar como pesados. Não inclui fabricação de baterias, custo de frota nem de recarga.

**Leitura.** Os ônibus a diesel são 4 % dos veículos, mas respondem pela maior parte do NOx e por cerca de um
quinto do CO₂; eletrificá-los corta quase quatro vezes mais CO₂ do que o semáforo (−9.143 kg contra −2.416 kg por dia). A
eletrificação tira mais 1,1 dB do ruído, além dos 0,9 dB do semáforo, mas o limite de 65 dB(A) continua estourado em todos os nós: o ruído no Quadrilátero é
dominado pelo volume de carros, e a medida que falta é reduzir fluxo (prioridade ao transporte coletivo e aos
modais ativos), não só trocar a tecnologia dos veículos. A conclusão do projeto passa a ser: **o semáforo
inteligente resolve tráfego; para o ambiente, ele precisa vir junto com a eletrificação da frota e com redução do
volume de carros.**

## 7. Interpretação e trade-offs

| Achado | Causa no modelo | Implicação |
|--------|-----------------|------------|
| Atraso, fila e tempo de viagem caem em quase todos os nós | o split passa a seguir a demanda de cada janela, em vez de um valor fixo | o ganho principal vem de dar verde a quem precisa, não da prioridade de ônibus |
| O maior ganho está em `xv_floriano` (−51,0 % de atraso) | o split 39/39 do As-Is tratava a Rua XV de Novembro como igual à Av. Mal. Floriano Peixoto | onde o split fixo é mais desigual à demanda, o ganho é maior |
| O menor ganho está em `kennedy_muricy` (−8,4 %) | dois eixos de demanda alta e prioridade inibida em 4 janelas | nós equilibrados têm pouca margem para redistribuir verde |
| A fila sobe 12,4 % em `floriano_kennedy` na manhã | o ciclo ótimo de Webster cresce (até 114,72 s), alongando o vermelho nos dois eixos | o KPI fila máxima não melhora em todo nó; a média da rede melhora |
| O atraso do ônibus sobe 19,7 % em `floriano_kennedy` na manhã | prioridade inibida por fila transversal acima de 80 m em 7 janelas | a regra de inibição precisa ser revista para nós com via transversal carregada |
| A vazão não muda | mesma demanda nos dois cenários e só uma aproximação limitada por capacidade | o benefício é tempo por veículo, não capacidade adicional |
| A proporção de paradas sobe | ciclos mais curtos, mais trocas de fase por hora | efeito contrário às emissões, parcialmente compensado pelo atraso menor |
| Energia dos elétricos não muda | depende só da distância rodada | o plano semafórico não altera o consumo dos elétricos neste modelo |

Em resumo, o To-Be melhora os indicadores médios da rede e tem efeito desigual por nó: os nós com split fixo mal
ajustado à demanda ganham muito, os nós equilibrados ganham pouco, e o nó mais carregado troca atraso médio por fila
máxima maior e pior serviço de ônibus no pico da manhã.

## 8. Viabilidade para Curitiba

| Frente | O que existe hoje no mock | O que a cidade exige | Risco |
|--------|---------------------------|---------------------|-------|
| Contagens de tráfego | VPD ilustrativos e calibração com desvios impostos ([M2, seção 3.3](./m2-cenario-base.md)) | contagens do IPPUC e campanhas de campo por aproximação, faixa e período | sem contagens reais, o split calculado não corresponde à demanda |
| Rede e simulação | modelo de filas por aproximação, trecho de 300 m | rede no SUMO construída a partir dos shapefiles do IPPUC, com comprimentos reais e rotas | filas entre interseções vizinhas não são representadas |
| Sensores | 300 payloads sintéticos de 5 nós, 4 laços por nó, 17:30 h às 18:30 h | laços indutivos ou radares por faixa, câmeras para pedestres e ciclistas, medidores de L_eq | manter calibração e disponibilidade dos equipamentos em 8 interseções |
| Controlador | plano de Webster por janela em Python | controlador de rua compatível (por exemplo, com centro de gerenciamento da URBS), laço de passo de 1 s | interface entre o algoritmo e o equipamento de campo ([M3, seção 2.2](./m3-controle-e-sensoriamento.md)) |
| Integração com a URBS | 7 tópicos MQTT definidos no contrato ([Arquitetura, seção 6](./arquitetura.md)) | telemetria real dos ônibus (posição e ETA), centro de controle, segurança da rede | o ETA dos ônibus é a entrada mais sensível da prioridade BRT |
| Ruído | modelo semi-empírico com residual de 58 dB(A) | medições de L_eq diurno e noturno nos nós de referência | o limite da NBR 10151 continua ultrapassado no To-Be |
| Escala | 9 nós, 16 h de dia útil, 64 janelas | dezenas de interseções correlacionadas ao longo do corredor | coordenação entre sinais e onda verde não estão no modelo |

Pontos que favorecem a viabilidade: o algoritmo usa dados que a cidade já tem ou pode instalar (laço por faixa, GPS
dos ônibus), a comunicação por MQTT é leve e o plano de Webster é um padrão de mercado em controladores. Pontos que
desfavorecem: a prioridade BRT depende de telemetria confiável, a regra de inibição por fila transversal precisa ser
calibrada por nó e o ganho ambiental em ruído é marginal.

## 9. Perguntas prováveis da banca

| # | Pergunta | Resposta |
|---|----------|----------|
| 1 | O modelo As-Is foi validado? | Pela estatística GEH em 16 trechos: 14 aprovados (87,5 %), acima do mínimo de 85 %. Os desvios são impostos pelo mock para demonstrar o critério ([M2, seção 3.3](./m2-cenario-base.md)); a validação com contagens reais é trabalho futuro. |
| 2 | Quanto o To-Be melhora o tráfego? | Atraso médio −27,1 % no pico da manhã e −27,8 % no da tarde; fila máxima −21,4 % e −26,7 %; tempo de viagem −13,4 % e −13,2 %; velocidade média +11,5 % e +11,8 %. |
| 3 | Por que a vazão praticamente não muda? | Porque a demanda é a mesma nos dois cenários e a vazão é `min(q, c·g/C)`; só a Av. Mal. Floriano Peixoto em `floriano_kennedy` era limitada por capacidade. Às 07:30 h o To-Be atende mais 180 veíc/h (+0,55 %). |
| 4 | Qual nó melhora mais e qual menos? | Mais: `xv_floriano`, atraso de 24,25 para 11,88 s/veíc (−51,0 %) na manhã. Menos: `kennedy_muricy`, de 26,62 para 24,38 s/veíc (−8,4 %). |
| 5 | A prioridade de ônibus funciona em todos os nós? | Não. Em `kennedy_xv` fica ativa em todas as janelas (10/10 na manhã) e o atraso do ônibus varia −73,8 %. Em `floriano_kennedy` é inibida em 7 das 10 janelas da manhã pela fila transversal acima de 80 m, e o atraso do ônibus varia +19,7 %. |
| 6 | Qual é a redução de emissões? | CO₂ −5,5 % no dia útil (43.721,5 para 41.305,4 kg), −6,2 % no pico da manhã; CO −6,8 % e NOx −6,8 %; PM10 −6,6 %. Os fatores de emissão são ilustrativos. |
| 7 | Qual é a redução de ruído e ela é perceptível? | −0,86 dB(A) em média por nó (média dos nós no pico da tarde de 69,06 para 68,20 dB(A)). Está abaixo de cerca de 3 dB, variação em geral apontada como limiar de perceptibilidade; é um ganho marginal e nenhum nó passa a atender os 65 dB(A) da NBR 10151. |
| 8 | Qual é o efeito para pedestres e ciclistas? | No nó do calçadão, a espera do pedestre cai de 20,00 para 13,89 s (−30,6 %) e a do ciclista, de 31,25 para 27,22 s (−12,9 %), com o verde da Rua Cândido Lopes reduzido de 33 para 18 s. |
| 9 | Os dados são reais? | Não. São gerados por um pipeline determinístico com semente 42, a partir de VPD e fatores ilustrativos. A contribuição é o método: contrato de dados, cálculo rastreável e critérios declarados. |
| 10 | O que falta para implantar em Curitiba? | Contagens do IPPUC por aproximação, rede no SUMO, telemetria da URBS com ETA dos ônibus, controlador compatível, sensores e medidores de ruído em campo e um piloto em um nó do corredor antes de estender. |

## 10. Conclusões e trabalhos futuros

**Conclusões**

1. Dentro do modelo, o plano adaptativo reduz o atraso médio em 27,1 % e 27,8 % e a fila máxima em 21,4 % e 26,7 % nos
   picos, com 8 de 8 variações dentro da faixa de plausibilidade. O ganho decorre de o split seguir a demanda da
   janela; a prioridade de ônibus contribui de forma desigual.

2. O efeito é desigual por nó. O nó mais carregado, `floriano_kennedy`, tem fila máxima 12,4 % maior e atraso de
   ônibus 19,7 % maior no pico da manhã, por causa da inibição da prioridade e do rebalanceamento do verde.

3. A prioridade BRT reduz o atraso médio dos ônibus no dia de 16,42 para 7,28 s, com a maior parte do efeito em
   `kennedy_xv` (atraso do ônibus 73,8 % menor no pico da manhã). A regra de inibição por fila transversal mostrou ser
   o ponto que precisa de ajuste por nó.

4. O impacto ambiental estimado é de 5,5 % em CO₂ e 6,8 % em CO e NOx no dia útil, e de 0,86 dB(A) em ruído. Os
   valores são relativos ao modelo e dependentes de fatores ilustrativos; o ruído continua acima do limite normativo
   em todos os nós.

5. O método é rastreável: cada número desta página vem de um arquivo em `data/`, gerado por `executar.py` com semente
   fixa e reproduzível com um comando.

**Trabalhos futuros**

| Prioridade | Trabalho | Resultado esperado |
|------------|----------|--------------------|
| Alta | Substituir os VPD ilustrativos por contagens do IPPUC e de campo | calibração GEH real |
| Alta | Construir a rede no SUMO e levar o max-pressure (já simulado por nó em `max_pressure.py`) para o TraCI | validação do controlador com filas e propagação entre interseções |
| Alta | Avaliar a eletrificação dos ônibus com dados de operação da URBS | dimensionar frota, recarga e custo do cenário da seção 6.4 |
| Alta | Rever a regra de inibição da prioridade BRT | menos inibições em `floriano_kennedy` sem degradar a via transversal |
| Média | Ingerir a telemetria real dos ônibus da URBS | ETA real como entrada da prioridade |
| Média | Medir L_eq e ruído residual nos nós de referência | calibrar o modelo acústico |
| Média | Estender os fatores de transiente a CO, NOx e PM | resposta mais real dos poluentes ao plano |
| Baixa | Coordenar sinais ao longo do corredor (onda verde) | ganho adicional em tempo de viagem |

## 11. Traço com as rubricas do manual

| Critério (peso) | Pergunta de avaliação | Como este documento atende | Evidência |
|-----------------|-----------------------|----------------------------|-----------|
| 1. Rigor técnico e calibração (30 %) | O modelo As-Is foi validado estatisticamente com o índice GEH? | A calibração é do [M2](./m2-cenario-base.md); aqui ela é a linha de base da comparação e sua limitação é declarada | `calibracao_geh.json`; pergunta 1 |
| 1. Rigor técnico e calibração (30 %) | As premissas físicas correspondem a dados consolidados? | Premissas declaradas no M2; os fatores são ilustrativos e os limites ambientais estão na seção 6.3 | `emissoes.json`, `ruido.json` |
| 2. Qualidade da solução (30 %) | Os algoritmos de controle gerenciam o fluxo dinamicamente? | O To-Be recalcula ciclo e split por janela; o max-pressure com prioridade BRT é executado segundo a segundo e comparado ao tempo fixo e ao Webster ([Arquitetura, seção 7.6](./arquitetura.md)) | seções 3 e 4; `controle.json`; `controle_simulado.json` |
| 2. Qualidade da solução (30 %) | A arquitetura IoT/MQTT está estruturada corretamente? | Contrato de dados e tópicos na [Arquitetura](./arquitetura.md) e no M3 | `controle.json` → `topicos_mqtt` |
| 2. Qualidade da solução (30 %) | Há integração e prioridade para transporte público e mobilidade ativa? | Resultado da prioridade BRT por nó e das esperas de pedestres e ciclistas, incluindo o caso em que a prioridade é inibida | seção 5; `brt.json` |
| 3. Análise de impacto ambiental (20 %) | As provas de redução de CO₂, poeiras e ruído são sólidas? | Reduções quantificadas por pico e por dia, com as dependências do modelo e a leitura honesta do ruído | seção 6; `emissoes.json`, `ruido.json` |
| 4. Colaboração e processo (20 %) | Clareza da documentação e qualidade da defesa | Documentos em Markdown com números rastreáveis a `data/`; seção 9 com perguntas prováveis | pasta `docs/` |
| 4. Colaboração e processo (20 %) | Histórico de commits consistente | fora do escopo desta entrega | — |

Evidências do Marco 4 registradas em [`marcos.json`](../data/marcos.json) (arquivos gerados em
2026-11-28T15:09:20-03:00, semente 42):

| Evidência | Valor |
|-----------|-------|
| Atraso médio no pico da manhã, To-Be em relação ao As-Is (%) | −27,1 |
| Fila máxima no pico da manhã, To-Be em relação ao As-Is (%) | −21,4 |
| Tempo de viagem no pico da manhã, To-Be em relação ao As-Is (%) | −13,4 |
| Velocidade média no pico da tarde, To-Be em relação ao As-Is (%) | +11,8 |
| CO₂ do dia útil, To-Be em relação ao As-Is (%) | −5,5 |
| L_eq médio dos nós no pico da tarde, To-Be (dB(A)) | 68,2 |

**Nota de honestidade:** todas as evidências numéricas provêm do pipeline mock. Atendem às rubricas pela
**estrutura do método** (cálculo, critério e rastreabilidade), não pela validade dos valores.
