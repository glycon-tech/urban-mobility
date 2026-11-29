"""Cenário base do mock: rede viária esquemática, demanda e discretização temporal.

Corresponde à seção 3.1 da especificação. Todos os valores são sintéticos e ilustrativos —
não são medições reais. Só usa biblioteca padrão do Python.
"""

SEED_PADRAO = 42
DIA_SINTETICO = "2026-08-21"  # dia útil de referência dos payloads e da telemetria

# Horizonte: 06:00–22:00 em janelas de 15 min (64 janelas). t_min conta minutos desde 00:00.
HORA_INICIO = 6
HORA_FIM = 22
JANELA_MIN = 15
N_JANELAS = (HORA_FIM - HORA_INICIO) * 60 // JANELA_MIN

TRECHO_M = 300.0          # comprimento do trecho por aproximação
V_LIVRE_KMH = 40.0        # velocidade livre
S_ATURACAO_VPH_FAIXA = 1800  # fluxo de saturação por faixa
FRACAO_HORA_PICO = 0.10   # fração do VPD que ocorre na hora-pico
PARTICAO_SENTIDO = 0.5    # repartição equilibrada do VPD bidirecional entre os dois sentidos
ONIBUS_CORREDOR_POR_H = {"pico": 40, "fora_pico": 25}

# Perfil horário: fração do volume da hora-pico, interpolada linearmente entre os nós.
PERFIL_HORARIO = (
    ("06:00", 0.45), ("06:30", 0.75), ("07:00", 0.95), ("07:30", 1.00),
    ("08:00", 0.97), ("08:30", 0.85), ("09:00", 0.65), ("12:00", 0.70),
    ("17:00", 0.85), ("17:45", 0.93), ("18:00", 0.92), ("19:00", 0.70),
    ("21:00", 0.50), ("22:00", 0.40),
)

PICOS = {
    "pico_manha": {"nome": "Pico da manhã", "inicio": "06:30", "fim": "09:00"},
    "pico_tarde": {"nome": "Pico da tarde", "inicio": "17:00", "fim": "19:00"},
}

CENARIOS = {"as_is": "As-Is — tempo fixo", "to_be": "To-Be — adaptativo + prioridade BRT"}

# Demanda VPD bidirecional em dia útil por eixo (ilustrativa). Mariano Torres e Tourinho são as duas
# pernas do mesmo eixo e compartilham o valor dele.
VPD_EIXOS = {
    "Av. Pres. Kennedy": 32000,
    "Av. Mal. Floriano Peixoto": 26000,
    "Alameda Dr. Muricy / Martim Afonso": 22000,
    "Av. Mário Tourinho / Rua Mariano Torres": 19000,
    "Rua XV de Novembro": 4000,
}

# Vias do mock: VPD, faixas por sentido e extremos esquemáticos. Vias locais têm VPD próprio, ilustrativo.
VIAS = {
    "kennedy": {"nome": "Av. Pres. Kennedy", "vpd": VPD_EIXOS["Av. Pres. Kennedy"], "faixas": 2,
                "extremos": ("Praça Zacarias", "Alameda Dr. Muricy")},
    "floriano": {"nome": "Av. Mal. Floriano Peixoto", "vpd": VPD_EIXOS["Av. Mal. Floriano Peixoto"], "faixas": 2,
                 "extremos": ("Praça Tiradentes", "Praça Zacarias")},
    "muricy": {"nome": "Alameda Dr. Muricy / Martim Afonso", "vpd": VPD_EIXOS["Alameda Dr. Muricy / Martim Afonso"], "faixas": 2,
               "extremos": ("Av. Pres. Kennedy", "Av. Mário Tourinho")},
    "mariano_torres": {"nome": "Rua Mariano Torres", "vpd": VPD_EIXOS["Av. Mário Tourinho / Rua Mariano Torres"], "faixas": 2,
                       "extremos": ("Praça Tiradentes", "Av. Mário Tourinho")},
    "tourinho": {"nome": "Av. Mário Tourinho", "vpd": VPD_EIXOS["Av. Mário Tourinho / Rua Mariano Torres"], "faixas": 2,
                 "extremos": ("Rua Mariano Torres", "Alameda Dr. Muricy")},
    "xv": {"nome": "Rua XV de Novembro (calçadão, acesso restrito)", "vpd": VPD_EIXOS["Rua XV de Novembro"], "faixas": 1,
           "extremos": ("Praça Tiradentes", "Praça Rui Barbosa")},
    "perneta": {"nome": "Rua Emiliano Perneta (via local)", "vpd": 6000, "faixas": 1,
                "extremos": ("Alameda Dr. Muricy", "Rua XV de Novembro")},
}

