# Fluxo Central — Marco 2 · Desenhar: cenário base As-Is calibrado e memorial de cálculo ambiental

> **Aviso:** Dados sintéticos gerados por pipeline mock para fins acadêmicos; não são medições reais.

**Projeto:** Fluxo Central — CPS de mobilidade urbana para o Quadrilátero Central de Curitiba
**Instituição:** UTFPR — Ciências do Ambiente, semestre 2026/1
**Especialidade:** Engenharia de Computação (modelagem, simulação e dados)
**Fase CDIO:** 2 — Desenhar (Marco 2)
**Documentos irmãos:** [Arquitetura](./arquitetura.md) · [M1 · Diagnóstico](./m1-diagnostico.md) · [M3 · Controle e sensoriamento](./m3-controle-e-sensoriamento.md) · [M4 · Operação](./m4-operacao.md)
**Painel:** [dashboard/index.html](../dashboard/index.html)

## 1. Objetivo e entregável

O Marco 2 constrói o cenário de referência (As-Is) com que o To-Be será comparado no [M4](./m4-operacao.md).
São três atividades: montar o modelo As-Is, calibrá-lo pela estatística GEH e calcular a pegada de carbono, os
poluentes e o ruído do cenário de referência nas janelas de pico.

| Item | Conteúdo |
|------|----------|
| Atividades do manual | construção e calibração do modelo As-Is; calibração por estatística GEH (válida se pelo menos 85 % das vias monitoradas apresentarem GEH < 5); cálculo da pegada de carbono e dos poluentes totais nas janelas de pico |
| Entregável | arquivos do cenário base calibrado no SUMO e memorial de cálculo ambiental do cenário de referência |
| Este documento | premissas do modelo, calibração GEH, memorial ambiental de referência, ruído e KPIs do As-Is |
| Artefatos de dados | `data/contagens_vpd.csv`, `data/calibracao_geh.json`, `data/emissoes.json`, `data/ruido.json`, `data/kpis.json` |
| Artefatos de código | [`pipeline/`](../pipeline/) — em especial `trafego.py`, `calibracao.py`, `emissoes.py` e `acustica.py` |

**Limite desta entrega:** o entregável do manual pede o cenário calibrado no SUMO. Neste repositório o SUMO é
substituído por um modelo determinístico de filas e de teoria de tráfego (`trafego.py`), e as contagens usadas na
calibração são ilustrativas. O documento fixa o **método** — premissas declaradas, fórmulas, critério de aceitação
e rastreabilidade de cada número até `data/`. Os valores não valem como medição do Quadrilátero Central.

## 2. Premissas do modelo As-Is

### 2.1 Rede e demanda

A rede tem 9 nós: 8 interseções veiculares e o nó do calçadão (`xv_candido`), que só tem pedestres e ciclistas.
Cada interseção veicular tem dois eixos semafóricos, A e B, com uma aproximação por sentido em cada eixo. O eixo A
é o de maior demanda do nó. As coordenadas são esquemáticas (escala de 0 a 100, x para leste, y para norte).

| id | Nome | (x, y) | Eixo A | Eixo B | Corredor BRT |
|----|------|--------|--------|--------|--------------|
| `floriano_mariano` | Av. Mal. Floriano Peixoto × Rua Mariano Torres (Praça Tiradentes) | (8, 30) | Av. Mal. Floriano Peixoto | Rua Mariano Torres | não |
| `xv_floriano` | Rua XV de Novembro (calçadão) × Av. Mal. Floriano Peixoto | (17, 63) | Av. Mal. Floriano Peixoto | Rua XV de Novembro (calçadão, acesso restrito) | não |
| `floriano_kennedy` | Av. Mal. Floriano Peixoto × Av. Pres. Kennedy (Praça Zacarias) | (25, 92) | Av. Pres. Kennedy | Av. Mal. Floriano Peixoto | sim |
| `kennedy_xv` | Av. Pres. Kennedy × Rua XV de Novembro (Praça Rui Barbosa) | (88, 76) | Av. Pres. Kennedy | Rua XV de Novembro (calçadão, acesso restrito) | sim |
| `kennedy_muricy` | Av. Pres. Kennedy × Alameda Dr. Muricy | (95, 62) | Av. Pres. Kennedy | Alameda Dr. Muricy / Martim Afonso | sim |
| `muricy_perneta` | Alameda Dr. Muricy × Rua Emiliano Perneta | (72, 35) | Alameda Dr. Muricy / Martim Afonso | Rua Emiliano Perneta (via local) | não |
| `muricy_tourinho` | Alameda Dr. Muricy / Martim Afonso × Av. Mário Tourinho | (78, 8) | Alameda Dr. Muricy / Martim Afonso | Av. Mário Tourinho | não |
| `tourinho_mariano` | Av. Mário Tourinho × Rua Mariano Torres | (18, 10) | Av. Mário Tourinho | Rua Mariano Torres | não |
| `xv_candido` | Rua XV de Novembro × Rua Cândido Lopes (calçadão — só pedestres/ciclistas) | (50, 50) | — (só pedestres e ciclistas) | — | não |

