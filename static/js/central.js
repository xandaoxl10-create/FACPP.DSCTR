/* =============================================================================
   CENTRAL.JS — Central de Distribuição
   Balcão (saída e devolução), pedidos de empréstimo, fila de pedidos clínicos,
   kits docentes, empréstimos ativos e o Painel Clínico.
   ============================================================================= */

// TV: a página /tv mostra o painel e se atualiza sozinha pelo servidor
function openTvMode() {
  location.href = '/tv';
}

// Abre o painel numa janela separada: arraste essa janela para a TV e continue usando o sistema aqui
function abrirTvOutraJanela() {
  const w = window.open('/tv', 'fpp_tv', 'popup,width=1280,height=720');
  if (!w) {
    showToast('O navegador bloqueou a janela. Permita pop-ups para este site e tente de novo.', 'erro');
    return;
  }
  showToast('Painel aberto em outra janela. Arraste para a TV e aperte F11 para tela cheia.', 'info');
}

function registrarSaidaEquipamentoBalcao() {
  const equip = STATE.equipamentosClinicos.find(e => e.id === STATE.balcaoEquipSelecionadoId && e.status === 'disponivel');
  if (!equip) {
    showToast('Selecione um equipamento disponível.', 'erro');
    return;
  }
  const pessoa = STATE.pessoasSalvas.find(p => p.id === STATE.balcaoDestinatarioId);
  const sol = STATE.solicitacoes.find(s => s.id === STATE.balcaoDestinatarioId);
  if (!pessoa && !sol) { showToast('Digite o nome, CPF ou matrícula de quem está retirando.', 'erro'); const bp = document.getElementById('balcao-pessoa-busca'); if (bp) bp.focus(); return; }
  if (STATE.balcaoSaidaStatus === 'defeito') {
    showToast('Saída bloqueada: produto com defeito deve ir para manutenção.', 'erro');
    return;
  }
  if (STATE.balcaoSaidaStatus === 'ressalva' && !(STATE.balcaoObsSaida || '').trim()) {
    showToast('Descreva a ressalva observada antes de liberar.', 'erro');
    return;
  }
  if (!(STATE.balcaoBox || '').trim()) {
    showToast('Informe a clínica / box de quem está retirando.', 'erro');
    const b = document.getElementById('balcao-box'); if (b) b.focus();
    return;
  }

  const solicitante = pessoa ? pessoa.nome : (sol ? sol.solicitante : 'Solicitante Clínico');
  const protocolo = novoProtocoloVistoria();

  // Memoriza matrícula e box do solicitante para preencher sozinho na próxima vez
  if (pessoa) {
    if ((STATE.balcaoMatricula || '').trim()) pessoa.matricula = STATE.balcaoMatricula.trim();
    pessoa.box = STATE.balcaoBox.trim();
  }

  equip.status = 'emprestado';
  STATE.emprestimosAtivos.unshift({
    id: gerarId('emp-'),
    protocolo,
    equipId: equip.id,
    equipamentoNome: equip.nome,
    patrimonio: equip.patrimonio,
    serie: equip.serie || '',
    aluno: solicitante,
    matricula: (STATE.balcaoMatricula || '').trim(),
    box: STATE.balcaoBox.trim(),
    retirada: `${DATA_HOJE_BR} ${getHoraAtual()}`,
    statusSaida: STATE.balcaoSaidaStatus,
    obsSaida: (STATE.balcaoObsSaida || '').trim() || 'Testado no balcão e liberado 100% operacional.',
    atendenteSaida: STATE.operadorAtual
  });
  concluirPedidoEmAtendimento(STATE.emprestimosAtivos[0]);

  STATE.balcaoObsSaida = '';
  STATE.balcaoSaidaStatus = 'funcionando';
  STATE.balcaoEquipBusca = '';
  STATE.balcaoEquipSelecionadoId = '';

  renderApp();
  showToast(`✅ ${equip.nome} liberado para ${solicitante} (${protocolo}).`, 'sucesso',
    { texto: '↩ Desfazer', onclick: `cancelarEmprestimo('${STATE.emprestimosAtivos[0].id}')` });
}

// ---- Atalhos do balcão (1 atendente) ----

function selecionarSolicitanteBalcao(id) {
  STATE.balcaoDestinatarioId = id;
  STATE.balcaoPessoaBusca = '';
  const pessoa = STATE.pessoasSalvas.find(p => p.id === id);
  STATE.balcaoMatricula = (pessoa && pessoa.matricula) || '';
  STATE.balcaoBox = (pessoa && pessoa.box) || '';
  renderApp();
  const alvo = document.getElementById(STATE.balcaoMatricula ? 'balcao-equip-busca' : 'balcao-matricula');
  if (alvo) alvo.focus();
}

function criarCursoBalcao() {
  const i = document.getElementById('balcao-curso-nome');
  const nome = adicionarCursoClinica(i && i.value);
  if (!nome) return;
  STATE.balcaoCursoSaida = nome;
  renderApp();
}

// ---- Quem está retirando: busca por nome, CPF ou matrícula ----
function soDigitos(v) { return String(v || '').replace(/\D/g, ''); }

function buscaPessoasBalcao(q) {
  const texto = String(q || '').trim();
  if (!texto) return [];
  const dig = soDigitos(texto);
  const temLetra = /[a-zà-ú]/i.test(texto);
  const casa = (nome, ...docs) => temLetra
    ? casaBusca(texto, nome, ...docs)
    : dig.length >= 3 && docs.some(d => soDigitos(d).includes(dig));
  const pessoas = STATE.pessoasSalvas
    .filter(p => casa(p.nome, p.matricula, p.cpf))
    .map(p => ({ id: p.id, nome: p.nome, detalhe: [p.matricula ? 'Mat./CPF ' + p.matricula : '', p.cargo || ''].filter(Boolean).join(' · ') }));
  const fila = STATE.solicitacoes
    .filter(s => casa(s.solicitante, s.senha))
    .map(s => ({ id: s.id, nome: s.solicitante, detalhe: 'Pedido na fila ' + s.senha }));
  return [...pessoas, ...fila].slice(0, 6);
}

function renderResultadosPessoaBalcao() {
  const q = (STATE.balcaoPessoaBusca || '').trim();
  if (!q) return '<div class="text-[10px] text-slate-400 px-1">Se a pessoa ainda não estiver no sistema, digite o nome completo e aperte Enter.</div>';
  const lista = buscaPessoasBalcao(q);
  const temLetra = /[a-zà-ú]/i.test(q);
  const jaExiste = lista.some(r => normalizarBusca(r.nome) === normalizarBusca(q));
  return `
    <div class="rounded-xl border border-slate-200 bg-white overflow-hidden divide-y divide-slate-100 shadow-sm">
      ${lista.map((r, i) => `
        <button type="button" onclick="selecionarSolicitanteBalcao('${escapeHtml(r.id)}')" class="w-full text-left px-3 py-2 hover:bg-rose-50 flex items-center gap-2 ${i === 0 ? 'bg-slate-50' : ''}">
          <span class="font-extrabold text-slate-900 truncate">${escapeHtml(r.nome)}</span>
          <span class="text-[10px] text-slate-500 truncate">${escapeHtml(r.detalhe)}</span>
          ${i === 0 ? '<kbd class="ml-auto px-1 rounded bg-white border border-slate-300 font-mono text-[9px] text-slate-500">Enter</kbd>' : ''}
        </button>`).join('')}
      ${temLetra && !jaExiste ? `
        <button type="button" onclick="usarNovaPessoaBalcao()" class="w-full text-left px-3 py-2 hover:bg-emerald-50 text-emerald-800 font-extrabold">
          + Pessoa nova: “${escapeHtml(q)}” ${lista.length ? '' : '<kbd class="ml-1 px-1 rounded bg-white border border-emerald-300 font-mono text-[9px]">Enter</kbd>'}
        </button>` : ''}
      ${!temLetra && !lista.length ? `<div class="px-3 py-2 text-slate-500">Ninguém com esse número. Digite o <strong>nome</strong> para cadastrar.</div>` : ''}
    </div>`;
}

function filtrarPessoaBalcao(val) {
  STATE.balcaoPessoaBusca = val;
  const box = document.getElementById('balcao-pessoa-res');
  if (box) box.innerHTML = renderResultadosPessoaBalcao();
}

function enterPessoaBalcao() {
  const q = (STATE.balcaoPessoaBusca || '').trim();
  if (!q) return;
  const lista = buscaPessoasBalcao(q);
  if (lista.length) selecionarSolicitanteBalcao(lista[0].id);
  else if (/[a-zà-ú]/i.test(q)) usarNovaPessoaBalcao();
  else showToast('Ninguém com esse número. Digite o nome para cadastrar.', 'erro');
}

// Pessoa que ainda não está no sistema: já fica salva para a próxima vez
function usarNovaPessoaBalcao() {
  const nome = (STATE.balcaoPessoaBusca || '').trim().replace(/\s+/g, ' ');
  if (!/[a-zà-ú]/i.test(nome)) { showToast('Digite o nome da pessoa.', 'erro'); return; }
  const existente = STATE.pessoasSalvas.find(p => normalizarBusca(p.nome) === normalizarBusca(nome));
  const id = existente ? existente.id : gerarId('p-');
  if (!existente) STATE.pessoasSalvas.push({ id, nome, cargo: 'Aluno(a)' });
  selecionarSolicitanteBalcao(id);
  if (!existente) showToast(`“${nome}” cadastrado. Preencha a matrícula ou CPF.`, 'info');
}

function trocarPessoaBalcao() {
  STATE.balcaoDestinatarioId = '';
  STATE.balcaoPessoaBusca = '';
  STATE.balcaoMatricula = '';
  STATE.balcaoBox = '';
  renderApp();
  const i = document.getElementById('balcao-pessoa-busca');
  if (i) i.focus();
}

function equipFiltradosBalcao() {
  return STATE.equipamentosClinicos.filter(e => e.status === 'disponivel' &&
    casaBusca(STATE.balcaoEquipBusca, e.patrimonio, e.serie, e.nome, e.categoria));
}

// Materiais do inventário só aparecem quando a pessoa digita algo (a lista é grande)

function matFiltradosBalcao() {
  if (!(STATE.balcaoEquipBusca || '').trim()) return [];
  return STATE.materiais.filter(m => casaBusca(STATE.balcaoEquipBusca, m.nome, m.codigo, m.codigoBarras, m.prateleira, m.grupo)).slice(0, 30);
}

function selecionarEquipBalcao(id) {
  STATE.balcaoEquipSelecionadoId = id;
  STATE.balcaoMatSelecionadoId = '';
  renderApp();
}

// Devolve quantidade ao estoque (no lote de origem, se ainda existir)

function desfazerSaidaMaterial(histId) {
  const idx = STATE.historicoSaidasClinica.findIndex(h => h.id === histId);
  if (idx === -1) return;
  const h = STATE.historicoSaidasClinica[idx];
  // acha a transação SÓ pelo id guardado (nunca "a mais parecida", que podia apagar a errada)
  const tIdx = h.transacaoId ? STATE.transacoes.findIndex(t => t.id === h.transacaoId) : -1;
  const t = tIdx >= 0 ? STATE.transacoes[tIdx] : null;
  const mat = STATE.materiais.find(m => m.id === (h.materialId || (t && t.materialId))) || STATE.materiais.find(m => m.nome === h.material);
  if (!mat) { showToast('Material não encontrado no inventário.', 'erro'); return; }
  const qtdVolta = Number(h.qtd) || 0;
  devolverAoEstoque(mat, qtdVolta, t ? t.lote : '', h.lotesUsados || (t && t.lotesUsados));
  if (tIdx >= 0) {
    STATE.transacoes.splice(tIdx, 1);
  } else {
    // registro antigo sem ligação: deixa a saída no histórico e lança o estorno
    registrarTransacao({ tipo: 'entrada', materialId: mat.id, materialNome: mat.nome, qtd: qtdVolta, custoUnit: mat.custoUnit,
      lote: 'ESTORNO', local: mat.prateleira, responsavel: h.destinatario,
      setor: 'Estorno', origem: 'Estorno de saída lançada errado' });
  }
  STATE.historicoSaidasClinica.splice(idx, 1);
  STATE.desfazerConfirmId = '';
  renderApp();
  showToast(`↩ Desfeito: ${h.qtd} ${mat.unidade} de ${mat.nome} voltou ao estoque (saldo: ${getSaldoTotal(mat)}).`, 'info');
}

function prazoPedidoHtml(p) {
  const d = diasEntre(DATA_HOJE_ISO, p.precisaData);
  const hora = p.precisaHora ? ` às ${escapeHtml(p.precisaHora)}` : '';
  if (d < 0) return `<span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-black text-[10px]">⏰ atrasado há ${-d} dia${d === -1 ? '' : 's'}</span>`;
  if (d === 0) return `<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-black text-[10px]">📅 para hoje${hora}</span>`;
  if (d === 1) return `<span class="px-2 py-0.5 rounded-full bg-sky-100 text-sky-900 font-black text-[10px]">📅 amanhã${hora}</span>`;
  return `<span class="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-black text-[10px]">📅 em ${d} dias (${p.precisaData.split('-').reverse().join('/')})</span>`;
}

// Verifica se dá para atender agora

function disponibilidadePedido(p) {
  if (p.itemTipo === 'equip') {
    const eq = STATE.equipamentosClinicos.find(e => e.id === p.itemId);
    if (!eq) return { ok: false, texto: 'Equipamento não existe mais no cadastro' };
    if (eq.status === 'disponivel') return { ok: true, texto: 'Disponível agora' };
    if (eq.status === 'emprestado') {
      const emp = STATE.emprestimosAtivos.find(x => x.equipId === eq.id || x.patrimonio === eq.patrimonio);
      return { ok: false, texto: `Emprestado${emp ? ' com ' + emp.aluno : ''}` };
    }
    return { ok: false, texto: 'Em manutenção' };
  }
  const mat = STATE.materiais.find(m => m.id === p.itemId);
  if (!mat) return { ok: false, texto: 'Material não existe mais no inventário' };
  const saldo = getSaldoTotal(mat);
  return saldo >= p.qtd
    ? { ok: true, texto: `Disponível (saldo ${saldo} ${mat.unidade})` }
    : { ok: false, texto: `Saldo insuficiente (tem ${saldo} ${mat.unidade})` };
}

// Chamado quando um empréstimo é criado: se veio de um pedido, marca o pedido como atendido

function concluirPedidoEmAtendimento(emp) {
  const ped = STATE.pedidosEmprestimo.find(p => p.id === STATE.pedidoEmAtendimentoId && p.status === 'esperando');
  STATE.pedidoEmAtendimentoId = '';
  if (!ped || !emp) return;
  const mesmoItem = ped.itemTipo === 'equip' ? emp.equipId === ped.itemId : emp.materialId === ped.itemId;
  if (!mesmoItem || emp.aluno !== ped.solicitante) return;
  ped.status = 'atendido';
  ped.empId = emp.id;
  ped.resolvidoEm = `${DATA_HOJE_BR} ${getHoraAtual()}`;
  ped.atendente = STATE.operadorAtual;
  emp.pedidoId = ped.id;
}

function abrirNovoPedido() {
  STATE.pedForm = { pessoaId: '', nomeNovo: '', matricula: '', box: '', busca: '', itemTipo: '', itemId: '', qtd: 1, precisaData: DATA_HOJE_ISO, precisaHora: '', obs: '' };
  STATE.pedNovoAberto = true;
  renderApp();
}

function pedSelecionarPessoa(id) {
  STATE.pedForm.pessoaId = id;
  const p = STATE.pessoasSalvas.find(x => x.id === id);
  if (p) {
    STATE.pedForm.matricula = p.matricula || STATE.pedForm.matricula;
    STATE.pedForm.box = p.box || STATE.pedForm.box;
  }
  renderApp();
}

function pedItensFiltrados() {
  const q = STATE.pedForm.busca || '';
  if (!q.trim()) return [];
  const equips = STATE.equipamentosClinicos.filter(e => casaBusca(q, e.nome, e.patrimonio, e.categoria))
    .map(e => ({ tipo: 'equip', id: e.id, codigo: e.patrimonio, nome: e.nome, info: e.status === 'disponivel' ? '✅ disponível' : e.status === 'emprestado' ? '🔒 emprestado' : '🔧 manutenção' }));
  const mats = STATE.materiais.filter(m => casaBusca(q, m.nome, m.codigo, m.codigoBarras, m.prateleira))
    .map(m => ({ tipo: 'mat', id: m.id, codigo: m.codigo, nome: m.nome, info: `saldo ${getSaldoTotal(m)} ${m.unidade}` }));
  return [...equips, ...mats].slice(0, 12);
}

