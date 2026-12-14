/* =============================================================================
   COMPRAS.JS — Compras & Financeiro (separado do Almoxarifado)
   Cotações, mapa comparativo, aprovação por PIN / cargo superior (conferida
   no SERVIDOR), PDF do mapa, notas fiscais, variação de preços e fornecedores.
   Quando uma NF-e é lançada, a entrada no estoque usa as regras do comum.js.
   ============================================================================= */

function salvarQtdCotacaoSilenciosa(cotId, idx, val) {
  const cot = STATE.cotacoes.find(c => c.id === cotId);
  if (!cot || !cot.itens[idx]) return;
  cot.itens[idx].qtd = Math.max(1, Number(val) || 1);
  agendarSincronizacao(800);
}

function atualizarQtdCotacao(cotId, idx, val) {
  salvarQtdCotacaoSilenciosa(cotId, idx, val);
  renderApp();
}

// Remove um item específico da cotação pendente

function removerItemCotacao(cotId, idx) {
  const cot = STATE.cotacoes.find(c => c.id === cotId);
  if (!cot || !cot.itens[idx]) return;
  if (cot.itens.length <= 1) {
    showToast('A cotação precisa manter pelo menos 1 item.', 'erro');
    return;
  }
  const nomeItem = cot.itens[idx].nome;
  cot.itens.splice(idx, 1);
  renderApp();
  showToast(`Item "${nomeItem}" removido da cotação.`, 'info');
}

// Salva o preço digitado em tempo real sem destruir o foco do campo

function salvarPrecoCotacaoSilencioso(cotId, idx, fIdx, val) {
  const cot = STATE.cotacoes.find(c => c.id === cotId);
  if (!cot || !cot.itens[idx]) return;
  const it = cot.itens[idx];
  const forn = cot.fornecedores[fIdx];
  const parsed = parseFloat(String(val).replace(',', '.'));
  it.precos[forn] = Math.max(0, isNaN(parsed) ? 0 : parsed);

  // Recalcula automaticamente o melhor preço válido (> 0)
  let melhorForn = '';
  let menorVal = Infinity;
  cot.fornecedores.forEach(f => {
    const p = Number(it.precos[f]) || 0;
    if (p > 0 && p < menorVal) {
      menorVal = p;
      melhorForn = f;
    }
  });
  it.ganhador = melhorForn;
  agendarSincronizacao(800);
}

function atualizarPrecoCotacao(cotId, idx, fIdx, val) {
  salvarPrecoCotacaoSilencioso(cotId, idx, fIdx, val);
  renderApp();
}

function criarNovaCotacao() {
  abrirModal('nova_cotacao');
}

function salvarNovaCotacao() {
  const titulo = (document.getElementById('nc-titulo').value || '').trim();
  const f1 = (document.getElementById('nc-f1').value || 'Dental Cremer').trim();
  const f2 = (document.getElementById('nc-f2').value || 'Dental Speed').trim();
  const f3 = (document.getElementById('nc-f3').value || 'Dinâmica Química').trim();
  const matId = document.getElementById('nc-mat').value;
  const qtd = Math.max(1, Number(document.getElementById('nc-qtd').value) || 1);
  const mat = STATE.materiais.find(m => m.id === matId);

  if (!titulo || !mat) {
    showToast('Informe o título da cotação e o item inicial.', 'erro');
    return;
  }

  const id = proximoNumero(`COT-${ANO_ATUAL}-`, 3, STATE.cotacoes.map(x => x.id));
  // fornecedores repetidos (mesmo nome) entram uma vez só
  const fornecedores = [];
  [f1, f2, f3].filter(Boolean).forEach(f => {
    if (!fornecedores.some(x => normalizarBusca(x) === normalizarBusca(f))) fornecedores.push(f);
  });
  const precos = {};
  fornecedores.forEach(f => {
    precos[f] = 0;
  });

  STATE.cotacoes.unshift({
    id,
    titulo,
    status: 'pendente',
    fornecedores,
    itens: [{ matId: mat.id, nome: mat.nome, qtd, precos, ganhador: '' }]
  });
  STATE.cotacaoSelecionadaId = id;
  STATE.tabAtiva = 'fin_cot_pendentes';
  fecharModal();
  renderApp();
  showToast(`Cotação ${id} criada e aberta em Cotações Pendentes!`);
}

function adicionarItemCotacao(cotId, matId) {
  const cot = STATE.cotacoes.find(c => c.id === cotId);
  if (!cot) return;
  if (!matId) {
    const sel = document.getElementById(`cot-add-mat-${cotId}`);
    matId = sel ? sel.value : '';
  }
  const mat = STATE.materiais.find(m => m.id === matId);
  if (!mat) {
    showToast('Escolha um material da lista.', 'erro');
    return;
  }
  if (cot.itens.some(it => it.matId === mat.id)) {
    showToast(`"${mat.nome}" já está nesta cotação — é só ajustar a quantidade.`, 'info');
    return;
  }
  STATE.cotBuscaMat = '';

  const precos = {};
  cot.fornecedores.forEach(f => {
    precos[f] = 0;
  });
  cot.itens.push({
    matId: mat.id,
    nome: mat.nome,
    qtd: 1,
    precos,
    ganhador: ''
  });
  renderApp();
  showToast(`"${mat.nome}" incluído com preço zerado!`);
}

function zerarPrecosCotacao(cotId) {
  const cot = STATE.cotacoes.find(c => c.id === cotId);
  if (!cot) return;
  cot.itens.forEach(it => {
    cot.fornecedores.forEach(f => {
      it.precos[f] = 0;
    });
    it.ganhador = '';
  });
  renderApp();
  showToast('Todos os preços da cotação foram zerados!', 'info');
}

function adicionarFornecedorCotacao(cotId, nomeDireto) {
  const cot = STATE.cotacoes.find(c => c.id === cotId);
  if (!cot) return;
  let nomeForn = nomeDireto;
  if (nomeForn === undefined) {
    const inp = document.getElementById(`cot-add-forn-${cotId}`);
    nomeForn = inp ? inp.value : '';
  }
  nomeForn = String(nomeForn || '').trim();
  if (!nomeForn) {
    showToast('Digite ou selecione o nome do fornecedor.', 'erro');
    return;
  }
  if (cot.fornecedores.some(f => normalizarBusca(f) === normalizarBusca(nomeForn))) {
    showToast(`O fornecedor "${nomeForn}" já está nesta cotação.`, 'info');
    return;
  }
  cot.fornecedores.push(nomeForn);
  cot.itens.forEach(it => {
    it.precos[nomeForn] = 0;
  });
  STATE.cotBuscaForn = '';
  renderApp();
  showToast(`Fornecedor "${nomeForn}" adicionado à cotação!`);
}

// Remove um fornecedor apenas desta cotação (sem apagar do cadastro geral)

function removerFornecedorCotacao(cotId, fIdx) {
  const cot = STATE.cotacoes.find(c => c.id === cotId);
  if (!cot || cot.status !== 'pendente') return;
  if (cot.fornecedores.length <= 1) {
    showToast('A cotação precisa manter pelo menos 1 fornecedor.', 'erro');
    return;
  }
  const nomeForn = cot.fornecedores[fIdx];
  if (!nomeForn) return;

  cot.fornecedores.splice(fIdx, 1);
  cot.itens.forEach(it => {
    delete it.precos[nomeForn];
    if (it.ganhador === nomeForn) {
      let melhorForn = '';
      let menorVal = Infinity;
      cot.fornecedores.forEach(f => {
        const p = Number(it.precos[f]) || 0;
        if (p > 0 && p < menorVal) {
          menorVal = p;
          melhorForn = f;
        }
      });
      it.ganhador = melhorForn;
    }
  });

  renderApp();
  showToast(`"${nomeForn}" retirado desta cotação (continua salvo em Fornecedores).`, 'info');
}