A demanda de cada via é um volume médio diário (VPD) bidirecional de dia útil. O fluxo da hora-pico por sentido
vem de `q_hpico = VPD × 0,5 × k`, com repartição equilibrada entre sentidos e **k = 0,10**:

| Via | VPD bidirecional (dia útil) | Faixas por sentido | Fluxo da hora-pico por sentido (veíc/h) | Nós por onde passa |
|-----|------------------------------|--------------------|-----------------------------------------|--------------------|
| Av. Pres. Kennedy | 32.000 | 2 | 1.600 | Praça Zacarias → Praça Rui Barbosa → Kennedy × Muricy |
| Av. Mal. Floriano Peixoto | 26.000 | 2 | 1.300 | Praça Tiradentes → XV × Floriano → Praça Zacarias |
| Alameda Dr. Muricy / Martim Afonso | 22.000 | 2 | 1.100 | Kennedy × Muricy → Muricy × Perneta → Muricy × Tourinho |
| Rua Mariano Torres | 19.000 | 2 | 950 | Praça Tiradentes → Tourinho × Mariano Torres |
| Av. Mário Tourinho | 19.000 | 2 | 950 | Tourinho × Mariano Torres → Muricy × Tourinho |
| Rua XV de Novembro (calçadão, acesso restrito) | 4.000 | 1 | 200 | Praça Tiradentes → XV × Cândido Lopes → Praça Rui Barbosa |
| Rua Emiliano Perneta (via local) | 6.000 | 1 | 300 | Muricy × Perneta |

O fluxo de uma aproximação numa janela é `q = q_hpico × fração do perfil horário`. O VPD da Rua Emiliano Perneta
(6.000) é o de uma via local e é premissa do cenário do pipeline (`cenario.py`).

### 2.2 Perfil horário e discretização

O dia útil é discretizado em 64 janelas de 15 min, das 06:00 às 22:00. A demanda é constante dentro de cada
janela e igual à fração do perfil no ponto médio da janela, com interpolação linear entre os pontos de controle.

| Horário | Fração do volume da hora-pico |
|---------|-------------------------------|
| 06:00 | 0,45 |
| 06:30 | 0,75 |
| 07:00 | 0,95 |
| 07:30 | 1,00 |
| 08:00 | 0,97 |
| 08:30 | 0,85 |
| 09:00 | 0,65 |
| 12:00 | 0,70 |
| 17:00 | 0,85 |
| 17:45 | 0,93 |
| 18:00 | 0,92 |
| 19:00 | 0,70 |
| 21:00 | 0,50 |
| 22:00 | 0,40 |

Picos: manhã das 06:30 às 09:00 (10 janelas) e tarde das 17:00 às 19:00 (8 janelas). Ônibus do corredor da
Av. Pres. Kennedy: 40 ônibus/h/sentido nos picos e 25 fora deles.

### 2.3 Planos de tempo fixo

O As-Is opera com plano de tempo fixo: ciclo de 90 s, 12 s de tempo perdido por ciclo (duas trocas com 3 s de
amarelo e 3 s de limpeza cada uma), duas fases (eixo A / eixo B) e split fixo ao longo do dia. O verde útil é de
78 s por ciclo. Os splits são de [`controle.json`](../data/controle.json) (chave `plano_asis`).

| nó | Fase A | Fase B | Ciclo (s) | Verde A (s) | Verde B (s) | λ_A | λ_B | Vermelho A / B (s) |
|----|--------|--------|-----------|-------------|-------------|-----|-----|--------------------|
| `floriano_mariano` | Av. Mal. Floriano Peixoto | Rua Mariano Torres | 90 | 39 | 39 | 0,433 | 0,433 | 51 / 51 |
| `xv_floriano` | Av. Mal. Floriano Peixoto | Rua XV de Novembro (calçadão, acesso restrito) | 90 | 39 | 39 | 0,433 | 0,433 | 51 / 51 |
| `floriano_kennedy` | Av. Pres. Kennedy | Av. Mal. Floriano Peixoto | 90 | 48 | 30 | 0,533 | 0,333 | 42 / 60 |
| `kennedy_xv` | Av. Pres. Kennedy | Rua XV de Novembro (calçadão, acesso restrito) | 90 | 48 | 30 | 0,533 | 0,333 | 42 / 60 |
| `kennedy_muricy` | Av. Pres. Kennedy | Alameda Dr. Muricy / Martim Afonso | 90 | 48 | 30 | 0,533 | 0,333 | 42 / 60 |
| `muricy_perneta` | Alameda Dr. Muricy / Martim Afonso | Rua Emiliano Perneta (via local) | 90 | 48 | 30 | 0,533 | 0,333 | 42 / 60 |
| `muricy_tourinho` | Alameda Dr. Muricy / Martim Afonso | Av. Mário Tourinho | 90 | 39 | 39 | 0,433 | 0,433 | 51 / 51 |
| `tourinho_mariano` | Av. Mário Tourinho | Rua Mariano Torres | 90 | 48 | 30 | 0,533 | 0,333 | 42 / 60 |
| `xv_candido` | pedestres (Calçadão da XV) | ciclistas | 90 | 30 | 15 | 0,333 | 0,167 | 33 (Rua Cândido Lopes) |

