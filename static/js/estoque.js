/* =============================================================================
   ESTOQUE.JS — Almoxarifado / Estoque
   Visão geral, saída/transferência para setores e histórico de transações.
   (Inventário e cadastro ficam no inventario.js, que a Central também usa.)
   ============================================================================= */

function confirmarSaidaAlmoxarifado() {
  const matId = STATE.saidaAlmoxMatId;
  const qtd = Math.max(1, Number(document.getElementById('almox-qtd').value) || 0);
  const setor = document.getElementById('almox-setor').value;
  const obs = (document.getElementById('almox-obs').value || '').trim();
  const pessoa = STATE.pessoasSalvas.find(p => p.id === STATE.saidaAlmoxPessoaId);
  const responsavel = pessoa ? pessoa.nome : STATE.operadorAtual;

  const mat = STATE.materiais.find(m => m.id === matId);
  if (!mat) {
    showToast('Escolha o material: digite o nome, o código ou passe o código de barras.', 'erro');
    const b = document.getElementById('almox-busca');
    if (b) b.focus();
    return;
  }

  const res = baixarEstoqueFEFO(mat, qtd);
  if (!res.ok) {
    showToast(res.erro, 'erro');
    return;
  }

  STATE.historicoSaidasAlmoxarifado.unshift({
    id: gerarId('sa-'),
    dataHora: `${DATA_HOJE_BR} ${getHoraAtual()}`,
    material: mat.nome,
    qtd,
    responsavel,
    setor
  });

  registrarTransacao({
    tipo: 'saida',
    materialId: mat.id,
    materialNome: mat.nome,
    qtd,
    custoUnit: mat.custoUnit,
    lote: res.loteUsado,
    lotesUsados: res.lotesUsados,
    local: mat.prateleira,
    responsavel,
    setor,
    origem: obs ? `Almoxarifado (${obs})` : 'Almoxarifado Interno'
  });

  // pronto para o próximo item
  STATE.saidaAlmoxMatId = '';
  STATE.saidaAlmoxBuscaMat = '';
  renderApp();
  const qtdCampo = document.getElementById('almox-qtd');
  if (qtdCampo) qtdCampo.value = 1;
  const busca = document.getElementById('almox-busca');
  if (busca) busca.focus();
  showToast(`Saída de ${qtd}x "${mat.nome}" registrada para ${setor}!`);
}

// ---------------------------------------------------------------- ESCOLHER MATERIAL NA SAÍDA
// Busca por nome, código ou código de barras. O leitor de código de barras
// "digita" o número e aperta Enter sozinho, então o Enter escolhe na hora.
function htmlResultadosMaterialSaida() {
  const q = STATE.saidaAlmoxBuscaMat || '';
  if (!q.trim()) return '';
  const lista = buscaMateriaisSaida(q);
  if (!lista.length) {
    return `<div class="mt-1 p-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 font-semibold">Nenhum material com "${escapeHtml(q)}". Confira o nome ou cadastre o código de barras no material (Inventário → Editar).</div>`;
  }
  return `<div class="mt-1 rounded-xl border border-slate-200 bg-white shadow-lg divide-y divide-slate-100 overflow-hidden">
    ${lista.map((m, i) => {
      const saldo = getSaldoTotal(m);
      return `<button type="button" onclick="escolherMaterialSaida('${m.id}')" class="w-full text-left px-3 py-2 flex items-center justify-between gap-3 hover:bg-rose-50 ${i === 0 ? 'bg-slate-50' : ''}">
        <span class="min-w-0">
          <span class="block font-bold text-slate-900 truncate">${escapeHtml(m.nome)}</span>
          <span class="block text-[10px] text-slate-500 font-mono">${escapeHtml(m.codigo || '')}${m.codigoBarras ? ' · ▮▯▮ ' + escapeHtml(m.codigoBarras) : ''}</span>
        </span>
        <span class="shrink-0 font-extrabold ${saldo > 0 ? 'text-emerald-700' : 'text-red-600'}">${saldo} ${escapeHtml(m.unidade)}</span>
      </button>`;
    }).join('')}
    ${lista.length > 1 ? '<div class="px-3 py-1.5 text-[10px] text-slate-400 bg-slate-50">Enter escolhe o primeiro da lista</div>' : ''}
  </div>`;
}