function escolherGanhadorItem(cotId, idx, fIdx) {
  const cot = STATE.cotacoes.find(c => c.id === cotId);
  if (!cot || !cot.itens[idx]) return;
  cot.itens[idx].ganhador = cot.fornecedores[fIdx];
  renderApp();
}

function selecionarMenorPrecoTodos(cotId) {
  const cot = STATE.cotacoes.find(c => c.id === cotId);
  if (!cot) return;
  cot.itens.forEach(it => {
    let melhorForn = '';
    let menorVal = Infinity;
    cot.fornecedores.forEach(f => {
      const p = Number(it.precos[f]) || 0;
      if (p > 0 && p < menorVal) {
        menorVal = p;
        melhorForn = f;
      }
    });
    it.ganhador = melhorForn;
  });
  renderApp();
  showToast('Menor preço válido selecionado em todos os itens!');
}

function selecionarFornecedorUnicoCotacao(cotId, fIdx) {
  const cot = STATE.cotacoes.find(c => c.id === cotId);
  if (!cot) return;
  const forn = cot.fornecedores[fIdx];
  cot.itens.forEach(it => {
    it.ganhador = forn;
  });
  renderApp();
  showToast(`Todos os itens atribuídos a ${forn}!`);
}

function abrirModalPinAprovacao(cotId) {
  const cot = STATE.cotacoes.find(c => c.id === cotId);
  if (!cot) return;
  abrirModal('aprovar_cotacao', { cotId, modo: 'pin' });
}

async function confirmarAprovacaoCotacao(cotId, modo) {
  const cot = STATE.cotacoes.find(c => c.id === cotId);
  if (!cot || cot.status !== 'pendente') return;
  const corpo = { modo };
  if (modo === 'pin') {
    corpo.pin = (document.getElementById('ap-pin').value || '').trim();
    corpo.obs = (document.getElementById('ap-obs-pin').value || '').trim();
    if (!corpo.pin) { showToast('Digite o PIN institucional.', 'erro'); return; }
  } else {
    corpo.cargo = document.getElementById('ap-cargo').value;
    corpo.nome = (document.getElementById('ap-nome-sup').value || '').trim();
    corpo.codigo = (document.getElementById('ap-cod-sup').value || '').trim();
    corpo.obs = (document.getElementById('ap-obs-sup').value || '').trim();
    if (!corpo.nome) { showToast('Informe o nome da autoridade superior que aprovou.', 'erro'); return; }
    if (!corpo.codigo) { showToast('Digite o código de autorização superior.', 'erro'); return; }
  }
  if (!cot.itens.some(it => it.ganhador && Number(it.precos[it.ganhador]) > 0)) {
    showToast('Escolha o fornecedor ganhador de pelo menos um item antes de aprovar.', 'erro');
    return;
  }
  const botoes = document.querySelectorAll('#modal-root button');
  botoes.forEach(b => { b.disabled = true; });
  try {
    await sincronizarAgora(); // garante que o servidor tem os preços e ganhadores atuais
    const resp = await _api('/api/cotacoes/' + encodeURIComponent(cotId) + '/aprovar', { method: 'POST', body: corpo });
    _aplicarAlteracoes(resp);
    fecharModal();
    STATE.tabAtiva = 'fin_cot_aprovadas';
    renderApp();
    showToast(`Cotação ${cotId} aprovada com sucesso!`);
  } catch (e) {
    botoes.forEach(b => { b.disabled = false; });
    showToast(e.message || 'Não foi possível aprovar.', 'erro');
  }
}

function abrirPreviewPdfCotacao(cotId) {
  const cot = STATE.cotacoes.find(c => c.id === cotId);
  if (!cot) return;
  abrirModal('pdf_cotacao_presencial', cot);
}