function pedResultadosHtml() {
  const lista = pedItensFiltrados();
  if (!(STATE.pedForm.busca || '').trim()) return '';
  if (!lista.length) return `<div class="p-3 text-center text-slate-500">Nada encontrado.</div>`;
  return lista.map(i => `
    <button type="button" onclick="pedEscolherItem('${i.tipo}','${i.id}')" class="w-full p-2 rounded-lg hover:bg-slate-100 text-left flex items-center justify-between gap-2">
      <span><span class="font-mono text-[10px] text-slate-500">${escapeHtml(i.codigo)}</span> <strong>${escapeHtml(i.nome)}</strong> <span class="text-[10px] text-slate-400">${i.tipo === 'equip' ? '🔌 equipamento' : '📦 material'}</span></span>
      <span class="text-[11px] text-slate-500 whitespace-nowrap">${escapeHtml(i.info)}</span>
    </button>`).join('');
}

function pedFiltrar(val) {
  STATE.pedForm.busca = val;
  const box = document.getElementById('ped-resultados');
  if (box) box.innerHTML = pedResultadosHtml();
}

function pedEscolherItem(tipo, id) {
  STATE.pedForm.itemTipo = tipo;
  STATE.pedForm.itemId = id;
  STATE.pedForm.busca = '';
  STATE.pedForm.qtd = 1;
  renderApp();
}

function salvarPedidoEmprestimo() {
  const f = STATE.pedForm;
  let pessoa = STATE.pessoasSalvas.find(p => p.id === f.pessoaId);
  const nomeNovo = (f.nomeNovo || '').trim();
  if (!pessoa && nomeNovo) {
    // nome novo: já salva na lista de nomes para as próximas vezes
    pessoa = { id: gerarId('p-'), nome: nomeNovo, cargo: 'Acadêmico / Colaborador' };
    STATE.pessoasSalvas.push(pessoa);
  }
  if (!pessoa) { showToast('Escolha quem está pedindo (ou digite um nome novo).', 'erro'); return; }
  if (!f.itemId) { showToast('Escolha o equipamento ou material pedido.', 'erro'); return; }
  if (!f.precisaData) { showToast('Informe para quando precisa.', 'erro'); return; }

  const item = f.itemTipo === 'equip'
    ? STATE.equipamentosClinicos.find(e => e.id === f.itemId)
    : STATE.materiais.find(m => m.id === f.itemId);
  if (!item) { showToast('Item não encontrado.', 'erro'); return; }

  if ((f.matricula || '').trim()) pessoa.matricula = f.matricula.trim();
  if ((f.box || '').trim()) pessoa.box = f.box.trim();

  STATE.pedidosEmprestimo.unshift({
    id: gerarId('ped-'),
    codigo: proximoNumero(`PED-${ANO_ATUAL}-`, 4, STATE.pedidosEmprestimo.map(p => p.codigo)),
    pessoaId: pessoa.id,
    solicitante: pessoa.nome,
    cargo: pessoa.cargo,
    matricula: (f.matricula || '').trim(),
    box: (f.box || '').trim(),
    curso: STATE.balcaoCursoSaida,
    itemTipo: f.itemTipo,
    itemId: item.id,
    itemNome: item.nome,
    itemCodigo: f.itemTipo === 'equip' ? item.patrimonio : item.codigo,
    qtd: f.itemTipo === 'equip' ? 1 : Math.max(1, Math.floor(Number(f.qtd) || 1)),
    unidade: f.itemTipo === 'equip' ? 'un' : item.unidade,
    precisaData: f.precisaData,
    precisaHora: f.precisaHora || '',
    obs: (f.obs || '').trim(),
    criadoEm: `${DATA_HOJE_BR} ${getHoraAtual()}`,
    registradoPor: STATE.operadorAtual,
    status: 'esperando'
  });
  STATE.pedNovoAberto = false;
  renderApp();
  showToast(`📋 Pedido de ${pessoa.nome} registrado: ${item.nome}.`);
}

function atenderPedidoEmprestimo(pedId) {
  const ped = STATE.pedidosEmprestimo.find(p => p.id === pedId);
  if (!ped || ped.status !== 'esperando') return;
  const disp = disponibilidadePedido(ped);
  if (!disp.ok) { showToast(`Não dá para emprestar agora: ${disp.texto}.`, 'erro'); return; }
  if (!ped.box) {
    // Sem box no pedido: leva para o Balcão já preenchido para completar
    prepararBalcaoComPedido(ped);
    showToast('Complete o box e clique em Liberar.', 'info');
    return;
  }

  // Usa o mesmo caminho do Balcão para registrar o empréstimo (ele marca o pedido como atendido)
  prepararBalcaoComPedido(ped, true);
  STATE.pedidoEmAtendimentoId = ped.id;
  if (ped.itemTipo === 'equip') registrarSaidaEquipamentoBalcao();
  else registrarSaidaMaterialBalcao();
  STATE.pedidoEmAtendimentoId = '';
  renderApp();
}

function prepararBalcaoComPedido(ped, ficarNaAba) {
  STATE.balcaoDestinatarioId = ped.pessoaId;
  STATE.balcaoMatricula = ped.matricula || '';
  STATE.balcaoBox = ped.box || '';
  if (ped.curso) STATE.balcaoCursoSaida = ped.curso;
  STATE.balcaoModo = 'equipamento';
  STATE.balcaoSaidaStatus = 'funcionando';
  STATE.balcaoObsSaida = ped.obs ? `Pedido ${ped.codigo}: ${ped.obs}` : `Pedido ${ped.codigo}`;
  STATE.balcaoEquipBusca = '';
  if (ped.itemTipo === 'equip') {
    STATE.balcaoEquipSelecionadoId = ped.itemId;
    STATE.balcaoMatSelecionadoId = '';
  } else {
    STATE.balcaoMatSelecionadoId = ped.itemId;
    STATE.balcaoEquipSelecionadoId = '';
    STATE.balcaoMatQtd = ped.qtd;
    STATE.balcaoMatModo = 'emprestimo';
  }
  if (!ficarNaAba) {
    STATE.pedidoEmAtendimentoId = ped.id;
    switchTab('balcao');
  }
}

function recusarPedidoEmprestimo(pedId) {
  const ped = STATE.pedidosEmprestimo.find(p => p.id === pedId);
  if (!ped) return;
  const inp = document.getElementById('ped-motivo-' + pedId);
  ped.status = 'recusado';
  ped.motivoRecusa = (inp && inp.value.trim()) || 'Sem motivo informado';
  ped.resolvidoEm = `${DATA_HOJE_BR} ${getHoraAtual()}`;
  ped.atendente = STATE.operadorAtual;
  STATE.pedRecusarId = '';
  renderApp();
  showToast(`Pedido ${ped.codigo} de ${ped.solicitante} marcado como "não dá".`, 'info',
    { texto: '↩ Desfazer', onclick: `reabrirPedidoEmprestimo('${ped.id}')` });
}

function reabrirPedidoEmprestimo(pedId) {
  const ped = STATE.pedidosEmprestimo.find(p => p.id === pedId);
  if (!ped) return;
  ped.status = 'esperando';
  delete ped.motivoRecusa; delete ped.resolvidoEm; delete ped.atendente;
  renderApp();
  showToast(`Pedido ${ped.codigo} voltou para "Esperando".`, 'info');
}

// Cancela um empréstimo lançado por engano (material ou equipamento), como se nunca tivesse saído

function cancelarEmprestimo(empId) {
  const idx = STATE.emprestimosAtivos.findIndex(e => e.id === empId);
  if (idx === -1) return;
  const emp = STATE.emprestimosAtivos[idx];
  if (emp.tipo === 'material') {
    const mat = STATE.materiais.find(m => m.id === emp.materialId);
    if (mat) devolverAoEstoque(mat, Number(emp.qtd) || 0, emp.lote, emp.lotesUsados);
    const tIdx = emp.transacaoId ? STATE.transacoes.findIndex(t => t.id === emp.transacaoId) : -1;
    if (tIdx >= 0) STATE.transacoes.splice(tIdx, 1);
  } else {
    const equip = STATE.equipamentosClinicos.find(e => e.id === emp.equipId || e.patrimonio === emp.patrimonio);
    if (equip) equip.status = 'disponivel';
  }
  STATE.emprestimosAtivos.splice(idx, 1);
  STATE.desfazerConfirmId = '';
  // Se o empréstimo veio de um pedido, o pedido volta para "Esperando"
  const ped = STATE.pedidosEmprestimo.find(p => p.empId === emp.id);
  if (ped) { ped.status = 'esperando'; delete ped.empId; delete ped.resolvidoEm; delete ped.atendente; }
  renderApp();
  showToast(`↩ Empréstimo cancelado: ${emp.equipamentoNome} voltou para o estoque.${ped ? ' O pedido voltou para "Esperando".' : ''}`, 'info');
}

function selecionarMatBalcao(id) {
  STATE.balcaoMatSelecionadoId = id;
  STATE.balcaoEquipSelecionadoId = '';
  STATE.balcaoMatQtd = 1;
  const m = STATE.materiais.find(x => x.id === id);
  STATE.balcaoMatModo = (m && m.modoSaida) || 'emprestimo';
  renderApp();
  const q = document.getElementById('balcao-mat-qtd');
  if (q) { q.focus(); q.select(); }
}

function renderGridEquipBalcaoHtml() {
  const equips = equipFiltradosBalcao();
  const mats = matFiltradosBalcao();
  const temBusca = (STATE.balcaoEquipBusca || '').trim();
  let html = '';

  if (equips.length) {
    html += `<div class="col-span-full text-[10px] font-black uppercase text-slate-400">🔌 Equipamentos (empréstimo com devolução)</div>`;
    // aparelhos iguais (mesmo nome) aparecem juntos: escolhe-se qual nº de série está saindo
    html += gruposDeEquipamentos(equips).map(g => {
      if (g.itens.length === 1) {
        const eq = g.itens[0];
        const sel = STATE.balcaoEquipSelecionadoId === eq.id;
        return `<button type="button" onclick="selecionarEquipBalcao('${eq.id}')" class="p-2.5 rounded-xl border-2 text-left transition ${sel ? 'border-[#8b0a31] bg-rose-50' : 'border-slate-200 bg-white hover:border-slate-400'}">
          <div class="font-mono text-[10px] font-black ${sel ? 'text-[#8b0a31]' : 'text-slate-500'}">${sel ? '● ' : ''}${escapeHtml(codigoEquip(eq))}</div>
          <div class="font-extrabold text-slate-900 leading-tight">${escapeHtml(eq.nome)}</div>
        </button>`;
      }
      return `
        <div class="col-span-full p-3 rounded-xl border border-slate-200 bg-white space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="font-black text-slate-900">${escapeHtml(g.nome)} <span class="text-emerald-700 font-extrabold">· ${g.itens.length} disponíveis</span></div>
            <div class="text-[11px] text-slate-500">Escolha qual aparelho está saindo</div>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            ${g.itens.map(eq => {
              const sel = STATE.balcaoEquipSelecionadoId === eq.id;
              return `<button type="button" onclick="selecionarEquipBalcao('${eq.id}')" class="px-2.5 py-2 rounded-lg text-left transition ${sel ? 'border-2 border-[#8b0a31] bg-rose-50' : 'border border-emerald-200 bg-emerald-50 hover:border-emerald-500'}">
                <div class="font-mono text-[11px] font-black truncate ${sel ? 'text-[#8b0a31]' : 'text-emerald-900'}">${escapeHtml(codigoEquip(eq))}</div>
                <div class="text-[10px] font-bold ${sel ? 'text-rose-700' : 'text-emerald-700'}">${sel ? 'Selecionado' : 'Disponível'}</div>
              </button>`;
            }).join('')}
          </div>
        </div>`;
    }).join('');
  }

  if (mats.length) {
    html += `<div class="col-span-full text-[10px] font-black uppercase text-slate-400 ${equips.length ? 'pt-1' : ''}">📦 Materiais do inventário (saída do estoque)</div>`;
    html += mats.map(m => {
      const sel = STATE.balcaoMatSelecionadoId === m.id;
      const saldo = getSaldoTotal(m);
      const semSaldo = saldo <= 0;
      return `<button type="button" ${semSaldo ? 'disabled' : `onclick="selecionarMatBalcao('${m.id}')"`} class="p-2.5 rounded-xl border-2 text-left transition ${semSaldo ? 'border-slate-100 bg-slate-50 opacity-60 cursor-not-allowed' : sel ? 'border-emerald-600 bg-emerald-50' : 'border-slate-200 bg-white hover:border-slate-400'}">
        <div class="flex items-center justify-between gap-1">
          <span class="font-mono text-[10px] font-black ${sel ? 'text-emerald-700' : 'text-slate-500'}">${sel ? '● ' : ''}${escapeHtml(m.codigo)}</span>
          <span class="text-[10px] font-black ${semSaldo ? 'text-rose-600' : saldo <= m.estoqueMinimo ? 'text-amber-700' : 'text-emerald-700'}">${semSaldo ? 'Sem saldo' : `${saldo} ${escapeHtml(m.unidade)}`}</span>
        </div>
        <div class="font-extrabold text-slate-900 leading-tight">${escapeHtml(m.nome)}</div>
        <div class="text-[10px] text-slate-500">${escapeHtml(m.prateleira)}</div>
      </button>`;
    }).join('');
  }

  if (!html) {
    html = `<div class="col-span-full p-4 text-center text-slate-500">${temBusca ? 'Nada encontrado no inventário nem nos equipamentos com essa busca.' : 'Nenhum equipamento disponível.'}</div>`;
  } else if (!temBusca) {
    html += `<div class="col-span-full text-[11px] text-slate-400 text-center pt-1">Digite na busca para ver também os materiais do inventário.</div>`;
  }
  return html;
}

function filtrarEquipBalcao(val) {
  STATE.balcaoEquipBusca = val;
  const equips = equipFiltradosBalcao();
  const mats = matFiltradosBalcao().filter(m => getSaldoTotal(m) > 0);
  if (equips.length + mats.length === 1) {
    if (equips.length) { STATE.balcaoEquipSelecionadoId = equips[0].id; STATE.balcaoMatSelecionadoId = ''; }
    else { STATE.balcaoMatSelecionadoId = mats[0].id; STATE.balcaoEquipSelecionadoId = ''; }
  }
  const grid = document.getElementById('balcao-equip-grid');
  if (grid) grid.innerHTML = renderGridEquipBalcaoHtml();
}

function enterBuscaEquipBalcao() {
  const equips = equipFiltradosBalcao();
  const mats = matFiltradosBalcao().filter(m => getSaldoTotal(m) > 0);
  // Já tem algo escolhido que está na lista? usa ele
  if (STATE.balcaoMatSelecionadoId && mats.some(m => m.id === STATE.balcaoMatSelecionadoId)) {
    renderApp();
    const q = document.getElementById('balcao-mat-qtd');
    if (q) { q.focus(); q.select(); }
    return;
  }
  if (STATE.balcaoEquipSelecionadoId && equips.some(e => e.id === STATE.balcaoEquipSelecionadoId)) {
    registrarSaidaEquipamentoBalcao();
    return;
  }
  if (equips.length) { selecionarEquipBalcao(equips[0].id); return; }
  if (mats.length) { selecionarMatBalcao(mats[0].id); }
}