function htmlSlotMaterialSaida() {
  const m = STATE.materiais.find(x => x.id === STATE.saidaAlmoxMatId);
  if (m) {
    const saldo = getSaldoTotal(m);
    return `<div class="flex items-center gap-3 rounded-xl border-2 border-emerald-300 bg-emerald-50 px-3 py-2">
      <span class="w-8 h-8 shrink-0 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-black">✓</span>
      <div class="min-w-0 flex-1">
        <div class="font-extrabold text-slate-900 truncate">${escapeHtml(m.nome)}</div>
        <div class="text-[10px] text-slate-600"><span class="font-mono">${escapeHtml(m.codigo || '')}</span>${m.codigoBarras ? ' · ▮▯▮ ' + escapeHtml(m.codigoBarras) : ''} · Saldo: <b class="${saldo > 0 ? 'text-emerald-700' : 'text-red-600'}">${saldo} ${escapeHtml(m.unidade)}</b> · ${escapeHtml(m.prateleira || '')}</div>
      </div>
      <button type="button" onclick="trocarMaterialSaida()" class="shrink-0 px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-800 font-extrabold hover:bg-emerald-100">Trocar</button>
    </div>`;
  }
  return `<div class="relative">
    <span class="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true">🔎</span>
    <input id="almox-busca" type="text" autocomplete="off" value="${escapeHtml(STATE.saidaAlmoxBuscaMat || '')}"
      oninput="filtrarMaterialSaida(this.value)" onkeydown="enterMaterialSaida(event)"
      placeholder="Ex.: luva, ODO-002 ou 7891234567890"
      class="w-full rounded-xl border-2 border-slate-300 focus:border-[#8b0a31] outline-none pl-9 pr-3 py-2 font-bold bg-white" />
  </div>
  <div id="almox-mat-resultados">${htmlResultadosMaterialSaida()}</div>`;
}

function filtrarMaterialSaida(val) {
  STATE.saidaAlmoxBuscaMat = val;
  const r = document.getElementById('almox-mat-resultados');
  if (r) r.innerHTML = htmlResultadosMaterialSaida();
}

function enterMaterialSaida(ev) {
  if (ev.key !== 'Enter') return;
  ev.preventDefault();
  const q = (ev.target && ev.target.value) || STATE.saidaAlmoxBuscaMat || '';
  const m = materialPorCodigoExato(q) || buscaMateriaisSaida(q)[0];
  if (m) escolherMaterialSaida(m.id);
  else showToast(`Nenhum material encontrado com "${q.trim()}".`, 'erro');
}

function escolherMaterialSaida(id) {
  STATE.saidaAlmoxMatId = id;
  STATE.saidaAlmoxBuscaMat = '';
  const slot = document.getElementById('almox-mat-slot');
  if (slot) slot.innerHTML = htmlSlotMaterialSaida();
  const qtd = document.getElementById('almox-qtd');
  if (qtd) { qtd.focus(); if (qtd.select) qtd.select(); }
}

function trocarMaterialSaida() {
  STATE.saidaAlmoxMatId = '';
  STATE.saidaAlmoxBuscaMat = '';
  const slot = document.getElementById('almox-mat-slot');
  if (slot) slot.innerHTML = htmlSlotMaterialSaida();
  const b = document.getElementById('almox-busca');
  if (b) b.focus();
}

