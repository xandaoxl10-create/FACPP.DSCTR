/* =============================================================================
   LAYOUT.JS — moldura da tela: menu lateral, cabeçalho, abas e inicialização
   ============================================================================= */
let _timerRender = null;

function renderAppDebounce() {
  clearTimeout(_timerRender);
  _timerRender = setTimeout(renderApp, 150);
}

function capturarFocoCampo(root) {
  const el = document.activeElement;
  if (!el || !root.contains(el)) return null;
  const tiposTexto = ['text', 'search', 'number', 'email', 'tel', 'password', ''];
  if (!(el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && tiposTexto.includes((el.getAttribute('type') || '').toLowerCase())))) return null;
  let ini = null, fim = null;
  try { ini = el.selectionStart; fim = el.selectionEnd; } catch (e) {}
  return { id: el.id, ph: el.getAttribute('placeholder'), ini, fim };
}

function restaurarFocoCampo(root, foco) {
  if (!foco) return;
  const el = foco.id ? document.getElementById(foco.id)
    : Array.from(root.querySelectorAll('input, textarea')).find(e => foco.ph && e.getAttribute('placeholder') === foco.ph);
  if (!el) return;
  el.focus();
  try { if (foco.ini !== null) el.setSelectionRange(foco.ini, foco.fim); } catch (e) {}
}

