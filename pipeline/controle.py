"""Controle semafórico: planos As-Is (tempo fixo) e To-Be (Webster por janela + prioridade BRT).

Corresponde às seções 2 e 3.2 da especificação. No mock, o efeito do To-Be é representado por um
plano otimizado por janela de 15 min (split proporcional aos y = q/s e ciclo ótimo de Webster),
mais o efeito da prioridade BRT — aplicado em `trafego.py`, que conhece as filas.
"""

import cenario

TEMPO_PERDIDO_S = 12
CICLO_ASIS_S = 90
VERDE_MINIMO_S = 15
CICLO_TOBE_MIN_S, CICLO_TOBE_MAX_S = 60, 120

# Split fixo do As-Is por nó (verde do eixo A, verde do eixo B), em segundos. São planos legados que
# não acompanham o perfil horário: nos cruzamentos de maior fluxo e nos nós do corredor o plano 48/30
# privilegia o eixo A; na Praça Tiradentes e nos cruzamentos do eixo diagonal do calçadão (XV ×
# Floriano e Muricy × Tourinho) permanece o split igualitário 39/39. Valores ilustrativos, usados
# como hipótese de diagnóstico do M1.
PLANOS_ASIS = {
    "floriano_mariano": (39, 39),
    "xv_floriano": (39, 39),
    "muricy_tourinho": (39, 39),
    "muricy_perneta": (48, 30),
    "floriano_kennedy": (48, 30),
    "kennedy_xv": (48, 30),
    "kennedy_muricy": (48, 30),
    "tourinho_mariano": (48, 30),
}

# Nó do calçadão (só pedestres/ciclistas): ciclo fixo de 90 s com fase veicular da Rua Cândido Lopes.
PLANO_CALCADAO_ASIS = {"ciclo_s": CICLO_ASIS_S, "verde_pedestre_s": 30, "verde_ciclista_s": 15,
                       "verde_candido_lopes_s": CICLO_ASIS_S - TEMPO_PERDIDO_S - 30 - 15}
# To-Be: pedestrian recall na faixa do calçadão e detecção de ciclistas por câmera (verde próprio
# mínimo de 10 s, estendido para 20 s no pico do calçadão).
PLANO_CALCADAO_TOBE = {"ciclo_s": CICLO_ASIS_S, "verde_pedestre_s": 40, "verde_ciclista_s": 20,
                       "verde_candido_lopes_s": CICLO_ASIS_S - TEMPO_PERDIDO_S - 40 - 20}

# Prioridade BRT (seção 2 da especificação).
FILA_TRANSVERSAL_MAX_M = 80.0      # prioridade inibida acima desta fila na via transversal

ALGORITMO = (
    "Max-pressure por aproximação: a cada fim de verde mínimo (15 s) soma-se a fila (em veículos-"
    "equivalentes, ônibus = 3) das aproximações de cada fase, com pedestres e ciclistas pela espera "
    "acumulada; a fase atual segue enquanto tem fila para descarregar e, quando esvazia por 3 s (gap-out) "
    "ou atinge o verde máximo de 60 s, serve-se a fase de maior pressão. "
    "Prioridade BRT: ETA < 20 s ⇒ extensão (até +10 s) ou verde antecipado, no máximo 1 por ônibus "
    "por ciclo e inibida com fila transversal > 80 m. Modais ativos: pedestrian recall nas faixas "
    "da XV e verde próprio de ciclistas (mínimo 10 s). Nos KPIs do mock, o To-Be é representado por plano "
    "otimizado por janela de 15 min (split proporcional a y e ciclo de Webster) + efeito BRT; o max-pressure "
    "roda segundo a segundo, por nó, na comparação de controladores (seção 02 do painel)."
)