λ = g/C é a razão de verde do eixo. O split 48/30 privilégia o eixo A em cinco nós; o split igualitário 39/39
permanece em `floriano_mariano`, `xv_floriano` e `muricy_tourinho`. No nó `xv_candido`, a última coluna é o
verde da fase veicular da Rua Cândido Lopes.

### 2.4 Fórmulas

| Grandeza | Fórmula | Unidade | Observação |
|----------|---------|---------|------------|
| Capacidade da aproximação | `c = s · faixas`, com `s = 1.800 veíc/h/faixa` | veíc/h | fluxo de saturação por faixa |
| Grau de saturação | `x = q / (c · g/C)`, limitado a 0,98 no cálculo | — | acima de 0,98 o atraso é calculado com x = 0,98 |
| Atraso médio por veículo (Webster) | `d = C(1−λ)² / (2(1−λx)) + x² / (2q(1−x))` | s/veíc | `q` em veíc/s; 1º termo = atraso uniforme, 2º = atraso aleatório |
| Fila máxima por faixa | `fila = 7,5 · q_faixa · r / (1 − q_faixa/s)` | m | `q_faixa = q / faixas` em veíc/s; `r = C − g`; 7,5 m por veículo |
| Tempo de viagem no trecho | `t = 300 m / v_livre + d`, com `v_livre = 40 km/h` (27 s) | s | trecho de 300 m por aproximação |
| Velocidade média | `v = 300 m / t` | km/h | decorrente do tempo de viagem |
| Vazão | `vazão = min(q, c · g/C)` | veíc/h | acima da capacidade, o excedente não transborda para a janela seguinte |
| Proporção de paradas | `P_parada = 1 − (1 − x) · λ` | — | entrada do modelo de emissões (seção 4.2) |

Agregação dos KPIs:

- **Por nó e janela:** atraso, tempo de viagem e velocidade são médias das aproximações ponderadas pelo fluxo
  demandado (ônibus entram pelo atraso de ônibus); fila do nó é a maior fila entre as aproximações; vazão do nó é
  a soma das vazões.
- **Rede e janela:** média dos nós ponderada pelo fluxo; vazão da rede é a soma das vazões.
- **Pico:** agregado das janelas do pico pelo mesmo critério (vazão em média horária).
- `xv_candido` não tem fila veicular; seus KPIs são as esperas de pedestre e de ciclista, calculadas como
  `r² / (2C)` para chegada uniforme no ciclo.

## 3. Calibração por GEH

### 3.1 Fórmula e critério

A estatística GEH compara o volume simulado `M` com a contagem `C` de cada trecho monitorado:

```text
GEH = sqrt( 2 · (M − C)² / (M + C) )
```

A prática de validação de modelos de tráfego considera o trecho **aprovado quando `GEH < 5`** e o
modelo **calibrado quando pelo menos 85 % dos trechos monitorados são aprovados** (critério do
manual do projeto). Foram monitorados 16 trechos: aproximações de 4 vias em 7 nós.

### 3.2 Resultado por trecho

Volumes da hora-pico, em veículos por hora. Fonte: [`calibracao_geh.json`](../data/calibracao_geh.json) e
[`contagens_vpd.csv`](../data/contagens_vpd.csv).