function registrarSaidaMaterialBalcao() {
  const mat = STATE.materiais.find(m => m.id === STATE.balcaoMatSelecionadoId);
  if (!mat) {
    showToast('Escolha o material na busca.', 'erro');
    return;
  }
  const qtd = Math.max(1, Math.floor(Number(STATE.balcaoMatQtd) || 1));
  const pessoa = STATE.pessoasSalvas.find(p => p.id === STATE.balcaoDestinatarioId);
  const sol = STATE.solicitacoes.find(s => s.id === STATE.balcaoDestinatarioId);
  if (!pessoa && !sol) { showToast('Digite o nome, CPF ou matrícula de quem está retirando.', 'erro'); const bp = document.getElementById('balcao-pessoa-busca'); if (bp) bp.focus(); return; }
  const destinatario = pessoa ? pessoa.nome : (sol ? sol.solicitante : 'Solicitante Clínico');
  const modo = STATE.balcaoMatModo === 'consumo' ? 'consumo' : 'emprestimo';

  if (modo === 'emprestimo' && !(STATE.balcaoBox || '').trim()) {
    showToast('Para empréstimo, informe a clínica / box de quem está retirando.', 'erro');
    const b = document.getElementById('balcao-box'); if (b) b.focus();
    return;
  }

  const res = baixarEstoqueFEFO(mat, qtd);
  if (!res.ok) {
    showToast(res.erro, 'erro');
    return;
  }
  if (pessoa) {
    if ((STATE.balcaoMatricula || '').trim()) pessoa.matricula = STATE.balcaoMatricula.trim();
    if ((STATE.balcaoBox || '').trim()) pessoa.box = STATE.balcaoBox.trim();
  }

  mat.modoSaida = modo; // lembra a escolha para a próxima vez desse material

  registrarTransacao({
    tipo: 'saida',
    materialId: mat.id,
    materialNome: mat.nome,
    qtd,
    custoUnit: mat.custoUnit,
    lote: res.loteUsado,
    lotesUsados: res.lotesUsados,
    local: mat.prateleira,
    responsavel: destinatario,
    setor: STATE.balcaoCursoSaida,
    origem: modo === 'emprestimo'
      ? `Empréstimo - Balcão (${STATE.balcaoBox.trim()})`
      : `Saída Clínica - Balcão (${(STATE.balcaoBox || '').trim() || 'sem box'})`
  });
  const transacaoId = STATE.transacoes[0] && STATE.transacoes[0].id;

  if (modo === 'emprestimo') {
    const protocolo = novoProtocoloVistoria();
    STATE.emprestimosAtivos.unshift({
      id: gerarId('emp-'),
      tipo: 'material',
      transacaoId,
      protocolo,
      materialId: mat.id,
      qtd,
      unidade: mat.unidade,
      lote: res.loteUsado,
      lotesUsados: res.lotesUsados,
      equipamentoNome: `${qtd} ${mat.unidade} · ${mat.nome}`,
      patrimonio: mat.codigo,
      aluno: destinatario,
      matricula: (STATE.balcaoMatricula || '').trim(),
      box: STATE.balcaoBox.trim(),
      retirada: `${DATA_HOJE_BR} ${getHoraAtual()}`,
      statusSaida: 'funcionando',
      obsSaida: 'Material emprestado no balcão — deve voltar ao estoque.',
      atendenteSaida: STATE.operadorAtual
    });
    concluirPedidoEmAtendimento(STATE.emprestimosAtivos[0]);
  } else {
    STATE.historicoSaidasClinica.unshift({
      id: gerarId('sc-'),
      dataHora: `${DATA_HOJE_BR} ${getHoraAtual()}`,
      material: mat.nome,
      materialId: mat.id,
      qtd,
      destinatario,
      curso: STATE.balcaoCursoSaida,
      box: (STATE.balcaoBox || '').trim(),
      transacaoId,
      lotesUsados: res.lotesUsados,
      conferidoIntegro: true
    });
  }

  STATE.balcaoMatSelecionadoId = '';
  STATE.balcaoMatQtd = 1;
  STATE.balcaoEquipBusca = '';
  renderApp();
  if (modo === 'emprestimo') {
    showToast(`↩ Empréstimo: ${qtd} ${mat.unidade} de ${mat.nome} para ${destinatario}.`, 'sucesso',
      { texto: '↩ Desfazer', onclick: `cancelarEmprestimo('${STATE.emprestimosAtivos[0].id}')` });
  } else {
    showToast(`📤 Consumo: ${qtd} ${mat.unidade} de ${mat.nome} para ${destinatario}. Saldo: ${getSaldoTotal(mat)}.`, 'sucesso',
      { texto: '↩ Desfazer', onclick: `desfazerSaidaMaterial('${STATE.historicoSaidasClinica[0].id}')` });
  }
  const b = document.getElementById('balcao-equip-busca');
  if (b) b.focus();
}

function filtrarEmUsoBalcao(val) {
  STATE.balcaoEmUsoBusca = val;
  const box = document.getElementById('balcao-emuso-lista');
  if (box) box.innerHTML = renderListaEmUsoHtml();
}

function renderListaEmUsoHtml() {
  const lista = STATE.emprestimosAtivos.filter(e =>
    casaBusca(STATE.balcaoEmUsoBusca, e.aluno, e.matricula, e.patrimonio, e.equipamentoNome, e.protocolo));
  if (!STATE.emprestimosAtivos.length) return `<div class="p-6 text-center text-slate-500 border border-dashed border-slate-200 rounded-xl">Nenhum equipamento pendente de devolução.</div>`;
  if (!lista.length) return `<div class="p-4 text-center text-slate-500">Nada encontrado.</div>`;
  return lista.map(e => `
    <div class="p-3 rounded-xl border border-indigo-200 bg-indigo-50/40 space-y-2">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <div class="font-extrabold text-slate-900 leading-tight">${escapeHtml(e.equipamentoNome)}</div>
          <div class="text-[11px] text-slate-600"><span class="font-mono">${escapeHtml(e.patrimonio)}</span> · <strong>${escapeHtml(e.aluno)}</strong></div>
          <div class="text-[11px] text-slate-500">${escapeHtml(e.box)} · ${escapeHtml(e.retirada)}</div>
        </div>
        <button type="button" onclick="abrirModalTermoVistoria('${e.id}','ativo')" class="px-2 py-1 rounded-lg bg-white border border-slate-300 text-[11px]" title="Ver Termo de Saída (${escapeHtml(e.protocolo || 'VST')})">🧾</button>
      </div>
      ${STATE.desfazerConfirmId === e.id ? `
        <div class="p-2.5 rounded-lg bg-amber-50 border-2 border-amber-300 space-y-2">
          <div class="font-bold text-amber-950">Cancelar este empréstimo? Ele some de "Em Uso" e volta para o estoque, como se não tivesse saído.</div>
          <div class="flex gap-2">
            <button type="button" onclick="cancelarEmprestimo('${e.id}')" class="flex-1 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-black">↩ Sim, cancelar</button>
            <button type="button" onclick="STATE.desfazerConfirmId='';renderApp()" class="px-4 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 font-extrabold">Não</button>
          </div>
        </div>
      ` : `
        <div class="flex gap-1.5">
          <button type="button" onclick="devolucaoRapidaOK('${e.id}')" class="flex-1 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs">✅ Voltou OK</button>
          <button type="button" onclick="abrirModalVistoriaRetorno('${e.id}', true)" class="px-3 py-2.5 rounded-lg bg-white border-2 border-rose-300 text-rose-700 hover:bg-rose-50 font-black text-xs">⚠️ Avaria</button>
        </div>
        <button type="button" onclick="STATE.desfazerConfirmId='${e.id}';renderApp()" class="text-[10px] text-slate-400 hover:text-amber-700 hover:underline">Lançou errado? Cancelar empréstimo</button>
      `}
    </div>
  `).join('');
}

function devolucaoRapidaOK(empId) {
  const empIdx = STATE.emprestimosAtivos.findIndex(e => e.id === empId);
  if (empIdx === -1) return;
  finalizarRetornoEmprestimo(empIdx, 'funcionando', '');
}

function bloquearEquipamentoDefeituosoNaSaida() {
  const equip = STATE.equipamentosClinicos.find(e => e.id === STATE.balcaoEquipSelecionadoId);
  if (!equip) return;
  equip.status = 'manutencao';
  STATE.balcaoSaidaStatus = 'funcionando';
  renderApp();
  showToast(`${equip.nome} (${equip.patrimonio}) bloqueado e enviado para manutenção!`, 'info');
}

function abrirModalVistoriaRetorno(empId, preAvaria) {
  const emp = STATE.emprestimosAtivos.find(e => e.id === empId);
  if (!emp) return;
  STATE.vistoriaPreAvaria = !!preAvaria;
  abrirModal('vistoria_retorno', emp);
  setTimeout(() => { const o = document.getElementById('vr-obs'); if (o && preAvaria) o.focus(); }, 30);
}

function devolverEmprestimo(empId) {
  abrirModalVistoriaRetorno(empId);
}

function confirmarVistoriaRetorno(empId) {
  const empIdx = STATE.emprestimosAtivos.findIndex(e => e.id === empId);
  if (empIdx === -1) return;
  const emp = STATE.emprestimosAtivos[empIdx];

  const radio = document.querySelector('input[name="vr-status"]:checked');
  const statusRetorno = radio ? radio.value : 'funcionando';
  const obsRetorno = (document.getElementById('vr-obs').value || '').trim();

  if (statusRetorno === 'avaria' && !obsRetorno) {
    showToast('Descreva a avaria ou defeito encontrado no retorno!', 'erro');
    return;
  }
  finalizarRetornoEmprestimo(empIdx, statusRetorno, obsRetorno);
}

function finalizarRetornoEmprestimo(empIdx, statusRetorno, obsRetorno) {
  const emp = STATE.emprestimosAtivos[empIdx];
  if (emp.tipo === 'material') {
    // Material emprestado: se voltou OK, retorna ao estoque; com avaria, fica fora (perda)
    const mat = STATE.materiais.find(m => m.id === emp.materialId);
    if (mat && statusRetorno !== 'avaria') {
      devolverAoEstoque(mat, Number(emp.qtd) || 0, emp.lote, emp.lotesUsados);
      registrarTransacao({
        tipo: 'entrada',
        materialId: mat.id,
        materialNome: mat.nome,
        qtd: Number(emp.qtd) || 0,
        custoUnit: mat.custoUnit,
        lote: emp.lote,
        local: mat.prateleira,
        responsavel: emp.aluno,
        setor: 'Devolução de Empréstimo',
        origem: `Devolução de empréstimo (${emp.protocolo || ''})`
      });
    }
  } else {
    const equip = STATE.equipamentosClinicos.find(e => e.id === emp.equipId || e.patrimonio === emp.patrimonio);
    if (equip) {
      equip.status = statusRetorno === 'avaria' ? 'manutencao' : 'disponivel';
    }
  }

  STATE.historicoVistoriasClinicas.unshift({
    id: gerarId('vst-'),
    protocolo: emp.protocolo || novoProtocoloVistoria(),
    equipamentoNome: emp.equipamentoNome,
    patrimonio: emp.patrimonio,
    serie: emp.serie || '',
    solicitante: emp.aluno,
    matricula: emp.matricula,
    box: emp.box,
    saidaDataHora: emp.retirada,
    statusSaida: emp.statusSaida || 'funcionando',
    obsSaida: emp.obsSaida || 'Testado e liberado funcionando.',
    atendenteSaida: emp.atendenteSaida || STATE.operadorAtual,
    retornoDataHora: `${DATA_HOJE_BR} ${getHoraAtual()}`,
    statusRetorno,
    obsRetorno: obsRetorno || 'Testado no retorno — voltou 100% funcionando e completo.',
    atendenteRetorno: STATE.operadorAtual
  });

  STATE.emprestimosAtivos.splice(empIdx, 1);
  if (STATE.modalAberto) fecharModal();
  renderApp();

  if (statusRetorno === 'avaria') {
    showToast(emp.tipo === 'material'
      ? '⚠️ Devolução COM AVARIA registrada. O material não voltou para o estoque.'
      : '⚠️ Devolução registrada COM AVARIA! Equipamento bloqueado em Manutenção.', 'erro');
  } else if (emp.tipo === 'material') {
    showToast(`✅ Devolvido: ${emp.equipamentoNome} voltou para o estoque.`);
  } else {
    showToast(`✅ Baixa concluída: ${emp.equipamentoNome} voltou OK (${emp.aluno}).`);
  }
}

function abrirModalTermoVistoria(id, origem) {
  const reg = origem === 'historico'
    ? STATE.historicoVistoriasClinicas.find(v => v.id === id)
    : STATE.emprestimosAtivos.find(e => e.id === id);
  if (!reg) return;
  abrirModal('termo_vistoria', { reg, origem });
}

function copiarTermoVistoria() {
  const el = document.getElementById('termo-vistoria-texto');
  if (!el) return;
  copiarParaAreaTransferencia(el.value, 'Termo de vistoria copiado!');
}

function abrirModalNovoPedido() {
  abrirModal('novo_pedido');
}

function salvarNovoPedido() {
  const solicitante = (document.getElementById('np-sol').value || '').trim();
  const curso = document.getElementById('np-curso').value;
  const box = (document.getElementById('np-box').value || 'Clínica 01 · Box 01').trim();
  const prioridade = document.getElementById('np-prio').value;
  const matId = document.getElementById('np-mat').value;
  const qtd = Math.max(1, Number(document.getElementById('np-qtd').value) || 1);
  const mat = STATE.materiais.find(m => m.id === matId);

  if (!solicitante || !mat) {
    showToast('Preencha o solicitante e o material.', 'erro');
    return;
  }

  STATE.solicitacoes.push({
    id: gerarId('sol-'),
    senha: proximoNumero('CLN-', 3, STATE.solicitacoes.map(s => s.senha)),
    solicitante,
    curso,
    box,
    prioridade,
    horario: getHoraAtual(),
    itens: [{ matId: mat.id, nome: mat.nome, qtd }]
  });

  fecharModal();
  renderApp();
  showToast(`Pedido de ${solicitante} adicionado à fila!`);
}

function atenderSolicitacao(solId) {
  const idx = STATE.solicitacoes.findIndex(s => s.id === solId);
  if (idx === -1) return;
  const sol = STATE.solicitacoes[idx];
  const conferencia = conferirSaldoItens(sol.itens);
  if (!conferencia.ok) { showToast(conferencia.erro, 'erro'); return; }

  for (const it of sol.itens) {
    const mat = STATE.materiais.find(m => m.id === it.matId);
    if (mat) {
      const res = baixarEstoqueFEFO(mat, it.qtd);
      if (!res.ok) {
        showToast(res.erro, 'erro');
        return;
      }
      registrarTransacao({
        tipo: 'saida',
        materialId: mat.id,
        materialNome: mat.nome,
        qtd: it.qtd,
        custoUnit: mat.custoUnit,
        lote: res.loteUsado,
        lotesUsados: res.lotesUsados,
        local: mat.prateleira,
        responsavel: sol.solicitante,
        setor: sol.curso,
        origem: `Pedido Clínico ${sol.senha} (${sol.box})`
      });
    }
  }

  STATE.solicitacoes.splice(idx, 1);
  renderApp();
  showToast(`Pedido ${sol.senha} atendido e baixado do estoque!`);
}

function abrirModalNovoKit() {
  abrirModal('novo_kit');
}

function salvarNovoKit() {
  const titulo = (document.getElementById('nk-titulo').value || '').trim();
  const docente = (document.getElementById('nk-docente').value || '').trim();
  const setor = document.getElementById('nk-setor').value;
  const matId = document.getElementById('nk-mat').value;
  const qtd = Math.max(1, Number(document.getElementById('nk-qtd').value) || 1);
  const mat = STATE.materiais.find(m => m.id === matId);

  if (!titulo || !docente || !mat) {
    showToast('Preencha todos os campos do kit.', 'erro');
    return;
  }

  STATE.kitsDocentes.push({
    id: gerarId('kit-'),
    titulo,
    docente,
    setor,
    itens: [{ matId: mat.id, nome: mat.nome, qtd }]
  });

  fecharModal();
  renderApp();
  showToast(`Kit "${titulo}" criado!`);
}

function dispensarKitDocente(kitId) {
  const kit = STATE.kitsDocentes.find(k => k.id === kitId);
  if (!kit) return;
  const conferencia = conferirSaldoItens(kit.itens);
  if (!conferencia.ok) { showToast(conferencia.erro, 'erro'); return; }

  for (const it of kit.itens) {
    const mat = STATE.materiais.find(m => m.id === it.matId);
    if (mat) {
      const res = baixarEstoqueFEFO(mat, it.qtd);
      if (!res.ok) {
        showToast(res.erro, 'erro');
        return;
      }
      registrarTransacao({
        tipo: 'saida',
        materialId: mat.id,
        materialNome: mat.nome,
        qtd: it.qtd,
        custoUnit: mat.custoUnit,
        lote: res.loteUsado,
        lotesUsados: res.lotesUsados,
        local: mat.prateleira,
        responsavel: kit.docente,
        setor: kit.setor,
        origem: `Kit Docente: ${kit.titulo}`
      });
    }
  }

  renderApp();
  showToast(`Kit "${kit.titulo}" dispensado para ${kit.docente}!`);
}

function abrirModalNovoEmprestimo() {
  STATE.tabAtiva = 'balcao';
  STATE.balcaoModo = 'equipamento';
  renderApp();
  showToast('Escolha o solicitante e o equipamento e clique em Liberar.', 'info');
}

// ---------------------------------------------------------------- PAINEL CLÍNICO
// Visão do dia para quem está sozinho no balcão: o que precisa de atenção primeiro,
// o que está fora, o que foi pedido e o que está acabando — tudo com o botão de ação ao lado.
function dadosPainelClinico() {
  const emUso = STATE.emprestimosAtivos
    .map(e => ({ ...e, tempo: tempoDesdeTv(e.retirada) }))
    .sort((a, b) => (b.tempo.atrasado - a.tempo.atrasado) || (b.tempo.minutos - a.tempo.minutos));
  const pedidos = pedidosEsperando();
  const pedidosHoje = pedidos.filter(p => diasEntre(DATA_HOJE_ISO, p.precisaData) <= 0);
  const equips = STATE.equipamentosClinicos;
  const manutencao = equips.filter(e => e.status === 'manutencao');
  const estoqueBaixo = STATE.materiais
    .map(m => ({ m, saldo: getSaldoTotal(m) }))
    .filter(x => x.saldo <= (Number(x.m.estoqueMinimo) || 0))
    .sort((a, b) => (a.saldo / Math.max(1, a.m.estoqueMinimo)) - (b.saldo / Math.max(1, b.m.estoqueMinimo)));
  const hojeBR = DATA_HOJE_BR;
  const hoje = {
    saidas: STATE.transacoes.filter(t => t.tipo === 'saida' && t.dataIso === DATA_HOJE_ISO).length,
    emprestimos: STATE.emprestimosAtivos.filter(e => String(e.retirada || '').startsWith(hojeBR)).length
      + STATE.historicoVistoriasClinicas.filter(v => String(v.saidaDataHora || '').startsWith(hojeBR)).length,
    devolucoes: STATE.historicoVistoriasClinicas.filter(v => String(v.retornoDataHora || '').startsWith(hojeBR)).length,
    avarias: STATE.historicoVistoriasClinicas.filter(v => String(v.retornoDataHora || '').startsWith(hojeBR) && v.statusRetorno === 'avaria').length
  };
  return { emUso, atrasados: emUso.filter(e => e.tempo.atrasado), pedidos, pedidosHoje, equips, manutencao, estoqueBaixo, hoje };
}