// ---------------------------------------------------------------- CONFERIR ENTRADA: busca pelo nome
function htmlResultadosVerificador() {
  const q = STATE.verifBuscaMat || '';
  if (!q.trim()) return '';
  const lista = buscaMateriaisSaida(q);
  if (!lista.length) return `<div class="mt-1 p-2.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 font-semibold">Nenhum material com "${escapeHtml(q)}".</div>`;
  return `<div class="mt-1 rounded-xl border border-slate-200 bg-white shadow-lg divide-y divide-slate-100 overflow-hidden">
    ${lista.map((m, i) => `<button type="button" onclick="escolherVerificador('${m.id}')" class="w-full text-left px-3 py-2 flex items-center justify-between gap-3 hover:bg-rose-50 ${i === 0 ? 'bg-slate-50' : ''}">
      <span class="min-w-0"><span class="block font-bold text-slate-900 truncate">${escapeHtml(m.nome)}</span><span class="block text-[10px] text-slate-500 font-mono">${escapeHtml(m.codigo || '')}</span></span>
      <span class="shrink-0 font-extrabold text-slate-700">${getSaldoTotal(m)} ${escapeHtml(m.unidade)}</span>
    </button>`).join('')}
  </div>`;
}

function htmlBuscaVerificador() {
  const m = STATE.materiais.find(x => x.id === STATE.transacaoVerificadorMatId);
  if (m) {
    return `<div class="flex items-center gap-2 rounded-xl border-2 border-emerald-300 bg-emerald-50 px-3 py-1.5">
      <span class="font-black text-emerald-700">✓</span>
      <span class="flex-1 min-w-0 font-extrabold text-slate-900 truncate">${escapeHtml(m.nome)} <span class="font-semibold text-slate-500">· Saldo ${getSaldoTotal(m)}</span></span>
      <button type="button" onclick="trocarVerificador()" class="shrink-0 px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-800 font-extrabold hover:bg-emerald-100">Trocar</button>
    </div>`;
  }
  return `<div class="relative">
    <span class="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true">🔎</span>
    <input id="verif-busca" type="text" autocomplete="off" aria-label="Pesquisar material" value="${escapeHtml(STATE.verifBuscaMat || '')}"
      oninput="filtrarVerificador(this.value)" onkeydown="enterVerificador(event)"
      placeholder="Digite o nome, código ou código de barras..."
      class="w-full rounded-xl border-2 border-slate-300 focus:border-[#8b0a31] outline-none pl-9 pr-3 py-1.5 font-bold bg-white" />
  </div>
  <div id="verif-resultados">${htmlResultadosVerificador()}</div>`;
}

function filtrarVerificador(val) {
  STATE.verifBuscaMat = val;
  const r = document.getElementById('verif-resultados');
  if (r) r.innerHTML = htmlResultadosVerificador();
}

function enterVerificador(ev) {
  if (ev.key !== 'Enter') return;
  ev.preventDefault();
  const q = (ev.target && ev.target.value) || STATE.verifBuscaMat || '';
  const m = materialPorCodigoExato(q) || buscaMateriaisSaida(q)[0];
  if (m) escolherVerificador(m.id);
  else showToast(`Nenhum material encontrado com "${q.trim()}".`, 'erro');
}

function escolherVerificador(id) {
  STATE.transacaoVerificadorMatId = id;
  STATE.verifBuscaMat = '';
  renderApp();
}

function trocarVerificador() {
  STATE.transacaoVerificadorMatId = '';
  STATE.verifBuscaMat = '';
  renderApp();
  const b = document.getElementById('verif-busca');
  if (b) b.focus();
}