function baixarPdfCotacaoPresencial(cotId) {
  const cot = STATE.cotacoes.find(c => c.id === cotId);
  if (!cot) return;
  if (!window.jspdf || !window.jspdf.jsPDF) {
    showToast('Biblioteca de PDF carregando, aguarde 1 segundo.', 'erro');
    return;
  }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  const marginX = 10;
  const pageW = 210;
  const contentW = pageW - marginX * 2; // 190mm

  // 1. Cabeçalho institucional idêntico ao visual do sistema (escuro -> vinho FPP)
  const steps = 24;
  const stepW = contentW / steps;
  for (let s = 0; s < steps; s++) {
    const t = s / (steps - 1);
    const r = Math.round(24 + t * (83 - 24));
    const g = Math.round(15 + t * (4 - 15));
    const b = Math.round(29 + t * (25 - 29));
    doc.setFillColor(r, g, b);
    doc.rect(marginX + s * stepW, 10, stepW + 0.3, 25, 'F');
  }
  // Bordas arredondadas e faixa inferior vinho
  doc.setFillColor(173, 8, 56);
  doc.rect(marginX, 33.5, contentW, 1.8, 'F');

  // Brasão minimalista FPP em branco no cabeçalho
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.55);
  doc.roundedRect(marginX + 5, 14.5, 12, 14, 1.8, 1.8, 'S');
  doc.line(marginX + 8, 19, marginX + 14, 19);
  doc.line(marginX + 8, 22, marginX + 14, 22);
  doc.line(marginX + 8, 25, marginX + 12, 25);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('Faculdade Paulo Picanço', marginX + 21, 20.5);
  doc.setFontSize(6.8);
  doc.setTextColor(244, 63, 94);
  doc.text('M A P A   D E   C O T A Ç Ã O', marginX + 21, 26);

  doc.setTextColor(253, 164, 175);
  doc.setFontSize(6.5);
  doc.setFont('helvetica', 'bold');
  doc.text('COTAÇÃO', pageW - marginX - 5, 16, { align: 'right' });

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(9.5);
  const tituloHeader = `${cot.id} · ${cot.titulo}`;
  doc.text(tituloHeader.length > 52 ? tituloHeader.slice(0, 50) + '...' : tituloHeader, pageW - marginX - 5, 21.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(226, 232, 240);
  doc.text(`${DATA_HOJE_BR}, ${getHoraAtual()}`, pageW - marginX - 5, 27, { align: 'right' });

  const totalGeral = cot.itens.reduce((acc, it) => acc + it.qtd * (it.ganhador ? (Number(it.precos[it.ganhador]) || 0) : 0), 0);

  // 2. Dois cartões superiores com faixa vinho no topo (idênticos ao preview)
  const cardW = (contentW - 6) / 2;
  const card1X = marginX;
  const card2X = marginX + cardW + 6;
  const cardY = 40;
  const cardH = 19;

  [card1X, card2X].forEach(cx => {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.35);
    doc.roundedRect(cx, cardY, cardW, cardH, 2.2, 2.2, 'FD');
    doc.setFillColor(173, 8, 56);
    doc.rect(cx + 0.5, cardY, cardW - 1, 1.2, 'F');
  });

  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.text('ITENS COTADOS', card1X + 4.5, cardY + 5.5);
  doc.text('TOTAL PREVISTO', card2X + 4.5, cardY + 5.5);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(14);
  doc.text(String(cot.itens.length), card1X + 4.5, cardY + 12.5);
  doc.text(formatBRL(totalGeral), card2X + 4.5, cardY + 12.5);

  doc.setTextColor(148, 163, 184);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.text(`${cot.fornecedores.length} fornecedor(es)`, card1X + 4.5, cardY + 16.8);
  doc.text('melhor preço por item', card2X + 4.5, cardY + 16.8);

  // 3. Título da seção Mapa de Preços
  doc.setFillColor(173, 8, 56);
  doc.rect(marginX, 64, 1.2, 4.2, 'F');
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('Mapa de preços', marginX + 3, 67.3);

  // 4. Tabela principal com larguras calibradas para não quebrar valores R$
  const numForns = cot.fornecedores.length;
  const melhorColIdx = 3 + numForns;
  const totalColIdx = 4 + numForns;
  const fornColW = numForns >= 5 ? 18.5 : numForns === 4 ? 20.5 : 24;

  const columnStyles = {
    0: { cellWidth: 'auto', halign: 'left', fontStyle: 'bold', textColor: [15, 23, 42] },
    1: { cellWidth: 9, halign: 'center', fontStyle: 'bold', textColor: [15, 23, 42] },
    2: { cellWidth: 13, halign: 'center', textColor: [100, 116, 139] },
    [melhorColIdx]: { cellWidth: 25, halign: 'center', fillColor: [255, 241, 242] },
    [totalColIdx]: { cellWidth: 22, halign: 'right', fontStyle: 'bold', textColor: [15, 23, 42] }
  };
  cot.fornecedores.forEach((_, fIdx) => {
    columnStyles[3 + fIdx] = { cellWidth: fornColW, halign: 'right', textColor: [71, 85, 105] };
  });

  const head = [[
    'PRODUTO',
    'QTD',
    'EST.',
    ...cot.fornecedores.map(f => f.toUpperCase()),
    'MELHOR PREÇO',
    'TOTAL'
  ]];

  const body = cot.itens.map(it => {
    const mat = STATE.materiais.find(m => m.id === it.matId);
    const est = mat ? getSaldoTotal(mat) : 0;
    const unit = it.ganhador ? (Number(it.precos[it.ganhador]) || 0) : 0;
    const sub = it.qtd * unit;
    return [
      it.nome,
      String(it.qtd),
      String(est),
      ...cot.fornecedores.map(f => (Number(it.precos[f]) > 0 ? formatBRL(it.precos[f]) : '-')),
      it.ganhador && unit > 0 ? `${formatBRL(unit)}\n${it.ganhador.toUpperCase()}` : '-\nA DEFINIR',
      formatBRL(sub)
    ];
  });

  // Linha de rodapé escuro TOTAL GERAL igual ao modelo institucional
  const footRow = new Array(5 + numForns).fill('');
  footRow[melhorColIdx] = 'TOTAL GERAL';
  footRow[totalColIdx] = formatBRL(totalGeral);

  doc.autoTable({
    startY: 70,
    margin: { left: marginX, right: marginX },
    tableWidth: contentW,
    head,
    body,
    foot: [footRow],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 6.8,
      cellPadding: { top: 2.3, right: 1.8, bottom: 2.3, left: 1.8 },
      lineColor: [226, 232, 240],
      lineWidth: 0.25,
      valign: 'middle',
      overflow: 'linebreak'
    },
    headStyles: {
      fillColor: [24, 15, 29],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 6.3,
      halign: 'center'
    },
    footStyles: {
      fillColor: [24, 15, 29],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.2
    },
    alternateRowStyles: {
      fillColor: [250, 251, 253]
    },
    columnStyles,
    didParseCell: function (data) {
      if (data.section === 'head') {
        if (data.column.index === 0) data.cell.styles.halign = 'left';
        if (data.column.index === totalColIdx) data.cell.styles.halign = 'right';
        if (data.column.index === melhorColIdx) {
          data.cell.styles.fillColor = [173, 8, 56];
          data.cell.styles.textColor = [255, 255, 255];
        }
      }
      if (data.section === 'body') {
        const item = cot.itens[data.row.index];
        if (!item) return;
        if (data.column.index >= 3 && data.column.index < melhorColIdx) {
          const fornNome = cot.fornecedores[data.column.index - 3];
          const p = Number(item.precos[fornNome]) || 0;
          if (item.ganhador === fornNome && p > 0) {
            data.cell.styles.textColor = [173, 8, 56];
            data.cell.styles.fontStyle = 'bold';
          }
        }
        if (data.column.index === melhorColIdx) {
          data.cell.styles.fillColor = [255, 241, 242];
          data.cell.styles.textColor = [173, 8, 56];
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.fontSize = 6.3;
        }
      }
      if (data.section === 'foot') {
        if (data.column.index === melhorColIdx) data.cell.styles.halign = 'right';
        if (data.column.index === totalColIdx) data.cell.styles.halign = 'right';
      }
    }
  });

  let curY = doc.lastAutoTable.finalY + 7;

  // 5. Resumo "Valor ganho por fornecedor (itens vencidos)" com barras de desempenho
  const porForn = {};
  cot.itens.forEach(it => {
    const g = it.ganhador;
    const unit = g ? (Number(it.precos[g]) || 0) : 0;
    if (!g || unit <= 0) return;
    if (!porForn[g]) porForn[g] = { itens: 0, valor: 0 };
    porForn[g].itens += 1;
    porForn[g].valor += it.qtd * unit;
  });
  const listaGanhadores = Object.keys(porForn).sort((a, b) => porForn[b].valor - porForn[a].valor);

  if (listaGanhadores.length > 0) {
    const neededH = 18 + listaGanhadores.length * 8 + 52;
    if (curY + neededH > 282) {
      doc.addPage();
      curY = 14;
    }

    doc.setFillColor(173, 8, 56);
    doc.rect(marginX, curY, 1.2, 4.2, 'F');
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.text('Valor ganho por fornecedor (itens vencidos)', marginX + 3, curY + 3.3);
    curY += 6;

    doc.autoTable({
      startY: curY,
      margin: { left: marginX, right: marginX },
      tableWidth: contentW,
      head: [['FORNECEDOR', 'ITENS GANHOS', 'DESEMPENHO', 'VALOR GANHO']],
      body: listaGanhadores.map((f, idx) => [
        `${idx + 1}º  ${f}`,
        String(porForn[f].itens),
        '',
        formatBRL(porForn[f].valor)
      ]),
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.2,
        cellPadding: 2.5,
        lineColor: [226, 232, 240],
        lineWidth: 0.25,
        valign: 'middle'
      },
      headStyles: {
        fillColor: [24, 15, 29],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 6.5
      },
      columnStyles: {
        0: { cellWidth: 62, fontStyle: 'bold', textColor: [15, 23, 42] },
        1: { cellWidth: 28, halign: 'center', fontStyle: 'bold' },
        2: { cellWidth: 68 },
        3: { cellWidth: 32, halign: 'right', fontStyle: 'bold', textColor: [15, 23, 42] }
      },
      didDrawCell: function (data) {
        if (data.section === 'body' && data.column.index === 2) {
          const fNome = listaGanhadores[data.row.index];
          const pct = totalGeral > 0 ? Math.min(1, porForn[fNome].valor / totalGeral) : 0;
          const barX = data.cell.x + 4;
          const barY = data.cell.y + data.cell.height / 2 - 1.3;
          const barW = data.cell.width - 8;
          doc.setFillColor(226, 232, 240);
          doc.roundedRect(barX, barY, barW, 2.6, 1.3, 1.3, 'F');
          if (pct > 0) {
            doc.setFillColor(173, 8, 56);
            doc.roundedRect(barX, barY, Math.max(2.6, barW * pct), 2.6, 1.3, 1.3, 'F');
          }
        }
      }
    });
    curY = doc.lastAutoTable.finalY + 7;
  }

  if (curY + 46 > 282) {
    doc.addPage();
    curY = 14;
  }

  // 6. Barra dividida "Total previsto para compra" (rosa claro à esquerda + vinho sólido à direita)
  doc.setFillColor(173, 8, 56);
  doc.rect(marginX, curY, 1.2, 4.2, 'F');
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.text('Total previsto da compra (melhor preço)', marginX + 3, curY + 3.3);
  curY += 6;

  const rightPillW = 58;
  const leftPillW = contentW - rightPillW;
  doc.setFillColor(255, 241, 242);
  doc.setDrawColor(254, 205, 211);
  doc.roundedRect(marginX, curY, contentW, 11.5, 2.5, 2.5, 'FD');

  doc.setFillColor(173, 8, 56);
  doc.rect(marginX + leftPillW, curY, rightPillW, 11.5, 'F');

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('Total previsto para compra', marginX + 5, curY + 7.3);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(11.5);
  doc.text(formatBRL(totalGeral), pageW - marginX - 5, curY + 7.5, { align: 'right' });

  // 7. Quadro de Assinatura Presencial
  const boxY = curY + 16;
  doc.setDrawColor(148, 163, 184);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(marginX, boxY, contentW, 27, 2.5, 2.5, 'FD');

  doc.setTextColor(83, 4, 25);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.text('AUTORIZAÇÃO PRESENCIAL — DIREÇÃO / CARGO SUPERIOR', marginX + 4.5, boxY + 5.8);

  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text('[   ] APROVADO PARA COMPRA       [   ] APROVADO COM RESSALVAS       [   ] REVISAR VALORES', marginX + 4.5, boxY + 11.5);
  doc.text(`Data: ____/____/${ANO_ATUAL}      Cargo Superior: ___________________________________________`, marginX + 4.5, boxY + 17.5);
  doc.text('Assinatura e Carimbo: ______________________________________________________________', marginX + 4.5, boxY + 23.5);

  // Rodapé institucional
  const footY = 289;
  doc.setDrawColor(173, 8, 56);
  doc.setLineWidth(0.5);
  doc.line(marginX, footY - 4, pageW - marginX, footY - 4);
  doc.setTextColor(100, 116, 139);
  doc.setFontSize(6.8);
  doc.text('Faculdade Paulo Picanço · Sistema de Cotações', marginX, footY);
  doc.text(`Gerado em ${DATA_HOJE_BR}, ${getHoraAtual()}`, pageW - marginX, footY, { align: 'right' });

  doc.save(`mapa-cotacao-${cot.id}.pdf`);
  showToast(`PDF do Mapa ${cot.id} baixado com sucesso!`);
}

