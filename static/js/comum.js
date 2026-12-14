/* =============================================================================
   COMUM.JS — usado por TODAS as telas
   -----------------------------------------------------------------------------
   • Datas, módulos (menu) e o estado da tela (STATE)
   • Funções gerais: busca, formatação, avisos (toast)
   • Regras básicas do estoque (FEFO, lotes, transações) — usadas pela Central,
     Almoxarifado e Compras
   • Janelas (modais), navegação entre telas e a busca rápida (Ctrl+K)
   Os dados ficam no SERVIDOR (banco de dados). Quem cuida disso é o
   sincronizacao.js. Cada módulo tem o seu arquivo:
     central.js · inventario.js · estoque.js · compras.js · config.js · tv.js
   ============================================================================= */

// Informações que o servidor manda junto com a página (usuário logado, página atual...)
const FPP = window.FPP || { pagina: 'central', usuario: { nome: 'Operador', papel: 'admin' }, modulos: ['central', 'estoque', 'financeiro', 'config'] };

// ---------------------------------------------------------------- DATAS
// Recalculadas a cada minuto: o sistema pode ficar aberto de um dia para o outro
let DATA_HOJE_ISO = '';
let DATA_HOJE_BR = '';
let ANO_ATUAL = '';
function atualizarDataHoje() {
  const d = new Date();
  ANO_ATUAL = String(d.getFullYear());
  DATA_HOJE_ISO = `${ANO_ATUAL}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  DATA_HOJE_BR = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${ANO_ATUAL}`;
}
atualizarDataHoje();
setInterval(atualizarDataHoje, 60000);

// ---------------------------------------------------------------- MÓDULOS (uma página para cada)
const MODULOS_CONFIG = {
  central: {
    titulo: 'Central de Distribuição',
    subtitulo: 'Atendimento clínico, controle rígido de saída/retorno e empréstimos',
    pagina: '/central',
    tabs: [
      { id: 'central_painel', label: 'Painel Clínico' },
      { id: 'central_boxes', label: 'Mapa dos Boxes' },
      { id: 'balcao', label: 'Saída Clínica (Balcão)' },
      { id: 'pedidos_emprestimo', label: 'Pedidos de Empréstimo' },
      { id: 'central_inventario', label: 'Materiais (Inventário)' },
      { id: 'fila', label: 'Fila de Pedidos' },
      { id: 'kits', label: 'Kits Docentes' },
      { id: 'emprestimos', label: 'Empréstimos Ativos' }
    ]
  },
  estoque: {
    titulo: 'Almoxarifado / Estoque',
    subtitulo: 'Controle de saldo FEFO, saídas internas, entradas e histórico de transações',
    pagina: '/estoque',
    tabs: [
      { id: 'est_painel', label: 'Visão Geral' },
      { id: 'est_inventario', label: 'Inventário & Cadastro' },
      { id: 'est_saida', label: 'Saída / Transferência' },
      { id: 'est_transacoes', label: 'Transações' },
      { id: 'est_validade', label: 'Validade' },
      { id: 'est_contagem', label: 'Contagem' },
      { id: 'est_compras', label: 'Sugestão de Compra' },
      { id: 'est_locais', label: 'Locais' }
    ]
  },
  financeiro: {
    titulo: 'Compras & Financeiro',
    subtitulo: 'Cotações, mapa comparativo, aprovação por PIN/Superior, notas fiscais e fornecedores',
    pagina: '/compras',
    tabs: [
      { id: 'fin_visao', label: 'Visão Financeira' },
      { id: 'fin_cot_pendentes', label: 'Cotações Pendentes' },
      { id: 'fin_mapa', label: 'Mapa Comparativo' },
      { id: 'fin_cot_aprovadas', label: 'Aprovadas & Pedidos' },
      { id: 'fin_notas', label: 'Notas Fiscais' },
      { id: 'fin_contas', label: 'Contas a Pagar' },
      { id: 'fin_variacao', label: 'Histórico de Preços' },
      { id: 'fin_fornecedores', label: 'Fornecedores' }
    ]
  },
  config: {
    titulo: 'Configurações do Sistema',
    subtitulo: 'Usuários, nomes salvos, setores, PIN de aprovação e backup',
    pagina: '/config',
    tabs: [
      { id: 'cfg_geral', label: 'Parâmetros & Cadastros' },
      { id: 'cfg_usuarios', label: 'Usuários & Segurança' },
      { id: 'cfg_backup', label: 'Backup' }
    ]
  }
};

// Cada arquivo de módulo registra aqui as suas telas (abas) e janelas
const TELAS = {};   // id da aba -> função que desenha a aba
const MODAIS = {};  // tipo da janela -> função que devolve o HTML da janela