function renderApp() {
  clearTimeout(_timerRender);
  if (typeof agendarSincronizacao === 'function') agendarSincronizacao();
  const root = document.getElementById('app-root');
  if (!root) return;
  const focoAnterior = capturarFocoCampo(root);
  const modCfg = MODULOS_CONFIG[STATE.moduloAtivo] || MODULOS_CONFIG.central;
  const pendentesCount = STATE.cotacoes.filter(c => c.status === 'pendente').length;
  const aprovadasCount = STATE.cotacoes.filter(c => c.status === 'aprovada' && (typeof situacaoPedido === 'function' ? ganhadoresCotacao(c).some(f => situacaoPedido(c, f) !== 'nota') : !c.notaLancada)).length;

  root.innerHTML = `
    <aside class="fpp-sidebar text-white w-full lg:w-[272px] lg:min-h-screen flex-shrink-0 flex flex-col justify-between shadow-xl">
      <div>
        <div class="fpp-top-strip h-2.5 w-full"></div>

        <div class="px-5 pt-6 pb-4">
          <div class="flex items-center justify-between gap-2 mb-6">
            <div class="flex items-center gap-3">
              <svg class="w-12 h-14 flex-shrink-0 text-white" viewBox="0 0 64 74" fill="none" xmlns="http://www.w3.org/2000/svg" aria-label="Brasão Faculdade Paulo Picanço">
                <path d="M6 6H58V35C58 52.5 46.5 63.5 32 69C17.5 63.5 6 52.5 6 35V6Z" stroke="currentColor" stroke-width="3.2" stroke-linejoin="round"/>
                <path d="M16 26C20 22 25 22 28 26C31 30 31 37 26 42C22 46 18 48 16 50" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>
                <path d="M26 25C31 20 40 20 48 24C43 28 38 30 33 30" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
                <path d="M29 34C36 34 42 38 47 45" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>
                <path d="M23 39C28 43 33 49 38 56" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>
                <circle cx="22" cy="27" r="1.8" fill="currentColor"/>
              </svg>
              <div class="leading-none select-none">
                <div class="text-[10px] font-semibold tracking-[0.14em] text-white/90 uppercase mb-1">FACULDADE</div>
                <div class="text-[23px] font-black tracking-tight text-white leading-[0.95]">PAULO</div>
                <div class="text-[23px] font-black tracking-tight text-white leading-[1.02]">PICANÇO</div>
              </div>
            </div>

            <button type="button" onclick="STATE.mobileMenuOpen=!STATE.mobileMenuOpen;renderApp()" class="lg:hidden px-2.5 py-1.5 rounded-lg bg-white/10 text-xs font-extrabold">
              ${STATE.mobileMenuOpen ? '✕' : '☰'}
            </button>
          </div>

          <div class="${STATE.mobileMenuOpen ? 'block' : 'hidden'} lg:block space-y-3.5">
            <button
              type="button"
              onclick="abrirPaletaCmdK()"
              class="w-full px-3.5 py-2.5 rounded-xl bg-[#430314] border border-[#8e2242]/60 hover:border-[#b52a54] flex items-center justify-between text-xs transition"
            >
              <span class="flex items-center gap-2.5 text-rose-200/75 font-medium">
                <svg class="w-4 h-4 text-rose-200/70" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <circle cx="11" cy="11" r="7"/><path stroke-linecap="round" d="M20 20l-3.5-3.5"/>
                </svg>
                <span>Buscar menu...</span>
              </span>
              <span class="text-[11px] font-mono text-rose-200/75">⌘K</span>
            </button>

            <div class="relative">
              <select
                onchange="STATE.cursoFiltroSidebar=this.value;showToast('Curso selecionado: '+this.value,'info')"
                class="w-full appearance-none rounded-lg bg-[#940b32] hover:bg-[#a30d38] text-white text-xs font-semibold px-3.5 py-2.5 pr-9 focus:outline-none cursor-pointer transition"
              >
                <option value="Todos os cursos" ${STATE.cursoFiltroSidebar === 'Todos os cursos' ? 'selected' : ''}>Todos os cursos</option>
                <option value="Odontologia — Graduação" ${STATE.cursoFiltroSidebar === 'Odontologia — Graduação' ? 'selected' : ''}>Odontologia — Graduação</option>
                <option value="Especialização em Implantodontia" ${STATE.cursoFiltroSidebar === 'Especialização em Implantodontia' ? 'selected' : ''}>Especialização em Implantodontia</option>
                <option value="Especialização em Endodontia" ${STATE.cursoFiltroSidebar === 'Especialização em Endodontia' ? 'selected' : ''}>Especialização em Endodontia</option>
                <option value="HOF — Harmonização Orofacial" ${STATE.cursoFiltroSidebar === 'HOF — Harmonização Orofacial' ? 'selected' : ''}>HOF — Harmonização Orofacial</option>
              </select>
              <svg class="w-4 h-4 text-white/90 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M6 9l6 6 6-6"/>
              </svg>
            </div>

            <nav class="pt-3 space-y-1.5 text-[13.5px]">
              <a
                href="/apresentacao"
                class="w-full text-left px-3.5 py-2.5 rounded-xl text-white/90 hover:bg-white/10 font-semibold flex items-center gap-3 transition"
              >
                <svg class="w-[18px] h-[18px] flex-shrink-0 text-white/90" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M4 5h16v10H4zM12 15v4m-4 2h8M10 8.5v3l3-1.5z"/>
                </svg>
                <span>Apresentação (passo a passo)</span>
              </a>

              <button
                type="button"
                onclick="showToast('Regulamento de Clínica — normas e protocolos ativos.', 'info')"
                class="w-full text-left px-3.5 py-2.5 rounded-xl text-white/90 hover:bg-white/10 font-semibold flex items-center gap-3 transition"
              >
                <svg class="w-[18px] h-[18px] flex-shrink-0 text-white/90" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M8 6h10M8 10h10M8 14h6M6 4h11a2 2 0 012 2v12a2 2 0 01-2 2H7a3 3 0 01-3-3V6a2 2 0 012-2z"/>
                </svg>
                <span>Regulamento de clínica</span>
              </button>

              <button
                type="button"
                onclick="showToast('Protocolo de Situações de Emergência das clínicas.', 'info')"
                class="w-full text-left px-3.5 py-2.5 rounded-xl text-white/90 hover:bg-white/10 font-semibold flex items-center gap-3 transition"
              >
                <svg class="w-[18px] h-[18px] flex-shrink-0 text-white/90" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M7 18h10l-1-7a4 4 0 00-8 0l-1 7zm-2 3h14M12 3v2m6.36 1.64l-1.41 1.41M5.64 6.64l1.41 1.41"/>
                </svg>
                <span>Situações de emergência</span>
              </button>

              ${podeModulo('central') ? `
              <button
                type="button"
                onclick="switchModulo('central')"
                class="w-full text-left px-3.5 py-2.5 rounded-xl font-semibold flex items-center justify-between transition ${STATE.moduloAtivo === 'central' ? 'fpp-menu-active shadow-sm' : 'text-white/90 hover:bg-white/10'}"
              >
                <span class="flex items-center gap-3">
                  <svg class="w-[18px] h-[18px] flex-shrink-0" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M3 10l9-6 9 6v10H3V10zm4 10v-7h10v7M7 16h10"/>
                  </svg>
                  <span>Central de Distribuição</span>
                </span>
                ${(STATE.solicitacoes.length + pedidosEsperando().length) ? `<span class="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-white/20 text-white">${STATE.solicitacoes.length + pedidosEsperando().length}</span>` : ''}
              </button>
              ` : ''}

              ${podeModulo('estoque') ? `
              <button
                type="button"
                onclick="switchModulo('estoque')"
                class="w-full text-left px-3.5 py-2.5 rounded-xl font-semibold flex items-center justify-between transition ${STATE.moduloAtivo === 'estoque' ? 'fpp-menu-active shadow-sm' : 'text-white/90 hover:bg-white/10'}"
              >
                <span class="flex items-center gap-3">
                  <svg class="w-[18px] h-[18px] flex-shrink-0" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M21 8l-9-5-9 5v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8"/>
                  </svg>
                  <span>Almoxarifado / Estoque</span>
                </span>
              </button>
              ` : ''}

              ${podeModulo('financeiro') ? `
              <button
                type="button"
                onclick="switchModulo('financeiro')"
                class="w-full text-left px-3.5 py-2.5 rounded-xl font-semibold flex items-center justify-between transition ${STATE.moduloAtivo === 'financeiro' ? 'fpp-menu-active shadow-sm' : 'text-white/90 hover:bg-white/10'}"
              >
                <span class="flex items-center gap-3">
                  <svg class="w-[18px] h-[18px] flex-shrink-0" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M3 7h18v12H3V7zm0 4h18M15 15h2"/>
                  </svg>
                  <span>Compras &amp; Financeiro</span>
                </span>
                ${pendentesCount ? `<span class="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-white/20 text-white">${pendentesCount}</span>` : ''}
              </button>
              ` : ''}

              ${podeModulo('config') ? `
              <div class="pt-3 mt-3 border-t border-white/10 space-y-1.5">
                <button
                  type="button"
                  onclick="switchModulo('config')"
                  class="w-full text-left px-3.5 py-2.5 rounded-xl font-semibold flex items-center gap-3 transition ${STATE.moduloAtivo === 'config' ? 'fpp-menu-active shadow-sm' : 'text-white/85 hover:bg-white/10'}"
                >
                  <svg class="w-[18px] h-[18px] flex-shrink-0" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M12 15a3 3 0 100-6 3 3 0 000 6zm7.4-3a7.4 7.4 0 01-.15 1.5l2.1 1.6-2 3.5-2.5-1a7.4 7.4 0 01-2.6 1.5l-.4 2.6h-4l-.4-2.6a7.4 7.4 0 01-2.6-1.5l-2.5 1-2-3.5 2.1-1.6A7.4 7.4 0 014.6 12c0-.5.05-1 .15-1.5L2.65 8.9l2-3.5 2.5 1a7.4 7.4 0 012.6-1.5l.4-2.6h4l.4 2.6a7.4 7.4 0 012.6 1.5l2.5-1 2 3.5-2.1 1.6c.1.5.15 1 .15 1.5z"/>
                  </svg>
                  <span>Configurações</span>
                </button>
              </div>
              ` : ''}
            </nav>
          </div>
        </div>
      </div>

      <div class="${STATE.mobileMenuOpen ? 'flex' : 'hidden'} lg:flex items-center gap-2.5 px-5 py-4 border-t border-white/10 text-[11px]">
        <div class="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center font-extrabold text-white flex-shrink-0">${escapeHtml(iniciaisNome(STATE.operadorAtual))}</div>
        <div class="min-w-0 flex-1">
          <div class="font-bold text-white truncate">${escapeHtml(STATE.operadorAtual)}</div>
          <div class="text-rose-200/75">${escapeHtml(FPP.usuario.papelNome || '')} · ${DATA_HOJE_BR}</div>
          <div class="mt-1 flex gap-3">
            ${FPP.semLogin ? `<button type="button" onclick="abrirModal('meu_nome')" class="text-rose-200/80 hover:text-white underline">Mudar nome</button>` : `
            <button type="button" onclick="abrirModal('minha_senha')" class="text-rose-200/80 hover:text-white underline">Trocar senha</button>
            <form method="post" action="/sair" class="inline"><input type="hidden" name="csrf" value="${escapeHtml(FPP.csrf || '')}" /><button type="submit" class="text-rose-200/80 hover:text-white underline">Sair</button></form>`}
          </div>
        </div>
      </div>
    </aside>

    <div class="flex-1 min-w-0 flex flex-col">
      <header class="bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 class="text-lg font-black text-slate-900 leading-tight">${escapeHtml(modCfg.titulo)}</h1>
          <p class="text-xs text-slate-500">${escapeHtml(modCfg.subtitulo)}</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" onclick="abrirPaletaCmdK()" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold flex items-center gap-2">
            <span>🔎 Buscar</span><span class="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-mono">⌘K</span>
          </button>
          <span id="status-sync" class="text-[11px] font-bold text-emerald-700">✔ Salvo no servidor</span>
          ${typeof abrirRelatorioSaidas === 'function' ? `<button type="button" onclick="abrirRelatorioSaidas('hoje')" class="px-3.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-[#8b0a31] text-xs font-extrabold">
            📄 Puxar Relatório de Saídas
          </button>` : ''}
          ${typeof abrirModalNovaEntrada === 'function' ? `<button type="button" onclick="abrirModalNovaEntrada()" class="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold">
            + Nova Entrada
          </button>` : ''}
        </div>
      </header>

      <div class="bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8">
        <div class="tab-scroll flex items-center gap-1 overflow-x-auto">
          ${modCfg.tabs.map(t => {
            let badge = '';
            if (t.id === 'fin_cot_pendentes' && pendentesCount > 0) badge = ` <span class="ml-1 px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black">${pendentesCount}</span>`;
            if (t.id === 'pedidos_emprestimo' && pedidosEsperando().length > 0) badge = ` <span class="ml-1 px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black">${pedidosEsperando().length}</span>`;
            if (t.id === 'fin_contas' && typeof situacaoPagamento === 'function') {
              const atras = STATE.notasLancadas.filter(n => situacaoPagamento(n).id === 'atrasada').length;
              if (atras > 0) badge = ` <span class="ml-1 px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black">${atras}</span>`;
            }
            if (t.id === 'fin_cot_aprovadas' && aprovadasCount > 0) badge = ` <span class="ml-1 px-1.5 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-black">${aprovadasCount}</span>`;
            return `
              <button
                type="button"
                onclick="switchTab('${t.id}')"
                class="px-3.5 py-3 text-xs font-extrabold whitespace-nowrap border-b-2 transition ${STATE.tabAtiva === t.id ? 'border-[#8b0a31] text-[#8b0a31]' : 'border-transparent text-slate-500 hover:text-slate-900'}"
              >
                ${t.label}${badge}
              </button>
            `;
          }).join('')}
        </div>
      </div>

      <main class="flex-1 p-4 sm:p-6 lg:p-8">
        ${renderActiveTabContent()}
      </main>
    </div>
  `;
  restaurarFocoCampo(root, focoAnterior);
}

