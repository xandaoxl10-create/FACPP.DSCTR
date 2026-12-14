/* =============================================================================
   MATERIAIS.JS — Ações em um material já cadastrado
   Editar, excluir, mover entre locais (com histórico) e imprimir etiquetas.
   Usado pelo Inventário (Central e Almoxarifado).
   ============================================================================= */

// ---------------------------------------------------------------- EDITAR
function abrirEditarMaterial(id) {
  const m = STATE.materiais.find(x => x.id === id);
  if (!m) return;
  abrirModal('editar_material', { id });
}

function salvarEdicaoMaterial() {
  const m = STATE.materiais.find(x => x.id === (STATE.modalDados || {}).id);
  if (!m) return;
  const val = id => (document.getElementById(id).value || '').trim();
  const nome = val('em-nome');
  const codigo = val('em-cod').toUpperCase();
  if (!nome) { showToast('O nome não pode ficar vazio.', 'erro'); return; }
  if (!codigo) { showToast('O código não pode ficar vazio.', 'erro'); return; }
  const outro = STATE.materiais.find(x => x.id !== m.id && String(x.codigo || '').toUpperCase() === codigo);
  if (outro) { showToast(`O código ${codigo} já é usado por "${outro.nome}".`, 'erro'); return; }
  const codigoBarras = document.getElementById('em-barras') ? val('em-barras') : (m.codigoBarras || '');
  const outroBarras = codigoBarras && STATE.materiais.find(x => x.id !== m.id && String(x.codigoBarras || '').trim() === codigoBarras);
  if (outroBarras) { showToast(`Esse código de barras já está em "${outroBarras.nome}".`, 'erro'); return; }

  // lotes: só nome do lote e validade (a quantidade muda pela Entrada, Saída ou Contagem)
  const lotes = (m.lotes || []).map((l, i) => ({
    ...l,
    lote: (document.getElementById('em-lote-' + i).value || '').trim() || l.lote,
    validade: document.getElementById('em-val-' + i).value || ''
  }));

  const localTexto = val('em-local');
  const localId = localPorCaminho(localTexto);
  if (localTexto !== (m.prateleira || '')) registrarMudancaLocal(m, localTexto, localId);

  Object.assign(m, {
    nome,
    codigo,
    codigoBarras,
    grupo: document.getElementById('em-grupo').value,
    unidade: val('em-un') || m.unidade,
    estoqueMinimo: Math.max(0, Number(document.getElementById('em-min').value) || 0),
    lotes
  });
  const custo = Math.max(0, Number(document.getElementById('em-custo').value) || 0);
  if (custo !== Number(m.custoUnit)) { m.custoAnterior = m.custoUnit; m.custoUnit = custo; }
  fecharModal();
  renderApp();
  showToast(`"${nome}" atualizado!`);
}

// ---------------------------------------------------------------- EXCLUIR
function usosDoMaterial(m) {
  const usos = [];
  const kits = STATE.kitsDocentes.filter(k => (k.itens || []).some(i => i.matId === m.id));
  if (kits.length) usos.push(`${kits.length} kit(s) docente(s)`);
  const fila = STATE.solicitacoes.filter(s => (s.itens || []).some(i => i.matId === m.id));
  if (fila.length) usos.push(`${fila.length} pedido(s) na fila`);
  const emp = STATE.emprestimosAtivos.filter(e => e.materialId === m.id);
  if (emp.length) usos.push(`${emp.length} empréstimo(s) em aberto`);
  const ped = STATE.pedidosEmprestimo.filter(p => p.status === 'esperando' && p.itemTipo === 'mat' && p.itemId === m.id);
  if (ped.length) usos.push(`${ped.length} pedido(s) de empréstimo`);
  return usos;
}