// ===== Buscas da cotação (material e fornecedor) =====
function buscaCotacaoHtml(cotId, tipo) {
  const mat = tipo === 'mat';
  const valor = mat ? (STATE.cotBuscaMat || '') : (STATE.cotBuscaForn || '');
  return `
    <div class="relative">
      <div class="flex items-center gap-2 rounded-xl border-2 border-slate-300 focus-within:border-[#8b0a31] bg-white px-3">
        <span class="text-sm">${mat ? '📦' : '🏢'}</span>
        <input id="cot-busca-${tipo}-${cotId}" type="text" autocomplete="off" value="${escapeHtml(valor)}"
          placeholder="${mat ? 'Adicionar material: digite nome, código ou código de barras...' : 'Adicionar fornecedor: digite o nome ou CNPJ...'}"
          onfocus="filtrarBuscaCotacao('${cotId}','${tipo}',this.value)"
          oninput="filtrarBuscaCotacao('${cotId}','${tipo}',this.value)"
          onkeydown="teclaBuscaCotacao(event,'${cotId}','${tipo}')"
          onblur="setTimeout(()=>{const r=document.getElementById('cot-res-${tipo}-${cotId}');if(r)r.classList.add('hidden')},150)"
          class="flex-1 py-2.5 font-bold bg-transparent focus:outline-none" />
      </div>
      <div id="cot-res-${tipo}-${cotId}" class="hidden absolute z-30 left-0 right-0 mt-1 max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl"></div>
    </div>`;
}

function opcoesBuscaCotacao(cotId, tipo, q) {
  const cot = STATE.cotacoes.find(c => c.id === cotId);
  if (!cot) return [];
  if (tipo === 'mat') {
    let lista;
    if (String(q || '').trim()) lista = buscaMateriaisSaida(q);
    else lista = STATE.materiais.filter(m => getSaldoTotal(m) <= (Number(m.estoqueMinimo) || 0)).slice(0, 8);
    return lista.map(m => ({ tipo: 'mat', id: m.id, m, jaTem: cot.itens.some(it => it.matId === m.id) }));
  }
  const nq = normalizarBusca(q);
  const jaTem = f => cot.fornecedores.some(x => normalizarBusca(x) === normalizarBusca(f.nome));
  const lista = STATE.fornecedores
    .filter(f => !nq || casaBusca(q, f.nome, f.cnpj || '', f.produtos || '', f.vendedor || ''))
    .map(f => ({ tipo: 'forn', nome: f.nome, f, jaTem: jaTem(f) }))
    .sort((a, b) => a.jaTem - b.jaTem)
    .slice(0, 8);
  const txt = String(q || '').trim();
  if (txt && !STATE.fornecedores.some(f => normalizarBusca(f.nome) === nq) && !cot.fornecedores.some(x => normalizarBusca(x) === nq)) {
    lista.push({ tipo: 'forn', nome: txt, novo: true });
  }
  return lista;
}

function itemBuscaCotacaoHtml(cotId, o, i) {
  const ativo = i === 0 ? 'bg-slate-50' : '';
  if (o.tipo === 'mat') {
    const m = o.m;
    const saldo = getSaldoTotal(m);
    const min = Number(m.estoqueMinimo) || 0;
    const cor = saldo <= 0 ? 'bg-rose-100 text-rose-800' : saldo <= min ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800';
    return `<button type="button" ${o.jaTem ? 'disabled' : ''} onmousedown="event.preventDefault();adicionarItemCotacao('${cotId}','${m.id}')"
      class="w-full flex items-center justify-between gap-3 px-3 py-2 text-left border-b border-slate-100 last:border-0 ${o.jaTem ? 'opacity-50 cursor-not-allowed' : 'hover:bg-rose-50'} ${ativo}">
      <div class="min-w-0">
        <div class="font-extrabold text-slate-900 truncate">${escapeHtml(m.nome)}</div>
        <div class="text-[10px] text-slate-500">${escapeHtml(m.codigo || '')}${m.grupo ? ' · ' + escapeHtml(m.grupo) : ''}${o.jaTem ? ' · <b class="text-slate-700">já está na cotação</b>' : ''}</div>
      </div>
      <span class="shrink-0 px-2 py-0.5 rounded-full text-[11px] font-black whitespace-nowrap ${cor}">${saldo} ${escapeHtml(m.unidade || '')}${min ? ` <span class="font-bold opacity-70">/ mín. ${min}</span>` : ''}</span>
    </button>`;
  }
  if (o.novo) {
    return `<button type="button" onmousedown="event.preventDefault();adicionarFornecedorCotacao('${cotId}',decodeURIComponent('${encodeURIComponent(o.nome)}'))"
      class="w-full px-3 py-2.5 text-left font-extrabold text-[#8b0a31] hover:bg-rose-50 ${ativo}">+ Usar "${escapeHtml(o.nome)}" (fornecedor sem cadastro)</button>`;
  }
  const f = o.f;
  const info = [f.cnpj ? 'CNPJ ' + f.cnpj : '', f.telefone || f.tel || '', f.prazoEntrega || f.prazo ? 'entrega ' + (f.prazoEntrega || f.prazo) : ''].filter(Boolean).map(escapeHtml).join(' · ');
  return `<button type="button" ${o.jaTem ? 'disabled' : ''} onmousedown="event.preventDefault();adicionarFornecedorCotacao('${cotId}',decodeURIComponent('${encodeURIComponent(f.nome)}'))"
    class="w-full px-3 py-2 text-left border-b border-slate-100 last:border-0 ${o.jaTem ? 'opacity-50 cursor-not-allowed' : 'hover:bg-rose-50'} ${ativo}">
    <div class="font-extrabold text-slate-900">${escapeHtml(f.nome)}${o.jaTem ? ' <span class="text-[10px] font-bold text-slate-500">· já está na cotação</span>' : ''}</div>
    ${info ? `<div class="text-[10px] text-slate-500">${info}</div>` : ''}
  </button>`;
}

