/* =============================================================================
   INVENTARIO.JS — materiais e equipamentos (usado pela Central e pelo Almoxarifado)
   Cadastro de material, entrada no estoque, lista do inventário, cadastro de
   equipamentos e o Relatório de Saídas (PDF / Excel / impressão).
   ============================================================================= */

function abrirModalNovoMaterial() {
  abrirModal('novo_material');
}

function salvarNovoMaterial() {
  const nome = (document.getElementById('nm-nome').value || '').trim();
  const codigoDigitado = (document.getElementById('nm-cod').value || '').trim().toUpperCase();
  const codigo = codigoDigitado || proximoNumero('MAT-', 3, STATE.materiais.map(m => m.codigo));
  const codigoBarras = ((document.getElementById('nm-barras') || {}).value || '').trim();
  const grupo = document.getElementById('nm-grupo').value;
  const unidade = (document.getElementById('nm-un').value || 'Unidade').trim();
  const prateleira = (document.getElementById('nm-prat').value || 'Almoxarifado Geral').trim();
  const min = Math.max(0, Number(document.getElementById('nm-min').value) || 5);
  const custo = Math.max(0, Number(document.getElementById('nm-custo').value) || 0);
  const qtdInicial = Math.max(0, Number(document.getElementById('nm-qtd').value) || 0);
  const lote = (document.getElementById('nm-lote').value || '').trim() || `L-${ANO_ATUAL}-INI`;
  const validade = document.getElementById('nm-val').value || '';

  if (!nome) {
    showToast('Informe o nome do material.', 'erro');
    return;
  }
  const igual = STATE.materiais.find(m => String(m.codigo || '').toUpperCase() === codigo);
  if (igual) {
    showToast(`O código ${codigo} já é usado por "${igual.nome}". Use outro código.`, 'erro');
    return;
  }

  const outroBarras = codigoBarras && STATE.materiais.find(m => String(m.codigoBarras || '').trim() === codigoBarras);
  if (outroBarras) {
    showToast(`Esse código de barras já está em "${outroBarras.nome}".`, 'erro');
    return;
  }

  const novoId = gerarId('m-');
  const novoMat = {
    id: novoId,
    codigo,
    codigoBarras,
    nome,
    grupo,
    unidade,
    prateleira,
    localId: localPorCaminho(prateleira),
    estoqueMinimo: min,
    custoUnit: custo,
    custoAnterior: custo,
    lotes: qtdInicial > 0 ? [{ lote, validade, qtd: qtdInicial }] : []
  };
  STATE.materiais.unshift(novoMat);

  if (qtdInicial > 0) {
    registrarTransacao({
      tipo: 'entrada',
      materialId: novoId,
      materialNome: nome,
      qtd: qtdInicial,
      custoUnit: custo,
      lote,
      local: prateleira,
      responsavel: STATE.operadorAtual,
      setor: 'Almoxarifado Central',
      origem: 'Cadastro Inicial'
    });
  }

  fecharModal();
  renderApp();
  showToast(`Material "${nome}" cadastrado com sucesso!`);
}

function abrirModalNovaEntrada(matIdPadrao) {
  abrirModal('nova_entrada', { matId: matIdPadrao || (STATE.materiais[0] ? STATE.materiais[0].id : '') });
}

function confirmarNovaEntrada() {
  const matId = document.getElementById('ne-mat').value;
  const qtd = Math.max(1, Number(document.getElementById('ne-qtd').value) || 0);
  const lote = (document.getElementById('ne-lote').value || '').trim() || `L-${ANO_ATUAL}-ENT`;
  const validade = document.getElementById('ne-val').value || '';
  const custo = Math.max(0, Number(document.getElementById('ne-custo').value) || 0);
  const origem = (document.getElementById('ne-origem').value || 'Entrada Avulsa').trim();
  const fornecedor = (document.getElementById('ne-forn').value || 'Fornecedor Homologado').trim();

  const mat = STATE.materiais.find(m => m.id === matId);
  if (!mat) return;

  adicionarLoteEstoque(mat, lote, validade, qtd, custo);
  registrarTransacao({
    tipo: 'entrada',
    materialId: mat.id,
    materialNome: mat.nome,
    qtd,
    custoUnit: custo || mat.custoUnit,
    lote,
    local: mat.prateleira,
    responsavel: fornecedor,
    setor: 'Almoxarifado Central',
    origem
  });

  fecharModal();
  renderApp();
  showToast(`+${qtd} ${mat.unidade} de "${mat.nome}" adicionados ao estoque!`);
}

function abrirRelatorioSaidas(periodoPadrao) {
  if (periodoPadrao) {
    STATE.relatorioConfig.periodo = periodoPadrao;
  }
  abrirModal('relatorio_saidas');
}

function getDadosRelatorioSaidas() {
  const cfg = STATE.relatorioConfig;
  return STATE.transacoes.filter(t => {
    if (t.tipo !== 'saida') return false;
    if (cfg.periodo === 'hoje' && t.dataIso !== DATA_HOJE_ISO) return false;
    if (cfg.periodo === 'intervalo') {
      if (cfg.dataInicio && t.dataIso < cfg.dataInicio) return false;
      if (cfg.dataFim && t.dataIso > cfg.dataFim) return false;
    }
    if (cfg.setor !== 'Todos' && t.setor !== cfg.setor) return false;
    if (cfg.responsavel !== 'Todos' && t.responsavel !== cfg.responsavel) return false;
    return true;
  });
}

