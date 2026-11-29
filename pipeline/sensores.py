"""Payloads dos sensores virtuais (contrato de dados do manual, seção 5) — seção 3.6 da especificação.

Uma mensagem por minuto, de 17:30 a 18:30, para os nós do corredor Kennedy mais `xv_floriano` e
`muricy_perneta`. Fila e CO₂ instantâneo vêm da série do cenário To-Be na janela que contém o minuto.
Os campos são exatamente os do contrato — nada além deles.
"""

import cenario

NOS_SENSORIADOS = ("floriano_kennedy", "kennedy_xv", "kennedy_muricy", "xv_floriano", "muricy_perneta")
INICIO, FIM = "17:30", "18:30"  # hora inicial inclusiva e final exclusiva
SENSORES_POR_NO = 4             # laços indutivos: 2 faixas por sentido (parada + 80 m a montante)
POSICOES_MONTANTE = 11          # 2º grupo de laços a ~80 m da linha de parada (≈ 11 veículos × 7,5 m)
COMPRIMENTO_VEIC_M = 7.5
MINIMO_PAYLOADS = 240


def _estado_laço(indice, veiculos_por_faixa, posicao, rng):
    """Laço `indice` (1 a 4): ocupado quando a fila alcança a sua posição dentro da faixa (veículos).
    Conforme o contrato de dados (Arquitetura, seção 5.1), `vehicle_speed_kmh` vale 0,0 quando `free`.
    """
    ocupado = veiculos_por_faixa >= posicao or (veiculos_por_faixa > posicao - 1 and rng.random() < veiculos_por_faixa - posicao + 1)
    velocidade = rng.uniform(0.0, 15.0) if ocupado else 0.0
    return {"sensor_id": f"sensor_indutivo_lane_{indice}", "state": "occupied" if ocupado else "free",
            "vehicle_speed_kmh": round(velocidade, 1)}


def gerar(serie_, emissoes_por_janela, rng):
    """Gera os payloads no formato do contrato. Devolve uma lista de dicionários."""
    por_janela = {l["t_min"]: l for l in serie_}
    co2_por_janela = {r["t_min"]: r["to_be"]["co2_g_por_no"] for r in emissoes_por_janela}
    inicio, fim = cenario.minutos_do_dia(INICIO), cenario.minutos_do_dia(FIM)
    payloads = []
    for t_min in range(inicio, fim):
        t_janela = t_min - t_min % cenario.JANELA_MIN
        for no_id in NOS_SENSORIADOS:
            no = por_janela[t_janela]["cenarios"]["to_be"][no_id]
            fila = no["kpis"]["fila_m"] * rng.uniform(0.9, 1.1)
            faixas = no["aproximacoes"][0]["faixas"]
            # `fila_m` (de `trafego.fila_maxima_m`) já expressa a fila máxima por faixa em metros.
            veiculos_por_faixa = fila / COMPRIMENTO_VEIC_M
            sensores = []
            for i in range(1, SENSORES_POR_NO + 1):
                posicao = ((i - 1) // faixas) * POSICOES_MONTANTE + 1
                sensores.append(_estado_laço(i, veiculos_por_faixa, posicao, rng))
            hora = cenario.horario(t_min)
            payloads.append({
                "timestamp": f"{cenario.DIA_SINTETICO}T{hora}:00Z",
                "intersection_id": f"cruzamento_{no_id}",
                "sensors": sensores,
                "instantaneous_metrics": {
                    "queue_length_meters": round(fila, 1),
                    "co2_grams_per_second": round(co2_por_janela[t_janela][no_id] / (cenario.JANELA_MIN * 60) * rng.uniform(0.9, 1.1), 1),
                },
            })
    if len(payloads) < MINIMO_PAYLOADS:
        raise ValueError(f"apenas {len(payloads)} payloads; o mínimo é {MINIMO_PAYLOADS}")
    return payloads