// ---------------------------------------------------------------- ESTADO
// Listas de dados (vêm do servidor) + estado da tela (só deste computador)
const STATE = {
  // ---- dados (sincronizados com o servidor pelo sincronizacao.js)
  materiais: [],
  equipamentosClinicos: [],
  emprestimosAtivos: [],
  historicoVistoriasClinicas: [],
  solicitacoes: [],
  kitsDocentes: [],
  historicoSaidasClinica: [],
  historicoSaidasAlmoxarifado: [],
  transacoes: [],
  cotacoes: [],
  notasLancadas: [],
  fornecedores: [],
  pessoasSalvas: [],
  pedidosEmprestimo: [],
  gastosPorCentro: [],
  locais: [],
  setoresDestino: [],
  gruposMateriais: ['Odontológico', 'Laboratório & Pesquisa', 'Administrativo & Limpeza'],
  cursosClinica: [], // vazio = usa os centros de custo odontológicos
  orcamentoTotalMensal: 0,
  cargosSuperiores: [],
  contadores: {},

  // ---- tela
  moduloAtivo: FPP.modulo || 'central',
  tabAtiva: '',
  cursoFiltroSidebar: 'Todos os cursos',
  mobileMenuOpen: false,
  operadorAtual: (FPP.usuario && FPP.usuario.nome) || 'Operador',

  invQuery: '',
  invGrupo: 'Todos',
  saidaAlmoxQuery: '',
  saidaAlmoxMatId: '',
  saidaAlmoxBuscaMat: '',
  saidaAlmoxSetor: '',
  saidaAlmoxPessoaId: '',
  editandoSetoresAlmox: false,
  editandoPessoasAlmox: false,

  transacaoFiltroPeriodo: 'hoje',
  transacaoFiltroTipo: 'todos',
  transacaoQuery: '',
  transacaoVerificadorMatId: '',

  balcaoDestinatarioId: '',
  balcaoCursoSaida: 'Clínica Integrada Odontológica',
  balcaoModo: 'equipamento',
  balcaoBox: '',
  balcaoMatricula: '',
  balcaoEquipSelecionadoId: '',
  balcaoSaidaStatus: 'funcionando',
  balcaoObsSaida: '',
  balcaoEquipBusca: '',
  balcaoMatSelecionadoId: '',
  balcaoMatQtd: 1,
  balcaoMatModo: 'emprestimo',
  desfazerConfirmId: '',

  // Pedidos de empréstimo (a pessoa pede antes; o balcão empresta ou recusa)
  pedNovoAberto: false,
  pedForm: { pessoaId: '', nomeNovo: '', matricula: '', box: '', busca: '', itemTipo: '', itemId: '', qtd: 1, precisaData: '', precisaHora: '', obs: '' },
  pedRecusarId: '',
  pedidoEmAtendimentoId: '',
  balcaoEmUsoBusca: '',
  vistoriaPreAvaria: false,
  balcaoAuditoriaFiltro: 'todos',
  editandoPessoasClinica: false,
  emprestimoSearchQuery: '',

  cotacaoSelecionadaId: '',
  mapaEditandoPrecos: false,
  notaCotacaoRefId: '',
  notaNumeroInput: '',
  notaFornecedorInput: '',
  notaLoteInput: '',
  notaValidadeInput: '',

  modalAberto: null,
  modalDados: null,
  tvModeOpen: false,
  cmdkQuery: '',

  relatorioConfig: {
    periodo: 'hoje',
    dataInicio: DATA_HOJE_ISO.slice(0, 8) + '01',
    dataFim: DATA_HOJE_ISO,
    modo: 'lista',
    setor: 'Todos',
    responsavel: 'Todos'
  }
};

// ---------------------------------------------------------------- IDs E NUMERAÇÃO
// Id único mesmo com várias pessoas lançando ao mesmo tempo
function gerarId(prefixo) {
  return prefixo + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// Próximo número de uma sequência (ex.: VST-2026-084). Olha o maior número já usado
// nas listas e o contador salvo no servidor, então nunca repete.
function proximoNumero(prefixo, digitos, ...listasDeCodigos) {
  let maior = Number(STATE.contadores[prefixo]) || 0;
  const re = new RegExp('^' + prefixo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(\\d+)$');
  listasDeCodigos.flat().forEach(cod => {
    const m = re.exec(String(cod || ''));
    if (m) maior = Math.max(maior, Number(m[1]));
  });
  const prox = maior + 1;
  STATE.contadores = { ...STATE.contadores, [prefixo]: prox };
  return prefixo + String(prox).padStart(digitos, '0');
}

function novoProtocoloVistoria() {
  return proximoNumero(`VST-${ANO_ATUAL}-`, 3,
    STATE.emprestimosAtivos.map(e => e.protocolo),
    STATE.historicoVistoriasClinicas.map(v => v.protocolo));
}

// Copia texto para a área de transferência (com plano B para navegadores antigos)
function copiarParaAreaTransferencia(texto, msgOk) {
  const plano_b = () => {
    const ta = document.createElement('textarea');
    ta.value = texto;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) {}
    ta.remove();
    showToast(ok ? msgOk : 'Não deu para copiar automaticamente. Selecione o texto e use Ctrl+C.', ok ? 'sucesso' : 'erro');
  };
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(texto).then(() => showToast(msgOk), plano_b);
  } else {
    plano_b();
  }
}

