"""CLI do pipeline mock: `python3 pipeline/executar.py [--seed 42] [--saida dashboard/dados.js]`.

Roda os dois cenários (As-Is e To-Be) em todas as janelas, calcula calibração GEH, emissões, ruído e
payloads de sensores, publica os artefatos e imprime o resumo As-Is vs To-Be. Só biblioteca padrão.
"""

import argparse
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import acustica
import calibracao
import cenario
import emissoes
import max_pressure
import publicar
import sensores
import trafego


def verificar_sanity(kpis_pico):
    """Compara a variação To-Be vs As-Is nos picos com as faixas plausíveis da seção 3.2."""
    sanity = {}
    for pico_id, por_cenario in kpis_pico.items():
        sanity[pico_id] = {}
        for kpi, (minimo, maximo) in trafego.FAIXAS_SANITY.items():
            variacao = trafego.variacao_percentual(por_cenario["as_is"][kpi], por_cenario["to_be"][kpi])
            sanity[pico_id][kpi] = {"variacao_pct": variacao, "minimo_pct": minimo, "maximo_pct": maximo,
                                    "dentro": minimo <= variacao <= maximo}
    return sanity


def imprimir_resumo(kpis_pico, sanity, calibracao_geh, forcados, emissoes_cenarios, ruido, n_payloads):
    rotulos = {"tempo_viagem_s": "Tempo de viagem (s)", "fila_m": "Fila máxima (m)",
               "atraso_s": "Atraso médio (s/veíc)", "velocidade_kmh": "Velocidade média (km/h)"}
    print("=== Resumo As-Is vs To-Be (dados sintéticos, seed fixo) ===")
    tudo_dentro = True
    for pico_id, por_cenario in kpis_pico.items():
        print(f"\n{cenario.PICOS[pico_id]['nome']} ({cenario.PICOS[pico_id]['inicio']}–{cenario.PICOS[pico_id]['fim']})")
        for kpi, rotulo in rotulos.items():
            as_is, to_be = por_cenario["as_is"][kpi], por_cenario["to_be"][kpi]
            faixa = sanity[pico_id][kpi]
            tudo_dentro &= faixa["dentro"]
            marca = "ok" if faixa["dentro"] else "FORA DA FAIXA"
            print(f"  {rotulo:<26} {as_is:8.1f} → {to_be:8.1f}  ({faixa['variacao_pct']:+6.1f} %; "
                  f"faixa {faixa['minimo_pct']:+.0f} % a {faixa['maximo_pct']:+.0f} %) {marca}")
        print(f"  {'Vazão da rede (veíc/h)':<26} {por_cenario['as_is']['vazao_vph']:8.0f} → {por_cenario['to_be']['vazao_vph']:8.0f}")
    aprovados = sum(t["aprovado"] for t in calibracao_geh["trechos"])
    dia_as_is, dia_to_be = (emissoes_cenarios[c]["dia"] for c in ("as_is", "to_be"))
    co2_var = trafego.variacao_percentual(dia_as_is["co2_kg"], dia_to_be["co2_kg"])
    media_leq = lambda c: sum(no["leq_dba"][c]["pico_tarde"] for no in ruido["nos"]) / len(ruido["nos"])
    print("\n=== Outros resultados ===")
    print(f"  Calibração GEH: {aprovados}/{len(calibracao_geh['trechos'])} trechos aprovados "
          f"({calibracao_geh['aprovacao'] * 100:.1f} %; critério ≥ {calibracao_geh['criterio']['aprovacao_minima'] * 100:.0f} %)")
    print(f"  Trechos com desvio forçado: " + ", ".join(f"{t} ({d:+.1f} %)" for t, d in forcados.items()))
    print(f"  CO₂ do dia útil: {dia_as_is['co2_kg']:.0f} kg → {dia_to_be['co2_kg']:.0f} kg ({co2_var:+.1f} %)")
    print(f"  L_eq médio dos nós no pico da tarde: {media_leq('as_is'):.1f} → {media_leq('to_be'):.1f} dB(A) "
          f"(limite NBR 10151: {acustica.LIMITE_NBR10151_DBA} dB(A))")
    eletrico = emissoes.CENARIO_ELETRICO
    dia_el = emissoes_cenarios[eletrico]["dia"]
    print(f"\n=== Cenário extra: {emissoes.CENARIO_ELETRICO_NOME} (mesmo tráfego do To-Be) ===")
    for chave, rotulo, casas in (("co2_kg", "CO₂ no escapamento (kg)", 0), ("nox_kg", "NOx (kg)", 1),
                                 ("pm25_kg", "PM2,5 (kg)", 2), ("energia_kwh", "Energia elétrica (kWh)", 0)):
        a, t, e = dia_as_is[chave], dia_to_be[chave], dia_el[chave]
        extra = f" ({trafego.variacao_percentual(a, e):+.1f} % vs As-Is)" if a else ""
        print(f"  {rotulo:<26} {a:9.{casas}f} → {t:9.{casas}f} → {e:9.{casas}f}{extra}")
    co2_total = lambda d: d["co2_kg"] + d["co2_indireto_kg"]
    print(f"  {'CO₂ total c/ rede (kg)':<26} {co2_total(dia_as_is):9.0f} → {co2_total(dia_to_be):9.0f} → "
          f"{co2_total(dia_el):9.0f} ({trafego.variacao_percentual(co2_total(dia_as_is), co2_total(dia_el)):+.1f} % vs As-Is)")
    print(f"  {'L_eq médio, pico da tarde':<26} {media_leq('as_is'):9.1f} → {media_leq('to_be'):9.1f} → "
          f"{media_leq(eletrico):9.1f} dB(A)")
    print("\n=== L_eq por nó, As-Is → To-Be (dB(A); esperado: redução de 0,2 a 1,7 dB) ===")
    subiram = []
    for pico_id, pico in cenario.PICOS.items():
        print(f"  {pico['nome']}")
        for no in ruido["nos"]:
            as_is, to_be = no["leq_dba"]["as_is"][pico_id], no["leq_dba"]["to_be"][pico_id]
            variacao = to_be - as_is
            marca = "ok" if -1.7 <= variacao <= -0.2 else ("FORA DO ESPERADO" if variacao < 0 else "SUBIU")
            if variacao > 0:
                subiram.append(f"{pico['nome']}: {no['nome']} ({variacao:+.1f} dB)")
            print(f"    {no['nome']:<66} {as_is:5.1f} → {to_be:5.1f}  ({variacao:+.1f} dB) {marca}")
    print(f"  Payloads de sensores: {n_payloads}")
    if subiram:
        print("AVISO: o L_eq subiu no To-Be em " + "; ".join(subiram) + ".", file=sys.stderr)
    return tudo_dentro


