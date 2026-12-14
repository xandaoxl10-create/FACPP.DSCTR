/* =============================================================================
   SINCRONIZACAO.JS — liga a tela ao servidor (banco de dados)
   -----------------------------------------------------------------------------
   Como funciona:
   1. Ao abrir a página, baixa todos os dados do servidor (/api/dados).
   2. Depois de cada ação (renderApp), compara as listas com a última versão
      que o servidor confirmou e manda só o que mudou (/api/sync).
   3. A cada poucos segundos pergunta ao servidor se outro computador mudou
      algo e aplica aqui (a TV e o balcão ficam sempre atualizados).
   Se duas pessoas mexem no MESMO material ao mesmo tempo, as quantidades dos
   lotes são somadas (não se perde nenhuma baixa).
   ============================================================================= */

// Listas sincronizadas. 'desc' = a mais nova aparece primeiro.
const COLECOES_SYNC = {
  materiais: 'desc',
  equipamentosClinicos: 'asc',
  emprestimosAtivos: 'desc',
  historicoVistoriasClinicas: 'desc',
  solicitacoes: 'asc',
  kitsDocentes: 'asc',
  historicoSaidasClinica: 'desc',
  historicoSaidasAlmoxarifado: 'desc',
  transacoes: 'desc',
  cotacoes: 'desc',
  notasLancadas: 'desc',
  fornecedores: 'desc',
  pessoasSalvas: 'asc',
  pedidosEmprestimo: 'desc',
  gastosPorCentro: 'asc',
  locais: 'asc'
};
// Configurações simples (um valor só cada)
const CONFIGS_SYNC = ['setoresDestino', 'orcamentoTotalMensal', 'cargosSuperiores', 'contadores', 'gruposMateriais', 'cursosClinica'];

const SYNC = {
  versao: 0,
  base: {},       // colecao -> Map(id -> JSON confirmado pelo servidor)
  seq: {},        // colecao -> Map(id -> posição no servidor)
  baseCfg: {},    // chave -> JSON confirmado
  enviando: null, // Promise do envio em andamento
  pendente: false,
  timerEnvio: null,
  timerBusca: null,
  online: true,
  somenteLeitura: !!FPP.somenteLeitura,
  carregado: false
};

function _api(url, opcoes) {
  const o = Object.assign({ credentials: 'same-origin', headers: {} }, opcoes || {});
  o.headers = Object.assign({ 'X-CSRF-Token': FPP.csrf || '', 'Accept': 'application/json' }, o.headers);
  if (o.body && typeof o.body !== 'string' && !(o.body instanceof FormData)) {
    o.headers['Content-Type'] = 'application/json';
    o.body = JSON.stringify(o.body);
  }
  return fetch(url, o).then(async r => {
    if (r.status === 401) { location.href = '/login?proximo=' + encodeURIComponent(location.pathname + location.search); throw new Error('sessão expirada'); }
    let dados = null;
    try { dados = await r.json(); } catch (e) {}
    if (!r.ok) {
      const err = new Error((dados && dados.erro) || ('Erro ' + r.status));
      err.status = r.status;
      throw err;
    }
    return dados;
  });
}