document.addEventListener('keydown', function (e) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    abrirPaletaCmdK();
  } else if (e.key === 'Escape') {
    if (STATE.modalAberto) fecharModal();
  }
});

function podeModulo(mod) {
  return (FPP.modulos || []).includes(mod);
}

function iniciaisNome(nome) {
  const p = String(nome || '').trim().split(/\s+/).filter(Boolean);
  return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
}

function renderActiveTabContent() {
  const fn = TELAS[STATE.tabAtiva];
  if (fn) return fn();
  return `<div class="card-panel p-8 text-center text-sm text-slate-500">Tela não encontrada.</div>`;
}

// Quando chega mudança de outro computador: redesenha sem perder o que a pessoa está digitando
function aoReceberNovidades() {
  const root = document.getElementById('app-root');
  if (!root) return;
  const digitados = [];
  root.querySelectorAll('input[id], textarea[id], select[id]').forEach(el => {
    let mexeu;
    if (el.tagName === 'SELECT') mexeu = el.selectedIndex >= 0 && el.options[el.selectedIndex] && !el.options[el.selectedIndex].defaultSelected;
    else if (el.type === 'checkbox' || el.type === 'radio') mexeu = el.checked !== el.defaultChecked;
    else mexeu = el.value !== el.defaultValue;
    if (mexeu) digitados.push([el.id, el.type === 'checkbox' || el.type === 'radio' ? el.checked : el.value]);
  });
  renderApp();
  digitados.forEach(([id, v]) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (el.type === 'checkbox' || el.type === 'radio') el.checked = v;
    else el.value = v;
  });
}