| # | Trecho | Via | Sentido | Nó | Contagem C (veíc/h) | Simulado M (veíc/h) | Desvio | GEH | Status |
|---|--------|-----|---------|----|---------------------|---------------------|--------|-----|--------|
| 1 | `floriano_kennedy_A_1` | Av. Pres. Kennedy | Praça Zacarias → Alameda Dr. Muricy | Praça Zacarias | 1.600 | 1.688 | +5,5 % | 2,17 | aprovado |
| 2 | `floriano_kennedy_A_2` | Av. Pres. Kennedy | Alameda Dr. Muricy → Praça Zacarias | Praça Zacarias | 1.600 | 1.435 | −10,3 % | 4,24 | aprovado |
| 3 | `kennedy_xv_A_1` | Av. Pres. Kennedy | Praça Zacarias → Alameda Dr. Muricy | Praça Rui Barbosa | 1.600 | 1.840 | +15,0 % | 5,79 | **reprovado** |
| 4 | `kennedy_xv_A_2` | Av. Pres. Kennedy | Alameda Dr. Muricy → Praça Zacarias | Praça Rui Barbosa | 1.600 | 1.614 | +0,9 % | 0,35 | aprovado |
| 5 | `kennedy_muricy_A_1` | Av. Pres. Kennedy | Praça Zacarias → Alameda Dr. Muricy | Kennedy × Muricy | 1.600 | 1.549 | −3,2 % | 1,29 | aprovado |
| 6 | `kennedy_muricy_A_2` | Av. Pres. Kennedy | Alameda Dr. Muricy → Praça Zacarias | Kennedy × Muricy | 1.600 | 1.758 | +9,9 % | 3,86 | aprovado |
| 7 | `floriano_mariano_A_1` | Av. Mal. Floriano Peixoto | Praça Tiradentes → Praça Zacarias | Praça Tiradentes | 1.300 | 1.279 | −1,6 % | 0,58 | aprovado |
| 8 | `floriano_mariano_A_2` | Av. Mal. Floriano Peixoto | Praça Zacarias → Praça Tiradentes | Praça Tiradentes | 1.300 | 1.084 | −16,6 % | 6,26 | **reprovado** |
| 9 | `xv_floriano_A_1` | Av. Mal. Floriano Peixoto | Praça Tiradentes → Praça Zacarias | XV × Floriano | 1.300 | 1.349 | +3,8 % | 1,35 | aprovado |
| 10 | `xv_floriano_A_2` | Av. Mal. Floriano Peixoto | Praça Zacarias → Praça Tiradentes | XV × Floriano | 1.300 | 1.277 | −1,8 % | 0,64 | aprovado |
| 11 | `floriano_kennedy_B_1` | Av. Mal. Floriano Peixoto | Praça Tiradentes → Praça Zacarias | Praça Zacarias | 1.300 | 1.278 | −1,7 % | 0,61 | aprovado |
| 12 | `floriano_kennedy_B_2` | Av. Mal. Floriano Peixoto | Praça Zacarias → Praça Tiradentes | Praça Zacarias | 1.300 | 1.331 | +2,4 % | 0,85 | aprovado |
| 13 | `muricy_perneta_A_1` | Alameda Dr. Muricy / Martim Afonso | Av. Pres. Kennedy → Av. Mário Tourinho | Muricy × Perneta | 1.100 | 1.056 | −4,0 % | 1,34 | aprovado |
| 14 | `muricy_perneta_A_2` | Alameda Dr. Muricy / Martim Afonso | Av. Mário Tourinho → Av. Pres. Kennedy | Muricy × Perneta | 1.100 | 1.019 | −7,4 % | 2,49 | aprovado |
| 15 | `tourinho_mariano_B_1` | Rua Mariano Torres | Praça Tiradentes → Av. Mário Tourinho | Tourinho × Mariano Torres | 950 | 1.002 | +5,5 % | 1,66 | aprovado |
| 16 | `tourinho_mariano_B_2` | Rua Mariano Torres | Av. Mário Tourinho → Praça Tiradentes | Tourinho × Mariano Torres | 950 | 920 | −3,2 % | 0,98 | aprovado |

| Item | Valor |
|-------|-------|
| Trechos monitorados | 16 |
| Trechos aprovados (`GEH < 5`) | 14 |
| Trechos reprovados | 2 |
| **Taxa de aprovação** | **87,5 %** (14/16 = 0,875) |
| Critério mínimo | 85 % |
| Resultado | **calibração aceita** |
| Maior GEH entre os aprovados | 4,24 |
| Maior GEH entre todos | 6,26 |

Desvio relativo médio entre os 14 trechos aprovados: 4,4 % do volume contado. Os dois trechos
reprovados são `kennedy_xv_A_1` (GEH = 5,79, desvio de +15,0 %) e `floriano_mariano_A_2` (GEH = 6,26, desvio de −16,6 %). Para desvios pequenos, `GEH ≈ Δ / sqrt(C)`; logo, no limite de
`GEH = 5`, o desvio tolerado é de cerca de `5 · sqrt(C)`:

- nos trechos de 1.600 veíc/h da Av. Pres. Kennedy, 200 veíc/h (12,5 %);
- nos de 950 veíc/h da Rua Mariano Torres, 154 veíc/h (16,2 %).