// ---------------------------------------------------------------- MESCLAGEM (mesma regra do servidor)
function _igual(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

function mesclarLotes(atual, base, novo) {
  const chave = l => (l.lote || '') + '\u0001' + (l.validade || '');
  const mapa = ls => { const m = new Map(); (ls || []).forEach(l => m.set(chave(l), (m.get(chave(l)) || 0) + (Number(l.qtd) || 0))); return m; };
  const a = mapa(atual), b = mapa(base), n = mapa(novo);
  const chaves = [...new Set([...a.keys(), ...n.keys()])];
  const res = [];
  chaves.forEach(k => {
    const q = (a.get(k) || 0) + (n.get(k) || 0) - (b.get(k) || 0);
    if (q > 0) {
      const [lote, validade] = k.split('\u0001');
      res.push({ lote, validade, qtd: q });
    }
  });
  res.sort((x, y) => String(x.validade || '9999').localeCompare(String(y.validade || '9999')));
  return res;
}

// atual = versão do servidor; base = de onde a mudança local partiu; novo = versão local
function mesclarItem(colecao, atual, base, novo) {
  if (!base || _igual(atual, base)) return novo;
  const res = Object.assign({}, atual);
  const chaves = new Set([...Object.keys(base), ...Object.keys(novo)]);
  chaves.forEach(k => {
    if (_igual(novo[k], base[k])) return;             // não mudou aqui: fica o do servidor
    if (colecao === 'materiais' && k === 'lotes') res.lotes = mesclarLotes(atual.lotes, base.lotes, novo.lotes);
    else if (k in novo) res[k] = novo[k];
    else delete res[k];
  });
  return res;
}

// ---------------------------------------------------------------- CARGA INICIAL
function _ordenarColecao(c) {
  const dir = COLECOES_SYNC[c];
  const seq = SYNC.seq[c];
  const pos = it => (seq.has(it.id) ? seq.get(it.id) : Infinity); // item ainda não salvo = mais novo
  STATE[c].sort((x, y) => {
    const a = pos(x), b = pos(y);
    if (a === b) return 0;
    return dir === 'desc' ? (b > a ? 1 : -1) : (a > b ? 1 : -1);
  });
}

async function carregarDadosServidor() {
  const d = await _api('/api/dados');
  SYNC.versao = d.versao;
  SYNC.reset = d.reset;
  Object.keys(COLECOES_SYNC).forEach(c => {
    const itens = (d.colecoes && d.colecoes[c]) || [];
    STATE[c] = itens.map(x => x.dados);
    SYNC.base[c] = new Map(itens.map(x => [x.id, JSON.stringify(x.dados)]));
    SYNC.seq[c] = new Map(itens.map(x => [x.id, x.seq]));
    _ordenarColecao(c);
  });
  CONFIGS_SYNC.forEach(k => {
    if (d.config && k in d.config) STATE[k] = d.config[k];
    SYNC.baseCfg[k] = JSON.stringify(STATE[k]);
  });
  SYNC.carregado = true;
}

// ---------------------------------------------------------------- ENVIO DAS MUDANÇAS
function _coletarMudancas() {
  const mudancas = [];
  Object.keys(COLECOES_SYNC).forEach(c => {
    const base = SYNC.base[c];
    const vistos = new Set();
    STATE[c].forEach(item => {
      if (!item || typeof item !== 'object') return;
      if (!item.id || vistos.has(item.id)) item.id = gerarId(c.slice(0, 3) + '-');
      vistos.add(item.id);
      const json = JSON.stringify(item);
      const b = base.get(item.id);
      if (b !== json) mudancas.push({ c, id: item.id, dados: JSON.parse(json), base: b ? JSON.parse(b) : null, _json: json });
    });
    base.forEach((_, id) => { if (!vistos.has(id)) mudancas.push({ c, id, dados: null, base: null }); });
  });
  const config = {};
  CONFIGS_SYNC.forEach(k => {
    const json = JSON.stringify(STATE[k]);
    if (json !== SYNC.baseCfg[k]) config[k] = JSON.parse(json);
  });
  return { mudancas, config };
}

function agendarSincronizacao(espera) {
  if (SYNC.somenteLeitura || !SYNC.carregado) return;
  clearTimeout(SYNC.timerEnvio);
  SYNC.timerEnvio = setTimeout(() => { sincronizarAgora(); }, espera === undefined ? 300 : espera);
}

// Envia já (e espera terminar). Usado antes de trocar de página e antes de aprovar cotação.
function sincronizarAgora() {
  clearTimeout(SYNC.timerEnvio);
  if (SYNC.somenteLeitura || !SYNC.carregado) return Promise.resolve();
  if (SYNC.enviando) {
    SYNC.pendente = true;
    return SYNC.enviando;
  }
  const { mudancas, config } = _coletarMudancas();
  if (!mudancas.length && !Object.keys(config).length) return Promise.resolve();

  // guarda a base antiga para voltar atrás se o envio falhar
  const anteriores = mudancas.map(m => [m.c, m.id, SYNC.base[m.c].get(m.id)]);
  const cfgAnterior = Object.assign({}, SYNC.baseCfg);
  mudancas.forEach(m => {
    if (m.dados) SYNC.base[m.c].set(m.id, m._json);
    else SYNC.base[m.c].delete(m.id);
    delete m._json;
  });
  Object.keys(config).forEach(k => { SYNC.baseCfg[k] = JSON.stringify(config[k]); });

  _statusSync('salvando');
  SYNC.enviando = _api('/api/sync', { method: 'POST', body: { desde: SYNC.versao, mudancas, config } })
    .then(resp => {
      SYNC.online = true;
      _aplicarAlteracoes(resp);
      if (resp.avisos && resp.avisos.length) resp.avisos.forEach(a => showToast(a, 'erro'));
      _statusSync('ok');
    })
    .catch(err => {
      anteriores.forEach(([c, id, b]) => { if (b === undefined) SYNC.base[c].delete(id); else SYNC.base[c].set(id, b); });
      SYNC.baseCfg = cfgAnterior;
      SYNC.online = false;
      _statusSync('erro', err.message);
      SYNC.pendente = true;
      setTimeout(() => agendarSincronizacao(0), 5000); // tenta de novo
    })
    .finally(() => {
      SYNC.enviando = null;
      if (SYNC.pendente) { SYNC.pendente = false; agendarSincronizacao(200); }
    });
  return SYNC.enviando;
}

// ---------------------------------------------------------------- RECEBER MUDANÇAS DE OUTROS COMPUTADORES
function _aplicarAlteracoes(resp) {
  if (!resp) return false;
  // o administrador importou um backup ou restaurou os dados: recarrega tudo
  if (typeof resp.reset === 'number' && SYNC.reset !== undefined && resp.reset !== SYNC.reset) {
    SYNC.carregado = false;
    location.reload();
    return false;
  }
  let mudouAlgo = false;
  const mexidas = new Set();
  (resp.alteracoes || []).forEach(a => {
    const c = a.c;
    if (!COLECOES_SYNC[c]) return;
    const lista = STATE[c];
    const idx = lista.findIndex(x => x && x.id === a.id);
    const baseJson = SYNC.base[c].get(a.id);
    if (a.dados === null) {
      if (idx >= 0) { lista.splice(idx, 1); mudouAlgo = true; }
      SYNC.base[c].delete(a.id);
      SYNC.seq[c].delete(a.id);
      return;
    }
    const servidorJson = JSON.stringify(a.dados);
    SYNC.seq[c].set(a.id, a.seq);
    if (idx === -1) {
      lista.push(a.dados);
      mexidas.add(c);
      mudouAlgo = true;
    } else {
      const localJson = JSON.stringify(lista[idx]);
      if (localJson === servidorJson) {
        // nada a fazer
      } else if (baseJson === undefined || localJson === baseJson) {
        lista[idx] = a.dados;                   // não havia mudança local: fica o do servidor
        mudouAlgo = true;
      } else {
        // mudei aqui enquanto o outro mudou lá: junta as duas mudanças
        lista[idx] = mesclarItem(c, a.dados, JSON.parse(baseJson), lista[idx]);
        mudouAlgo = true;
      }
    }
    SYNC.base[c].set(a.id, servidorJson);
  });
  mexidas.forEach(_ordenarColecao);
  Object.keys(resp.config || {}).forEach(k => {
    if (!CONFIGS_SYNC.includes(k)) return;
    const servidorJson = JSON.stringify(resp.config[k]);
    const localJson = JSON.stringify(STATE[k]);
    if (localJson === SYNC.baseCfg[k] || localJson === servidorJson) {
      if (localJson !== servidorJson) { STATE[k] = resp.config[k]; mudouAlgo = true; }
    } else if (k === 'contadores') {
      const junto = Object.assign({}, resp.config[k]);
      Object.keys(STATE[k] || {}).forEach(p => { junto[p] = Math.max(Number(junto[p]) || 0, Number(STATE[k][p]) || 0); });
      STATE[k] = junto;
    }
    SYNC.baseCfg[k] = servidorJson;
  });
  if (typeof resp.versao === 'number') SYNC.versao = Math.max(SYNC.versao, resp.versao);
  return mudouAlgo;
}

async function buscarNovidades() {
  if (!SYNC.carregado || SYNC.enviando || document.hidden && !FPP.tv) return;
  try {
    const resp = await _api('/api/sync?desde=' + SYNC.versao);
    SYNC.online = true;
    _statusSync('ok');
    if (_aplicarAlteracoes(resp)) {
      if (typeof aoReceberNovidades === 'function') aoReceberNovidades();
    }
  } catch (e) {
    SYNC.online = false;
    _statusSync('erro', e.message);
  }
}

function iniciarBuscaPeriodica(intervaloMs) {
  clearInterval(SYNC.timerBusca);
  SYNC.timerBusca = setInterval(buscarNovidades, intervaloMs || 3000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) buscarNovidades(); });
}