// Campo de planilha CSV: entre aspas e com aspas internas dobradas
function csvCampo(v) {
  return '"' + String(v === null || v === undefined ? '' : v).replace(/"/g, '""') + '"';
}

// ---------------------------------------------------------------- BUSCA E FORMATAÇÃO
// Busca tolerante: ignora acentos, maiúsculas e a ordem das palavras
// ex.: "anestesico lido" encontra "Anestésico Lidocaína 2%"
function normalizarBusca(str) {
  return String(str || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function casaBusca(query, ...campos) {
  const termos = normalizarBusca(query).split(/\s+/).filter(Boolean);
  if (!termos.length) return true;
  const alvo = normalizarBusca(campos.join(' '));
  return termos.every(t => alvo.includes(t));
}

// Material pelo código de barras ou código interno exato (usado pelo leitor)
function materialPorCodigoExato(texto) {
  const t = String(texto || '').trim().toUpperCase();
  if (!t) return null;
  return STATE.materiais.find(m => String(m.codigoBarras || '').trim().toUpperCase() === t) ||
         STATE.materiais.find(m => String(m.codigo || '').trim().toUpperCase() === t) || null;
}

function buscaMateriaisSaida(q) {
  if (!String(q || '').trim()) return [];
  const exato = materialPorCodigoExato(q);
  const lista = STATE.materiais.filter(m => casaBusca(q, m.nome, m.codigo, m.codigoBarras, m.grupo, m.prateleira));
  if (exato && !lista.includes(exato)) lista.unshift(exato);
  return lista.slice(0, 8);
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBRL(val) {
  const n = Number(val) || 0;
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function getHoraAtual() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function getDataHoraExtenso() {
  return `${DATA_HOJE_BR} às ${getHoraAtual()}`;
}

// ---------------------------------------------------------------- ESTOQUE (FEFO / LOTES)
function getSaldoTotal(mat) {
  if (!mat || !Array.isArray(mat.lotes)) return 0;
  return mat.lotes.reduce((acc, l) => acc + (Number(l.qtd) || 0), 0);
}

// Lote sem validade vai para o fim da fila (o que vence primeiro sai primeiro)
function ordenarLotesFEFO(mat) {
  mat.lotes.sort((a, b) => String(a.validade || '9999-12-31').localeCompare(String(b.validade || '9999-12-31')));
}

// Tira do estoque começando pelo lote que vence primeiro.
// Devolve QUAIS lotes foram usados e quanto de cada um, para poder desfazer certinho.
function baixarEstoqueFEFO(mat, qtdSolicitada) {
  const qtd = Number(qtdSolicitada) || 0;
  const total = getSaldoTotal(mat);
  if (qtd <= 0) return { ok: false, erro: 'Quantidade inválida.' };
  if (total < qtd) {
    return { ok: false, erro: `Saldo insuficiente de "${mat.nome}" (Disponível: ${total} ${mat.unidade}).` };
  }
  ordenarLotesFEFO(mat);
  let restante = qtd;
  const lotesUsados = [];
  for (let i = 0; i < mat.lotes.length && restante > 0; i++) {
    const l = mat.lotes[i];
    const tira = Math.min(Number(l.qtd) || 0, restante);
    if (tira <= 0) continue;
    l.qtd = (Number(l.qtd) || 0) - tira;
    restante -= tira;
    lotesUsados.push({ lote: l.lote, validade: l.validade || '', qtd: tira });
  }
  mat.lotes = mat.lotes.filter(l => l.qtd > 0);
  return { ok: true, lotesUsados, loteUsado: lotesUsados.map(l => l.lote).join(' + ') || 'L-UNICO' };
}

// Confere se TODOS os itens têm saldo antes de baixar qualquer um (nada de baixa pela metade)
function conferirSaldoItens(itens) {
  const pedido = {};
  itens.forEach(it => { pedido[it.matId] = (pedido[it.matId] || 0) + (Number(it.qtd) || 0); });
  for (const matId of Object.keys(pedido)) {
    const mat = STATE.materiais.find(m => m.id === matId);
    if (!mat) return { ok: false, erro: 'Um dos materiais não existe mais no inventário.' };
    const saldo = getSaldoTotal(mat);
    if (saldo < pedido[matId]) {
      return { ok: false, erro: `Saldo insuficiente de "${mat.nome}": precisa ${pedido[matId]}, tem ${saldo} ${mat.unidade}. Nada foi baixado.` };
    }
  }
  return { ok: true };
}

function adicionarLoteEstoque(mat, lote, validade, qtd, novoCustoUnit) {
  const loteExistente = mat.lotes.find(l => l.lote === lote && (l.validade || '') === (validade || ''));
  if (loteExistente) {
    loteExistente.qtd = (Number(loteExistente.qtd) || 0) + qtd;
  } else {
    mat.lotes.push({ lote, validade: validade || '', qtd });
  }
  if (novoCustoUnit && Number(novoCustoUnit) > 0) {
    mat.custoAnterior = mat.custoUnit;
    mat.custoUnit = Number(novoCustoUnit);
  }
}

// Devolve ao estoque exatamente nos lotes de onde saiu (lotesUsados).
// Registros antigos sem essa informação: usa o lote pelo nome ou cria um lote de devolução
// com a validade do lote mais próximo (nunca uma validade inventada).
function devolverAoEstoque(mat, qtd, lote, lotesUsados) {
  if (Array.isArray(lotesUsados) && lotesUsados.length) {
    lotesUsados.forEach(u => {
      const l = mat.lotes.find(x => x.lote === u.lote && (x.validade || '') === (u.validade || ''));
      if (l) l.qtd = (Number(l.qtd) || 0) + Number(u.qtd);
      else mat.lotes.push({ lote: u.lote, validade: u.validade || '', qtd: Number(u.qtd) });
    });
  } else {
    const l = mat.lotes.find(x => x.lote === lote);
    if (l) l.qtd = (Number(l.qtd) || 0) + qtd;
    else {
      ordenarLotesFEFO(mat);
      mat.lotes.push({ lote: lote || 'DEVOLUCAO', validade: mat.lotes[0] ? mat.lotes[0].validade : '', qtd });
    }
  }
  ordenarLotesFEFO(mat);
}

function registrarTransacao(dados) {
  const t = {
    id: gerarId('tr-'),
    tipo: dados.tipo || 'saida',
    dataIso: dados.dataIso || DATA_HOJE_ISO,
    dataHoraExtenso: dados.dataHoraExtenso || getDataHoraExtenso(),
    materialId: dados.materialId || '',
    materialNome: dados.materialNome || '',
    qtd: Number(dados.qtd) || 0,
    custoUnit: Number(dados.custoUnit) || 0,
    lote: dados.lote || 'L-UNICO',
    local: dados.local || 'Almoxarifado',
    operador: dados.operador || STATE.operadorAtual,
    responsavel: dados.responsavel || STATE.operadorAtual,
    setor: dados.setor || 'Geral',
    origem: dados.origem || 'Sistema'
  };
  if (Array.isArray(dados.lotesUsados) && dados.lotesUsados.length) t.lotesUsados = dados.lotesUsados;
  STATE.transacoes.unshift(t);
  return t;
}

// ---------------------------------------------------------------- AVISOS (TOAST)
// acao (opcional): { texto: '↩ Desfazer', onclick: "funcao('id')" } — mostra um botão no aviso
function showToast(msg, tipo = 'sucesso', acao = null) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  // a mesma mensagem já está na tela? não empilha outra igual
  const igual = [...root.children].find(t => t.dataset && t.dataset.msg === msg);
  if (igual) igual.remove();
  const el = document.createElement('div');
  el.dataset.msg = msg;
  const cores = tipo === 'erro'
    ? 'bg-rose-700 text-white border-rose-900'
    : tipo === 'info'
      ? 'bg-slate-900 text-white border-slate-700'
      : 'bg-emerald-700 text-white border-emerald-900';
  el.className = `pointer-events-auto px-4 py-3 rounded-xl shadow-lg border text-xs font-extrabold flex items-center justify-between gap-3 transition-opacity duration-300 ${cores}`;
  el.innerHTML = `<span>${escapeHtml(msg)}</span>`
    + (acao ? `<button type="button" onclick="${escapeHtml(acao.onclick)};this.parentElement.remove()" class="px-3 py-1.5 rounded-lg bg-white text-slate-900 hover:bg-slate-100 font-black whitespace-nowrap">${escapeHtml(acao.texto)}</button>` : '')
    + `<button type="button" onclick="this.parentElement.remove()" class="opacity-75 hover:opacity-100 font-black">✕</button>`;
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 300);
  }, acao ? 8000 : 3600);
}

// ---------------------------------------------------------------- NAVEGAÇÃO
// Cada módulo é uma página do servidor. Trocar de módulo = abrir a outra página.
function moduloDaAba(tabId) {
  return Object.keys(MODULOS_CONFIG).find(k => MODULOS_CONFIG[k].tabs.some(t => t.id === tabId));
}

function irParaPagina(modId, params) {
  const cfg = MODULOS_CONFIG[modId];
  if (!cfg) return;
  const qs = new URLSearchParams(params || {}).toString();
  // garante que nada fique sem salvar antes de trocar de página
  if (typeof sincronizarAgora === 'function') {
    sincronizarAgora().finally(() => { location.href = cfg.pagina + (qs ? '?' + qs : ''); });
  } else {
    location.href = cfg.pagina + (qs ? '?' + qs : '');
  }
}

function switchModulo(modId) {
  const cfg = MODULOS_CONFIG[modId];
  if (!cfg) return;
  STATE.mobileMenuOpen = false;
  if (modId !== STATE.moduloAtivo) { irParaPagina(modId); return; }
  STATE.tabAtiva = cfg.tabs[0].id;
  renderApp();
}

function switchTab(tabId) {
  const dono = moduloDaAba(tabId);
  if (dono && dono !== STATE.moduloAtivo) { irParaPagina(dono, { aba: tabId }); return; }
  STATE.tabAtiva = tabId;
  try { history.replaceState(null, '', location.pathname + '?aba=' + encodeURIComponent(tabId)); } catch (e) {}
  renderApp();
}

function abrirModal(tipo, dados) {
  STATE.modalAberto = tipo;
  STATE.modalDados = dados || null;
  renderModal();
}

function fecharModal() {
  STATE.modalAberto = null;
  STATE.modalDados = null;
  renderModal();
}

function renderModal() {
  const root = document.getElementById('modal-root');
  if (!root) return;
  const fn = STATE.modalAberto && MODAIS[STATE.modalAberto];
  if (!fn) {
    root.innerHTML = '';
    return;
  }
  root.innerHTML = `
    <div class="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-4" onclick="if(event.target===this)fecharModal()">
      ${fn()}
    </div>
  `;
}

// ---------------------------------------------------------------- BUSCA RÁPIDA (Ctrl+K)
function abrirPaletaCmdK() {
  STATE.cmdkQuery = '';
  abrirModal('cmdk');
  setTimeout(() => { const i = document.getElementById('cmdk-input'); if (i) i.focus(); }, 20);
}

const ATALHOS_CMDK = [
  { acao: 'tab', param: 'balcao', texto: '🛡️ Saída Clínica (Balcão)' },
  { acao: 'tab', param: 'central_inventario', texto: '📦 Materiais (Inventário) — Central de Distribuição' },
  { acao: 'tab', param: 'est_inventario', texto: '📦 Inventário & Cadastro de Materiais — Almoxarifado' },
  { acao: 'tab', param: 'est_saida', texto: '📤 Saída / Transferência do Almoxarifado' },
  { acao: 'tab', param: 'est_transacoes', texto: '🔄 Histórico de Transações (Entradas & Saídas)' },
  { acao: 'tab', param: 'emprestimos', texto: '🔒 Empréstimos Ativos' },
  { acao: 'tab', param: 'fin_mapa', texto: '📊 Mapa Comparativo de Cotações' },
  { acao: 'relatorio', param: '', texto: '📄 Puxar Relatório de Saídas (PDF / Excel)' },
  { acao: 'entrada', param: '', texto: '📥 Registrar Nova Entrada de Material' },
  { acao: 'tv', param: '', texto: '📺 Abrir Modo TV (Clínicas)' }
];

// Só mostra atalhos de módulos que este usuário pode abrir
function atalhosPermitidos() {
  return ATALHOS_CMDK.filter(a => {
    if (a.acao === 'tab') return FPP.modulos.includes(moduloDaAba(a.param));
    if (a.acao === 'relatorio' || a.acao === 'entrada') return FPP.modulos.includes('estoque') || FPP.modulos.includes('central');
    return true;
  });
}

function resultadosCmdKHtml() {
  const q = STATE.cmdkQuery || '';
  const mats = q.trim() ? STATE.materiais.filter(m => casaBusca(q, m.nome, m.codigo, m.codigoBarras, m.prateleira, m.grupo)).slice(0, 12) : [];
  const equips = q.trim() ? STATE.equipamentosClinicos.filter(e => casaBusca(q, e.nome, e.patrimonio, e.categoria)).slice(0, 6) : [];
  const atalhos = atalhosPermitidos().filter(a => casaBusca(q, a.texto));
  const rotuloStatus = { disponivel: '✅ Disponível', emprestado: '🔒 Emprestado', manutencao: '🔧 Manutenção' };
  let html = '';
  if (mats.length) {
    html += `<div class="px-1 pt-1 text-[10px] font-black uppercase text-slate-400">Materiais no inventário</div>`;
    html += mats.map(m => {
      const saldo = getSaldoTotal(m);
      return `<button type="button" onclick="abrirMaterialNoInventario('${escapeHtml(m.id)}')" class="w-full p-2.5 rounded-xl hover:bg-slate-100 text-left flex items-center justify-between gap-3">
        <span class="min-w-0"><span class="font-mono text-[10px] text-slate-500">${escapeHtml(m.codigo)}</span> <strong class="text-slate-900">${escapeHtml(m.nome)}</strong><br/><span class="text-[11px] text-slate-500">${escapeHtml(m.prateleira)}</span></span>
        <span class="px-2 py-0.5 rounded-full text-[11px] font-black whitespace-nowrap ${saldo <= m.estoqueMinimo ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'}">${saldo} ${escapeHtml(m.unidade)}</span>
      </button>`;
    }).join('');
  }
  if (equips.length) {
    html += `<div class="px-1 pt-2 text-[10px] font-black uppercase text-slate-400">Equipamentos</div>`;
    html += equips.map(e => `<button type="button" onclick="executarCmdK('tab','balcao')" class="w-full p-2.5 rounded-xl hover:bg-slate-100 text-left flex items-center justify-between gap-3">
        <span><span class="font-mono text-[10px] text-slate-500">${escapeHtml(e.patrimonio)}</span> <strong class="text-slate-900">${escapeHtml(e.nome)}</strong></span>
        <span class="text-[11px] font-bold whitespace-nowrap">${rotuloStatus[e.status] || escapeHtml(e.status)}</span>
      </button>`).join('');
  }
  if (atalhos.length) {
    html += `<div class="px-1 pt-2 text-[10px] font-black uppercase text-slate-400">Ir para</div>`;
    html += atalhos.map(a => `<button type="button" onclick="executarCmdK('${a.acao}','${a.param}')" class="w-full p-2.5 rounded-xl hover:bg-slate-100 text-left font-extrabold">${a.texto}</button>`).join('');
  }
  if (!html) html = `<div class="p-6 text-center text-slate-500">Nada encontrado para "<strong>${escapeHtml(q)}</strong>".</div>`;
  return html;
}

function atualizarCmdK(val) {
  STATE.cmdkQuery = val;
  const box = document.getElementById('cmdk-resultados');
  if (box) box.innerHTML = resultadosCmdKHtml();
}

function enterCmdK() {
  const primeiro = document.querySelector('#cmdk-resultados button');
  if (primeiro) primeiro.click();
}

function abrirMaterialNoInventario(matId) {
  const m = STATE.materiais.find(x => x.id === matId);
  fecharModal();
  if (!m) return;
  STATE.invGrupo = 'Todos';
  STATE.invQuery = m.codigo;
  if (STATE.moduloAtivo === 'central') { switchTab('central_inventario'); return; }
  if (STATE.moduloAtivo === 'estoque') { switchTab('est_inventario'); return; }
  irParaPagina('estoque', { aba: 'est_inventario', busca: m.codigo });
}

function executarCmdK(acao, param) {
  fecharModal();
  if (acao === 'tab') {
    switchTab(param);
  } else if (acao === 'relatorio' || acao === 'entrada') {
    const fn = acao === 'relatorio' ? window.abrirRelatorioSaidas : window.abrirModalNovaEntrada;
    if (typeof fn === 'function') fn(acao === 'relatorio' ? 'hoje' : undefined);
    else irParaPagina('estoque', { acao });
  } else if (acao === 'tv') {
    window.open('/tv', 'fpp_tv');
  }
}

// ---------------------------------------------------------------- CADASTROS SIMPLES (setores e nomes)
function adicionarSetorDestino(inputId) {
  const inp = document.getElementById(inputId);
  if (!inp) return;
  const val = inp.value.trim().toUpperCase();
  if (!val) {
    showToast('Digite o nome do setor.', 'erro');
    return;
  }
  if (!STATE.setoresDestino.includes(val)) {
    STATE.setoresDestino = [...STATE.setoresDestino, val];
  }
  STATE.saidaAlmoxSetor = val;
  STATE.editandoSetoresAlmox = false;
  renderApp();
  showToast(`Setor "${val}" salvo!`);
}

// ---------------------------------------------------------------- EQUIPAMENTOS IGUAIS (mesmo nome = mesmo grupo)
// Número que identifica o aparelho na tela: o nº de série; se não tiver, o patrimônio
function codigoEquip(e) { return (e && (e.serie || e.patrimonio)) || ''; }

function gruposDeEquipamentos(lista) {
  const mapa = new Map();
  lista.forEach(e => {
    const k = normalizarBusca(e.nome);
    if (!mapa.has(k)) mapa.set(k, { chave: k, nome: e.nome, categoria: e.categoria, acessorios: e.acessorios, itens: [] });
    mapa.get(k).itens.push(e);
  });
  const grupos = [...mapa.values()];
  grupos.forEach(g => {
    g.itens.sort((a, b) => codigoEquip(a).localeCompare(codigoEquip(b), 'pt-BR', { numeric: true }));
    g.disp = g.itens.filter(e => e.status === 'disponivel').length;
    g.uso = g.itens.filter(e => e.status === 'emprestado').length;
    g.manut = g.itens.filter(e => e.status === 'manutencao').length;
  });
  return grupos.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

function emprestimoDoEquip(e) {
  return e.status === 'emprestado' ? STATE.emprestimosAtivos.find(x => x.equipId === e.id || x.patrimonio === e.patrimonio) : null;
}

// ---------------------------------------------------------------- CURSOS / CLÍNICAS (Balcão e Fila)
function listaCursosClinica() {
  if ((STATE.cursosClinica || []).length) return STATE.cursosClinica;
  const centros = STATE.gastosPorCentro.filter(g => g.grupo === 'Odontológico').map(g => g.centro);
  return centros.length ? centros : ['Clínica Integrada Odontológica'];
}

function adicionarCursoClinica(nomeDigitado) {
  const nome = String(nomeDigitado || '').trim().replace(/\s+/g, ' ');
  if (!nome) { showToast('Digite o nome do curso ou clínica.', 'erro'); return false; }
  const lista = listaCursosClinica();
  const existente = lista.find(c => normalizarBusca(c) === normalizarBusca(nome));
  if (existente) { showToast(`"${existente}" já existe.`, 'info'); return existente; }
  STATE.cursosClinica = [...lista, nome];
  showToast(`"${nome}" adicionado!`);
  return nome;
}

function removerCursoClinica(nome) {
  const lista = listaCursosClinica();
  if (lista.length <= 1) { showToast('Precisa ficar pelo menos um curso / clínica.', 'erro'); return; }
  STATE.cursosClinica = lista.filter(c => c !== nome);
  if (STATE.balcaoCursoSaida === nome) STATE.balcaoCursoSaida = STATE.cursosClinica[0];
  renderApp();
  showToast('Removido.');
}

function renomearCursoClinica(antigo) {
  const inp = document.getElementById('cfg-curso-edit');
  const novo = ((inp && inp.value) || '').trim().replace(/\s+/g, ' ');
  if (!novo) { showToast('O nome não pode ficar vazio.', 'erro'); return; }
  const lista = listaCursosClinica();
  if (lista.some(c => c !== antigo && normalizarBusca(c) === normalizarBusca(novo))) { showToast(`"${novo}" já existe.`, 'erro'); return; }
  STATE.cursosClinica = lista.map(c => c === antigo ? novo : c);
  if (STATE.balcaoCursoSaida === antigo) STATE.balcaoCursoSaida = novo;
  STATE.cursoEditando = '';
  renderApp();
  showToast('Nome alterado!');
}

// ---------------------------------------------------------------- GRUPOS DE MATERIAIS
// Os grupos cadastrados em Configurações + qualquer grupo que algum material já use.
function listaGruposMateriais() {
  const lista = [...(STATE.gruposMateriais || [])];
  STATE.materiais.forEach(m => {
    if (m.grupo && !lista.some(g => normalizarBusca(g) === normalizarBusca(m.grupo))) lista.push(m.grupo);
  });
  return lista;
}

function opcoesGruposMateriais(selecionado) {
  return listaGruposMateriais().map(g => `<option value="${escapeHtml(g)}" ${g === selecionado ? 'selected' : ''}>${escapeHtml(g)}</option>`).join('');
}

function adicionarGrupoMaterial(inputId) {
  const inp = document.getElementById(inputId);
  if (!inp) return;
  const val = inp.value.trim().replace(/\s+/g, ' ');
  if (!val) { showToast('Digite o nome do grupo.', 'erro'); return; }
  if (listaGruposMateriais().some(g => normalizarBusca(g) === normalizarBusca(val))) {
    showToast(`O grupo "${val}" já existe.`, 'erro');
    return;
  }
  STATE.gruposMateriais = [...(STATE.gruposMateriais || []), val];
  inp.value = '';
  renderApp();
  showToast(`Grupo "${val}" criado!`);
}

function removerGrupoMaterial(nome) {
  const emUso = STATE.materiais.filter(m => m.grupo === nome).length;
  if (emUso) {
    showToast(`Não dá para remover: ${emUso} material(is) estão no grupo "${nome}". Mude o grupo deles antes.`, 'erro');
    return;
  }
  STATE.gruposMateriais = (STATE.gruposMateriais || []).filter(g => g !== nome);
  renderApp();
  showToast('Grupo removido.');
}

function removerSetorDestino(idx) {
  if (STATE.setoresDestino.length <= 1) return;
  STATE.setoresDestino = STATE.setoresDestino.filter((_, i) => i !== idx);
  renderApp();
  showToast('Setor removido.');
}

function adicionarPessoaSalva(nomeInputId, cargoInputId, contexto) {
  const inpNome = document.getElementById(nomeInputId);
  const inpCargo = document.getElementById(cargoInputId);
  if (!inpNome) return;
  const nome = inpNome.value.trim();
  const cargo = (inpCargo ? inpCargo.value.trim() : '') || 'Colaborador / Acadêmico';
  if (!nome) {
    showToast('Digite o nome completo.', 'erro');
    return;
  }
  const jaExiste = STATE.pessoasSalvas.find(p => normalizarBusca(p.nome) === normalizarBusca(nome));
  const novoId = jaExiste ? jaExiste.id : gerarId('p-');
  if (!jaExiste) STATE.pessoasSalvas.push({ id: novoId, nome, cargo });
  if (contexto === 'almox') {
    STATE.saidaAlmoxPessoaId = novoId;
    STATE.editandoPessoasAlmox = false;
  } else if (contexto === 'clinica') {
    STATE.balcaoDestinatarioId = novoId;
    STATE.editandoPessoasClinica = false;
  }
  renderApp();
  showToast(jaExiste ? `"${nome}" já estava na lista — selecionado.` : `Nome "${nome}" salvo na lista!`);
}

function removerPessoaSalva(id) {
  if (STATE.pessoasSalvas.length <= 1) return;
  STATE.pessoasSalvas = STATE.pessoasSalvas.filter(p => p.id !== id);
  renderApp();
  showToast('Nome removido.');
}

// ---------------------------------------------------------------- PEDIDOS (usado no menu e na TV)
function pedidosEsperando() {
  return STATE.pedidosEmprestimo
    .filter(p => p.status === 'esperando')
    .sort((a, b) => `${a.precisaData} ${a.precisaHora}`.localeCompare(`${b.precisaData} ${b.precisaHora}`));
}

function diasEntre(isoA, isoB) {
  const a = new Date(isoA + 'T00:00:00'), b = new Date(isoB + 'T00:00:00');
  return Math.round((b - a) / 86400000);
}

// ---------------------------------------------------------------- TEMPO DE EMPRÉSTIMO (painel e TV)
// "10/12/2026 13:46" -> Date

function dataDeRetirada(txt) {
  const m = String(txt || '').match(/(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})/);
  if (!m) return null;
  return new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]);
}