// ---------------------------------------------------------------- INICIALIZAÇÃO
async function initApp() {
  const cfg = MODULOS_CONFIG[STATE.moduloAtivo] || MODULOS_CONFIG.central;
  const params = new URLSearchParams(location.search);
  const aba = params.get('aba');
  STATE.tabAtiva = (aba && cfg.tabs.some(t => t.id === aba)) ? aba : cfg.tabs[0].id;
  if (params.get('busca')) STATE.invQuery = params.get('busca');
  if (params.get('cot')) STATE.cotacaoSelecionadaId = params.get('cot');

  const root = document.getElementById('app-root');
  if (root) root.innerHTML = `<div class="flex-1 flex items-center justify-center p-10 text-sm font-bold text-slate-500">Carregando dados do servidor...</div>`;
  try {
    await carregarDadosServidor();
  } catch (err) {
    if (root) root.innerHTML = `<div class="flex-1 flex items-center justify-center p-10"><div class="card-panel p-6 max-w-md text-center space-y-3"><div class="text-base font-black text-rose-700">Não foi possível falar com o servidor</div><div class="text-xs text-slate-600">${escapeHtml(err.message)}</div><button type="button" onclick="location.reload()" class="px-4 py-2 rounded-xl bg-[#8b0a31] text-white text-xs font-extrabold">Tentar de novo</button></div></div>`;
    return;
  }
  if (typeof aoIniciarModulo === 'function') aoIniciarModulo();
  renderApp();
  iniciarBuscaPeriodica(3000);

  const acao = params.get('acao');
  if (acao === 'entrada' && typeof abrirModalNovaEntrada === 'function') abrirModalNovaEntrada();
  if (acao === 'relatorio' && typeof abrirRelatorioSaidas === 'function') abrirRelatorioSaidas('hoje');
}