function pedirExclusaoMaterial(id) {
  const m = STATE.materiais.find(x => x.id === id);
  if (!m) return;
  const usos = usosDoMaterial(m);
  if (usos.length) { showToast(`Não dá para excluir "${m.nome}": está em ${usos.join(', ')}.`, 'erro'); return; }
  abrirModal('excluir_material', { id });
}

function confirmarExclusaoMaterial() {
  const m = STATE.materiais.find(x => x.id === (STATE.modalDados || {}).id);
  if (!m) return;
  const saldo = getSaldoTotal(m);
  if (saldo > 0) {
    // o que sobrou sai do estoque com registro, para o histórico fechar certinho
    registrarTransacao({ tipo: 'saida', materialId: m.id, materialNome: m.nome, qtd: saldo, custoUnit: m.custoUnit,
      lote: (m.lotes[0] && m.lotes[0].lote) || '', local: m.prateleira, setor: 'Exclusão de cadastro',
      origem: 'Material excluído do cadastro' });
  }
  STATE.materiais = STATE.materiais.filter(x => x.id !== m.id);
  fecharModal();
  renderApp();
  showToast(`"${m.nome}" excluído. O histórico de transações continua guardado.`, 'info');
}

// ---------------------------------------------------------------- MOVER ENTRE LOCAIS
function registrarMudancaLocal(m, novoTexto, novoId) {
  m.historicoLocais = [
    { de: m.prateleira || '', para: novoTexto, quando: `${DATA_HOJE_BR} ${getHoraAtual()}`, quem: STATE.operadorAtual },
    ...(m.historicoLocais || [])
  ].slice(0, 30);
  m.prateleira = novoTexto;
  m.localId = novoId || '';
}

function abrirMoverMaterial(id) {
  if (!STATE.materiais.find(x => x.id === id)) return;
  abrirModal('mover_material', { id });
  setTimeout(() => { const i = document.getElementById('mv-local'); if (i) i.focus(); }, 30);
}

function confirmarMoverMaterial() {
  const m = STATE.materiais.find(x => x.id === (STATE.modalDados || {}).id);
  if (!m) return;
  const texto = (document.getElementById('mv-local').value || '').trim();
  if (!texto) { showToast('Escolha para onde o material vai.', 'erro'); return; }
  if (normalizarBusca(texto) === normalizarBusca(m.prateleira || '')) { showToast('O material já está nesse local.', 'erro'); return; }
  const id = localPorCaminho(texto);
  const caminho = id ? caminhoLocal(id) : texto;
  const de = m.prateleira || 'sem local';
  registrarMudancaLocal(m, caminho, id);
  fecharModal();
  renderApp();
  showToast(`"${m.nome}" mudou de ${de} para ${caminho}.`);
}

// ---------------------------------------------------------------- ETIQUETAS
function abrirEtiquetas(idsIniciais) {
  STATE.etiquetasSel = {};
  (idsIniciais || []).forEach(id => { STATE.etiquetasSel[id] = 1; });
  STATE.etiquetasBusca = '';
  abrirModal('etiquetas');
}

function listaEtiquetasHtml() {
  const q = STATE.etiquetasBusca || '';
  const sel = STATE.etiquetasSel || {};
  const lista = STATE.materiais.filter(m => casaBusca(q, m.nome, m.codigo, m.codigoBarras, m.prateleira, m.grupo)).slice(0, 80);
  return lista.map(m => `
    <label class="flex items-center gap-2.5 px-3 py-2 hover:bg-slate-50 cursor-pointer">
      <input type="checkbox" ${sel[m.id] ? 'checked' : ''} onchange="marcarEtiqueta('${m.id}', this.checked)" class="w-4 h-4 accent-[#8b0a31]" />
      <span class="min-w-0 flex-1">
        <span class="font-mono text-[10px] font-black text-slate-500">${escapeHtml(m.codigo)}</span>
        <span class="font-extrabold text-slate-900">${escapeHtml(m.nome)}</span>
        <span class="block text-[10px] text-slate-400 truncate">${escapeHtml(m.prateleira || '')}</span>
      </span>
      ${sel[m.id] ? `<input type="number" min="1" max="99" value="${sel[m.id]}" aria-label="Quantas etiquetas" onclick="event.preventDefault()" oninput="STATE.etiquetasSel['${m.id}']=Math.max(1,Math.min(99,Number(this.value)||1));atualizarTotalEtiquetas()" class="w-14 rounded-lg border border-slate-300 px-2 py-1 font-bold text-center" />` : ''}
    </label>`).join('') || '<div class="p-4 text-center text-slate-500">Nada encontrado.</div>';
}

