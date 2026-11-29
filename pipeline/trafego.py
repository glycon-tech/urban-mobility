"""Modelo de tráfego por nó / aproximação / janela (Webster) — seção 3.2 da especificação.

Avalia os dois cenários em todas as janelas do horizonte e agrega os KPIs da rede por janela e por pico.
"""

import cenario
import controle

X_MAX = 0.98                         # grau de saturação limitado no cálculo
REDUCAO_ATRASO_ONIBUS = 0.60         # prioridade BRT: atraso de ônibus −60 % quando ativa
ACRESCIMO_ATRASO_TRANSVERSAL = 0.05  # prioridade BRT: atraso de carros na via transversal +5 %

VIA_CORREDOR = cenario.CORREDORES[0]["via"]
NO_CALCADAO = next(n["id"] for n in cenario.NOS if n["tipo"] == "calçadão")
KPIs_REDE = ("tempo_viagem_s", "fila_m", "atraso_s", "velocidade_kmh")

# Faixas de melhora plausíveis do To-Be nos picos (sanity da seção 3.2), em % (mínimo, máximo).
FAIXAS_SANITY = {
    "atraso_s": (-30.0, -20.0),
    "fila_m": (-35.0, -20.0),
    "tempo_viagem_s": (-15.0, -10.0),
    "velocidade_kmh": (8.0, 15.0),
}


def atraso_webster(ciclo_s, verde_s, q_vph, capacidade_vph):
    """Atraso médio por veículo (s/veíc) de Webster e grau de saturação x.

    d = C(1−λ)² / (2(1−λx)) + x² / (2q(1−x)), com λ = g/C e q em veíc/s.
    """
    if q_vph <= 0:
        raise ValueError("demanda nula numa aproximação: atraso de Webster indefinido")
    lam = verde_s / ciclo_s
    q = q_vph / 3600
    x = min(q_vph / (capacidade_vph * lam), X_MAX)
    d1 = ciclo_s * (1 - lam) ** 2 / (2 * (1 - lam * x))
    d2 = x ** 2 / (2 * q * (1 - x))
    return d1 + d2, x


def fila_maxima_m(q_vph, vermelho_s, faixas):
    """Fila máxima por faixa (m): 7,5 · q · r / (1 − q/s), com q em veíc/s por faixa e s = 1800 veíc/h/faixa."""
    q = q_vph / faixas / 3600
    if q * 3600 >= cenario.S_ATURACAO_VPH_FAIXA:
        raise ValueError("aproximação acima do fluxo de saturação: a fila máxima diverge")
    return 7.5 * q * vermelho_s / (1 - q * 3600 / cenario.S_ATURACAO_VPH_FAIXA)


def tempo_viagem(atraso_s):
    """Tempo de viagem no trecho de 300 m: 300 m / v_livre + atraso."""
    return cenario.TRECHO_M / (cenario.V_LIVRE_KMH / 3.6) + atraso_s


def _plano(no, frac_perfil, cenario_id):
    if cenario_id == "as_is":
        return controle.plano_asis(no)
    if cenario_id == "to_be":
        return controle.plano_tobe(no, frac_perfil)
    raise KeyError(f"cenário desconhecido: {cenario_id}")


def _prioridade_brt(no, t_min, aproximacoes):
    """Aplica o efeito da prioridade BRT do To-Be num nó do corredor. Devolve (ativa, ônibus priorizados).

    A prioridade é inibida quando a fila da via transversal ultrapassa 80 m. Ativa, reduz em 60 % o
    atraso dos ônibus do corredor e acrescenta 5 % ao atraso dos carros na via transversal.
    """
    transversal = max(ap["fila_m"] for ap in aproximacoes if ap["via"] != VIA_CORREDOR)
    if transversal > controle.FILA_TRANSVERSAL_MAX_M:
        return False, 0.0
    onibus = 0.0
    for ap in aproximacoes:
        if ap["via"] == VIA_CORREDOR:
            ap["atraso_onibus_s"] *= 1 - REDUCAO_ATRASO_ONIBUS
            # ônibus por sentido na janela que chegam no vermelho (1 priorização por ônibus por ciclo)
            onibus += cenario.onibus_por_h(t_min) * cenario.JANELA_MIN / 60 * (1 - ap["lam"])
        else:
            ap["atraso_s"] *= 1 + ACRESCIMO_ATRASO_TRANSVERSAL
    return True, onibus


