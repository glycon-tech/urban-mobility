"""Publicação: grava os artefatos em `data/` e o bundle `dashboard/dados.js` (seção 4 da especificação).

Os JSON/CSV de `data/` são a fonte da verdade; `dados.js` reúne as mesmas chaves num único
`window.DADOS = {...};` para o dashboard abrir por file:// sem servidor.
"""

import csv
import json
import os
from datetime import datetime, timezone
from pathlib import Path

import acustica
import cenario
import controle
import emissoes
import trafego

RAIZ = Path(__file__).resolve().parent.parent
PASTA_DADOS = RAIZ / "data"
AVISO = "Dados sintéticos gerados por pipeline mock — não são medições reais."
CASAS_DECIMAIS = 2

# Atuações do controlador To-Be por hora: atualizações de plano (uma por janela), recalls de pedestres
# nos cruzamentos com o calçadão e detecções de ciclistas por câmera (valores ilustrativos).
ATUALIZACOES_DE_PLANO_POR_H = 60 // cenario.JANELA_MIN
RECALLS_PEDESTRE_POR_H = 20
DETECOES_CICLISTA_POR_H = 20

ARQUITETURA = {
    "camadas": [
        {"id": 1, "nome": "Fontes de dados",
         "responsabilidade": "Dados abertos URBS (linhas, itinerários, telemetria GPS dos ônibus), IPPUC (shapefiles viários, contagens VPD), contagens manuais, medições de ruído",
         "tecnologias": "CSV/GeoJSON sintéticos"},
        {"id": 2, "nome": "Ingestão",
         "responsabilidade": "Download, limpeza, padronização e versionamento dos dados brutos em zona curada",
         "tecnologias": "Python + pandas/geopandas; Parquet/GeoJSON"},
        {"id": 3, "nome": "Simulação",
         "responsabilidade": "Rede viária (netconvert a partir de OSM/IPPUC), demanda por período, cenários As-Is/To-Be; TraCI como barramento em tempo real",
         "tecnologias": "Modelo de filas + teoria de tráfego (Webster)"},
        {"id": 4, "nome": "Controle",
         "responsabilidade": "Gerenciador semafórico Python via TraCI: max-pressure por ocupação, prioridade BRT, fases de pedestres/ciclistas",
         "tecnologias": "pipeline/controle.py"},
        {"id": 5, "nome": "Sensoriamento virtual (Automação)",
         "responsabilidade": "Nós IoT (Wokwi/Node-RED) publicando estado dos sensores; laço de malha fechada com o controlador",
         "tecnologias": "payloads MQTT no contrato do manual"},
        {"id": 6, "nome": "Emissões e acústica (Mecânica)",
         "responsabilidade": "Classes de emissão do SUMO (PHEMlight/HBEFA), perfil da frota, modelo de propagação de ruído",
         "tecnologias": "Modelo cinemático simplificado + modelo acústico semi-empírico"},
        {"id": 7, "nome": "Analytics / streaming",
         "responsabilidade": "Coletor MQTT → armazenamento de séries → cálculo de KPIs por janela",
         "tecnologias": "pipeline/executar.py agrega e publica"},
        {"id": 8, "nome": "Apresentação",
         "responsabilidade": "Dashboard HTML em tempo real: KPIs, mapa, emissões, ruído, stream de sensores, marcos",
         "tecnologias": "dashboard/index.html"},
    ],
    "fluxos": [
        {"de": 1, "para": 2, "dado": "arquivos brutos (VPD, telemetria, malha)", "protocolo": "arquivos CSV/GeoJSON"},
        {"de": 2, "para": 3, "dado": "demanda por janela e rede viária", "protocolo": "arquivos curados"},
        {"de": 5, "para": 4, "dado": "ocupação dos laços, presença de pedestres/ciclistas, ETA dos ônibus",
         "protocolo": "MQTT …/sensors, …/presence, …/brt"},
        {"de": 4, "para": 3, "dado": "troca de fase", "protocolo": "TraCI"},
        {"de": 3, "para": 7, "dado": "fila, atraso e emissões instantâneas", "protocolo": "TraCI/tripinfo + MQTT …/metrics"},
        {"de": 6, "para": 7, "dado": "emissões e L_eq", "protocolo": "chamada dos modelos (emissoes.py, acustica.py)"},
        {"de": 7, "para": 8, "dado": "KPIs agregados por janela", "protocolo": "dados.js"},
    ],
}