function renderTabEstSaida() {
  return `
    <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div class="lg:col-span-2 card-panel p-5 space-y-4 text-xs">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="text-base font-extrabold text-slate-900">📤 Saída / Transferência Interna (Almoxarifado)</h2>
            <p class="text-slate-500">Baixa automática pelo lote de vencimento mais próximo (FEFO) com registro imediato nas Transações.</p>
          </div>
          <button type="button" onclick="abrirRelatorioSaidas('hoje')" class="px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-[#8b0a31] font-extrabold">📄 Puxar Relatório de Saídas</button>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div class="sm:col-span-2">
            <label for="almox-busca" class="block font-bold text-slate-700 mb-1">Material <span class="font-semibold text-slate-400">— digite o nome, o código ou passe o leitor de código de barras</span></label>
            <div id="almox-mat-slot">${htmlSlotMaterialSaida()}</div>
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Quantidade</label>
            <input id="almox-qtd" type="number" min="1" value="1" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-extrabold" />
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="font-bold text-slate-700">Setor de Destino</label>
              <button type="button" onclick="STATE.editandoSetoresAlmox=!STATE.editandoSetoresAlmox;renderApp()" class="text-[11px] font-extrabold text-[#8b0a31] hover:underline">
                ${STATE.editandoSetoresAlmox ? 'Fechar' : '+ Novo setor'}
              </button>
            </div>
            <select id="almox-setor" onchange="STATE.saidaAlmoxSetor=this.value" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white">
              ${STATE.setoresDestino.map(s => `<option value="${escapeHtml(s)}" ${STATE.saidaAlmoxSetor === s ? 'selected' : ''}>${escapeHtml(s)}</option>`).join('')}
            </select>
          </div>

          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="font-bold text-slate-700">Responsável / Solicitante (Nomes Salvos)</label>
              <button type="button" onclick="STATE.editandoPessoasAlmox=!STATE.editandoPessoasAlmox;renderApp()" class="text-[11px] font-extrabold text-[#8b0a31] hover:underline">
                ${STATE.editandoPessoasAlmox ? 'Fechar' : '+ Salvar novo nome'}
              </button>
            </div>
            <select onchange="STATE.saidaAlmoxPessoaId=this.value" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white">
              ${STATE.pessoasSalvas.map(p => `<option value="${p.id}" ${STATE.saidaAlmoxPessoaId === p.id ? 'selected' : ''}>${escapeHtml(p.nome)} (${escapeHtml(p.cargo)})</option>`).join('')}
            </select>
          </div>
        </div>

        ${STATE.editandoSetoresAlmox ? `
          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex gap-2">
            <input id="novo-setor-almox" type="text" placeholder="Nome do novo setor..." class="flex-1 rounded-xl border border-slate-300 px-3 py-1.5 bg-white font-semibold" />
            <button type="button" onclick="adicionarSetorDestino('novo-setor-almox')" class="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white font-extrabold">Salvar Setor</button>
          </div>
        ` : ''}

        ${STATE.editandoPessoasAlmox ? `
          <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input id="novo-nome-almox" type="text" placeholder="Nome completo..." class="rounded-xl border border-emerald-300 px-3 py-1.5 bg-white font-semibold" />
            <input id="novo-cargo-almox" type="text" placeholder="Cargo / Matrícula" class="rounded-xl border border-emerald-300 px-3 py-1.5 bg-white font-semibold" />
            <button type="button" onclick="adicionarPessoaSalva('novo-nome-almox','novo-cargo-almox','almox')" class="px-3.5 py-1.5 rounded-xl bg-emerald-700 text-white font-extrabold">💾 Salvar Nome</button>
          </div>
        ` : ''}

        <div>
          <label class="block font-bold text-slate-700 mb-1">Observação (Opcional)</label>
          <input id="almox-obs" type="text" placeholder="Ex.: Solicitação interna via chamado..." class="w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold" />
        </div>

        <button type="button" onclick="confirmarSaidaAlmoxarifado()" class="px-5 py-2.5 rounded-xl bg-[#8b0a31] hover:bg-[#6d0726] text-white font-extrabold shadow-sm">
          📤 Confirmar Saída &amp; Dar Baixa no Estoque
        </button>
      </div>

      <div class="card-panel p-5 space-y-3 text-xs">
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-sm font-extrabold text-slate-900">📋 Histórico Recente do Almoxarifado</h3>
          <button type="button" onclick="STATE.transacaoFiltroPeriodo='hoje';STATE.transacaoFiltroTipo='saida';switchTab('est_transacoes')" class="text-[11px] font-extrabold text-[#8b0a31] hover:underline">Ver Transações de Hoje →</button>
        </div>
        <div class="divide-y divide-slate-100">
          ${STATE.historicoSaidasAlmoxarifado.map(h => `
            <div class="py-3">
              <div class="flex justify-between">
                <strong class="text-slate-900">${h.qtd}x ${escapeHtml(h.material)}</strong>
                <span class="text-slate-400">${escapeHtml(h.dataHora)}</span>
              </div>
              <div class="text-slate-600">${escapeHtml(h.responsavel)}</div>
              <div class="text-[11px] text-slate-500">${escapeHtml(h.setor)}</div>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;
}