// Indicador "Salvo / Salvando / Sem conexão" no topo da tela
function _statusSync(estado, detalhe) {
  const el = document.getElementById('status-sync');
  if (!el) return;
  if (estado === 'salvando') { el.textContent = '⏳ Salvando...'; el.className = 'text-[11px] font-bold text-slate-500'; }
  else if (estado === 'ok') { el.textContent = '✔ Salvo no servidor'; el.className = 'text-[11px] font-bold text-emerald-700'; }
  else { el.textContent = '⚠ Sem conexão com o servidor — tentando de novo'; el.className = 'text-[11px] font-black text-rose-700'; el.title = detalhe || ''; }
}

// Ao fechar a página com algo pendente, tenta mandar mesmo assim
window.addEventListener('pagehide', () => {
  if (SYNC.somenteLeitura || !SYNC.carregado) return;
  const { mudancas, config } = _coletarMudancas();
  if (!mudancas.length && !Object.keys(config).length) return;
  mudancas.forEach(m => delete m._json);
  try {
    fetch('/api/sync', {
      method: 'POST', keepalive: true, credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': FPP.csrf || '' },
      body: JSON.stringify({ desde: SYNC.versao, mudancas, config })
    });
  } catch (e) {}
});
window.addEventListener('beforeunload', (ev) => {
  if (SYNC.somenteLeitura || !SYNC.carregado) return;
  const { mudancas, config } = _coletarMudancas();
  if (mudancas.length || Object.keys(config).length || SYNC.enviando) {
    sincronizarAgora();
    ev.preventDefault();
    ev.returnValue = '';
  }
});