VIAS_LIMITE = (
    {"nome": "Av. Pres. Kennedy", "lado": "nordeste"},
    {"nome": "Alameda Dr. Muricy / Martim Afonso", "lado": "sudeste"},
    {"nome": "Av. Mário Tourinho / Rua Mariano Torres", "lado": "sudoeste"},
    {"nome": "Av. Mal. Floriano Peixoto", "lado": "noroeste"},
    {"nome": "Calçadão da Rua XV de Novembro", "lado": "eixo diagonal (Praça Tiradentes → Praça Rui Barbosa)"},
)

# Eixos semafóricos por nó: eixo A e eixo B disputam o verde (2 fases). As coordenadas são
# esquemáticas (0–100, x→leste, y→norte).
NOS = (
    {"id": "floriano_mariano", "nome": "Av. Mal. Floriano Peixoto × Rua Mariano Torres (Praça Tiradentes)",
     "x": 8, "y": 30, "corredor_brt": False, "tipo": "veicular",
     "eixos": {"A": "floriano", "B": "mariano_torres"}},
    {"id": "xv_floriano", "nome": "Rua XV de Novembro (calçadão) × Av. Mal. Floriano Peixoto",
     "x": 17, "y": 63, "corredor_brt": False, "tipo": "veicular",
     "eixos": {"A": "floriano", "B": "xv"}},
    {"id": "floriano_kennedy", "nome": "Av. Mal. Floriano Peixoto × Av. Pres. Kennedy (Praça Zacarias)",
     "x": 25, "y": 92, "corredor_brt": True, "tipo": "veicular",
     "eixos": {"A": "kennedy", "B": "floriano"}},
    {"id": "kennedy_xv", "nome": "Av. Pres. Kennedy × Rua XV de Novembro (Praça Rui Barbosa)",
     "x": 88, "y": 76, "corredor_brt": True, "tipo": "veicular",
     "eixos": {"A": "kennedy", "B": "xv"}},
    {"id": "kennedy_muricy", "nome": "Av. Pres. Kennedy × Alameda Dr. Muricy",
     "x": 95, "y": 62, "corredor_brt": True, "tipo": "veicular",
     "eixos": {"A": "kennedy", "B": "muricy"}},
    {"id": "muricy_perneta", "nome": "Alameda Dr. Muricy × Rua Emiliano Perneta",
     "x": 72, "y": 35, "corredor_brt": False, "tipo": "veicular",
     "eixos": {"A": "muricy", "B": "perneta"}},
    {"id": "muricy_tourinho", "nome": "Alameda Dr. Muricy / Martim Afonso × Av. Mário Tourinho",
     "x": 78, "y": 8, "corredor_brt": False, "tipo": "veicular",
     "eixos": {"A": "muricy", "B": "tourinho"}},
    {"id": "tourinho_mariano", "nome": "Av. Mário Tourinho × Rua Mariano Torres",
     "x": 18, "y": 10, "corredor_brt": False, "tipo": "veicular",
     "eixos": {"A": "tourinho", "B": "mariano_torres"}},
    {"id": "xv_candido", "nome": "Rua XV de Novembro × Rua Cândido Lopes (calçadão — só pedestres/ciclistas)",
     "x": 50, "y": 50, "corredor_brt": False, "tipo": "calçadão", "eixos": {}},
)

