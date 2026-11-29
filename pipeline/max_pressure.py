"""Simulação segundo a segundo dos controladores semafóricos — algoritmo da seção 7 da arquitetura.

O restante do pipeline estima o To-Be com fórmulas por janela de 15 min (Webster). Este módulo roda os
controladores de verdade, um segundo de cada vez, em cada nó veicular e em cada pico:

- tempo fixo: plano legado do As-Is (`controle.plano_asis`);
- Webster por janela: o plano do To-Be (`controle.plano_tobe`), recalculado a cada 15 min;
- max-pressure + prioridade BRT: o algoritmo especificado (verde mínimo 15 s, máximo 60 s, gap-out 3 s,
  ônibus = 3 equivalentes, prioridade por ETA < 20 s com extensão de até 10 s, inibida com fila
  transversal > 80 m, no máximo uma priorização por ônibus). A fase atual segue enquanto ainda tem fila
  para descarregar; quando esvazia (gap-out) ou bate o verde máximo, serve a fase de maior pressão;
- max-pressure puro: a primeira versão da regra, que troca assim que a pressão da fase concorrente passa
  a da atual por 3 s. Fica na comparação porque mostra o problema: perto da saturação ela troca de fase
  a cada poucos segundos e perde capacidade nos entreverdes.

Modelo de fila vertical por aproximação: chegadas de Poisson na demanda do perfil horário, descarga no
fluxo de saturação durante o verde e 6 s de entreverdes a cada troca de fase. Os três controladores
recebem exatamente as mesmas chegadas (números aleatórios comuns), então a diferença entre eles vem só
do controle. É um modelo isolado por nó: não representa o efeito de uma interseção sobre a seguinte.
"""

import math
import random
from collections import deque

import cenario
import controle

AQUECIMENTO_S = 300            # 5 min de aquecimento antes do pico, fora das métricas
ENTREVERDES_S = controle.TEMPO_PERDIDO_S // 2
SATURACAO_VEIC_S_FAIXA = cenario.S_ATURACAO_VPH_FAIXA / 3600
ESPACAMENTO_M = 7.5            # comprimento ocupado por veículo parado na fila
VERDE_MIN_S = controle.VERDE_MINIMO_S
VERDE_MAX_S = 60
GAP_OUT_S = 3
PESO_ONIBUS = 3
ETA_PRIORIDADE_S = 20
EXTENSAO_BRT_S = 10
GAP_OUT_VEIC = 2               # fila (veículos-equivalentes) abaixo da qual a fase atual conta como esvaziada
VIA_CORREDOR = "kennedy"

CONTROLADORES = {
    "tempo_fixo": "Tempo fixo (As-Is)",
    "webster": "Webster por janela (To-Be do mock)",
    "max_pressure": "Max-pressure com gap-out + prioridade BRT",
    "max_pressure_puro": "Max-pressure puro (sem gap-out nem BRT)",
}


def _poisson(rng, media):
    """Amostra de Poisson por inversão (médias pequenas, por segundo)."""
    limite, k, produto = math.exp(-media), 0, rng.random()
    while produto > limite:
        k += 1
        produto *= rng.random()
    return k


def _chegadas(no, aprox, inicio_s, fim_s, rng):
    """Lista de (instante, é_ônibus) das chegadas numa aproximação entre inicio_s e fim_s (s do dia).

    Assim como em `trafego.py`, os ônibus do corredor fazem parte da demanda `demanda_vph` da aproximação;
    o restante do fluxo corresponde aos veículos gerais.
    """
    corredor = no["corredor_brt"] and aprox["via"] == VIA_CORREDOR
    chegadas = []
    for t in range(inicio_s, fim_s):
        t_min = t // 60
        taxa_total = cenario.demanda_vph(aprox, cenario.perfil(t_min)) / 3600
        taxa_onibus = cenario.onibus_por_h(t_min) / 3600 if corredor else 0.0
        taxa_carros = max(0.0, taxa_total - taxa_onibus)
        chegadas.extend((t, False) for _ in range(_poisson(rng, taxa_carros)))
        if taxa_onibus > 0:
            chegadas.extend((t, True) for _ in range(_poisson(rng, taxa_onibus)))
    return chegadas


class _Aproximacao:
    def __init__(self, aprox, chegadas):
        self.id = aprox["id"]
        self.eixo = aprox["eixo"]
        self.faixas = aprox["faixas"]
        self.via = aprox["via"]
        self.futuras = deque(chegadas)
        self.fila = deque()
        self.credito = 0.0

    def chegar(self, t):
        while self.futuras and self.futuras[0][0] <= t:
            self.fila.append(self.futuras.popleft())

    def proximo_onibus(self, t):
        """Segundos até o próximo ônibus chegar à fila (None se não houver nos próximos ETA s)."""
        for instante, onibus in self.futuras:
            if instante - t > ETA_PRIORIDADE_S:
                return None
            if onibus:
                return instante
        return None

    def pressao(self):
        return sum(PESO_ONIBUS if onibus else 1 for _, onibus in self.fila)

    def fila_m(self):
        return len(self.fila) * ESPACAMENTO_M / self.faixas