TOPICOS_MQTT = (
    {"topico": "curitiba/quad/{intersection_id}/sensors/{sensor_id}", "direcao": "sensores → controlador",
     "descricao": "state (occupied/free), vehicle_speed_kmh e contagem por laço"},
    {"topico": "curitiba/quad/{intersection_id}/presence", "direcao": "câmeras → controlador",
     "descricao": "pedestres e ciclistas aguardando (contagem, tempo de espera)"},
    {"topico": "curitiba/quad/{intersection_id}/brt", "direcao": "telemetria URBS → controlador",
     "descricao": "ETA do próximo ônibus, linha e atraso"},
    {"topico": "curitiba/quad/{intersection_id}/phase", "direcao": "controlador → simulador/atuadores",
     "descricao": "fase atual, tempo restante e priorização ativa"},
    {"topico": "curitiba/quad/{intersection_id}/noise", "direcao": "sensor de ruído → analytics",
     "descricao": "L_eq de 1 minuto em dB(A)"},
    {"topico": "curitiba/quad/{intersection_id}/metrics", "direcao": "simulador → analytics",
     "descricao": "fila, atraso e emissões instantâneas (payload do contrato de dados)"},
    {"topico": "curitiba/quad/network/kpi", "direcao": "analytics → dashboard",
     "descricao": "KPIs agregados por janela"},
)


def _validar_planos():
    ids = {n["id"] for n in cenario.nos_veiculares()}
    if set(PLANOS_ASIS) != ids:
        raise ValueError(f"PLANOS_ASIS deve cobrir exatamente os nós veiculares {sorted(ids)}")
    for no_id, (va, vb) in PLANOS_ASIS.items():
        if va + vb + TEMPO_PERDIDO_S != CICLO_ASIS_S:
            raise ValueError(f"plano As-Is de {no_id} inconsistente: {va}+{vb}+{TEMPO_PERDIDO_S} ≠ {CICLO_ASIS_S}")
    for plano in (PLANO_CALCADAO_ASIS, PLANO_CALCADAO_TOBE):
        verdes = sum(v for k, v in plano.items() if k != "ciclo_s")
        if verdes + TEMPO_PERDIDO_S != plano["ciclo_s"]:
            raise ValueError(f"plano do calçadão inconsistente: {plano}")


_validar_planos()


def plano_asis(no):
    """Plano fixo do As-Is para um nó veicular."""
    verde_a, verde_b = PLANOS_ASIS[no["id"]]
    return {"ciclo_s": CICLO_ASIS_S, "verde_a_s": verde_a, "verde_b_s": verde_b}


def plano_tobe(no, frac_perfil):
    """Plano do To-Be para a janela: ciclo ótimo de Webster limitado a 60–120 s e split proporcional
    aos y = q/s dos eixos, com verde mínimo de 15 s."""
    y = {eixo: 0.0 for eixo in no["eixos"]}
    for ap in cenario.aproximacoes(no):
        y[ap["eixo"]] = max(y[ap["eixo"]], cenario.demanda_vph(ap, frac_perfil) / cenario.S_ATURACAO_VPH_FAIXA / ap["faixas"])
    soma_y = sum(y.values())
    if soma_y >= 1:
        raise ValueError(f"soma dos y = {soma_y:.3f} em {no['id']}: rede acima da capacidade, ciclo de Webster indefinido")
    ciclo = min(CICLO_TOBE_MAX_S, max(CICLO_TOBE_MIN_S, (1.5 * TEMPO_PERDIDO_S + 5) / (1 - soma_y)))
    verde_efetivo = ciclo - TEMPO_PERDIDO_S
    verde_a = max(VERDE_MINIMO_S, verde_efetivo * y["A"] / soma_y)
    verde_b = verde_efetivo - verde_a
    if verde_b < VERDE_MINIMO_S:
        verde_b = VERDE_MINIMO_S
        verde_a = verde_efetivo - verde_b
    return {"ciclo_s": ciclo, "verde_a_s": verde_a, "verde_b_s": verde_b}


def plano_calcadao(cenario_id):
    """Plano do nó do calçadão (fases de pedestres, ciclistas e Rua Cândido Lopes)."""
    if cenario_id == "as_is":
        return PLANO_CALCADAO_ASIS
    if cenario_id == "to_be":
        return PLANO_CALCADAO_TOBE
    raise KeyError(f"cenário desconhecido: {cenario_id}")