CORREDORES = ({"id": "kennedy", "nome": "Corredor Kennedy", "via": "kennedy",
               "nos": [n["id"] for n in NOS if n["corredor_brt"]]},)

# Malha esquemática: cada via-limite do quadrilátero como uma polilinha entre os nós por onde passa.
TRACADOS_MALHA = (
    {"id": "floriano", "nome": "Av. Mal. Floriano Peixoto",
     "vpd": VPD_EIXOS["Av. Mal. Floriano Peixoto"], "corredor_brt": False,
     "nos": ("floriano_mariano", "xv_floriano", "floriano_kennedy")},
    {"id": "kennedy", "nome": "Av. Pres. Kennedy",
     "vpd": VPD_EIXOS["Av. Pres. Kennedy"], "corredor_brt": True,
     "nos": ("floriano_kennedy", "kennedy_xv", "kennedy_muricy")},
    {"id": "muricy", "nome": "Alameda Dr. Muricy / Martim Afonso",
     "vpd": VPD_EIXOS["Alameda Dr. Muricy / Martim Afonso"], "corredor_brt": False,
     "nos": ("kennedy_muricy", "muricy_perneta", "muricy_tourinho")},
    {"id": "mariano_tourinho", "nome": "Av. Mário Tourinho / Rua Mariano Torres",
     "vpd": VPD_EIXOS["Av. Mário Tourinho / Rua Mariano Torres"], "corredor_brt": False,
     "nos": ("muricy_tourinho", "tourinho_mariano", "floriano_mariano")},
    {"id": "xv", "nome": "Calçadão da Rua XV de Novembro",
     "vpd": VPD_EIXOS["Rua XV de Novembro"], "corredor_brt": False,
     "nos": ("floriano_mariano", "xv_candido", "kennedy_xv")},
)

_NO_POR_ID = {n["id"]: n for n in NOS}


def minutos_do_dia(horario):
    """Converte "HH:MM" em minutos desde 00:00."""
    horas, minutos = (int(parte) for parte in horario.split(":"))
    return horas * 60 + minutos


def horario(t_min):
    """Converte minutos desde 00:00 em "HH:MM"."""
    total = int(t_min)
    return f"{total // 60:02d}:{total % 60:02d}"


def janelas():
    """Lista das 64 janelas de 15 min, com horário de início e t_min."""
    inicio = minutos_do_dia("06:00")
    return ({"t_min": inicio + i * JANELA_MIN, "horario": horario(inicio + i * JANELA_MIN)} for i in range(N_JANELAS))


def perfil(t_min):
    """Fração do volume da hora-pico no instante t_min (interpolação linear entre os nós)."""
    for (h0, f0), (h1, f1) in zip(PERFIL_HORARIO, PERFIL_HORARIO[1:]):
        t0, t1 = minutos_do_dia(h0), minutos_do_dia(h1)
        if t0 <= t_min <= t1:
            return f0 + (f1 - f0) * (t_min - t0) / (t1 - t0)
    raise ValueError(f"t_min={t_min} fora do perfil horário (06:00–22:00)")


def pico_da_janela(t_min):
    """Identificador do pico que contém o início da janela, ou None fora dos picos."""
    for pico_id, pico in PICOS.items():
        if minutos_do_dia(pico["inicio"]) <= t_min < minutos_do_dia(pico["fim"]):
            return pico_id
    return None


def janelas_do_pico(pico_id):
    """t_min das janelas cujo início cai dentro do pico."""
    if pico_id not in PICOS:
        raise KeyError(f"pico desconhecido: {pico_id}")
    pico = PICOS[pico_id]
    return [j["t_min"] for j in janelas()
            if minutos_do_dia(pico["inicio"]) <= j["t_min"] < minutos_do_dia(pico["fim"])]


def nos_veiculares():
    return [n for n in NOS if n["tipo"] == "veicular"]


