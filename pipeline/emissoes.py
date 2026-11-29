"""Emissões por classe de veículo (modelo cinemático simplificado) — seção 3.4 da especificação.

Por veículo: E = e_run(v) · L_km + e_idle · d/60 + e_stop · P_parada, com
e_run(v) = e_run,30 · clamp((30/v)^0,6, 0,8, 2,5), P_parada = 1 − (1 − x)·λ e d = atraso em s.
Parado e parada só emitem CO₂; elétricos têm CO₂ tanque-à-roda zero e reportam energia em kWh.
Valores ilustrativos no estilo HBEFA/PHEMlight — não são fatores de emissão oficiais.
"""

import cenario

POLUENTES = ("co2", "co", "nox", "pm25", "pm10")
CHAVES_KG = tuple(f"{p}_kg" for p in POLUENTES)
FATOR_MIN, FATOR_MAX = 0.8, 2.5
L_KM = cenario.TRECHO_M / 1000

# classe: participação, combustível, g/km a 30 km/h (CO₂, CO, NOx, PM2.5, PM10), CO₂ g/min parado,
# CO₂ g/parada e kWh/km (None para veículos não elétricos).
FROTA = (
    {"classe": "carro_gasolina", "participacao": 0.40, "combustivel": "gasolina",
     "g_km_30": (170, 4.0, 0.10, 0.003, 0.005), "co2_g_min_parado": 22, "co2_g_parada": 30, "kwh_km": None},
    {"classe": "carro_flex", "participacao": 0.22, "combustivel": "flex",
     "g_km_30": (150, 3.5, 0.12, 0.003, 0.005), "co2_g_min_parado": 20, "co2_g_parada": 28, "kwh_km": None},
    {"classe": "moto", "participacao": 0.10, "combustivel": "gasolina",
     "g_km_30": (85, 12, 0.15, 0.010, 0.020), "co2_g_min_parado": 8, "co2_g_parada": 15, "kwh_km": None},
    {"classe": "van_diesel", "participacao": 0.10, "combustivel": "diesel",
     "g_km_30": (230, 0.6, 0.85, 0.050, 0.060), "co2_g_min_parado": 12, "co2_g_parada": 45, "kwh_km": None},
    {"classe": "caminhao_diesel", "participacao": 0.03, "combustivel": "diesel",
     "g_km_30": (650, 1.5, 4.00, 0.100, 0.120), "co2_g_min_parado": 30, "co2_g_parada": 150, "kwh_km": None},
    {"classe": "carro_hibrido", "participacao": 0.08, "combustivel": "híbrido",
     "g_km_30": (110, 2.5, 0.08, 0.002, 0.003), "co2_g_min_parado": 8, "co2_g_parada": 12, "kwh_km": None},
    {"classe": "carro_eletrico", "participacao": 0.02, "combustivel": "elétrico",
     "g_km_30": (0, 0, 0, 0, 0), "co2_g_min_parado": 0, "co2_g_parada": 0, "kwh_km": 0.15},
    {"classe": "onibus_diesel", "participacao": 0.04, "combustivel": "diesel",
     "g_km_30": (1100, 3.0, 8.00, 0.150, 0.170), "co2_g_min_parado": 60, "co2_g_parada": 250, "kwh_km": None},
    {"classe": "onibus_eletrico", "participacao": 0.01, "combustivel": "elétrico",
     "g_km_30": (0, 0, 0, 0, 0), "co2_g_min_parado": 0, "co2_g_parada": 0, "kwh_km": 1.3},
)

PESADOS = ("van_diesel", "caminhao_diesel", "onibus_diesel", "onibus_eletrico")
P_PESADOS_PCT = 100 * sum(c["participacao"] for c in FROTA if c["classe"] in PESADOS)

# Cenário extra "To-Be + ônibus elétricos": mesmo tráfego do To-Be, com toda a frota de ônibus a diesel
# substituída por ônibus elétricos a bateria (a participação de ônibus na frota não muda).
CENARIO_ELETRICO = "to_be_eletrico"
CENARIO_ELETRICO_BASE = "to_be"
CENARIO_ELETRICO_NOME = "To-Be + ônibus elétricos"
CENARIO_ELETRICO_DESCRICAO = (
    "Mesmo tráfego e mesma sinalização do To-Be, com 100 % dos ônibus a diesel substituídos por "
    "ônibus elétricos a bateria. Os elétricos não emitem no escapamento; a energia consumida é "
    "convertida em CO₂ indireto pelo fator médio da matriz elétrica brasileira.")
# Fator de emissão médio do Sistema Interligado Nacional, ordem de grandeza dos fatores publicados pelo
# MCTI (matriz majoritariamente renovável). Valor ilustrativo, usado só para o CO₂ indireto.
FATOR_CO2_REDE_KG_KWH = 0.04


def _eletrificar(frota_):
    diesel = next(c for c in frota_ if c["classe"] == "onibus_diesel")["participacao"]
    saida = []
    for c in frota_:
        c = dict(c)
        if c["classe"] == "onibus_diesel":
            c["participacao"] = 0.0
        elif c["classe"] == "onibus_eletrico":
            c["participacao"] += diesel
        saida.append(c)
    return tuple(saida)


FROTA_ELETRIFICADA = _eletrificar(FROTA)
ONIBUS_CONVERTIDOS_PCT = 100 * next(c for c in FROTA if c["classe"] == "onibus_diesel")["participacao"]

for _frota in (FROTA, FROTA_ELETRIFICADA):
    if abs(sum(c["participacao"] for c in _frota) - 1.0) > 1e-9:
        raise ValueError("participação da frota não soma 100 %")