O desvio forçado de 240 veíc/h (15,0 %) em `kennedy_xv_A_1` fica acima desse limite.

### 3.3 Declaração sobre a validade da calibração

**Os desvios desta calibração são impostos pelo mock para demonstrar o critério; não é uma validação real do
modelo.** Em `calibracao.py`, a "contagem" é a própria demanda da especificação e o "simulado" é a contagem
multiplicada por `(1 + N(0; 0,06))`. Dois trechos recebem um desvio forçado na direção da reprovação
(`Δ ≈ 6 · sqrt(C)`), para que o resultado fique em 14 de 16 trechos (87,5 %), acima do mínimo de
85 %. Ou seja: a taxa de aprovação é uma consequência das premissas, não uma evidência de
adesão do modelo à realidade.

O que a seção demonstra é o **procedimento**: definição dos trechos monitorados, cálculo da GEH, aplicação do
critério por trecho e do critério global, e registro do resultado em arquivo. Uma calibração real exige (i) a rede
no SUMO, (ii) contagens do IPPUC ou de campo no formato de `contagens_vpd.csv` e (iii) ajuste iterativo dos
parâmetros de demanda e de comportamento até que o critério seja cumprido sem desvios impostos.

## 4. Memorial de cálculo ambiental de referência

### 4.1 Perfil da frota e fatores de emissão

A frota tem nove classes, no estilo das classes de emissão do HBEFA/PHEMlight. Os fatores são valores
ilustrativos, definidos em `emissoes.py` e publicados em [`emissoes.json`](../data/emissoes.json); não são fatores
oficiais.

| Classe | Nome | Participação | Combustível | CO₂ a 30 km/h (g/km) | CO (g/km) | NOx (g/km) | PM2.5 (g/km) | PM10 (g/km) | CO₂ parado (g/min) | CO₂ por parada (g) | Energia (kWh/km) |
|--------|------|--------------|-------------|----------------------|-----------|------------|--------------|-------------|--------------------|--------------------|------------------|
| `carro_gasolina` | Carro a gasolina | 40 % | gasolina | 170 | 4,0 | 0,10 | 0,003 | 0,005 | 22 | 30 | — |
| `carro_flex` | Carro flex | 22 % | flex | 150 | 3,5 | 0,12 | 0,003 | 0,005 | 20 | 28 | — |
| `moto` | Moto | 10 % | gasolina | 85 | 12,0 | 0,15 | 0,010 | 0,020 | 8 | 15 | — |
| `van_diesel` | Van a diesel | 10 % | diesel | 230 | 0,6 | 0,85 | 0,050 | 0,060 | 12 | 45 | — |
| `caminhao_diesel` | Caminhão a diesel | 3 % | diesel | 650 | 1,5 | 4,00 | 0,100 | 0,120 | 30 | 150 | — |
| `carro_hibrido` | Carro híbrido | 8 % | híbrido | 110 | 2,5 | 0,08 | 0,002 | 0,003 | 8 | 12 | — |
| `carro_eletrico` | Carro elétrico | 2 % | elétrico | 0 | 0,0 | 0,00 | 0,000 | 0,000 | 0 | 0 | 0,15 |
| `onibus_diesel` | Ônibus a diesel | 4 % | diesel | 1.100 | 3,0 | 8,00 | 0,150 | 0,170 | 60 | 250 | — |
| `onibus_eletrico` | Ônibus elétrico | 1 % | elétrico | 0 | 0,0 | 0,00 | 0,000 | 0,000 | 0 | 0 | 1,30 |

Veículos pesados (vans, caminhões e ônibus): 18,0 % da frota, percentual usado no modelo de ruído
(seção 5).

### 4.2 Modelo cinemático simplificado

Por veículo, em cada aproximação e janela:

```text
E = e_run(v) · L_km + e_idle · d/60 + e_stop · P_parada

e_run(v)   = e_run,30 · clamp( (30/v)^0,6 ; 0,8 ; 2,5 )
P_parada   = 1 − (1 − x) · λ
L_km       = 0,3 km        d = atraso médio (s)        v = velocidade média (km/h)
```

| Termo | Representa | Observação |
|-------|------------|------------|
| `e_run(v) · L_km` | emissão na circulação | fator `(30/v)^0,6`: abaixo de 30 km/h a emissão por km sobe; limitado ao intervalo de 0,8 a 2,5 |
| `e_idle · d/60` | tempo parado no vermelho | só em CO₂ |
| `e_stop · P_parada` | custo de cada parada (aceleração e frenagem) | só em CO₂; `P_parada` cresce com `x` e com λ |
| Energia dos elétricos | `kWh/km · L_km` | CO₂ tanque-à-roda zero; sem termo de parada ou de aceleração |