def _plano_por_janela(no, t):
    t_min = t // 60
    inicio_janela = t_min - (t_min - cenario.minutos_do_dia("06:00")) % cenario.JANELA_MIN
    return controle.plano_tobe(no, cenario.perfil(inicio_janela + cenario.JANELA_MIN / 2))


class _Ciclico:
    """Controlador de ciclo fixo por plano: verde A, entreverdes, verde B, entreverdes."""

    def __init__(self, no, plano_de):
        self.no, self.plano_de = no, plano_de
        self.inicio_ciclo, self.plano = None, None

    def fase(self, t, _aprox):
        if self.plano is None or t - self.inicio_ciclo >= self.plano["ciclo_s"]:
            self.inicio_ciclo, self.plano = t, self.plano_de(self.no, t)
        dentro = t - self.inicio_ciclo
        va, vb = self.plano["verde_a_s"], self.plano["verde_b_s"]
        if dentro < va:
            return "A"
        if dentro < va + ENTREVERDES_S:
            return None
        if dentro < va + ENTREVERDES_S + vb:
            return "B"
        return None


class _MaxPressure:
    """Max-pressure com verde mínimo/máximo, gap-out e prioridade BRT (seção 7.2 da arquitetura)."""

    def __init__(self, no, gap_out=True, brt=True):
        self.no, self.gap_out, self.brt = no, gap_out, brt
        self.atual, self.verde_desde, self.entreverdes_ate = "A", None, None
        self.perdendo_s = 0
        self.extensao_ate = None
        self.priorizados = set()
        self.priorizacoes = 0

    def _trocar(self, t):
        self.atual = "B" if self.atual == "A" else "A"
        self.entreverdes_ate = t + ENTREVERDES_S
        self.verde_desde, self.perdendo_s, self.extensao_ate = None, 0, None

    def _prioridade(self, t, aproximacoes):
        """Fase do corredor e identificador (aproximação, instante) do ônibus que pede prioridade agora."""
        if not self.no["corredor_brt"]:
            return None, None
        for ap in aproximacoes:
            if ap.via == VIA_CORREDOR:
                instante = ap.proximo_onibus(t)
                if instante is not None and (ap.id, instante) not in self.priorizados:
                    return ap.eixo, (ap.id, instante)
        return None, None

    def fase(self, t, aproximacoes):
        if self.entreverdes_ate is not None:
            if t < self.entreverdes_ate:
                return None
            self.entreverdes_ate, self.verde_desde = None, t
        if self.verde_desde is None:
            self.verde_desde = t
        decorrido = t - self.verde_desde
        pressao = {"A": 0, "B": 0}
        for ap in aproximacoes:
            pressao[ap.eixo] += ap.pressao()
        outra = "B" if self.atual == "A" else "A"

        fase_brt, onibus = self._prioridade(t, aproximacoes) if self.brt else (None, None)
        if fase_brt is not None:
            fila_transversal = max((ap.fila_m() for ap in aproximacoes if ap.eixo != fase_brt), default=0)
            if fila_transversal <= controle.FILA_TRANSVERSAL_MAX_M:
                teto_verde = self.verde_desde + VERDE_MAX_S
                if fase_brt == self.atual and self.extensao_ate is None and t < teto_verde:
                    self.extensao_ate = min(t + EXTENSAO_BRT_S, teto_verde)
                    self.priorizados.add(onibus)
                    self.priorizacoes += 1
                elif fase_brt != self.atual and decorrido >= VERDE_MIN_S:
                    self.priorizados.add(onibus)
                    self.priorizacoes += 1
                    self._trocar(t)
                    return None
        if self.extensao_ate is not None and t < self.extensao_ate:
            return self.atual

        if decorrido < VERDE_MIN_S:
            return self.atual
        if self.gap_out:
            perdendo = pressao[self.atual] <= GAP_OUT_VEIC and pressao[outra] > pressao[self.atual]
        else:
            perdendo = pressao[self.atual] < pressao[outra]
        self.perdendo_s = self.perdendo_s + 1 if perdendo else 0
        if self.perdendo_s >= GAP_OUT_S or (decorrido >= VERDE_MAX_S and pressao[outra] > 0):
            self._trocar(t)
            return None
        return self.atual