def imprimir_simulacao_controle(simulacao):
    print("\n=== Controladores simulados segundo a segundo (média da rede; mesmas chegadas para todos) ===")
    for pico_id, pico in simulacao["picos"].items():
        print(f"  {cenario.PICOS[pico_id]['nome']}")
        for c in simulacao["controladores"]:
            r = pico["rede"][c["id"]]
            print(f"    {c['nome']:<44} atraso {r['atraso_medio_s']:5.1f} s/veíc · ônibus {r['atraso_onibus_s']:5.1f} s"
                  f" · fila máx. média {r['fila_max_m']:5.0f} m")


def main(argv=None):
    parser = argparse.ArgumentParser(description="Pipeline de dados mock do CPS de mobilidade do Quadrilátero Central.")
    parser.add_argument("--seed", type=int, default=cenario.SEED_PADRAO, help="semente aleatória (padrão 42)")
    parser.add_argument("--saida", default="dashboard/dados.js",
                        help="caminho do bundle do dashboard, relativo à raiz do projeto (padrão dashboard/dados.js)")
    args = parser.parse_args(argv)

    serie_ = trafego.serie()
    kpis_pico = trafego.kpis_por_pico(serie_)
    calibracao_geh, linhas_contagens, forcados = calibracao.calibrar(random.Random(f"{args.seed}:calibracao"))
    emissoes_por_janela, emissoes_cenarios = emissoes.calcular(serie_)
    leq_por_pico = acustica.calcular(serie_)
    payloads = sensores.gerar(serie_, emissoes_por_janela, random.Random(f"{args.seed}:sensores"))
    telemetria = cenario.telemetria_onibus(serie_, random.Random(f"{args.seed}:telemetria"))
    sanity = verificar_sanity(kpis_pico)
    simulacao_controle = max_pressure.calcular(str(args.seed))

    saida = publicar.RAIZ / args.saida
    publicar.publicar(saida=saida, seed=args.seed, serie_=serie_, kpis_pico=kpis_pico, calibracao=calibracao_geh,
                      linhas_contagens=linhas_contagens, emissoes_por_janela=emissoes_por_janela,
                      emissoes_cenarios=emissoes_cenarios, leq_por_pico=leq_por_pico,
                      payloads=payloads, telemetria=telemetria, sanity=sanity,
                      simulacao_controle=simulacao_controle)
    tudo_dentro = imprimir_resumo(kpis_pico, sanity, calibracao_geh, forcados, emissoes_cenarios,
                                  publicar.ruido_dados(leq_por_pico), len(payloads))
    imprimir_simulacao_controle(simulacao_controle)
    print(f"\nArquivos gerados em {publicar.PASTA_DADOS} e em {saida}")
    if not tudo_dentro:
        print("SANITY REPROVADO: alguma melhora do To-Be ficou fora da faixa plausível da seção 3.2.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