def avalia_no(no, t_min, frac_perfil, cenario_id):
    """Avalia um nó veicular numa janela para um cenário. Devolve as aproximações e os KPIs do nó."""
    plano = _plano(no, frac_perfil, cenario_id)
    ciclo = plano["ciclo_s"]
    aproximacoes = []
    for ap in cenario.aproximacoes(no):
        q = cenario.demanda_vph(ap, frac_perfil)
        verde = plano[f"verde_{ap['eixo'].lower()}_s"]
        lam = verde / ciclo
        atraso, x = atraso_webster(ciclo, verde, q, cenario.S_ATURACAO_VPH_FAIXA * ap["faixas"])
        # ônibus do corredor (por sentido) fazem parte do fluxo da aproximação; o restante são carros
        onibus = cenario.onibus_por_h(t_min) if ap["via"] == VIA_CORREDOR else 0.0
        if onibus > q:
            raise ValueError(f"fluxo de ônibus ({onibus}) maior que a demanda ({q:.0f} veíc/h) em {ap['id']}")
        aproximacoes.append({
            **ap, "q_vph": q, "q_onibus_vph": onibus, "lam": lam, "x": x,
            "vazao_vph": min(q, cenario.S_ATURACAO_VPH_FAIXA * ap["faixas"] * lam),
            "atraso_s": atraso, "atraso_onibus_s": atraso,
            "fila_m": fila_maxima_m(q, ciclo - verde, ap["faixas"]),
            "p_parada": 1 - (1 - x) * lam,
        })

    prioridade, onibus_priorizados = (False, 0.0)
    if cenario_id == "to_be" and no["corredor_brt"]:
        prioridade, onibus_priorizados = _prioridade_brt(no, t_min, aproximacoes)

    for ap in aproximacoes:
        ap["tempo_viagem_s"] = tempo_viagem(ap["atraso_s"])
        ap["tempo_viagem_onibus_s"] = tempo_viagem(ap["atraso_onibus_s"])
        ap["velocidade_kmh"] = cenario.TRECHO_M / ap["tempo_viagem_s"] * 3.6

    corredor = [ap for ap in aproximacoes if ap["via"] == VIA_CORREDOR]
    kpis = _media_ponderada(aproximacoes)
    kpis.update({
        "fila_m": max(ap["fila_m"] for ap in aproximacoes),
        "x_grau_sat": max(ap["x"] for ap in aproximacoes),
        "x_medio": sum(ap["q_vph"] * ap["x"] for ap in aproximacoes) / sum(ap["q_vph"] for ap in aproximacoes),
        "vazao_vph": sum(ap["vazao_vph"] for ap in aproximacoes),
        "q_vph": sum(ap["q_vph"] for ap in aproximacoes),
        "ciclo_s": ciclo, "verde_a_s": plano["verde_a_s"], "verde_b_s": plano["verde_b_s"],
        "prioridade_brt": prioridade,
        "onibus_priorizados": onibus_priorizados,
        # espera média de um ônibus que chega uniformemente no ciclo: C(1−λ)²/2 (reduzida com prioridade ativa)
        "espera_onibus_s": (ciclo * (1 - corredor[0]["lam"]) ** 2 / 2 * (1 - REDUCAO_ATRASO_ONIBUS if prioridade else 1)
                           if corredor else None),
        "atraso_onibus_s": corredor[0]["atraso_onibus_s"] if corredor else None,
    })
    return {"id": no["id"], "aproximacoes": aproximacoes, "kpis": kpis}


