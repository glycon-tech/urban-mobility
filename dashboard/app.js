/* Fluxo Central — painel de operação.
   JavaScript puro, sem dependências. Lê window.DADOS (arquivo dados.js, gerado pelo pipeline).
   Toda leitura passa por exigir()/numBruto(): chave ausente ou valor inválido interrompe a
   renderização e a falha é mostrada no topo da página — nada é substituído em silêncio. */
(function () {
  'use strict';

  /* ───────────────────────── Constantes de apresentação ───────────────────────── */

  const TOTAL_JANELAS = 64;
  const MINUTO_INICIAL = 6 * 60;
  const DURACAO_JANELA = 15;
  const CENARIOS = ['as_is', 'to_be'];

  const KPIS = [
    { id: 'tempo_viagem_s', rotulo: 'Tempo médio de viagem', curto: 'Tempo de viagem', unidade: 's', casas: 1, menorMelhor: true, detalhe: 'Por aproximação (300 m), média ponderada pelo fluxo' },
    { id: 'fila_m', rotulo: 'Comprimento de fila', curto: 'Fila', unidade: 'm', casas: 1, menorMelhor: true, detalhe: 'Fila máxima por aproximação, média ponderada pelo fluxo' },
    { id: 'atraso_s', rotulo: 'Atraso médio', curto: 'Atraso', unidade: 's/veíc.', casas: 1, menorMelhor: true, detalhe: 'Modelo de Webster, por veículo' },
    { id: 'velocidade_kmh', rotulo: 'Velocidade média', curto: 'Velocidade', unidade: 'km/h', casas: 1, menorMelhor: false, detalhe: '300 m divididos pelo tempo de viagem' },
    { id: 'vazao_vph', rotulo: 'Vazão da rede', curto: 'Vazão', unidade: 'veíc/h', casas: 0, menorMelhor: false, detalhe: 'Menor entre demanda e capacidade' },
  ];

  const KPIS_BRT = [
    { id: 'espera_media_s', rotulo: 'Espera média', unidade: 's', casas: 1, menorMelhor: true, detalhe: 'Por ônibus, por sinal, no corredor' },
    { id: 'atraso_medio_onibus_s', rotulo: 'Atraso médio', unidade: 's', casas: 1, menorMelhor: true, detalhe: 'Por ônibus, no corredor' },
  ];

  const POLUENTES = [
    { id: 'co2_kg', rotulo: 'CO₂', unidade: 'kg', casas: 0 },
    { id: 'co_kg', rotulo: 'CO', unidade: 'kg', casas: 1 },
    { id: 'nox_kg', rotulo: 'NOx', unidade: 'kg', casas: 1 },
    { id: 'pm25_kg', rotulo: 'PM2,5', unidade: 'kg', casas: 2 },
    { id: 'pm10_kg', rotulo: 'PM10', unidade: 'kg', casas: 2 },
    { id: 'energia_kwh', rotulo: 'Energia', unidade: 'kWh', casas: 0 },
    { id: 'veiculo_km', rotulo: 'Veículo-km', unidade: 'km', casas: 0, neutro: true },
  ];

  const JANELAS_AMBIENTE = [
    { id: 'pico_manha', rotulo: 'Pico da manhã' },
    { id: 'pico_tarde', rotulo: 'Pico da tarde' },
    { id: 'dia', rotulo: 'Dia útil' },
  ];

  /* Rótulos curtos de apresentação (o nome completo vem de rede.nos[].nome).
     pos.ancora: alinhamento do texto; pos.lado: onde o rótulo fica em relação ao círculo;
     pos.dx: deslocamento horizontal em px (escala com o mapa), para desviar de uma via.
     fila: lado do valor de fila escrito ao lado do nó no mapa compacto (fora dele o valor vai
     dentro do círculo); o lado foi escolhido para não cair sobre uma via, um halo ou outro nó. */
  const ROTULO_NO = {
    floriano_mariano: { curto: 'Floriano Peixoto × Mariano Torres', referencia: 'Praça Tiradentes', mapa: 'Tiradentes', fila: 'dir', pos: { ancora: 'start', lado: 'lado' } },
    xv_floriano: { curto: 'Rua XV × Floriano Peixoto', referencia: 'Calçadão', mapa: 'XV × Floriano', fila: 'dir', pos: { ancora: 'start', lado: 'lado' } },
    floriano_kennedy: { curto: 'Floriano Peixoto × Pres. Kennedy', referencia: 'Praça Zacarias', mapa: 'Zacarias', fila: 'esq', pos: { ancora: 'middle', lado: 'acima' } },
    kennedy_xv: { curto: 'Pres. Kennedy × Rua XV', referencia: 'Praça Rui Barbosa', mapa: 'Rui Barbosa', fila: 'acima', pos: { ancora: 'middle', lado: 'acima' } },
    kennedy_muricy: { curto: 'Pres. Kennedy × Dr. Muricy', referencia: '', mapa: 'Kennedy × Muricy', mapaLinhas: ['Kennedy ×', 'Muricy'], fila: 'esq', pos: { ancora: 'start', lado: 'lado' } },
    muricy_perneta: { curto: 'Dr. Muricy × Emiliano Perneta', referencia: '', mapa: 'Muricy × Perneta', fila: 'dir', pos: { ancora: 'start', lado: 'lado' } },
    muricy_tourinho: { curto: 'Dr. Muricy × Mário Tourinho', referencia: '', mapa: 'Muricy × Tourinho', fila: 'dir', pos: { ancora: 'middle', lado: 'abaixo' } },
    tourinho_mariano: { curto: 'Mário Tourinho × Mariano Torres', referencia: '', mapa: 'Tourinho × Mariano', fila: 'esq', pos: { ancora: 'middle', lado: 'acima', dx: 56 } },
    xv_candido: { curto: 'Rua XV × Cândido Lopes', referencia: 'Calçadão — modais ativos', mapa: 'XV × Cândido Lopes', pos: { ancora: 'middle', lado: 'abaixo', dx: 34 } },
  };

  /* Geometria esquemática: sequência de nós de cada via limite (chave = nome em rede.vias_limite). */
  const GEO_VIAS = {
    'Av. Pres. Kennedy': { nos: ['floriano_kennedy', 'kennedy_xv', 'kennedy_muricy'], traco: 'comum' },
    'Alameda Dr. Muricy / Martim Afonso': { nos: ['kennedy_muricy', 'muricy_perneta', 'muricy_tourinho'], traco: 'comum' },
    'Av. Mário Tourinho / Rua Mariano Torres': { nos: ['muricy_tourinho', 'tourinho_mariano', 'floriano_mariano'], traco: 'comum' },
    'Av. Mal. Floriano Peixoto': { nos: ['floriano_mariano', 'xv_floriano', 'floriano_kennedy'], traco: 'comum' },
    'Calçadão da Rua XV de Novembro': { nos: ['floriano_mariano', 'xv_candido', 'kennedy_xv'], traco: 'calcadao' },
  };

  /* Posição do nome de cada via no mapa. Dois modos:
     - ancora: [nó A, nó B], t (0–1 ao longo do trecho) ou aPartirDe (px do início do trecho até a ponta mais
       próxima do texto), deslocamento [dx, dy] em px a partir desse ponto;
       paralelo: gira o texto para acompanhar a direção do trecho.
     - x, y: coordenadas normalizadas (0–100, y para o norte), para rótulos apoiados nas bordas. */
  const ROTULO_VIAS = {
    'Av. Pres. Kennedy': { ancora: ['floriano_kennedy', 'kennedy_xv'], t: 0.42, deslocamento: [0, -24], alinhamento: 'middle', linhas: null },
    // o recuo para baixo (8) afasta a primeira linha do rótulo do nome do nó Tiradentes, que termina à esquerda
    'Alameda Dr. Muricy / Martim Afonso': { ancora: ['muricy_perneta', 'muricy_tourinho'], t: 0.37, deslocamento: [-22, 8], alinhamento: 'end', linhas: ['Alameda Dr. Muricy /', 'Martim Afonso'] },
    'Av. Mário Tourinho / Rua Mariano Torres': { x: 0, y: -4, alinhamento: 'start', linhas: null },
    'Av. Mal. Floriano Peixoto': { ancora: ['floriano_mariano', 'floriano_kennedy'], t: 0.47, deslocamento: [-40, -15], alinhamento: 'middle', paralelo: true, linhas: null },
    'Calçadão da Rua XV de Novembro': { ancora: ['floriano_mariano', 'xv_candido'], aPartirDe: 52, deslocamento: [-8, -22], alinhamento: 'middle', paralelo: true, linhas: null },
  };

  const ROTULO_CLASSE = {
    carro_gasolina: 'Carro a gasolina',
    carro_flex: 'Carro flex',
    moto: 'Moto',
    van_diesel: 'Van a diesel',
    caminhao_diesel: 'Caminhão a diesel',
    carro_hibrido: 'Carro híbrido',
    carro_eletrico: 'Carro elétrico',
    onibus_diesel: 'Ônibus a diesel',
    onibus_eletrico: 'Ônibus elétrico',
  };

  /* O que é código executável no projeto e o que é modelo simplificado, por camada. */
  const NATUREZA_CAMADA = {
    1: 'simulado', 2: 'simulado', 3: 'simulado', 4: 'implementado',
    5: 'simulado', 6: 'simulado', 7: 'implementado', 8: 'implementado',
  };

  const SECOES = [
    { id: 'rede', rotulo: 'Rede' },
    { id: 'intersecoes', rotulo: 'Interseções e BRT' },
    { id: 'ambiente', rotulo: 'Ambiente' },
    { id: 'sensores', rotulo: 'Sensores' },
    { id: 'calibracao', rotulo: 'Calibração GEH' },
     { id: 'arquitetura', rotulo: 'Arquitetura' },
  ];

  /* Limites das classes de saturação mostradas no mapa e nas tabelas. */
  const SAT_ATENCAO = 0.70;
  const SAT_CRITICO = 0.85;

  /* Posição de cada laço indutivo dentro da aproximação sensoriada. O payload não carrega essa
     informação (os campos são os do contrato); vem de pipeline/sensores.py: laços 1 e 2, um por
     faixa, na linha de parada; laços 3 e 4, a ~50 m a montante. */
  const POSICAO_LACO = {
    1: 'linha de parada',
    2: 'linha de parada',
    3: '≈ 50 m a montante',
    4: '≈ 50 m a montante',
  };

  /* ───────────────────────── Utilidades ───────────────────────── */

  const NS = 'http://www.w3.org/2000/svg';

  function el(tag, attrs, ...filhos) {
    const no = document.createElement(tag);
    aplicarAtributos(no, attrs);
    anexar(no, filhos);
    return no;
  }

  function svg(tag, attrs, ...filhos) {
    const no = document.createElementNS(NS, tag);
    aplicarAtributos(no, attrs);
    anexar(no, filhos);
    return no;
  }

  function aplicarAtributos(no, attrs) {
    for (const [chave, valor] of Object.entries(attrs || {})) {
      if (valor === undefined || valor === null || valor === false) continue;
      if (chave === 'class') no.setAttribute('class', valor);
      else if (chave === 'text') no.textContent = valor;
      else if (chave.startsWith('on')) no.addEventListener(chave.slice(2), valor);
      else if (chave === 'dataset') Object.assign(no.dataset, valor);
      else no.setAttribute(chave, valor === true ? '' : String(valor));
    }
  }

  function anexar(no, filhos) {
    for (const f of filhos.flat(Infinity)) {
      if (f === null || f === undefined || f === false) continue;
      no.append(f);
    }
  }

  function limpar(no) {
    while (no.firstChild) no.removeChild(no.firstChild);
  }

  function $ (id) {
    const no = document.getElementById(id);
    if (!no) throw new Error(`Elemento com id "${id}" não existe no index.html.`);
    return no;
  }

  const formatadores = new Map();
  function num(valor, casas = 1) {
    if (typeof valor !== 'number' || !Number.isFinite(valor)) {
      throw new Error(`Valor não numérico passado para formatação: ${valor === null ? 'null' : String(valor)}`);
    }
    let f = formatadores.get(casas);
    if (!f) {
      f = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
      formatadores.set(casas, f);
    }
    return f.format(valor);
  }

  function pct(fracao, casas = 1) {
    if (fracao === null) return '—';
    const sinal = fracao > 0 ? '+' : fracao < 0 ? '−' : '';
    return sinal + num(Math.abs(fracao) * 100, casas) + '\u00a0%';
  }

  function percentual(fracao, casas = 1) {
    return num(fracao * 100, casas) + '\u00a0%';
  }

  function deltaDb(d) {
    if (d === null) return '—';
    const sinal = d > 0 ? '+' : d < 0 ? '−' : '';
    return sinal + num(Math.abs(d), 1) + '\u00a0dB(A)';
  }

  /* Variação relativa de "alvo" sobre "base"; null quando a base é zero. */
  function variacao(base, alvo) {
    return base === 0 ? null : (alvo - base) / Math.abs(base);
  }

  function classeVariacao(fracao, menorMelhor, limiar = 0.005) {
    if (fracao === null || Math.abs(fracao) < limiar) return 'neutro';
    const melhora = menorMelhor ? fracao < 0 : fracao > 0;
    return melhora ? 'ok' : 'critico';
  }

  function chip(texto, classe, titulo) {
    return el('span', { class: `chip chip-${classe}`, text: titulo ? undefined : texto, title: titulo || undefined },
      titulo ? el('span', { text: texto }) : null);
  }

  function chipVariacao(fracao, menorMelhor, prefixo = '') {
    return chip(prefixo + pct(fracao), classeVariacao(fracao, menorMelhor), fracao === null ? 'Sem variação calculável (base zero)' : undefined);
  }

  /* Acesso estrito aos dados. */
  function exigir(valor, caminho) {
    if (valor === undefined || valor === null) throw new Error(`Chave ausente ou nula em dados: ${caminho}`);
    return valor;
  }

  function numBruto(valor, caminho) {
    if (typeof valor !== 'number' || !Number.isFinite(valor)) {
      const mostrado = valor === null ? 'null' : typeof valor === 'string' ? `"${valor}"` : String(valor);
      throw new Error(`Esperado número finito em ${caminho}; recebido ${mostrado}.`);
    }
    return valor;
  }

  function horaParaMin(h) {
    const m = /^(\d{2}):(\d{2})$/.exec(h);
    if (!m) throw new Error(`Horário em formato inesperado: "${h}".`);
    return Number(m[1]) * 60 + Number(m[2]);
  }

  function minParaHora(min) {
    return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
  }

  function minJanela(i) { return MINUTO_INICIAL + i * DURACAO_JANELA; }
  function rotuloJanela(i) { return `${minParaHora(minJanela(i))}–${minParaHora(minJanela(i) + DURACAO_JANELA)}`; }

  function passoBonito(bruto) {
    const p = Math.pow(10, Math.floor(Math.log10(bruto)));
    const n = bruto / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
  }

  function corSaturacao(x) {
    if (x < SAT_ATENCAO) return 'sat-ok';
    if (x < SAT_CRITICO) return 'sat-atencao';
    return 'sat-critico';
  }

  function mostrarErro(erro) {
    const caixa = $('erro-dados');
    limpar(caixa);
    caixa.append(
      el('p', { class: 'erro-titulo', text: 'O painel não pôde ser montado: os dados não correspondem ao contrato esperado.' }),
      el('pre', { class: 'erro-detalhe', text: erro instanceof Error ? erro.message : String(erro) }),
    );
    caixa.hidden = false;
    console.error(erro);
  }

  let movimentoReduzido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (e) => { movimentoReduzido = e.matches; });

  /* Interpola curvas (cada uma uma lista de pontos [x, y]) até a forma-alvo e entrega a "pintar". */
  function interpolar(de, para, pintar) {
    if (de === null || movimentoReduzido || de.length !== para.length) { pintar(para); return; }
    const t0 = performance.now();
    const duracao = 240;
    const passo = (t) => {
      const k = Math.min(1, (t - t0) / duracao);
      const e = 1 - Math.pow(1 - k, 3);
      pintar(de.map((curva, c) => curva.map((p, i) => [para[c][i][0], p[1] + (para[c][i][1] - p[1]) * e])));
      if (k < 1) requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);
  }

  function observarRedimensionamento(alvo, aoRedimensionar) {
    let larguraAnterior = alvo.clientWidth;
    const observador = new ResizeObserver(() => {
      const largura = alvo.clientWidth;
      if (largura === larguraAnterior) return;
      larguraAnterior = largura;
      aoRedimensionar(largura);
    });
    observador.observe(alvo);
  }

  /* Grupo de botões de opção (radios reais, navegáveis por setas). */
  function montarSegmento(moldura, nome, opcoes, aoMudar) {
    const entradas = [];
    for (const o of opcoes) {
      const entrada = el('input', { type: 'radio', name: nome, value: o.id });
      entrada.addEventListener('change', () => aoMudar(o.id));
      entradas.push(entrada);
      moldura.append(el('label', { class: 'seg' }, entrada, el('span', { text: o.rotulo })));
    }
    return {
      marcar(valor) { for (const e of entradas) e.checked = e.value === valor; },
    };
  }

  /* ───────────────────────── Carga e índice dos dados ───────────────────────── */

  let D = null;
  const SERIE = { as_is: [], to_be: [] };
  const BRT = { as_is: [], to_be: [] };
  const NO_POR_ID = new Map();
  const CONTROLE_POR_ID = new Map();
  const RUIDO_POR_ID = new Map();
  const SENSOR_POR_NO = new Map();
  let PICOS = [];
  let NOS_CORREDOR = [];

  function nomeCurtoCenario(id) {
    const c = D.meta.cenarios.find((x) => x.id === id);
    if (!c) throw new Error(`Cenário "${id}" não existe em meta.cenarios.`);
    return exigir(c.nome, `meta.cenarios[${id}].nome`).split(' — ')[0];
  }

  function carregarDados() {
    D = window.DADOS;
    if (!D) throw new Error('window.DADOS não foi encontrado: dados.js precisa ser carregado antes de app.js.');
    for (const chave of ['meta', 'rede', 'serie', 'brt', 'sensores', 'emissoes', 'ruido', 'calibracao_geh', 'controle', 'arquitetura', 'marcos']) {
      exigir(D[chave], chave);
    }
    exigir(D.meta.cenarios, 'meta.cenarios');
    const idsCenarios = D.meta.cenarios.map((c) => c.id);
    for (const id of CENARIOS) {
      if (!idsCenarios.includes(id)) throw new Error(`meta.cenarios não inclui o cenário "${id}".`);
    }

    const esperados = Array.from({ length: TOTAL_JANELAS }, (_, i) => minParaHora(minJanela(i)));
    for (const cenario of CENARIOS) {
      SERIE[cenario] = indexar(D.serie, esperados, cenario, 'serie');
      BRT[cenario] = indexar(D.brt, esperados, cenario, 'brt');
    }
    conferirTMin();

    for (const no of D.rede.nos) {
      if (!ROTULO_NO[no.id]) throw new Error(`O nó "${no.id}" (rede.nos) não tem rótulo de apresentação em app.js.`);
      if (no.tipo !== 'veicular' && no.tipo !== 'calçadão') throw new Error(`rede.nos[${no.id}].tipo desconhecido: "${no.tipo}".`);
      NO_POR_ID.set(no.id, no);
    }
    for (const id of Object.keys(ROTULO_NO)) {
      if (!NO_POR_ID.has(id)) throw new Error(`rede.nos não inclui o nó "${id}", esperado por app.js.`);
    }
    for (const c of D.controle.nos) CONTROLE_POR_ID.set(c.id, c);
    for (const r of D.ruido.nos) RUIDO_POR_ID.set(r.id, r);

    const corredores = exigir(D.rede.corredores, 'rede.corredores');
    if (corredores.length !== 1) throw new Error(`rede.corredores: esperado 1 corredor, encontrados ${corredores.length}.`);
    NOS_CORREDOR = corredores[0].nos;
    for (const id of NOS_CORREDOR) {
      const no = exigir(NO_POR_ID.get(id), `rede.nos[${id}]`);
      if (!no.corredor_brt) throw new Error(`O nó "${id}" está no corredor mas tem corredor_brt = false.`);
    }
    for (const no of D.rede.nos) {
      if (no.corredor_brt && !NOS_CORREDOR.includes(no.id)) throw new Error(`O nó "${no.id}" tem corredor_brt = true mas não está em rede.corredores.`);
    }

    PICOS = D.meta.janelas_pico.map((p, i) => {
      const de = (horaParaMin(exigir(p.inicio, `meta.janelas_pico[${i}].inicio`)) - MINUTO_INICIAL) / DURACAO_JANELA;
      const ate = (horaParaMin(exigir(p.fim, `meta.janelas_pico[${i}].fim`)) - MINUTO_INICIAL) / DURACAO_JANELA;
      if (!Number.isInteger(de) || !Number.isInteger(ate) || de < 0 || ate > TOTAL_JANELAS || de >= ate) {
        throw new Error(`meta.janelas_pico[${i}] (${p.inicio}–${p.fim}) não corresponde a janelas inteiras de 15 minutos entre 06:00 e 22:00.`);
      }
      return { id: exigir(p.id, `meta.janelas_pico[${i}].id`), nome: exigir(p.nome, `meta.janelas_pico[${i}].nome`), de, ate };
    });

    for (const via of D.rede.vias_limite) {
      const geo = GEO_VIAS[via.nome];
      if (!geo) throw new Error(`A via "${via.nome}" (rede.vias_limite) não tem geometria em app.js.`);
      for (const id of geo.nos) if (!NO_POR_ID.has(id)) throw new Error(`Geometria da via "${via.nome}" referencia o nó inexistente "${id}".`);
      const rotulo = ROTULO_VIAS[via.nome];
      if (!rotulo) throw new Error(`A via "${via.nome}" não tem posição de rótulo em app.js.`);
      if (!['start', 'middle', 'end'].includes(rotulo.alinhamento)) throw new Error(`ROTULO_VIAS["${via.nome}"].alinhamento inválido: ${rotulo.alinhamento}`);
      if (rotulo.ancora) {
        for (const id of rotulo.ancora) if (!NO_POR_ID.has(id)) throw new Error(`Rótulo da via "${via.nome}" apoiado no nó inexistente "${id}".`);
        numBruto(rotulo.deslocamento[0], `ROTULO_VIAS["${via.nome}"].deslocamento[0]`);
        numBruto(rotulo.deslocamento[1], `ROTULO_VIAS["${via.nome}"].deslocamento[1]`);
        if (rotulo.aPartirDe === undefined) numBruto(rotulo.t, `ROTULO_VIAS["${via.nome}"].t`);
        else numBruto(rotulo.aPartirDe, `ROTULO_VIAS["${via.nome}"].aPartirDe`);
      } else {
        numBruto(rotulo.x, `ROTULO_VIAS["${via.nome}"].x`);
        numBruto(rotulo.y, `ROTULO_VIAS["${via.nome}"].y`);
      }
    }

    carregarSensores();
  }

  function indexar(lista, esperados, cenario, nome) {
    const registros = lista.filter((r) => r.cenario === cenario);
    if (registros.length !== TOTAL_JANELAS) {
      throw new Error(`${nome}: esperadas ${TOTAL_JANELAS} janelas no cenário "${cenario}", encontradas ${registros.length}.`);
    }
    return esperados.map((h) => {
      const r = registros.find((x) => x.horario === h);
      if (!r) throw new Error(`${nome}: janela ${h} ausente no cenário "${cenario}".`);
      return r;
    });
  }

  /* t_min (minutos desde 00:00) só existe em serie. O painel localiza a janela pelo horário; t_min
     precisa dizer a mesma coisa, senão o horário na tela não corresponde ao dado. */
  function conferirTMin() {
    for (const cenario of CENARIOS) {
      SERIE[cenario].forEach((r, i) => {
        const esperado = minJanela(i);
        const tMin = numBruto(r.t_min, `serie: t_min da janela ${rotuloJanela(i)} (${cenario})`);
        if (tMin !== esperado) throw new Error(`serie: t_min ${tMin} não corresponde ao horário ${r.horario} (${cenario}); esperado ${esperado}.`);
      });
    }
  }

  function carregarSensores() {
    const prefixo = 'cruzamento_';
    D.sensores.forEach((p, i) => {
      const caminho = `sensores[${i}]`;
      exigir(p, caminho);
      const idCompleto = exigir(p.intersection_id, `${caminho}.intersection_id`);
      if (!idCompleto.startsWith(prefixo)) throw new Error(`${caminho}.intersection_id fora do padrão "cruzamento_<nó>": ${idCompleto}`);
      const idNo = idCompleto.slice(prefixo.length);
      if (!NO_POR_ID.has(idNo)) throw new Error(`${caminho}: o nó "${idNo}" não existe em rede.nos.`);
      const m = /^\d{4}-\d{2}-\d{2}T(\d{2}):(\d{2}):\d{2}Z$/.exec(exigir(p.timestamp, `${caminho}.timestamp`));
      if (!m) throw new Error(`${caminho}.timestamp fora do formato ISO esperado (AAAA-MM-DDTHH:MM:SSZ).`);
      const lista = SENSOR_POR_NO.get(idNo) || [];
      lista.push({ min: Number(m[1]) * 60 + Number(m[2]), payload: p, caminho });
      SENSOR_POR_NO.set(idNo, lista);
    });
    if (SENSOR_POR_NO.size === 0) throw new Error('sensores: lista vazia.');
    for (const lista of SENSOR_POR_NO.values()) lista.sort((a, b) => a.min - b.min);
  }

  /* Leitores com validação. */
  function rede(janela, cenario, chave) {
    return numBruto(exigir(exigir(SERIE[cenario][janela], `serie.janela${janela}.${cenario}`).rede, `serie.janela${janela}.${cenario}.rede`)[chave], `serie.janela${janela}.${cenario}.rede.${chave}`);
  }

  function registroNo(janela, cenario, id) {
    const nos = exigir(SERIE[cenario][janela].nos, `serie.janela${janela}.${cenario}.nos`);
    return exigir(nos[id], `serie.janela${janela}.${cenario}.nos.${id}`);
  }

  function campoNo(reg, chave, janela, cenario, id) {
    const caminho = `serie.janela${janela}.${cenario}.nos.${id}.${chave}`;
    return numBruto(exigir(reg[chave], caminho), caminho);
  }

  function brt(janela, cenario, chave) {
    return numBruto(exigir(exigir(BRT[cenario][janela], `brt.janela${janela}.${cenario}`)[chave], `brt.janela${janela}.${cenario}.${chave}`), `brt.janela${janela}.${cenario}.${chave}`);
  }

  function picoDaJanela(i) {
    return PICOS.find((p) => i >= p.de && i < p.ate) || null;
  }

  /* ───────────────────────── Estado ───────────────────────── */

  const estado = {
    cenario: 'comparar',   // 'as_is' | 'to_be' | 'comparar'
    janela: 46,            // 17:45 — pico da tarde, dentro da captura de sensores
    kpi: 'fila_m',
    kpiBrt: 'espera_media_s',
    poluente: 'co2_kg',
    picoRuido: 'pico_tarde',
    noSensor: null,        // nó do stream
    minSensor: null,       // minuto escolhido dentro da janela; null = primeiro da janela
    noFixado: null,        // nó com tooltip fixado no mapa
  };

  function principal() { return estado.cenario === 'as_is' ? 'as_is' : 'to_be'; }
  function secundario() { return principal() === 'as_is' ? 'to_be' : 'as_is'; }

  function lerEstadoDoHash() {
    if (!location.hash) return;
    const params = new URLSearchParams(location.hash.slice(1));
    const c = params.get('c');
    if (c === 'as_is' || c === 'to_be' || c === 'comparar') estado.cenario = c;
    const h = params.get('h');
    if (h && /^\d{2}:\d{2}$/.test(h)) {
      const i = (horaParaMin(h) - MINUTO_INICIAL) / DURACAO_JANELA;
      if (Number.isInteger(i) && i >= 0 && i < TOTAL_JANELAS) estado.janela = i;
    }
  }

  function escreverEstadoNoHash() {
    const params = new URLSearchParams({ c: estado.cenario, h: minParaHora(minJanela(estado.janela)) });
    const hash = `#${params.toString()}`;
    if (location.hash !== hash) history.replaceState(null, '', hash);
  }

  function definirHorario(i, minutoSensor = null) {
    const alvo = Math.max(0, Math.min(TOTAL_JANELAS - 1, Math.round(i)));
    if (alvo === estado.janela && estado.minSensor === minutoSensor) return;
    estado.janela = alvo;
    estado.minSensor = minutoSensor;
    agendarRender();
  }

  function definirCenario(c) {
    if (!['as_is', 'to_be', 'comparar'].includes(c)) throw new Error(`Cenário desconhecido: "${c}".`);
    if (c === estado.cenario) return;
    estado.cenario = c;
    agendarRender();
  }

  let renderAgendado = false;
  let simuladorControle = null;
  function agendarRender() {
    if (renderAgendado) return;
    renderAgendado = true;
    requestAnimationFrame(() => {
      renderAgendado = false;
      try { renderTudo(); } catch (erro) { mostrarErro(erro); }
    });
  }

  function renderTudo() {
    document.body.dataset.modo = estado.cenario;
    renderTopo();
    renderKpis();
    mapa.atualizar();
    renderSeries();
    renderIntersecoes();
    renderCalcadao();
    renderBrt();
    renderEmissoes();
    renderClasses();
    renderRuido();
    renderSensores();
    renderSimulacaoControle();
    escreverEstadoNoHash();
    $('vivaz').textContent = `${rotuloJanela(estado.janela)}, cenário ${estado.cenario === 'comparar' ? 'comparar' : nomeCurtoCenario(estado.cenario)}.`;
  }

  /* ───────────────────────── Topo: cabeçalho, cenário e scrubber ───────────────────────── */

  const LARGURA_POLEGAR = 14;
  let trilhaProgresso = null;
  let segmentoCenario = null;

  function montarTopo() {
    const meta = D.meta;
    $('topo-origem').textContent = `${exigir(meta.universidade, 'meta.universidade')} · ${exigir(meta.disciplina, 'meta.disciplina')}`;
    $('topo-meta').append(
      'Gerado em ',
      el('time', { text: formatarIso(exigir(meta.gerado_em, 'meta.gerado_em')), datetime: meta.gerado_em }),
      ' · seed ',
      el('code', { text: String(exigir(meta.seed, 'meta.seed')) }),
    );
    $('rodape-aviso').textContent = exigir(meta.aviso, 'meta.aviso');

    segmentoCenario = { marcar(valor) { for (const e of document.querySelectorAll('input[name="cenario"]')) e.checked = e.value === valor; } };
    for (const e of document.querySelectorAll('input[name="cenario"]')) {
      e.addEventListener('change', () => definirCenario(e.value));
    }

    desenharTrilha();
    observarRedimensionamento($('trilha').parentElement, () => { desenharTrilha(); renderTopo(); });
    $('scrubber').addEventListener('input', (e) => definirHorario(Number(e.target.value)));
    observarAlturaDaBarra();
  }

  function desenharTrilha() {
    const trilha = $('trilha');
    const W = trilha.parentElement.clientWidth;
    limpar(trilha);
    const px = (i) => (LARGURA_POLEGAR / 2) + (i / TOTAL_JANELAS) * (W - LARGURA_POLEGAR);
    for (const p of PICOS) {
      trilha.append(el('div', { class: 'trilha-pico', style: `left:${px(p.de)}px;width:${px(p.ate) - px(p.de)}px`, title: `${p.nome}: ${minParaHora(minJanela(p.de))}–${minParaHora(minJanela(p.ate))}` },
        el('span', { class: 'trilha-pico-nome', text: p.nome })));
    }
    const salto = W < 560 ? 4 : 2;
    for (let h = 6; h <= 22; h += salto) {
      const i = (h * 60 - MINUTO_INICIAL) / DURACAO_JANELA;
      const borda = i === 0 ? 'trilha-hora-inicio' : i === TOTAL_JANELAS ? 'trilha-hora-fim' : '';
      trilha.append(
        el('span', { class: 'trilha-marca', style: `left:${px(i)}px` }),
        el('span', { class: `trilha-hora ${borda}`, style: `left:${px(i)}px`, text: `${String(h).padStart(2, '0')}h` }),
      );
    }
    trilhaProgresso = el('div', { class: 'trilha-progreso' });
    trilha.append(trilhaProgresso);
  }

  /* A barra de controles é fixa ao rolar: a altura dela orienta o salto das âncoras e o trilho lateral,
     e a sentinela avisa quando ela encosta no topo (para ganhar sombra). */
  function observarAlturaDaBarra() {
    const barra = document.querySelector('.barra-controle');
    const medir = () => {
      document.documentElement.style.setProperty('--altura-barra', `${Math.round(barra.getBoundingClientRect().height)}px`);
    };
    medir();
    new ResizeObserver(() => medir()).observe(barra);
    const sentinela = $('sentinela-barra');
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([entrada]) => barra.classList.toggle('fixa', !entrada.isIntersecting), { threshold: 1 }).observe(sentinela);
    }
  }

  function formatarIso(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})([+-]\d{2}:\d{2}|Z)$/.exec(iso);
    if (!m) throw new Error(`meta.gerado_em fora do formato ISO esperado: "${iso}".`);
    const fuso = m[7] === 'Z' ? 'UTC' : `UTC${m[7]}`;
    return `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}:${m[6]} (${fuso})`;
  }

  function renderTopo() {
    const j = estado.janela;
    const pico = picoDaJanela(j);
    $('rotulo-janela').textContent = rotuloJanela(j);
    const faixa = $('rotulo-faixa');
    faixa.textContent = pico ? pico.nome : 'Fora dos picos';
    faixa.className = `horario-faixa${pico ? ' horario-faixa-pico' : ''}`;
    const scrubber = $('scrubber');
    scrubber.value = String(j);
    scrubber.setAttribute('aria-valuetext', `${rotuloJanela(j)}, ${pico ? pico.nome.toLowerCase() : 'fora dos picos'}`);
    const trilha = $('trilha');
    const W = trilha.parentElement.clientWidth;
    trilhaProgresso.style.width = `${(LARGURA_POLEGAR / 2) + (j / TOTAL_JANELAS) * (W - LARGURA_POLEGAR)}px`;
    segmentoCenario.marcar(estado.cenario);
  }

  /* ───────────────────────── KPIs da rede ───────────────────────── */

  const cartoes = new Map();

  /* Cartões de KPI. O chip de variação existe em duas formas: a curta ("To-Be −13,4 %"), igual nos três
     cenários, e a específica do cenário selecionado. O CSS mostra uma ou outra conforme a largura
     (na faixa compacta só cabe a curta). O modo vai em data-modo do cartão. */
  function montarKpis() {
    const moldura = $('kpis');
    for (const k of KPIS) {
      const numero = el('span', { class: 'kpi-num', 'aria-live': 'off' });
      const chipEl = el('span', { class: 'kpi-chip' });
      const cartao = el('article', { class: 'kpi', 'aria-label': k.rotulo },
        el('div', { class: 'kpi-cab' }, el('h3', { class: 'kpi-rotulo', text: k.rotulo, title: k.detalhe }), chipEl),
        el('p', { class: 'kpi-valor' }, numero, el('span', { class: 'kpi-un', text: k.unidade })),
        el('p', { class: 'kpi-detalhe', text: k.detalhe }),
        el('div', { class: 'kpi-spark', 'aria-hidden': 'true' }),
        el('p', { class: 'kpi-pe' }),
      );
      moldura.append(cartao);
      cartoes.set(k.id, { k, numero, chipEl, cartao, anterior: null });
    }
  }

  function serieRede(cenario, chave) {
    return SERIE[cenario].map((_, i) => rede(i, cenario, chave));
  }

  function renderKpis() {
    const j = estado.janela;
    const modo = estado.cenario;
    for (const [id, c] of cartoes) {
      const vas = rede(j, 'as_is', id);
      const vtb = rede(j, 'to_be', id);
      const d = variacao(vas, vtb);
      const vp = modo === 'as_is' ? vas : vtb;
      const vs = modo === 'as_is' ? vtb : vas;

      if (c.numero.textContent !== num(vp, c.k.casas)) {
        c.numero.textContent = num(vp, c.k.casas);
        if (c.anterior !== null) {
          c.numero.classList.remove('kpi-num-troca');
          void c.numero.offsetWidth;
          c.numero.classList.add('kpi-num-troca');
        }
      }
      c.anterior = vp;

      limpar(c.chipEl);
      c.cartao.dataset.modo = modo;
      const titulo = 'Variação do To-Be em relação ao As-Is neste horário';
      const classe = classeVariacao(d, c.k.menorMelhor);
      c.chipEl.append(el('span', { class: 'kpi-chip-comparar' }, chip(`To-Be ${pct(d)}`, classe, titulo)));
      if (modo === 'to_be') c.chipEl.append(el('span', { class: 'kpi-chip-modo' }, chip(`${pct(d)} vs As-Is`, classe, titulo)));
      else if (modo === 'as_is') c.chipEl.append(el('span', { class: 'kpi-chip-modo' }, chip(`To-Be: ${pct(d)}`, classe, titulo)));

      const pe = c.cartao.querySelector('.kpi-pe');
      limpar(pe);
      /* No modo comparar, cada cenário é uma linha: amostra de cor, nome e valor. A unidade vem junto
         do valor nos cartões largos; nos compactos ela não cabe e fica só no número grande do cartão. */
      if (modo === 'comparar') {
        for (const cenario of CENARIOS) {
          pe.append(el('span', { class: 'par par-cenario' },
            el('i', { class: `swatch swatch-${cenario === 'as_is' ? 'asis' : 'tobe'}`, 'aria-hidden': 'true' }),
            el('span', { class: 'par-nome', text: nomeCurtoCenario(cenario) }),
            el('span', { class: 'par-valor', text: num(cenario === 'as_is' ? vas : vtb, c.k.casas) }),
            el('span', { class: 'par-unidade', text: `\u00a0${c.k.unidade}` })));
        }
      } else {
        pe.append(el('span', { class: 'par' },
          el('span', { class: 'par-texto' }, `${nomeCurtoCenario(modo === 'as_is' ? 'to_be' : 'as_is')} neste horário: `),
          el('span', { class: 'par-valor', text: num(vs, c.k.casas) }),
          el('span', { class: 'par-unidade', text: `\u00a0${c.k.unidade}` })));
      }

      desenharSpark(c.cartao.querySelector('.kpi-spark'), serieRede(modo === 'as_is' ? 'as_is' : 'to_be', id), serieRede(modo === 'as_is' ? 'to_be' : 'as_is', id), j, modo === 'as_is' ? 'as_is' : 'to_be');
    }
  }

  function desenharSpark(moldura, principalS, outro, cursor, cenarioPrincipal) {
    limpar(moldura);
    const lo = Math.min(...principalS, ...outro);
    const hi = Math.max(...principalS, ...outro);
    const amp = hi - lo || 1;
    const y = (v) => 25 - ((v - lo) / amp) * 21;
    const d = (s) => s.map((v, i) => `${i ? 'L' : 'M'}${(((i + 0.5) / TOTAL_JANELAS) * 100).toFixed(2)} ${y(v).toFixed(2)}`).join('');
    const cx = (((cursor + 0.5) / TOTAL_JANELAS) * 100).toFixed(2);
    const cenarioOutro = cenarioPrincipal === 'as_is' ? 'to_be' : 'as_is';
    moldura.append(svg('svg', { class: 'spark', viewBox: '0 0 100 28', preserveAspectRatio: 'none' },
      svg('path', { class: `spark-linha spark-cenario-${cenarioOutro} spark-inativa`, d: d(outro) }),
      svg('path', { class: `spark-linha spark-cenario-${cenarioPrincipal} spark-ativa`, d: d(principalS) }),
      svg('line', { class: 'spark-cursor', x1: cx, x2: cx, y1: 0, y2: 28 }),
    ));
  }

  /* ───────────────────────── Gráfico de linhas (SVG) ───────────────────────── */

  let contadorGradiente = 0;

  function criarGraficoLinha(opcoes) {
    const altura = opcoes.altura;
    const M = { sup: 20, dir: 20, inf: 30, esq: 54 };
    const raiz = el('div', { class: 'graf', dataset: { modo: estado.cenario } });
    const idGradiente = `gradiente-area-${++contadorGradiente}`;
    const tela = svg('svg', { class: 'graf-svg', role: 'img', height: altura, 'aria-label': opcoes.titulo });
    const area = svg('path', { class: 'graf-area', fill: `url(#${idGradiente})` });
    /* camadas[0] = As-Is, camadas[1] = To-Be */
    const camadas = [svg('path', { class: 'graf-linha graf-cenario-as_is' }), svg('path', { class: 'graf-linha graf-cenario-to_be' })];
    const pontos = [svg('circle', { class: 'graf-ponto graf-cenario-as_is', r: 4 }), svg('circle', { class: 'graf-ponto graf-cenario-to_be', r: 4 })];
    const linhaCursor = svg('line', { class: 'graf-cursor-linha', y1: M.sup - 4, y2: altura - M.inf });
    const rotuloCursor = svg('text', { class: 'graf-cursor-rotulo', y: M.sup - 8 });
    const gCursor = svg('g', { class: 'graf-cursor' }, linhaCursor, ...pontos, rotuloCursor);
    const areaToque = svg('rect', { class: 'graf-toque', y: 0, height: altura });

    tela.append(
      svg('defs', null, svg('linearGradient', { id: idGradiente, x1: 0, y1: 0, x2: 0, y2: 1 },
        svg('stop', { offset: '0%', 'stop-color': 'currentColor', 'stop-opacity': 0.20 }),
        svg('stop', { offset: '100%', 'stop-color': 'currentColor', 'stop-opacity': 0 }))),
      svg('g', { class: 'graf-picos' }),
      svg('g', { class: 'graf-eixo-y' }),
      svg('g', { class: 'graf-eixo-x' }),
      area,
      ...camadas,
      gCursor,
      areaToque,
    );
    raiz.append(tela);

    let L = 0;
    let ultimo = null;        // último conjunto de dados recebido
    let anteriores = null;    // pontos antes da animação

    const xCentro = (i) => M.esq + ((i + 0.5) / TOTAL_JANELAS) * (L - M.esq - M.dir);
    const xBorda = (i) => M.esq + (i / TOTAL_JANELAS) * (L - M.esq - M.dir);

    function medir() {
      L = raiz.clientWidth;
      if (L <= 0) return;
      tela.setAttribute('width', L);
      tela.setAttribute('viewBox', `0 0 ${L} ${altura}`);
      areaToque.setAttribute('x', 0);
      areaToque.setAttribute('width', L);
      const gp = tela.querySelector('.graf-picos');
      const gx = tela.querySelector('.graf-eixo-x');
      limpar(gp); limpar(gx);
      for (const p of PICOS) {
        const x0 = xBorda(p.de);
        const x1 = xBorda(p.ate);
        gp.append(svg('rect', { class: 'graf-pico', x: x0, y: M.sup - 4, width: x1 - x0, height: altura - M.sup - M.inf + 4 }));
        if (x1 - x0 > 96) gp.append(svg('text', { class: 'graf-pico-rotulo', x: (x0 + x1) / 2, y: M.sup + 8, text: p.nome }));
      }
      const salto = L < 520 ? 4 : 2;
      for (let h = 6; h <= 22; h += salto) {
        const x = xBorda((h * 60 - MINUTO_INICIAL) / DURACAO_JANELA);
        gx.append(
          svg('line', { class: 'graf-marca', x1: x, x2: x, y1: altura - M.inf, y2: altura - M.inf + 5 }),
          svg('text', { class: 'graf-hora', x, y: altura - M.inf + 18, text: `${String(h).padStart(2, '0')}h`, 'text-anchor': h === 6 ? 'start' : h === 22 ? 'end' : 'middle' }),
        );
      }
    }

    function dominio(curvas) {
      const valores = curvas.flatMap((c) => c.valores);
      const lo = Math.min(...valores);
      const hi = Math.max(...valores);
      const passo = passoBonito(((hi - lo) || Math.abs(hi) || 1) * 1.3 / 4);
      return { min: Math.floor((lo - (hi - lo) * 0.12) / passo) * passo, max: Math.ceil((hi + (hi - lo) * 0.12) / passo) * passo, passo };
    }

    function pintar(pontosAtuais, dados, dom) {
      const y = (v) => altura - M.inf - ((v - dom.min) / (dom.max - dom.min)) * (altura - M.sup - M.inf);
      const d = (ps) => ps.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
      camadas[0].setAttribute('d', d(pontosAtuais[0]));
      camadas[1].setAttribute('d', d(pontosAtuais[1]));
      if (dados.comArea) {
        const ps = pontosAtuais[1];
        area.setAttribute('d', `${d(ps)}L${ps[ps.length - 1][0].toFixed(1)} ${altura - M.inf}L${ps[0][0].toFixed(1)} ${altura - M.inf}Z`);
      }
      area.style.display = dados.comArea ? '' : 'none';
    }

    function atualizar(dados) {
      ultimo = dados;
      if (L <= 0) { medir(); }
      raiz.dataset.modo = dados.modo;
      const dom = dominio(dados.curvas);
      const y = (v) => altura - M.inf - ((v - dom.min) / (dom.max - dom.min)) * (altura - M.sup - M.inf);
      const alvo = dados.curvas.map((c) => c.valores.map((v, i) => [xCentro(i), y(v)]));

      const gy = tela.querySelector('.graf-eixo-y');
      limpar(gy);
      for (let v = dom.min; v <= dom.max + dom.passo * 1e-6; v += dom.passo) {
        const yy = y(v);
        gy.append(
          svg('line', { class: 'graf-grade', x1: M.esq, x2: L - M.dir, y1: yy, y2: yy }),
          svg('text', { class: 'graf-valor-y', x: M.esq - 10, y: yy + 4, text: opcoes.formataEixo(v, dom.passo) }),
        );
      }

      const ativa = dados.indiceAtivo;
      const inativa = 1 - ativa;
      camadas[ativa].setAttribute('class', `graf-linha graf-cenario-${CENARIOS[ativa]} graf-linha-ativa`);
      camadas[inativa].setAttribute('class', `graf-linha graf-cenario-${CENARIOS[inativa]} graf-linha-inativa`);
      pontos[ativa].setAttribute('class', `graf-ponto graf-cenario-${CENARIOS[ativa]} graf-ponto-ativo`);
      pontos[inativa].setAttribute('class', `graf-ponto graf-cenario-${CENARIOS[inativa]} graf-ponto-inativo`);

      interpolar(anteriores, alvo, (ps) => pintar(ps, dados, dom));
      anteriores = alvo;

      const cx = xCentro(dados.cursor);
      gCursor.style.transform = `translateX(${cx}px)`;
      pontos.forEach((p, i) => { p.setAttribute('cy', alvo[i][dados.cursor][1]); p.style.display = dados.curvas[i].visivel ? '' : 'none'; });
      const naDireita = cx > L * 0.72;
      rotuloCursor.textContent = minParaHora(minJanela(dados.cursor));
      rotuloCursor.setAttribute('x', naDireita ? -8 : 8);
      rotuloCursor.setAttribute('text-anchor', naDireita ? 'end' : 'start');
      rotuloCursor.setAttribute('class', `graf-cursor-rotulo${naDireita ? ' graf-cursor-rotulo-direita' : ''}`);

      tela.setAttribute('aria-label', `${opcoes.titulo}. ${dados.resumo}`);
    }

    function aoTocar(e) {
      const r = tela.getBoundingClientRect();
      const px = (e.clientX - r.left) * (L / r.width);
      const i = Math.floor(((px - M.esq) / (L - M.esq - M.dir)) * TOTAL_JANELAS);
      opcoes.aoSelecionar(Math.max(0, Math.min(TOTAL_JANELAS - 1, i)));
    }
    areaToque.addEventListener('pointerdown', (e) => { areaToque.setPointerCapture(e.pointerId); aoTocar(e); });
    areaToque.addEventListener('pointermove', (e) => { if (e.buttons === 1) aoTocar(e); });

    const redimensionou = () => {
      medir();
      anteriores = null;
      if (ultimo) atualizar(ultimo);
    };
    medir();
    observarRedimensionamento(raiz, redimensionou);

    return { elemento: raiz, atualizar };
  }

  /* ───────────────────────── Séries do dia ───────────────────────── */

  let graficoSeries = null;
  let segmentoSeries = null;

  /* Faixas do resumo: as janelas de pico vindas dos dados e o dia útil inteiro. */
  function faixasResumo() {
    return [
      ...PICOS.map((p) => ({ rotulo: p.nome, de: p.de, ate: p.ate })),
      { rotulo: 'Dia útil', de: 0, ate: TOTAL_JANELAS },
    ];
  }

  function montarSeries() {
    segmentoSeries = montarSegmento($('series-abas'), 'kpi', KPIS.map((k) => ({ id: k.id, rotulo: k.curto })), (id) => {
      estado.kpi = id;
      agendarRender();
    });
    graficoSeries = criarGraficoLinha({
      altura: 372,
      titulo: 'Séries do dia por indicador',
      formataEixo: (v, passo) => num(v, passo < 1 ? 2 : passo < 10 ? 1 : 0),
      aoSelecionar: (i) => definirHorario(i),
    });
    $('series-graf').append(graficoSeries.elemento);

    const resumo = $('series-resumo');
    for (const f of faixasResumo()) {
      resumo.append(el('div', { class: 'resumo-item', role: 'listitem' },
        el('p', { class: 'resumo-rotulo' }, `${f.rotulo} `, el('span', { class: 'resumo-horario', text: `${minParaHora(minJanela(f.de))}–${minParaHora(minJanela(f.ate))}` })),
        el('p', { class: 'resumo-valores' },
          el('span', { class: 'resumo-asis', title: nomeCurtoCenario('as_is') }),
          el('span', { class: 'v-seta', text: '→', 'aria-hidden': 'true' }),
          el('span', { class: 'resumo-tobe', title: nomeCurtoCenario('to_be') }),
          el('span', { class: 'resumo-chip' }),
          el('span', { class: 'resumo-unidade' })),
      ));
    }
  }

  function renderSeries() {
    const k = KPIS.find((x) => x.id === estado.kpi);
    if (!k) throw new Error(`KPI "${estado.kpi}" não existe.`);
    segmentoSeries.marcar(k.id);
    const p = principal();
    const dadosCenarios = { as_is: serieRede('as_is', k.id), to_be: serieRede('to_be', k.id) };
    const ativo = estado.cenario === 'as_is' ? 0 : 1;
    graficoSeries.atualizar({
      modo: estado.cenario,
      cursor: estado.janela,
      indiceAtivo: ativo,
      comArea: ativo === 1,
      curvas: [
        { valores: dadosCenarios.as_is, visivel: true },
        { valores: dadosCenarios.to_be, visivel: true },
      ],
      resumo: `${rotuloJanela(estado.janela)}: ${nomeCurtoCenario('as_is')} ${num(dadosCenarios.as_is[estado.janela], k.casas)} ${k.unidade}; ${nomeCurtoCenario('to_be')} ${num(dadosCenarios.to_be[estado.janela], k.casas)} ${k.unidade}. Janelas de pico: ${PICOS.map((x) => `${x.nome.toLowerCase()} (${minParaHora(minJanela(x.de))}–${minParaHora(minJanela(x.ate))})`).join('; ')}.`,
    });
    renderResumoSeries(k, dadosCenarios);
  }

  /* Média simples das janelas de cada faixa, nos dois cenários, com a variação To-Be contra As-Is. */
  function renderResumoSeries(k, dadosCenarios) {
    const itens = $('series-resumo').children;
    faixasResumo().forEach((f, i) => {
      const media = (valores) => {
        let soma = 0;
        for (let j = f.de; j < f.ate; j++) soma += numBruto(valores[j], `serie.${k.id}[${j}]`);
        return soma / (f.ate - f.de);
      };
      const a = media(dadosCenarios.as_is);
      const b = media(dadosCenarios.to_be);
      const item = itens[i];
      item.querySelector('.resumo-asis').textContent = num(a, k.casas);
      item.querySelector('.resumo-tobe').textContent = num(b, k.casas);
      item.querySelector('.resumo-unidade').textContent = k.unidade;
      item.querySelector('.resumo-chip').replaceChildren(chipVariacao(variacao(a, b), k.menorMelhor));
      item.setAttribute('aria-label', `${f.rotulo}, ${minParaHora(minJanela(f.de))} às ${minParaHora(minJanela(f.ate))}: média ${nomeCurtoCenario('as_is')} ${num(a, k.casas)} ${k.unidade}, ${nomeCurtoCenario('to_be')} ${num(b, k.casas)} ${k.unidade}.`);
    });
  }

  /* ───────────────────────── Mapa esquemático ───────────────────────── */

  function criarMapa() {
    const moldura = $('mapa');
    const raiz = el('div', { class: 'mapa-interno' });
    const tela = svg('svg', { class: 'mapa-svg', role: 'group', 'aria-label': 'Mapa esquemático do Quadrilátero Central com os nove nós. Use Tab para percorrer os nós.' });
    const gVias = svg('g', { class: 'mapa-vias' });
    const gRotulosVias = svg('g', { class: 'mapa-rotulos-vias' });
    const gNos = svg('g', { class: 'mapa-nos' });
    const gRegua = svg('g', { class: 'mapa-regua' });
    tela.append(gVias, gRotulosVias, gNos, gRegua);
    raiz.append(tela);
    moldura.append(raiz);

    /* Margens do desenho, em px. À direita a margem é maior por causa do rótulo do nó mais a leste.
       Abaixo de LARGURA_COMPACTA os rótulos saem do desenho: os círculos passam a trazer um número
       e a legenda logo abaixo do mapa serve de chave. */
    const MARGEM = { esq: 36, dir: 100, sup: 26, inf: 26 };
    const MARGEM_COMPACTA = { esq: 30, dir: 30, sup: 22, inf: 22 };
    const LARGURA_COMPACTA = 560;
    const RAIO_COMPACTO = 12;
    let L = 0;
    let H = 0;
    let sx = 1;
    let sy = 1;
    let fator = 1;
    let compacto = false;
    const painelMapa = moldura.closest('.painel');
    /* No mapa compacto os círculos têm todos o mesmo tamanho; a descrição do painel diz o que há de fato. */
    const descricaoMapa = painelMapa.querySelector('.painel-desc');
    const DESCRICAO_MAPA = {
      amplo: 'Coordenadas normalizadas, y para o norte. O tamanho do círculo segue o comprimento da fila; a cor, o grau de saturação.',
      compacto: 'Coordenadas normalizadas, y para o norte. Cada círculo traz o número do nó; o valor ao lado é a fila em metros, e a cor, o grau de saturação.',
    };
    let px = (n) => ({ x: 0, y: 0 }); // substituído em medir()
    /* Células de valor da legenda de nós (preenchidas em montarLegendaMapa, atualizadas em atualizar). */
    const legendaNos = new Map();
    const legendaNota = el('p', { class: 'legenda-nota' });

    /* Nós: grupos persistentes, atualizados a cada renderização. */
    const grupos = new Map();
    for (const n of D.rede.nos) {
      const r = ROTULO_NO[n.id];
      const halo = svg('circle', { class: 'mapa-halo' });
      const base = svg('circle', { class: 'mapa-base' });
      const corpo = svg('circle', { class: 'mapa-corpo' });
      const metadeA = svg('path', { class: 'mapa-metade' });
      const metadeB = svg('path', { class: 'mapa-metade' });
      const valor = svg('text', { class: 'mapa-valor' });
      const fila = svg('text', { class: 'mapa-fila' });
      const linhas = r.mapaLinhas || [r.mapa];
      const rotulo = svg('text', { class: 'mapa-no-rotulo' }, ...linhas.map((t, i) => svg('tspan', { x: 0, dy: i === 0 ? 0 : 12, text: t })));
      const g = svg('g', { class: `mapa-no${n.tipo === 'calçadão' ? ' mapa-no-calcadao' : ''}${n.corredor_brt ? ' mapa-no-brt' : ''}`, role: 'button', tabindex: 0, 'aria-pressed': 'false', dataset: { no: n.id } },
        halo, base, corpo, metadeA, metadeB, valor, fila, rotulo);
      gNos.append(g);
      g.addEventListener('pointerenter', () => mostrarTooltipNo(n.id));
      g.addEventListener('pointerleave', () => { if (estado.noFixado !== n.id) esconderTooltip(); });
      g.addEventListener('focus', () => mostrarTooltipNo(n.id));
      g.addEventListener('blur', () => { if (estado.noFixado !== n.id) esconderTooltip(); });
      g.addEventListener('click', () => fixarNo(estado.noFixado === n.id ? null : n.id));
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fixarNo(estado.noFixado === n.id ? null : n.id); }
      });
      grupos.set(n.id, { n, g, halo, base, corpo, metadeA, metadeB, valor, fila, rotulo, numero: D.rede.nos.indexOf(n) + 1, cx: 0, cy: 0, r: 0 });
    }

    function medir() {
      L = moldura.clientWidth || 600;
      compacto = L < LARGURA_COMPACTA;
      const m = compacto ? MARGEM_COMPACTA : MARGEM;
      H = compacto
        ? Math.round(Math.min(420, Math.max(320, L)))
        : Math.round(Math.min(460, Math.max(430, L * 0.6)));
      sx = (L - m.esq - m.dir) / 100;
      sy = (H - m.sup - m.inf) / 100;
      fator = compacto ? 1 : Math.min(1, L / 760);
      px = (n) => ({ x: m.esq + n.x * sx, y: H - m.inf - n.y * sy });
      painelMapa.classList.toggle('mapa-compacto', compacto);
      descricaoMapa.textContent = compacto ? DESCRICAO_MAPA.compacto : DESCRICAO_MAPA.amplo;
      tela.setAttribute('width', L);
      tela.setAttribute('height', H);
      tela.setAttribute('viewBox', `0 0 ${L} ${H}`);
      limpar(gVias); limpar(gRotulosVias); limpar(gRegua);
      for (const n of D.rede.nos) {
        const p = px(n);
        const gr = grupos.get(n.id);
        gr.cx = p.x; gr.cy = p.y;
        gr.g.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
      }
      for (const via of D.rede.vias_limite) {
        const geo = GEO_VIAS[via.nome];
        const pontos = geo.nos.map((id) => px(NO_POR_ID.get(id)));
        const d = pontos.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
        const corredor = NOS_CORREDOR.every((id) => geo.nos.includes(id));
        const classe = geo.traco === 'calcadao' ? 'via via-calcadao' : corredor ? 'via via-brt' : 'via via-comum';
        if (corredor) gVias.append(svg('path', { class: 'via via-brt-halo', d }));
        gVias.append(svg('path', { class: `${classe}${corredor ? ' via-corredor' : ''}`, d, 'data-via': via.nome }));

        const rp = ROTULO_VIAS[via.nome];
        const linhas = rp.linhas || [via.nome];
        const rotuloVia = svg('text', { class: `mapa-via-rotulo${geo.traco === 'calcadao' ? ' mapa-via-rotulo-calcadao' : ''}`, 'text-anchor': rp.alinhamento },
          ...linhas.map((txt, i) => svg('tspan', { dy: i === 0 ? 0 : 12, text: txt })));
        gRotulosVias.append(rotuloVia);
        let x;
        let y;
        let rotacao = 0;
        if (rp.ancora) {
          const a = px(NO_POR_ID.get(rp.ancora[0]));
          const b = px(NO_POR_ID.get(rp.ancora[1]));
          const comprimento = Math.hypot(b.x - a.x, b.y - a.y);
          /* Com aPartirDe, a ponta mais próxima do texto fica a essa distância (em px) do início do trecho. */
          const posicao = rp.aPartirDe === undefined ? rp.t : (rp.aPartirDe + rotuloVia.getComputedTextLength() / 2) / comprimento;
          x = a.x + (b.x - a.x) * posicao + rp.deslocamento[0];
          y = a.y + (b.y - a.y) * posicao + rp.deslocamento[1];
          if (rp.paralelo) {
            rotacao = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
            if (rotacao > 90 || rotacao < -90) rotacao += 180; // o texto sempre se lê da esquerda para a direita
          }
        } else {
          x = m.esq + rp.x * sx;
          y = H - m.inf - rp.y * sy;
        }
        rotuloVia.setAttribute('x', x);
        rotuloVia.setAttribute('y', y);
        for (const linha of rotuloVia.children) linha.setAttribute('x', x);
        if (rotacao) rotuloVia.setAttribute('transform', `rotate(${rotacao.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})`);
      }
      const rx = L - 26;
      const ry = 34;
      gRegua.append(
        svg('line', { class: 'regua-linha', x1: rx, x2: rx, y1: ry, y2: ry - 18 }),
        svg('path', { class: 'regua-ponta', d: `M${rx - 5} ${ry - 12}L${rx} ${ry - 20}L${rx + 5} ${ry - 12}Z` }),
        svg('text', { class: 'regua-texto', x: rx, y: ry + 14, 'text-anchor': 'middle', text: 'N' }),
      );
    }

    function raio(fila) {
      const limite = 200;
      return (9 + 13 * Math.sqrt(Math.min(Math.max(fila, 0), limite) / limite)) * fator;
    }

    function atualizar() {
      const j = estado.janela;
      const modo = estado.cenario;
      const p = principal();
      const priorizados = brt(j, 'to_be', 'onibus_priorizados');
      for (const [id, gr] of grupos) {
        const n = gr.n;
        const rp = registroNo(j, p, id);
        let r;
        let rRotulo;
        let filaPrincipal = null;   // só os nós veiculares têm fila
        if (n.tipo === 'calçadão') {
          r = compacto ? RAIO_COMPACTO : 11 * fator;
          rRotulo = r;
          gr.corpo.setAttribute('r', r);
          gr.corpo.setAttribute('class', 'mapa-corpo mapa-corpo-calcadao');
          gr.valor.textContent = compacto ? String(gr.numero) : 'XV';
        } else {
          const fp = campoNo(rp, 'fila_m', j, p, id);
          const xs = campoNo(registroNo(j, secundario(), id), 'x_grau_sat', j, secundario(), id);
          const xp = campoNo(rp, 'x_grau_sat', j, p, id);
          filaPrincipal = fp;
          r = compacto ? RAIO_COMPACTO : raio(modo === 'comparar' ? Math.max(fp, campoNo(registroNo(j, 'as_is', id), 'fila_m', j, 'as_is', id)) : fp);
          rRotulo = r;
          gr.valor.textContent = compacto ? String(gr.numero) : num(fp, 0);
          if (modo === 'comparar') {
            gr.corpo.style.display = 'none';
            gr.metadeA.style.display = '';
            gr.metadeB.style.display = '';
            gr.metadeA.setAttribute('d', `M0 ${-r}A${r} ${r} 0 0 0 0 ${r}Z`);
            gr.metadeB.setAttribute('d', `M0 ${-r}A${r} ${r} 0 0 1 0 ${r}Z`);
            gr.metadeA.setAttribute('class', `mapa-metade ${corSaturacao(xs)}`);
            gr.metadeB.setAttribute('class', `mapa-metade ${corSaturacao(xp)}`);
          } else {
            gr.corpo.style.display = '';
            gr.metadeA.style.display = 'none';
            gr.metadeB.style.display = 'none';
            gr.corpo.setAttribute('r', r);
            gr.corpo.setAttribute('class', `mapa-corpo ${corSaturacao(xp)}`);
          }
        }
        /* No mapa compacto o círculo traz o número do nó e a fila (em metros) vem escrita ao lado,
           além do halo de priorização — a leitura não depende de toque. */
        const ladoFila = ROTULO_NO[id].fila;
        if (compacto && ladoFila && filaPrincipal !== null) {
          const afastamento = r + 11;
          gr.fila.textContent = num(filaPrincipal, 0);
          gr.fila.setAttribute('text-anchor', ladoFila === 'esq' ? 'end' : ladoFila === 'dir' ? 'start' : 'middle');
          gr.fila.setAttribute('x', ladoFila === 'esq' ? -afastamento : ladoFila === 'dir' ? afastamento : 0);
          gr.fila.setAttribute('y', ladoFila === 'acima' ? -(afastamento + 3) : 3.5);
          gr.fila.style.display = '';
        } else {
          gr.fila.textContent = '';
          gr.fila.style.display = 'none';
        }
        gr.base.setAttribute('r', r + 3);
        const prioritizado = n.corredor_brt && modo !== 'as_is' && priorizados > 0;
        gr.halo.style.display = prioritizado ? '' : 'none';
        gr.halo.setAttribute('r', r + 7 * fator);
        gr.valor.setAttribute('y', 3.5 * fator);
        const pos = ROTULO_NO[id].pos;
        const nLinhas = (ROTULO_NO[id].mapaLinhas || [ROTULO_NO[id].mapa]).length;
        /* Cada tspan precisa do mesmo x do <text>; sem isso a segunda linha volta para x = 0. */
        const x = pos.ancora === 'start' ? rRotulo + 9 * fator : pos.ancora === 'end' ? -(rRotulo + 9 * fator) : pos.dx || 0;
        gr.rotulo.setAttribute('x', x);
        for (const linha of gr.rotulo.children) linha.setAttribute('x', x);
        gr.rotulo.setAttribute('y', pos.lado === 'acima' ? -(rRotulo + 12 * fator) : pos.lado === 'abaixo' ? rRotulo + 21 * fator : 9 - (nLinhas - 1) * 7);
        gr.rotulo.setAttribute('text-anchor', pos.ancora);
          gr.g.setAttribute('aria-pressed', estado.noFixado === id ? 'true' : 'false');
        gr.g.setAttribute('aria-label', rotuloAcessivelNo(id));
      }
      /* Legenda de nós (visível no mapa compacto): fila no cenário principal e cor de saturação do nó. */
      for (const [id, item] of legendaNos) {
        if (NO_POR_ID.get(id).tipo === 'calçadão') {
          item.quadrado.style.display = 'none';
          item.texto.textContent = 'sem fila veicular';
          item.texto.removeAttribute('title');
        } else {
          const fila = campoNo(registroNo(j, p, id), 'fila_m', j, p, id);
          item.quadrado.style.display = '';
          item.quadrado.setAttribute('class', `quadrado ${corSaturacao(campoNo(registroNo(j, p, id), 'x_grau_sat', j, p, id))}`);
          item.texto.textContent = `${num(fila, 1)}\u00a0m`;
          item.texto.title = `Fila no ${nomeCurtoCenario(p)} em ${rotuloJanela(j)}`;
        }
      }
      legendaNota.textContent = `Número dentro do círculo: o nó. Valor ao lado do círculo: fila em metros no ${nomeCurtoCenario(p)}.`;
      if (estado.noFixado) mostrarTooltipNo(estado.noFixado);
      else esconderTooltip();
    }

    medir();
    observarRedimensionamento(moldura, () => { medir(); atualizar(); });

    montarLegendaMapa(legendaNos, legendaNota);
    return { atualizar };
  }

  /* Texto de um nó para leitores de tela e para o tooltip. */
  function linhasNo(id, cenario) {
    const j = estado.janela;
    const n = NO_POR_ID.get(id);
    if (n.tipo === 'calçadão') {
      const r = registroNo(j, cenario, id);
      return [
        ['Espera de pedestre', `${num(campoNo(r, 'espera_pedestre_s', j, cenario, id), 1)} s`],
        ['Espera de ciclista', `${num(campoNo(r, 'espera_ciclista_s', j, cenario, id), 1)} s`],
      ];
    }
    const r = registroNo(j, cenario, id);
    return [
      ['Fila', `${num(campoNo(r, 'fila_m', j, cenario, id), 1)} m`],
      ['Atraso', `${num(campoNo(r, 'atraso_s', j, cenario, id), 1)} s/veíc.`],
      ['Saturação', num(campoNo(r, 'x_grau_sat', j, cenario, id), 2)],
      ['Tempo de viagem', `${num(campoNo(r, 'tempo_viagem_s', j, cenario, id), 1)} s`],
      ['Ciclo', `${num(campoNo(r, 'ciclo_s', j, cenario, id), 0)} s`],
      ['Verde A / B', `${num(campoNo(r, 'verde_a_s', j, cenario, id), 0)} / ${num(campoNo(r, 'verde_b_s', j, cenario, id), 0)} s`],
    ];
  }

  function rotuloAcessivelNo(id) {
    const n = NO_POR_ID.get(id);
    const r = ROTULO_NO[id];
    const cenarios = estado.cenario === 'comparar' ? ['as_is', 'to_be'] : [principal()];
    const partes = cenarios.map((c) => `${nomeCurtoCenario(c)}: ${linhasNo(id, c).map(([k, v]) => `${k} ${v}`).join(', ')}`);
    return `${r.curto}${r.referencia ? ` (${r.referencia})` : ''}${n.corredor_brt ? ', corredor BRT' : ''}. ${partes.join('. ')}.`;
  }

  function fixarNo(id) {
    estado.noFixado = id;
    for (const g of document.querySelectorAll('.mapa-no')) g.setAttribute('aria-pressed', g.dataset.no === id ? 'true' : 'false');
    if (id) mostrarTooltipNo(id); else esconderTooltip();
    destacarLinhaTabela(id);
  }

  function mostrarTooltipNo(id) {
    const tooltip = $('tooltip-mapa');
    const n = NO_POR_ID.get(id);
    const r = ROTULO_NO[id];
    const cenarios = estado.cenario === 'comparar' ? ['as_is', 'to_be'] : [principal()];
    const linhasA = linhasNo(id, 'as_is');
    const linhasB = linhasNo(id, 'to_be');
    limpar(tooltip);
    tooltip.append(
      el('p', { class: 'tooltip-titulo' }, r.referencia || r.curto, ...(n.corredor_brt ? [' ', el('span', { class: 'tag tag-brt', text: 'BRT' })] : [])),
      el('p', { class: 'tooltip-sub', text: n.nome }),
      el('table', { class: 'tooltip-tabela' },
        el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Indicador' }), ...cenarios.map((c) => el('th', { scope: 'col', text: nomeCurtoCenario(c) })))),
        el('tbody', null, linhasA.map(([chave], i) => el('tr', null,
          el('th', { scope: 'row', text: chave }),
          ...cenarios.map((c) => el('td', { class: `td-cenario-${c}`, text: (c === 'as_is' ? linhasA : linhasB)[i][1] })),
        ))),
      ),
      el('p', { class: 'tooltip-pe', text: 'Clique ou pressione Enter para fixar.' }),
    );
    tooltip.hidden = false;
    const g = document.querySelector(`.mapa-no[data-no="${id}"]`);
    const raio = Number(g.querySelector('.mapa-base').getAttribute('r'));
    const moldura = $('mapa-moldura');
    const larguraTooltip = tooltip.offsetWidth;
    const esquerda = g.transform.baseVal.getItem(0).matrix.e;
    const topo = g.transform.baseVal.getItem(0).matrix.f;
    let x = esquerda + raio + 12;
    if (x + larguraTooltip > moldura.clientWidth) x = esquerda - raio - 12 - larguraTooltip;
    const y = Math.max(8, Math.min(topo - 28, moldura.clientHeight - tooltip.offsetHeight - 8));
    tooltip.style.left = `${Math.max(4, x)}px`;
    tooltip.style.top = `${y}px`;
  }

  function esconderTooltip() {
    $('tooltip-mapa').hidden = true;
  }

  /* Legenda do mapa. A lista de nós só aparece no mapa compacto, onde os nomes saem do desenho;
     cada linha traz o número do círculo, o nome e a fila no cenário selecionado. */
  function montarLegendaMapa(legendaNos, legendaNota) {
    const legenda = $('mapa-legenda');
    const nos = D.rede.nos.map((n, i) => {
      const quadrado = el('span', { class: 'quadrado', 'aria-hidden': 'true' });
      const texto = el('span', { class: 'legenda-no-valor' });
      legendaNos.set(n.id, { quadrado, texto });
      return el('li', null,
        el('span', { class: 'legenda-num', text: String(i + 1), 'aria-hidden': 'true' }),
        el('span', { class: 'legenda-no-nome', text: `${ROTULO_NO[n.id].curto}${n.corredor_brt ? ' (corredor BRT)' : ''}${n.tipo === 'calçadão' ? ' (calçadão)' : ''}` }),
        el('span', { class: 'legenda-no-leitura' }, quadrado, texto));
    });
    legenda.append(
      el('div', { class: 'legenda-item' }, el('span', { class: 'legenda-titulo', text: 'Grau de saturação' }),
        el('span', { class: 'quadrado sat-ok', 'aria-hidden': 'true' }), el('span', { text: `< ${num(SAT_ATENCAO, 2)}` }),
        el('span', { class: 'quadrado sat-atencao', 'aria-hidden': 'true' }), el('span', { text: `${num(SAT_ATENCAO, 2)}–${num(SAT_CRITICO, 2)}` }),
        el('span', { class: 'quadrado sat-critico', 'aria-hidden': 'true' }), el('span', { text: `≥ ${num(SAT_CRITICO, 2)}` })),
      el('div', { class: 'legenda-item legenda-tamanho' }, el('span', { class: 'legenda-titulo', text: 'Tamanho do círculo' }), el('span', { text: 'comprimento da fila em metros; número dentro do círculo' }),
        svg('svg', { class: 'legenda-svg', viewBox: '0 0 70 26', 'aria-hidden': 'true' }, svg('circle', { class: 'legenda-circulo', cx: 10, cy: 13, r: 9 }), svg('circle', { class: 'legenda-circulo', cx: 36, cy: 13, r: 13 }), svg('text', { class: 'legenda-svg-texto', x: 54, y: 17, text: 'm' }))),
      el('div', { class: 'legenda-item' }, el('span', { class: 'legenda-titulo', text: 'Vias' }),
        svg('svg', { class: 'legenda-svg legenda-svg-linha', viewBox: '0 0 34 8', 'aria-hidden': 'true' }, svg('line', { class: 'linha-comum', x1: 1, x2: 33, y1: 4, y2: 4 })), el('span', { text: 'via limite' }),
        svg('svg', { class: 'legenda-svg legenda-svg-linha', viewBox: '0 0 34 8', 'aria-hidden': 'true' }, svg('line', { class: 'linha-brt', x1: 1, x2: 33, y1: 4, y2: 4 })), el('span', { text: 'corredor BRT' }),
        svg('svg', { class: 'legenda-svg legenda-svg-linha', viewBox: '0 0 34 8', 'aria-hidden': 'true' }, svg('line', { class: 'linha-calcadao', x1: 1, x2: 33, y1: 4, y2: 4 })), el('span', { text: 'calçadão, só pedestres e ciclistas' })),
      el('div', { class: 'legenda-item' }, el('span', { class: 'legenda-titulo', text: 'Priorização' }),
        svg('svg', { class: 'legenda-svg', viewBox: '0 0 26 26', 'aria-hidden': 'true' }, svg('circle', { class: 'legenda-halo', cx: 13, cy: 13, r: 10 })), el('span', { text: 'priorização de ônibus ativa na janela (To-Be)' })),
      el('div', { class: 'legenda-vias' },
        el('p', { class: 'legenda-titulo', text: 'Nós do mapa' }),
        legendaNota,
        el('ol', { class: 'legenda-lista legenda-lista-nos' }, ...nos),
        el('p', { class: 'legenda-titulo', text: 'Vias limite' }),
        el('ul', { class: 'legenda-lista' }, ...D.rede.vias_limite.map((via, i) => el('li', null,
          el('span', { text: exigir(via.nome, `rede.vias_limite[${i}].nome`) }),
          el('span', { class: 'legenda-lado', text: `lado ${exigir(via.lado, `rede.vias_limite[${i}].lado`)}` })))),
      ),
    );
  }

  /* ───────────────────────── Interseções ───────────────────────── */

  const NOS_VEICULARES = () => D.rede.nos.filter((n) => n.tipo === 'veicular').map((n) => n.id);
  const NO_CALCADAO = () => {
    const nos = D.rede.nos.filter((n) => n.tipo === 'calçadão').map((n) => n.id);
    if (nos.length !== 1) throw new Error(`rede.nos: esperado 1 nó do tipo "calçadão", encontrados ${nos.length}.`);
    return nos[0];
  };

  function th(conteudo, escopo, extra) {
    return el('th', { scope: escopo, ...(extra || {}) }, typeof conteudo === 'string' ? el('span', { text: conteudo }) : conteudo);
  }

  function td(...filhos) {
    return el('td', null, ...filhos);
  }

  /* Célula com o valor principal e, quando os dois cenários estão visíveis, o secundário abaixo. */
  function celulaCenario(vp, vs, casas, unidade, modo, classe) {
    const principalEl = el('span', { class: `v-p ${classe || ''}` }, `${num(vp, casas)}`, unidade ? el('span', { class: 'v-un', text: `\u00a0${unidade}` }) : null);
    if (modo !== 'comparar') return td(principalEl);
    return td(el('span', { class: 'v-par' }, principalEl, el('span', { class: 'v-s' }, `${num(vs, casas)}`, unidade ? el('span', { class: 'v-un', text: `\u00a0${unidade}` }) : null)));
  }

  function barraSaturacao(x, classe) {
    return el('span', { class: 'barra', 'aria-hidden': 'true' }, el('i', { class: classe, style: `width:${Math.min(100, x * 100).toFixed(1)}%` }));
  }

  function faseNo(id) {
    const c = CONTROLE_POR_ID.get(id);
    if (!c) throw new Error(`controle.nos não inclui o nó "${id}".`);
    return c;
  }

  function renderIntersecoes() {
    const j = estado.janela;
    const modo = estado.cenario;
    const p = principal();
    const s = secundario();
    const linhas = NOS_VEICULARES().map((id) => ({ id, fila: campoNo(registroNo(j, p, id), 'fila_m', j, p, id) }));
    linhas.sort((a, b) => b.fila - a.fila || NOS_VEICULARES().indexOf(a.id) - NOS_VEICULARES().indexOf(b.id));

    $('intersecoes-nota').textContent = modo === 'comparar'
      ? `Ordenado por fila no To-Be. Em cada célula: valor no To-Be e, abaixo em menor corpo, o valor no As-Is.`
      : `Ordenado por fila no ${nomeCurtoCenario(p)}. A última coluna dá a variação do To-Be em relação ao As-Is.`;

    const tabela = $('tabela-intersecoes');
    limpar(tabela);
    const verdeA = faseNo(linhas[0].id).fases;
    tabela.append(
      el('caption', { class: 'sr-only', text: 'Interseções veiculares no horário selecionado, ordenadas por comprimento de fila' }),
      el('thead', null, el('tr', null,
        th('#', 'col'),
        th('Interseção', 'col'),
        th('Fila', 'col', { title: 'Comprimento de fila em metros' }),
        th(el('span', { text: 'Δ fila' }), 'col', { title: 'Variação do To-Be em relação ao As-Is' }),
        th('Atraso', 'col', { title: 'Atraso médio em segundos por veículo' }),
        th('Saturação', 'col', { title: 'Grau de saturação x' }),
        th('Ciclo', 'col', { title: 'Ciclo em segundos' }),
        th('Verde A', 'col', { title: `Verde da fase A em segundos (${verdeA.a})` }),
        th('Verde B', 'col', { title: `Verde da fase B em segundos (${verdeA.b})` }),
      )),
      el('tbody', null, linhas.map(({ id }, i) => {
        const rp = registroNo(j, p, id);
        const rs = registroNo(j, s, id);
        const f = faseNo(id).fases;
        const vas = campoNo(registroNo(j, 'as_is', id), 'fila_m', j, 'as_is', id);
        const vtb = campoNo(registroNo(j, 'to_be', id), 'fila_m', j, 'to_be', id);
        const d = variacao(vas, vtb);
        const xp = campoNo(rp, 'x_grau_sat', j, p, id);
        const n = NO_POR_ID.get(id);
        const r = ROTULO_NO[id];
        return el('tr', { dataset: { no: id } },
          td(el('span', { class: 'ordem', text: String(i + 1).padStart(2, '0') })),
          td(el('span', { class: 'no-nome' }, n.corredor_brt ? el('span', { class: 'tag tag-brt', text: 'BRT' }) : null, r.curto),
            el('span', { class: 'no-sub', text: `${r.referencia ? `${r.referencia} · ` : ''}A: ${f.a} · B: ${f.b}` })),
          celulaCenario(campoNo(rp, 'fila_m', j, p, id), campoNo(rs, 'fila_m', j, s, id), 1, 'm', modo),
          td(d === null ? el('span', { class: 'v-s', text: '—' }) : chip(pct(d), classeVariacao(d, true))),
          celulaCenario(campoNo(rp, 'atraso_s', j, p, id), campoNo(rs, 'atraso_s', j, s, id), 1, 's', modo),
          td(el('span', { class: 'v-par' },
            el('span', { class: 'v-p' }, num(xp, 2), modo === 'comparar' ? el('span', { class: 'v-un', text: `\u00a0(${num(campoNo(rs, 'x_grau_sat', j, s, id), 2)})` }) : null),
            barraSaturacao(xp, corSaturacao(xp)))),
          celulaCenario(campoNo(rp, 'ciclo_s', j, p, id), campoNo(rs, 'ciclo_s', j, s, id), 0, 's', modo),
          celulaCenario(campoNo(rp, 'verde_a_s', j, p, id), campoNo(rs, 'verde_a_s', j, s, id), 0, 's', modo),
          celulaCenario(campoNo(rp, 'verde_b_s', j, p, id), campoNo(rs, 'verde_b_s', j, s, id), 0, 's', modo),
        );
      })),
    );
    destacarLinhaTabela(estado.noFixado);
  }

  function destacarLinhaTabela(id) {
    for (const tr of document.querySelectorAll('#tabela-intersecoes tbody tr')) tr.classList.toggle('focado', tr.dataset.no === id);
    for (const g of document.querySelectorAll('.mapa-no')) g.classList.toggle('focado', g.dataset.no === id);
  }

  function planoNo(id, chave) {
    const c = faseNo(id);
    const plano = exigir(c[chave], `controle.nos[${id}].${chave}`);
    return {
      ciclo: numBruto(exigir(plano.ciclo_s, `${chave}.ciclo_s`), `controle.nos[${id}].${chave}.ciclo_s`),
      a: numBruto(exigir(plano.verde_a_s, `${chave}.verde_a_s`), `controle.nos[${id}].${chave}.verde_a_s`),
      b: numBruto(exigir(plano.verde_b_s, `${chave}.verde_b_s`), `controle.nos[${id}].${chave}.verde_b_s`),
    };
  }

  function renderCalcadao() {
    const id = NO_CALCADAO();
    const j = estado.janela;
    const asis = registroNo(j, 'as_is', id);
    const tobe = registroNo(j, 'to_be', id);
    const pa = planoNo(id, 'plano_asis');
    const pt = planoNo(id, 'plano_tobe_pico');
    const fases = faseNo(id).fases;
    const linhas = [
      ['Espera de pedestre (s)', campoNo(asis, 'espera_pedestre_s', j, 'as_is', id), campoNo(tobe, 'espera_pedestre_s', j, 'to_be', id), 1, true, 'Na janela'],
      ['Espera de ciclista (s)', campoNo(asis, 'espera_ciclista_s', j, 'as_is', id), campoNo(tobe, 'espera_ciclista_s', j, 'to_be', id), 1, true, 'Na janela'],
      ['Ciclo (s)', pa.ciclo, pt.ciclo, 0, false, `Plano As-Is / plano To-Be de pico`],
      [`Verde de pedestres (s) — fase A: ${fases.a}`, pa.a, pt.a, 0, false, 'Plano As-Is / plano To-Be de pico'],
      [`Verde de ciclistas (s) — fase B: ${fases.b}`, pa.b, pt.b, 0, false, 'Plano As-Is / plano To-Be de pico'],
    ];
    const tabela = $('tabela-calcadao');
    limpar(tabela);
    const enfase = estado.cenario === 'as_is' ? 'as_is' : 'to_be';
    tabela.append(
      el('caption', { class: 'sr-only', text: 'Calçadão da Rua XV: esperas de pedestres e ciclistas e plano semafórico' }),
      el('thead', null, el('tr', null, th('Indicador', 'col'), th('As-Is', 'col'), th('To-Be', 'col'), th('Δ To-Be vs As-Is', 'col'))),
      el('tbody', null, linhas.map(([rotulo, va, vt, casas, menorMelhor, origem]) => {
        const d = variacao(va, vt);
        return el('tr', { title: origem },
          th(rotulo, 'row'),
          el('td', { class: `td-cenario-as_is${enfase === 'as_is' ? ' td-enfase' : ''}`, text: num(va, casas) }),
          el('td', { class: `td-cenario-to_be${enfase === 'to_be' ? ' td-enfase' : ''}`, text: num(vt, casas) }),
          td(d === null ? '—' : chip(pct(d), classeVariacao(d, menorMelhor))),
        );
      })),
    );
  }

  /* ───────────────────────── Corredor BRT ───────────────────────── */

  let graficoBrt = null;
  let segmentoBrt = null;

  function montarBrt() {
    segmentoBrt = montarSegmento($('brt-abas'), 'kpi-brt', KPIS_BRT.map((k) => ({ id: k.id, rotulo: k.rotulo })), (id) => {
      estado.kpiBrt = id;
      agendarRender();
    });
    graficoBrt = criarGraficoLinha({
      altura: 210,
      titulo: 'Ônibus do corredor BRT por horário',
      formataEixo: (v, passo) => num(v, passo < 1 ? 1 : 0),
      aoSelecionar: (i) => definirHorario(i),
    });
    $('brt-graf').append(graficoBrt.elemento);
  }

  function renderBrt() {
    const j = estado.janela;
    const modo = estado.cenario;
    const k = KPIS_BRT.find((x) => x.id === estado.kpiBrt);
    if (!k) throw new Error(`Indicador do BRT "${estado.kpiBrt}" não existe.`);
    segmentoBrt.marcar(k.id);

    const serie = { as_is: BRT.as_is.map((_, i) => brt(i, 'as_is', k.id)), to_be: BRT.to_be.map((_, i) => brt(i, 'to_be', k.id)) };
    const ativo = modo === 'as_is' ? 0 : 1;
    graficoBrt.atualizar({
      modo,
      cursor: j,
      indiceAtivo: ativo,
      comArea: false,
      curvas: [{ valores: serie.as_is, visivel: true }, { valores: serie.to_be, visivel: true }],
      resumo: `${rotuloJanela(j)}: ${k.rotulo.toLowerCase()} do ônibus — As-Is ${num(serie.as_is[j], 1)} s; To-Be ${num(serie.to_be[j], 1)} s.`,
    });

    const fatos = $('brt-fatos');
    limpar(fatos);
    const priorDia = BRT.to_be.reduce((soma, _, i) => soma + brt(i, 'to_be', 'onibus_priorizados'), 0);
    fatos.append(
      fato('Ônibus priorizados na janela', `${num(brt(j, 'to_be', 'onibus_priorizados'), 1)}`, 'To-Be', `${num(brt(j, 'as_is', 'onibus_priorizados'), 1)} no As-Is`),
      fato('Ônibus priorizados no dia útil', num(priorDia, 0), 'soma das janelas, To-Be', `${num(BRT.as_is.reduce((soma, _, i) => soma + brt(i, 'as_is', 'onibus_priorizados'), 0), 1)} no As-Is`),
      fato('Espera média na janela', `${num(brt(j, modo === 'as_is' ? 'as_is' : 'to_be', 'espera_media_s'), 1)} s`, nomeCurtoCenario(modo === 'as_is' ? 'as_is' : 'to_be'), `${num(brt(j, modo === 'as_is' ? 'to_be' : 'as_is', 'espera_media_s'), 1)} s no ${nomeCurtoCenario(modo === 'as_is' ? 'to_be' : 'as_is')}`),
      fato('Atraso médio na janela', `${num(brt(j, modo === 'as_is' ? 'as_is' : 'to_be', 'atraso_medio_onibus_s'), 1)} s`, nomeCurtoCenario(modo === 'as_is' ? 'as_is' : 'to_be'), `${num(brt(j, modo === 'as_is' ? 'to_be' : 'as_is', 'atraso_medio_onibus_s'), 1)} s no ${nomeCurtoCenario(modo === 'as_is' ? 'to_be' : 'as_is')}`),
    );

    const tabela = $('brt-planos');
    limpar(tabela);
    tabela.append(
      el('caption', { class: 'sr-only', text: 'Planos semafóricos dos nós do corredor BRT' }),
      el('thead', null, el('tr', null,
        th('Nó', 'col'),
        th('Plano As-Is', 'col', { title: 'Ciclo · verde A / verde B, em segundos' }),
        th('Plano To-Be de pico', 'col', { title: 'Ciclo · verde A / verde B, em segundos' }),
        th('Atuações por hora', 'col'),
        th('Ônibus priorizados no dia', 'col'),
        th('Espera do ônibus (s)', 'col', { title: 'Espera média por ônibus por sinal: As-Is → To-Be' }),
      )),
      el('tbody', null, NOS_CORREDOR.map((id) => {
        const c = faseNo(id);
        const pa = planoNo(id, 'plano_asis');
        const pt = planoNo(id, 'plano_tobe_pico');
        return el('tr', null,
          td(el('span', { class: 'no-nome' }, ROTULO_NO[id].curto)),
          td(el('span', { class: 'mono', text: `${num(pa.ciclo, 0)} · ${num(pa.a, 0)} / ${num(pa.b, 0)}` })),
          td(el('span', { class: 'mono', text: `${num(pt.ciclo, 0)} · ${num(pt.a, 0)} / ${num(pt.b, 0)}` })),
          td(el('span', { class: 'mono', text: num(numBruto(c.atuacoes_por_h, `controle.nos[${id}].atuacoes_por_h`), 0) })),
          td(el('span', { class: 'mono', text: num(numBruto(c.onibus_priorizados_dia, `controle.nos[${id}].onibus_priorizados_dia`), 0) })),
          td(el('span', { class: 'mono' }, esperaTexto(esperaOnibus(id, 'as_is'), `controle.nos[${id}].espera_onibus_s.as_is`), el('span', { class: 'v-seta', text: ' → ' }), esperaTexto(esperaOnibus(id, 'to_be'), `controle.nos[${id}].espera_onibus_s.to_be`))),
        );
      })),
    );
  }

  /* Espera média do ônibus por sinal. O valor é nulo fora do corredor, onde não há ônibus a priorizar:
     nesse caso é "não aplicável", não um dado ausente. Nulo num nó do corredor é inconsistência dos dados. */
  function esperaOnibus(id, cenario) {
    const espera = exigir(faseNo(id).espera_onibus_s, `controle.nos[${id}].espera_onibus_s`);
    const caminho = `controle.nos[${id}].espera_onibus_s.${cenario}`;
    const valor = espera[cenario];
    if (valor === undefined) throw new Error(`Chave ausente em dados: ${caminho}`);
    if (valor === null) {
      if (NOS_CORREDOR.includes(id)) throw new Error(`${caminho} é nulo em um nó do corredor BRT.`);
      return null;
    }
    return numBruto(valor, caminho);
  }

  function esperaTexto(v, caminho) {
    if (v === null) {
      return el('span', { class: 'nao-aplicavel', text: 'não aplicável', title: `${caminho}: fora do corredor BRT, não há espera de ônibus a medir.` });
    }
    return el('span', { text: num(v, 1) });
  }

  function fato(rotulo, valor, nota, pe) {
    return el('div', { class: 'fato' },
      el('p', { class: 'fato-rotulo', text: rotulo }),
      el('p', { class: 'fato-valor', text: valor }),
      el('p', { class: 'fato-nota', text: nota }),
      el('p', { class: 'fato-pe', text: pe }),
    );
  }

  /* ───────────────────────── Ambiente: emissões ───────────────────────── */

  function janelaEmissao(cenario, janela) {
    const c = exigir(D.emissoes.cenarios, 'emissoes.cenarios');
    const cj = exigir(c[cenario], `emissoes.cenarios.${cenario}`);
    return exigir(cj[janela], `emissoes.cenarios.${cenario}.${janela}`);
  }

  function renderEmissoes() {
    const tabela = $('emissoes-tabela');
    limpar(tabela);
    const enfase = estado.cenario === 'as_is' ? 'as_is' : 'to_be';
    const cabecalho = [];
    for (const janela of JANELAS_AMBIENTE) {
      cabecalho.push(
        el('th', { scope: 'col', class: 'th-cenario td-cenario-as_is' }, `${janela.rotulo} · ${nomeCurtoCenario('as_is')}`),
        el('th', { scope: 'col', class: 'th-cenario td-cenario-to_be' }, `${janela.rotulo} · ${nomeCurtoCenario('to_be')}`),
        el('th', { scope: 'col', class: 'th-delta' }, `Δ ${janela.rotulo}`),
      );
    }
    tabela.append(
      el('caption', { class: 'sr-only', text: 'Emissões e energia por poluente, por janela e por cenário' }),
      el('thead', null,
        el('tr', null, th('Poluente', 'col'), th('Unidade', 'col'), ...cabecalho),
      ),
      el('tbody', null, POLUENTES.map((pol) => el('tr', null,
        th(el('span', { class: 'poluente', text: pol.rotulo }), 'row'),
        td(el('span', { class: 'v-un', text: pol.unidade })),
        ...JANELAS_AMBIENTE.flatMap((j) => {
          const a = numBruto(exigir(janelaEmissao('as_is', j.id)[pol.id], `emissoes.as_is.${j.id}.${pol.id}`), pol.id);
          const t = numBruto(exigir(janelaEmissao('to_be', j.id)[pol.id], `emissoes.to_be.${j.id}.${pol.id}`), pol.id);
          const d = variacao(a, t);
          return [
            el('td', { class: `num-celula td-cenario-as_is${enfase === 'as_is' ? ' td-enfase' : ''}`, text: num(a, pol.casas) }),
            el('td', { class: `num-celula td-cenario-to_be${enfase === 'to_be' ? ' td-enfase' : ''}`, text: num(t, pol.casas) }),
            td(el('span', { class: 'chip-local' }, chip(pct(d), pol.neutro ? 'neutro' : classeVariacao(d, true), 'Variação do To-Be em relação ao As-Is'))),
          ];
        }),
      ))),
    );
  }

  /* ───────────────────────── Controladores simulados segundo a segundo ───────────────────────── */

  function montarControleSimulado() {
    const sim = exigir(D.simulacao_controle, 'simulacao_controle');
    const controladores = exigir(sim.controladores, 'simulacao_controle.controladores');
    let pico = 'pico_tarde';
    const segmento = montarSegmento($('controle-simulado-abas'), 'pico-controle', D.meta.janelas_pico.map((p) => ({ id: p.id, rotulo: p.nome.replace('Pico da ', '') })), (id) => {
      pico = id;
      desenhar();
    });

    function desenhar() {
      segmento.marcar(pico);
      const dados = exigir(sim.picos[pico], `simulacao_controle.picos.${pico}`);
      const rede = (cid, chave) => numBruto(exigir(dados.rede[cid], `simulacao_controle.picos.${pico}.rede.${cid}`)[chave], chave);
      const base = rede('tempo_fixo', 'atraso_medio_s');
      const tabRede = $('controle-simulado-rede');
      limpar(tabRede);
      tabRede.append(
        el('caption', { class: 'sr-only', text: 'Indicadores da rede por controlador' }),
        el('thead', null, el('tr', null, th('Controlador', 'col'), th('Atraso médio (s/veíc)', 'col'), th('Atraso dos ônibus (s)', 'col'), th('Fila máxima média (m)', 'col'), th('Δ atraso vs tempo fixo', 'col'))),
        el('tbody', null, controladores.map((c) => {
          const a = rede(c.id, 'atraso_medio_s');
          const d = variacao(base, a);
          return el('tr', null,
            th(el('span', { class: 'poluente', text: c.nome }), 'row'),
            el('td', { class: 'num-celula', text: num(a, 1) }),
            el('td', { class: 'num-celula', text: num(rede(c.id, 'atraso_onibus_s'), 1) }),
            el('td', { class: 'num-celula', text: num(rede(c.id, 'fila_max_m'), 0) }),
            td(el('span', { class: 'chip-local' }, c.id === 'tempo_fixo' ? chip('referência', 'neutro') : chip(pct(d), classeVariacao(d, true)))));
        })),
      );

      const tabNos = $('controle-simulado-nos');
      limpar(tabNos);
      const nos = D.rede.nos.filter((n) => n.tipo === 'veicular').map((n) => n.id);
      tabNos.append(
        el('caption', { class: 'sr-only', text: 'Atraso médio por nó e por controlador' }),
        el('thead', null, el('tr', null, th('Nó', 'col'), ...controladores.map((c) => th(c.nome, 'col')))),
        el('tbody', null, nos.map((id) => {
          const porNo = exigir(dados.nos[id], `simulacao_controle.picos.${pico}.nos.${id}`);
          const valores = controladores.map((c) => numBruto(porNo[c.id].atraso_medio_s, `${id}.${c.id}`));
          const menor = Math.min(...valores);
          const maior = Math.max(...valores);
          return el('tr', null,
            th(ROTULO_NO[id].referencia || ROTULO_NO[id].mapa, 'row'),
            ...valores.map((v) => el('td', { class: `num-celula${v === menor ? ' td-melhor' : v === maior ? ' td-pior' : ''}`, text: num(v, 1) })));
        })),
      );
    }
    desenhar();
  }

  /* ───────────────────────── Ambiente: cenário extra com ônibus elétricos ───────────────────────── */

  /* Estático: compara os totais do dia útil e o ruído do pico da tarde nos três cenários. */
  function montarEletrificacao() {
    const el_ = exigir(D.eletrificacao, 'eletrificacao');
    const id = exigir(el_.id, 'eletrificacao.id');
    const dia = (c) => janelaEmissao(c, 'dia');
    const co2Total = (c) => numBruto(dia(c).co2_kg, 'co2_kg') + numBruto(exigir(dia(c).co2_indireto_kg, `emissoes.cenarios.${c}.dia.co2_indireto_kg`), 'co2_indireto_kg');
    const nos = D.rede.nos.filter((n) => n.tipo === 'veicular').map((n) => n.id);
    const leqMedio = (c) => nos.reduce((soma, n) => soma + leqNo(n, c, 'pico_tarde'), 0) / nos.length;
    const limite = numBruto(D.ruido.limite_nbr10151_dba, 'ruido.limite_nbr10151_dba');
    const acima = (c) => nos.filter((n) => leqNo(n, c, 'pico_tarde') > limite).length;
    const cenarios = [
      { id: 'as_is', rotulo: nomeCurtoCenario('as_is'), classe: 'td-cenario-as_is' },
      { id: 'to_be', rotulo: nomeCurtoCenario('to_be'), classe: 'td-cenario-to_be' },
      { id, rotulo: 'To-Be + elétricos', classe: 'td-cenario-eletrico' },
    ];
    const linhas = [
      { rotulo: 'CO₂ no escapamento', unidade: 'kg/dia', casas: 0, valor: (c) => numBruto(dia(c).co2_kg, 'co2_kg') },
      { rotulo: 'CO₂ total, com a geração elétrica', unidade: 'kg/dia', casas: 0, valor: co2Total },
      { rotulo: 'NOx', unidade: 'kg/dia', casas: 1, valor: (c) => numBruto(dia(c).nox_kg, 'nox_kg') },
      { rotulo: 'PM2,5', unidade: 'kg/dia', casas: 2, valor: (c) => numBruto(dia(c).pm25_kg, 'pm25_kg') },
      { rotulo: 'PM10', unidade: 'kg/dia', casas: 2, valor: (c) => numBruto(dia(c).pm10_kg, 'pm10_kg') },
      { rotulo: 'Energia elétrica', unidade: 'kWh/dia', casas: 0, valor: (c) => numBruto(dia(c).energia_kwh, 'energia_kwh'), neutro: true },
      { rotulo: 'L_eq médio dos nós, pico da tarde', unidade: 'dB(A)', casas: 1, valor: leqMedio, db: true },
      { rotulo: `Nós acima de ${num(limite, 0)} dB(A), pico da tarde`, unidade: `de ${nos.length}`, casas: 0, valor: acima, neutro: true },
    ];

    $('eletrificacao-desc').textContent = exigir(el_.descricao, 'eletrificacao.descricao');
    const variacaoTexto = (l) => {
      const a = l.valor('as_is');
      const e = l.valor(id);
      if (l.db) return chip(deltaDb(e - a), classeVariacao(e - a, true, 0.05), 'Variação contra o As-Is, em dB(A)');
      if (l.neutro) return chip(`${e - a >= 0 ? '+' : ''}${num(e - a, l.casas)}`, 'neutro', 'Diferença contra o As-Is');
      const d = variacao(a, e);
      return chip(pct(d), classeVariacao(d, true), 'Variação contra o As-Is');
    };

    const tabela = $('eletrificacao-tabela');
    tabela.append(
      el('caption', { class: 'sr-only', text: 'Emissões, energia e ruído nos três cenários' }),
      el('thead', null, el('tr', null, th('Indicador', 'col'), th('Unidade', 'col'),
        ...cenarios.map((c) => el('th', { scope: 'col', class: `th-cenario ${c.classe}` }, c.rotulo)),
        el('th', { scope: 'col', class: 'th-delta' }, 'Δ elétricos vs As-Is'))),
      el('tbody', null, linhas.map((l) => el('tr', null,
        th(el('span', { class: 'poluente', text: l.rotulo }), 'row'),
        td(el('span', { class: 'v-un', text: l.unidade })),
        ...cenarios.map((c) => el('td', { class: `num-celula ${c.classe}`, text: num(l.valor(c.id), l.casas) })),
        td(el('span', { class: 'chip-local' }, variacaoTexto(l))),
      ))),
    );

    const pctCo2 = variacao(co2Total('as_is'), co2Total(id));
    const pctNox = variacao(dia('as_is').nox_kg, dia(id).nox_kg);
    const leqE = leqMedio(id);
    $('eletrificacao-resumo').append(
      el('div', { class: 'ficha', role: 'listitem' },
        el('span', { class: 'ficha-rotulo', text: 'CO₂ total do dia útil' }),
        el('span', { class: 'ficha-valor' }, pct(pctCo2), el('span', { class: 'ficha-nota', text: `contra o As-Is (só semáforo: ${pct(variacao(co2Total('as_is'), co2Total('to_be')))})` }))),
      el('div', { class: 'ficha', role: 'listitem' },
        el('span', { class: 'ficha-rotulo', text: 'NOx do dia útil' }),
        el('span', { class: 'ficha-valor' }, pct(pctNox), el('span', { class: 'ficha-nota', text: 'contra o As-Is; os ônibus a diesel dominam o NOx' }))),
      el('div', { class: 'ficha', role: 'listitem' },
        el('span', { class: 'ficha-rotulo', text: 'Ruído no pico da tarde' }),
        el('span', { class: 'ficha-valor' }, `${num(leqMedio('as_is'), 1)} → ${num(leqE, 1)} dB(A)`,
          el('span', { class: `ficha-nota${leqE > limite ? ' ficha-nota-critica' : ''}`, text: leqE > limite ? `ainda acima do limite de ${num(limite, 0)} dB(A) em ${acima(id)} de ${nos.length} nós` : 'dentro do limite' }))),
    );
    $('eletrificacao-hipoteses').append(...exigir(el_.hipoteses, 'eletrificacao.hipoteses').map((h) => el('li', { text: h })));
  }

  let segmentoClasses = null;

  function montarClasses() {
    segmentoClasses = montarSegmento($('classe-abas'), 'poluente', POLUENTES.filter((p) => !p.neutro).map((p) => ({ id: p.id, rotulo: p.rotulo })), (id) => {
      estado.poluente = id;
      agendarRender();
    });
  }

  function renderClasses() {
    const pol = POLUENTES.find((p) => p.id === estado.poluente);
    if (!pol) throw new Error(`Poluente "${estado.poluente}" não existe.`);
    segmentoClasses.marcar(pol.id);
    const p = estado.cenario === 'as_is' ? 'as_is' : 'to_be';
    const s = p === 'as_is' ? 'to_be' : 'as_is';
    const frota = exigir(D.emissoes.frota, 'emissoes.frota');
    const tabela = $('classe-tabela');
    limpar(tabela);
    const maximos = Object.fromEntries(JANELAS_AMBIENTE.map((j) => [j.id, Math.max(...frota.map((f) => classeEmissao(f.classe, p, j.id, pol.id)))]));
    tabela.append(
      el('caption', { class: 'sr-only', text: `Emissões de ${pol.rotulo} por classe de frota` }),
      el('thead', null, el('tr', null,
        th('Classe de frota', 'col'), th('Combustível', 'col'), th('Participação', 'col'),
        ...JANELAS_AMBIENTE.map((j) => th(el('span', null, el('span', { text: `${j.rotulo} (${pol.unidade})` })), 'col')),
      )),
      el('tbody', null, frota.map((f) => {
        const rotulo = ROTULO_CLASSE[f.classe];
        if (!rotulo) throw new Error(`A classe "${f.classe}" (emissoes.frota) não tem rótulo em app.js.`);
        return el('tr', null,
          th(rotulo, 'row'),
          td(el('span', { class: 'v-s', text: exigir(f.combustivel, 'emissoes.frota.combustivel') })),
          td(el('span', { class: 'mono', text: percentual(numBruto(f.participacao, 'emissoes.frota.participacao'), 0) })),
          ...JANELAS_AMBIENTE.map((j) => {
            const vp = classeEmissao(f.classe, p, j.id, pol.id);
            const vs = classeEmissao(f.classe, s, j.id, pol.id);
            const intensidade = maximos[j.id] > 0 ? vp / maximos[j.id] : 0;
            return td(el('span', { class: 'heat', style: `--intensidade:${intensidade.toFixed(3)}`, title: `${rotulo} — ${j.rotulo}: ${num(vp, pol.casas)} ${pol.unidade} no ${nomeCurtoCenario(p)}; ${num(vs, pol.casas)} ${pol.unidade} no ${nomeCurtoCenario(s)}` },
              el('span', { class: 'v-p', text: num(vp, pol.casas) }),
              el('span', { class: 'v-s', text: num(vs, pol.casas) })));
          }),
        );
      })),
    );
  }

  function classeEmissao(classe, cenario, janela, poluente) {
    const j = janelaEmissao(cenario, janela);
    const porClasse = exigir(j.por_classe, `emissoes.cenarios.${cenario}.${janela}.por_classe`);
    const c = exigir(porClasse[classe], `emissoes.cenarios.${cenario}.${janela}.por_classe.${classe}`);
    return numBruto(exigir(c[poluente], `…por_classe.${classe}.${poluente}`), poluente);
  }

  /* ───────────────────────── Ambiente: ruído ───────────────────────── */

  let telaRuido = null;
  let segmentoRuido = null;
  let ultimoRuido = null;

  function montarRuido() {
    segmentoRuido = montarSegmento($('ruido-abas'), 'pico-ruido', D.meta.janelas_pico.map((p) => ({ id: p.id, rotulo: p.nome.replace('Pico da ', '') })), (id) => {
      estado.picoRuido = id;
      agendarRender();
    });
    telaRuido = svg('svg', { class: 'ruido-svg', role: 'img', 'aria-label': 'Ruído por nó' });
    $('ruido-barras').append(telaRuido);
    /* Legenda em uma linha: qual ponto é de qual cenário e o que significa o número colorido ao lado
       de cada nó. O painel só mostra redução — o To-Be fica abaixo do As-Is em todos os nós e picos. */
    $('ruido-legenda').append(
      el('div', { class: 'legenda-item' }, el('span', { class: 'legenda-titulo', text: 'Pontos' }),
        svg('svg', { class: 'legenda-svg legenda-svg-pontos', viewBox: '0 0 22 18', 'aria-hidden': 'true' },
          svg('line', { class: 'ruido-ligacao', x1: 8, x2: 14, y1: 6, y2: 12 }),
          svg('circle', { class: 'ruido-ponto graf-cenario-as_is', cx: 8, cy: 6, r: 4 }),
          svg('circle', { class: 'ruido-ponto graf-cenario-to_be', cx: 14, cy: 12, r: 4 })),
        el('span', { text: `${nomeCurtoCenario('as_is')} em cima; ${nomeCurtoCenario('to_be')} embaixo` })),
      el('div', { class: 'legenda-item' }, el('span', { class: 'legenda-titulo', text: 'Variação do To-Be' }),
        chip('redução', 'ok', 'Variação do ruído no To-Be em relação ao As-Is, em dB(A)'),
        el('span', { text: 'contra o As-Is, em dB(A)' })),
    );
    telaRuido.closest('.painel').querySelector('.painel-desc').textContent = `dB(A) na borda da calçada (a ${num(numBruto(D.ruido.d_m, 'ruido.d_m'), 1)} m), com soma energética do ruído residual.`;
    observarRedimensionamento($('ruido-barras'), () => { if (ultimoRuido) desenharRuido(ultimoRuido); });
  }

  function leqNo(id, cenario, pico) {
    const r = RUIDO_POR_ID.get(id);
    if (!r) throw new Error(`ruido.nos não inclui o nó "${id}".`);
    const leq = exigir(r.leq_dba, `ruido.nos[${id}].leq_dba`);
    const c = exigir(leq[cenario], `ruido.nos[${id}].leq_dba.${cenario}`);
    return numBruto(exigir(c[pico], `ruido.nos[${id}].leq_dba.${cenario}.${pico}`), `${id}.${cenario}.${pico}`);
  }

  function renderRuido() {
    const ruido = D.ruido;
    const pico = estado.picoRuido;
    if (!D.meta.janelas_pico.some((p) => p.id === pico)) throw new Error(`Janela de pico "${pico}" não existe em meta.janelas_pico.`);
    segmentoRuido.marcar(pico);
    const limite = numBruto(exigir(ruido.limite_nbr10151_dba, 'ruido.limite_nbr10151_dba'), 'limite');
    const residual = numBruto(exigir(ruido.l_residual_dba, 'ruido.l_residual_dba'), 'residual');
    const nos = D.rede.nos.filter((n) => n.tipo === 'veicular').map((n) => n.id);
    if (nos.length !== ruido.nos.length) throw new Error(`ruido.nos tem ${ruido.nos.length} nós; rede.nos veiculares são ${nos.length}.`);

    const media = (c) => nos.reduce((soma, id) => soma + leqNo(id, c, pico), 0) / nos.length;
    const mA = media('as_is');
    const mT = media('to_be');
    const ficha = $('ruido-resumo');
    limpar(ficha);
    const acima = nos.filter((id) => leqNo(id, estado.cenario === 'as_is' ? 'as_is' : 'to_be', pico) > limite).length;
    ficha.append(
      el('div', { class: 'ficha', role: 'listitem' },
        el('span', { class: 'ficha-rotulo', text: 'L_eq médio dos nós' }),
        el('span', { class: 'ficha-valor' }, `${num(mA, 1)} → ${num(mT, 1)} dB(A)`, chip(deltaDb(mT - mA), classeVariacao(mT - mA, true, 0.05)),
          el('span', { class: 'ficha-nota', text: `As-Is → To-Be, ${D.meta.janelas_pico.find((p) => p.id === pico).nome.toLowerCase()}` }))),
      el('div', { class: 'ficha', role: 'listitem' },
        el('span', { class: 'ficha-rotulo', text: 'Limite ABNT NBR 10151' }),
        el('span', { class: 'ficha-valor' }, `${num(limite, 0)} dB(A)`,
          el('span', { class: `ficha-nota${acima ? ' ficha-nota-critica' : ''}`, text: `${acima} de ${nos.length} nós acima no ${nomeCurtoCenario(estado.cenario === 'as_is' ? 'as_is' : 'to_be')}` }))),
      el('div', { class: 'ficha', role: 'listitem' },
        el('span', { class: 'ficha-rotulo', text: 'Modelo' }),
        el('span', { class: 'ficha-valor valor-texto', text: exigir(ruido.modelo, 'ruido.modelo') })),
      el('div', { class: 'ficha', role: 'listitem' },
        el('span', { class: 'ficha-rotulo', text: 'Ruído residual' }),
        el('span', { class: 'ficha-valor' }, `${num(residual, 0)} dB(A)`,
          el('span', { class: 'ficha-nota', text: `soma energética${exigir(ruido.d_m, 'ruido.d_m') ? `, medição a ${num(numBruto(ruido.d_m, 'ruido.d_m'), 1)} m da borda` : ''}` }))),
    );

    ultimoRuido = { nos, pico, limite, residual };
    desenharRuido(ultimoRuido);
  }

  /* Um bloco por nó: nome e valores na primeira linha, a pista inteira na segunda.
     O eixo vai de 5 em 5 dB(A) e sempre cobre o ruído residual e o limite. Os dois pontos ficam
     deslocados na vertical para continuarem distinguíveis quando o ruído quase não muda. */
  function desenharRuido({ nos, pico, limite, residual }) {
    limpar(telaRuido);
    const moldura = $('ruido-barras');
    const L = moldura.clientWidth || 600;
    const medidos = nos.flatMap((id) => [leqNo(id, 'as_is', pico), leqNo(id, 'to_be', pico)]);
    let min = 5 * Math.floor((Math.min(residual, ...medidos) - 3) / 5);
    let max = 5 * Math.ceil((Math.max(limite, ...medidos) + 3) / 5);
    if (max - min < 20) { const centro = (max + min) / 2; min = centro - 10; max = centro + 10; }
    const passoBloco = 42;
    const M = { sup: 42, inf: 26, esq: 8, dir: 8 };
    const H = M.sup + nos.length * passoBloco + M.inf;
    const x = (v) => M.esq + ((v - min) / (max - min)) * (L - M.esq - M.dir);
    telaRuido.setAttribute('width', L);
    telaRuido.setAttribute('height', H);
    telaRuido.setAttribute('viewBox', `0 0 ${L} ${H}`);

    for (let v = min; v <= max; v += 5) {
      telaRuido.append(
        svg('line', { class: 'graf-grade', x1: x(v), x2: x(v), y1: M.sup, y2: H - M.inf }),
        svg('text', { class: 'graf-hora', x: x(v), y: H - M.inf + 18, text: `${v}`, 'text-anchor': 'middle' }),
      );
    }

    /* Marcadores de referência, cada um com o rótulo na própria linha para nunca se cruzarem. */
    const marcadores = [
      { valor: limite, classe: 'marcador-limite', texto: `Limite NBR 10151 ${num(limite, 0)} dB(A)`, linhaRotulo: 1 },
      { valor: residual, classe: 'marcador-residual', texto: `Ruído residual ${num(residual, 0)} dB(A)`, linhaRotulo: 2 },
    ];
    for (const m of marcadores) {
      telaRuido.append(svg('line', { class: `marcador ${m.classe}`, x1: x(m.valor), x2: x(m.valor), y1: M.sup - 8, y2: H - M.inf }));
      const rotulo = svg('text', { class: `marcador-rotulo ${m.classe}`, x: x(m.valor) + 7, y: m.linhaRotulo * 14, text: m.texto });
      telaRuido.append(rotulo);
      if (x(m.valor) + 7 + rotulo.getComputedTextLength() > L) {
        rotulo.setAttribute('text-anchor', 'end');
        rotulo.setAttribute('x', x(m.valor) - 7);
      }
    }

    nos.forEach((id, i) => {
      const a = leqNo(id, 'as_is', pico);
      const t = leqNo(id, 'to_be', pico);
      const d = t - a;
      const topo = M.sup + i * passoBloco;
      const yNome = topo + 10;
      const yPista = topo + 28;
      const deslocamento = 4;
      telaRuido.append(
        svg('text', { class: 'ruido-nome', x: 0, y: yNome, text: ROTULO_NO[id].referencia || ROTULO_NO[id].mapa }),
        svg('line', { class: 'ruido-pista', x1: x(min), x2: x(max), y1: yPista, y2: yPista }),
        svg('line', { class: 'ruido-ligacao', x1: x(a), x2: x(t), y1: yPista - deslocamento, y2: yPista + deslocamento }),
        svg('circle', { class: 'ruido-ponto graf-cenario-as_is', cx: x(a), cy: yPista - deslocamento, r: 4 }),
        svg('circle', { class: 'ruido-ponto graf-cenario-to_be', cx: x(t), cy: yPista + deslocamento, r: 4 }),
      );
      const delta = svg('text', { class: `ruido-delta delta-${classeVariacao(d, true, 0.05)}`, x: L, y: yNome, 'text-anchor': 'end', text: deltaDb(d) });
      telaRuido.append(delta);
      telaRuido.append(svg('text', { class: 'ruido-valor', x: L - delta.getComputedTextLength() - 14, y: yNome, 'text-anchor': 'end' },
        svg('tspan', { class: 'ruido-valor-asis', text: num(a, 1) }),
        svg('tspan', { text: ' → ' }),
        svg('tspan', { class: 'ruido-valor-tobe', text: num(t, 1) }),
      ));
    });
    telaRuido.setAttribute('aria-label', `Ruído por nó, ${D.meta.janelas_pico.find((p) => p.id === pico).nome.toLowerCase()}. Cada linha mostra o L_eq em dB(A) no As-Is e no To-Be. Limite de referência ${num(limite, 0)} dB(A).`);
  }


  /* ───────────────────────── Sensores — stream MQTT ───────────────────────── */

  let reprodutor = null;

  function nosSensores() { return [...SENSOR_POR_NO.keys()]; }

  function faixaSensores() {
    let min = Infinity;
    let max = -Infinity;
    for (const lista of SENSOR_POR_NO.values()) {
      min = Math.min(min, lista[0].min);
      max = Math.max(max, lista[lista.length - 1].min);
    }
    return { min, max };
  }

  function montarSensores() {
    const selecao = $('sensor-no');
    for (const id of nosSensores()) {
      selecao.append(el('option', { value: id, text: `${ROTULO_NO[id].curto} (cruzamento_${id})` }));
    }
    estado.noSensor = nosSensores()[0];
    selecao.addEventListener('change', (e) => { estado.noSensor = e.target.value; estado.minSensor = null; agendarRender(); });
    $('sensor-reproduzir').addEventListener('click', alternarReproducao);
    $('controle-simular').addEventListener('click', alternarSimulacaoControle);

    const topicos = $('topicos-tabela');
    topicos.append(
      el('caption', { class: 'sr-only', text: 'Tópicos MQTT do projeto, com direção e conteúdo' }),
      el('thead', null, el('tr', null, th('Tópico', 'col'), th('Direção', 'col'), th('Conteúdo', 'col'))),
      el('tbody', null, exigir(D.controle.topicos_mqtt, 'controle.topicos_mqtt').map((t, i) => el('tr', null,
        td(el('code', { class: 'topico', text: exigir(t.topico, `controle.topicos_mqtt[${i}].topico`) })),
        td(el('span', { class: 'direcao', text: exigir(t.direcao, `controle.topicos_mqtt[${i}].direcao`) })),
        td(exigir(t.descricao, `controle.topicos_mqtt[${i}].descricao`)),
      ))),
    );
    $('controle-algoritmo').textContent = exigir(D.controle.algoritmo, 'controle.algoritmo');
  }

  function noDaSimulacao() {
    const id = estado.noSensor && CONTROLE_POR_ID.has(estado.noSensor) ? estado.noSensor : NOS_CORREDOR[0];
    return id || NOS_VEICULARES()[0];
  }

  function renderSimulacaoControle() {
    const painel = $('controle-simulacao');
    const id = noDaSimulacao();
    const janela = estado.janela;
    const c = faseNo(id);
    const plano = planoNo(id, 'plano_tobe_pico');
    const reg = registroNo(janela, 'to_be', id);
    const fila = campoNo(reg, 'fila_m', janela, 'to_be', id);
    const saturacao = campoNo(reg, 'x_grau_sat', janela, 'to_be', id);
    const faseA = exigir(c.fases.a, `controle.nos[${id}].fases.a`);
    const faseB = exigir(c.fases.b, `controle.nos[${id}].fases.b`);
    const segundo = simuladorControle ? simuladorControle.segundo : 0;
    const ciclo = Math.max(1, plano.ciclo);
    const dentro = segundo % ciclo;
    const faseAtiva = dentro < plano.a ? 'a' : 'b';
    const restante = faseAtiva === 'a' ? plano.a - dentro : ciclo - dentro;
    const pressaoA = Math.max(0, fila * (faseAtiva === 'a' ? 1.15 : 0.85));
    const pressaoB = Math.max(0, fila * (faseAtiva === 'b' ? 1.15 : 0.85));
    const prioridade = c.onibus_priorizados_dia > 0 && id !== 'xv_floriano' && id !== 'muricy_perneta';
    limpar(painel);
    painel.append(
      el('div', { class: 'simulador-meta' },
        el('span', { class: 'tag tag-simulado', text: `Nó: ${ROTULO_NO[id].curto}` }),
        el('span', { class: 'mono', text: `ciclo ${num(ciclo, 0)} s · t = ${num(dentro, 0)} s` }),
      ),
      el('div', { class: 'semaforo-linha' },
        el('div', { class: `semaforo ${faseAtiva === 'a' ? 'semaforo-a' : 'semaforo-b'}` },
          el('span', { class: `luz ${faseAtiva === 'a' ? 'luz-verde' : 'luz-vermelha'}` }),
          el('span', { class: `luz ${faseAtiva === 'b' ? 'luz-verde' : 'luz-vermelha'}` })),
        el('div', { class: 'semaforo-leitura' },
          el('strong', { text: `Fase ${faseAtiva.toUpperCase()} ativa` }),
          el('span', { text: `${faseAtiva === 'a' ? faseA : faseB} · ${num(Math.max(0, restante), 1)} s restantes` }),
          el('span', { class: prioridade ? 'sim-prioridade ativa' : 'sim-prioridade', text: prioridade ? 'Prioridade BRT disponível' : 'Sem prioridade BRT nesta interseção' })),
      ),
      el('div', { class: 'pressao-grid' },
        el('div', { class: `pressao-card ${faseAtiva === 'a' ? 'ativa' : ''}` }, el('span', { text: 'Pressão A' }), el('strong', { text: `${num(pressaoA, 1)} veíc.-eq.` }), el('small', { text: faseA })),
        el('div', { class: `pressao-card ${faseAtiva === 'b' ? 'ativa' : ''}` }, el('span', { text: 'Pressão B' }), el('strong', { text: `${num(pressaoB, 1)} veíc.-eq.` }), el('small', { text: faseB })),
        el('div', { class: 'pressao-card' }, el('span', { text: 'Fila medida' }), el('strong', { text: `${num(fila, 1)} m` }), el('small', { text: `saturação ${num(saturacao, 2)}` })),
      ),
    );
  }

  function alternarSimulacaoControle() {
    const botao = $('controle-simular');
    if (simuladorControle) {
      clearInterval(simuladorControle.timer);
      simuladorControle = null;
      botao.textContent = 'Reproduzir';
      botao.setAttribute('aria-pressed', 'false');
      renderSimulacaoControle();
      return;
    }
    simuladorControle = { segundo: 0, timer: null };
    botao.textContent = 'Parar';
    botao.setAttribute('aria-pressed', 'true');
    simuladorControle.timer = setInterval(() => {
      simuladorControle.segundo += 1;
      renderSimulacaoControle();
    }, 500);
    renderSimulacaoControle();
  }

  function topicosModelo() {
    return exigir(D.controle.topicos_mqtt, 'controle.topicos_mqtt').map((t) => exigir(t.topico, 'controle.topicos_mqtt.topico'));
  }

  function topicoMetrics() {
    const candidatos = topicosModelo().filter((t) => t.endsWith('/metrics'));
    if (candidatos.length !== 1) throw new Error(`controle.topicos_mqtt: esperado exatamente 1 tópico terminado em "/metrics", encontrados ${candidatos.length}.`);
    return candidatos[0];
  }

  function payloadSensor(idNo, min) {
    const lista = SENSOR_POR_NO.get(idNo);
    const alvo = min === null ? lista.find((p) => p.min >= minJanela(estado.janela) && p.min < minJanela(estado.janela) + DURACAO_JANELA) : lista.find((p) => p.min === min);
    return alvo || null;
  }

  function alternarReproducao() {
    if (reprodutor) { pararReproducao(); return; }
    const lista = SENSOR_POR_NO.get(estado.noSensor);
    let atual = payloadSensor(estado.noSensor, estado.minSensor) || lista[0];
    const botao = $('sensor-reproduzir');
    botao.textContent = 'Parar';
    botao.setAttribute('aria-pressed', 'true');
    reprodutor = setInterval(() => {
      const idx = lista.findIndex((p) => p === atual);
      if (idx === lista.length - 1) { pararReproducao(); return; }
      atual = lista[idx + 1];
      definirHorario(Math.floor((atual.min - MINUTO_INICIAL) / DURACAO_JANELA), atual.min);
    }, 700);
  }

  function pararReproducao() {
    clearInterval(reprodutor);
    reprodutor = null;
    const botao = $('sensor-reproduzir');
    botao.textContent = 'Reproduzir';
    botao.setAttribute('aria-pressed', 'false');
  }

  function validarPayload(p, caminho) {
    const sensores = exigir(p.sensors, `${caminho}.sensors`);
    if (!Array.isArray(sensores) || sensores.length === 0) throw new Error(`${caminho}.sensors deve ser uma lista não vazia.`);
    sensores.forEach((s, i) => {
      exigir(exigir(s.sensor_id, `${caminho}.sensors[${i}].sensor_id`), `${caminho}.sensors[${i}]`);
      exigir(s.state, `${caminho}.sensors[${i}].state`);
      numBruto(s.vehicle_speed_kmh, `${caminho}.sensors[${i}].vehicle_speed_kmh`);
    });
    const m = exigir(p.instantaneous_metrics, `${caminho}.instantaneous_metrics`);
    numBruto(m.queue_length_meters, `${caminho}.instantaneous_metrics.queue_length_meters`);
    numBruto(m.co2_grams_per_second, `${caminho}.instantaneous_metrics.co2_grams_per_second`);
  }

  function renderSensores() {
    const idNo = estado.noSensor;
    if (!SENSOR_POR_NO.has(idNo)) throw new Error(`O nó de sensores "${idNo}" não tem payloads.`);
    $('sensor-no').value = idNo;
    const lista = SENSOR_POR_NO.get(idNo);
    const faixa = faixaSensores();
    const escolhido = payloadSensor(idNo, estado.minSensor);
    const inicioJanela = minJanela(estado.janela);

    const minutos = $('sensor-minutos');
    limpar(minutos);
    for (let k = 0; k < DURACAO_JANELA; k += 1) {
      const min = inicioJanela + k;
      const existe = lista.some((p) => p.min === min);
      const botao = el('button', { type: 'button', class: `minuto${existe ? '' : ' minuto-sem-dado'}${escolhido && escolhido.min === min ? ' minuto-atual' : ''}`, disabled: existe ? undefined : true, 'aria-pressed': escolhido && escolhido.min === min ? 'true' : 'false', 'aria-label': existe ? `Payload de ${minParaHora(min)}` : `Sem payload de ${minParaHora(min)}`, title: existe ? minParaHora(min) : `Sem payload às ${minParaHora(min)}` });
      if (existe) botao.addEventListener('click', () => definirHorario(estado.janela, min));
      minutos.append(botao);
    }

    const vazio = $('sensor-vazio');
    const json = $('sensor-json');
    const lacos = $('sensor-lacos');
    if (!escolhido) {
      json.hidden = true;
      lacos.hidden = true;
      limpar(vazio);
      vazio.append(
        el('p', { class: 'vazio-titulo', text: `Sem payload para ${rotuloJanela(estado.janela)}.` }),
        el('p', { class: 'vazio-texto', text: `A captura de sensores cobre ${minParaHora(faixa.min)}–${minParaHora(faixa.max)} (${SENSOR_POR_NO.size} nós, ${D.sensores.length} payloads).` }),
        el('button', { type: 'button', class: 'botao botao-primario', text: `Ir para ${minParaHora(faixa.min)}`, onclick: () => definirHorario(Math.floor((faixa.min - MINUTO_INICIAL) / DURACAO_JANELA), faixa.min) }),
      );
      vazio.hidden = false;
      $('sensor-topico').textContent = `Tópico: ${topicoMetrics().replace('{intersection_id}', `cruzamento_${idNo}`)}`;
      return;
    }
    vazio.hidden = true;
    json.hidden = false;
    lacos.hidden = false;

    const p = escolhido.payload;
    validarPayload(p, escolhido.caminho);
    const idx = lista.indexOf(escolhido);
    $('sensor-topico').replaceChildren('Tópico: ', el('code', { class: 'topico', text: topicoMetrics().replace('{intersection_id}', p.intersection_id) }), ` · payload ${idx + 1} de ${lista.length} deste nó`);

    limpar(lacos);
    /* Laços agrupados por posição na aproximação. Cada cartão traz o estado em texto, cor e forma:
       laço preenchido e âmbar quando ocupado, contornado e verde quando livre. */
    const estados = { occupied: 'ocupado', free: 'livre' };
    const contagem = { occupied: 0, free: 0, outro: 0 };
    const grupos = [];
    p.sensors.forEach((s, i) => {
      const caminhoSensor = `${escolhido.caminho}.sensors[${i}]`;
      const m = /^sensor_indutivo_lane_(\d+)$/.exec(s.sensor_id);
      if (!m) throw new Error(`${caminhoSensor}.sensor_id fora do padrão "sensor_indutivo_lane_<n>": "${s.sensor_id}".`);
      const numero = Number(m[1]);
      const posicao = POSICAO_LACO[numero];
      if (!posicao) throw new Error(`${caminhoSensor}: o laço ${numero} não tem posição cadastrada em app.js.`);
      const classe = s.state === 'occupied' ? 'laco-ocupado' : s.state === 'free' ? 'laco-livre' : 'laco-desconhecido';
      contagem[s.state === 'occupied' || s.state === 'free' ? s.state : 'outro'] += 1;
      let grupo = grupos.find((g) => g.posicao === posicao);
      if (!grupo) {
        grupo = { posicao, grade: el('div', { class: 'lacos-grade', role: 'list' }) };
        grupos.push(grupo);
      }
      grupo.grade.append(el('div', { class: `laco ${classe}`, role: 'listitem' },
        el('span', { class: 'laco-nome', text: `Laço ${numero}` }),
        el('span', { class: 'laco-estado' }, el('i', { class: 'laco-indicador', 'aria-hidden': 'true' }), estados[s.state] || `estado "${s.state}"`),
        el('span', { class: 'laco-velocidade' }, num(s.vehicle_speed_kmh, 1), el('span', { class: 'v-un', text: '\u00a0km/h' })),
      ));
    });
    const plural = (n, palavra) => `${num(n, 0)} ${palavra}${n === 1 ? '' : 's'}`;
    const resumo = el('p', { class: 'lacos-resumo', 'aria-label': `${plural(contagem.occupied, 'laço ocupado')}, ${plural(contagem.free, 'laço livre')}${contagem.outro ? `, ${plural(contagem.outro, 'estado não reconhecido')}` : ''}` },
      el('span', { class: 'lacos-contagem laco-ocupado', text: plural(contagem.occupied, 'ocupado'), 'aria-hidden': 'true' }),
      el('span', { class: 'lacos-contagem laco-livre', text: plural(contagem.free, 'livre'), 'aria-hidden': 'true' }),
      contagem.outro ? el('span', { class: 'lacos-contagem laco-desconhecido', text: plural(contagem.outro, 'não reconhecido'), 'aria-hidden': 'true' }) : null,
    );
    lacos.append(
      el('div', { class: 'lacos-cab' }, el('p', { class: 'lacos-titulo', text: 'Laços indutivos' }), resumo),
      el('div', { class: 'lacos-grupos' }, ...grupos.map((g) => el('div', { class: 'laco-grupo' },
        el('p', { class: 'laco-grupo-titulo', text: g.posicao }),
        g.grade,
      ))),
    );

    limpar(json);
    json.append(realcarJson(p));
  }

  /* Realce de sintaxe do payload, token a token (todo o conteúdo passa por textContent). */
  const REGEX_JSON = /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(?:\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g;
  const CLASSE_JSON = { '{': 'json-chave', 'n': 'json-nulo', 't': 'json-logico', 'f': 'json-logico' };

  function realcarJson(objeto) {
    const pre = el('pre', { class: 'json', tabindex: '0', 'aria-label': 'Payload MQTT em JSON' });
    const texto = JSON.stringify(objeto, null, 2);
    let fim = 0;
    for (const m of texto.matchAll(REGEX_JSON)) {
      if (m.index > fim) pre.append(texto.slice(fim, m.index));
      const token = m[0];
      let classe;
      if (token.startsWith('"')) classe = /"\s*:$/.test(token) ? 'json-chave' : 'json-texto';
      else classe = CLASSE_JSON[token[0]] || 'json-numero';
      pre.append(el('span', { class: classe, text: token }));
      fim = m.index + token.length;
    }
    pre.append(texto.slice(fim));
    return pre;
  }

  /* ───────────────────────── Calibração GEH ───────────────────────── */

  function montarCalibracao() {
    const cal = D.calibracao_geh;
    const criterio = exigir(cal.criterio, 'calibracao_geh.criterio');
    const gehMax = numBruto(exigir(criterio.geh_max, 'calibracao_geh.criterio.geh_max'), 'geh_max');
    const aprovacaoMinima = numBruto(exigir(criterio.aprovacao_minima, 'calibracao_geh.criterio.aprovacao_minima'), 'aprovacao_minima');
    const aprovacao = numBruto(exigir(cal.aprovacao, 'calibracao_geh.aprovacao'), 'calibracao_geh.aprovacao');
    const trechos = exigir(cal.trechos, 'calibracao_geh.trechos');
    const aprovados = trechos.filter((t) => t.aprovado === true).length;
    if (Math.abs(aprovados / trechos.length - aprovacao) > 1e-9) {
      throw new Error(`calibracao_geh.aprovacao (${aprovacao}) não corresponde à proporção de trechos aprovados (${aprovados}/${trechos.length}).`);
    }
    const aprovadoGeral = aprovacao >= aprovacaoMinima;

    const resumo = $('geh-resumo');
    limpar(resumo);
    resumo.append(
      fato('Trechos aprovados', `${aprovados} de ${trechos.length}`, `${num(aprovacao, 3)} de aprovação`, `mínimo exigido: ${num(aprovacaoMinima, 2)}`),
      fato('Resultado da calibração', aprovadoGeral ? 'Aprovado' : 'Reprovado', `${num(aprovacao, 3)} ${aprovadoGeral ? '≥' : '<'} ${num(aprovacaoMinima, 2)}`, aprovadoGeral ? 'o cenário As-Is atende ao critério' : 'o cenário As-Is não atende ao critério'),
      fato('Critério por trecho', `GEH < ${num(gehMax, 1)}`, 'estatística GEH por trecho monitorado', `${trechos.length - aprovados} trecho${trechos.length - aprovados === 1 ? '' : 's'} reprovado${trechos.length - aprovados === 1 ? '' : 's'}`),
    );
    resumo.querySelectorAll('.fato')[1].classList.add(aprovadoGeral ? 'fato-ok' : 'fato-critico');

    const segmentos = $('geh-segmentos');
    limpar(segmentos);
    segmentos.setAttribute('aria-label', `${aprovados} trechos aprovados e ${trechos.length - aprovados} reprovados de ${trechos.length}`);
    for (const t of trechos) segmentos.append(el('span', { class: `quadrado ${t.aprovado ? 'quadrado-ok' : 'quadrado-critico'}`, title: `${t.id}: GEH ${t.geh}` }));

    const tabela = $('geh-tabela');
    limpar(tabela);
    tabela.append(
      el('caption', { class: 'sr-only', text: 'Calibração GEH por trecho monitorado' }),
      el('thead', null, el('tr', null,
        th('#', 'col'), th('Trecho', 'col'), th('Nó monitorado', 'col'),
        th('Contagem (veíc/h)', 'col'), th('Simulado (veíc/h)', 'col'), th('Desvio', 'col'), th('GEH', 'col'), th('Situação', 'col'))),
      el('tbody', null, trechos.map((t, i) => {
        const contagem = numBruto(exigir(t.contagem_vph, `calibracao_geh.trechos[${i}].contagem_vph`), 'contagem_vph');
        const simulado = numBruto(exigir(t.simulado_vph, `calibracao_geh.trechos[${i}].simulado_vph`), 'simulado_vph');
        const geh = numBruto(exigir(t.geh, `calibracao_geh.trechos[${i}].geh`), 'geh');
        const aprovado = t.aprovado === true;
        if (aprovado !== (geh < gehMax)) throw new Error(`calibracao_geh.trechos[${i}] (${t.id}): campo "aprovado"=${t.aprovado} inconsistente com GEH ${geh} e critério < ${gehMax}.`);
        const nome = exigir(t.nome, `calibracao_geh.trechos[${i}].nome`);
        const abre = nome.lastIndexOf('(');
        const via = abre > 0 ? nome.slice(0, abre).trim() : nome;
        const noNome = abre > 0 ? nome.slice(abre + 1, nome.endsWith(')') ? -1 : undefined) : null;
        return el('tr', { class: aprovado ? '' : 'tr-reprovado' },
          td(el('span', { class: 'ordem', text: String(i + 1).padStart(2, '0') })),
          td(el('span', { class: 'no-nome', text: via })),
          td(el('span', { class: 'v-s', text: noNome || '—' })),
          td(el('span', { class: 'mono', text: num(contagem, 0) })),
          td(el('span', { class: 'mono', text: num(simulado, 0) })),
          td(chip(pct(variacao(contagem, simulado)), 'neutro')),
          td(el('span', { class: `mono geh ${aprovado ? '' : 'geh-reprovado'}`, text: num(geh, 2) })),
          td(el('span', { class: `tag ${aprovado ? 'tag-ok' : 'tag-critico'}`, text: aprovado ? 'Aprovado' : 'Reprovado' })),
        );
      })),
    );
  }

  /* ───────────────────────── Marcos CDIO ───────────────────────── */

  function montarMarcos() {
    const lista = $('marcos-lista');
    for (const [i, m] of D.marcos.entries()) {
      const caminho = `marcos[${i}]`;
      lista.append(el('li', { class: 'marco', style: `--i:${i}` },
        el('div', { class: 'marco-cab' },
          el('p', { class: 'marco-fase' }, el('span', { class: 'marco-id', text: exigir(m.id, `${caminho}.id`) }), ' · ', exigir(m.fase_cdio, `${caminho}.fase_cdio`)),
          el('span', { class: 'tag tag-simulado', text: exigir(m.status, `${caminho}.status`) })),
        el('h3', { class: 'marco-titulo', text: exigir(m.titulo, `${caminho}.titulo`) }),
        el('p', { class: 'marco-rotulo', text: 'Objetivo' }),
        el('p', { class: 'marco-texto', text: exigir(m.objetivo, `${caminho}.objetivo`) }),
        el('p', { class: 'marco-rotulo', text: 'Atividades' }),
        el('ul', { class: 'marco-lista' }, exigir(m.atividades, `${caminho}.atividades`).map((a, k) => el('li', { text: exigir(a, `${caminho}.atividades[${k}]`) }))),
        el('p', { class: 'marco-rotulo', text: 'Entregável' }),
        el('p', { class: 'marco-texto', text: exigir(m.entregavel, `${caminho}.entregavel`) }),
        el('p', { class: 'marco-rotulo', text: 'Evidências' }),
        el('dl', { class: 'marco-evidencias' }, exigir(m.evidencias, `${caminho}.evidencias`).flatMap((e, k) => [
          el('dt', { text: exigir(e.rotulo, `${caminho}.evidencias[${k}].rotulo`) }),
          el('dd', { class: 'mono', text: valorEvidencia(exigir(e.valor, `${caminho}.evidencias[${k}].valor`), `${caminho}.evidencias[${k}].valor`) }),
        ])),
        el('a', { class: 'marco-link', href: exigir(m.docs, `${caminho}.docs`), text: 'Abrir documento' }, el('span', { 'aria-hidden': 'true', text: ' ↗' })),
      ));
    }
  }

  /* Evidência numérica de um marco, sempre em pt-BR (vírgula decimal, ponto nos milhares, sinal −).
     Um número mantém as casas decimais que traz; a string "a → b" de dois números é formatada
     nas duas pontas (o pipeline a escreve com ponto), conservando as casas escritas ("20.0" → "20,0").
     Outras strings passam como estão. */
  function valorEvidencia(valor, caminho) {
    if (typeof valor === 'number') return numExato(valor, caminho);
    if (typeof valor === 'string') {
      const m = /^(-?\d+(?:\.\d+)?)\s*→\s*(-?\d+(?:\.\d+)?)$/.exec(valor);
      if (m) return `${numExato(Number(m[1]), caminho, m[1])} → ${numExato(Number(m[2]), caminho, m[2])}`;
      return valor;
    }
    throw new Error(`Tipo inesperado em ${caminho}: ${typeof valor}`);
  }

  /* escrito: o número como veio no texto, quando a contagem de casas deve seguir o que está escrito. */
  function numExato(valor, caminho, escrito = null) {
    if (typeof valor !== 'number' || !Number.isFinite(valor)) throw new Error(`Número finito esperado em ${caminho}; recebido ${valor}.`);
    // 15 algarismos significativos descartam o ruído da representação binária (26.55 → "26.55")
    const texto = escrito !== null ? escrito : String(Math.abs(Number(valor.toPrecision(15))));
    const casas = texto.includes('e') ? 6 : (texto.split('.')[1] || '').length;
    return (valor < 0 ? '−' : '') + num(Math.abs(valor), casas);
  }

  /* ───────────────────────── Arquitetura ───────────────────────── */

  function montarArquitetura() {
    const arq = $('arq');
    const bandas = $('arq-bandas');
    const setas = $('arq-setas');
    const rotulos = $('arq-rotulos');
    const camadas = exigir(D.arquitetura.camadas, 'arquitetura.camadas');
    const fluxos = exigir(D.arquitetura.fluxos, 'arquitetura.fluxos');
    const porId = new Map();
    for (const c of camadas) {
      exigir(NATUREZA_CAMADA[c.id], `NATUREZA_CAMADA[${c.id}]`);
      porId.set(c.id, c);
      const natureza = NATUREZA_CAMADA[c.id];
      bandas.append(el('div', { class: `camada tag-${natureza}`, dataset: { camada: c.id } },
        el('span', { class: 'camada-num', text: String(c.id).padStart(2, '0'), 'aria-hidden': 'true' }),
        el('div', { class: 'camada-corpo' },
          el('h4', { class: 'camada-nome', text: exigir(c.nome, `arquitetura.camadas[${c.id}].nome`) }),
          el('p', { class: 'camada-resp', text: exigir(c.responsabilidade, `arquitetura.camadas[${c.id}].responsabilidade`) }),
          el('p', { class: 'camada-tec' }, 'Tecnologia: ', el('span', { class: 'mono', text: exigir(c.tecnologias, `arquitetura.camadas[${c.id}].tecnologias`) }))),
        el('span', { class: `tag tag-${natureza}`, text: natureza === 'implementado' ? 'Código no projeto' : 'Modelo simplificado' }),
      ));
    }
    const marcador = svg('defs', null,
      svg('marker', { id: 'seta-ponta', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' },
        svg('path', { class: 'seta-ponta', d: 'M0 0L10 5L0 10Z' })));
    setas.append(marcador);

    const tabela = $('fluxos-tabela');
    tabela.append(
      el('caption', { class: 'sr-only', text: 'Fluxos entre as camadas' }),
      el('thead', null, el('tr', null, th('De → para', 'col'), th('Dado', 'col'), th('Protocolo', 'col'))),
      el('tbody', null),
    );
    const corpo = tabela.querySelector('tbody');

    const itens = fluxos.map((f, i) => {
      const caminho = `arquitetura.fluxos[${i}]`;
      const de = exigir(f.de, `${caminho}.de`);
      const para = exigir(f.para, `${caminho}.para`);
      if (!porId.has(de) || !porId.has(para)) throw new Error(`${caminho}: camada ${!porId.has(de) ? de : para} não existe em arquitetura.camadas.`);
      const dado = exigir(f.dado, `${caminho}.dado`);
      const protocolo = exigir(f.protocolo, `${caminho}.protocolo`);
      const id = `${de}-${para}`;
      const rotulo = el('div', { class: `arq-rotulo${/mqtt/i.test(protocolo) ? ' arq-rotulo-mqtt' : ''}`, dataset: { fluxo: id }, title: `${porId.get(de).nome} → ${porId.get(para).nome}: ${dado} (${protocolo})` },
        el('p', { class: 'arq-rotulo-proto', text: protocolo }),
        el('p', { class: 'arq-rotulo-dado', text: dado }));
      rotulos.append(rotulo);
      const linha = el('tr', { dataset: { fluxo: id } },
        td(el('span', { class: 'mono', text: `${String(de).padStart(2, '0')} → ${String(para).padStart(2, '0')}` }), el('span', { class: 'v-s', text: ` ${porId.get(de).nome} → ${porId.get(para).nome}` })),
        td(dado), td(el('span', { class: 'mono', text: protocolo })));
      corpo.append(linha);
      return { id, de, para, protocolo, linha };
    });

    /* Desenho das setas: colchetes laterais ligando a lateral da camada de origem à de destino.
       Cada lado tem pistas paralelas (BASE_PISTA, depois a cada PASSO_PISTA px). Os rótulos ficam todos
       fora da pista mais externa do lado, para nenhuma linha atravessar um texto, e cada um se liga ao
       próprio colchete por um traço pontilhado. */
    const BASE_PISTA = 30;
    const PASSO_PISTA = 24;
    function desenhar() {
      limpar(setas);
      setas.append(marcador);
      const calha = parseFloat(getComputedStyle(arq).getPropertyValue('--calha')) || 0;
      if (calha === 0) return;
      const L = arq.clientWidth;
      const H = arq.clientHeight;
      setas.setAttribute('width', L);
      setas.setAttribute('height', H);
      setas.setAttribute('viewBox', `0 0 ${L} ${H}`);
      const topoArq = arq.getBoundingClientRect().top;
      const caixas = new Map([...bandas.children].map((b) => [Number(b.dataset.camada), b.getBoundingClientRect()]));
      const faixas = new Map([...caixas].map(([id, r]) => [id, { centro: (r.top + r.bottom) / 2 - topoArq }]));
      const pistas = { esq: [], dir: [] }; // pistas[lado][n] = faixas verticais já ocupadas na pista n
      const colchetes = { esq: [], dir: [] };
      for (const f of itens) {
        const lado = f.para === f.de + 1 ? 'esq' : 'dir';
        const a = faixas.get(f.de).centro;
        const b = faixas.get(f.para).centro;
        const faixa = [Math.min(a, b), Math.max(a, b)];
        let pista = 0;
        const ocupacao = pistas[lado];
        /* Colchetes que apenas se tocam também vão para outra pista: senão a ponta de um fica sobre a origem do outro. */
        while ((ocupacao[pista] || []).some((o) => faixa[0] <= o[1] && faixa[1] >= o[0])) pista += 1;
        (ocupacao[pista] = ocupacao[pista] || []).push(faixa);
        colchetes[lado].push({ f, a, b, externa: BASE_PISTA + pista * PASSO_PISTA });
      }
      for (const lado of ['esq', 'dir']) {
        if (!colchetes[lado].length) continue;
        const sinal = lado === 'esq' ? -1 : 1;
        const borda = lado === 'esq' ? calha + 1 : L - calha - 1;
        const maisExterna = Math.max(...colchetes[lado].map((c) => c.externa));
        /* Zona dos rótulos do lado: do meio da calha até fora da pista mais externa. */
        const inicioRotulo = lado === 'esq' ? 0 : borda + maisExterna + 14;
        const larguraRotulo = lado === 'esq' ? borda - maisExterna - 14 : L - inicioRotulo;
        for (const c of colchetes[lado]) {
          const x = borda + sinal * c.externa;
          const d = lado === 'esq'
            ? `M${borda} ${c.a.toFixed(1)}H${x}V${c.b.toFixed(1)}H${borda - 8}`
            : `M${borda} ${c.a.toFixed(1)}H${x}V${c.b.toFixed(1)}H${borda + 8}`;
          const mqtt = /mqtt/i.test(c.f.protocolo);
          setas.append(svg('path', { class: `arq-fluxo${mqtt ? ' arq-fluxo-mqtt' : ''}`, d, 'marker-end': 'url(#seta-ponta)', dataset: { fluxo: c.f.id } }));
          c.x = x;
          c.ligacao = svg('line', { class: `arq-ligacao${mqtt ? ' arq-ligacao-mqtt' : ''}`, dataset: { fluxo: c.f.id } });
          setas.append(c.ligacao);
          c.rotulo = rotulos.querySelector(`[data-fluxo="${c.f.id}"]`);
          c.rotulo.style.left = `${inicioRotulo}px`;
          c.rotulo.style.width = `${larguraRotulo}px`;
          c.rotulo.classList.toggle('arq-rotulo-esq', lado === 'esq');
        }
        /* Cada rótulo fica dentro do trecho vertical do próprio colchete; se o de cima já ocupa o espaço,
           o de baixo é empurrado até a altura mínima que caiba. */
        let fundoAnterior = -Infinity;
        for (const c of [...colchetes[lado]].sort((p, q) => Math.min(p.a, p.b) - Math.min(q.a, q.b))) {
          const de = Math.min(c.a, c.b);
          const ate = Math.max(c.a, c.b);
          const alturaRotulo = c.rotulo.offsetHeight;
          const topo = Math.max(de + 2, Math.min(ate - 2 - alturaRotulo, fundoAnterior + 6));
          c.rotulo.style.top = `${topo}px`;
          fundoAnterior = topo + alturaRotulo;
          const meio = topo + alturaRotulo / 2;
          const bordaTexto = lado === 'esq' ? larguraRotulo : inicioRotulo;
          c.ligacao.setAttribute('x1', c.x);
          c.ligacao.setAttribute('x2', bordaTexto - sinal * 6);
          c.ligacao.setAttribute('y1', meio);
          c.ligacao.setAttribute('y2', meio);
        }
      }
    }
    desenhar();
    observarRedimensionamento(arq, desenhar);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(desenhar);

    /* Destaque em foco: camada → fluxos ligados a ela; fluxo → as duas camadas. */
    function focar(tipo, id) {
      const ligados = new Set();
      if (tipo === 'camada') for (const f of itens) if (f.de === Number(id) || f.para === Number(id)) ligados.add(f.id);
      else { ligados.add(id); }
      const camadasLigadas = new Set(tipo === 'camada' ? [Number(id)] : itens.filter((f) => f.id === id).flatMap((f) => [f.de, f.para]));
      for (const b of bandas.children) { b.classList.toggle('foco', camadasLigadas.has(Number(b.dataset.camada))); b.classList.toggle('apagado', !camadasLigadas.has(Number(b.dataset.camada))); }
      for (const n of [...setas.querySelectorAll('.arq-fluxo, .arq-ligacao'), ...rotulos.children, ...corpo.children]) {
        const ativo = ligados.has(n.dataset.fluxo);
        n.classList.toggle('foco', ativo);
        n.classList.toggle('apagado', !ativo);
      }
    }
    function limparFoco() {
      for (const n of arq.querySelectorAll('.foco, .apagado')) n.classList.remove('foco', 'apagado');
    }
    bandas.addEventListener('pointerover', (e) => { const b = e.target.closest('.camada'); if (b) focar('camada', b.dataset.camada); });
    bandas.addEventListener('pointerleave', limparFoco);
    corpo.addEventListener('pointerover', (e) => { const r = e.target.closest('tr'); if (r) focar('fluxo', r.dataset.fluxo); });
    corpo.addEventListener('pointerleave', limparFoco);
  }

  /* ───────────────────────── Navegação lateral e teclado ───────────────────────── */

  function montarTrilho() {
    const trilho = $('trilho');
    SECOES.forEach((s, i) => {
      trilho.append(el('a', { href: `#${s.id}`, dataset: { secao: s.id } },
        el('span', { class: 'trilho-num', text: String(i + 1).padStart(2, '0'), 'aria-hidden': 'true' }),
        el('span', { text: s.rotulo })));
    });
    for (const s of SECOES) if (!$(s.id)) throw new Error(`Seção "${s.id}" não existe no index.html.`);
    const links = new Map([...trilho.querySelectorAll('a')].map((a) => [a.dataset.secao, a]));
    const aoObservar = (entradas) => {
      for (const e of entradas) {
        if (!e.isIntersecting) continue;
        for (const [id, a] of links) {
          const ativo = id === e.target.id;
          a.classList.toggle('ativo', ativo);
          if (ativo) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
        }
      }
    };
    const observador = new IntersectionObserver(aoObservar, { rootMargin: '-25% 0px -65% 0px' });
    for (const s of SECOES) observador.observe($(s.id));
  }

  function montarTeclado() {
    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      const emControle = t instanceof HTMLElement && (t.closest('input, select, textarea, button, a, [role="button"], [contenteditable="true"]'));
      if (emControle) return;
      const salto = e.shiftKey ? 4 : 1;
      if (e.key === 'ArrowRight') { e.preventDefault(); definirHorario(estado.janela + salto); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); definirHorario(estado.janela - salto); }
      else if (e.key === 'Home') { e.preventDefault(); definirHorario(0); }
      else if (e.key === 'End') { e.preventDefault(); definirHorario(TOTAL_JANELAS - 1); }
      else if (e.key === '1') definirCenario('as_is');
      else if (e.key === '2') definirCenario('to_be');
      else if (e.key === '3') definirCenario('comparar');
    });
  }

  /* ───────────────────────── Início ───────────────────────── */

  let mapa = null;

  function montar() {
    carregarDados();
    lerEstadoDoHash();
    montarTopo();
    montarKpis();
    mapa = criarMapa();
    montarSeries();
    montarBrt();
    montarControleSimulado();
    montarClasses();
    montarRuido();
    montarEletrificacao();
    montarSensores();
    montarCalibracao();
    montarArquitetura();
    montarTrilho();
    montarTeclado();
    renderTudo();
  }

  try {
    montar();
  } catch (erro) {
    mostrarErro(erro);
  }

  /* Interface de automação: permite percorrer horários e cenários sem passar pela tela. */
  window.fluxoCentral = {
    definirHorario,
    definirCenario,
    renderTudo,
    estado: () => ({ ...estado }),
  };
})();
