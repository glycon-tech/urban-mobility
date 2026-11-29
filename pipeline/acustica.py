"""Ruído urbano por nó e janela (modelo semi-empírico simplificado) — seção 3.5 da especificação.

L_Aeq = 8,2 + 10·log10(Q_h) + 0,3·p_pesados + 5·log10(V_h) + 10·log10(1 + 15/d) + 10·log10(1 + d_atraso/4)
com Q_h em veíc/h (soma das aproximações), p_pesados em %, V_h em km/h, d = 7,5 m (borda da calçada) e
d_atraso = atraso médio por veículo no nó (s): quanto maior o atraso, mais para-e-anda (acelerações,
frenagens e tempo parado) e mais ruído. Modelo inspirado em CoRTN/FHWA, com valores ilustrativos — não
substitui medição normativa.
"""

import math

import cenario
import emissoes

D_M = 7.5                 # distância receptor–eixo da via (borda da calçada)
L_RESIDUAL_DBA = 58.0     # ruído residual de fundo (dia)
LIMITE_NBR10151_DBA = 65  # ABNT NBR 10151, área urbana mista, período diurno
D_ATRASO_REF_S = 4.0      # atraso de referência: dobra a potência sonora do termo para-e-anda
MODELO = "Semi-empírico simplificado inspirado em CoRTN/FHWA (valores ilustrativos)"


def l_aeq(q_vph, p_pesados_pct, v_kmh, atraso_s):
    """Nível equivalente de ruído de tráfego (dB(A)) num nó."""
    if q_vph <= 0 or v_kmh <= 0 or atraso_s < 0:
        raise ValueError("fluxo ou velocidade nulos, ou atraso negativo: L_Aeq indefinido")
    return (8.2 + 10 * math.log10(q_vph) + 0.3 * p_pesados_pct + 5 * math.log10(v_kmh)
            + 10 * math.log10(1 + 15 / D_M) + 10 * math.log10(1 + atraso_s / D_ATRASO_REF_S))


# Hipótese incremental do cenário com ônibus elétricos: em velocidades urbanas (< 50 km/h) o ruído de
# um ônibus a diesel é dominado pelo motor, e ao convertê-lo para elétrico sua emissão sonora aproxima-se
# da de um veículo leve. Subtrai-se exatamente a parcela convertida (4 p.p.) sobre a linha de base do M2
# (18 %), isolando o efeito acústico da substituição da frota diesel.
P_PESADOS_ELETRICO_PCT = emissoes.P_PESADOS_PCT - emissoes.ONIBUS_CONVERTIDOS_PCT


def leq_no(kpis_no, p_pesados_pct=emissoes.P_PESADOS_PCT):
    """L_eq do nó com a soma energética do ruído residual."""
    trafego = l_aeq(kpis_no["q_vph"], p_pesados_pct, kpis_no["velocidade_kmh"], kpis_no["atraso_s"])
    return 10 * math.log10(10 ** (trafego / 10) + 10 ** (L_RESIDUAL_DBA / 10))


def calcular(serie_):
    """L_eq (dB(A)) por nó, cenário e pico: média energética das janelas do pico."""
    saida = {}
    for pico_id in cenario.PICOS:
        janelas = cenario.janelas_do_pico(pico_id)
        saida[pico_id] = {}
        for cenario_id in cenario.CENARIOS:
            nos = {}
            for no in cenario.nos_veiculares():
                niveis = [leq_no(linha["cenarios"][cenario_id][no["id"]]["kpis"])
                          for linha in serie_ if linha["t_min"] in janelas]
                nos[no["id"]] = _media_energetica(niveis)
            saida[pico_id][cenario_id] = nos
        saida[pico_id][emissoes.CENARIO_ELETRICO] = {
            no["id"]: _media_energetica([leq_no(linha["cenarios"][emissoes.CENARIO_ELETRICO_BASE][no["id"]]["kpis"],
                                                P_PESADOS_ELETRICO_PCT)
                                         for linha in serie_ if linha["t_min"] in janelas])
            for no in cenario.nos_veiculares()}
    return saida


def _media_energetica(niveis):
    return 10 * math.log10(sum(10 ** (n / 10) for n in niveis) / len(niveis))