// ---------------------------------------------------------------- NOME DE QUEM USA (modo sem login)
MODAIS['meu_nome'] = function () {
  return `
    <div class="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-5 space-y-3 border border-slate-200 text-xs">
      <h3 class="text-base font-black text-slate-900">Seu nome</h3>
      <p class="text-slate-500">Este nome aparece nas saídas, entradas e aprovações.</p>
      <input id="mn-nome" type="text" value="${escapeHtml(FPP.usuario.nome || '')}" onkeydown="if(event.key==='Enter')salvarMeuNome()" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" />
      <div class="flex justify-end gap-2">
        <button type="button" onclick="fecharModal()" class="px-4 py-2 rounded-xl bg-slate-100 font-bold">Cancelar</button>
        <button type="button" onclick="salvarMeuNome()" class="px-4 py-2 rounded-xl bg-[#8b0a31] text-white font-extrabold">Salvar</button>
      </div>
    </div>
  `;
};

async function salvarMeuNome() {
  const nome = (document.getElementById('mn-nome').value || '').trim();
  if (!nome) { showToast('Digite um nome.', 'erro'); return; }
  try {
    await _api('/api/usuarios/' + FPP.usuario.id, { method: 'POST', body: { nome } });
    FPP.usuario.nome = nome;
    STATE.operadorAtual = nome;
    fecharModal();
    renderApp();
    showToast('Nome salvo!');
  } catch (e) { showToast(e.message, 'erro'); }
}