function renderTabEstTransacoes() {
  const basePeriodo = STATE.transacoes.filter(t => STATE.transacaoFiltroPeriodo === 'todos' || t.dataIso === DATA_HOJE_ISO);
  const entradasList = basePeriodo.filter(t => t.tipo === 'entrada');
  const saidasList = basePeriodo.filter(t => t.tipo === 'saida');
  const unEntradas = entradasList.reduce((acc, t) => acc + t.qtd, 0);
  const unSaidas = saidasList.reduce((acc, t) => acc + t.qtd, 0);
  const saldoLiquido = unEntradas - unSaidas;

  const q = STATE.transacaoQuery || '';
  const listaFiltrada = basePeriodo.filter(t => {
    if (STATE.transacaoFiltroTipo !== 'todos' && t.tipo !== STATE.transacaoFiltroTipo) return false;
    return casaBusca(q, t.materialNome, t.responsavel, t.setor, t.lote);
  });

  const matVerif = STATE.materiais.find(m => m.id === STATE.transacaoVerificadorMatId);
  const entradasMatHoje = matVerif ? STATE.transacoes.filter(t => t.tipo === 'entrada' && t.dataIso === DATA_HOJE_ISO && (t.materialId === matVerif.id || t.materialNome.toLowerCase() === matVerif.nome.toLowerCase())) : [];
  const entradasMatTodas = matVerif ? STATE.transacoes.filter(t => t.tipo === 'entrada' && (t.materialId === matVerif.id || t.materialNome.toLowerCase() === matVerif.nome.toLowerCase())) : [];

  return `
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-xl font-black text-slate-900">Transações</h2>
          <p class="text-xs text-slate-500">Histórico completo de entradas e saídas de materiais no estoque</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" onclick="abrirRelatorioSaidas(STATE.transacaoFiltroPeriodo)" class="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-[#8b0a31] text-xs font-extrabold">
            📄 Puxar Relatório de Saídas
          </button>
          <button type="button" onclick="abrirModalNovaEntrada()" class="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold">
            📦 Nova Entrada
          </button>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button type="button" onclick="STATE.transacaoFiltroTipo='todos';renderApp()" class="card-panel p-5 text-left hover:border-slate-300 transition ${STATE.transacaoFiltroTipo === 'todos' ? 'ring-2 ring-slate-900' : ''}">
          <div class="flex items-center justify-between text-xs font-bold text-slate-600">
            <span>Total de Transações</span>
            <span class="text-slate-400">📈</span>
          </div>
          <div class="mt-2 text-2xl font-black text-slate-900">${basePeriodo.length}</div>
          <div class="mt-1 text-[11px] text-slate-400">${STATE.transacaoFiltroPeriodo === 'hoje' ? `Movimentações de hoje (${DATA_HOJE_BR})` : 'Todas as transações registradas'}</div>
        </button>

        <button type="button" onclick="STATE.transacaoFiltroTipo='entrada';renderApp()" class="card-panel p-5 text-left hover:border-emerald-300 transition ${STATE.transacaoFiltroTipo === 'entrada' ? 'ring-2 ring-emerald-600' : ''}">
          <div class="flex items-center justify-between text-xs font-bold text-slate-600">
            <span>Entradas</span>
            <span class="w-5 h-5 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center text-[11px] font-black">↓</span>
          </div>
          <div class="mt-2 text-2xl font-black text-emerald-600">${entradasList.length}</div>
          <div class="mt-1 text-[11px] text-slate-400">${unEntradas} unidades adicionadas</div>
        </button>

        <button type="button" onclick="STATE.transacaoFiltroTipo='saida';renderApp()" class="card-panel p-5 text-left hover:border-rose-300 transition ${STATE.transacaoFiltroTipo === 'saida' ? 'ring-2 ring-rose-600' : ''}">
          <div class="flex items-center justify-between text-xs font-bold text-slate-600">
            <span>Saídas</span>
            <span class="w-5 h-5 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center text-[11px] font-black">↑</span>
          </div>
          <div class="mt-2 text-2xl font-black text-rose-600">${saidasList.length}</div>
          <div class="mt-1 text-[11px] text-slate-400">${unSaidas} unidades retiradas</div>
        </button>

        <div class="card-panel p-5">
          <div class="flex items-center justify-between text-xs font-bold text-slate-600">
            <span>Saldo</span>
            <span class="text-blue-600">📦</span>
          </div>
          <div class="mt-2 text-2xl font-black text-blue-600">${saldoLiquido >= 0 ? '+' : ''}${saldoLiquido}</div>
          <div class="mt-1 text-[11px] text-slate-400">Balanço líquido do período</div>
        </div>
      </div>

      <div class="card-panel p-4 space-y-3 text-xs">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="font-extrabold text-slate-800">🔎 Conferir se um material entrou no estoque</div>
          <div class="flex-1 min-w-[240px] max-w-md">${htmlBuscaVerificador()}</div>
        </div>
        ${matVerif ? (
          entradasMatHoje.length > 0 ? `
            <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 flex flex-wrap items-center justify-between gap-2">
              <div>
                ✅ <strong>Entrou hoje no estoque!</strong> Foram adicionadas <strong>+${entradasMatHoje.reduce((a, b) => a + b.qtd, 0)} ${escapeHtml(matVerif.unidade)}</strong> de <strong>${escapeHtml(matVerif.nome)}</strong> (Última: ${escapeHtml(entradasMatHoje[0].dataHoraExtenso)} · ${escapeHtml(entradasMatHoje[0].origem)}). Saldo atual: <strong>${getSaldoTotal(matVerif)}</strong>.
              </div>
            </div>
          ` : entradasMatTodas.length > 0 ? `
            <div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 flex flex-wrap items-center justify-between gap-2">
              <div>
                ℹ️ <strong>Não entrou hoje</strong>, mas possui <strong>${entradasMatTodas.length} entrada(s) anterior(es)</strong> (Última em ${escapeHtml(entradasMatTodas[0].dataHoraExtenso)} · +${entradasMatTodas[0].qtd} ${escapeHtml(matVerif.unidade)}).
              </div>
              <button type="button" onclick="STATE.transacaoFiltroPeriodo='todos';STATE.transacaoFiltroTipo='entrada';renderApp()" class="px-3 py-1 rounded-lg bg-amber-600 text-white font-extrabold">Ver Histórico Completo</button>
            </div>
          ` : `
            <div class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-950 flex flex-wrap items-center justify-between gap-2">
              <div>⚠️ Nenhuma entrada registrada para <strong>${escapeHtml(matVerif.nome)}</strong>.</div>
              <button type="button" onclick="abrirModalNovaEntrada('${matVerif.id}')" class="px-3 py-1 rounded-lg bg-emerald-600 text-white font-extrabold">📦 Registrar Entrada Agora</button>
            </div>
          `
        ) : ''}
      </div>

      <div class="card-panel p-5 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 class="text-base font-extrabold text-slate-900">Histórico de Transações</h3>
            <p class="text-xs text-slate-500">Lista das movimentações de entrada e saída realizadas no sistema</p>
          </div>
          <div class="flex flex-wrap gap-1.5 text-xs">
            <button type="button" onclick="STATE.transacaoFiltroPeriodo='hoje';renderApp()" class="px-3 py-1.5 rounded-lg font-extrabold ${STATE.transacaoFiltroPeriodo === 'hoje' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}">📅 Hoje (${DATA_HOJE_BR})</button>
            <button type="button" onclick="STATE.transacaoFiltroPeriodo='todos';renderApp()" class="px-3 py-1.5 rounded-lg font-extrabold ${STATE.transacaoFiltroPeriodo === 'todos' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}">🗂️ Todo Histórico</button>
            <button type="button" onclick="STATE.transacaoFiltroPeriodo='hoje';STATE.transacaoFiltroTipo='saida';renderApp()" class="px-3 py-1.5 rounded-lg font-extrabold bg-rose-50 border border-rose-200 text-rose-700">🔴 Ver Saídas de Hoje</button>
            <button type="button" onclick="STATE.transacaoFiltroTipo='entrada';renderApp()" class="px-3 py-1.5 rounded-lg font-extrabold bg-emerald-50 border border-emerald-200 text-emerald-800">🟢 Conferir Entradas</button>
          </div>
        </div>

        <div class="flex flex-wrap gap-2 text-xs">
          <input type="text" value="${escapeHtml(STATE.transacaoQuery)}" oninput="STATE.transacaoQuery=this.value;renderAppDebounce()" placeholder="Filtrar por material, lote, aluno/funcionário ou setor..." class="flex-1 min-w-[220px] rounded-xl border border-slate-300 px-3.5 py-2 font-semibold" />
          <select onchange="STATE.transacaoFiltroTipo=this.value;renderApp()" class="rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white">
            <option value="todos" ${STATE.transacaoFiltroTipo === 'todos' ? 'selected' : ''}>Todas (Entradas + Saídas)</option>
            <option value="saida" ${STATE.transacaoFiltroTipo === 'saida' ? 'selected' : ''}>Somente Saídas</option>
            <option value="entrada" ${STATE.transacaoFiltroTipo === 'entrada' ? 'selected' : ''}>Somente Entradas</option>
          </select>
        </div>

        <div class="space-y-3">
          ${listaFiltrada.length === 0 ? `<div class="p-8 text-center text-xs text-slate-500">Nenhuma transação encontrada para este filtro.</div>` : listaFiltrada.map(t => {
            const isEntrada = t.tipo === 'entrada';
            return `
              <div class="p-4 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition flex items-center justify-between gap-4">
                <div class="flex items-start gap-3.5 min-w-0">
                  <div class="w-10 h-10 rounded-full flex-shrink-0 flex items-center justify-center font-black text-sm ${isEntrada ? 'bg-emerald-50 text-emerald-600 border border-emerald-200' : 'bg-rose-50 text-rose-600 border border-rose-200'}">
                    ${isEntrada ? '↓' : '↑'}
                  </div>
                  <div class="min-w-0 space-y-0.5 text-xs">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="font-extrabold text-sm text-slate-900">${escapeHtml(t.materialNome)}</span>
                      ${isEntrada ? `<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">✅ Entrou no Estoque · ${escapeHtml(t.origem)}</span>` : ''}
                    </div>
                    <div class="text-slate-500">
                      Lote: <span class="font-mono font-semibold text-slate-700">${escapeHtml(t.lote)}</span> • ${escapeHtml(t.local)} • ${escapeHtml(t.operador)}
                    </div>
                    <div class="text-slate-500">
                      ${escapeHtml(t.dataHoraExtenso)} • ${isEntrada ? 'Fornecedor/Origem' : 'Solicitante'}: <strong class="text-slate-700">${escapeHtml(t.responsavel)}</strong> | Setor: <strong class="text-slate-700">${escapeHtml(t.setor)}</strong>
                    </div>
                  </div>
                </div>

                <div class="flex-shrink-0">
                  <span class="px-3 py-1 rounded-full text-xs font-black ${isEntrada ? 'bg-slate-900 text-white' : 'bg-rose-500 text-white'}">
                    ${isEntrada ? '+' : '-'}${t.qtd}
                  </span>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------- TELAS DESTE MÓDULO
Object.assign(TELAS, {
  est_inventario: renderTabEstInventario,   // vem do inventario.js
  est_saida: renderTabEstSaida,
  est_transacoes: renderTabEstTransacoes
});

// Primeiro setor/pessoa da lista já vêm escolhidos na Saída
function aoIniciarModulo() {
  if (!STATE.saidaAlmoxSetor && STATE.setoresDestino.length) STATE.saidaAlmoxSetor = STATE.setoresDestino[0];
  if (!STATE.saidaAlmoxPessoaId && STATE.pessoasSalvas.length) STATE.saidaAlmoxPessoaId = STATE.pessoasSalvas[0].id;
}