def _simular(no, controlador, chegadas_por_aprox, inicio_s, fim_s):
    aproximacoes = [_Aproximacao(ap, chegadas_por_aprox[ap["id"]]) for ap in cenario.aproximacoes(no)]
    atraso_total = {False: 0.0, True: 0.0}
    atendidos = {False: 0, True: 0}
    fila_max_m = 0.0
    verde_s = {"A": 0, "B": 0}
    trocas, fase_anterior = 0, None
    for t in range(inicio_s - AQUECIMENTO_S, fim_s):
        for ap in aproximacoes:
            ap.chegar(t)
        fase = controlador.fase(t, aproximacoes)
        medindo = t >= inicio_s
        if fase is not None:
            if medindo:
                verde_s[fase] += 1
            if fase_anterior is None and medindo:
                trocas += 1
        fase_anterior = fase
        for ap in aproximacoes:
            if fase == ap.eixo:
                ap.credito += SATURACAO_VEIC_S_FAIXA * ap.faixas
                while ap.credito >= 1 and ap.fila:
                    chegada, onibus = ap.fila.popleft()
                    ap.credito -= 1
                    if chegada >= inicio_s:
                        atraso_total[onibus] += t - chegada
                        atendidos[onibus] += 1
                if not ap.fila:
                    ap.credito = 0.0
            if medindo:
                fila_max_m = max(fila_max_m, ap.fila_m())
    # Quem ficou na fila no fim do pico entra com a espera acumulada até ali (limite inferior).
    for ap in aproximacoes:
        for chegada, onibus in ap.fila:
            if chegada >= inicio_s:
                atraso_total[onibus] += fim_s - chegada
                atendidos[onibus] += 1
    veiculos = atendidos[False] + atendidos[True]
    resultado = {
        "veiculos": veiculos,
        "atraso_medio_s": (atraso_total[False] + atraso_total[True]) / veiculos,
        "atraso_onibus_s": atraso_total[True] / atendidos[True] if atendidos[True] else None,
        "onibus": atendidos[True],
        "fila_max_m": fila_max_m,
        "fila_residual_veic": sum(len(ap.fila) for ap in aproximacoes),
        "ciclos": trocas / 2,
        "verde_a_pct": 100 * verde_s["A"] / (fim_s - inicio_s),
        "verde_b_pct": 100 * verde_s["B"] / (fim_s - inicio_s),
    }
    if isinstance(controlador, _MaxPressure) and controlador.brt:
        resultado["priorizacoes_brt"] = controlador.priorizacoes
    return resultado


def _novo_controlador(controlador_id, no):
    if controlador_id == "tempo_fixo":
        return _Ciclico(no, lambda n, _t: controle.plano_asis(n))
    if controlador_id == "webster":
        return _Ciclico(no, _plano_por_janela)
    if controlador_id == "max_pressure":
        return _MaxPressure(no)
    if controlador_id == "max_pressure_puro":
        return _MaxPressure(no, gap_out=False, brt=False)
    raise KeyError(f"controlador desconhecido: {controlador_id}")


def _agregar(por_no):
    """Médias da rede, ponderadas pelos veículos de cada nó (fila: média das filas máximas)."""
    veiculos = sum(r["veiculos"] for r in por_no)
    onibus = sum(r["onibus"] for r in por_no)
    return {
        "veiculos": veiculos,
        "atraso_medio_s": sum(r["atraso_medio_s"] * r["veiculos"] for r in por_no) / veiculos,
        "atraso_onibus_s": (sum(r["atraso_onibus_s"] * r["onibus"] for r in por_no if r["onibus"]) / onibus
                            if onibus else None),
        "fila_max_m": sum(r["fila_max_m"] for r in por_no) / len(por_no),
        "fila_residual_veic": sum(r["fila_residual_veic"] for r in por_no),
    }


def calcular(rng_base):
    """Resultados por pico: rede e nós, para os controladores. `rng_base` é a semente (str)."""

    saida = {"modelo": __doc__.strip().split("\n\n")[0],
             "controladores": [{"id": cid, "nome": nome} for cid, nome in CONTROLADORES.items()],
             "parametros": {"verde_min_s": VERDE_MIN_S, "verde_max_s": VERDE_MAX_S, "gap_out_s": GAP_OUT_S,
                            "peso_onibus": PESO_ONIBUS, "eta_prioridade_s": ETA_PRIORIDADE_S,
                            "extensao_brt_s": EXTENSAO_BRT_S, "entreverdes_s": ENTREVERDES_S,
                            "gap_out_veic": GAP_OUT_VEIC,
                            "fila_transversal_max_m": controle.FILA_TRANSVERSAL_MAX_M,
                            "aquecimento_s": AQUECIMENTO_S},
             "picos": {}}
    for pico_id, pico in cenario.PICOS.items():
        inicio_s = cenario.minutos_do_dia(pico["inicio"]) * 60
        fim_s = cenario.minutos_do_dia(pico["fim"]) * 60
        nos = {}
        for no in cenario.nos_veiculares():
            rng = random.Random(f"{rng_base}:max_pressure:{pico_id}:{no['id']}")
            chegadas = {ap["id"]: _chegadas(no, ap, inicio_s - AQUECIMENTO_S, fim_s, rng)
                        for ap in cenario.aproximacoes(no)}
            nos[no["id"]] = {cid: _simular(no, _novo_controlador(cid, no), chegadas, inicio_s, fim_s)
                             for cid in CONTROLADORES}
        saida["picos"][pico_id] = {
            "rede": {cid: _agregar([nos[n][cid] for n in nos]) for cid in CONTROLADORES},
            "nos": nos,
        }
    return saida