function marcarEtiqueta(id, marcado) {
  STATE.etiquetasSel = STATE.etiquetasSel || {};
  if (marcado) STATE.etiquetasSel[id] = STATE.etiquetasSel[id] || 1;
  else delete STATE.etiquetasSel[id];
  const box = document.getElementById('etq-lista');
  if (box) box.innerHTML = listaEtiquetasHtml();
  atualizarTotalEtiquetas();
}

function filtrarEtiquetas(val) {
  STATE.etiquetasBusca = val;
  const box = document.getElementById('etq-lista');
  if (box) box.innerHTML = listaEtiquetasHtml();
}

function atualizarTotalEtiquetas() {
  const total = Object.values(STATE.etiquetasSel || {}).reduce((a, b) => a + b, 0);
  const el = document.getElementById('etq-total');
  if (el) el.textContent = total ? `Imprimir ${total} etiqueta${total > 1 ? 's' : ''}` : 'Escolha os materiais';
}

function imprimirEtiquetas() {
  const sel = STATE.etiquetasSel || {};
  const itens = [];
  STATE.materiais.forEach(m => { for (let i = 0; i < (sel[m.id] || 0); i++) itens.push(m); });
  if (!itens.length) { showToast('Marque pelo menos um material.', 'erro'); return; }
  const w = window.open('', 'fpp_etiquetas', 'width=900,height=900');
  if (!w) { showToast('O navegador bloqueou a janela. Permita pop-ups para este site.', 'erro'); return; }
  const etq = itens.map((m, i) => `
    <div class="etq">
      <div class="qr" id="qr${i}" data-codigo="${escapeHtml(m.codigo)}"></div>
      <div class="txt">
        <div class="inst">Faculdade Paulo Picanço</div>
        <div class="nome">${escapeHtml(m.nome)}</div>
        <div class="cod">${escapeHtml(m.codigo)}</div>
        <div class="loc">${escapeHtml(m.prateleira || '')}</div>
        <div class="grp">${escapeHtml(m.grupo || '')} · ${escapeHtml(m.unidade || '')} · Mín. ${Number(m.estoqueMinimo) || 0}</div>
      </div>
    </div>`).join('');
  w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Etiquetas de materiais</title>
<script src="https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js"><\/script>
<style>
  @page { size: A4; margin: 10mm; }
  body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #111; }
  .barra { padding: 10px; background: #530419; color: #fff; display: flex; justify-content: space-between; align-items: center; font-size: 13px; }
  .barra button { background: #fff; color: #530419; border: 0; padding: 8px 14px; border-radius: 8px; font-weight: bold; cursor: pointer; }
  .folha { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4mm; padding: 4mm; }
  .etq { border: 1px dashed #999; border-radius: 3mm; padding: 3mm; display: flex; gap: 3mm; align-items: center; height: 30mm; box-sizing: border-box; overflow: hidden; break-inside: avoid; }
  .qr { width: 22mm; height: 22mm; flex-shrink: 0; }
  .qr img, .qr svg { width: 100%; height: 100%; }
  .txt { min-width: 0; }
  .inst { font-size: 6.5pt; color: #8b0a31; font-weight: bold; text-transform: uppercase; letter-spacing: .05em; }
  .nome { font-size: 8.5pt; font-weight: bold; line-height: 1.15; max-height: 2.3em; overflow: hidden; }
  .cod { font-family: 'Courier New', monospace; font-size: 11pt; font-weight: bold; margin-top: 1mm; }
  .loc { font-size: 7pt; color: #333; margin-top: .5mm; }
  .grp { font-size: 6.5pt; color: #666; }
  @media print { .barra { display: none; } .etq { border-color: #ccc; } }
</style></head><body>
<div class="barra"><span>${itens.length} etiqueta(s) · folha A4, 3 por linha. O QR code tem o código do material — o leitor digita o código na busca do sistema.</span><button onclick="window.print()">Imprimir</button></div>
<div class="folha">${etq}</div>
<script>
  window.addEventListener('load', function () {
    document.querySelectorAll('.qr').forEach(function (el) {
      try {
        var q = qrcode(0, 'M'); q.addData(el.getAttribute('data-codigo')); q.make();
        el.innerHTML = q.createSvgTag({ cellSize: 3, margin: 0 });
      } catch (e) { el.style.display = 'none'; }
    });
    setTimeout(function () { window.print(); }, 300);
  });
<\/script>
</body></html>`);
  w.document.close();
}

// ---------------------------------------------------------------- JANELAS
MODAIS['editar_material'] = function () {
  const m = STATE.materiais.find(x => x.id === (STATE.modalDados || {}).id);
  if (!m) return '';
  const campo = 'w-full rounded-xl border border-slate-300 px-3 py-2 font-bold';
  return `
    <div class="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-slate-200 text-xs">
      <div class="px-5 py-4 bg-[#530419] text-white flex items-center justify-between gap-3">
        <div>
          <div class="text-[10px] uppercase tracking-[0.18em] font-bold text-rose-200/80">Editar material</div>
          <h3 class="text-base font-black">${escapeHtml(m.nome)}</h3>
        </div>
        <button type="button" onclick="fecharModal()" aria-label="Fechar" class="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/30 font-black">✕</button>
      </div>
      <div class="p-5 space-y-3 overflow-y-auto">
        <div class="grid grid-cols-3 gap-2">
          <div class="col-span-2"><label for="em-nome" class="block font-bold mb-1">Nome *</label><input id="em-nome" type="text" value="${escapeHtml(m.nome)}" class="${campo}" /></div>
          <div><label for="em-cod" class="block font-bold mb-1">Código *</label><input id="em-cod" type="text" value="${escapeHtml(m.codigo)}" class="${campo} font-mono" /></div>
        </div>
        <div><label for="em-barras" class="block font-bold mb-1">Código de barras <span class="font-semibold text-slate-400">(clique aqui e passe o leitor na embalagem)</span></label><input id="em-barras" type="text" autocomplete="off" onkeydown="if(event.key==='Enter')event.preventDefault()" value="${escapeHtml(m.codigoBarras || '')}" placeholder="▮▯▮ 7891234567890" class="${campo} font-mono" /></div>
        <div class="grid grid-cols-4 gap-2">
          <div class="col-span-2"><label for="em-grupo" class="block font-bold mb-1">Grupo</label><select id="em-grupo" class="${campo} bg-white">${opcoesGruposMateriais(m.grupo)}</select></div>
          <div><label for="em-un" class="block font-bold mb-1">Unidade</label><input id="em-un" type="text" value="${escapeHtml(m.unidade)}" class="${campo}" /></div>
          <div><label for="em-min" class="block font-bold mb-1">Estoque mín.</label><input id="em-min" type="number" min="0" value="${Number(m.estoqueMinimo) || 0}" class="${campo}" /></div>
        </div>
        <div class="grid grid-cols-3 gap-2">
          <div class="col-span-2"><label for="em-local" class="block font-bold mb-1">Prateleira / Local</label><input id="em-local" type="text" list="em-locais" autocomplete="off" value="${escapeHtml(m.prateleira || '')}" class="${campo}" /><datalist id="em-locais">${opcoesDatalistLocais()}</datalist></div>
          <div><label for="em-custo" class="block font-bold mb-1">Custo unitário (R$)</label><input id="em-custo" type="number" min="0" step="0.01" value="${Number(m.custoUnit) || 0}" class="${campo}" /></div>
        </div>
        ${(m.lotes || []).length ? `
          <div class="space-y-1.5">
            <div class="text-[10px] font-black uppercase tracking-wider text-slate-400">Lotes — corrija o número do lote ou a validade</div>
            ${m.lotes.map((l, i) => `
              <div class="grid grid-cols-5 gap-2 items-center">
                <input id="em-lote-${i}" type="text" value="${escapeHtml(l.lote)}" aria-label="Lote" class="col-span-2 rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono font-bold" />
                <input id="em-val-${i}" type="date" value="${escapeHtml(l.validade || '')}" aria-label="Validade" class="col-span-2 rounded-lg border border-slate-300 px-2.5 py-1.5 font-bold" />
                <span class="text-right font-black text-slate-700">${l.qtd} ${escapeHtml(m.unidade)}</span>
              </div>`).join('')}
            <div class="text-[10px] text-slate-500">Para mudar a quantidade use Entrada, Saída ou a Contagem do estoque.</div>
          </div>` : ''}
      </div>
      <div class="px-5 py-4 border-t border-slate-200 flex flex-wrap justify-between gap-2">
        <button type="button" onclick="fecharModal();pedirExclusaoMaterial('${m.id}')" class="px-4 py-2.5 rounded-xl bg-white border border-rose-300 text-rose-700 hover:bg-rose-50 font-extrabold">Excluir material</button>
        <div class="flex gap-2">
          <button type="button" onclick="fecharModal()" class="px-4 py-2.5 rounded-xl bg-slate-100 font-bold">Cancelar</button>
          <button type="button" onclick="salvarEdicaoMaterial()" class="px-5 py-2.5 rounded-xl bg-[#8b0a31] hover:bg-[#6d0826] text-white font-black">Salvar</button>
        </div>
      </div>
    </div>
  `;
};

MODAIS['excluir_material'] = function () {
  const m = STATE.materiais.find(x => x.id === (STATE.modalDados || {}).id);
  if (!m) return '';
  const saldo = getSaldoTotal(m);
  return `
    <div class="bg-white rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-3 border border-slate-200 text-xs">
      <h3 class="text-base font-black text-slate-900">Excluir "${escapeHtml(m.nome)}"?</h3>
      <p class="text-slate-600">O material some do cadastro. O histórico de entradas e saídas continua guardado.</p>
      ${saldo > 0 ? `<div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900"><strong>Atenção:</strong> ainda tem <strong>${saldo} ${escapeHtml(m.unidade)}</strong> no estoque. Essa quantidade vai sair com o registro "Material excluído do cadastro".</div>` : ''}
      <div class="flex justify-end gap-2 pt-1">
        <button type="button" onclick="fecharModal()" class="px-4 py-2.5 rounded-xl bg-slate-100 font-bold">Cancelar</button>
        <button type="button" onclick="confirmarExclusaoMaterial()" class="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black">Sim, excluir</button>
      </div>
    </div>
  `;
};

MODAIS['mover_material'] = function () {
  const m = STATE.materiais.find(x => x.id === (STATE.modalDados || {}).id);
  if (!m) return '';
  const hist = m.historicoLocais || [];
  return `
    <div class="bg-white rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-3 border border-slate-200 text-xs">
      <div class="flex items-center justify-between">
        <h3 class="text-base font-black text-slate-900">Mover material</h3>
        <button type="button" onclick="fecharModal()" aria-label="Fechar" class="text-slate-400 hover:text-slate-700 font-bold">✕</button>
      </div>
      <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">
        <div class="font-extrabold text-slate-900">${escapeHtml(m.nome)}</div>
        <div class="text-slate-500">Está em: <strong class="text-slate-700">${escapeHtml(m.prateleira || 'sem local')}</strong></div>
      </div>
      <div>
        <label for="mv-local" class="block font-bold mb-1">Vai para</label>
        <input id="mv-local" type="text" list="mv-locais" autocomplete="off" placeholder="Digite para procurar o local..." onkeydown="if(event.key==='Enter')confirmarMoverMaterial()" class="w-full rounded-xl border-2 border-slate-300 focus:border-[#8b0a31] outline-none px-3 py-2.5 font-bold" />
        <datalist id="mv-locais">${opcoesDatalistLocais()}</datalist>
        ${STATE.locais.length ? '' : '<div class="mt-1 text-[11px] text-slate-500">Dica: cadastre os armários e prateleiras na aba Locais para escolher da lista.</div>'}
      </div>
      ${hist.length ? `
        <div class="space-y-1">
          <div class="text-[10px] font-black uppercase tracking-wider text-slate-400">Onde já esteve</div>
          <div class="max-h-36 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200">
            ${hist.map(h => `<div class="px-3 py-1.5"><span class="text-slate-400">${escapeHtml(h.quando)}</span> · ${escapeHtml(h.de || 'sem local')} → <strong>${escapeHtml(h.para)}</strong> <span class="text-slate-400">(${escapeHtml(h.quem || '')})</span></div>`).join('')}
          </div>
        </div>` : ''}
      <div class="flex justify-end gap-2 pt-1">
        <button type="button" onclick="fecharModal()" class="px-4 py-2.5 rounded-xl bg-slate-100 font-bold">Cancelar</button>
        <button type="button" onclick="confirmarMoverMaterial()" class="px-5 py-2.5 rounded-xl bg-[#8b0a31] hover:bg-[#6d0826] text-white font-black">Mover</button>
      </div>
    </div>
  `;
};

MODAIS['etiquetas'] = function () {
  const total = Object.values(STATE.etiquetasSel || {}).reduce((a, b) => a + b, 0);
  return `
    <div class="bg-white rounded-2xl shadow-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200 text-xs">
      <div class="px-5 py-4 bg-[#530419] text-white flex items-center justify-between gap-3">
        <div>
          <div class="text-[10px] uppercase tracking-[0.18em] font-bold text-rose-200/80">Etiquetas</div>
          <h3 class="text-base font-black">Imprimir etiquetas de materiais</h3>
        </div>
        <button type="button" onclick="fecharModal()" aria-label="Fechar" class="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/30 font-black">✕</button>
      </div>
      <div class="p-4 space-y-2 overflow-hidden flex flex-col">
        <input type="text" oninput="filtrarEtiquetas(this.value)" placeholder="🔎 Buscar material, código ou local..." class="w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold" />
        <div class="text-[11px] text-slate-500">Marque os materiais e, ao lado, quantas etiquetas de cada. Cada etiqueta tem nome, código, local e um QR code com o código.</div>
        <div id="etq-lista" class="overflow-y-auto max-h-[50vh] rounded-xl border border-slate-200 divide-y divide-slate-100">${listaEtiquetasHtml()}</div>
      </div>
      <div class="px-5 py-4 border-t border-slate-200 flex justify-end gap-2">
        <button type="button" onclick="fecharModal()" class="px-4 py-2.5 rounded-xl bg-slate-100 font-bold">Fechar</button>
        <button type="button" onclick="imprimirEtiquetas()" class="px-5 py-2.5 rounded-xl bg-[#8b0a31] hover:bg-[#6d0826] text-white font-black">🏷️ <span id="etq-total">${total ? `Imprimir ${total} etiqueta${total > 1 ? 's' : ''}` : 'Escolha os materiais'}</span></button>
      </div>
    </div>
  `;
};