function baixarPdfRelatorioSaidas() {
  const lista = getDadosRelatorioSaidas();
  if (!window.jspdf || !window.jspdf.jsPDF) {
    showToast('Biblioteca de PDF carregando, tente novamente em 1 segundo.', 'erro');
    return;
  }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  // Faixa amarela e cabeçalho institucional vinho FPP
  doc.setFillColor(244, 180, 0);
  doc.rect(0, 0, 210, 4, 'F');
  doc.setFillColor(83, 4, 25);
  doc.rect(0, 4, 210, 26, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('FACULDADE PAULO PICANÇO', 14, 15);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text('RELATÓRIO GERENCIAL DE SAÍDAS DE MATERIAIS — CENTRAL & ALMOXARIFADO', 14, 21);
  doc.text(`Emitido em ${DATA_HOJE_BR} por ${STATE.operadorAtual}`, 14, 26);

  const totalUn = lista.reduce((a, b) => a + b.qtd, 0);
  const totalVal = lista.reduce((a, b) => a + b.qtd * b.custoUnit, 0);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text(`Total de Registros: ${lista.length}   |   Unidades Retiradas: ${totalUn}   |   Custo Estimado: ${formatBRL(totalVal)}`, 14, 38);

  const modo = STATE.relatorioConfig.modo;
  let head = [['Data/Hora', 'Material', 'Lote', 'Qtd', 'Solicitante', 'Setor']];
  let body = lista.map(t => [t.dataHoraExtenso, t.materialNome, t.lote, String(t.qtd), t.responsavel, t.setor]);

  if (modo === 'material') {
    const mapa = {};
    lista.forEach(t => {
      if (!mapa[t.materialNome]) mapa[t.materialNome] = { qtd: 0, val: 0 };
      mapa[t.materialNome].qtd += t.qtd;
      mapa[t.materialNome].val += t.qtd * t.custoUnit;
    });
    head = [['Material', 'Total Unidades Retiradas', 'Custo Total Estimado']];
    body = Object.keys(mapa).map(k => [k, String(mapa[k].qtd), formatBRL(mapa[k].val)]);
  } else if (modo === 'setor') {
    const mapa = {};
    lista.forEach(t => {
      if (!mapa[t.setor]) mapa[t.setor] = { qtd: 0, val: 0 };
      mapa[t.setor].qtd += t.qtd;
      mapa[t.setor].val += t.qtd * t.custoUnit;
    });
    head = [['Setor / Clínica', 'Total Unidades Retiradas', 'Custo Total Estimado']];
    body = Object.keys(mapa).map(k => [k, String(mapa[k].qtd), formatBRL(mapa[k].val)]);
  }

  doc.autoTable({
    startY: 43,
    head,
    body,
    theme: 'grid',
    headStyles: { fillColor: [83, 4, 25], textColor: [255, 255, 255], fontSize: 8 },
    bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
    alternateRowStyles: { fillColor: [248, 250, 252] }
  });

  doc.save(`relatorio-saidas-fpp-${DATA_HOJE_ISO}.pdf`);
  showToast('PDF baixado com sucesso!');
}

function baixarCsvRelatorioSaidas() {
  const lista = getDadosRelatorioSaidas();
  const linhas = [
    ['Data/Hora', 'Material', 'Lote', 'Quantidade', 'Custo Unitario', 'Solicitante', 'Setor', 'Operador'].join(';')
  ];
  lista.forEach(t => {
    linhas.push([
      csvCampo(t.dataHoraExtenso),
      csvCampo(t.materialNome),
      csvCampo(t.lote),
      t.qtd,
      (Number(t.custoUnit) || 0).toFixed(2).replace('.', ','),
      csvCampo(t.responsavel),
      csvCampo(t.setor),
      csvCampo(t.operador)
    ].join(';'));
  });
  const blob = new Blob(['\uFEFF' + linhas.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `relatorio-saidas-fpp-${DATA_HOJE_ISO}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast('Planilha Excel (.CSV) baixada!');
}

function imprimirRelatorioSaidas() {
  const lista = getDadosRelatorioSaidas();
  const area = document.getElementById('print-report-area');
  if (area) {
    area.innerHTML = `
      <div style="border-bottom:3px solid #530419;padding-bottom:10px;margin-bottom:14px;">
        <strong style="font-size:16px;color:#530419;">FACULDADE PAULO PICANÇO — RELATÓRIO DE SAÍDAS</strong><br/>
        <span style="font-size:12px;color:#475569;">Gerado em ${DATA_HOJE_BR} por ${escapeHtml(STATE.operadorAtual)}</span>
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:11px;">
        <thead>
          <tr style="background:#530419;color:#fff;">
            <th style="padding:6px;text-align:left;">Data/Hora</th>
            <th style="padding:6px;text-align:left;">Material</th>
            <th style="padding:6px;text-align:center;">Qtd</th>
            <th style="padding:6px;text-align:left;">Solicitante</th>
            <th style="padding:6px;text-align:left;">Setor</th>
          </tr>
        </thead>
        <tbody>
          ${lista.map(t => `
            <tr style="border-bottom:1px solid #cbd5e1;">
              <td style="padding:6px;">${escapeHtml(t.dataHoraExtenso)}</td>
              <td style="padding:6px;">${escapeHtml(t.materialNome)}</td>
              <td style="padding:6px;text-align:center;"><strong>${t.qtd}</strong></td>
              <td style="padding:6px;">${escapeHtml(t.responsavel)}</td>
              <td style="padding:6px;">${escapeHtml(t.setor)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }
  try {
    window.print();
  } catch (e) {
    showToast('Use o botão "Baixar PDF" se a janela de preview bloquear a impressão.', 'info');
  }
}

function copiarTextoRelatorioSaidas() {
  const lista = getDadosRelatorioSaidas();
  const totalUn = lista.reduce((a, b) => a + b.qtd, 0);
  const texto = [
    `*RELATÓRIO DE SAÍDAS — FACULDADE PAULO PICANÇO (${DATA_HOJE_BR})*`,
    `Total de registros: ${lista.length} | Unidades: ${totalUn}`,
    '----------------------------------------',
    ...lista.map(t => `• ${t.qtd}x ${t.materialNome} — ${t.responsavel} (${t.setor}) [${t.dataHoraExtenso}]`)
  ].join('\n');

  copiarParaAreaTransferencia(texto, 'Resumo copiado para a área de transferência!');
}

function renderTabEstInventario() {
  const q = STATE.invQuery || '';
  const lista = STATE.materiais.filter(m => {
    if (STATE.invGrupo !== 'Todos' && m.grupo !== STATE.invGrupo) return false;
    return casaBusca(q, m.nome, m.codigo, m.codigoBarras, m.prateleira, m.grupo, (m.lotes || []).map(l => l.lote).join(' '));
  });

  return `
    <div class="card-panel p-5 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-extrabold text-slate-900">📦 Inventário &amp; Cadastro de Materiais (FEFO)</h2>
          <p class="text-xs text-slate-500">Controle por lote, validade, localização física e conferência rápida de entradas</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" onclick="abrirEtiquetas()" class="px-3.5 py-2 rounded-xl bg-white border border-slate-300 hover:border-slate-500 text-slate-800 text-xs font-extrabold">🏷️ Etiquetas</button>
          <button type="button" onclick="abrirModalNovaEntrada()" class="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-extrabold">+ Registrar Entrada</button>
          <button type="button" onclick="abrirModalNovoMaterial()" class="px-4 py-2 rounded-xl bg-[#8b0a31] text-white text-xs font-extrabold">+ Novo Material</button>
        </div>
      </div>

      <div class="flex flex-wrap gap-2 text-xs">
        <input type="text" value="${escapeHtml(STATE.invQuery)}" oninput="STATE.invQuery=this.value;renderAppDebounce()" placeholder="Buscar por código, nome ou prateleira..." class="flex-1 min-w-[220px] rounded-xl border border-slate-300 px-3.5 py-2 font-semibold" />
        <select onchange="STATE.invGrupo=this.value;renderApp()" class="rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white">
          <option value="Todos" ${STATE.invGrupo === 'Todos' ? 'selected' : ''}>Todos os Grupos</option>
          ${opcoesGruposMateriais(STATE.invGrupo)}
        </select>
      </div>

      <div class="overflow-x-auto border border-slate-200 rounded-xl">
        <table class="w-full text-left border-collapse text-xs">
          <thead>
            <tr class="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
              <th class="py-3 px-4">Código &amp; Material</th>
              <th class="py-3 px-4">Grupo</th>
              <th class="py-3 px-4">Lotes (FEFO)</th>
              <th class="py-3 px-4 text-center">Saldo / Mín.</th>
              <th class="py-3 px-4 text-right">Custo Unit.</th>
              <th class="py-3 px-4 text-right">Ações</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${lista.map(m => {
              const saldo = getSaldoTotal(m);
              const baixo = saldo <= m.estoqueMinimo;
              return `
                <tr class="hover:bg-slate-50">
                  <td class="py-3 px-4">
                    <span class="font-mono text-[10px] font-black text-slate-500">${escapeHtml(m.codigo)}</span>
                    <div class="font-extrabold text-slate-900">${escapeHtml(m.nome)}</div>
                    <div class="text-[11px] text-slate-500">Local: ${escapeHtml(m.prateleira)}</div>
                  </td>
                  <td class="py-3 px-4 text-slate-600">${escapeHtml(m.grupo)}</td>
                  <td class="py-3 px-4">
                    ${m.lotes.map(l => `<div class="text-[11px] font-mono text-slate-600">${escapeHtml(l.lote)} · Val: ${escapeHtml(l.validade)} (<strong>${l.qtd}</strong>)</div>`).join('') || '<span class="text-rose-600 font-bold">Sem lote</span>'}
                  </td>
                  <td class="py-3 px-4 text-center">
                    <span class="px-2.5 py-1 rounded-full font-black ${baixo ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'}">${saldo} ${escapeHtml(m.unidade)}</span>
                    <div class="text-[10px] text-slate-400 mt-0.5">Mín: ${m.estoqueMinimo}</div>
                  </td>
                  <td class="py-3 px-4 text-right font-bold text-slate-900">${formatBRL(m.custoUnit)}</td>
                  <td class="py-3 px-4 text-right">
                    <div class="flex flex-wrap justify-end gap-1">
                      <button type="button" onclick="abrirModalNovaEntrada('${m.id}')" class="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-extrabold">+ Lote</button>
                      <button type="button" onclick="abrirEditarMaterial('${m.id}')" class="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:border-slate-500 font-extrabold text-slate-700">Editar</button>
                      <button type="button" onclick="abrirMoverMaterial('${m.id}')" class="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:border-slate-500 font-extrabold text-slate-700">Mover</button>
                      <button type="button" onclick="abrirEtiquetas(['${m.id}'])" title="Imprimir etiqueta" aria-label="Imprimir etiqueta" class="px-2 py-1 rounded-lg bg-white border border-slate-300 hover:border-slate-500">🏷️</button>
                      <button type="button" onclick="STATE.transacaoVerificadorMatId='${m.id}';STATE.transacaoFiltroTipo='todos';STATE.transacaoFiltroPeriodo='todos';switchTab('est_transacoes')" title="Ver entradas e saídas" aria-label="Histórico" class="px-2 py-1 rounded-lg bg-white border border-slate-300 hover:border-slate-500">📜</button>
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>

    ${renderSecaoEquipamentosInventario(q)}
  `;
}

function renderSecaoEquipamentosInventario(q) {
  const lista = STATE.equipamentosClinicos.filter(e => casaBusca(q, e.nome, e.patrimonio, e.serie, e.categoria, e.acessorios));
  const grupos = gruposDeEquipamentos(lista);
  const abertos = STATE.equipGruposAbertos || (STATE.equipGruposAbertos = {});
  const buscandoCodigo = (q || '').trim() && lista.some(e => casaBusca(q, e.patrimonio, e.serie));
  const chip = e => {
    const emp = emprestimoDoEquip(e);
    const est = e.status === 'emprestado'
      ? { cx: 'bg-indigo-50 border-indigo-200', cod: 'text-indigo-900', txt: 'text-indigo-700', rot: emp ? [emp.box, (emp.aluno || '').split(' ')[0]].filter(Boolean).join(' · ') : 'Em uso' }
      : e.status === 'manutencao'
        ? { cx: 'bg-amber-50 border-amber-200', cod: 'text-amber-900', txt: 'text-amber-700', rot: 'Manutenção' }
        : { cx: 'bg-emerald-50 border-emerald-200', cod: 'text-emerald-900', txt: 'text-emerald-700', rot: 'Disponível' };
    const extra = e.serie && e.patrimonio && e.patrimonio !== e.serie ? `Patrimônio ${e.patrimonio}` : '';
    return `
      <div class="px-2.5 py-2 rounded-lg border ${est.cx}" title="${escapeHtml([codigoEquip(e), extra, emp ? 'Com ' + emp.aluno + ' desde ' + emp.retirada : '', e.ultimoReparo ? 'Último conserto (' + e.ultimoReparo.data + '): ' + e.ultimoReparo.descricao : ''].filter(Boolean).join('\n'))}">
        <div class="font-mono text-[11px] font-black ${est.cod} truncate">${escapeHtml(codigoEquip(e))}</div>
        <div class="text-[10px] ${est.txt} truncate">${escapeHtml(est.rot)}</div>
        ${e.status === 'manutencao' ? `<button type="button" onclick="liberarEquipamentoManutencao('${escapeHtml(e.id)}')" class="text-[10px] font-black text-emerald-700 hover:underline">✔ Consertado</button>` : ''}
      </div>`;
  };
  return `
    <div class="card-panel p-5 space-y-4 mt-5 text-xs">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-extrabold text-slate-900">🔌 Equipamentos Clínicos</h2>
          <p class="text-slate-500">Aparelhos iguais ficam juntos. Clique para ver cada número de série. ${STATE.equipamentosClinicos.length} aparelhos cadastrados.</p>
        </div>
        <button type="button" onclick="STATE.neModo='um';abrirModal('novo_equipamento')" class="px-4 py-2 rounded-xl bg-[#8b0a31] text-white font-extrabold">+ Cadastrar equipamento</button>
      </div>
      <div class="space-y-2.5">
        ${grupos.length ? grupos.map(g => {
          const total = g.itens.length;
          const aberto = total === 1 || abertos[g.chave] || buscandoCodigo;
          const pct = n => (n / total * 100).toFixed(2) + '%';
          return `
            <div class="rounded-2xl border ${aberto && total > 1 ? 'border-2 border-[#8b0a31]' : 'border-slate-200'} bg-white overflow-hidden">
              <button type="button" ${total > 1 ? `onclick="alternarGrupoEquip(decodeURIComponent('${encodeURIComponent(g.chave)}'))"` : 'disabled'} class="w-full text-left px-4 py-3 flex flex-wrap items-center gap-3 ${total > 1 ? 'hover:bg-slate-50' : 'cursor-default'}">
                <div class="flex-1 min-w-[200px]">
                  <div class="text-sm font-black text-slate-900">${escapeHtml(g.nome)}</div>
                  <div class="text-[11px] text-slate-500">${escapeHtml(g.categoria || '')}${g.acessorios ? ' · ' + escapeHtml(g.acessorios) : ''}</div>
                </div>
                <div class="flex flex-wrap gap-1.5">
                  ${g.disp ? `<span class="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-extrabold">${g.disp} disponíve${g.disp > 1 ? 'is' : 'l'}</span>` : `<span class="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 font-extrabold">Nenhum livre</span>`}
                  ${g.uso ? `<span class="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 font-extrabold">${g.uso} em uso</span>` : ''}
                  ${g.manut ? `<span class="px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 font-extrabold">${g.manut} manutenção</span>` : ''}
                </div>
                <div class="text-xl font-black text-slate-900 w-16 text-right">${g.disp}<span class="text-xs text-slate-400"> / ${total}</span></div>
                ${total > 1 ? `<span class="text-slate-400 font-black w-4 text-center">${aberto ? '▾' : '›'}</span>` : '<span class="w-4"></span>'}
              </button>
              ${total > 1 ? `
                <div class="flex h-1.5">
                  <div class="bg-emerald-500" style="width:${pct(g.disp)}"></div>
                  <div class="bg-indigo-500" style="width:${pct(g.uso)}"></div>
                  <div class="bg-amber-500" style="width:${pct(g.manut)}"></div>
                </div>` : ''}
              ${aberto ? `<div class="p-3 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 ${total > 1 ? '' : 'pt-0'}">${g.itens.map(chip).join('')}</div>` : ''}
            </div>`;
        }).join('') : '<div class="py-6 text-center text-slate-500 border border-dashed border-slate-200 rounded-xl">Nenhum equipamento com essa busca.</div>'}
      </div>
    </div>
  `;
}

function alternarGrupoEquip(chave) {
  STATE.equipGruposAbertos = STATE.equipGruposAbertos || {};
  STATE.equipGruposAbertos[chave] = !STATE.equipGruposAbertos[chave];
  renderApp();
}

// ---- Cadastro de equipamento: um aparelho ou vários de uma vez (lista de nº de série)
function lerSeriesDigitadas() {
  const el = document.getElementById('ne-series');
  const linhas = String((el && el.value) || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const vistos = new Set(), repetidos = new Set();
  linhas.forEach(l => { const k = l.toUpperCase(); if (vistos.has(k)) repetidos.add(l); vistos.add(k); });
  const usados = new Set();
  STATE.equipamentosClinicos.forEach(e => { if (e.serie) usados.add(e.serie.toUpperCase()); if (e.patrimonio) usados.add(e.patrimonio.toUpperCase()); });
  const jaCadastrados = [...vistos].filter(k => usados.has(k));
  return { series: [...new Set(linhas.map(l => l.toUpperCase()))].map(k => linhas.find(l => l.toUpperCase() === k)), repetidos: [...repetidos], jaCadastrados };
}

function atualizarContagemSeries() {
  const r = lerSeriesDigitadas();
  const box = document.getElementById('ne-contagem');
  if (box) box.innerHTML = `
    <span class="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-extrabold">${r.series.length} número${r.series.length === 1 ? '' : 's'} lido${r.series.length === 1 ? '' : 's'}</span>
    <span class="px-2.5 py-1 rounded-full ${r.repetidos.length ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-600'} font-extrabold">${r.repetidos.length} repetido${r.repetidos.length === 1 ? '' : 's'}</span>
    ${r.jaCadastrados.length ? `<span class="px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 font-extrabold">${r.jaCadastrados.length} já cadastrado${r.jaCadastrados.length === 1 ? '' : 's'}</span>` : ''}`;
  const bt = document.getElementById('ne-salvar-varios');
  if (bt) bt.textContent = r.series.length ? `Cadastrar os ${r.series.length} aparelhos` : 'Cadastrar aparelhos';
}

function nomeEquipPadronizado(nome) {
  // se já existe um aparelho com esse nome, usa a mesma escrita (para ficarem no mesmo grupo)
  const igual = STATE.equipamentosClinicos.find(e => normalizarBusca(e.nome) === normalizarBusca(nome));
  return igual ? igual.nome : nome;
}

function salvarVariosEquipamentos() {
  const nome = nomeEquipPadronizado((document.getElementById('ne-nome').value || '').trim().replace(/\s+/g, ' '));
  const categoria = (document.getElementById('ne-cat').value || '').trim() || 'Equipamento Clínico';
  const acessorios = (document.getElementById('ne-ace').value || '').trim() || 'Sem acessórios';
  if (!nome) { showToast('Informe o nome do equipamento.', 'erro'); return; }
  const r = lerSeriesDigitadas();
  if (!r.series.length) { showToast('Cole os números de série, um por linha.', 'erro'); return; }
  if (r.repetidos.length) { showToast(`Número repetido na lista: ${r.repetidos.slice(0, 3).join(', ')}.`, 'erro'); return; }
  if (r.jaCadastrados.length) { showToast(`Já cadastrado: ${r.jaCadastrados.slice(0, 3).join(', ')}${r.jaCadastrados.length > 3 ? '…' : ''}.`, 'erro'); return; }
  r.series.forEach(sn => STATE.equipamentosClinicos.push({ id: gerarId('eq-'), patrimonio: sn, serie: sn, nome, categoria, acessorios, status: 'disponivel' }));
  STATE.equipGruposAbertos = { ...(STATE.equipGruposAbertos || {}), [normalizarBusca(nome)]: true };
  fecharModal();
  renderApp();
  showToast(`✅ ${r.series.length} × ${nome} cadastrados e disponíveis no Balcão.`);
}

function salvarNovoEquipamento() {
  const nome = nomeEquipPadronizado((document.getElementById('ne-nome').value || '').trim().replace(/\s+/g, ' '));
  const patrimonio = (document.getElementById('ne-pat').value || '').trim().toUpperCase();
  const serie = (document.getElementById('ne-serie').value || '').trim();
  const categoria = (document.getElementById('ne-cat').value || '').trim() || 'Equipamento Clínico';
  const acessorios = (document.getElementById('ne-ace').value || '').trim() || 'Sem acessórios';
  if (!nome || (!patrimonio && !serie)) {
    showToast('Informe o nome e o patrimônio ou o nº de série.', 'erro');
    return;
  }
  const usado = v => v && STATE.equipamentosClinicos.some(e => [e.patrimonio, e.serie].some(x => x && x.toUpperCase() === v.toUpperCase()));
  if (usado(patrimonio)) { showToast(`Já existe um equipamento com o número ${patrimonio}.`, 'erro'); return; }
  if (usado(serie)) { showToast(`Já existe um equipamento com o nº de série ${serie}.`, 'erro'); return; }
  const novo = { id: gerarId('eq-'), patrimonio: patrimonio || serie, nome, categoria, acessorios, status: 'disponivel' };
  if (serie) novo.serie = serie;
  STATE.equipamentosClinicos.push(novo);
  fecharModal();
  renderApp();
  showToast(`✅ ${nome} (${codigoEquip(novo)}) cadastrado e disponível no Balcão.`);
}

// Cria um grupo sem sair do cadastro (o que já foi digitado continua lá)
function abrirNovoGrupoNoCadastro() {
  const caixa = document.getElementById('nm-grupo-novo');
  if (!caixa) return;
  caixa.classList.remove('hidden');
  const inp = document.getElementById('nm-grupo-nome');
  if (inp) { inp.value = ''; inp.focus(); }
}

function fecharNovoGrupoNoCadastro() {
  const caixa = document.getElementById('nm-grupo-novo');
  if (caixa) caixa.classList.add('hidden');
}

function criarGrupoNoCadastro() {
  const inp = document.getElementById('nm-grupo-nome');
  const nome = ((inp && inp.value) || '').trim().replace(/\s+/g, ' ');
  if (!nome) { showToast('Digite o nome do grupo.', 'erro'); if (inp) inp.focus(); return; }
  const sel = document.getElementById('nm-grupo');
  const existente = listaGruposMateriais().find(g => normalizarBusca(g) === normalizarBusca(nome));
  if (!existente) {
    STATE.gruposMateriais = [...(STATE.gruposMateriais || []), nome];
    agendarSincronizacao(300);
    if (sel) sel.insertAdjacentHTML('beforeend', `<option value="${escapeHtml(nome)}">${escapeHtml(nome)}</option>`);
    showToast(`Grupo "${nome}" criado e escolhido!`);
  } else {
    showToast(`O grupo "${existente}" já existe — foi escolhido.`, 'info');
  }
  if (sel) sel.value = existente || nome;
  fecharNovoGrupoNoCadastro();
}

// ---------------------------------------------------------------- JANELAS (MODAIS)
MODAIS['relatorio_saidas'] = function () {
    const lista = getDadosRelatorioSaidas();
    const totalUn = lista.reduce((a, b) => a + b.qtd, 0);
    const totalVal = lista.reduce((a, b) => a + b.qtd * b.custoUnit, 0);
    const setoresUnicos = ['Todos', ...Array.from(new Set(STATE.transacoes.filter(t => t.tipo === 'saida').map(t => t.setor)))];
    const pessoasUnicas = ['Todos', ...Array.from(new Set(STATE.transacoes.filter(t => t.tipo === 'saida').map(t => t.responsavel)))];

    return `
      <div class="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
        <div class="p-5 bg-[#530419] text-white flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 class="text-base font-black">📄 Relatório de Materiais que Saíram</h3>
            <p class="text-xs text-rose-100/85">Filtre por período, setor ou solicitante e exporte em PDF ou Excel</p>
          </div>
          <button type="button" onclick="fecharModal()" class="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-extrabold">✕ Fechar</button>
        </div>

        <div class="p-5 overflow-y-auto space-y-4 text-xs">
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div>
              <label class="block font-bold mb-1">Período</label>
              <select onchange="STATE.relatorioConfig.periodo=this.value;renderModal()" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white">
                <option value="hoje" ${STATE.relatorioConfig.periodo === 'hoje' ? 'selected' : ''}>Hoje (${DATA_HOJE_BR})</option>
                <option value="todos" ${STATE.relatorioConfig.periodo === 'todos' ? 'selected' : ''}>Todo o Histórico</option>
                <option value="intervalo" ${STATE.relatorioConfig.periodo === 'intervalo' ? 'selected' : ''}>Intervalo de Datas</option>
              </select>
            </div>
            <div>
              <label class="block font-bold mb-1">Agrupamento</label>
              <select onchange="STATE.relatorioConfig.modo=this.value;renderModal()" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white">
                <option value="lista" ${STATE.relatorioConfig.modo === 'lista' ? 'selected' : ''}>Lista Detalhada</option>
                <option value="material" ${STATE.relatorioConfig.modo === 'material' ? 'selected' : ''}>Somado por Material</option>
                <option value="setor" ${STATE.relatorioConfig.modo === 'setor' ? 'selected' : ''}>Somado por Setor</option>
              </select>
            </div>
            <div>
              <label class="block font-bold mb-1">Setor / Clínica</label>
              <select onchange="STATE.relatorioConfig.setor=this.value;renderModal()" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white">
                ${setoresUnicos.map(s => `<option value="${escapeHtml(s)}" ${STATE.relatorioConfig.setor === s ? 'selected' : ''}>${escapeHtml(s)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block font-bold mb-1">Quem Retirou</label>
              <select onchange="STATE.relatorioConfig.responsavel=this.value;renderModal()" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white">
                ${pessoasUnicas.map(p => `<option value="${escapeHtml(p)}" ${STATE.relatorioConfig.responsavel === p ? 'selected' : ''}>${escapeHtml(p)}</option>`).join('')}
              </select>
            </div>
          </div>

          ${STATE.relatorioConfig.periodo === 'intervalo' ? `
            <div class="grid grid-cols-2 gap-3">
              <div><label class="block font-bold mb-1">Data Inicial</label><input type="date" value="${STATE.relatorioConfig.dataInicio}" onchange="STATE.relatorioConfig.dataInicio=this.value;renderModal()" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
              <div><label class="block font-bold mb-1">Data Final</label><input type="date" value="${STATE.relatorioConfig.dataFim}" onchange="STATE.relatorioConfig.dataFim=this.value;renderModal()" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
            </div>
          ` : ''}

          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="font-extrabold text-slate-700">
              Registros: <span class="text-slate-900">${lista.length}</span> · Unidades retiradas: <span class="text-rose-700">${totalUn}</span> · Valor estimado: <span class="text-emerald-700">${formatBRL(totalVal)}</span>
            </div>
            <div class="flex flex-wrap gap-2">
              <button type="button" onclick="baixarPdfRelatorioSaidas()" class="px-4 py-2 rounded-xl bg-[#8b0a31] hover:bg-[#6d0726] text-white font-extrabold">📄 Baixar PDF</button>
              <button type="button" onclick="baixarCsvRelatorioSaidas()" class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold">📥 Baixar Excel (.CSV)</button>
              <button type="button" onclick="copiarTextoRelatorioSaidas()" class="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-extrabold">📋 Copiar Texto</button>
              <button type="button" onclick="imprimirRelatorioSaidas()" class="px-3.5 py-2 rounded-xl bg-slate-900 text-white font-extrabold">🖨️ Imprimir</button>
            </div>
          </div>

          <div class="overflow-x-auto border border-slate-200 rounded-xl">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <th class="py-2.5 px-3">Data/Hora</th>
                  <th class="py-2.5 px-3">Material</th>
                  <th class="py-2.5 px-3 text-center">Qtd</th>
                  <th class="py-2.5 px-3">Solicitante</th>
                  <th class="py-2.5 px-3">Setor</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${lista.map(t => `
                  <tr>
                    <td class="py-2.5 px-3 text-slate-500 whitespace-nowrap">${escapeHtml(t.dataHoraExtenso)}</td>
                    <td class="py-2.5 px-3 font-extrabold text-slate-900">${escapeHtml(t.materialNome)}</td>
                    <td class="py-2.5 px-3 text-center font-black text-rose-600">-${t.qtd}</td>
                    <td class="py-2.5 px-3 font-semibold">${escapeHtml(t.responsavel)}</td>
                    <td class="py-2.5 px-3 text-slate-600">${escapeHtml(t.setor)}</td>
                  </tr>
                `).join('') || '<tr><td colspan="5" class="p-6 text-center text-slate-500">Nenhuma saída encontrada para o filtro selecionado.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
};

MODAIS['novo_equipamento'] = function () {
    const varios = STATE.neModo === 'varios';
    const nomes = [...new Set(STATE.equipamentosClinicos.map(e => e.nome))];
    const campo = 'w-full rounded-xl border border-slate-300 px-3 py-2 font-bold';
    const aba = (modo, rot) => `<button type="button" onclick="STATE.neModo='${modo}';renderModal()" class="px-3.5 py-1.5 rounded-lg font-extrabold ${STATE.neModo === modo || (!STATE.neModo && modo === 'um') ? 'bg-white text-[#8b0a31] shadow' : 'text-rose-100 hover:text-white'}">${rot}</button>`;
    return `
      <div class="bg-white rounded-2xl shadow-2xl ${varios ? 'max-w-3xl' : 'max-w-lg'} w-full max-h-[92vh] flex flex-col overflow-hidden border border-slate-200 text-xs">
        <div class="px-5 py-4 bg-[#530419] text-white flex flex-wrap items-center justify-between gap-3">
          <div>
            <div class="text-[10px] uppercase tracking-[0.18em] font-bold text-rose-200/80">Novo equipamento</div>
            <h3 class="text-base font-black">${varios ? 'Cadastrar vários de uma vez' : 'Cadastrar um aparelho'}</h3>
          </div>
          <div class="flex items-center gap-2">
            <div class="flex rounded-xl bg-white/10 p-1">${aba('um', 'Um aparelho')}${aba('varios', 'Vários de uma vez')}</div>
            <button type="button" onclick="fecharModal()" aria-label="Fechar" class="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/30 font-black">✕</button>
          </div>
        </div>
        <datalist id="ne-nomes">${nomes.map(n => `<option value="${escapeHtml(n)}"></option>`).join('')}</datalist>
        ${varios ? `
          <div class="p-5 grid grid-cols-1 md:grid-cols-2 gap-5 overflow-y-auto">
            <div class="space-y-3">
              <div class="text-[10px] font-black uppercase tracking-wider text-slate-400">Igual para todos</div>
              <div><label class="block font-bold mb-1">Nome do equipamento *</label><input id="ne-nome" list="ne-nomes" type="text" placeholder="Ex.: Ultrassom Odontológico" class="${campo}" /></div>
              <div><label class="block font-bold mb-1">Categoria</label><input id="ne-cat" type="text" placeholder="Ex.: Periodontia" class="${campo}" /></div>
              <div><label class="block font-bold mb-1">Acessórios que acompanham</label><input id="ne-ace" type="text" placeholder="Ex.: Caneta, 3 pontas, pedal" class="${campo}" /></div>
              <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 leading-relaxed">Cada número da lista vira um aparelho separado, com seu próprio histórico, avarias e manutenção. Se o nome já existir, os novos entram no mesmo grupo.</div>
            </div>
            <div class="space-y-2">
              <label for="ne-series" class="block text-[10px] font-black uppercase tracking-wider text-slate-400">Números de série — um por linha</label>
              <textarea id="ne-series" rows="12" oninput="atualizarContagemSeries()" placeholder="SN-0001&#10;SN-0002&#10;SN-0003&#10;..." class="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-[12px] leading-relaxed"></textarea>
              <div id="ne-contagem" class="flex flex-wrap gap-1.5"><span class="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 font-extrabold">0 números lidos</span></div>
            </div>
          </div>
          <div class="px-5 pb-5 space-y-3">
            <div class="p-2.5 rounded-xl bg-orange-50 border border-orange-200 text-orange-800 font-semibold">Se algum número já estiver cadastrado ou repetido na lista, o sistema avisa e não deixa salvar.</div>
            <div class="flex justify-end gap-2">
              <button type="button" onclick="fecharModal()" class="px-4 py-2.5 rounded-xl bg-slate-100 font-bold">Cancelar</button>
              <button type="button" id="ne-salvar-varios" onclick="salvarVariosEquipamentos()" class="px-5 py-2.5 rounded-xl bg-[#8b0a31] text-white font-black">Cadastrar aparelhos</button>
            </div>
          </div>
        ` : `
          <div class="p-5 space-y-3 overflow-y-auto">
            <div><label class="block font-bold mb-1">Nome do equipamento *</label><input id="ne-nome" list="ne-nomes" type="text" placeholder="Ex.: Ultrassom Piezoelétrico..." class="${campo}" /></div>
            <div class="grid grid-cols-2 gap-2">
              <div><label class="block font-bold mb-1">Nº de série</label><input id="ne-serie" type="text" placeholder="Ex.: SN-0001" class="${campo} font-mono" /></div>
              <div><label class="block font-bold mb-1">Patrimônio</label><input id="ne-pat" type="text" placeholder="PAT-FPP-0500" class="${campo} font-mono" /></div>
            </div>
            <div class="text-[11px] text-slate-500 -mt-1">Preencha pelo menos um dos dois.</div>
            <div><label class="block font-bold mb-1">Categoria</label><input id="ne-cat" type="text" placeholder="Ex.: Endodontia, Periodontia, Peça de Mão..." class="${campo}" /></div>
            <div><label class="block font-bold mb-1">Acessórios a conferir na saída e na volta</label><input id="ne-ace" type="text" placeholder="Ex.: Cabo, pedal, 3 pontas, estojo..." class="${campo}" /></div>
            <div class="flex justify-end gap-2 pt-2">
              <button type="button" onclick="fecharModal()" class="px-4 py-2.5 rounded-xl bg-slate-100 font-bold">Cancelar</button>
              <button type="button" onclick="salvarNovoEquipamento()" class="px-5 py-2.5 rounded-xl bg-[#8b0a31] text-white font-black">Salvar equipamento</button>
            </div>
          </div>
        `}
      </div>
    `;
};

MODAIS['novo_material'] = function () {
    return `
      <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-5 space-y-3 border border-slate-200 text-xs">
        <div class="flex items-center justify-between">
          <h3 class="text-base font-black text-slate-900">+ Cadastrar Novo Material</h3>
          <button type="button" onclick="fecharModal()" class="text-slate-400 hover:text-slate-700 font-bold">✕</button>
        </div>
        <div class="grid grid-cols-3 gap-2">
          <div class="col-span-2"><label class="block font-bold mb-1">Nome do Material *</label><input id="nm-nome" type="text" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
          <div><label class="block font-bold mb-1">Código</label><input id="nm-cod" type="text" placeholder="ODO-010" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono font-bold" /></div>
        </div>
        <div><label for="nm-barras" class="block font-bold mb-1">Código de barras <span class="font-semibold text-slate-400">(opcional — clique aqui e passe o leitor na embalagem)</span></label><input id="nm-barras" type="text" autocomplete="off" onkeydown="if(event.key==='Enter')event.preventDefault()" placeholder="▮▯▮ 7891234567890" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono font-bold" /></div>
        <div class="grid grid-cols-3 gap-2">
          <div><label class="block font-bold mb-1">Grupo</label><select id="nm-grupo" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white">${opcoesGruposMateriais(listaGruposMateriais()[0])}</select><button type="button" id="nm-grupo-abrir" onclick="abrirNovoGrupoNoCadastro()" class="mt-1 text-[11px] font-bold text-[#8b0a31] hover:underline">+ Novo grupo</button></div>
          <div><label class="block font-bold mb-1">Unidade</label><input id="nm-un" type="text" value="Pacote" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
          <div><label class="block font-bold mb-1">Estoque Mín.</label><input id="nm-min" type="number" value="10" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
        </div>
        <div id="nm-grupo-novo" class="hidden p-3 rounded-xl bg-rose-50/60 border border-rose-200 space-y-2">
          <label for="nm-grupo-nome" class="block font-bold text-slate-800">Nome do novo grupo</label>
          <div class="flex gap-2">
            <input id="nm-grupo-nome" type="text" placeholder="Ex.: Radiologia" onkeydown="if(event.key==='Enter'){event.preventDefault();criarGrupoNoCadastro()}if(event.key==='Escape'){event.stopPropagation();fecharNovoGrupoNoCadastro()}" class="flex-1 rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white" />
            <button type="button" onclick="criarGrupoNoCadastro()" class="px-4 py-2 rounded-xl bg-[#8b0a31] text-white font-extrabold">Criar</button>
            <button type="button" onclick="fecharNovoGrupoNoCadastro()" class="px-3 py-2 rounded-xl bg-white border border-slate-300 font-bold text-slate-600">Cancelar</button>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div><div class="flex items-center justify-between mb-1"><label for="nm-prat" class="font-bold">Prateleira / Local</label><button type="button" onclick="fecharModal();switchTab('est_locais')" class="text-[11px] font-bold text-[#8b0a31] hover:underline">Gerenciar locais</button></div><input id="nm-prat" type="text" list="nm-locais" autocomplete="off" placeholder="${STATE.locais.length ? 'Digite para procurar o local...' : 'Ex.: ALM-A1'}" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /><datalist id="nm-locais">${opcoesDatalistLocais()}</datalist></div>
          <div><label class="block font-bold mb-1">Custo Unitário (R$)</label><input id="nm-custo" type="number" step="0.01" value="25.00" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
        </div>
        <div class="grid grid-cols-3 gap-2">
          <div><label class="block font-bold mb-1">Saldo Inicial</label><input id="nm-qtd" type="number" value="0" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
          <div><label class="block font-bold mb-1">Lote</label><input id="nm-lote" type="text" value="L-${ANO_ATUAL}-INI" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono font-bold" /></div>
          <div><label class="block font-bold mb-1">Validade</label><input id="nm-val" type="date" value="" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <button type="button" onclick="fecharModal()" class="px-4 py-2 rounded-xl bg-slate-100 font-bold">Cancelar</button>
          <button type="button" onclick="salvarNovoMaterial()" class="px-4 py-2 rounded-xl bg-[#8b0a31] text-white font-extrabold">Salvar Material</button>
        </div>
      </div>
    `;
};

MODAIS['nova_entrada'] = function () {
    const matPadrao = STATE.modalDados ? STATE.modalDados.matId : '';
    return `
      <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-5 space-y-3 border border-slate-200 text-xs">
        <div class="flex items-center justify-between">
          <h3 class="text-base font-black text-slate-900">📦 Registrar Entrada no Estoque</h3>
          <button type="button" onclick="fecharModal()" class="text-slate-400 hover:text-slate-700 font-bold">✕</button>
        </div>
        <div>
          <label class="block font-bold mb-1">Material</label>
          <select id="ne-mat" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white">
            ${STATE.materiais.map(m => `<option value="${m.id}" ${m.id === matPadrao ? 'selected' : ''}>${escapeHtml(m.nome)} (Atual: ${getSaldoTotal(m)})</option>`).join('')}
          </select>
        </div>
        <div class="grid grid-cols-3 gap-2">
          <div><label class="block font-bold mb-1">Qtd Entrada</label><input id="ne-qtd" type="number" min="1" value="10" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-extrabold" /></div>
          <div><label class="block font-bold mb-1">Lote</label><input id="ne-lote" type="text" value="L-${ANO_ATUAL}-ENT" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono font-bold" /></div>
          <div><label class="block font-bold mb-1">Validade</label><input id="ne-val" type="date" value="" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div><label class="block font-bold mb-1">Custo Unit. (R$)</label><input id="ne-custo" type="number" step="0.01" value="0" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
          <div><label class="block font-bold mb-1">NF-e / Documento</label><input id="ne-origem" type="text" value="NF-e Avulsa" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
        </div>
        <div>
          <label class="block font-bold mb-1">Fornecedor</label>
          <input id="ne-forn" type="text" value="Dinâmica Química" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" />
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <button type="button" onclick="fecharModal()" class="px-4 py-2 rounded-xl bg-slate-100 font-bold">Cancelar</button>
          <button type="button" onclick="confirmarNovaEntrada()" class="px-4 py-2 rounded-xl bg-emerald-600 text-white font-extrabold">✅ Confirmar Entrada</button>
        </div>
      </div>
    `;
};

// ---------------------------------------------------------------- CONSERTO DE EQUIPAMENTO
// "Consertado": abre uma janela para descrever o reparo antes de liberar o aparelho.
function liberarEquipamentoManutencao(eqId) {
  const eq = STATE.equipamentosClinicos.find(e => e.id === eqId);
  if (!eq) return;
  abrirModal('liberar_manutencao', eq);
  setTimeout(() => { const o = document.getElementById('lm-desc'); if (o) o.focus(); }, 30);
}

function confirmarLiberacaoManutencao(eqId) {
  const eq = STATE.equipamentosClinicos.find(e => e.id === eqId);
  if (!eq) return;
  const descricao = ((document.getElementById('lm-desc') || {}).value || '').trim();
  const registro = {
    data: `${DATA_HOJE_BR} ${getHoraAtual()}`,
    descricao: descricao || 'Liberado após reparo (sem descrição).',
    responsavel: STATE.operadorAtual
  };
  eq.historicoReparos = [registro, ...(eq.historicoReparos || [])];
  eq.ultimoReparo = registro;
  eq.status = 'disponivel';
  fecharModal();
  renderApp();
  showToast(`${eq.nome} liberado da manutenção e disponível no balcão!`);
}

MODAIS['liberar_manutencao'] = function () {
  const eq = STATE.modalDados;
  const anteriores = (eq.historicoReparos || []).slice(0, 3);
  return `
    <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-5 space-y-4 border border-slate-200 text-xs">
      <div class="flex items-center justify-between">
        <h3 class="text-base font-black text-slate-900">🔧 Equipamento Consertado</h3>
        <button type="button" onclick="fecharModal()" class="text-slate-400 hover:text-slate-700 font-bold">✕</button>
      </div>
      <div class="p-3 rounded-xl bg-amber-50 border border-amber-200">
        <div class="font-extrabold text-slate-900">${escapeHtml(eq.nome)}</div>
        <div class="font-mono text-[11px] text-amber-900">${escapeHtml(codigoEquip(eq))}</div>
      </div>
      <div>
        <label class="block font-bold mb-1">Descrição do conserto</label>
        <textarea id="lm-desc" rows="3" onkeydown="if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)){confirmarLiberacaoManutencao('${escapeHtml(eq.id)}')}" placeholder="Ex.: trocado o cabo de força, ponteira substituída, testado e funcionando..." class="w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold"></textarea>
        <p class="text-[11px] text-slate-500 mt-1">Opcional. Fica registrado no histórico de reparos do aparelho.</p>
      </div>
      ${anteriores.length ? `
        <div class="space-y-1">
          <div class="font-black text-slate-700">Reparos anteriores</div>
          ${anteriores.map(r => `<div class="text-slate-600"><strong>${escapeHtml(r.data)}</strong> · ${escapeHtml(r.responsavel || '')} — ${escapeHtml(r.descricao)}</div>`).join('')}
        </div>` : ''}
      <div class="flex justify-end gap-2">
        <button type="button" onclick="fecharModal()" class="px-4 py-2 rounded-xl bg-slate-100 font-bold">Cancelar</button>
        <button type="button" onclick="confirmarLiberacaoManutencao('${escapeHtml(eq.id)}')" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold">✅ Liberar Equipamento</button>
      </div>
    </div>
  `;
};