def _media_ponderada(aproximacoes):
    """Média das aproximações ponderada pelo fluxo demandado; ônibus e carros entram pelos seus atrasos."""
    total = sum(ap["q_vph"] for ap in aproximacoes)
    kpis = {}
    for kpi in KPIs_REDE + ("p_parada",):
        if kpi in ("atraso_s", "tempo_viagem_s"):
            kpi_onibus = "atraso_onibus_s" if kpi == "atraso_s" else "tempo_viagem_onibus_s"
            soma_ = sum((ap["q_vph"] - ap["q_onibus_vph"]) * ap[kpi] + ap["q_onibus_vph"] * ap[kpi_onibus]
                        for ap in aproximacoes)
        else:
            soma_ = sum(ap["q_vph"] * ap[kpi] for ap in aproximacoes)
        kpis[kpi] = soma_ / total
    return kpis


def espera_modais_ativos(cenario_id):
    """Espera média de pedestres e ciclistas no nó do calçadão para chegada uniforme no ciclo:
    r² / (2C), com r = C − verde da fase."""
    plano = controle.plano_calcadao(cenario_id)
    espera = lambda verde: (plano["ciclo_s"] - verde) ** 2 / (2 * plano["ciclo_s"])
    return {"espera_pedestre_s": espera(plano["verde_pedestre_s"]), "espera_ciclista_s": espera(plano["verde_ciclista_s"])}


def kpis_rede(nos):
    """KPIs da rede numa janela: média ponderada pelo fluxo dos nós (fila = fila máxima de cada nó);
    vazão = soma das vazões das aproximações (veíc/h)."""
    kpis = {kpi: sum(no["kpis"]["q_vph"] * no["kpis"][kpi] for no in nos) / sum(no["kpis"]["q_vph"] for no in nos)
            for kpi in KPIs_REDE + ("p_parada",)}
    kpis["vazao_vph"] = sum(no["kpis"]["vazao_vph"] for no in nos)
    kpis["onibus_priorizados"] = sum(no["kpis"]["onibus_priorizados"] for no in nos)
    return kpis


def serie():
    """Avalia todos os nós, em todas as janelas (no ponto médio de cada uma), nos dois cenários."""
    saida = []
    for janela in cenario.janelas():
        t_min = janela["t_min"]
        frac = cenario.perfil(t_min + cenario.JANELA_MIN / 2)
        linha = {"horario": janela["horario"], "t_min": t_min, "fracao_perfil": frac, "cenarios": {}}
        for cenario_id in cenario.CENARIOS:
            nos = {no["id"]: avalia_no(no, t_min, frac, cenario_id) for no in cenario.nos_veiculares()}
            linha["cenarios"][cenario_id] = nos
        linha["cenarios"]["as_is"][NO_CALCADAO] = espera_modais_ativos("as_is")
        linha["cenarios"]["to_be"][NO_CALCADAO] = espera_modais_ativos("to_be")
        saida.append(linha)
    return saida


def kpis_nos_por_pico(serie_):
    """Resultados dos nós veiculares por pico, cenário e nó: {pico: {cenário: {no_id: [resultados por janela]}}}."""
    saida = {p: {c: {} for c in cenario.CENARIOS} for p in cenario.PICOS}
    for linha in serie_:
        for pico_id in cenario.PICOS:
            if linha["t_min"] in cenario.janelas_do_pico(pico_id):
                for cenario_id in cenario.CENARIOS:
                    for no in linha["cenarios"][cenario_id].values():
                        if "kpis" in no:
                            saida[pico_id][cenario_id].setdefault(no["id"], []).append(no)
    return saida


def kpis_por_pico(serie_):
    """KPIs da rede por pico e cenário: médias ponderadas pelo fluxo sobre as janelas do pico
    (vazão em média horária; ônibus priorizados somados no pico)."""
    saida = {}
    for pico_id, por_cenario in kpis_nos_por_pico(serie_).items():
        saida[pico_id] = {}
        for cenario_id, nos in por_cenario.items():
            kpis = kpis_rede([no for lista in nos.values() for no in lista])
            kpis["vazao_vph"] /= len(cenario.janelas_do_pico(pico_id))
            saida[pico_id][cenario_id] = kpis
    return saida


def variacao_percentual(base, novo):
    """Variação de `base` para `novo` em % (positivo = aumento)."""
    return (novo - base) / base * 100