function tempoDesdeTv(txt) {
  const d = dataDeRetirada(txt);
  if (!d) return { texto: '', atrasado: false, minutos: 0 };
  const min = Math.max(0, Math.round((Date.now() - d.getTime()) / 60000));
  const outroDia = d.toDateString() !== new Date().toDateString();
  let texto;
  if (outroDia) {
    const dias = Math.max(1, Math.round((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86400000));
    texto = dias === 1 ? 'desde ontem' : `há ${dias} dias`;
  } else if (min < 60) texto = `há ${min} min`;
  else texto = `há ${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`;
  return { texto, atrasado: outroDia, minutos: min };
}

// ---------------------------------------------------------------- JANELA DA BUSCA RÁPIDA
MODAIS['cmdk'] = function () {
    return `
      <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-5 space-y-3 border border-slate-200">
        <div class="flex items-center justify-between">
          <span class="text-xs font-black uppercase text-[#8b0a31]">🔎 Buscar material, equipamento ou tela</span>
          <button type="button" onclick="fecharModal()" class="text-slate-400 hover:text-slate-700 font-bold">✕</button>
        </div>
        <input id="cmdk-input" type="text" value="${escapeHtml(STATE.cmdkQuery)}" oninput="atualizarCmdK(this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault();enterCmdK()}" placeholder="Digite o nome ou código (ex.: luva, anestesico, ODO-001)..." class="w-full rounded-xl border-2 border-slate-300 focus:border-[#8b0a31] outline-none px-3.5 py-2.5 text-sm font-semibold" />
        <div id="cmdk-resultados" class="space-y-0.5 text-xs max-h-[60vh] overflow-y-auto">${resultadosCmdKHtml()}</div>
      </div>
    `;
};

// ---------------------------------------------------------------- TROCAR A PRÓPRIA SENHA
MODAIS['minha_senha'] = function () {
  return `
    <div class="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-5 space-y-3 border border-slate-200 text-xs">
      <div class="flex items-center justify-between">
        <h3 class="text-base font-black text-slate-900">🔑 Trocar minha senha</h3>
        <button type="button" onclick="fecharModal()" class="text-slate-400 hover:text-slate-700 font-bold">✕</button>
      </div>
      <div><label class="block font-bold mb-1">Senha atual</label><input id="ms-atual" type="password" autocomplete="current-password" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
      <div><label class="block font-bold mb-1">Nova senha (mín. 6)</label><input id="ms-nova" type="password" autocomplete="new-password" onkeydown="if(event.key==='Enter')trocarMinhaSenha()" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
      <div class="flex justify-end gap-2">
        <button type="button" onclick="fecharModal()" class="px-4 py-2 rounded-xl bg-slate-100 font-bold">Cancelar</button>
        <button type="button" onclick="trocarMinhaSenha()" class="px-4 py-2 rounded-xl bg-[#8b0a31] text-white font-extrabold">Salvar</button>
      </div>
    </div>
  `;
};

async function trocarMinhaSenha() {
  try {
    await _api('/api/minha-senha', { method: 'POST', body: { atual: document.getElementById('ms-atual').value, nova: document.getElementById('ms-nova').value } });
    fecharModal();
    showToast('Senha trocada!');
  } catch (e) { showToast(e.message, 'erro'); }
}