def aproximacoes(no):
    """Aproximações de um nó veicular: um sentido da via por eixo (os dois sentidos do eixo
    compartilham a mesma fase)."""
    if no["tipo"] != "veicular":
        raise ValueError(f"o nó {no['id']} não tem aproximações veiculares")
    lista = []
    for eixo, via_id in no["eixos"].items():
        via = VIAS[via_id]
        for i, sentido in enumerate(via["extremos"]):
            saida = via["extremos"][1 - i]
            lista.append({"id": f"{no['id']}_{eixo}_{i + 1}", "eixo": eixo, "via": via_id,
                          "sentido": f"{sentido} → {saida}", "faixas": via["faixas"]})
    return lista


def demanda_vph(aprox, frac_perfil):
    """Fluxo demandado (veíc/h) numa aproximação para a fração de perfil dada."""
    return VIAS[aprox["via"]]["vpd"] * PARTICAO_SENTIDO * FRACAO_HORA_PICO * frac_perfil


def onibus_por_h(t_min):
    """Ônibus por hora e por sentido no corredor Kennedy (pico: 40, fora do pico: 25)."""
    return ONIBUS_CORREDOR_POR_H["pico" if pico_da_janela(t_min) is not None else "fora_pico"]


def malha_viaria_geojson():
    """GeoJSON esquemático: apenas as vias-limite do quadrilátero, como linhas."""
    features = []
    for tracado in TRACADOS_MALHA:
        features.append({
            "type": "Feature",
            "geometry": {"type": "LineString",
                         "coordinates": [[_NO_POR_ID[n]["x"], _NO_POR_ID[n]["y"]] for n in tracado["nos"]]},
            "properties": {"id": tracado["id"], "nome": tracado["nome"], "vpd_dia_util": tracado["vpd"],
                           "corredor_brt": tracado["corredor_brt"],
                           "origem": "sintético — coordenadas esquemáticas, não georreferenciadas"},
        })
    return {"type": "FeatureCollection",
            "metadata": {"titulo": "Malha viária esquemática do Quadrilátero Central de Curitiba",
                         "coordenadas": "esquemáticas, x→leste, y→norte, escala 0–100",
                         "aviso": "Dados sintéticos gerados por pipeline mock — não são medições reais."},
            "features": features}


def telemetria_onibus(serie, rng):
    """Telemetria GPS sintética dos ônibus do corredor (estilo URBS), observada no As-Is durante
    o pico da tarde. Retorna lista de dicionários (linhas do CSV)."""
    linhas = ("Ligeirinho Centenário", "Ligeirinho Sta. Felicidade", "Ligeirinho Capão Raso",
              "Expresso Circular Centro", "Bi-articulado Eixo Sul")
    nos_corredor = [n for n in nos_veiculares() if n["corredor_brt"]]
    registros = []
    veiculo = 0
    for janela in serie:
        if janela["t_min"] not in janelas_do_pico("pico_tarde"):
            continue
        for no in nos_corredor:
            for aprox in janela["cenarios"]["as_is"][no["id"]]["aproximacoes"]:
                if aprox["via"] != CORREDORES[0]["via"]:
                    continue
                veiculos = onibus_por_h(janela["t_min"]) * JANELA_MIN / 60  # por sentido na janela
                for _ in range(int(veiculos)):
                    veiculo += 1
                    atraso = aprox["atraso_onibus_s"] * rng.uniform(0.6, 1.5)
                    t_livre = TRECHO_M / (V_LIVRE_KMH / 3.6)
                    registros.append({
                        "horario": janela["horario"], "linha": rng.choice(linhas),
                        "veiculo": f"OB{veiculo:04d}", "no_id": no["id"], "sentido": aprox["sentido"],
                        "x": round(no["x"] + rng.uniform(-1.5, 1.5), 2),
                        "y": round(no["y"] + rng.uniform(-1.5, 1.5), 2),
                        "velocidade_kmh": round(V_LIVRE_KMH * t_livre / (t_livre + atraso), 1),
                        "atraso_s": round(atraso, 1),
                    })
    return registros