# ---------------------------------------------------------------- escrita de arquivos

def _arredonda(valor):
    """Arredonda a 2 casas, preservando valores com representação exata de 3 casas (ex.: 0,875)."""
    duas = round(valor, CASAS_DECIMAIS)
    return duas if duas == valor or round(valor, CASAS_DECIMAIS + 1) != valor else valor


def _norm(obj):
    """Converte para JSON puro, arredondando os floats."""
    if isinstance(obj, float):
        return _arredonda(obj)
    if isinstance(obj, dict):
        return {str(chave): _norm(valor) for chave, valor in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_norm(item) for item in obj]
    return obj


def escrever_json(caminho, obj):
    caminho.write_text(json.dumps(_norm(obj), ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def escrever_jsonl(caminho, lista):
    with caminho.open("w", encoding="utf-8") as arquivo:
        for item in lista:
            arquivo.write(json.dumps(_norm(item), ensure_ascii=False) + "\n")


def escrever_csv(caminho, linhas):
    if not linhas:
        raise ValueError(f"nenhuma linha para gravar em {caminho.name}")
    with caminho.open("w", encoding="utf-8", newline="") as arquivo:
        escritor = csv.DictWriter(arquivo, fieldnames=list(linhas[0]), lineterminator="\n")
        escritor.writeheader()
        escritor.writerows(_norm(linhas))


# ---------------------------------------------------------------- blocos do contrato

def _gerado_em():
    """Instante da geração; com SOURCE_DATE_EPOCH definido, usa esse instante e a saída fica reprodutível."""
    epoca = os.environ.get("SOURCE_DATE_EPOCH")
    instante = datetime.fromtimestamp(int(epoca), tz=timezone.utc) if epoca else datetime.now()
    return instante.astimezone().isoformat(timespec="seconds")


def meta(seed):
    return {
        "projeto": "Fluxo Central — CPS de mobilidade urbana para o Quadrilátero Central de Curitiba",
        "universidade": "UTFPR", "disciplina": "Ciências do Ambiente 2026/1",
        "gerado_em": _gerado_em(),
        "seed": seed, "aviso": AVISO,
        "cenarios": [{"id": cid, "nome": nome} for cid, nome in cenario.CENARIOS.items()],
        "janelas_pico": [{"id": pid, "nome": p["nome"], "inicio": p["inicio"], "fim": p["fim"]}
                         for pid, p in cenario.PICOS.items()],
    }


def rede():
    return {
        "vias_limite": list(cenario.VIAS_LIMITE),
        "nos": [{k: n[k] for k in ("id", "nome", "x", "y", "corredor_brt", "tipo")} for n in cenario.NOS],
        "corredores": [{"id": c["id"], "nome": c["nome"], "nos": c["nos"]} for c in cenario.CORREDORES],
        "coordenadas": "esquemáticas, x→leste, y→norte, escala 0–100",
    }


CAMPOS_NO = trafego.KPIs_REDE + ("x_grau_sat", "ciclo_s", "verde_a_s", "verde_b_s")


def _nos_veiculares(resultado_no):
    return [no for no in resultado_no.values() if "kpis" in no]


def registros_serie(serie_):
    """128 registros: 64 janelas × 2 cenários, no formato do contrato `serie`."""
    saida = []
    for linha in serie_:
        for cenario_id in cenario.CENARIOS:
            resultado = linha["cenarios"][cenario_id]
            rede_kpis = trafego.kpis_rede(_nos_veiculares(resultado))
            saida.append({
                "horario": linha["horario"], "t_min": linha["t_min"], "cenario": cenario_id,
                "rede": {k: rede_kpis[k] for k in trafego.KPIs_REDE + ("vazao_vph",)},
                "nos": {no_id: ({k: no["kpis"][k] for k in CAMPOS_NO} if "kpis" in no else dict(no))
                        for no_id, no in resultado.items()},
            })
    return saida


def brt(serie_):
    """KPIs do corredor BRT por janela e cenário (médias dos três nós do corredor)."""
    saida = []
    for linha in serie_:
        for cenario_id in cenario.CENARIOS:
            nos = [no for no in _nos_veiculares(linha["cenarios"][cenario_id]) if no["kpis"]["espera_onibus_s"] is not None]
            saida.append({
                "horario": linha["horario"], "cenario": cenario_id,
                "onibus_priorizados": sum(no["kpis"]["onibus_priorizados"] for no in nos),
                "espera_media_s": sum(no["kpis"]["espera_onibus_s"] for no in nos) / len(nos),
                "atraso_medio_onibus_s": sum(no["kpis"]["atraso_onibus_s"] for no in nos) / len(nos),
            })
    return saida


def controle_dados(serie_):
    """Plano de cada nó, atuações por hora e resultado da prioridade BRT ao longo do dia."""
    pico = max(serie_, key=lambda linha: linha["fracao_perfil"])  # janela de maior demanda (07:30)
    janelas_brt = cenario.janelas_do_pico("pico_manha") + cenario.janelas_do_pico("pico_tarde")
    nos = []
    for no in cenario.nos_veiculares():
        asis, tobe = (pico["cenarios"][c][no["id"]]["kpis"] for c in ("as_is", "to_be"))
        # Atuações To-Be por hora: atualizações de plano, priorizações BRT nas janelas de pico
        # (convertidas para base horária) e recalls de pedestres nos cruzamentos com o calçadão.
        priorizados_pico = max(linha["cenarios"]["to_be"][no["id"]]["kpis"]["onibus_priorizados"]
                               for linha in serie_ if linha["t_min"] in janelas_brt)
        atuacoes = ATUALIZACOES_DE_PLANO_POR_H * (1 + priorizados_pico)
        if "xv" in no["eixos"].values():
            atuacoes += RECALLS_PEDESTRE_POR_H
        nos.append({
            "id": no["id"],
            "fases": {"a": cenario.VIAS[no["eixos"]["A"]]["nome"], "b": cenario.VIAS[no["eixos"]["B"]]["nome"]},
            "plano_asis": {k: asis[k] for k in ("ciclo_s", "verde_a_s", "verde_b_s")},
            "plano_tobe_pico": {k: tobe[k] for k in ("ciclo_s", "verde_a_s", "verde_b_s")},
            "atuacoes_por_h": atuacoes,
            "onibus_priorizados_dia": sum(linha["cenarios"]["to_be"][no["id"]]["kpis"]["onibus_priorizados"] for linha in serie_),
            "espera_onibus_s": ({"as_is": asis["espera_onibus_s"], "to_be": tobe["espera_onibus_s"]}
                                if asis["espera_onibus_s"] is not None else {"as_is": None, "to_be": None}),
        })

    # Nó do calçadão: fase A = pedestres, fase B = ciclistas.
    calcadao = {c: controle.plano_calcadao(c) for c in cenario.CENARIOS}
    nos.append({
        "id": trafego.NO_CALCADAO, "fases": {"a": "pedestres (Calçadão da XV)", "b": "ciclistas"},
        "plano_asis": {"ciclo_s": calcadao["as_is"]["ciclo_s"], "verde_a_s": calcadao["as_is"]["verde_pedestre_s"],
                       "verde_b_s": calcadao["as_is"]["verde_ciclista_s"]},
        "plano_tobe_pico": {"ciclo_s": calcadao["to_be"]["ciclo_s"], "verde_a_s": calcadao["to_be"]["verde_pedestre_s"],
                            "verde_b_s": calcadao["to_be"]["verde_ciclista_s"]},
        "atuacoes_por_h": ATUALIZACOES_DE_PLANO_POR_H + RECALLS_PEDESTRE_POR_H + DETECOES_CICLISTA_POR_H,
        "onibus_priorizados_dia": 0,
        "espera_onibus_s": {"as_is": None, "to_be": None},
    })
    return {"algoritmo": controle.ALGORITMO, "topicos_mqtt": [dict(t) for t in controle.TOPICOS_MQTT], "nos": nos}


def eletrificacao():
    """Descrição do cenário extra; os números ficam em emissoes.cenarios e ruido.nos[].leq_dba."""
    return {"id": emissoes.CENARIO_ELETRICO, "base": emissoes.CENARIO_ELETRICO_BASE,
            "nome": emissoes.CENARIO_ELETRICO_NOME, "descricao": emissoes.CENARIO_ELETRICO_DESCRICAO,
            "onibus_convertidos_pct_frota": emissoes.ONIBUS_CONVERTIDOS_PCT,
            "fator_co2_rede_kg_kwh": emissoes.FATOR_CO2_REDE_KG_KWH,
            "p_pesados_ruido_pct": {"base": emissoes.P_PESADOS_PCT, "eletrico": acustica.P_PESADOS_ELETRICO_PCT},
            "hipoteses": [
                "O tráfego, os planos semafóricos e a prioridade BRT são os do To-Be.",
                "Todos os ônibus a diesel viram ônibus elétricos a bateria; a participação de ônibus na frota não muda.",
                "Ônibus elétricos não emitem no escapamento; a energia vira CO₂ indireto pelo fator médio da rede.",
                "No modelo de ruído, os ônibus convertidos deixam de contar como veículos pesados.",
                "Não inclui emissões de fabricação das baterias nem o custo da frota e da recarga."]}


def ruido_dados(leq_por_pico):
    return {"modelo": acustica.MODELO, "d_m": acustica.D_M, "l_residual_dba": acustica.L_RESIDUAL_DBA,
            "limite_nbr10151_dba": acustica.LIMITE_NBR10151_DBA,
            "nos": [{"id": no["id"], "nome": no["nome"],
                     "leq_dba": {c: {p: leq_por_pico[p][c][no["id"]] for p in cenario.PICOS}
                                 for c in (*cenario.CENARIOS, emissoes.CENARIO_ELETRICO)}}
                    for no in cenario.nos_veiculares()]}


def marcos(kpis_pico, calibracao, emissoes_cenarios, ruido, controle_json, payloads, serie_, simulacao_controle):
    """Marcos M1–M4 (CDIO) com evidências calculadas pelo pipeline."""
    manha, tarde = kpis_pico["pico_manha"], kpis_pico["pico_tarde"]

    def variacao(kpis, kpi):
        return round(trafego.variacao_percentual(kpis["as_is"][kpi], kpis["to_be"][kpi]), 1)

    def leq_media(cenario_id):
        return round(sum(no["leq_dba"][cenario_id]["pico_tarde"] for no in ruido["nos"]) / len(ruido["nos"]), 1)

    def co2_dia(cenario_id):
        return round(emissoes_cenarios[cenario_id]["dia"]["co2_kg"], 1)

    def espera_pedestre(cenario_id):
        return serie_[0]["cenarios"][cenario_id][trafego.NO_CALCADAO]["espera_pedestre_s"]

    aprovados = sum(t["aprovado"] for t in calibracao["trechos"])
    return [
        {"id": "M1", "fase_cdio": "Conceber", "titulo": "Diagnóstico ambiental e caracterização do problema",
         "objetivo": "Caracterizar a demanda, a malha e os níveis de ruído do Quadrilátero Central a partir de fontes de dados abertas.",
         "atividades": ["Coleta de dados de tráfego (portal aberto da Prefeitura, IPPUC e contagens manuais de VPD)",
                        "Medição dos níveis de pressão sonora residual e equivalente nos cruzamentos de maior fluxo",
                        "Levantamento topológico e importação de mapas SIG/QGIS para a geração da malha do SUMO"],
         "entregavel": "Relatório técnico de diagnóstico ambiental com mapa viário preliminar e arquitetura lógica de dados compartilhados",
         "status": "produzido (mock)", "docs": "../docs/m1-diagnostico.md",
         "evidencias": [
             {"rotulo": "VPD total dos cinco eixos (dia útil)", "valor": sum(cenario.VPD_EIXOS.values())},
             {"rotulo": "Nós mapeados", "valor": len(cenario.NOS)},
             {"rotulo": "Trechos monitorados para calibração", "valor": len(calibracao["trechos"])},
             {"rotulo": "L_eq médio dos nós no pico da tarde, As-Is (dB(A))", "valor": leq_media("as_is")},
             {"rotulo": "Limite ABNT NBR 10151 (dB(A))", "valor": acustica.LIMITE_NBR10151_DBA}]},
        {"id": "M2", "fase_cdio": "Desenhar", "titulo": "Cenário base As-Is calibrado",
         "objetivo": "Construir e calibrar o cenário de referência e calcular a pegada de carbono e de poluentes nos picos.",
         "atividades": ["Construção e calibração do modelo As-Is na simulação",
                        "Calibração por estatística GEH (mínimo de 85 % das vias com GEH < 5)",
                        "Cálculo da pegada de carbono e poluentes totais do cenário de referência nas janelas de pico"],
         "entregavel": "Arquivos do cenário base calibrado no SUMO e memorial de cálculo ambiental do cenário de referência",
         "status": "produzido (mock)", "docs": "../docs/m2-cenario-base.md",
         "evidencias": [
             {"rotulo": "Aprovação GEH", "valor": f"{aprovados}/{len(calibracao['trechos'])} ({str(round(calibracao['aprovacao'] * 100, 1)).replace('.', ',')} %)"},
             {"rotulo": "Maior GEH entre os trechos", "valor": max(t["geh"] for t in calibracao["trechos"])},
             {"rotulo": "Atraso médio por veículo no pico da manhã, As-Is (s)", "valor": manha["as_is"]["atraso_s"]},
             {"rotulo": "CO₂ do dia útil, As-Is (kg)", "valor": co2_dia("as_is")},
             {"rotulo": "NOx do dia útil, As-Is (kg)", "valor": emissoes_cenarios["as_is"]["dia"]["nox_kg"]}]},
        {"id": "M3", "fase_cdio": "Implementar", "titulo": "Controle semafórico, sensoriamento e comunicação",
         "objetivo": "Implementar o controle dinâmico por TraCI/Python com prioridade BRT e a rede de sensores MQTT.",
         "atividades": ["Escrita do código de controle dinâmico dos semáforos (TraCI/Python)",
                        "Arquitetura lógica de sensoriamento e rede de comunicação (tópicos MQTT e malha fechada)",
                        "Integração dos modais ativos (travessia de pedestres no Calçadão da XV e faixas para ciclistas)"],
         "entregavel": "Repositório com os algoritmos de controle, arquivos de integração MQTT e esquemáticos do sensoriamento",
         "status": "produzido (mock)", "docs": "../docs/m3-controle-e-sensoriamento.md",
         "evidencias": [
             {"rotulo": "Tópicos MQTT definidos", "valor": len(controle.TOPICOS_MQTT)},
             {"rotulo": "Nós com prioridade BRT", "valor": len(cenario.CORREDORES[0]["nos"])},
             {"rotulo": "Payloads de sensores gerados (17:30–18:30)", "valor": len(payloads)},
             {"rotulo": "Laços indutivos por nó", "valor": 4},
             {"rotulo": "Ônibus priorizados no dia útil", "valor": round(sum(n["onibus_priorizados_dia"] for n in controle_json["nos"]))},
             {"rotulo": "Atraso médio no pico da tarde, simulação segundo a segundo: tempo fixo → max-pressure (s/veíc)",
              "valor": "{:.1f} → {:.1f}".format(*(simulacao_controle["picos"]["pico_tarde"]["rede"][c]["atraso_medio_s"]
                                                 for c in ("tempo_fixo", "max_pressure")))},
             {"rotulo": "Espera média de pedestre no calçadão, As-Is → To-Be (s)",
              "valor": f"{espera_pedestre('as_is'):.1f} → {espera_pedestre('to_be'):.1f}"}]},
        {"id": "M4", "fase_cdio": "Operar", "titulo": "Operação do cenário To-Be e impacto ambiental",
         "objetivo": "Executar o cenário To-Be e quantificar a redução de filas, atraso, emissões e ruído frente ao As-Is.",
         "atividades": ["Execução do cenário To-Be com a sinalização inteligente proposta",
                        "Simulação integrada: redução de filas, atraso por veículo e velocidade média da rede",
                        "Quantificação da redução de emissões e da mitigação do ruído urbano"],
         "entregavel": "Relatório executivo final com a comparação dos cenários, análise de viabilidade e defesa em banca",
         "status": "produzido (mock)", "docs": "../docs/m4-operacao.md",
         "evidencias": [
             {"rotulo": "Atraso médio no pico da manhã, To-Be vs As-Is (%)", "valor": variacao(manha, "atraso_s")},
             {"rotulo": "Fila máxima no pico da manhã, To-Be vs As-Is (%)", "valor": variacao(manha, "fila_m")},
             {"rotulo": "Tempo de viagem no pico da manhã, To-Be vs As-Is (%)", "valor": variacao(manha, "tempo_viagem_s")},
             {"rotulo": "Velocidade média no pico da tarde, To-Be vs As-Is (%)", "valor": variacao(tarde, "velocidade_kmh")},
             {"rotulo": "CO₂ do dia útil, To-Be vs As-Is (%)",
              "valor": round((co2_dia("to_be") - co2_dia("as_is")) / co2_dia("as_is") * 100, 1)},
             {"rotulo": "L_eq médio dos nós no pico da tarde, To-Be (dB(A))", "valor": leq_media("to_be")},
             {"rotulo": "CO₂ do dia útil, To-Be + ônibus elétricos vs As-Is (%)",
              "valor": round((co2_dia(emissoes.CENARIO_ELETRICO) - co2_dia("as_is")) / co2_dia("as_is") * 100, 1)},
             {"rotulo": "L_eq médio dos nós no pico da tarde, To-Be + ônibus elétricos (dB(A))",
              "valor": leq_media(emissoes.CENARIO_ELETRICO)}]},
    ]


# ---------------------------------------------------------------- publicação

def publicar(*, saida, seed, serie_, kpis_pico, calibracao, linhas_contagens, emissoes_por_janela,
             emissoes_cenarios, leq_por_pico, payloads, telemetria, sanity, simulacao_controle):
    """Grava todos os artefatos em `data/` e o bundle `saida` (dashboard/dados.js)."""
    controle_json = controle_dados(serie_)
    ruido_json = ruido_dados(leq_por_pico)
    marcos_json = marcos(kpis_pico, calibracao, emissoes_cenarios, ruido_json, controle_json, payloads, serie_,
                         simulacao_controle)
    meta_json = meta(seed)
    PASTA_DADOS.mkdir(parents=True, exist_ok=True)

    escrever_json(PASTA_DADOS / "kpis.json", {
        "meta": meta_json, "faixas_sanity": trafego.FAIXAS_SANITY, "sanity": sanity, "picos": kpis_pico,
        "nos_picos": trafego.kpis_nos_por_pico(serie_),
        "por_janela": [{"horario": l["horario"], "t_min": l["t_min"],
                        **{c: trafego.kpis_rede(_nos_veiculares(l["cenarios"][c])) for c in cenario.CENARIOS}}
                       for l in serie_]})
    escrever_json(PASTA_DADOS / "brt.json", brt(serie_))
    escrever_jsonl(PASTA_DADOS / "sensores.jsonl", payloads)
    escrever_json(PASTA_DADOS / "emissoes.json",
                  {"frota": emissoes.frota(), "por_janela": emissoes_por_janela, "cenarios": emissoes_cenarios,
                   "eletrificacao": eletrificacao()})
    escrever_json(PASTA_DADOS / "ruido.json", ruido_json)
    escrever_json(PASTA_DADOS / "calibracao_geh.json", calibracao)
    escrever_json(PASTA_DADOS / "controle.json", controle_json)
    escrever_json(PASTA_DADOS / "controle_simulado.json", simulacao_controle)
    escrever_json(PASTA_DADOS / "marcos.json", marcos_json)
    escrever_csv(PASTA_DADOS / "contagens_vpd.csv", linhas_contagens)
    escrever_csv(PASTA_DADOS / "telemetria_onibus.csv", telemetria)
    escrever_json(PASTA_DADOS / "malha_viaria.geojson", cenario.malha_viaria_geojson())

    dados = {
        "meta": meta_json, "rede": rede(), "serie": registros_serie(serie_), "brt": brt(serie_),
        "sensores": payloads,
        "emissoes": {"frota": emissoes.frota(), "cenarios": emissoes_cenarios},
        "eletrificacao": eletrificacao(),
        "ruido": ruido_json, "calibracao_geh": calibracao, "controle": controle_json,
        "simulacao_controle": simulacao_controle,
        "arquitetura": ARQUITETURA, "marcos": marcos_json,
    }
    saida.parent.mkdir(parents=True, exist_ok=True)
    saida.write_text("window.DADOS = " + json.dumps(_norm(dados), ensure_ascii=False, separators=(",", ":")) + ";\n",
                     encoding="utf-8")