function renderTabCentralPainel() {
  const d = dadosPainelClinico();
  const agora = new Date();
  const h = agora.getHours();
  const saudacao = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  const primeiroNome = String(STATE.operadorAtual || '').split(' ')[0];
  const diasSemana = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  const disponiveis = d.equips.filter(e => e.status === 'disponivel').length;
  const urgentesFila = STATE.solicitacoes.filter(s => s.prioridade === 'Urgente');

  // ---- "Precisa de atenção": só aparece o que tem
  const alertas = [];
  if (d.atrasados.length) alertas.push({ cor: 'rose', icone: '⏰', texto: `${d.atrasados.length} devolução(ões) atrasada(s) — saiu em outro dia e ainda não voltou`, acao: `switchTab('balcao')`, botao: 'Ver no balcão' });
  if (d.pedidosHoje.length) alertas.push({ cor: 'amber', icone: '📋', texto: `${d.pedidosHoje.length} pedido(s) de empréstimo para hoje ou atrasado(s)`, acao: `switchTab('pedidos_emprestimo')`, botao: 'Ver pedidos' });
  if (urgentesFila.length) alertas.push({ cor: 'amber', icone: '🚨', texto: `${urgentesFila.length} pedido(s) URGENTE(S) na fila clínica`, acao: `switchTab('fila')`, botao: 'Ver fila' });
  if (d.manutencao.length) alertas.push({ cor: 'slate', icone: '🔧', texto: `${d.manutencao.length} equipamento(s) em manutenção`, acao: `document.getElementById('painel-equip').scrollIntoView({behavior:'smooth'})`, botao: 'Ver' });
  const semSaldo = d.estoqueBaixo.filter(x => x.saldo <= 0).length;
  if (d.estoqueBaixo.length) alertas.push({ cor: semSaldo ? 'rose' : 'amber', icone: '📦', texto: `${d.estoqueBaixo.length} material(is) no estoque mínimo${semSaldo ? ` (${semSaldo} zerado(s))` : ''}`, acao: `document.getElementById('painel-estoque').scrollIntoView({behavior:'smooth'})`, botao: 'Ver' });
  const coresAlerta = {
    rose: 'bg-rose-50 border-rose-200 text-rose-900',
    amber: 'bg-amber-50 border-amber-200 text-amber-950',
    slate: 'bg-slate-50 border-slate-200 text-slate-800'
  };

  const kpi = (valor, rotulo, detalhe, cor, acao) => `
    <button type="button" onclick="${acao}" class="card-panel p-4 text-left hover:border-slate-400 hover:shadow transition">
      <div class="text-[11px] font-bold text-slate-500">${rotulo}</div>
      <div class="mt-1 text-3xl font-black leading-none ${cor}">${valor}</div>
      <div class="mt-1.5 text-[11px] text-slate-400">${detalhe}</div>
    </button>`;

  const corStatus = { disponivel: 'bg-emerald-500', emprestado: 'bg-indigo-500', manutencao: 'bg-amber-500' };
  const rotuloStatus = { disponivel: 'Disponível', emprestado: 'Em uso', manutencao: 'Manutenção' };

  return `
    <div class="space-y-5 text-xs">
      <!-- Saudação + resumo do dia -->
      <div class="card-panel p-5 bg-gradient-to-r from-[#530419] to-[#8b0a31] text-white flex flex-wrap items-center justify-between gap-4">
        <div>
          <div class="text-lg font-black">${saudacao}, ${escapeHtml(primeiroNome)}!</div>
          <div class="text-rose-100/90 capitalize">${diasSemana[agora.getDay()]}, ${DATA_HOJE_BR}</div>
        </div>
        <div class="flex flex-wrap gap-2">
          <span class="px-3 py-2 rounded-xl bg-white/15 font-extrabold">📤 ${d.hoje.saidas} saída(s) hoje</span>
          <span class="px-3 py-2 rounded-xl bg-white/15 font-extrabold">🔌 ${d.hoje.emprestimos} empréstimo(s)</span>
          <span class="px-3 py-2 rounded-xl bg-white/15 font-extrabold">↩ ${d.hoje.devolucoes} devolução(ões)${d.hoje.avarias ? ` · ⚠️ ${d.hoje.avarias} c/ avaria` : ''}</span>
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="button" onclick="switchTab('balcao')" class="px-4 py-2.5 rounded-xl bg-white text-[#8b0a31] hover:bg-rose-50 font-black">🛡️ Abrir Balcão</button>
          <button type="button" onclick="abrirNovoPedido();switchTab('pedidos_emprestimo')" class="px-3.5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 font-extrabold">+ Pedido de empréstimo</button>
        </div>
      </div>

      <!-- Precisa de atenção -->
      ${alertas.length ? `
        <div class="space-y-2">
          ${alertas.map(a => `
            <div class="p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${coresAlerta[a.cor]}">
              <span class="font-extrabold">${a.icone} ${escapeHtml(a.texto)}</span>
              <button type="button" onclick="${a.acao}" class="px-3 py-1.5 rounded-lg bg-white border border-current/20 font-black">${a.botao} →</button>
            </div>`).join('')}
        </div>
      ` : `
        <div class="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-extrabold">✅ Tudo em dia: nada atrasado, nenhum pedido urgente e nenhum material no mínimo.</div>
      `}

      <!-- Números principais (clicáveis) -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
        ${kpi(`${disponiveis}<span class="text-base text-slate-400">/${d.equips.length}</span>`, 'Equipamentos disponíveis', d.manutencao.length ? `${d.manutencao.length} em manutenção` : 'Nenhum em manutenção', 'text-emerald-700', `document.getElementById('painel-equip').scrollIntoView({behavior:'smooth'})`)}
        ${kpi(d.emUso.length, 'Fora — aguardando devolução', d.atrasados.length ? `<span class="text-rose-600 font-bold">${d.atrasados.length} atrasado(s)</span>` : 'Nenhum atrasado', d.atrasados.length ? 'text-rose-700' : 'text-indigo-700', `switchTab('balcao')`)}
        ${kpi(d.pedidos.length + STATE.solicitacoes.length, 'Pedidos aguardando', `${d.pedidos.length} empréstimo(s) · ${STATE.solicitacoes.length} na fila`, 'text-amber-600', `switchTab('pedidos_emprestimo')`)}
        ${kpi(d.estoqueBaixo.length, 'Materiais no mínimo', semSaldo ? `<span class="text-rose-600 font-bold">${semSaldo} sem saldo</span>` : 'Nenhum zerado', d.estoqueBaixo.length ? 'text-rose-700' : 'text-slate-900', `document.getElementById('painel-estoque').scrollIntoView({behavior:'smooth'})`)}
      </div>

      <div class="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <!-- Fora agora -->
        <div class="xl:col-span-2 card-panel p-5 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-sm font-extrabold text-slate-900">🔒 Fora agora — aguardando devolução <span class="ml-1 px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[11px]">${d.emUso.length}</span></h2>
            <span class="text-[11px] text-slate-400">Mais antigo primeiro</span>
          </div>
          <div class="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
            ${d.emUso.map(e => `
              <div class="py-2.5 flex flex-wrap items-center justify-between gap-2 ${e.tempo.atrasado ? 'bg-rose-50/60 -mx-2 px-2 rounded-lg' : ''}">
                <div class="min-w-0">
                  <div class="font-extrabold text-slate-900 truncate">${e.tipo === 'material' ? '📦' : '🔌'} ${escapeHtml(e.equipamentoNome)} <span class="font-mono text-[10px] text-slate-500">${escapeHtml(e.patrimonio)}</span></div>
                  <div class="text-slate-600"><strong>${escapeHtml(e.aluno)}</strong> · ${escapeHtml(e.box)}${e.statusSaida === 'ressalva' ? ' · <span class="text-amber-700 font-bold">saiu c/ ressalva</span>' : ''}</div>
                </div>
                <div class="flex items-center gap-2">
                  <span class="px-2 py-1 rounded-lg font-black whitespace-nowrap ${e.tempo.atrasado ? 'bg-rose-600 text-white' : e.tempo.minutos > 240 ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-600'}">${e.tempo.atrasado ? '⏰ ' : ''}${escapeHtml(e.tempo.texto || e.retirada)}</span>
                  <button type="button" onclick="devolucaoRapidaOK('${escapeHtml(e.id)}')" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black">✅ Voltou OK</button>
                  <button type="button" onclick="abrirModalVistoriaRetorno('${escapeHtml(e.id)}', true)" title="Voltou com problema" class="px-2.5 py-1.5 rounded-lg bg-white border-2 border-rose-300 text-rose-700 hover:bg-rose-50 font-black">⚠️</button>
                </div>
              </div>
            `).join('') || '<div class="py-8 text-center text-slate-500">Tudo devolvido. 👏</div>'}
          </div>
        </div>

        <!-- Pedidos -->
        <div class="card-panel p-5 space-y-3">
          <div class="flex items-center justify-between">
            <h2 class="text-sm font-extrabold text-slate-900">📋 Pedidos</h2>
            <button type="button" onclick="switchTab('pedidos_emprestimo')" class="text-[11px] font-extrabold text-[#8b0a31] hover:underline">Ver todos →</button>
          </div>
          <div class="space-y-2 max-h-[420px] overflow-y-auto">
            ${d.pedidos.slice(0, 6).map(p => {
              const disp = disponibilidadePedido(p);
              return `
                <div class="p-2.5 rounded-xl border border-slate-200 space-y-1.5">
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                      <div class="font-extrabold text-slate-900 truncate">${escapeHtml(p.itemNome)}${p.qtd > 1 ? ` <span class="text-slate-500">×${p.qtd}</span>` : ''}</div>
                      <div class="text-slate-600 truncate">${escapeHtml(p.solicitante)}</div>
                    </div>
                    ${prazoPedidoHtml(p)}
                  </div>
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-[11px] font-bold ${disp.ok ? 'text-emerald-700' : 'text-rose-700'}">${disp.ok ? '✅' : '⛔'} ${escapeHtml(disp.texto)}</span>
                    ${disp.ok ? `<button type="button" onclick="atenderPedidoEmprestimo('${escapeHtml(p.id)}')" class="px-2.5 py-1 rounded-lg bg-[#8b0a31] text-white font-black">Emprestar</button>` : ''}
                  </div>
                </div>`;
            }).join('')}
            ${STATE.solicitacoes.map(s => `
              <div class="p-2.5 rounded-xl border ${s.prioridade === 'Urgente' ? 'border-rose-300 bg-rose-50/50' : 'border-slate-200'} space-y-1.5">
                <div class="flex items-center gap-2">
                  <span class="px-2 py-0.5 rounded bg-slate-900 text-white font-mono font-bold text-[10px]">${escapeHtml(s.senha)}</span>
                  <strong class="text-slate-900 truncate">${escapeHtml(s.solicitante)}</strong>
                  ${s.prioridade === 'Urgente' ? '<span class="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[9px] font-black">URGENTE</span>' : ''}
                </div>
                <div class="text-slate-600">${s.itens.map(i => `${Number(i.qtd) || 0}x ${escapeHtml(i.nome)}`).join(', ')}</div>
                <div class="flex items-center justify-between">
                  <span class="text-[11px] text-slate-400">${escapeHtml(s.box)} · ${escapeHtml(s.horario)}</span>
                  <button type="button" onclick="atenderSolicitacao('${escapeHtml(s.id)}')" class="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-black">✅ Atender</button>
                </div>
              </div>
            `).join('')}
            ${!d.pedidos.length && !STATE.solicitacoes.length ? '<div class="py-8 text-center text-slate-500">Nenhum pedido aguardando.</div>' : ''}
          </div>
        </div>
      </div>

      <div class="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <!-- Equipamentos -->
        <div id="painel-equip" class="card-panel p-5 space-y-3">
          <div class="flex items-center justify-between">
            <h2 class="text-sm font-extrabold text-slate-900">🔌 Equipamentos</h2>
            <span class="flex gap-3 text-[11px] text-slate-500">
              <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>Disponível</span>
              <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-full bg-indigo-500"></span>Em uso</span>
              <span class="flex items-center gap-1"><span class="w-2.5 h-2.5 rounded-full bg-amber-500"></span>Manutenção</span>
            </span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            ${gruposDeEquipamentos(d.equips).map(g => {
              if (g.itens.length === 1) {
                const e = g.itens[0];
                const emp = emprestimoDoEquip(e);
                return `
                <div class="p-2.5 rounded-xl border border-slate-200 flex items-start gap-2">
                  <span class="mt-1 w-3 h-3 rounded-full flex-shrink-0 ${corStatus[e.status] || 'bg-slate-400'}"></span>
                  <div class="min-w-0 flex-1">
                    <div class="font-extrabold text-slate-900 leading-tight">${escapeHtml(e.nome)}</div>
                    <div class="text-[11px] text-slate-500"><span class="font-mono">${escapeHtml(codigoEquip(e))}</span> · ${rotuloStatus[e.status] || escapeHtml(e.status)}${emp ? ` com <strong>${escapeHtml(emp.aluno)}</strong>` : ''}</div>
                    ${e.status === 'manutencao' ? `<button type="button" onclick="liberarEquipamentoManutencao('${escapeHtml(e.id)}')" class="mt-1 text-[11px] font-black text-emerald-700 hover:underline">✔ Consertado — liberar</button>` : ''}
                  </div>
                </div>`;
              }
              const t = g.itens.length;
              return `
                <div class="p-2.5 rounded-xl border border-slate-200 sm:col-span-2 space-y-1.5">
                  <div class="flex items-center justify-between gap-2">
                    <div class="font-extrabold text-slate-900 leading-tight">${escapeHtml(g.nome)}</div>
                    <div class="text-[11px] text-slate-500"><strong class="text-emerald-700">${g.disp}</strong> / ${t} disponíveis${g.uso ? ` · ${g.uso} em uso` : ''}${g.manut ? ` · ${g.manut} manutenção` : ''}</div>
                  </div>
                  <div class="flex h-1.5 rounded-full overflow-hidden bg-slate-100">
                    <div class="bg-emerald-500" style="width:${(g.disp / t * 100).toFixed(2)}%"></div>
                    <div class="bg-indigo-500" style="width:${(g.uso / t * 100).toFixed(2)}%"></div>
                    <div class="bg-amber-500" style="width:${(g.manut / t * 100).toFixed(2)}%"></div>
                  </div>
                  ${g.itens.filter(e => e.status === 'manutencao').map(e => `<button type="button" onclick="liberarEquipamentoManutencao('${escapeHtml(e.id)}')" class="mr-2 text-[11px] font-black text-emerald-700 hover:underline">✔ ${escapeHtml(codigoEquip(e))} consertado — liberar</button>`).join('')}
                </div>`;
            }).join('') || '<div class="py-6 text-center text-slate-500 col-span-full">Nenhum equipamento cadastrado.</div>'}
          </div>
        </div>

        <!-- Estoque no mínimo -->
        <div id="painel-estoque" class="card-panel p-5 space-y-3">
          <div class="flex items-center justify-between">
            <h2 class="text-sm font-extrabold text-slate-900">📦 Materiais acabando</h2>
            <button type="button" onclick="switchTab('central_inventario')" class="text-[11px] font-extrabold text-[#8b0a31] hover:underline">Ver inventário →</button>
          </div>
          <div class="divide-y divide-slate-100 max-h-[360px] overflow-y-auto">
            ${d.estoqueBaixo.slice(0, 12).map(({ m, saldo }) => {
              const pct = Math.min(100, (saldo / Math.max(1, m.estoqueMinimo)) * 100);
              return `
                <div class="py-2 flex items-center justify-between gap-3">
                  <div class="min-w-0 flex-1">
                    <div class="font-extrabold text-slate-900 truncate">${escapeHtml(m.nome)}</div>
                    <div class="mt-1 h-1.5 rounded-full bg-slate-100 overflow-hidden"><div class="h-full rounded-full ${saldo <= 0 ? 'bg-rose-600' : 'bg-amber-500'}" style="width:${Math.max(3, pct)}%"></div></div>
                  </div>
                  <span class="text-right whitespace-nowrap font-black ${saldo <= 0 ? 'text-rose-700' : 'text-amber-700'}">${saldo} <span class="font-semibold text-slate-400">/ mín. ${Number(m.estoqueMinimo) || 0} ${escapeHtml(m.unidade)}</span></span>
                  ${typeof abrirModalNovaEntrada === 'function' ? `<button type="button" onclick="abrirModalNovaEntrada('${escapeHtml(m.id)}')" title="Registrar entrada" class="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 font-black">+</button>` : ''}
                </div>`;
            }).join('') || '<div class="py-8 text-center text-slate-500">Nenhum material no estoque mínimo. 👍</div>'}
            ${d.estoqueBaixo.length > 12 ? `<div class="pt-2 text-center text-slate-500">+ ${d.estoqueBaixo.length - 12} outros</div>` : ''}
          </div>
        </div>
      </div>

      <!-- TV -->
      <div class="card-panel p-4 flex flex-wrap items-center justify-between gap-3 bg-slate-900 text-white">
        <span>
          <span class="block text-sm font-black">📺 Mostrar na TV das Clínicas</span>
          <span class="block text-slate-300">TV ligada neste computador como 2ª tela? Use <strong>Outra janela</strong>: você continua no balcão e a TV se atualiza sozinha.</span>
        </span>
        <span class="flex flex-wrap gap-2">
          <button type="button" onclick="abrirTvOutraJanela()" class="px-4 py-2 rounded-xl bg-white text-slate-900 hover:bg-slate-100 font-black">🪟 Abrir em outra janela</button>
          <button type="button" onclick="openTvMode()" class="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 font-black">📺 Tela cheia aqui</button>
        </span>
      </div>
    </div>
  `;
}