O total de uma aproximação numa janela é `E × vazão × 0,25 h`, repartido pelas classes pela participação na frota.
Ônibus das classes `onibus_*` usam o atraso de ônibus da aproximação do corredor. As somas por janela, por pico
e por dia estão em `emissoes.json` (chave `cenarios.as_is`).

### 4.3 Totais do As-Is por janela

| Poluente | Unidade | Pico da manhã (06:30–09:00) | Pico da tarde (17:00–19:00) | Dia útil (06:00–22:00) | Participação dos picos no dia |
|----------|---------|-----------------------------|-----------------------------|------------------------|-------------------------------|
| CO₂ | kg | 8.793,2 | 6.590,6 | 43.721,5 | 35,2 % |
| CO | kg | 110,7 | 83,2 | 557,0 | 34,8 % |
| NOx | kg | 17,0 | 12,8 | 85,4 | 34,8 % |
| PM2.5 | kg | 0,47 | 0,35 | 2,37 | 34,6 % |
| PM10 | kg | 0,60 | 0,45 | 3,03 | 34,7 % |
| Energia dos veículos elétricos | kWh | 353,26 | 270,66 | 1.867,36 | 33,4 % |
| Distância rodada | veículo-km | 22.078,8 | 16.916,2 | 116.710,1 | 33,4 % |

Os dois picos ocupam 18 das 64 janelas (28,1 % do horizonte) e respondem por 35,2 % do CO₂ do dia.
No pico da manhã emitiram-se 8.793,2 kg de CO₂, contra 6.590,6 kg no pico da tarde.

### 4.4 Participação por classe no CO₂

| Classe | Nome | CO₂ pico manhã (kg) | % | CO₂ pico tarde (kg) | % | CO₂ dia útil (kg) | % |
|--------|------|---------------------|---|---------------------|---|-------------------|---|
| `carro_gasolina` | Carro a gasolina | 2.926,0 | 33,3 | 2.189,9 | 33,2 | 14.498,7 | 33,2 |
| `carro_flex` | Carro flex | 1.445,4 | 16,4 | 1.081,7 | 16,4 | 7.160,3 | 16,4 |
| `moto` | Moto | 356,0 | 4,0 | 266,8 | 4,0 | 1.770,0 | 4,0 |
| `van_diesel` | Van a diesel | 960,0 | 10,9 | 720,6 | 10,9 | 4.791,9 | 11,0 |
| `caminhao_diesel` | Caminhão a diesel | 853,2 | 9,7 | 640,8 | 9,7 | 4.261,6 | 9,7 |
| `carro_hibrido` | Carro híbrido | 325,1 | 3,7 | 243,7 | 3,7 | 1.619,3 | 3,7 |
| `carro_eletrico` | Carro elétrico | 0,0 | 0,0 | 0,0 | 0,0 | 0,0 | 0,0 |
| `onibus_diesel` | Ônibus a diesel | 1.927,5 | 21,9 | 1.447,1 | 22,0 | 9.619,7 | 22,0 |
| `onibus_eletrico` | Ônibus elétrico | 0,0 | 0,0 | 0,0 | 0,0 | 0,0 | 0,0 |

Leitura:

- Os veículos leves (gasolina, flex, moto e híbrido) são 80 % da frota e respondem por
  57,3 % do CO₂ do dia.
- O conjunto a diesel (vans, caminhões e ônibus) é 17 % da frota e responde por 42,7 %
  do CO₂ do dia (18.673,2 kg).
- O ônibus a diesel, sozinho, é 4 % da frota e responde por 22,0 % do CO₂ (9.619,7 kg)
  e por 52,2 % do NOx do dia (44,61 kg de 85,4 kg): é a classe de maior peso por veículo.
- Os elétricos (3 % da frota) não emitem CO₂ tanque-à-roda; consomem 1.867,36 kWh no dia.

## 5. Ruído de referência por nó

Modelo semi-empírico simplificado, inspirado em CoRTN/FHWA, com valores ilustrativos (`acustica.py`):

```text
L_Aeq,trafego = 8,2 + 10·log10(Q_h) + 0,3·p_pesados + 5·log10(V_h)
                + 10·log10(1 + 15/d) + 10·log10(1 + d_atraso/4)

L_Aeq = 10·log10( 10^(L_Aeq,trafego/10) + 10^(L_res/10) )
```

| Símbolo | Significado | Valor ou origem |
|---------|-------------|------------------|
| `Q_h` | fluxo horário do nó (soma das aproximações) | veíc/h |
| `p_pesados` | percentual de pesados | 18,0 % |
| `V_h` | velocidade média no nó | km/h |
| `d` | distância do receptor ao eixo da via (borda da calçada) | 7,5 m |
| `d_atraso` | atraso médio por veículo no nó | s |
| `L_res` | ruído residual | 58 dB(A) |

