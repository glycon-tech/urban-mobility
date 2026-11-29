"""Calibração do modelo As-Is pela estatística GEH — seção 3.3 da especificação.

Para cada trecho monitorado, o volume "real" é a contagem da hora-pico derivada da demanda (3.1) e o
"simulado" é real × (1 + N(0, 0,06)). Dois trechos recebem desvio forçado na direção de reprovação,
para reproduzir a aprovação de 14/16 (87,5 %) prevista na especificação. GEH = sqrt(2(M−C)²/(M+C)).
"""

import math

import cenario

GEH_MAX = 5.0
APROVACAO_MINIMA = 0.85
DESVIO_PADRAO_RELATIVO = 0.06
GEH_FORCADO = 6.0  # alvo dos dois trechos de desvio forçado (acima do critério de 5)

# Trechos monitorados: (via, nós em que a via é monitorada).
MONITORADOS = (
    ("kennedy", ("floriano_kennedy", "kennedy_xv", "kennedy_muricy")),
    ("floriano", ("floriano_mariano", "xv_floriano", "floriano_kennedy")),
    ("muricy", ("muricy_perneta",)),
    ("mariano_torres", ("tourinho_mariano",)),
)
TRECHOS_FORCADOS = {2: 1.0, 7: -1.0}  # índice do trecho → sinal do desvio forçado
NO_POR_ID = {n["id"]: n for n in cenario.NOS}


def geh(simulado, contagem):
    """Estatística GEH entre volume simulado (M) e contagem (C)."""
    return math.sqrt(2 * (simulado - contagem) ** 2 / (simulado + contagem))


def _trechos_monitorados():
    """Aproximações monitoradas, na ordem fixa da tabela (16 trechos)."""
    lista = []
    for via_id, nos_ids in MONITORADOS:
        for no_id in nos_ids:
            lista += [ap for ap in cenario.aproximacoes(NO_POR_ID[no_id]) if ap["via"] == via_id]
    if len(lista) != 16:
        raise ValueError(f"esperados 16 trechos monitorados, obtidos {len(lista)}")
    return lista


def calibrar(rng):
    """Calibra os 16 trechos monitorados. Devolve (contrato `calibracao_geh`, linhas do CSV, desvios forçados)."""
    trechos, linhas, forcados = [], [], {}
    for i, ap in enumerate(_trechos_monitorados()):
        contagem = round(cenario.demanda_vph(ap, 1.0))  # contagem da hora-pico (veíc/h)
        if i in TRECHOS_FORCADOS:
            # desvio (em veíc/h) que leva o trecho a GEH ≈ GEH_FORCADO: Δ ≈ GEH · sqrt(C)
            desvio = TRECHOS_FORCADOS[i] * GEH_FORCADO * math.sqrt(contagem)
            forcados[ap["id"]] = round(desvio / contagem * 100, 1)
        else:
            desvio = contagem * rng.gauss(0.0, DESVIO_PADRAO_RELATIVO)
        simulado = round(contagem + desvio)
        valor = geh(simulado, contagem)
        via = cenario.VIAS[ap["via"]]
        no_id = ap["id"].rsplit("_", 2)[0]
        nome = f"{via['nome']} — {ap['sentido']} ({NO_POR_ID[no_id]['nome']})"
        trechos.append({"id": ap["id"], "nome": nome,
                        "contagem_vph": contagem, "simulado_vph": simulado, "geh": valor, "aprovado": valor < GEH_MAX})
        linhas.append({"trecho_id": ap["id"], "no_id": no_id, "via": via["nome"],
                       "sentido": ap["sentido"], "contagem_vph": contagem, "simulado_vph": simulado,
                       "geh": round(valor, 2), "aprovado": str(valor < GEH_MAX),
                       "fonte": "sintético — contagem ilustrativa no estilo URBS/IPPUC"})
    aprovados = sum(t["aprovado"] for t in trechos)
    if aprovados / len(trechos) < APROVACAO_MINIMA:
        raise ValueError(f"calibração reprovada: {aprovados}/{len(trechos)} trechos com GEH < {GEH_MAX}")
    return ({"criterio": {"geh_max": GEH_MAX, "aprovacao_minima": APROVACAO_MINIMA}, "trechos": trechos,
             "aprovacao": aprovados / len(trechos)}, linhas, forcados)