// O painel mostra "há X min": redesenha a cada minuto enquanto estiver aberto
setInterval(() => {
  if (!['central_painel', 'central_boxes'].includes(STATE.tabAtiva) || STATE.modalAberto || !SYNC.carregado) return;
  const foco = document.activeElement;
  if (foco && /INPUT|TEXTAREA|SELECT/.test(foco.tagName)) return;
  renderApp();
}, 60000);

function renderTabBalcao() {
  if (STATE.balcaoModo === 'insumo') STATE.balcaoModo = 'equipamento';
  const cursos = listaCursosClinica();
  if (!cursos.includes(STATE.balcaoCursoSaida)) STATE.balcaoCursoSaida = cursos[0];
  const equipDisponiveis = STATE.equipamentosClinicos.filter(e => e.status === 'disponivel');
  const equipManutencao = STATE.equipamentosClinicos.filter(e => e.status === 'manutencao');
  const equipSel = equipDisponiveis.find(e => e.id === STATE.balcaoEquipSelecionadoId) || null;
  const matSel = equipSel ? null : (STATE.materiais.find(m => m.id === STATE.balcaoMatSelecionadoId) || null);
  const pedidoAtendendo = STATE.pedidosEmprestimo.find(p => p.id === STATE.pedidoEmAtendimentoId && p.status === 'esperando') || null;
  const pedidosUrgentes = pedidosEsperando().filter(p => diasEntre(DATA_HOJE_ISO, p.precisaData) <= 0);
  const pessoaBalcao = STATE.pessoasSalvas.find(p => p.id === STATE.balcaoDestinatarioId);
  const solBalcao = STATE.solicitacoes.find(s => s.id === STATE.balcaoDestinatarioId);
  const nomeSolicitanteBalcao = pessoaBalcao ? pessoaBalcao.nome : (solBalcao ? solBalcao.solicitante : 'solicitante');
  const vistoriasFiltradas = STATE.historicoVistoriasClinicas.filter(v => STATE.balcaoAuditoriaFiltro === 'todos' || v.statusRetorno === STATE.balcaoAuditoriaFiltro);

  return `
    <div class="space-y-5">
      <div class="card-panel p-4 bg-gradient-to-r from-[#530419] to-[#8b0a31] text-white flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center text-lg flex-shrink-0">🛡️</div>
          <div>
            <div class="text-sm font-black">Controle Rígido de Saída &amp; Retorno Clínico (Balcão)</div>
            <div class="text-xs text-rose-100/90">Toda saída exige conferência de funcionamento na presença do solicitante — e o retorno exige nova vistoria para proteção da equipe.</div>
          </div>
        </div>
        <div class="flex flex-wrap gap-2 text-xs">
          <span class="px-3 py-1.5 rounded-lg bg-white/15 font-extrabold">🔒 Em uso: ${STATE.emprestimosAtivos.length}</span>
          <span class="px-3 py-1.5 rounded-lg ${equipManutencao.length ? 'bg-amber-400 text-slate-950' : 'bg-white/15 text-white'} font-extrabold">🔧 Manutenção: ${equipManutencao.length}</span>
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap gap-2 text-xs">
          <button type="button" onclick="STATE.balcaoModo='equipamento';renderApp()" class="px-4 py-2 rounded-xl font-extrabold transition ${STATE.balcaoModo === 'equipamento' ? 'bg-[#8b0a31] text-white shadow-sm' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'}">
            🔌 Equipamentos &amp; Instrumentais (Ida e Volta)
          </button>
          <button type="button" onclick="STATE.balcaoModo='auditoria';renderApp()" class="px-4 py-2 rounded-xl font-extrabold transition ${STATE.balcaoModo === 'auditoria' ? 'bg-slate-900 text-white shadow-sm' : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'}">
            🧾 Livro de Vistorias (${STATE.historicoVistoriasClinicas.length})
          </button>
        </div>
        <button type="button" onclick="abrirRelatorioSaidas('hoje')" class="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-[#8b0a31] text-xs font-extrabold">
          📄 Puxar Relatório de Saídas
        </button>
      </div>

      ${pedidoAtendendo ? `
        <div class="p-3.5 rounded-xl bg-sky-50 border-2 border-sky-300 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div class="text-sky-950"><strong>📋 Atendendo o pedido ${escapeHtml(pedidoAtendendo.codigo)}</strong> de ${escapeHtml(pedidoAtendendo.solicitante)} — confira o box e clique em Liberar.</div>
          <button type="button" onclick="STATE.pedidoEmAtendimentoId='';switchTab('pedidos_emprestimo')" class="px-3 py-1.5 rounded-lg bg-white border border-sky-300 font-bold">Voltar aos pedidos</button>
        </div>
      ` : pedidosUrgentes.length ? `
        <button type="button" onclick="switchTab('pedidos_emprestimo')" class="w-full p-3 rounded-xl bg-amber-50 border-2 border-amber-300 hover:bg-amber-100 flex items-center justify-between gap-2 text-xs text-left">
          <span class="text-amber-950"><strong>📋 ${pedidosUrgentes.length} pedido${pedidosUrgentes.length > 1 ? 's' : ''} de empréstimo para hoje ou atrasado${pedidosUrgentes.length > 1 ? 's' : ''}</strong> — ${pedidosUrgentes.slice(0, 3).map(p => escapeHtml(p.solicitante.split(' ')[0]) + ': ' + escapeHtml(p.itemNome)).join(' · ')}</span>
          <span class="font-black text-amber-900 whitespace-nowrap">Ver pedidos →</span>
        </button>
      ` : ''}

      ${STATE.balcaoModo === 'auditoria' ? `
        <div class="card-panel p-5 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="text-base font-extrabold text-slate-900">🧾 Livro de Auditoria — Vistorias de Ida &amp; Volta</h2>
              <p class="text-xs text-slate-500">Registro completo de como cada produto saiu e como retornou, com nome do atendente e termo copiável.</p>
            </div>
            <div class="flex gap-1.5 text-xs">
              <button type="button" onclick="STATE.balcaoAuditoriaFiltro='todos';renderApp()" class="px-3 py-1.5 rounded-lg font-extrabold ${STATE.balcaoAuditoriaFiltro === 'todos' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}">Todos (${STATE.historicoVistoriasClinicas.length})</button>
              <button type="button" onclick="STATE.balcaoAuditoriaFiltro='funcionando';renderApp()" class="px-3 py-1.5 rounded-lg font-extrabold ${STATE.balcaoAuditoriaFiltro === 'funcionando' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700'}">✅ Voltou Funcionando</button>
              <button type="button" onclick="STATE.balcaoAuditoriaFiltro='avaria';renderApp()" class="px-3 py-1.5 rounded-lg font-extrabold ${STATE.balcaoAuditoriaFiltro === 'avaria' ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-700'}">⚠️ Com Avaria</button>
            </div>
          </div>

          <div class="space-y-3 text-xs">
            ${vistoriasFiltradas.length === 0 ? `<div class="p-8 text-center text-slate-500">Nenhuma vistoria concluída com este filtro.</div>` : vistoriasFiltradas.map(v => `
              <div class="p-4 rounded-xl border ${v.statusRetorno === 'avaria' ? 'border-rose-300 bg-rose-50/40' : 'border-slate-200 bg-white'} space-y-2.5">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span class="px-2 py-0.5 rounded bg-slate-900 text-white font-mono font-bold text-[10px]">${escapeHtml(v.protocolo)}</span>
                    <strong class="ml-1.5 text-sm text-slate-900">${escapeHtml(v.equipamentoNome)}</strong>
                    <span class="ml-1 font-mono text-indigo-700 font-bold">(${escapeHtml(v.patrimonio)})</span>
                  </div>
                  <button type="button" onclick="abrirModalTermoVistoria('${v.id}','historico')" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-extrabold">🧾 Ver / Copiar Termo</button>
                </div>
                <div class="text-slate-600">Solicitante: <strong>${escapeHtml(v.solicitante)}</strong> (Mat.: ${escapeHtml(v.matricula)}) · ${escapeHtml(v.box)}</div>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-1">
                  <div class="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                    <div class="font-extrabold text-emerald-900">📤 SAÍDA (${escapeHtml(v.saidaDataHora)}): ${v.statusSaida === 'ressalva' ? '⚠️ Com Ressalva' : '✅ Saiu FUNCIONANDO'}</div>
                    <div class="text-slate-600 mt-0.5">Atendente: <strong>${escapeHtml(v.atendenteSaida)}</strong> · ${escapeHtml(v.obsSaida)}</div>
                  </div>
                  <div class="p-2.5 rounded-lg ${v.statusRetorno === 'avaria' ? 'bg-rose-100/80 border border-rose-300' : 'bg-emerald-50 border border-emerald-200'}">
                    <div class="font-extrabold ${v.statusRetorno === 'avaria' ? 'text-rose-900' : 'text-emerald-900'}">📥 RETORNO (${escapeHtml(v.retornoDataHora)}): ${v.statusRetorno === 'avaria' ? '⚠️ VOLTOU COM AVARIA' : '✅ Voltou FUNCIONANDO'}</div>
                    <div class="text-slate-700 mt-0.5">Atendente: <strong>${escapeHtml(v.atendenteRetorno)}</strong> · ${escapeHtml(v.obsRetorno)}</div>
                  </div>
                </div>
              </div>
            `).join('')}
          </div>

          ${equipManutencao.length ? `
            <div class="pt-4 border-t border-slate-200 space-y-2">
              <h3 class="text-xs font-black uppercase text-rose-700">🔧 Equipamentos Bloqueados em Manutenção (${equipManutencao.length})</h3>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                ${equipManutencao.map(eq => `
                  <div class="p-3 rounded-xl bg-amber-50 border border-amber-300 flex items-center justify-between gap-2">
                    <div>
                      <div class="font-extrabold text-slate-900">${escapeHtml(eq.nome)}</div>
                      <div class="font-mono text-[11px] text-amber-900">${escapeHtml(eq.patrimonio)} · Saída bloqueada</div>
                    </div>
                    <button type="button" onclick="liberarEquipamentoManutencao('${eq.id}')" class="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-extrabold">✅ Liberar após Reparo</button>
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}
        </div>
      ` : `
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div class="lg:col-span-2 card-panel p-5 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="text-base font-extrabold text-slate-900">
                ${STATE.balcaoModo === 'equipamento' ? '🔌 Saída de Equipamentos e Materiais' : '🧪 Saída Conferida de Insumos Clínicos'}
              </h2>
              <span class="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-[11px] font-extrabold">Atendente: ${escapeHtml(STATE.operadorAtual)}</span>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <label for="balcao-pessoa-busca" class="block font-bold text-slate-700 mb-1">Quem está retirando? <span class="text-rose-600">*</span></label>
                ${(pessoaBalcao || solBalcao) ? `
                  <div class="flex items-center gap-2 rounded-xl border-2 border-emerald-400 bg-emerald-50 px-3 py-1.5">
                    <div class="w-7 h-7 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[10px] font-black flex-shrink-0">${escapeHtml(iniciaisNome(nomeSolicitanteBalcao))}</div>
                    <div class="min-w-0 flex-1">
                      <div class="font-extrabold text-slate-900 truncate">${escapeHtml(nomeSolicitanteBalcao)}</div>
                      <div class="text-[10px] text-slate-500 truncate">${pessoaBalcao ? [pessoaBalcao.matricula ? 'Mat./CPF ' + escapeHtml(pessoaBalcao.matricula) : '', escapeHtml(pessoaBalcao.cargo || '')].filter(Boolean).join(' · ') : 'Pedido na fila ' + escapeHtml(solBalcao.senha)}</div>
                    </div>
                    <button type="button" onclick="trocarPessoaBalcao()" class="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-[11px] font-extrabold text-slate-600 hover:text-[#8b0a31]">Trocar</button>
                  </div>
                ` : `
                  <input id="balcao-pessoa-busca" type="text" autocomplete="off" value="${escapeHtml(STATE.balcaoPessoaBusca || '')}" oninput="filtrarPessoaBalcao(this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault();enterPessoaBalcao()}" placeholder="Digite o nome, CPF ou matrícula" class="w-full rounded-xl border-2 border-amber-400 focus:border-[#8b0a31] outline-none px-3 py-2 font-bold bg-white" />
                  <div id="balcao-pessoa-res" class="mt-1 space-y-1">${renderResultadosPessoaBalcao()}</div>
                `}
              </div>
              <div>
                <div class="flex items-center justify-between mb-1">
                  <label class="font-bold text-slate-700">Curso / Clínica <span class="text-rose-600">*</span></label>
                  <button type="button" onclick="document.getElementById('balcao-curso-novo').classList.toggle('hidden');const i=document.getElementById('balcao-curso-nome');if(i)i.focus()" class="text-[11px] font-extrabold text-[#8b0a31] hover:underline">+ Novo</button>
                </div>
                <select onchange="STATE.balcaoCursoSaida=this.value" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white">
                  ${cursos.map(c => `<option value="${escapeHtml(c)}" ${STATE.balcaoCursoSaida === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
                </select>
                <div id="balcao-curso-novo" class="hidden mt-1.5 flex gap-1.5">
                  <input id="balcao-curso-nome" type="text" placeholder="Ex.: Ortodontia" onkeydown="if(event.key==='Enter'){event.preventDefault();criarCursoBalcao()}" class="flex-1 min-w-0 rounded-lg border border-slate-300 px-2.5 py-1.5 font-bold bg-white" />
                  <button type="button" onclick="criarCursoBalcao()" class="px-3 py-1.5 rounded-lg bg-[#8b0a31] text-white font-extrabold">Criar</button>
                </div>
              </div>
              <div>
                <label class="block font-bold text-slate-700 mb-1">Matrícula ou CPF <span class="font-normal text-slate-400">(opcional)</span></label>
                <input id="balcao-matricula" type="text" value="${escapeHtml(STATE.balcaoMatricula)}" oninput="STATE.balcaoMatricula=this.value" onkeydown="if(event.key==='Enter'){document.getElementById('balcao-box').focus()}" placeholder="Ex.: 20231048 ou 000.000.000-00" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white" />
              </div>
              <div>
                <label class="block font-bold text-slate-700 mb-1">Clínica e Box / Cadeira <span class="text-rose-600">*</span></label>
                <input id="balcao-box" type="text" value="${escapeHtml(STATE.balcaoBox)}" oninput="STATE.balcaoBox=this.value" onkeydown="if(event.key==='Enter'){const b=document.getElementById('balcao-equip-busca');if(b)b.focus()}" placeholder="Ex.: Clínica 01 · Box 05" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white" />
              </div>
            </div>

            ${STATE.balcaoModo === 'equipamento' ? `
              <div class="space-y-4 text-xs">
                <div>
                  <label class="block font-bold text-slate-700 mb-1">Equipamento ou Material <span class="text-rose-600">*</span> <span class="font-normal text-slate-500">— digite o nome, código ou patrimônio e aperte <kbd class="px-1 rounded bg-slate-100 border border-slate-300 font-mono">Enter</kbd></span></label>
                  <input id="balcao-equip-busca" type="text" value="${escapeHtml(STATE.balcaoEquipBusca)}" oninput="filtrarEquipBalcao(this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault();enterBuscaEquipBalcao()}" placeholder="🔎 Ex.: 0312, Kavo, luva, anestesico, ODO-001..." class="w-full rounded-xl border-2 border-slate-300 focus:border-[#8b0a31] outline-none px-3 py-2.5 font-bold bg-white mb-2" />
                  <div id="balcao-equip-grid" class="grid grid-cols-2 lg:grid-cols-3 gap-2 max-h-72 overflow-y-auto pr-1">${renderGridEquipBalcaoHtml()}</div>
                  ${equipSel ? `<div class="mt-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600"><span class="text-[10px] font-black uppercase tracking-wider text-slate-400">Vai sair</span><div class="font-black text-slate-900 text-xs">${escapeHtml(equipSel.nome)} · <span class="font-mono text-[#8b0a31]">${escapeHtml(codigoEquip(equipSel))}</span></div><strong>Conferir acessórios:</strong> ${escapeHtml(equipSel.acessorios)}</div>` : ''}
                </div>

                ${matSel ? `
                  <div class="p-3.5 rounded-xl bg-emerald-50 border-2 border-emerald-300 space-y-3">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div class="font-mono text-[10px] font-black text-emerald-800">${escapeHtml(matSel.codigo)} · ${escapeHtml(matSel.prateleira)}</div>
                        <div class="text-sm font-black text-slate-900">${escapeHtml(matSel.nome)}</div>
                        <div class="text-[11px] text-slate-600">Saldo atual: <strong>${getSaldoTotal(matSel)} ${escapeHtml(matSel.unidade)}</strong> · sai do lote que vence primeiro</div>
                      </div>
                      <button type="button" onclick="STATE.balcaoMatSelecionadoId='';renderApp()" class="text-slate-400 hover:text-slate-700 font-bold" title="Trocar material">✕</button>
                    </div>
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="font-bold text-slate-700">Tipo de saída:</span>
                      <button type="button" onclick="STATE.balcaoMatModo='emprestimo';renderApp()" class="px-3 py-1.5 rounded-full border-2 font-black transition ${STATE.balcaoMatModo !== 'consumo' ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-indigo-800 hover:border-indigo-300'}">↩ Empréstimo (volta)</button>
                      <button type="button" onclick="STATE.balcaoMatModo='consumo';renderApp()" class="px-3 py-1.5 rounded-full border-2 font-black transition ${STATE.balcaoMatModo === 'consumo' ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-slate-200 bg-white text-emerald-800 hover:border-emerald-300'}">📤 Consumo (não volta)</button>
                    </div>
                    <div class="flex items-center gap-2">
                      <label class="font-bold text-slate-700">Quantidade:</label>
                      <button type="button" onclick="STATE.balcaoMatQtd=Math.max(1,(Number(STATE.balcaoMatQtd)||1)-1);renderApp()" class="w-9 h-9 rounded-lg bg-white border border-slate-300 font-black text-base">−</button>
                      <input id="balcao-mat-qtd" type="number" min="1" max="${getSaldoTotal(matSel)}" value="${Number(STATE.balcaoMatQtd) || 1}" oninput="STATE.balcaoMatQtd=this.value" onkeydown="if(event.key==='Enter'){event.preventDefault();registrarSaidaMaterialBalcao()}" class="w-20 h-9 rounded-lg border border-slate-300 text-center font-black text-base" />
                      <button type="button" onclick="STATE.balcaoMatQtd=(Number(STATE.balcaoMatQtd)||1)+1;renderApp()" class="w-9 h-9 rounded-lg bg-white border border-slate-300 font-black text-base">+</button>
                      <span class="text-slate-600 font-bold">${escapeHtml(matSel.unidade)}</span>
                    </div>
                    <button type="button" onclick="registrarSaidaMaterialBalcao()" class="w-full py-3.5 rounded-xl font-black text-sm text-white shadow-sm ${STATE.balcaoMatModo === 'consumo' ? 'bg-emerald-700 hover:bg-emerald-800' : 'bg-indigo-700 hover:bg-indigo-800'}">
                      ${STATE.balcaoMatModo === 'consumo' ? `📤 Liberar (consumo) para ${escapeHtml(nomeSolicitanteBalcao)}` : `↩ Emprestar para ${escapeHtml(nomeSolicitanteBalcao)}`}
                    </button>
                    <p class="text-[11px] text-slate-500 text-center -mt-1">${STATE.balcaoMatModo === 'consumo'
                      ? 'Dá baixa definitiva no estoque e fica registrado em Transações.'
                      : 'Sai do estoque e fica em "Em Uso". Quando voltar, clique em ✅ Voltou OK e ele retorna ao estoque.'}</p>
                  </div>
                ` : `
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-bold text-slate-700">Condição na saída:</span>
                  <button type="button" onclick="STATE.balcaoSaidaStatus='funcionando';renderApp()" class="px-3 py-1.5 rounded-full border-2 font-black transition ${STATE.balcaoSaidaStatus === 'funcionando' ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-200 text-emerald-800 hover:border-emerald-300'}">✅ Funcionando</button>
                  <button type="button" onclick="STATE.balcaoSaidaStatus='ressalva';renderApp()" class="px-3 py-1.5 rounded-full border-2 font-black transition ${STATE.balcaoSaidaStatus === 'ressalva' ? 'border-amber-500 bg-amber-500 text-white' : 'border-slate-200 text-amber-800 hover:border-amber-300'}">⚠️ Com ressalva</button>
                  <button type="button" onclick="STATE.balcaoSaidaStatus='defeito';renderApp()" class="px-3 py-1.5 rounded-full border-2 font-black transition ${STATE.balcaoSaidaStatus === 'defeito' ? 'border-rose-600 bg-rose-600 text-white' : 'border-slate-200 text-rose-800 hover:border-rose-300'}">❌ Com defeito</button>
                </div>

                ${STATE.balcaoSaidaStatus === 'defeito' ? `
                  <div class="p-4 rounded-xl bg-rose-50 border-2 border-rose-300 flex flex-wrap items-center justify-between gap-3">
                    <div class="text-rose-900 font-bold">🚫 Produto com defeito não pode sair para atendimento.</div>
                    ${equipSel ? `<button type="button" onclick="bloquearEquipamentoDefeituosoNaSaida()" class="px-3.5 py-2 rounded-xl bg-rose-700 text-white font-extrabold">🔧 Enviar p/ Manutenção</button>` : ''}
                  </div>
                ` : `
                  ${STATE.balcaoSaidaStatus === 'ressalva' ? `
                    <input type="text" value="${escapeHtml(STATE.balcaoObsSaida)}" oninput="STATE.balcaoObsSaida=this.value" onkeydown="if(event.key==='Enter'){registrarSaidaEquipamentoBalcao()}" placeholder="Descreva a ressalva (obrigatório) — ex.: bateria em 60%, risco na carcaça..." class="w-full rounded-xl border-2 border-amber-300 px-3 py-2 font-semibold" />
                  ` : ''}

                  <button
                    type="button"
                    onclick="registrarSaidaEquipamentoBalcao()"
                    class="w-full py-3.5 rounded-xl font-black text-sm text-white shadow-sm transition ${equipSel ? 'bg-[#8b0a31] hover:bg-[#6d0726]' : 'bg-slate-400 hover:bg-slate-500'}"
                  >
                    ${equipSel ? `✅ Testado OK — Liberar para ${escapeHtml(nomeSolicitanteBalcao)}` : '👆 Escolha o equipamento ou material acima'}
                  </button>
                  ${equipSel ? `<p class="text-[11px] text-slate-500 text-center -mt-2">Ao liberar, fica registrado que o equipamento foi testado na frente do solicitante, os acessórios foram conferidos e ele está ciente da devolução.</p>` : ''}
                `}
                `}
              </div>
            ` : ''}
          </div>

          <div class="space-y-5">
            <div class="card-panel p-5 space-y-3">
              <div class="flex items-center justify-between gap-2">
                <h3 class="text-sm font-extrabold text-slate-900">🔒 Em Uso — Aguardando Retorno</h3>
                <span class="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[11px] font-black">${STATE.emprestimosAtivos.length}</span>
              </div>
              <p class="text-[11px] text-slate-500">Voltou funcionando? <strong>1 clique em ✅ Voltou OK</strong>. Só use ⚠️ Avaria se houver problema.</p>
              ${STATE.emprestimosAtivos.length > 2 ? `<input type="text" value="${escapeHtml(STATE.balcaoEmUsoBusca)}" oninput="filtrarEmUsoBalcao(this.value)" placeholder="🔎 Buscar aluno, matrícula ou patrimônio..." class="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold" />` : ''}
              <div id="balcao-emuso-lista" class="space-y-2.5 text-xs">${renderListaEmUsoHtml()}</div>
            </div>

            ${STATE.historicoSaidasClinica.length ? `
              <div class="card-panel p-5 space-y-3">
                <h3 class="text-sm font-extrabold text-slate-900">📤 Últimas Saídas de Material (consumo)</h3>
                <p class="text-[11px] text-slate-500">Lançou errado? Clique em <strong>↩ Desfazer</strong> e a quantidade volta para o estoque.</p>
                <div class="divide-y divide-slate-100 text-xs">
                  ${STATE.historicoSaidasClinica.slice(0, 6).map(h => STATE.desfazerConfirmId === h.id ? `
                    <div class="my-1.5 p-3 rounded-xl bg-amber-50 border-2 border-amber-300 space-y-2">
                      <div class="font-bold text-amber-950">Devolver <strong>${h.qtd}x ${escapeHtml(h.material)}</strong> ao estoque e apagar esta saída?</div>
                      <div class="flex gap-2">
                        <button type="button" onclick="desfazerSaidaMaterial('${h.id}')" class="flex-1 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-white font-black">↩ Sim, desfazer</button>
                        <button type="button" onclick="STATE.desfazerConfirmId='';renderApp()" class="px-4 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-extrabold">Não</button>
                      </div>
                    </div>
                  ` : `
                    <div class="py-2.5 flex items-start justify-between gap-2">
                      <div class="min-w-0">
                        <strong class="text-slate-900">${h.qtd}x ${escapeHtml(h.material)}</strong>
                        <div class="text-slate-600">${escapeHtml(h.destinatario)}</div>
                        <div class="text-[11px] text-slate-400">${escapeHtml(h.dataHora)}</div>
                      </div>
                      <button type="button" onclick="STATE.desfazerConfirmId='${h.id}';renderApp()" class="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-amber-50 hover:border-amber-300 text-slate-700 font-extrabold text-[11px] whitespace-nowrap">↩ Desfazer</button>
                    </div>
                  `).join('')}
                </div>
              </div>
            ` : ''}
          </div>
        </div>
      `}
    </div>
  `;
}

function renderTabPedidosEmprestimo() {
  const esperando = pedidosEsperando();
  const resolvidos = STATE.pedidosEmprestimo.filter(p => p.status !== 'esperando').slice(0, 10);
  const f = STATE.pedForm;
  const itemEscolhido = f.itemId ? (f.itemTipo === 'equip'
    ? STATE.equipamentosClinicos.find(e => e.id === f.itemId)
    : STATE.materiais.find(m => m.id === f.itemId)) : null;

  const formNovo = !STATE.pedNovoAberto ? '' : `
    <div class="card-panel p-5 space-y-3 text-xs border-2 border-[#8b0a31]/30">
      <div class="flex items-center justify-between">
        <h3 class="text-sm font-black text-slate-900">📝 Novo pedido de empréstimo</h3>
        <button type="button" onclick="STATE.pedNovoAberto=false;renderApp()" class="text-slate-400 hover:text-slate-700 font-bold">✕</button>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div>
          <label class="block font-bold text-slate-700 mb-1">Quem está pedindo? *</label>
          <select onchange="pedSelecionarPessoa(this.value)" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white">
            <option value="">— escolher nome salvo —</option>
            ${STATE.pessoasSalvas.map(p => `<option value="${escapeHtml(p.id)}" ${f.pessoaId === p.id ? 'selected' : ''}>${escapeHtml(p.nome)} (${escapeHtml(p.cargo)})</option>`).join('')}
          </select>
          ${!f.pessoaId ? `<input type="text" value="${escapeHtml(f.nomeNovo)}" oninput="STATE.pedForm.nomeNovo=this.value" placeholder="...ou digite um nome novo (fica salvo)" class="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold" />` : ''}
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="block font-bold text-slate-700 mb-1">Matrícula</label>
            <input type="text" value="${escapeHtml(f.matricula)}" oninput="STATE.pedForm.matricula=this.value" placeholder="20231048" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" />
          </div>
          <div>
            <label class="block font-bold text-slate-700 mb-1">Clínica / Box</label>
            <input type="text" value="${escapeHtml(f.box)}" oninput="STATE.pedForm.box=this.value" placeholder="Clínica 01 · Box 05" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" />
          </div>
        </div>
      </div>

      <div>
        <label class="block font-bold text-slate-700 mb-1">O que precisa? *</label>
        ${itemEscolhido ? `
          <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-300 flex flex-wrap items-center justify-between gap-2">
            <div><span class="font-mono text-[10px] text-slate-500">${escapeHtml(f.itemTipo === 'equip' ? itemEscolhido.patrimonio : itemEscolhido.codigo)}</span> <strong class="text-slate-900">${escapeHtml(itemEscolhido.nome)}</strong></div>
            <div class="flex items-center gap-2">
              ${f.itemTipo === 'mat' ? `<label class="font-bold">Qtd:</label><input type="number" min="1" value="${Number(f.qtd) || 1}" oninput="STATE.pedForm.qtd=this.value" class="w-16 rounded-lg border border-slate-300 px-2 py-1 text-center font-black" /><span>${escapeHtml(itemEscolhido.unidade)}</span>` : ''}
              <button type="button" onclick="STATE.pedForm.itemId='';renderApp()" class="px-2.5 py-1 rounded-lg bg-white border border-slate-300 font-bold">Trocar</button>
            </div>
          </div>
        ` : `
          <input type="text" value="${escapeHtml(f.busca)}" oninput="pedFiltrar(this.value)" placeholder="🔎 Digite: fotopolimerizador, kavo, alicate, PAT-FPP-0104..." class="w-full rounded-xl border-2 border-slate-300 focus:border-[#8b0a31] outline-none px-3 py-2 font-bold" />
          <div id="ped-resultados" class="mt-1 max-h-56 overflow-y-auto">${pedResultadosHtml()}</div>
        `}
      </div>

      <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div>
          <label class="block font-bold text-slate-700 mb-1">Precisa para o dia *</label>
          <input type="date" value="${escapeHtml(f.precisaData)}" onchange="STATE.pedForm.precisaData=this.value" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" />
        </div>
        <div>
          <label class="block font-bold text-slate-700 mb-1">Horário (opcional)</label>
          <input type="time" value="${escapeHtml(f.precisaHora)}" onchange="STATE.pedForm.precisaHora=this.value" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" />
        </div>
        <div>
          <label class="block font-bold text-slate-700 mb-1">Recado (opcional)</label>
          <input type="text" value="${escapeHtml(f.obs)}" oninput="STATE.pedForm.obs=this.value" placeholder="Ex.: para a clínica de hoje à tarde" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold" />
        </div>
      </div>

      <div class="flex justify-end gap-2">
        <button type="button" onclick="STATE.pedNovoAberto=false;renderApp()" class="px-4 py-2 rounded-xl bg-slate-100 font-bold">Cancelar</button>
        <button type="button" onclick="salvarPedidoEmprestimo()" class="px-5 py-2 rounded-xl bg-[#8b0a31] hover:bg-[#6d0726] text-white font-black">📋 Registrar pedido</button>
      </div>
    </div>
  `;

  const cardPedido = p => {
    const disp = disponibilidadePedido(p);
    const atrasado = diasEntre(DATA_HOJE_ISO, p.precisaData) < 0;
    return `
      <div class="p-4 rounded-xl border-2 ${atrasado ? 'border-rose-200 bg-rose-50/30' : 'border-amber-200 bg-white'} space-y-2.5">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <div>
            <span class="font-mono text-[10px] text-slate-400">${escapeHtml(p.codigo)}</span>
            <strong class="ml-1 text-sm text-slate-900">${escapeHtml(p.solicitante)}</strong>
            <div class="text-[11px] text-slate-500">${escapeHtml(p.cargo || '')}${p.matricula ? ' · Mat. ' + escapeHtml(p.matricula) : ''}${p.box ? ' · ' + escapeHtml(p.box) : ''} · pedido em ${escapeHtml(p.criadoEm)}</div>
          </div>
          ${prazoPedidoHtml(p)}
        </div>
        <div class="text-slate-800">
          ${p.itemTipo === 'equip' ? '🔌' : '📦'} <strong>${p.itemTipo === 'mat' ? `${p.qtd} ${escapeHtml(p.unidade)} · ` : ''}${escapeHtml(p.itemNome)}</strong>
          <span class="font-mono text-[10px] text-slate-500">(${escapeHtml(p.itemCodigo)})</span>
        </div>
        ${p.obs ? `<div class="text-slate-600 italic">"${escapeHtml(p.obs)}"</div>` : ''}
        <div class="text-[11px] font-bold ${disp.ok ? 'text-emerald-700' : 'text-rose-700'}">${disp.ok ? '✅' : '⛔'} ${escapeHtml(disp.texto)}</div>
        ${STATE.pedRecusarId === p.id ? `
          <div class="p-2.5 rounded-lg bg-slate-50 border border-slate-300 space-y-2">
            <input id="ped-motivo-${p.id}" type="text" placeholder="Motivo (opcional) — ex.: equipamento em manutenção" onkeydown="if(event.key==='Enter'){recusarPedidoEmprestimo('${p.id}')}" class="w-full rounded-lg border border-slate-300 px-3 py-1.5 font-semibold" />
            <div class="flex gap-2">
              <button type="button" onclick="recusarPedidoEmprestimo('${p.id}')" class="flex-1 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-800 text-white font-black">Confirmar "não dá"</button>
              <button type="button" onclick="STATE.pedRecusarId='';renderApp()" class="px-3 py-1.5 rounded-lg bg-white border border-slate-300 font-bold">Voltar</button>
            </div>
          </div>
        ` : `
          <div class="flex items-center gap-2">
            <button type="button" onclick="atenderPedidoEmprestimo('${p.id}')" class="px-4 py-2 rounded-xl font-black text-white ${disp.ok ? 'bg-[#8b0a31] hover:bg-[#6d0726]' : 'bg-slate-300 cursor-not-allowed'}">🤝 Emprestar</button>
            <button type="button" onclick="STATE.pedRecusarId='${p.id}';renderApp()" class="px-3 py-2 rounded-xl text-slate-500 hover:text-slate-800 hover:bg-slate-100 font-bold">⊘ Não dá</button>
          </div>
        `}
      </div>
    `;
  };

  return `
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-extrabold text-slate-900">📋 Pedidos de Empréstimo</h2>
          <p class="text-xs text-slate-500">Quem precisa de um equipamento ou material pede antes. O balcão só confere e clica em <strong>Emprestar</strong>.</p>
        </div>
        ${!STATE.pedNovoAberto ? `<button type="button" onclick="abrirNovoPedido()" class="px-4 py-2 rounded-xl bg-[#8b0a31] hover:bg-[#6d0726] text-white text-xs font-extrabold">+ Novo Pedido</button>` : ''}
      </div>

      ${formNovo}

      <div class="space-y-2.5 text-xs">
        <h3 class="text-sm font-black text-slate-800">Esperando (${esperando.length})</h3>
        ${esperando.length ? `<div class="grid grid-cols-1 xl:grid-cols-2 gap-3">${esperando.map(cardPedido).join('')}</div>`
          : `<div class="card-panel p-8 text-center text-slate-500">Nenhum pedido esperando. 🎉</div>`}
      </div>

      ${resolvidos.length ? `
        <div class="card-panel p-5 space-y-2 text-xs">
          <h3 class="text-sm font-black text-slate-800">Últimos resolvidos</h3>
          <div class="divide-y divide-slate-100">
            ${resolvidos.map(p => `
              <div class="py-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span class="font-mono text-[10px] text-slate-400">${escapeHtml(p.codigo)}</span>
                  <strong class="ml-1">${escapeHtml(p.solicitante)}</strong> — ${p.itemTipo === 'mat' ? `${p.qtd} ${escapeHtml(p.unidade)} · ` : ''}${escapeHtml(p.itemNome)}
                  ${p.status === 'recusado' ? `<div class="text-[11px] text-slate-500">Motivo: ${escapeHtml(p.motivoRecusa)}</div>` : ''}
                </div>
                <div class="flex items-center gap-2">
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-black ${p.status === 'atendido' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}">${p.status === 'atendido' ? '🤝 Emprestado' : '⊘ Não deu'} · ${escapeHtml(p.resolvidoEm || '')}</span>
                  ${p.status === 'recusado' ? `<button type="button" onclick="reabrirPedidoEmprestimo('${p.id}')" class="text-[11px] text-slate-500 hover:underline">reabrir</button>` : ''}
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

function renderTabFila() {
  return `
    <div class="card-panel p-5 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-extrabold text-slate-900">🦷 Fila de Pedidos Clínicos</h2>
          <p class="text-xs text-slate-500">Solicitações abertas pelas clínicas odontológicas para separação e entrega.</p>
        </div>
        <button type="button" onclick="abrirModalNovoPedido()" class="px-4 py-2 rounded-xl bg-[#8b0a31] text-white text-xs font-extrabold">+ Novo Pedido</button>
      </div>
      <div class="divide-y divide-slate-100 border border-slate-200 rounded-xl text-xs">
        ${STATE.solicitacoes.map(s => `
          <div class="p-4 flex flex-wrap items-center justify-between gap-3">
            <div class="space-y-1">
              <div class="flex items-center gap-2">
                <span class="px-2.5 py-0.5 rounded-lg bg-slate-900 text-white font-mono font-black">${escapeHtml(s.senha)}</span>
                <strong class="text-sm text-slate-900">${escapeHtml(s.solicitante)}</strong>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-black ${s.prioridade === 'Urgente' ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-700'}">${escapeHtml(s.prioridade)}</span>
              </div>
              <div class="text-slate-600">${escapeHtml(s.curso)} · <strong>${escapeHtml(s.box)}</strong> · Horário: ${escapeHtml(s.horario)}</div>
              <div class="text-slate-700 font-semibold">Itens: ${s.itens.map(i => `${i.qtd}x ${escapeHtml(i.nome)}`).join(' | ')}</div>
            </div>
            <button type="button" onclick="atenderSolicitacao('${s.id}')" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold">✅ Atender &amp; Dar Baixa</button>
          </div>
        `).join('') || '<div class="p-8 text-center text-slate-500">Nenhum pedido aguardando na fila.</div>'}
      </div>
    </div>
  `;
}

function renderTabKits() {
  return `
    <div class="card-panel p-5 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-extrabold text-slate-900">📦 Kits Docentes Padronizados</h2>
          <p class="text-xs text-slate-500">Dispensação rápida de pacotes pré-montados para turnos clínicos.</p>
        </div>
        <button type="button" onclick="abrirModalNovoKit()" class="px-4 py-2 rounded-xl bg-[#8b0a31] text-white text-xs font-extrabold">+ Novo Kit Docente</button>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        ${STATE.kitsDocentes.map(k => `
          <div class="p-4 rounded-xl border border-slate-200 bg-slate-50/50 flex flex-col justify-between gap-3">
            <div class="space-y-1.5">
              <div class="font-black text-sm text-slate-900">${escapeHtml(k.titulo)}</div>
              <div class="text-slate-600">Docente: <strong>${escapeHtml(k.docente)}</strong> · ${escapeHtml(k.setor)}</div>
              <ul class="pt-1 space-y-1 text-slate-700">
                ${k.itens.map(it => `<li>• <strong>${it.qtd}x</strong> ${escapeHtml(it.nome)}</li>`).join('')}
              </ul>
            </div>
            <button type="button" onclick="dispensarKitDocente('${k.id}')" class="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold">📦 Dispensar Kit Completo</button>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function renderTabEmprestimos() {
  const q = STATE.emprestimoSearchQuery || '';
  const lista = STATE.emprestimosAtivos.filter(e => casaBusca(q, e.aluno, e.matricula, e.equipamentoNome, e.patrimonio));
  return `
    <div class="card-panel p-5 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-extrabold text-slate-900">🔌 Empréstimos Ativos (Com Vistoria de Retorno Obrigatória)</h2>
          <p class="text-xs text-slate-500">Todas as devoluções exigem confirmação de funcionamento no balcão para segurança da equipe.</p>
        </div>
        <div class="flex gap-2">
          <button type="button" onclick="STATE.balcaoModo='auditoria';switchTab('balcao')" class="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-extrabold">🧾 Livro de Vistorias</button>
          <button type="button" onclick="abrirModalNovoEmprestimo()" class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-extrabold">+ Registrar Empréstimo</button>
        </div>
      </div>
      <input type="text" value="${escapeHtml(STATE.emprestimoSearchQuery)}" oninput="STATE.emprestimoSearchQuery=this.value;renderAppDebounce()" placeholder="Buscar aluno, equipamento ou patrimônio..." class="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold" />
      <div class="divide-y divide-slate-100 border border-slate-200 rounded-xl text-xs">
        ${lista.map(e => `
          <div class="p-4 flex flex-wrap items-center justify-between gap-3">
            <div class="space-y-0.5">
              <div class="font-extrabold text-slate-900">
                <span class="px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] mr-1">${escapeHtml(e.protocolo || 'VST')}</span>
                ${escapeHtml(e.equipamentoNome)} <span class="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 font-mono">${escapeHtml(e.patrimonio)}</span>
              </div>
              <div class="text-slate-600">${escapeHtml(e.aluno)} (Mat.: ${escapeHtml(e.matricula)}) · ${escapeHtml(e.box)}</div>
              <div class="text-[11px] text-emerald-700 font-bold">📤 Saída (${escapeHtml(e.retirada)}): ${e.statusSaida === 'ressalva' ? '⚠️ Saiu c/ Ressalva' : '✅ Testado e saiu FUNCIONANDO'} · Conf. ${escapeHtml(e.atendenteSaida || STATE.operadorAtual)}</div>
            </div>
            <div class="flex gap-2">
              <button type="button" onclick="abrirModalTermoVistoria('${e.id}','ativo')" class="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-extrabold">🧾 Termo</button>
              <button type="button" onclick="devolverEmprestimo('${e.id}')" class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold">↩ Vistoria &amp; Dar Baixa</button>
            </div>
          </div>
        `).join('') || '<div class="p-8 text-center text-slate-500">Nenhum empréstimo ativo.</div>'}
      </div>
    </div>
  `;
}

// ---------------------------------------------------------------- JANELAS (MODAIS)
MODAIS['vistoria_retorno'] = function () {
    const emp = STATE.modalDados;
    return `
      <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-5 space-y-4 border border-slate-200 text-xs">
        <div class="flex items-center justify-between">
          <h3 class="text-base font-black text-slate-900">↩ Vistoria Obrigatória de Retorno</h3>
          <button type="button" onclick="fecharModal()" class="text-slate-400 hover:text-slate-700 font-bold">✕</button>
        </div>
        <div class="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1">
          <div class="font-extrabold text-emerald-950">📤 Registro da Saída (${escapeHtml(emp.protocolo || 'VST')}):</div>
          <div>Equipamento: <strong>${escapeHtml(emp.equipamentoNome)}</strong> (${escapeHtml(emp.patrimonio)})</div>
          <div>Solicitante: <strong>${escapeHtml(emp.aluno)}</strong> · ${escapeHtml(emp.box)}</div>
          <div>Condição na saída: ${emp.statusSaida === 'ressalva' ? '<strong class="text-amber-700">⚠️ Saiu COM RESSALVA</strong>' : '<strong class="text-emerald-800">✅ Saiu FUNCIONANDO</strong>'} (${escapeHtml(emp.obsSaida || '')})</div>
        </div>

        <div class="space-y-2">
          <label class="block font-black text-slate-800">Como o produto retornou ao balcão? *</label>
          <label class="flex items-center gap-2.5 p-3 rounded-xl border border-emerald-300 bg-emerald-50/50 cursor-pointer">
            <input type="radio" name="vr-status" value="funcionando" ${STATE.vistoriaPreAvaria ? '' : 'checked'} class="accent-emerald-600" />
            <span class="font-extrabold text-emerald-900">✅ Voltou FUNCIONANDO (Testado e completo)</span>
          </label>
          <label class="flex items-center gap-2.5 p-3 rounded-xl border border-rose-300 bg-rose-50/50 cursor-pointer">
            <input type="radio" name="vr-status" value="avaria" ${STATE.vistoriaPreAvaria ? 'checked' : ''} class="accent-rose-600" />
            <span class="font-extrabold text-rose-900">⚠️ Voltou COM AVARIA / DEFEITO (Bloqueia p/ Manutenção)</span>
          </label>
        </div>

        <div>
          <label class="block font-bold mb-1">Observação da Conferência de Retorno</label>
          <input id="vr-obs" type="text" onkeydown="if(event.key==='Enter'){confirmarVistoriaRetorno('${emp.id}')}" placeholder="${STATE.vistoriaPreAvaria ? 'Descreva a avaria (ex.: ponteira trincada, cabo faltando)...' : 'Ex.: Testado na frente do aluno, funcionando perfeitamente...'}" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold" />
        </div>

        <p class="text-[11px] text-slate-500">Ao concluir, fica registrado que ${escapeHtml(STATE.operadorAtual)} testou o equipamento e conferiu os acessórios na devolução.</p>

        <div class="flex justify-end gap-2">
          <button type="button" onclick="fecharModal()" class="px-4 py-2 rounded-xl bg-slate-100 font-bold">Cancelar</button>
          <button type="button" onclick="confirmarVistoriaRetorno('${emp.id}')" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold">✅ Concluir Vistoria &amp; Dar Baixa</button>
        </div>
      </div>
    `;
};

MODAIS['termo_vistoria'] = function () {
    const reg = STATE.modalDados.reg;
    const textoTermo = [
      'FACULDADE PAULO PICANÇO — TERMO DE VISTORIA CLÍNICA (IDA E VOLTA)',
      `Protocolo: ${reg.protocolo || '-'}`,
      `Equipamento: ${reg.equipamentoNome} (${reg.serie && reg.serie !== reg.patrimonio ? 'Série ' + reg.serie + ' · Pat. ' + reg.patrimonio : reg.patrimonio})`,
      `Solicitante: ${reg.solicitante || reg.aluno} (Mat.: ${reg.matricula || "-"}) | Local: ${reg.box}`,
      '------------------------------------------------------------',
      `SAÍDA (${reg.saidaDataHora || reg.retirada}): ${reg.statusSaida === 'ressalva' ? 'COM RESSALVA' : 'FUNCIONANDO'}`,
      `Atendente Saída: ${reg.atendenteSaida || STATE.operadorAtual}`,
      `Obs. Saída: ${reg.obsSaida || 'Testado e liberado funcionando.'}`,
      reg.retornoDataHora ? `RETORNO (${reg.retornoDataHora}): ${reg.statusRetorno === 'avaria' ? 'COM AVARIA / BLOQUEADO' : 'VOLTOU FUNCIONANDO'}` : 'RETORNO: Em uso na clínica (aguardando devolução)',
      reg.atendenteRetorno ? `Atendente Retorno: ${reg.atendenteRetorno} | Obs.: ${reg.obsRetorno}` : ''
    ].filter(Boolean).join('\n');

    return `
      <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-5 space-y-3 border border-slate-200 text-xs">
        <div class="flex items-center justify-between">
          <h3 class="text-base font-black text-slate-900">🧾 Termo de Vistoria — ${escapeHtml(reg.protocolo || 'VST')}</h3>
          <button type="button" onclick="fecharModal()" class="text-slate-400 hover:text-slate-700 font-bold">✕</button>
        </div>
        <textarea id="termo-vistoria-texto" rows="10" readonly class="w-full rounded-xl border border-slate-300 p-3 font-mono text-[11px] bg-slate-50">${escapeHtml(textoTermo)}</textarea>
        <div class="flex justify-end gap-2">
          <button type="button" onclick="copiarTermoVistoria()" class="px-4 py-2 rounded-xl bg-[#8b0a31] text-white font-extrabold">📋 Copiar Termo</button>
          <button type="button" onclick="fecharModal()" class="px-4 py-2 rounded-xl bg-slate-100 font-bold">Fechar</button>
        </div>
      </div>
    `;
};

MODAIS['novo_pedido'] = function () {
    return `
      <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-5 space-y-3 border border-slate-200 text-xs">
        <div class="flex items-center justify-between">
          <h3 class="text-base font-black text-slate-900">🦷 Novo Pedido Clínico</h3>
          <button type="button" onclick="fecharModal()" class="text-slate-400 hover:text-slate-700 font-bold">✕</button>
        </div>
        <div><label class="block font-bold mb-1">Solicitante *</label><input id="np-sol" type="text" placeholder="Nome do aluno ou professor" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
        <div class="grid grid-cols-2 gap-2">
          <div><label class="block font-bold mb-1">Clínica / Curso</label><select id="np-curso" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white">${listaCursosClinica().map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')}</select></div>
          <div><label class="block font-bold mb-1">Box / Cadeira</label><input id="np-box" type="text" value="Clínica 01 · Box 04" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
        </div>
        <div class="grid grid-cols-3 gap-2">
          <div class="col-span-2"><label class="block font-bold mb-1">Material</label><select id="np-mat" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white">${STATE.materiais.map(m => `<option value="${m.id}">${escapeHtml(m.nome)}</option>`).join('')}</select></div>
          <div><label class="block font-bold mb-1">Qtd</label><input id="np-qtd" type="number" min="1" value="1" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
        </div>
        <div><label class="block font-bold mb-1">Prioridade</label><select id="np-prio" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white"><option value="Normal">Normal</option><option value="Urgente">Urgente</option></select></div>
        <div class="flex justify-end gap-2 pt-2">
          <button type="button" onclick="fecharModal()" class="px-4 py-2 rounded-xl bg-slate-100 font-bold">Cancelar</button>
          <button type="button" onclick="salvarNovoPedido()" class="px-4 py-2 rounded-xl bg-[#8b0a31] text-white font-extrabold">Adicionar à Fila</button>
        </div>
      </div>
    `;
};

MODAIS['novo_kit'] = function () {
    return `
      <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-5 space-y-3 border border-slate-200 text-xs">
        <div class="flex items-center justify-between">
          <h3 class="text-base font-black text-slate-900">📦 Novo Kit Docente</h3>
          <button type="button" onclick="fecharModal()" class="text-slate-400 hover:text-slate-700 font-bold">✕</button>
        </div>
        <div><label class="block font-bold mb-1">Nome do Kit *</label><input id="nk-titulo" type="text" placeholder="Ex.: Kit Cirurgia Turno Tarde" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
        <div class="grid grid-cols-2 gap-2">
          <div><label class="block font-bold mb-1">Docente Responsável *</label><input id="nk-docente" type="text" placeholder="Prof. Dr..." class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
          <div><label class="block font-bold mb-1">Setor</label><select id="nk-setor" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white">${STATE.gastosPorCentro.map(g => `<option value="${escapeHtml(g.centro)}">${escapeHtml(g.centro)}</option>`).join('')}</select></div>
        </div>
        <div class="grid grid-cols-3 gap-2">
          <div class="col-span-2"><label class="block font-bold mb-1">Item Principal</label><select id="nk-mat" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white">${STATE.materiais.map(m => `<option value="${m.id}">${escapeHtml(m.nome)}</option>`).join('')}</select></div>
          <div><label class="block font-bold mb-1">Qtd</label><input id="nk-qtd" type="number" min="1" value="2" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <button type="button" onclick="fecharModal()" class="px-4 py-2 rounded-xl bg-slate-100 font-bold">Cancelar</button>
          <button type="button" onclick="salvarNovoKit()" class="px-4 py-2 rounded-xl bg-[#8b0a31] text-white font-extrabold">Salvar Kit</button>
        </div>
      </div>
    `;
};

// ---------------------------------------------------------------- MAPA DOS BOXES (cartela tipo bingo)
const TOTAL_BOXES = 80;

// "Clínica 01 · Box 05" → 5 · "Box 12" → 12 · "7" → 7. Sem número de box → 0.
function numeroDoBox(texto) {
  const t = String(texto || '');
  let m = t.match(/box\D{0,3}(\d{1,3})/i) || t.match(/cadeira\D{0,3}(\d{1,3})/i);
  if (!m && /^\s*\d{1,3}\s*$/.test(t)) m = [t, t.trim()];
  const n = m ? parseInt(m[1], 10) : 0;
  return n >= 1 && n <= TOTAL_BOXES ? n : 0;
}

function dadosBoxes() {
  const boxes = Array.from({ length: TOTAL_BOXES + 1 }, (_, n) => ({ n, emUso: [], pedidos: [], fila: [], saidasHoje: [], atrasado: false }));
  STATE.emprestimosAtivos.forEach(e => {
    const b = boxes[numeroDoBox(e.box)];
    const tempo = tempoDesdeTv(e.retirada);
    b.emUso.push({ ...e, tempo });
    if (tempo.atrasado) b.atrasado = true;
  });
  pedidosEsperando().forEach(p => boxes[numeroDoBox(p.box)].pedidos.push(p));
  STATE.solicitacoes.forEach(s => boxes[numeroDoBox(s.box)].fila.push(s));
  STATE.historicoSaidasClinica
    .filter(s => String(s.dataHora || '').startsWith(DATA_HOJE_BR))
    .forEach(s => boxes[numeroDoBox(s.box)].saidasHoje.push(s));
  return { lista: boxes.slice(1), semNumero: boxes[0] };
}

function estadoDoBox(b) {
  if (b.atrasado) return 'atrasado';
  if (b.emUso.length) return 'uso';
  if (b.pedidos.length || b.fila.length) return 'pedido';
  if (b.saidasHoje.length) return 'atendido';
  return 'livre';
}

const ESTILO_BOX = {
  atrasado: { rotulo: 'Atrasado', longo: 'Devolução atrasada', icone: '⏰', barra: 'bg-rose-500', cab: 'from-rose-600 to-rose-500' },
  uso: { rotulo: 'Emprestado', longo: 'Com equipamento ou material emprestado', icone: '🔒', barra: 'bg-indigo-500', cab: 'from-indigo-600 to-indigo-500' },
  pedido: { rotulo: 'Pedido', longo: 'Tem pedido esperando', icone: '📋', barra: 'bg-amber-400', cab: 'from-amber-500 to-amber-400' },
  atendido: { rotulo: 'Atendido hoje', longo: 'Pegou material hoje', icone: '✔', barra: 'bg-emerald-400', cab: 'from-emerald-600 to-emerald-500' },
  livre: { rotulo: 'Livre', longo: 'Nada com este box agora', icone: '', barra: 'bg-slate-200', cab: 'from-slate-600 to-slate-500' }
};
const ORDEM_ESTADOS_BOX = ['atrasado', 'uso', 'pedido', 'atendido', 'livre'];

function selecionarBox(n) {
  STATE.boxSelecionado = STATE.boxSelecionado === n ? 0 : n;
  renderApp();
  if (STATE.boxSelecionado) {
    const d = document.getElementById('box-detalhe');
    if (d && d.scrollIntoView) d.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

function filtrarBoxes(estado) {
  STATE.boxFiltro = STATE.boxFiltro === estado ? 'todos' : estado;
  renderApp();
}

function atenderBox(n) {
  STATE.balcaoBox = `Box ${String(n).padStart(2, '0')}`;
  switchTab('balcao');
}

function renderDetalheBox(sel) {
  if (!sel) {
    return `
      <div id="box-detalhe" class="card-panel p-6 h-full flex flex-col items-center justify-center text-center gap-3 border-dashed">
        <div class="w-14 h-14 rounded-2xl bg-rose-50 text-[#8b0a31] flex items-center justify-center text-2xl">👆</div>
        <div class="font-extrabold text-slate-800 text-sm">Clique num box</div>
        <p class="text-slate-500 max-w-[240px]">Aqui aparece o que está com ele, com os botões para dar baixa ou liberar material.</p>
      </div>`;
  }
  const est = ESTILO_BOX[sel.estado];
  const num = String(sel.n).padStart(2, '0');
  const secao = (titulo, corpo) => `<div class="space-y-2"><div class="text-[10px] font-black uppercase tracking-wider text-slate-400">${titulo}</div>${corpo}</div>`;
  return `
    <div id="box-detalhe" class="card-panel overflow-hidden">
      <div class="bg-gradient-to-r ${est.cab} text-white px-5 py-4 flex items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <div class="w-12 h-12 rounded-xl bg-white/20 backdrop-blur flex items-center justify-center text-xl font-black">${num}</div>
          <div>
            <div class="text-[10px] uppercase tracking-wider font-bold text-white/75">Box</div>
            <div class="font-black text-sm">${est.icone ? est.icone + ' ' : ''}${est.longo}</div>
          </div>
        </div>
        <button type="button" onclick="selecionarBox(${sel.n})" class="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/30 font-black" title="Fechar">✕</button>
      </div>
      <div class="p-5 space-y-4">
        ${sel.emUso.length ? secao('Está com o box', sel.emUso.map(e => `
          <div class="p-3 rounded-xl border ${e.tempo.atrasado ? 'border-rose-200 bg-rose-50/70' : 'border-slate-200 bg-slate-50/70'} space-y-2">
            <div>
              <div class="font-extrabold text-slate-900 leading-tight">${escapeHtml(e.equipamentoNome)}</div>
              <div class="text-[11px] text-slate-600 mt-0.5"><strong>${escapeHtml(e.aluno)}</strong>${e.matricula ? ' · Mat. ' + escapeHtml(e.matricula) : ''}</div>
              <div class="text-[11px] mt-0.5 ${e.tempo.atrasado ? 'text-rose-700 font-black' : 'text-slate-400'}">Saiu ${escapeHtml(e.retirada)}${e.tempo.atrasado ? ' · ATRASADO' : ''}</div>
            </div>
            <div class="flex gap-1.5">
              <button type="button" onclick="devolucaoRapidaOK('${e.id}')" class="flex-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black">✅ Voltou OK</button>
              <button type="button" onclick="abrirModalVistoriaRetorno('${e.id}', true)" class="px-3 py-2 rounded-lg bg-white border border-rose-300 text-rose-700 hover:bg-rose-50 font-black">⚠️ Avaria</button>
            </div>
          </div>`).join('')) : ''}
        ${sel.pedidos.length || sel.fila.length ? secao('Esperando', [
          ...sel.pedidos.map(p => `<button type="button" onclick="switchTab('pedidos_emprestimo')" class="w-full text-left p-2.5 rounded-lg bg-amber-50 border border-amber-200 hover:border-amber-400 flex items-center justify-between gap-2"><span><strong class="text-amber-900">${escapeHtml(p.codigo)}</strong> <span class="text-slate-600">· ${escapeHtml(p.solicitante)} · ${escapeHtml(p.itemNome || '')}</span></span><span class="text-amber-700 font-black">→</span></button>`),
          ...sel.fila.map(f => `<button type="button" onclick="switchTab('fila')" class="w-full text-left p-2.5 rounded-lg bg-amber-50 border border-amber-200 hover:border-amber-400 flex items-center justify-between gap-2"><span><strong class="text-amber-900">${escapeHtml(f.senha)}</strong> <span class="text-slate-600">· ${escapeHtml(f.aluno || f.solicitante || '')}</span> ${f.prioridade === 'Urgente' ? '<span class="ml-1 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[9px] font-black">URGENTE</span>' : ''}</span><span class="text-amber-700 font-black">→</span></button>`)
        ].join('')) : ''}
        ${sel.saidasHoje.length ? secao('Pegou hoje', `<div class="rounded-xl border border-slate-200 divide-y divide-slate-100">${sel.saidasHoje.map(s => `
          <div class="px-3 py-2 flex items-center gap-2">
            <span class="font-mono text-[10px] text-slate-400">${escapeHtml(String(s.dataHora).split(' ')[1] || '')}</span>
            <span class="text-slate-700"><strong>${s.qtd}×</strong> ${escapeHtml(s.material)}</span>
          </div>`).join('')}</div>`) : ''}
        ${sel.estado === 'livre' ? '<div class="py-3 text-center text-slate-400">Este box não está com nada agora.</div>' : ''}
        <button type="button" onclick="atenderBox(${sel.n})" class="w-full py-3 rounded-xl bg-[#8b0a31] hover:bg-[#6d0826] text-white font-black shadow-sm">🛡️ Liberar para este box</button>
      </div>
    </div>`;
}

function renderTabCentralBoxes() {
  const { lista, semNumero } = dadosBoxes();
  const filtro = STATE.boxFiltro || 'todos';
  const contagem = { livre: 0, atendido: 0, pedido: 0, uso: 0, atrasado: 0 };
  lista.forEach(b => { b.estado = estadoDoBox(b); contagem[b.estado]++; });
  const sel = STATE.boxSelecionado ? lista[STATE.boxSelecionado - 1] : null;
  const ocupados = TOTAL_BOXES - contagem.livre;

  const casa = b => {
    const est = ESTILO_BOX[b.estado];
    const apagado = filtro !== 'todos' && (filtro === 'ocupados' ? b.estado === 'livre' : b.estado !== filtro);
    const qtd = b.emUso.length + b.pedidos.length + b.fila.length;
    const dica = [`Box ${b.n} — ${est.longo}`,
      ...b.emUso.map(e => `• ${e.equipamentoNome} — ${e.aluno}`),
      ...b.pedidos.map(p => `• Pedido ${p.codigo}`),
      ...b.fila.map(f => `• Fila ${f.senha}`)].join('\n');
    return `<button type="button" onclick="selecionarBox(${b.n})" title="${escapeHtml(dica)}" class="bx bx-${b.estado}${apagado ? ' bx-apagado' : ''}${STATE.boxSelecionado === b.n ? ' bx-sel' : ''}">${String(b.n).padStart(2, '0')}${qtd > 1 ? `<span class="bx-qtd">${qtd}</span>` : ''}</button>`;
  };

  const linhas = [];
  for (let i = 0; i < lista.length; i += 20) linhas.push(lista.slice(i, i + 20));
  const semNum = semNumero.emUso.length;

  return `
    <div class="space-y-4 text-xs">
      <!-- Cabeçalho com ocupação -->
      <div class="card-panel overflow-hidden">
        <div class="p-5 bg-gradient-to-r from-[#530419] via-[#6d0826] to-[#8b0a31] text-white flex flex-wrap items-end justify-between gap-4">
          <div>
            <div class="text-[10px] uppercase tracking-[0.2em] font-bold text-rose-200/80">Central de Distribuição</div>
            <h2 class="text-xl font-black mt-0.5">Mapa dos Boxes</h2>
            <p class="text-rose-100/80 mt-0.5">Clique num box para ver o que está com ele.</p>
          </div>
          <div class="text-right">
            <div class="text-3xl font-black leading-none">${ocupados}<span class="text-base text-rose-200/70 font-bold"> / ${TOTAL_BOXES}</span></div>
            <div class="text-rose-100/80 font-bold mt-1">boxes com movimento</div>
          </div>
        </div>
        <div class="flex h-2">
          ${ORDEM_ESTADOS_BOX.map(k => contagem[k] ? `<div class="${ESTILO_BOX[k].barra}" style="width:${(contagem[k] / TOTAL_BOXES * 100).toFixed(2)}%" title="${ESTILO_BOX[k].longo}: ${contagem[k]}"></div>` : '').join('')}
        </div>
        <div class="px-4 py-3 flex flex-wrap items-center gap-2 bg-white">
          ${ORDEM_ESTADOS_BOX.map(k => `
            <button type="button" onclick="filtrarBoxes('${k}')" title="Destacar só: ${ESTILO_BOX[k].longo}"
              class="inline-flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-full border font-bold transition ${filtro === k ? 'border-slate-800 bg-slate-800 text-white shadow' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400'}">
              <span class="bx-ponto bx-${k}"></span>${ESTILO_BOX[k].rotulo}
              <span class="min-w-[20px] px-1.5 py-0.5 rounded-full text-[10px] font-black ${filtro === k ? 'bg-white/20' : 'bg-slate-100 text-slate-800'}">${contagem[k]}</span>
            </button>`).join('')}
          <span class="flex-1"></span>
          <button type="button" onclick="filtrarBoxes('ocupados')" class="px-3 py-1.5 rounded-full border font-bold transition ${filtro === 'ocupados' ? 'border-[#8b0a31] bg-[#8b0a31] text-white' : 'border-slate-200 text-slate-600 hover:border-slate-400'}">Só ocupados</button>
          ${filtro !== 'todos' ? `<button type="button" onclick="STATE.boxFiltro='todos';renderApp()" class="px-3 py-1.5 rounded-full text-slate-500 hover:text-slate-900 font-bold underline">Mostrar todos</button>` : ''}
        </div>
      </div>

      <div class="grid grid-cols-1 xl:grid-cols-3 gap-4 items-start">
        <!-- Cartela -->
        <div class="xl:col-span-2 card-panel p-4 sm:p-5">
          <div class="space-y-1.5">
            ${linhas.map((linha, i) => `
              <div class="flex items-center gap-2">
                <div class="hidden lg:block w-12 flex-shrink-0 text-[9px] font-bold text-slate-300 text-right">${String(i * 20 + 1).padStart(2, '0')}–${String(i * 20 + linha.length).padStart(2, '0')}</div>
                <div class="grade-boxes flex-1">${linha.map(casa).join('')}</div>
              </div>`).join('')}
          </div>
        </div>

        <!-- Detalhe do box -->
        <div class="xl:sticky xl:top-4">${renderDetalheBox(sel)}</div>
      </div>

      ${semNum ? `<div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">ℹ️ ${semNum} empréstimo(s) sem número de box reconhecido (ex.: "${escapeHtml(semNumero.emUso[0].box || 'vazio')}"). Eles aparecem na aba Empréstimos Ativos. Para entrar no mapa, escreva o box assim: <strong>Box 05</strong>.</div>` : ''}
    </div>
  `;
}

// ---------------------------------------------------------------- TELAS DESTE MÓDULO
Object.assign(TELAS, {
  central_painel: renderTabCentralPainel,
  central_boxes: renderTabCentralBoxes,
  balcao: renderTabBalcao,
  pedidos_emprestimo: renderTabPedidosEmprestimo,
  central_inventario: renderTabEstInventario,   // vem do inventario.js
  fila: renderTabFila,
  kits: renderTabKits,
  emprestimos: renderTabEmprestimos
});