def fator_velocidade(v_kmh):
    """Fator cinemático (30/v)^0,6, limitado ao intervalo [0,8; 2,5]."""
    if v_kmh <= 0:
        raise ValueError("velocidade nula: fator de emissão indefinido")
    return min(FATOR_MAX, max(FATOR_MIN, (30 / v_kmh) ** 0.6))


def agregado_vazio():
    """Estrutura de agregação: totais em kg (energia em kWh) e a mesma quebra por classe."""
    por_classe = {c["classe"]: dict.fromkeys(CHAVES_KG, 0.0) | {"energia_kwh": 0.0} for c in FROTA}
    return dict.fromkeys(CHAVES_KG, 0.0) | {"energia_kwh": 0.0, "veiculo_km": 0.0, "por_classe": por_classe}


def somar(destino, origem):
    """Soma in place um agregado em outro (totais e por classe)."""
    destino["energia_kwh"] += origem["energia_kwh"]
    destino["veiculo_km"] += origem["veiculo_km"]
    for chave in CHAVES_KG:
        destino[chave] += origem[chave]
    for classe, valores in origem["por_classe"].items():
        for chave, valor in valores.items():
            destino["por_classe"][classe][chave] += valor


def emite_aproximacao(aprox, horas, frota_=FROTA):
    """Emissões de uma aproximação durante `horas` (E × veículos que passaram), por classe, em kg e kWh."""
    fator = fator_velocidade(aprox["velocidade_kmh"])
    total = agregado_vazio()
    for classe in frota_:
        veiculos = aprox["vazao_vph"] * horas * classe["participacao"]
        atraso = aprox["atraso_onibus_s"] if classe["classe"].startswith("onibus") else aprox["atraso_s"]
        gramas = [g * fator * L_KM for g in classe["g_km_30"]]
        gramas[0] += classe["co2_g_min_parado"] * atraso / 60 + classe["co2_g_parada"] * aprox["p_parada"]
        energia = 0.0 if classe["kwh_km"] is None else classe["kwh_km"] * L_KM
        por_classe = total["por_classe"][classe["classe"]]
        for i, chave in enumerate(CHAVES_KG):
            kg = gramas[i] * veiculos / 1000
            total[chave] += kg
            por_classe[chave] += kg
        por_classe["energia_kwh"] += energia * veiculos
        total["energia_kwh"] += energia * veiculos
        total["veiculo_km"] += veiculos * L_KM
    return total


def calcular(serie_):
    """Emissões por janela e, por cenário, por pico (manhã, tarde) e por dia.

    Devolve (por_janela, cenarios). Cada registro de por_janela traz ainda o CO₂ de cada nó na janela
    (em gramas), usado para os payloads de sensores; `cenarios` é o contrato `emissoes.cenarios`.
    """
    por_janela = []
    for linha in serie_:
        registro = {"horario": linha["horario"], "t_min": linha["t_min"]}
        for cenario_id in cenario.CENARIOS:
            total = agregado_vazio()
            co2_g_por_no = {}
            for no in linha["cenarios"][cenario_id].values():
                if "aproximacoes" not in no:
                    continue
                co2_no = 0.0
                for aprox in no["aproximacoes"]:
                    parcial = emite_aproximacao(aprox, cenario.JANELA_MIN / 60)
                    somar(total, parcial)
                    co2_no += parcial["co2_kg"] * 1000
                co2_g_por_no[no["id"]] = co2_no
            registro[cenario_id] = total | {"co2_g_por_no": co2_g_por_no}
        por_janela.append(registro)

    cenarios = {}
    for cenario_id in cenario.CENARIOS:
        cenarios[cenario_id] = {"dia": agregado_vazio()}
        for registro in por_janela:
            somar(cenarios[cenario_id]["dia"], registro[cenario_id])
        for pico_id in cenario.PICOS:
            pico = agregado_vazio()
            for registro in por_janela:
                if registro["t_min"] in cenario.janelas_do_pico(pico_id):
                    somar(pico, registro[cenario_id])
            cenarios[cenario_id][pico_id] = pico
    cenarios[CENARIO_ELETRICO] = _cenario_frota(serie_, CENARIO_ELETRICO_BASE, FROTA_ELETRIFICADA)
    for agregado in cenarios.values():
        for janela in agregado.values():
            janela["co2_indireto_kg"] = janela["energia_kwh"] * FATOR_CO2_REDE_KG_KWH
    return por_janela, cenarios


def _cenario_frota(serie_, cenario_base, frota_):
    """Dia e picos de um cenário que reaproveita o tráfego de `cenario_base` com outra composição de frota."""
    por_janela = []
    for linha in serie_:
        total = agregado_vazio()
        for no in linha["cenarios"][cenario_base].values():
            for aprox in no.get("aproximacoes", ()):
                somar(total, emite_aproximacao(aprox, cenario.JANELA_MIN / 60, frota_))
        por_janela.append((linha["t_min"], total))
    saida = {"dia": agregado_vazio()}
    for _, total in por_janela:
        somar(saida["dia"], total)
    for pico_id in cenario.PICOS:
        saida[pico_id] = agregado_vazio()
        for t_min, total in por_janela:
            if t_min in cenario.janelas_do_pico(pico_id):
                somar(saida[pico_id], total)
    return saida


def frota():
    """Frota sintética no formato do contrato `emissoes.frota`."""
    return [{"classe": c["classe"], "participacao": c["participacao"], "combustivel": c["combustivel"]} for c in FROTA]