O último termo, `10·log10(1 + d_atraso/4)`, representa o acréscimo de ruído do regime para-e-anda: quanto maior
o atraso, mais acelerações, frenagens e tempo parado. O nível por pico é a média energética das janelas do pico.
Limite de referência: **ABNT NBR 10151, área urbana mista, período diurno: 65 dB(A)** (ver [M1, seção 5](./m1-diagnostico.md)).

L_eq do As-Is, em dB(A). Fonte: [`ruido.json`](../data/ruido.json).

| id | Nó | Pico da manhã | Pico da tarde | Excesso sobre o limite no pior pico (dB) |
|----|----|---------------|---------------|------------------------------------------|
| `floriano_mariano` | Av. Mal. Floriano Peixoto × Rua Mariano Torres (Praça Tiradentes) | 69,72 | 69,43 | 4,72 |
| `xv_floriano` | Rua XV de Novembro (calçadão) × Av. Mal. Floriano Peixoto | 68,20 | 67,90 | 3,20 |
| `floriano_kennedy` | Av. Mal. Floriano Peixoto × Av. Pres. Kennedy (Praça Zacarias) | 72,77 | 72,16 | 7,77 |
| `kennedy_xv` | Av. Pres. Kennedy × Rua XV de Novembro (Praça Rui Barbosa) | 68,45 | 68,13 | 3,45 |
| `kennedy_muricy` | Av. Pres. Kennedy × Alameda Dr. Muricy | 70,84 | 70,43 | 5,84 |
| `muricy_perneta` | Alameda Dr. Muricy × Rua Emiliano Perneta | 67,10 | 66,88 | 2,10 |
| `muricy_tourinho` | Alameda Dr. Muricy / Martim Afonso × Av. Mário Tourinho | 69,12 | 68,87 | 4,12 |
| `tourinho_mariano` | Av. Mário Tourinho × Rua Mariano Torres | 68,95 | 68,69 | 3,95 |

Todos os oito nós veiculares ficam acima do limite de 65 dB(A) no As-Is. O menor excesso é de 1,88 dB
(Alameda Dr. Muricy × Rua Emiliano Perneta) e o maior, de 7,77 dB (Av. Mal. Floriano Peixoto × Av. Pres. Kennedy (Praça Zacarias)). O ruído é dominado pelo termo de fluxo,
`10·log10(Q_h)`: os nós mais carregados são os mais ruidosos.

## 6. KPIs de referência do As-Is

### 6.1 Rede

Médias ponderadas pelo fluxo sobre as janelas de cada pico. Fonte: [`kpis.json`](../data/kpis.json) (chave `picos`).

| KPI | Pico da manhã | Pico da tarde |
|-----|---------------|---------------|
| Tempo de viagem (s) | 53,55 | 51,56 |
| Fila máxima (m) | 92,01 | 85,00 |
| Atraso médio (s/veíc) | 26,55 | 24,56 |
| Velocidade média (km/h) | 21,40 | 21,93 |
| Vazão da rede (veíc/h) | 29.438 | 28.194 |
| Proporção de veículos que param (—) | 0,86 | 0,84 |

Na janela de maior demanda do dia (07:30 h), a rede As-Is opera com tempo de viagem de 57,08 s, fila máxima
de 105,63 m, atraso médio de 30,08 s/veíc e velocidade média de 20,38 km/h. Às 21:45 h,
fora dos picos, o atraso cai para 16,58 s/veíc. A diferença entre os dois instantes é o efeito do perfil
horário sobre um plano de tempo fixo.

### 6.2 Por nó

Médias ponderadas pelo fluxo sobre as janelas de cada pico. `x` é o maior grau de saturação entre as aproximações
do nó.