function filtrarBuscaCotacao(cotId, tipo, q) {
  if (tipo === 'mat') STATE.cotBuscaMat = q; else STATE.cotBuscaForn = q;
  const box = document.getElementById(`cot-res-${tipo}-${cotId}`);
  if (!box) return;
  const ops = opcoesBuscaCotacao(cotId, tipo, q);
  let topo = '';
  if (tipo === 'mat' && !String(q || '').trim()) {
    topo = ops.length ? `<div class="px-3 py-1.5 text-[10px] font-extrabold uppercase text-amber-700 bg-amber-50">⚠️ Sugestões: abaixo do estoque mínimo</div>` : '';
  }
  if (!ops.length) {
    box.innerHTML = String(q || '').trim()
      ? `<div class="px-3 py-3 text-slate-500">Nada encontrado para "${escapeHtml(q)}".</div>`
      : (tipo === 'forn' ? `<div class="px-3 py-3 text-slate-500">Nenhum fornecedor cadastrado. Digite um nome.</div>` : '');
  } else {
    box.innerHTML = topo + ops.map((o, i) => itemBuscaCotacaoHtml(cotId, o, i)).join('');
  }
  if (box.classList) box.classList.toggle('hidden', !box.innerHTML);
}

function teclaBuscaCotacao(ev, cotId, tipo) {
  if (ev.key === 'Escape') { ev.target.blur(); return; }
  if (ev.key !== 'Enter') return;
  ev.preventDefault();
  const q = ev.target.value;
  const ops = opcoesBuscaCotacao(cotId, tipo, q).filter(o => !o.jaTem);
  if (!String(q || '').trim() || !ops.length) {
    showToast(tipo === 'mat' ? 'Digite o nome do material.' : 'Digite o nome do fornecedor.', 'erro');
    return;
  }
  if (tipo === 'mat') adicionarItemCotacao(cotId, ops[0].id);
  else adicionarFornecedorCotacao(cotId, ops[0].nome);
  setTimeout(() => { const inp = document.getElementById(`cot-busca-${tipo}-${cotId}`); if (inp) inp.focus(); }, 0);
}

// Quanto tem no estoque do material de um item da cotação
function estoqueItemCotacaoHtml(it) {
  const m = STATE.materiais.find(x => x.id === it.matId) ||
    STATE.materiais.find(x => (x.nome || '').trim().toLowerCase() === (it.nome || '').trim().toLowerCase());
  if (!m) return `<span class="text-[11px] font-bold text-slate-400" title="Material não encontrado no cadastro">—</span>`;
  const saldo = getSaldoTotal(m);
  const min = Number(m.estoqueMinimo) || 0;
  const cor = saldo <= 0 ? 'bg-rose-100 text-rose-800' : saldo <= min ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800';
  const aviso = saldo <= 0 ? 'Sem estoque' : saldo <= min ? 'Abaixo do mínimo' : 'Estoque ok';
  return `<span class="px-2 py-0.5 rounded-full text-[11px] font-black whitespace-nowrap ${cor}" title="${aviso} — mínimo: ${min}">${saldo} ${escapeHtml(m.unidade || '')}</span>${min ? `<div class="text-[10px] text-slate-400 mt-0.5">mín. ${min}</div>` : ''}`;
}

function renderTabFinCotPendentes() {
  const pendentes = STATE.cotacoes.filter(c => c.status === 'pendente');
  const cot = pendentes.find(c => c.id === STATE.cotacaoSelecionadaId) || pendentes[0];
  return `
    <div class="card-panel p-5 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-extrabold text-slate-900">📝 Cotações Pendentes <span class="ml-1.5 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-extrabold">💾 Salvamento automático ativo</span></h2>
          <p class="text-xs text-slate-500">Digite os valores livremente — cada número é salvo na hora sem sair do campo.</p>
        </div>
        <div class="flex flex-wrap gap-2">
          ${cot ? `<button type="button" onclick="zerarPrecosCotacao('${cot.id}')" class="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-extrabold">🧹 Zerar</button>` : ''}
          <button type="button" onclick="criarNovaCotacao()" class="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-extrabold">+ Nova Cotação</button>
          ${cot ? `<button type="button" onclick="STATE.cotacaoSelecionadaId='${cot.id}';switchTab('fin_mapa')" class="px-4 py-2 rounded-xl bg-[#8b0a31] text-white text-xs font-extrabold">📊 Analisar no Mapa →</button>` : ''}
        </div>
      </div>
      ${pendentes.length === 0 ? `<div class="p-8 text-center text-xs text-slate-500">Nenhuma cotação pendente.</div>` : `
        <div class="flex flex-wrap gap-2">
          ${pendentes.map(p => `<button type="button" onclick="STATE.cotacaoSelecionadaId='${p.id}';renderApp()" class="px-3 py-1.5 rounded-xl text-xs font-extrabold ${cot && cot.id === p.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}">${escapeHtml(p.id)} · ${escapeHtml(p.titulo)}</button>`).join('')}
        </div>
        ${cot ? `
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
            ${buscaCotacaoHtml(cot.id, 'mat')}
            ${buscaCotacaoHtml(cot.id, 'forn')}
          </div>
          <div class="overflow-x-auto border border-slate-200 rounded-xl">
            <table class="w-full text-left border-collapse text-xs">
              <thead>
                <tr class="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <th class="py-3 px-4">Item</th>
                  <th class="py-3 px-4 text-center">Em estoque</th>
                  <th class="py-3 px-4 text-center">Qtd a comprar</th>
                  ${cot.fornecedores.map((f, fIdx) => `
                    <th class="py-3 px-4">
                      <div class="flex items-center justify-between gap-1.5">
                        <span>${escapeHtml(f)}</span>
                        ${cot.fornecedores.length > 1 ? `<button type="button" onclick="removerFornecedorCotacao('${cot.id}',${fIdx})" title="Tirar ${escapeHtml(f)} desta cotação" class="w-5 h-5 rounded-md bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white font-black text-[10px] flex items-center justify-center transition">✕</button>` : ''}
                      </div>
                    </th>
                  `).join('')}
                  <th class="py-3 px-3 text-center w-10"></th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${cot.itens.map((it, idx) => `
                  <tr>
                    <td class="py-3 px-4 font-extrabold">${escapeHtml(it.nome)}</td>
                    <td class="py-3 px-4 text-center">${estoqueItemCotacaoHtml(it)}</td>
                    <td class="py-3 px-4 text-center">
                      <input type="number" min="1" value="${it.qtd}" onfocus="this.select()" oninput="salvarQtdCotacaoSilenciosa('${cot.id}',${idx},this.value)" onkeydown="if(event.key==='Enter')atualizarQtdCotacao('${cot.id}',${idx},this.value)" class="w-16 rounded-lg border border-slate-300 focus:border-[#8b0a31] focus:outline-none px-2 py-1 text-center font-bold bg-white" />
                    </td>
                    ${cot.fornecedores.map((f, fIdx) => `
                      <td class="py-3 px-4">
                        <div class="flex items-center gap-1">
                          <span class="text-[11px] font-bold text-slate-400">R$</span>
                          <input type="number" min="0" step="0.01" value="${Number(it.precos[f] || 0).toFixed(2)}" onfocus="this.select()" oninput="salvarPrecoCotacaoSilencioso('${cot.id}',${idx},${fIdx},this.value)" onkeydown="if(event.key==='Enter')atualizarPrecoCotacao('${cot.id}',${idx},${fIdx},this.value)" class="w-24 rounded-lg border border-slate-300 focus:border-[#8b0a31] focus:outline-none px-2 py-1 font-mono font-bold bg-white" />
                        </div>
                      </td>
                    `).join('')}
                    <td class="py-3 px-3 text-center">
                      ${cot.itens.length > 1 ? `<button type="button" onclick="removerItemCotacao('${cot.id}',${idx})" title="Remover item da cotação" class="text-slate-400 hover:text-rose-600 font-black">✕</button>` : ''}
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : ''}
      `}
    </div>
  `;
}

