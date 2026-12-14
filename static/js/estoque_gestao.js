/* =============================================================================
   ESTOQUE_GESTAO.JS — Gestão do estoque
   Visão Geral (números e gráficos), Validade (o que vence), Contagem (inventário
   físico com ajuste) e Sugestão de Compra (consumo médio → cotação).
   ============================================================================= */

// Saídas que NÃO são consumo (perdas e correções) ficam fora da média
const SETORES_NAO_CONSUMO = ['Ajuste de inventário', 'Descarte por validade', 'Exclusão de cadastro', 'Estorno'];

function isoMaisDias(n) {
  const d = new Date(DATA_HOJE_ISO + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function isoParaBR(iso) {
  const [a, m, d] = String(iso || '').split('-');
  return d ? `${d}/${m}/${a}` : '';
}

function transacoesDoMaterial(m) {
  return STATE.transacoes.filter(t => t.materialId ? t.materialId === m.id : t.materialNome === m.nome);
}

function ehConsumo(t) {
  return t.tipo === 'saida' && !SETORES_NAO_CONSUMO.includes(t.setor);
}

// Consumo médio por mês, olhando os últimos 90 dias
function consumoMensal(m) {
  const desde = isoMaisDias(-90);
  const total = transacoesDoMaterial(m).filter(t => ehConsumo(t) && t.dataIso >= desde).reduce((a, t) => a + (Number(t.qtd) || 0), 0);
  return total / 3;
}

function ultimaSaida(m) {
  const t = transacoesDoMaterial(m).filter(ehConsumo).sort((a, b) => String(b.dataIso).localeCompare(String(a.dataIso)))[0];
  return t ? t.dataIso : '';
}

function lotesComValidade() {
  const lista = [];
  STATE.materiais.forEach(m => (m.lotes || []).forEach((l, idx) => {
    if (!l.validade || !(Number(l.qtd) > 0)) return;
    lista.push({ m, l, idx, dias: diasEntre(DATA_HOJE_ISO, l.validade) });
  }));
  return lista.sort((a, b) => a.dias - b.dias);
}

function materiaisParados() {
  const desde = isoMaisDias(-90);
  return STATE.materiais.filter(m => getSaldoTotal(m) > 0 && (ultimaSaida(m) || '0000') < desde);
}

// =============================================================================
// VISÃO GERAL
// =============================================================================
function graficoBarrasDias() {
  const dias = [];
  for (let i = 29; i >= 0; i--) dias.push(isoMaisDias(-i));
  const porDia = Object.fromEntries(dias.map(d => [d, 0]));
  STATE.transacoes.forEach(t => { if (ehConsumo(t) && t.dataIso in porDia) porDia[t.dataIso] += Number(t.qtd) || 0; });
  const max = Math.max(1, ...Object.values(porDia));
  const total = Object.values(porDia).reduce((a, b) => a + b, 0);
  return { dias, porDia, max, total };
}

function renderTabEstVisaoGeral() {
  const valorTotal = STATE.materiais.reduce((acc, m) => acc + getSaldoTotal(m) * (Number(m.custoUnit) || 0), 0);
  const baixo = STATE.materiais.filter(m => getSaldoTotal(m) <= (Number(m.estoqueMinimo) || 0));
  const val = lotesComValidade();
  const vencidos = val.filter(x => x.dias < 0);
  const vence30 = val.filter(x => x.dias >= 0 && x.dias <= 30);
  const parados = materiaisParados();
  const movHoje = STATE.transacoes.filter(t => t.dataIso === DATA_HOJE_ISO).length;
  const g = graficoBarrasDias();

  // os que mais saem nos últimos 30 dias
  const desde30 = isoMaisDias(-30);
  const somaPorMat = {};
  STATE.transacoes.forEach(t => {
    if (!ehConsumo(t) || t.dataIso < desde30) return;
    const k = t.materialId || t.materialNome;
    somaPorMat[k] = (somaPorMat[k] || 0) + (Number(t.qtd) || 0);
  });
  const top = Object.entries(somaPorMat).map(([k, q]) => {
    const m = STATE.materiais.find(x => x.id === k) || STATE.materiais.find(x => x.nome === k);
    return { nome: m ? m.nome : k, unidade: m ? m.unidade : '', q };
  }).sort((a, b) => b.q - a.q).slice(0, 8);
  const maxTop = Math.max(1, ...top.map(t => t.q));

  // valor guardado por grupo
  const porGrupo = {};
  STATE.materiais.forEach(m => { porGrupo[m.grupo || 'Sem grupo'] = (porGrupo[m.grupo || 'Sem grupo'] || 0) + getSaldoTotal(m) * (Number(m.custoUnit) || 0); });
  const grupos = Object.entries(porGrupo).sort((a, b) => b[1] - a[1]);
  const maxGrupo = Math.max(1, ...grupos.map(x => x[1]));

  const tile = (rotulo, valor, detalhe, cor, acao) => `
    <button type="button" onclick="${acao}" class="card-panel p-4 text-left hover:border-slate-400 hover:shadow transition">
      <div class="text-[11px] font-bold text-slate-500">${rotulo}</div>
      <div class="mt-1 text-2xl font-black leading-none ${cor}">${valor}</div>
      <div class="mt-1.5 text-[11px] text-slate-500">${detalhe}</div>
    </button>`;

  // barra horizontal com valor no fim (uma cor só: série única, sem legenda)
  const barraH = (rotulo, valor, max, texto) => `
    <div class="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
      <div class="text-[11px] font-bold text-slate-700 truncate" title="${escapeHtml(rotulo)}">${escapeHtml(rotulo)}</div>
      <div class="text-[11px] font-black text-slate-900 text-right">${texto}</div>
      <div class="col-span-2 h-2.5 rounded bg-slate-100 overflow-hidden"><div class="h-full rounded-r bg-[#8b0a31] group-hover:bg-[#530419] transition-colors" style="width:${Math.max(1.5, valor / max * 100).toFixed(1)}%"></div></div>
    </div>`;

  return `
    <div class="space-y-5 text-xs">
      <div class="grid grid-cols-2 lg:grid-cols-5 gap-3">
        ${tile('Valor guardado', formatBRL(valorTotal), `${STATE.materiais.length} materiais cadastrados`, 'text-slate-900', `switchTab('est_inventario')`)}
        ${tile('Abaixo do mínimo', baixo.length, baixo.length ? 'Ver sugestão de compra →' : 'Tudo acima do mínimo', baixo.length ? 'text-rose-700' : 'text-emerald-700', `switchTab('est_compras')`)}
        ${tile('Validade', vencidos.length + vence30.length, vencidos.length ? `<strong class="text-rose-700">${vencidos.length} lote(s) vencido(s)</strong> · ${vence30.length} em 30 dias` : `${vence30.length} lote(s) vencem em 30 dias`, vencidos.length ? 'text-rose-700' : vence30.length ? 'text-amber-700' : 'text-emerald-700', `STATE.valFiltro='${vencidos.length ? 'vencidos' : '30'}';switchTab('est_validade')`)}
        ${tile('Parados há 90+ dias', parados.length, parados.length ? 'Tem saldo e não sai há 3 meses' : 'Nenhum parado', parados.length ? 'text-amber-700' : 'text-slate-900', `document.getElementById('vg-parados').scrollIntoView({behavior:'smooth'})`)}
        ${tile('Movimentações hoje', movHoje, 'Entradas e saídas de hoje', 'text-[#8b0a31]', `STATE.transacaoFiltroPeriodo='hoje';STATE.transacaoFiltroTipo='todos';switchTab('est_transacoes')`)}
      </div>

      <div class="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div class="xl:col-span-2 card-panel p-5 space-y-3">
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h2 class="text-sm font-extrabold text-slate-900">Unidades que saíram por dia — últimos 30 dias</h2>
            <span class="text-[11px] text-slate-500">Total: <strong class="text-slate-900">${g.total}</strong> · sem ajustes e descartes</span>
          </div>
          <div class="relative h-44 flex items-end gap-[2px] border-b border-slate-200" role="img" aria-label="Gráfico de saídas por dia nos últimos 30 dias; total ${g.total} unidades">
            ${[0.5, 1].map(f => `<div class="absolute left-0 right-0 border-t border-dashed border-slate-100" style="bottom:${f * 100}%"><span class="absolute -top-2 right-0 text-[9px] text-slate-400 bg-white pl-1">${Math.round(g.max * f)}</span></div>`).join('')}
            ${g.dias.map(d => {
              const v = g.porDia[d];
              const hoje = d === DATA_HOJE_ISO;
              return `<div class="group relative flex-1 h-full flex items-end">
                <div class="w-full rounded-t ${v ? (hoje ? 'bg-[#530419]' : 'bg-[#8b0a31]') : 'bg-slate-100'} group-hover:bg-[#530419] transition-colors" style="height:${v ? Math.max(2, v / g.max * 100) : 1.5}%"></div>
                <div class="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover:block z-10 whitespace-nowrap px-2 py-1 rounded-md bg-slate-900 text-white text-[10px] font-bold shadow">${isoParaBR(d).slice(0, 5)} · ${v} un.</div>
              </div>`;
            }).join('')}
          </div>
          <div class="flex justify-between text-[10px] text-slate-400"><span>${isoParaBR(g.dias[0]).slice(0, 5)}</span><span>${isoParaBR(g.dias[15]).slice(0, 5)}</span><span>hoje</span></div>
          <details class="text-[11px]">
            <summary class="cursor-pointer text-slate-500 hover:text-slate-800 font-bold">Ver em tabela</summary>
            <div class="mt-2 grid grid-cols-3 sm:grid-cols-6 gap-1">${g.dias.filter(d => g.porDia[d]).map(d => `<div class="px-2 py-1 rounded bg-slate-50"><span class="text-slate-500">${isoParaBR(d).slice(0, 5)}</span> <strong>${g.porDia[d]}</strong></div>`).join('') || '<span class="text-slate-500">Nenhuma saída no período.</span>'}</div>
          </details>
        </div>

        <div class="card-panel p-5 space-y-3">
          <h2 class="text-sm font-extrabold text-slate-900">Valor guardado por grupo</h2>
          <div class="space-y-2.5">
            ${grupos.map(([nome, v]) => barraH(nome, v, maxGrupo, formatBRL(v))).join('') || '<div class="text-slate-500">Sem materiais.</div>'}
          </div>
        </div>
      </div>

      <div class="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div class="card-panel p-5 space-y-3">
          <h2 class="text-sm font-extrabold text-slate-900">O que mais sai — últimos 30 dias</h2>
          <div class="space-y-2.5">
            ${top.map(t => barraH(t.nome, t.q, maxTop, `${t.q} ${escapeHtml(t.unidade)}`)).join('') || '<div class="py-4 text-center text-slate-500">Nenhuma saída nos últimos 30 dias.</div>'}
          </div>
        </div>

        <div class="card-panel p-5 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-sm font-extrabold text-slate-900">Abaixo do mínimo <span class="ml-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px]">${baixo.length}</span></h2>
            ${baixo.length ? `<button type="button" onclick="switchTab('est_compras')" class="text-[11px] font-extrabold text-[#8b0a31] hover:underline">Sugestão de compra →</button>` : ''}
          </div>
          <div class="divide-y divide-slate-100 max-h-72 overflow-y-auto">
            ${baixo.map(m => `
              <div class="py-2 flex items-center justify-between gap-2">
                <div class="min-w-0"><div class="font-extrabold text-slate-900 truncate">${escapeHtml(m.nome)}</div><div class="text-[11px] text-slate-500">${getSaldoTotal(m)} de mín. ${m.estoqueMinimo} ${escapeHtml(m.unidade)}</div></div>
                <button type="button" onclick="abrirModalNovaEntrada('${m.id}')" class="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-extrabold whitespace-nowrap">+ Entrada</button>
              </div>`).join('') || '<div class="py-4 text-center text-emerald-700 font-bold">✅ Todos acima do mínimo.</div>'}
          </div>
        </div>

        <div id="vg-parados" class="card-panel p-5 space-y-3">
          <h2 class="text-sm font-extrabold text-slate-900">Parados há 90+ dias <span class="ml-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px]">${parados.length}</span></h2>
          <div class="divide-y divide-slate-100 max-h-72 overflow-y-auto">
            ${parados.map(m => {
              const u = ultimaSaida(m);
              return `<div class="py-2"><div class="font-extrabold text-slate-900 truncate">${escapeHtml(m.nome)}</div><div class="text-[11px] text-slate-500">${getSaldoTotal(m)} ${escapeHtml(m.unidade)} guardados · ${formatBRL(getSaldoTotal(m) * m.custoUnit)} · ${u ? 'última saída ' + isoParaBR(u) : 'nunca saiu'}</div></div>`;
            }).join('') || '<div class="py-4 text-center text-slate-500">Nenhum material parado.</div>'}
          </div>
        </div>
      </div>
    </div>
  `;
}

// =============================================================================
// VALIDADE
// =============================================================================
function renderTabEstValidade() {
  const filtro = STATE.valFiltro || '60';
  const todos = lotesComValidade();
  const conta = {
    vencidos: todos.filter(x => x.dias < 0).length,
    30: todos.filter(x => x.dias >= 0 && x.dias <= 30).length,
    60: todos.filter(x => x.dias >= 0 && x.dias <= 60).length,
    90: todos.filter(x => x.dias >= 0 && x.dias <= 90).length,
    todos: todos.length
  };
  const lista = todos.filter(x => filtro === 'todos' ? true : filtro === 'vencidos' ? x.dias < 0 : x.dias <= Number(filtro));
  const valor = lista.reduce((a, x) => a + x.l.qtd * (Number(x.m.custoUnit) || 0), 0);
  const chip = (k, rot) => `<button type="button" onclick="STATE.valFiltro='${k}';renderApp()" class="px-3 py-1.5 rounded-full border font-extrabold transition ${filtro === k ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-200 text-slate-600 hover:border-slate-400'}">${rot} <span class="ml-1 px-1.5 rounded-full ${filtro === k ? 'bg-white/20' : 'bg-slate-100'}">${conta[k]}</span></button>`;
  const situacao = d => d < 0
    ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-black">⛔ Vencido há ${-d} dia${d === -1 ? '' : 's'}</span>`
    : d <= 30
      ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-black">⚠️ ${d === 0 ? 'Vence hoje' : `Vence em ${d} dia${d === 1 ? '' : 's'}`}</span>`
      : `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold">🕒 Vence em ${d} dias</span>`;
  return `
    <div class="space-y-4 text-xs">
      <div class="card-panel p-5 space-y-3">
        <div class="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 class="text-base font-extrabold text-slate-900">Aviso de validade</h2>
            <p class="text-slate-500">Lotes que já venceram ou estão perto de vencer. Use primeiro o que vence antes — ou dê baixa no que venceu.</p>
          </div>
          <div class="text-right"><div class="text-[11px] text-slate-500">Valor nesta lista</div><div class="text-xl font-black ${filtro === 'vencidos' && valor ? 'text-rose-700' : 'text-slate-900'}">${formatBRL(valor)}</div></div>
        </div>
        <div class="flex flex-wrap gap-1.5">${chip('vencidos', 'Vencidos')}${chip('30', 'Até 30 dias')}${chip('60', 'Até 60 dias')}${chip('90', 'Até 90 dias')}${chip('todos', 'Todos com validade')}</div>
      </div>
      <div class="card-panel overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead><tr class="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
            <th class="py-3 px-4">Material</th><th class="py-3 px-4">Lote</th><th class="py-3 px-4">Validade</th><th class="py-3 px-4">Situação</th><th class="py-3 px-4 text-right">Qtd.</th><th class="py-3 px-4 text-right">Valor</th><th class="py-3 px-4 text-right"></th>
          </tr></thead>
          <tbody class="divide-y divide-slate-100">
            ${lista.map(x => `
              <tr class="hover:bg-slate-50">
                <td class="py-2.5 px-4"><div class="font-extrabold text-slate-900">${escapeHtml(x.m.nome)}</div><div class="text-[11px] text-slate-500">${escapeHtml(x.m.codigo)} · ${escapeHtml(x.m.prateleira || '')}</div></td>
                <td class="py-2.5 px-4 font-mono">${escapeHtml(x.l.lote)}</td>
                <td class="py-2.5 px-4 font-bold">${isoParaBR(x.l.validade)}</td>
                <td class="py-2.5 px-4">${situacao(x.dias)}</td>
                <td class="py-2.5 px-4 text-right font-black">${x.l.qtd} ${escapeHtml(x.m.unidade)}</td>
                <td class="py-2.5 px-4 text-right">${formatBRL(x.l.qtd * (Number(x.m.custoUnit) || 0))}</td>
                <td class="py-2.5 px-4 text-right"><button type="button" onclick="abrirModal('descarte_lote', { matId: '${x.m.id}', lote: decodeURIComponent('${encodeURIComponent(x.l.lote)}'), validade: '${x.l.validade}' })" class="px-2.5 py-1 rounded-lg ${x.dias < 0 ? 'bg-rose-600 text-white' : 'bg-white border border-slate-300 text-slate-700'} font-extrabold whitespace-nowrap">Dar baixa</button></td>
              </tr>`).join('') || `<tr><td colspan="7" class="py-10 text-center text-slate-500">${filtro === 'vencidos' ? '✅ Nenhum lote vencido.' : 'Nada vence neste período.'}</td></tr>`}
          </tbody>
        </table>
      </div>
      <div class="text-[11px] text-slate-500">Lotes sem data de validade não aparecem aqui. Para colocar a validade, use <strong>Editar</strong> no Inventário.</div>
    </div>
  `;
}

function confirmarDescarteLote() {
  const d = STATE.modalDados;
  const m = STATE.materiais.find(x => x.id === d.matId);
  const l = m && m.lotes.find(x => x.lote === d.lote && (x.validade || '') === (d.validade || ''));
  if (!l) { fecharModal(); return; }
  const qtd = Math.floor(Number(document.getElementById('dl-qtd').value) || 0);
  const motivo = document.getElementById('dl-motivo').value;
  if (qtd <= 0 || qtd > l.qtd) { showToast(`Quantidade entre 1 e ${l.qtd}.`, 'erro'); return; }
  l.qtd -= qtd;
  m.lotes = m.lotes.filter(x => Number(x.qtd) > 0);
  registrarTransacao({ tipo: 'saida', materialId: m.id, materialNome: m.nome, qtd, custoUnit: m.custoUnit, lote: l.lote,
    lotesUsados: [{ lote: l.lote, validade: l.validade || '', qtd }], local: m.prateleira,
    setor: 'Descarte por validade', origem: `Baixa: ${motivo}` });
  fecharModal();
  renderApp();
  showToast(`Baixa de ${qtd} ${m.unidade} de "${m.nome}" (lote ${l.lote}) registrada.`, 'info');
}

MODAIS['descarte_lote'] = function () {
  const d = STATE.modalDados || {};
  const m = STATE.materiais.find(x => x.id === d.matId);
  const l = m && m.lotes.find(x => x.lote === d.lote && (x.validade || '') === (d.validade || ''));
  if (!l) return '';
  const vencido = l.validade && l.validade < DATA_HOJE_ISO;
  return `
    <div class="bg-white rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-3 border border-slate-200 text-xs">
      <h3 class="text-base font-black text-slate-900">Dar baixa no lote</h3>
      <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">
        <div class="font-extrabold text-slate-900">${escapeHtml(m.nome)}</div>
        <div class="text-slate-500">Lote <span class="font-mono">${escapeHtml(l.lote)}</span> · validade ${isoParaBR(l.validade)} · ${l.qtd} ${escapeHtml(m.unidade)}</div>
      </div>
      <div class="grid grid-cols-2 gap-2">
        <div><label for="dl-qtd" class="block font-bold mb-1">Quantidade</label><input id="dl-qtd" type="number" min="1" max="${l.qtd}" value="${l.qtd}" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
        <div><label for="dl-motivo" class="block font-bold mb-1">Motivo</label>
          <select id="dl-motivo" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white">
            <option ${vencido ? 'selected' : ''}>Vencido</option><option>Danificado</option><option>Contaminado</option><option ${vencido ? '' : 'selected'}>Outro</option>
          </select></div>
      </div>
      <div class="flex justify-end gap-2 pt-1">
        <button type="button" onclick="fecharModal()" class="px-4 py-2.5 rounded-xl bg-slate-100 font-bold">Cancelar</button>
        <button type="button" onclick="confirmarDescarteLote()" class="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black">Dar baixa</button>
      </div>
    </div>
  `;
};

// =============================================================================
// CONTAGEM DO ESTOQUE (inventário físico)
// A contagem em andamento fica guardada neste computador até aplicar ou limpar.
// =============================================================================
function contagemAtual() {
  if (!STATE.contagemValores) {
    try { STATE.contagemValores = JSON.parse(localStorage.getItem('fpp_contagem') || '{}') || {}; }
    catch (e) { STATE.contagemValores = {}; }
  }
  return STATE.contagemValores;
}

function guardarContagem() {
  try { localStorage.setItem('fpp_contagem', JSON.stringify(STATE.contagemValores || {})); } catch (e) { /* sem espaço: fica só na memória */ }
}

function difContagem(m) {
  const v = contagemAtual()[m.id];
  if (v === undefined || v === '') return null;
  return Number(v) - getSaldoTotal(m);
}

function htmlDif(d, unidade) {
  if (d === null) return '<span class="text-slate-300">—</span>';
  if (d === 0) return '<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-black">✓ Bateu</span>';
  return `<span class="px-2 py-0.5 rounded-full font-black ${d > 0 ? 'bg-sky-100 text-sky-800' : 'bg-rose-100 text-rose-800'}">${d > 0 ? 'Sobrou +' : 'Faltou '}${d} ${escapeHtml(unidade)}</span>`;
}

function digitarContagem(id, valor) {
  const c = contagemAtual();
  if (valor === '' || valor === null) delete c[id];
  else c[id] = Math.max(0, Math.floor(Number(valor) || 0));
  guardarContagem();
  const m = STATE.materiais.find(x => x.id === id);
  const cel = document.getElementById('cont-dif-' + id);
  if (m && cel) cel.innerHTML = htmlDif(difContagem(m), m.unidade);
  const res = document.getElementById('cont-resumo');
  if (res) res.innerHTML = resumoContagemHtml();
}

function materiaisDaContagem() {
  const q = STATE.contagemBusca || '';
  const local = STATE.contagemLocal || '';
  return STATE.materiais.filter(m => {
    if (local && !(m.prateleira || '').startsWith(local)) return false;
    return casaBusca(q, m.nome, m.codigo, m.prateleira);
  }).sort((a, b) => String(a.prateleira || '').localeCompare(String(b.prateleira || ''), 'pt-BR', { numeric: true }) || a.nome.localeCompare(b.nome));
}

function resumoContagemHtml() {
  const contados = STATE.materiais.filter(m => difContagem(m) !== null);
  const dif = contados.filter(m => difContagem(m) !== 0);
  return `
    <div class="flex flex-wrap items-center gap-3">
      <span class="font-extrabold text-slate-800">${contados.length} contado${contados.length === 1 ? '' : 's'}</span>
      <span class="px-2.5 py-1 rounded-full ${dif.length ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-600'} font-extrabold">${dif.length} com diferença</span>
    </div>
    <div class="flex gap-2">
      <button type="button" onclick="limparContagem()" class="px-3.5 py-2 rounded-xl bg-white border border-slate-300 font-bold" ${contados.length ? '' : 'disabled'}>Limpar</button>
      <button type="button" onclick="abrirModal('aplicar_contagem')" ${dif.length ? '' : 'disabled'} class="px-5 py-2 rounded-xl font-black ${dif.length ? 'bg-[#8b0a31] hover:bg-[#6d0826] text-white' : 'bg-slate-200 text-slate-400 cursor-not-allowed'}">Aplicar ${dif.length || ''} ajuste${dif.length === 1 ? '' : 's'}</button>
    </div>`;
}

function limparContagem() {
  STATE.contagemValores = {};
  guardarContagem();
  renderApp();
}

function filtrarContagem(val) {
  STATE.contagemBusca = val;
  const t = document.getElementById('cont-linhas');
  if (t) t.innerHTML = linhasContagemHtml();
}

function linhasContagemHtml() {
  const c = contagemAtual();
  return materiaisDaContagem().map(m => `
    <tr class="hover:bg-slate-50">
      <td class="py-2 px-4"><div class="font-extrabold text-slate-900">${escapeHtml(m.nome)}</div><div class="text-[11px] text-slate-500"><span class="font-mono">${escapeHtml(m.codigo)}</span> · ${escapeHtml(m.prateleira || 'sem local')}</div></td>
      <td class="py-2 px-4 text-right font-black text-slate-700">${getSaldoTotal(m)} <span class="font-normal text-slate-400">${escapeHtml(m.unidade)}</span></td>
      <td class="py-2 px-4"><input type="number" min="0" inputmode="numeric" value="${c[m.id] ?? ''}" placeholder="—" aria-label="Quantidade contada de ${escapeHtml(m.nome)}" oninput="digitarContagem('${m.id}', this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault();const r=this.closest('tr').nextElementSibling;const i=r&&r.querySelector('input');if(i)i.focus()}" class="w-24 rounded-lg border-2 border-slate-300 focus:border-[#8b0a31] outline-none px-2.5 py-1.5 font-black text-center" /></td>
      <td class="py-2 px-4" id="cont-dif-${m.id}">${htmlDif(difContagem(m), m.unidade)}</td>
    </tr>`).join('') || '<tr><td colspan="4" class="py-8 text-center text-slate-500">Nenhum material com esse filtro.</td></tr>';
}

function renderTabEstContagem() {
  contagemAtual();
  // locais principais (primeiro pedaço do caminho) para contar armário por armário
  const raizes = [...new Set(STATE.materiais.map(m => String(m.prateleira || '').split(' › ')[0]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
  return `
    <div class="space-y-4 text-xs">
      <div class="card-panel p-5 space-y-3">
        <div>
          <h2 class="text-base font-extrabold text-slate-900">Contagem do estoque</h2>
          <p class="text-slate-500">1) Escolha o armário · 2) conte e digite a quantidade de cada material (Enter vai para o próximo) · 3) confira as diferenças e clique em <strong>Aplicar ajustes</strong>. O que você digitar fica guardado neste computador até aplicar.</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <select onchange="STATE.contagemLocal=this.value;renderApp()" aria-label="Local" class="rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white">
            <option value="">Todos os locais</option>
            ${raizes.map(r => `<option value="${escapeHtml(r)}" ${STATE.contagemLocal === r ? 'selected' : ''}>${escapeHtml(r)}</option>`).join('')}
          </select>
          <input type="text" value="${escapeHtml(STATE.contagemBusca || '')}" oninput="filtrarContagem(this.value)" placeholder="🔎 Buscar material..." class="flex-1 min-w-[200px] rounded-xl border border-slate-300 px-3 py-2 font-semibold" />
        </div>
      </div>
      <div class="card-panel overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead><tr class="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
            <th class="py-3 px-4">Material</th><th class="py-3 px-4 text-right">No sistema</th><th class="py-3 px-4">Contado</th><th class="py-3 px-4">Diferença</th>
          </tr></thead>
          <tbody id="cont-linhas" class="divide-y divide-slate-100">${linhasContagemHtml()}</tbody>
        </table>
      </div>
      <div id="cont-resumo" class="sticky bottom-3 card-panel px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-lg border-slate-300">${resumoContagemHtml()}</div>
    </div>
  `;
}

function aplicarContagem() {
  const ajustes = STATE.materiais.map(m => ({ m, d: difContagem(m) })).filter(x => x.d !== null && x.d !== 0);
  ajustes.forEach(({ m, d }) => {
    if (d < 0) {
      const res = baixarEstoqueFEFO(m, -d);
      if (!res.ok) return;
      registrarTransacao({ tipo: 'saida', materialId: m.id, materialNome: m.nome, qtd: -d, custoUnit: m.custoUnit, lote: res.loteUsado,
        lotesUsados: res.lotesUsados, local: m.prateleira, setor: 'Ajuste de inventário', origem: 'Contagem do estoque (faltou)' });
    } else {
      // sobra entra no lote que vence por último (ou num lote de ajuste)
      ordenarLotesFEFO(m);
      const ult = m.lotes[m.lotes.length - 1];
      const lote = ult ? ult.lote : `AJ-${DATA_HOJE_ISO}`;
      adicionarLoteEstoque(m, lote, ult ? ult.validade : '', d);
      registrarTransacao({ tipo: 'entrada', materialId: m.id, materialNome: m.nome, qtd: d, custoUnit: m.custoUnit, lote,
        local: m.prateleira, setor: 'Ajuste de inventário', origem: 'Contagem do estoque (sobrou)' });
    }
  });
  const contados = Object.keys(contagemAtual());
  STATE.materiais.forEach(m => { if (contados.includes(m.id)) m.ultimaContagem = { data: `${DATA_HOJE_BR} ${getHoraAtual()}`, quem: STATE.operadorAtual }; });
  STATE.contagemValores = {};
  guardarContagem();
  fecharModal();
  renderApp();
  showToast(`${ajustes.length} ajuste(s) aplicado(s). Ficaram registrados nas Transações.`);
}

MODAIS['aplicar_contagem'] = function () {
  const ajustes = STATE.materiais.map(m => ({ m, d: difContagem(m) })).filter(x => x.d !== null && x.d !== 0);
  const valor = ajustes.reduce((a, x) => a + x.d * (Number(x.m.custoUnit) || 0), 0);
  return `
    <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200 text-xs">
      <div class="p-5 space-y-1">
        <h3 class="text-base font-black text-slate-900">Aplicar ${ajustes.length} ajuste${ajustes.length === 1 ? '' : 's'}?</h3>
        <p class="text-slate-500">O saldo do sistema passa a ser o que foi contado. Cada ajuste fica registrado nas Transações com o seu nome.</p>
      </div>
      <div class="px-5 overflow-y-auto">
        <div class="rounded-xl border border-slate-200 divide-y divide-slate-100">
          ${ajustes.map(x => `<div class="px-3 py-2 flex items-center justify-between gap-2"><span class="font-bold text-slate-800 truncate">${escapeHtml(x.m.nome)}</span><span class="whitespace-nowrap text-slate-500">${getSaldoTotal(x.m)} → <strong class="text-slate-900">${getSaldoTotal(x.m) + x.d}</strong> ${htmlDif(x.d, x.m.unidade)}</span></div>`).join('')}
        </div>
      </div>
      <div class="p-5 flex flex-wrap items-center justify-between gap-2">
        <span class="text-slate-500">Diferença em valor: <strong class="${valor < 0 ? 'text-rose-700' : 'text-slate-900'}">${formatBRL(valor)}</strong></span>
        <div class="flex gap-2">
          <button type="button" onclick="fecharModal()" class="px-4 py-2.5 rounded-xl bg-slate-100 font-bold">Voltar</button>
          <button type="button" onclick="aplicarContagem()" class="px-5 py-2.5 rounded-xl bg-[#8b0a31] hover:bg-[#6d0826] text-white font-black">Aplicar ajustes</button>
        </div>
      </div>
    </div>
  `;
};

// =============================================================================
// SUGESTÃO DE COMPRA
// =============================================================================
function sugestoesCompra() {
  const meses = Number(STATE.sugMeses) || 2;
  return STATE.materiais.map(m => {
    const saldo = getSaldoTotal(m);
    const min = Number(m.estoqueMinimo) || 0;
    const mes = consumoMensal(m);
    const diasAteAcabar = mes > 0 ? Math.floor(saldo / (mes / 30)) : null;
    const alvo = mes > 0 ? Math.ceil(mes * meses + min) : min * 2;
    const sugerido = Math.max(0, alvo - saldo);
    return { m, saldo, min, mes, diasAteAcabar, sugerido };
  }).filter(x => x.sugerido > 0 && (x.saldo <= x.min || (x.diasAteAcabar !== null && x.diasAteAcabar <= meses * 30)))
    .sort((a, b) => (a.diasAteAcabar ?? (a.saldo <= a.min ? -1 : 9999)) - (b.diasAteAcabar ?? (b.saldo <= b.min ? -1 : 9999)));
}

function qtdSugerida(x) {
  const s = (STATE.sugQtd || {})[x.m.id];
  return s === undefined ? x.sugerido : s;
}

function resumoSugestao() {
  const sel = STATE.sugSel || {};
  const lista = sugestoesCompra().filter(x => sel[x.m.id] !== false);
  const total = lista.reduce((a, x) => a + qtdSugerida(x) * (Number(x.m.custoUnit) || 0), 0);
  return {
    html: `<span class="text-slate-500">${lista.length} ite${lista.length === 1 ? 'm' : 'ns'} · estimado</span> <strong class="text-lg text-slate-900">${formatBRL(total)}</strong>`,
    botao: `Criar cotação com ${lista.length} ite${lista.length === 1 ? 'm' : 'ns'}`
  };
}

function atualizarTotalSugestao() {
  const r = resumoSugestao();
  const el = document.getElementById('sug-total');
  if (el) el.innerHTML = r.html;
  const bt = document.getElementById('sug-criar');
  if (bt) bt.textContent = r.botao;
}

function renderTabEstCompras() {
  const meses = Number(STATE.sugMeses) || 2;
  const lista = sugestoesCompra();
  const sel = STATE.sugSel || (STATE.sugSel = {});
  const quando = x => x.diasAteAcabar === null
    ? (x.saldo <= 0 ? '<span class="font-black text-rose-700">Acabou</span>' : '<span class="text-slate-400">sem saída recente</span>')
    : x.diasAteAcabar <= 7 ? `<span class="font-black text-rose-700">${x.diasAteAcabar <= 0 ? 'Acabou' : `~${x.diasAteAcabar} dias`}</span>`
      : `<span class="font-bold ${x.diasAteAcabar <= 30 ? 'text-amber-700' : 'text-slate-700'}">~${x.diasAteAcabar} dias</span>`;
  return `
    <div class="space-y-4 text-xs">
      <div class="card-panel p-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 class="text-base font-extrabold text-slate-900">Sugestão de compra</h2>
          <p class="text-slate-500">O sistema olha quanto cada material gastou nos últimos 90 dias e sugere quanto comprar para durar o tempo escolhido, mais o estoque mínimo.</p>
        </div>
        <label class="flex items-center gap-2 font-bold text-slate-700">Comprar para
          <select onchange="STATE.sugMeses=Number(this.value);STATE.sugQtd={};renderApp()" class="rounded-xl border border-slate-300 px-3 py-2 font-black bg-white">
            ${[1, 2, 3, 6].map(n => `<option value="${n}" ${meses === n ? 'selected' : ''}>${n} ${n === 1 ? 'mês' : 'meses'}</option>`).join('')}
          </select>
        </label>
      </div>
      <div class="card-panel overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead><tr class="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
            <th class="py-3 pl-4 w-8"></th><th class="py-3 px-3">Material</th><th class="py-3 px-3 text-right">Saldo / mín.</th><th class="py-3 px-3 text-right">Gasta por mês</th><th class="py-3 px-3">Acaba em</th><th class="py-3 px-3">Comprar</th><th class="py-3 px-4 text-right">Estimado</th>
          </tr></thead>
          <tbody class="divide-y divide-slate-100">
            ${lista.map(x => `
              <tr class="hover:bg-slate-50 ${sel[x.m.id] === false ? 'opacity-50' : ''}">
                <td class="py-2.5 pl-4"><input type="checkbox" ${sel[x.m.id] === false ? '' : 'checked'} aria-label="Incluir ${escapeHtml(x.m.nome)}" onchange="STATE.sugSel['${x.m.id}']=this.checked;this.closest('tr').classList.toggle('opacity-50',!this.checked);atualizarTotalSugestao()" class="w-4 h-4 accent-[#8b0a31]" /></td>
                <td class="py-2.5 px-3"><div class="font-extrabold text-slate-900">${escapeHtml(x.m.nome)}</div><div class="text-[11px] text-slate-500">${escapeHtml(x.m.codigo)} · ${formatBRL(x.m.custoUnit)}/${escapeHtml(x.m.unidade)}</div></td>
                <td class="py-2.5 px-3 text-right"><span class="font-black ${x.saldo <= x.min ? 'text-rose-700' : 'text-slate-900'}">${x.saldo}</span> <span class="text-slate-400">/ ${x.min}</span></td>
                <td class="py-2.5 px-3 text-right font-bold">${x.mes ? (Math.round(x.mes * 10) / 10).toLocaleString('pt-BR') : '—'}</td>
                <td class="py-2.5 px-3">${quando(x)}</td>
                <td class="py-2.5 px-3"><input type="number" min="1" value="${qtdSugerida(x)}" aria-label="Quantidade a comprar" oninput="STATE.sugQtd=STATE.sugQtd||{};STATE.sugQtd['${x.m.id}']=Math.max(1,Math.floor(Number(this.value)||1));atualizarTotalSugestao()" class="w-20 rounded-lg border border-slate-300 px-2 py-1 font-black text-center" /> <span class="text-slate-500">${escapeHtml(x.m.unidade)}</span></td>
                <td class="py-2.5 px-4 text-right font-bold">${formatBRL(qtdSugerida(x) * (Number(x.m.custoUnit) || 0))}</td>
              </tr>`).join('') || '<tr><td colspan="7" class="py-10 text-center text-emerald-700 font-bold">✅ Nada para comprar agora: tudo acima do mínimo e com estoque para o período.</td></tr>'}
          </tbody>
        </table>
      </div>
      ${lista.length ? `
        <div class="sticky bottom-3 card-panel px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-lg border-slate-300">
          <div id="sug-total">${resumoSugestao().html}</div>
          <button type="button" id="sug-criar" onclick="criarCotacaoDaSugestao()" class="px-5 py-2.5 rounded-xl bg-[#8b0a31] hover:bg-[#6d0826] text-white font-black">${resumoSugestao().botao}</button>
        </div>` : ''}
    </div>
  `;
}

function criarCotacaoDaSugestao() {
  const sel = STATE.sugSel || {};
  const lista = sugestoesCompra().filter(x => sel[x.m.id] !== false);
  if (!lista.length) { showToast('Marque pelo menos um material.', 'erro'); return; }
  const fornecedores = STATE.fornecedores.map(f => f.nome).filter(Boolean).slice(0, 3);
  while (fornecedores.length < 3) fornecedores.push(`Fornecedor ${fornecedores.length + 1}`);
  const id = proximoNumero(`COT-${ANO_ATUAL}-`, 3, STATE.cotacoes.map(x => x.id));
  STATE.cotacoes.unshift({
    id,
    titulo: `Reposição de estoque — ${DATA_HOJE_BR}`,
    status: 'pendente',
    fornecedores,
    itens: lista.map(x => ({ matId: x.m.id, nome: x.m.nome, qtd: qtdSugerida(x), precos: Object.fromEntries(fornecedores.map(f => [f, 0])), ganhador: '' }))
  });
  STATE.sugQtd = {};
  STATE.sugSel = {};
  renderApp();
  showToast(`Cotação ${id} criada com ${lista.length} itens. Abrindo em Cotações Pendentes...`);
  // vai direto para a cotação aberta, já selecionada
  const modCot = moduloDaAba('fin_cot_pendentes');
  if (modCot === STATE.moduloAtivo) { STATE.cotacaoSelecionadaId = id; switchTab('fin_cot_pendentes'); }
  else irParaPagina(modCot, { aba: 'fin_cot_pendentes', cot: id });
}

Object.assign(TELAS, {
  est_painel: renderTabEstVisaoGeral,
  est_validade: renderTabEstValidade,
  est_contagem: renderTabEstContagem,
  est_compras: renderTabEstCompras
});