| id | Atraso manhã (s/veíc) | Atraso tarde (s/veíc) | Fila manhã (m) | Fila tarde (m) | Tempo de viagem manhã (s) | Tempo de viagem tarde (s) | Velocidade manhã (km/h) | Velocidade tarde (km/h) | x manhã | x tarde | Vazão manhã (veíc/h) | Vazão tarde (veíc/h) |
|----|-----------------------|-----------------------|----------------|----------------|---------------------------|---------------------------|-------------------------|-------------------------|---------|---------|----------------------|----------------------|
| `floriano_mariano` | 23,31 | 22,30 | 93,29 | 86,32 | 50,31 | 49,30 | 21,55 | 21,95 | 0,752 | 0,715 | 4.067 | 3.867 |
| `xv_floriano` | 24,25 | 23,02 | 93,29 | 86,32 | 51,25 | 50,02 | 21,19 | 21,66 | 0,752 | 0,715 | 2.711 | 2.578 |
| `floriano_kennedy` | 45,50 | 39,47 | 109,75 | 101,56 | 72,50 | 66,47 | 17,87 | 18,81 | 0,939 | 0,927 | 5.172 | 4.983 |
| `kennedy_xv` | 20,05 | 18,90 | 106,85 | 97,80 | 47,05 | 45,90 | 23,01 | 23,57 | 0,752 | 0,715 | 3.254 | 3.093 |
| `kennedy_muricy` | 26,62 | 24,38 | 106,85 | 97,80 | 53,62 | 51,38 | 20,70 | 21,45 | 0,829 | 0,789 | 4.881 | 4.640 |
| `muricy_perneta` | 17,04 | 16,66 | 60,39 | 56,21 | 44,04 | 43,66 | 24,77 | 24,99 | 0,519 | 0,493 | 2.531 | 2.406 |
| `muricy_tourinho` | 21,34 | 20,75 | 73,33 | 68,26 | 48,34 | 47,75 | 22,36 | 22,63 | 0,636 | 0,606 | 3.706 | 3.523 |
| `tourinho_mariano` | 22,00 | 21,27 | 70,75 | 66,10 | 49,00 | 48,27 | 22,71 | 22,99 | 0,714 | 0,680 | 3.435 | 3.265 |

Leitura:

- `floriano_kennedy` é o nó mais carregado (x = 0,939 no pico da manhã): seus dois eixos têm demanda alta
  e o split 48/30 deixa o eixo B (Floriano Peixoto) próximo da saturação.
- `kennedy_muricy` tem o segundo maior atraso (26,62 s/veíc de manhã) e o segundo maior x
  (0,829), pela mesma razão: dois eixos de demanda alta sob split fixo.
- `xv_floriano` e `kennedy_xv` cruzam com a Rua XV de Novembro, de baixa demanda: o split fixo reserva a ela
  verde que não usa, e é onde o plano adaptativo do To-Be tem maior margem.
- A fila máxima da rede no As-Is é de 105,63 m às 07:30 h, acima da distância entre laços de 80 m
  adotada no sensoriamento do [M3](./m3-controle-e-sensoriamento.md).

Estes valores são a linha de base com que o [M4](./m4-operacao.md) compara o cenário To-Be.

## 7. Limitações e próximos passos

| Limitação | Efeito nos resultados | Como superar |
|-----------|----------------------|--------------|
| Substituição do SUMO por modelo de filas | sem carros individuais, sem propagação de filas entre trechos e sem transbordo de demanda entre janelas | construir a rede com `netconvert` e rodar a simulação microscópica |
| Contagens ilustrativas e desvios impostos na calibração | a taxa de aprovação da GEH não mede aderência à realidade | ingerir contagens do IPPUC e de campo e calibrar por iteração |
| `x` limitado a 0,98 no cálculo do atraso | em aproximação saturada o atraso fica subestimado e constante | tratar sobresaturação com fórmula de atraso para fila persistente ou com a simulação microscópica |
| Fatores de emissão ilustrativos | os totais de CO₂, CO, NOx e PM valem como ordem de grandeza relativa entre cenários | usar as classes PHEMlight/HBEFA do SUMO ou fatores oficiais brasileiros |
| Fatores de parada e de tempo parado só em CO₂ | CO, NOx e PM reagem só à velocidade média | estender os fatores de transiente aos demais poluentes (responsabilidade de Mecânica) |
| Ruído sem medição de campo | `L_res = 58 dB(A)` é premissa, e o modelo não considera relevos, fachadas e tipo de pavimento | medir L_eq e ruído residual nos nós de referência e calibrar o modelo |
| Duas fases por nó, sem fases próprias de pedestres | a espera de pedestres nas travessias do calçadão sobre as vias estruturais não entra nos KPIs | incluir fases de pedestres e ciclistas na malha semafórica do SUMO |
| VPD da Rua Emiliano Perneta e da XV sem contagem | via local com 6.000 VPD e XV com 4.000 VPD são premissas | levantar contagens para as vias locais |

| Próximo passo | Conteúdo | Documento |
|---------------|----------|-----------|
| Especificar o controlador | max-pressure, prioridade BRT e modais ativos sobre o cenário base | [M3](./m3-controle-e-sensoriamento.md) |
| Rodar o To-Be | plano de Webster por janela mais prioridade BRT, comparado ao As-Is desta linha de base | [M4](./m4-operacao.md) |
| Substituir os dados ilustrativos | contagens do IPPUC, telemetria da URBS e medições de ruído reais | [Arquitetura, seção 4](./arquitetura.md) |