function renderTabFinMapa() {
  const pendentes = STATE.cotacoes.filter(c => c.status === 'pendente');
  const cot = pendentes.find(c => c.id === STATE.cotacaoSelecionadaId) || pendentes[0];
  if (!cot) return `<div class="card-panel p-8 text-center text-xs text-slate-500">Nenhuma cotação pendente para comparar.</div>`;

  const totalEscolhido = cot.itens.reduce((acc, it) => acc + it.qtd * (it.ganhador ? (Number(it.precos[it.ganhador]) || 0) : 0), 0);
  const totalMaior = cot.itens.reduce((acc, it) => acc + it.qtd * Math.max(...cot.fornecedores.map(f => Number(it.precos[f]) || 0)), 0);
  const economia = Math.max(0, totalMaior - totalEscolhido);

  return `
    <div class="card-panel p-5 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-extrabold text-slate-900">📊 Mapa Comparativo — ${escapeHtml(cot.id)}</h2>
          <p class="text-xs text-slate-500">${escapeHtml(cot.titulo)} · Total selecionado: <strong>${formatBRL(totalEscolhido)}</strong> · Economia: <strong class="text-emerald-700">${formatBRL(economia)}</strong></p>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" onclick="STATE.mapaEditandoPrecos=!STATE.mapaEditandoPrecos;renderApp()" class="px-3.5 py-2 rounded-xl text-xs font-extrabold transition ${STATE.mapaEditandoPrecos ? 'bg-slate-900 text-white' : 'bg-slate-100 hover:bg-slate-200 text-slate-800'}">
            ${STATE.mapaEditandoPrecos ? '✅ Concluir Edição' : '✏️ Editar Valores'}
          </button>
          <button type="button" onclick="selecionarMenorPrecoTodos('${cot.id}')" class="px-3.5 py-2 rounded-xl bg-amber-400 text-slate-950 text-xs font-extrabold">⚡ Menor Preço em Todos</button>
          <button type="button" onclick="abrirPreviewPdfCotacao('${cot.id}')" class="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-[#8b0a31] text-xs font-extrabold">📄 PDF Aprovação Presencial</button>
          <button type="button" onclick="abrirModalPinAprovacao('${cot.id}')" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold">🔐 Aprovar (PIN / Superior)</button>
        </div>
      </div>

      ${pendentes.length > 1 ? `
        <div class="flex flex-wrap gap-2">
          ${pendentes.map(p => `<button type="button" onclick="STATE.cotacaoSelecionadaId='${p.id}';renderApp()" class="px-3 py-1.5 rounded-xl text-xs font-extrabold ${cot.id === p.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}">${escapeHtml(p.id)} · ${escapeHtml(p.titulo)}</button>`).join('')}
        </div>
      ` : ''}

      ${STATE.mapaEditandoPrecos ? `
        <div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs space-y-2 text-amber-950">
          <div>✏️ <strong>Modo de edição ativo:</strong> digite o novo valor em qualquer fornecedor (ou coloque <strong>0</strong> se ele não cotou o item) e pressione <strong>Enter</strong> ou clique fora do campo.</div>
          <div class="flex flex-wrap gap-2">
            <input id="cot-add-forn-${cot.id}" list="lista-forn-mapa" type="text" placeholder="Adicionar fornecedor (ex.: Mercado Livre)..." class="flex-1 min-w-[200px] rounded-xl border border-amber-300 px-3 py-1.5 font-bold bg-white text-slate-900" />
            <datalist id="lista-forn-mapa">
              ${STATE.fornecedores.map(f => `<option value="${escapeHtml(f.nome)}"></option>`).join('')}
            </datalist>
            <button type="button" onclick="adicionarFornecedorCotacao('${cot.id}')" class="px-3.5 py-1.5 rounded-xl bg-[#8b0a31] text-white font-extrabold">+ Fornecedor</button>
          </div>
        </div>
      ` : ''}

      <div class="overflow-x-auto border border-slate-200 rounded-xl">
        <table class="w-full text-left border-collapse text-xs">
          <thead>
            <tr class="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
              <th class="py-3 px-4">Item</th>
              ${cot.fornecedores.map((f, fIdx) => `
                <th class="py-3 px-4">
                  <div class="flex items-center justify-between gap-1.5">
                    <div>
                      ${escapeHtml(f)} <button type="button" onclick="selecionarFornecedorUnicoCotacao('${cot.id}',${fIdx})" class="ml-1 text-[10px] underline text-[#8b0a31]">(todos)</button>
                    </div>
                    ${cot.fornecedores.length > 1 ? `<button type="button" onclick="removerFornecedorCotacao('${cot.id}',${fIdx})" title="Tirar ${escapeHtml(f)} desta cotação" class="w-5 h-5 rounded-md bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white font-black text-[10px] flex items-center justify-center transition">✕</button>` : ''}
                  </div>
                </th>
              `).join('')}
              <th class="py-3 px-4 text-right">Ganhador</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            ${cot.itens.map((it, idx) => {
              const validos = cot.fornecedores.map(f => Number(it.precos[f]) || 0).filter(v => v > 0);
              const menor = validos.length ? Math.min(...validos) : Infinity;
              const unitGanhador = it.ganhador ? (Number(it.precos[it.ganhador]) || 0) : 0;
              return `
                <tr>
                  <td class="py-3 px-4">
                    <div class="font-extrabold text-slate-900">${escapeHtml(it.nome)}</div>
                    ${STATE.mapaEditandoPrecos ? `
                      <div class="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                        <span>Qtd:</span>
                        <input type="number" min="1" value="${it.qtd}" onfocus="this.select()" oninput="salvarQtdCotacaoSilenciosa('${cot.id}',${idx},this.value)" onkeydown="if(event.key==='Enter')atualizarQtdCotacao('${cot.id}',${idx},this.value)" class="w-16 rounded-lg border border-slate-300 px-2 py-0.5 text-center font-bold bg-white text-slate-900" />
                      </div>
                    ` : `<div class="text-[11px] text-slate-500">Qtd: <strong>${it.qtd}</strong></div>`}
                  </td>
                  ${cot.fornecedores.map((f, fIdx) => {
                    const val = Number(it.precos[f]) || 0;
                    const isGanhador = it.ganhador === f && val > 0;
                    const isMenor = val > 0 && val === menor;
                    if (STATE.mapaEditandoPrecos) {
                      return `
                        <td class="py-3 px-4">
                          <div class="flex items-center gap-1">
                            <span class="text-[11px] font-bold text-slate-400">R$</span>
                            <input type="number" min="0" step="0.01" value="${val.toFixed(2)}" onfocus="this.select()" oninput="salvarPrecoCotacaoSilencioso('${cot.id}',${idx},${fIdx},this.value)" onkeydown="if(event.key==='Enter')atualizarPrecoCotacao('${cot.id}',${idx},${fIdx},this.value)" class="w-24 rounded-lg border border-slate-300 focus:border-[#8b0a31] focus:outline-none px-2 py-1 font-mono font-bold bg-white" />
                          </div>
                        </td>
                      `;
                    }
                    return `
                      <td class="py-3 px-4">
                        <button type="button" onclick="escolherGanhadorItem('${cot.id}',${idx},${fIdx})" class="px-2.5 py-1.5 rounded-lg border text-left transition ${isGanhador ? 'bg-emerald-50 border-emerald-500 text-emerald-900 font-black' : isMenor ? 'bg-amber-50 border-amber-300 text-slate-900 font-bold' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}">
                          ${val > 0 ? formatBRL(val) : '<span class="text-slate-400">R$ 0,00</span>'}
                        </button>
                      </td>
                    `;
                  }).join('')}
                  <td class="py-3 px-4 text-right whitespace-nowrap">
                    ${it.ganhador && unitGanhador > 0 ? `
                      <div class="font-black text-emerald-700">${escapeHtml(it.ganhador)}</div>
                      <div class="text-[11px] font-bold text-slate-600">Sub: ${formatBRL(it.qtd * unitGanhador)}</div>
                    ` : `<span class="text-slate-400 font-semibold">A definir</span>`}
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------- JANELAS (MODAIS)
MODAIS['aprovar_cotacao'] = function () {
    const cotId = STATE.modalDados.cotId;
    const modo = STATE.modalDados.modo || 'pin';
    return `
      <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-5 space-y-4 border border-slate-200 text-xs">
        <div class="flex items-center justify-between">
          <h3 class="text-base font-black text-slate-900">🔐 Aprovar Cotação ${escapeHtml(cotId)}</h3>
          <button type="button" onclick="fecharModal()" class="text-slate-400 hover:text-slate-700 font-bold">✕</button>
        </div>
        ${typeof avisoOrcamentoCotacao === 'function' ? avisoOrcamentoCotacao(cotId) : ''}

        <div class="grid grid-cols-2 gap-2">
          <button type="button" onclick="STATE.modalDados.modo='pin';renderModal()" class="py-2.5 px-3 rounded-xl font-extrabold border ${modo === 'pin' ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 text-slate-700 border-slate-200'}">🔑 PIN Institucional</button>
          <button type="button" onclick="STATE.modalDados.modo='superior';renderModal()" class="py-2.5 px-3 rounded-xl font-extrabold border ${modo === 'superior' ? 'bg-[#8b0a31] text-white border-[#8b0a31]' : 'bg-slate-50 text-slate-700 border-slate-200'}">👔 Cargo Superior</button>
        </div>

        ${modo === 'pin' ? `
          <div class="space-y-3">
            <div>
              <label class="block font-bold mb-1">Digite o PIN Institucional</label>
              <input id="ap-pin" type="password" maxlength="12" autocomplete="off" onkeydown="if(event.key==='Enter')confirmarAprovacaoCotacao('${escapeHtml(cotId)}','pin')" placeholder="••••" class="w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono text-base font-black tracking-widest" />
            </div>
            <div>
              <label class="block font-bold mb-1">Despacho / Observação (Opcional)</label>
              <input id="ap-obs-pin" type="text" placeholder="Ex.: Liberado para pedido imediato." class="w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold" />
            </div>
            <button type="button" onclick="confirmarAprovacaoCotacao('${cotId}','pin')" class="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold">✅ Confirmar Aprovação com PIN</button>
          </div>
        ` : `
          <div class="space-y-3">
            <div>
              <label class="block font-bold mb-1">Cargo Superior Autorizador</label>
              <select id="ap-cargo" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white">
                ${STATE.cargosSuperiores.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="block font-bold mb-1">Nome do Responsável Superior *</label>
              <input id="ap-nome-sup" type="text" placeholder="Ex.: Dra. Helena Vasconcelos" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" />
            </div>
            <div>
              <label class="block font-bold mb-1">Código de Autorização Superior *</label>
              <input id="ap-cod-sup" type="password" autocomplete="off" placeholder="Código do superior" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono font-bold" />
            </div>
            <div>
              <label class="block font-bold mb-1">Despacho / Observação</label>
              <input id="ap-obs-sup" type="text" placeholder="Ex.: Assinado presencialmente no mapa impresso." class="w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold" />
            </div>
            <button type="button" onclick="confirmarAprovacaoCotacao('${cotId}','superior')" class="w-full py-2.5 rounded-xl bg-[#8b0a31] hover:bg-[#6d0726] text-white font-extrabold">👔 Registrar Autorização Superior</button>
          </div>
        `}
      </div>
    `;
};

MODAIS['pdf_cotacao_presencial'] = function () {
    const cot = STATE.modalDados;
    const totalGeral = cot.itens.reduce((acc, it) => acc + it.qtd * (it.ganhador ? (Number(it.precos[it.ganhador]) || 0) : 0), 0);
    const porDental = {};
    cot.itens.forEach(it => {
      const g = it.ganhador;
      if (!g) return;
      if (!porDental[g]) porDental[g] = { itens: 0, valor: 0 };
      porDental[g].itens += 1;
      porDental[g].valor += it.qtd * (Number(it.precos[g]) || 0);
    });

    return `
      <div class="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        <div class="px-5 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 text-xs">
          <span class="font-extrabold">📄 Pré-visualização — Mapa de Cotação para Aprovação Presencial</span>
          <div class="flex flex-wrap gap-2">
            <button type="button" onclick="baixarPdfCotacaoPresencial('${cot.id}')" class="px-4 py-1.5 rounded-lg bg-[#ad0838] hover:bg-[#8b0a31] font-extrabold">📥 Baixar PDF Oficial</button>
            ${cot.status === 'pendente' ? `<button type="button" onclick="abrirModal('aprovar_cotacao',{cotId:'${cot.id}',modo:'superior'})" class="px-3.5 py-1.5 rounded-lg bg-emerald-600 font-extrabold">👔 Já Assinado? Registrar</button>` : ''}
            <button type="button" onclick="fecharModal()" class="px-3 py-1.5 rounded-lg bg-white/15 font-bold">✕</button>
          </div>
        </div>

        <div class="p-6 overflow-y-auto space-y-5 text-xs bg-slate-50">
          <div class="rounded-2xl bg-gradient-to-r from-[#180f1d] via-[#2b1024] to-[#530419] text-white p-5 flex flex-wrap items-center justify-between gap-4 shadow">
            <div>
              <div class="text-lg font-black">Faculdade Paulo Picanço</div>
              <div class="text-[10px] tracking-widest uppercase text-rose-200 font-bold">MAPA DE COTAÇÃO</div>
            </div>
            <div class="text-right">
              <div class="text-[10px] uppercase text-rose-200 font-bold">COTAÇÃO</div>
              <div class="text-sm font-black">${escapeHtml(cot.id)} · ${escapeHtml(cot.titulo)}</div>
              <div class="text-[11px] text-rose-200/80">${DATA_HOJE_BR} · ${getHoraAtual()}</div>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-4">
            <div class="card-panel p-4 border-t-4 border-t-[#8b0a31]">
              <div class="text-[10px] font-bold uppercase text-slate-400">ITENS COTADOS</div>
              <div class="text-2xl font-black text-slate-900 mt-1">${cot.itens.length}</div>
              <div class="text-[11px] text-slate-400">${cot.fornecedores.length} fornecedor(es)</div>
            </div>
            <div class="card-panel p-4 border-t-4 border-t-[#8b0a31]">
              <div class="text-[10px] font-bold uppercase text-slate-400">TOTAL PREVISTO</div>
              <div class="text-2xl font-black text-slate-900 mt-1">${formatBRL(totalGeral)}</div>
              <div class="text-[11px] text-slate-400">melhor preço por item</div>
            </div>
          </div>

          <div class="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="bg-[#180f1d] text-white text-[10px] uppercase">
                  <th class="py-2.5 px-3">PRODUTO</th>
                  <th class="py-2.5 px-2 text-center">QTD</th>
                  <th class="py-2.5 px-2 text-center">ESTOQUE</th>
                  ${cot.fornecedores.map(f => `<th class="py-2.5 px-2 text-right">${escapeHtml(f)}</th>`).join('')}
                  <th class="py-2.5 px-3 text-center bg-[#ad0838]">MELHOR PREÇO</th>
                  <th class="py-2.5 px-3 text-right">TOTAL</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                ${cot.itens.map(it => {
                  const mat = STATE.materiais.find(m => m.id === it.matId);
                  const est = mat ? getSaldoTotal(mat) : 0;
                  const unit = it.ganhador ? (Number(it.precos[it.ganhador]) || 0) : 0;
                  return `
                    <tr>
                      <td class="py-2.5 px-3 font-extrabold text-slate-900">${escapeHtml(it.nome)}</td>
                      <td class="py-2.5 px-2 text-center font-bold">${it.qtd}</td>
                      <td class="py-2.5 px-2 text-center text-slate-500">${est}</td>
                      ${cot.fornecedores.map(f => {
                        const p = Number(it.precos[f]) || 0;
                        return `<td class="py-2.5 px-2 text-right ${it.ganhador === f ? 'font-black text-[#ad0838]' : 'text-slate-600'}">${p > 0 ? formatBRL(p) : '-'}</td>`;
                      }).join('')}
                      <td class="py-2.5 px-3 text-center bg-rose-50">
                        <div class="font-black text-[#ad0838]">${it.ganhador ? formatBRL(unit) : '-'}</div>
                        <div class="text-[9px] font-bold uppercase text-slate-600">${escapeHtml(it.ganhador || 'A definir')}</div>
                      </td>
                      <td class="py-2.5 px-3 text-right font-black">${formatBRL(it.qtd * unit)}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>

          <div class="card-panel p-4 space-y-2">
            <div class="font-black text-slate-900">Valor ganho por fornecedor (itens vencidos)</div>
            ${Object.keys(porDental).map(f => {
              const pct = totalGeral > 0 ? (porDental[f].valor / totalGeral) * 100 : 0;
              return `
                <div class="flex items-center justify-between gap-3">
                  <span class="font-extrabold w-44 truncate">${escapeHtml(f)} (${porDental[f].itens})</span>
                  <div class="flex-1 h-2.5 rounded-full bg-slate-100 overflow-hidden"><div class="h-full bg-[#ad0838] rounded-full" style="width:${pct}%"></div></div>
                  <span class="font-black w-24 text-right">${formatBRL(porDental[f].valor)}</span>
                </div>
              `;
            }).join('')}
          </div>

          <div class="rounded-xl overflow-hidden border border-rose-200 flex items-center justify-between bg-rose-50">
            <div class="px-4 py-3 font-black text-slate-900">Total previsto para compra</div>
            <div class="px-6 py-3 bg-[#ad0838] text-white font-black text-base">${formatBRL(totalGeral)}</div>
          </div>

          <div class="card-panel p-4 border-2 border-dashed border-slate-300 space-y-2">
            <div class="font-black text-[#530419]">✍️ QUADRO DE ASSINATURA PARA APROVAÇÃO PRESENCIAL</div>
            <div class="text-slate-600">Autorizo a aquisição dos itens vencedores listados neste mapa de cotação:</div>
            <div class="pt-4 grid grid-cols-2 gap-6 text-slate-500">
              <div class="border-t border-slate-400 pt-1">Assinatura / Carimbo — Cargo Superior</div>
              <div class="border-t border-slate-400 pt-1">Data e Hora da Autorização</div>
            </div>
          </div>
        </div>
      </div>
    `;
};

MODAIS['nova_cotacao'] = function () {
    return `
      <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-5 space-y-3 border border-slate-200 text-xs">
        <div class="flex items-center justify-between">
          <h3 class="text-base font-black text-slate-900">📝 Nova Cotação de Compra</h3>
          <button type="button" onclick="fecharModal()" class="text-slate-400 hover:text-slate-700 font-bold">✕</button>
        </div>
        <div><label class="block font-bold mb-1">Título / Finalidade *</label><input id="nc-titulo" type="text" placeholder="Ex.: Materiais de Laboratório" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
        <div class="grid grid-cols-3 gap-2">
          <div><label class="block font-bold mb-1">Fornecedor 1</label><input id="nc-f1" type="text" value="Dinâmica Química" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
          <div><label class="block font-bold mb-1">Fornecedor 2</label><input id="nc-f2" type="text" value="Dental Cremer" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
          <div><label class="block font-bold mb-1">Fornecedor 3</label><input id="nc-f3" type="text" value="Dental Speed" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
        </div>
        <div class="grid grid-cols-3 gap-2">
          <div class="col-span-2"><label class="block font-bold mb-1">Item Inicial</label><select id="nc-mat" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white">${STATE.materiais.map(m => `<option value="${m.id}">${escapeHtml(m.nome)}</option>`).join('')}</select></div>
          <div><label class="block font-bold mb-1">Qtd</label><input id="nc-qtd" type="number" min="1" value="1" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <button type="button" onclick="fecharModal()" class="px-4 py-2 rounded-xl bg-slate-100 font-bold">Cancelar</button>
          <button type="button" onclick="salvarNovaCotacao()" class="px-4 py-2 rounded-xl bg-emerald-600 text-white font-extrabold">Criar Cotação</button>
        </div>
      </div>
    `;
};

// ---------------------------------------------------------------- TELAS DESTE MÓDULO
Object.assign(TELAS, {
  fin_cot_pendentes: renderTabFinCotPendentes,
  fin_mapa: renderTabFinMapa
});
// Visão Financeira, Aprovadas/Pedidos, Notas, Contas a Pagar, Preços e Fornecedores: financeiro.js
