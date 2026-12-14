/* =============================================================================
   FINANCEIRO.JS — parte financeira de Compras
   Visão Financeira (gastos de verdade, pelas notas lançadas), orçamento por
   centro de custo, pedidos de compra, notas fiscais com vários itens,
   contas a pagar, histórico de preços e cadastro completo de fornecedores.
   ============================================================================= */

// ---------------------------------------------------------------- DATAS E AJUDANTES
function finIsoBR(iso) {
  const p = String(iso || '').slice(0, 10).split('-');
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : '';
}

function finBRIso(br) {
  const p = String(br || '').split('/');
  return p.length === 3 ? `${p[2]}-${p[1].padStart(2, '0')}-${p[0].padStart(2, '0')}` : '';
}

function finDataNota(n) {
  return n.dataIso || finBRIso(n.dataEntrada) || DATA_HOJE_ISO;
}

function finDiasAte(iso) {
  if (!iso) return null;
  const a = new Date(DATA_HOJE_ISO + 'T00:00:00');
  const b = new Date(String(iso).slice(0, 10) + 'T00:00:00');
  return Math.round((b - a) / 86400000);
}

function finIsoMaisDias(dias) {
  const d = new Date(DATA_HOJE_ISO + 'T00:00:00');
  d.setDate(d.getDate() + dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const NOMES_MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

// "Dental Cremer" e "Dental Cremer S.A." são o mesmo fornecedor
function finNomeLimpo(nome) {
  return normalizarBusca(nome).replace(/[^a-z0-9]+/g, ' ').trim();
}

function mesmoFornecedor(a, b) {
  const x = finNomeLimpo(a), y = finNomeLimpo(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [curto, longo] = x.length <= y.length ? [x, y] : [y, x];
  // o nome curto precisa ser específico: 2 palavras ou mais, ou uma palavra comprida (ex.: "Cequímica")
  const especifico = curto.includes(' ') || curto.length >= 8;
  return especifico && longo.startsWith(curto + ' ');
}

function cadastroFornecedor(nome) {
  return STATE.fornecedores.find(f => mesmoFornecedor(f.nome, nome)) || null;
}

function valorCotacao(cot, forn) {
  return (cot.itens || []).reduce((acc, it) => {
    if (!it.ganhador || (forn && it.ganhador !== forn)) return acc;
    return acc + (Number(it.qtd) || 0) * (Number(it.precos[it.ganhador]) || 0);
  }, 0);
}

function ganhadoresCotacao(cot) {
  return [...new Set((cot.itens || []).filter(it => it.ganhador && Number(it.precos[it.ganhador]) > 0).map(it => it.ganhador))];
}

// ---------------------------------------------------------------- ORÇAMENTO E GASTOS
function centrosDeCusto() {
  return STATE.gastosPorCentro || [];
}

function orcamentoDoMes() {
  const somaTetos = centrosDeCusto().reduce((a, c) => a + (Number(c.teto) || 0), 0);
  return Number(STATE.orcamentoTotalMensal) > 0 ? Number(STATE.orcamentoTotalMensal) : somaTetos;
}

function notasDoMes(chaveMes) {
  return STATE.notasLancadas.filter(n => finDataNota(n).slice(0, 7) === chaveMes);
}

function gastoDoMes(chaveMes) {
  return notasDoMes(chaveMes).reduce((a, n) => a + (Number(n.valorTotal) || 0), 0);
}

// Centro de custo provável pelos grupos dos materiais da compra
function centroSugerido(itens) {
  const conta = {};
  (itens || []).forEach(it => {
    const m = STATE.materiais.find(x => x.id === it.matId);
    if (m && m.grupo) conta[m.grupo] = (conta[m.grupo] || 0) + 1;
  });
  const grupo = Object.keys(conta).sort((a, b) => conta[b] - conta[a])[0];
  const c = centrosDeCusto().find(x => x.grupo === grupo) || centrosDeCusto()[0];
  return c ? c.centro : '';
}

function gastoPorCentroNoMes(chaveMes) {
  const r = {};
  notasDoMes(chaveMes).forEach(n => {
    const c = n.centro || 'Sem centro definido';
    r[c] = (r[c] || 0) + (Number(n.valorTotal) || 0);
  });
  return r;
}

// Aviso na aprovação: esta compra cabe no orçamento do mês?
function avisoOrcamentoCotacao(cotId) {
  const cot = STATE.cotacoes.find(c => c.id === cotId);
  if (!cot) return '';
  const mes = DATA_HOJE_ISO.slice(0, 7);
  const valor = valorCotacao(cot);
  const orc = orcamentoDoMes();
  const jaGasto = gastoDoMes(mes);
  // cotações aprovadas que ainda não viraram nota já são dinheiro comprometido
  const comprometido = STATE.cotacoes.filter(c => c.status === 'aprovada' && !c.notaLancada && c.id !== cot.id)
    .reduce((a, c) => a + valorCotacao(c) - (c.valorJaLancado || 0), 0);
  const sobra = orc - jaGasto - comprometido;
  const linhas = [];
  const centro = cot.centro || centroSugerido(cot.itens);
  const cc = centrosDeCusto().find(c => c.centro === centro);
  if (cc && Number(cc.teto) > 0) {
    const gastoCentro = gastoPorCentroNoMes(mes)[centro] || 0;
    const sobraCentro = Number(cc.teto) - gastoCentro;
    if (valor > sobraCentro) linhas.push(`<b>${escapeHtml(centro)}</b>: sobram ${formatBRL(Math.max(0, sobraCentro))} de ${formatBRL(cc.teto)} — esta compra passa ${formatBRL(valor - Math.max(0, sobraCentro))}.`);
  }
  if (orc > 0 && valor > sobra) linhas.unshift(`<b>Orçamento do mês</b>: sobram ${formatBRL(Math.max(0, sobra))}${comprometido > 0 ? ` (já descontando ${formatBRL(comprometido)} de outras cotações aprovadas)` : ''} — esta compra é de ${formatBRL(valor)}.`);
  if (!linhas.length) {
    return orc > 0 ? `<div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-semibold">✓ Cabe no orçamento: compra de <b>${formatBRL(valor)}</b>, sobram ${formatBRL(Math.max(0, sobra))} no mês.</div>` : '';
  }
  return `<div class="p-3 rounded-xl bg-amber-50 border-2 border-amber-300 text-amber-950 space-y-1">
    <div class="font-black">⚠️ Esta compra passa do orçamento</div>
    ${linhas.map(l => `<div>${l}</div>`).join('')}
    <div class="text-[11px] text-amber-800">Ainda dá para aprovar, se a direção autorizar.</div>
  </div>`;
}

// ---------------------------------------------------------------- VISÃO FINANCEIRA
// Mês escolhido na Visão Financeira ('AAAA-MM'); padrão: mês atual
function finMesSel() {
  return STATE.finMes || DATA_HOJE_ISO.slice(0, 7);
}

function finSomarMes(chave, delta) {
  const [a, m] = chave.split('-').map(Number);
  const d = new Date(a, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function finRotuloMes(chave, longo) {
  const [a, m] = chave.split('-').map(Number);
  const longos = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  return longo ? `${longos[m - 1]} de ${a}` : `${NOMES_MESES[m - 1]}/${String(a).slice(2)}`;
}

function finMudarMes(delta) {
  const novo = finSomarMes(finMesSel(), delta);
  if (novo > DATA_HOJE_ISO.slice(0, 7)) return;
  STATE.finMes = novo;
  renderApp();
}

function finEscolherMes(chave) {
  STATE.finMes = chave;
  renderApp();
}

// Dinheiro já prometido: cotações aprovadas cujas notas ainda não chegaram
function valorComprometido() {
  return STATE.cotacoes.filter(c => c.status === 'aprovada').reduce((acc, c) =>
    acc + ganhadoresCotacao(c).filter(f => situacaoPedido(c, f) !== 'nota').reduce((a, f) => a + valorCotacao(c, f), 0), 0);
}

function graficoMesesHtml() {
  const sel = finMesSel();
  const atual = DATA_HOJE_ISO.slice(0, 7);
  // janela de 6 meses que sempre contém o mês escolhido
  let fim = atual;
  if (sel < finSomarMes(atual, -5)) fim = finSomarMes(sel, 2) > atual ? atual : finSomarMes(sel, 2);
  const meses = [];
  for (let i = 5; i >= 0; i--) {
    const chave = finSomarMes(fim, -i);
    meses.push({ chave, rotulo: finRotuloMes(chave), valor: gastoDoMes(chave) });
  }
  const orc = orcamentoDoMes();
  const max = Math.max(1, ...meses.map(m => m.valor), orc);
  return `
    <div class="relative h-44 flex items-end gap-3 border-b border-slate-200 pt-5">
      ${orc > 0 ? `<div class="absolute left-0 right-0 border-t border-dashed border-slate-400 pointer-events-none" style="bottom:${(orc / max) * 100}%"><span class="absolute right-0 -top-4 text-[10px] font-bold text-slate-500 bg-white px-1">Orçamento ${formatBRL(orc)}</span></div>` : ''}
      ${meses.map(m => {
        const h = (m.valor / max) * 100;
        const ativo = m.chave === sel;
        return `<button type="button" onclick="finEscolherMes('${m.chave}')" aria-label="${m.rotulo}: ${formatBRL(m.valor)}" class="group relative flex-1 h-full flex flex-col justify-end items-center">
          <span class="absolute -top-1 left-1/2 -translate-x-1/2 -translate-y-full hidden group-hover:block z-10 whitespace-nowrap px-2 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-bold shadow">${m.rotulo}: ${formatBRL(m.valor)}${orc > 0 ? ` · ${((m.valor / orc) * 100).toFixed(0)}% do orçamento` : ''}</span>
          <span class="block w-full max-w-[48px] rounded-t-[4px] transition ${ativo ? 'bg-[#8b0a31]' : 'bg-[#8b0a31]/35 group-hover:bg-[#8b0a31]/60'} ${m.valor > orc && orc > 0 ? 'ring-2 ring-rose-500 ring-offset-1' : ''}" style="height:${Math.max(m.valor > 0 ? 2 : 0, h)}%"></span>
        </button>`;
      }).join('')}
    </div>
    <div class="flex gap-3 mt-1">${meses.map(m => `<div class="flex-1 text-center text-[10px] ${m.chave === sel ? 'font-black text-slate-900' : 'text-slate-500'}">${m.rotulo}</div>`).join('')}</div>
    <div class="flex items-center justify-between mt-2 text-[11px]">
      <span class="text-slate-500">Clique numa barra para ver aquele mês.</span>
      <details><summary class="cursor-pointer text-slate-500 font-bold">Ver em tabela</summary>
        <table class="mt-1 w-56"><tbody>${meses.map(m => `<tr class="border-b border-slate-100"><td class="py-1">${m.rotulo}</td><td class="py-1 text-right font-bold">${formatBRL(m.valor)}</td></tr>`).join('')}</tbody></table>
      </details>
    </div>`;
}

function barrasHorizontaisHtml(pares, vazio, extra) {
  if (!pares.length) return `<div class="p-4 text-center text-slate-500">${vazio}</div>`;
  const max = Math.max(1, ...pares.map(p => p[1]));
  return pares.map(([nome, v, sub]) => `
    <div class="flex items-center gap-3 py-0.5" title="${escapeHtml(nome)}: ${formatBRL(v)}">
      <span class="w-44 min-w-0"><span class="block truncate font-bold text-slate-800">${escapeHtml(nome)}</span>${sub ? `<span class="block truncate text-[10px] text-slate-500">${sub}</span>` : ''}</span>
      <div class="flex-1 h-2.5 rounded-full bg-slate-100 overflow-hidden"><div class="h-full rounded-[4px] bg-[#8b0a31]" style="width:${(v / max) * 100}%"></div></div>
      <span class="w-24 text-right font-black">${formatBRL(v)}</span>
    </div>`).join('') + (extra || '');
}

function variacaoHtml(atual, anterior) {
  if (!anterior) return '<span class="text-slate-400">sem dados do mês anterior</span>';
  const p = ((atual - anterior) / anterior) * 100;
  if (Math.abs(p) < 0.5) return '<span class="text-slate-500">igual ao mês anterior</span>';
  return `<span class="font-bold ${p > 0 ? 'text-rose-600' : 'text-emerald-700'}">${p > 0 ? '▲' : '▼'} ${Math.abs(p).toFixed(0)}%</span> <span class="text-slate-500">vs. mês anterior (${formatBRL(anterior)})</span>`;
}

function renderTabFinVisao() {
  const mes = finMesSel();
  const ehAtual = mes === DATA_HOJE_ISO.slice(0, 7);
  const mesLongo = finRotuloMes(mes, true);
  const orc = orcamentoDoMes();
  const notas = notasDoMes(mes);
  const gasto = gastoDoMes(mes);
  const gastoAnt = gastoDoMes(finSomarMes(mes, -1));
  const comprometido = ehAtual ? valorComprometido() : 0;
  const livre = orc - gasto - comprometido;
  const pctGasto = orc > 0 ? (gasto / orc) * 100 : 0;
  const pctComp = orc > 0 ? (comprometido / orc) * 100 : 0;

  const aPagar = STATE.notasLancadas.filter(n => !n.pago);
  const totalAPagar = aPagar.reduce((a, n) => a + (Number(n.valorTotal) || 0), 0);
  const atrasadas = aPagar.filter(n => situacaoPagamento(n).id === 'atrasada');
  const semana = aPagar.filter(n => ['hoje', 'semana'].includes(situacaoPagamento(n).id));
  const proximas = aPagar.slice().sort((a, b) => String(a.vencimento || '9999').localeCompare(String(b.vencimento || '9999'))).slice(0, 6);

  // por centro, grupo, material e fornecedor
  const porCentro = gastoPorCentroNoMes(mes);
  const semCentro = porCentro['Sem centro definido'] || 0;
  const porGrupo = {}, porMat = {}, porForn = {};
  notas.forEach(n => {
    porForn[n.fornecedor] = (porForn[n.fornecedor] || 0) + (Number(n.valorTotal) || 0);
    if (!(n.itens || []).length) { porGrupo['Notas sem itens detalhados'] = (porGrupo['Notas sem itens detalhados'] || 0) + (Number(n.valorTotal) || 0); return; }
    n.itens.forEach(it => {
      const v = it.qtd * it.unit;
      const m = STATE.materiais.find(x => x.id === it.matId);
      const g = (m && m.grupo) || 'Sem grupo';
      porGrupo[g] = (porGrupo[g] || 0) + v;
      if (!porMat[it.matId]) porMat[it.matId] = { nome: it.nome, valor: 0, qtd: 0, un: m ? m.unidade : '' };
      porMat[it.matId].valor += v;
      porMat[it.matId].qtd += it.qtd;
    });
  });
  const ordena = obj => Object.entries(obj).sort((a, b) => b[1] - a[1]);
  const topMat = Object.values(porMat).sort((a, b) => b.valor - a.valor).slice(0, 6);

  const tile = (titulo, valor, sub, cor, onclick) => `
    <${onclick ? `button type="button" onclick="${onclick}"` : 'div'} class="card-panel p-4 text-left ${onclick ? 'hover:border-slate-400 transition' : ''}">
      <div class="text-[11px] font-bold text-slate-500">${titulo}</div>
      <div class="mt-1.5 text-xl font-black ${cor}">${valor}</div>
      <div class="mt-1 text-[11px] text-slate-500 leading-snug">${sub}</div>
    </${onclick ? 'button' : 'div'}>`;

  return `
    <div class="space-y-5 text-xs">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2">
          <button type="button" onclick="finMudarMes(-1)" aria-label="Mês anterior" class="w-9 h-9 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 font-black">‹</button>
          <div class="px-4 py-1.5 rounded-xl bg-white border border-slate-300 text-center min-w-[170px]">
            <div class="text-[10px] font-bold uppercase text-slate-500">Mostrando</div>
            <div class="text-sm font-black text-slate-900 capitalize">${mesLongo}</div>
          </div>
          <button type="button" onclick="finMudarMes(1)" ${ehAtual ? 'disabled' : ''} aria-label="Próximo mês" class="w-9 h-9 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 font-black disabled:opacity-30">›</button>
          ${ehAtual ? '' : `<button type="button" onclick="finEscolherMes('${DATA_HOJE_ISO.slice(0, 7)}')" class="px-3 py-2 rounded-xl bg-slate-900 text-white font-extrabold">Voltar ao mês atual</button>`}
        </div>
        <div class="flex gap-2">
          <button type="button" onclick="abrirModal('editar_orcamento')" class="px-3.5 py-2 rounded-xl bg-white border border-slate-300 font-extrabold">✏️ Editar orçamento</button>
          <button type="button" onclick="STATE.notasModo='lancar';switchTab('fin_notas')" class="px-3.5 py-2 rounded-xl bg-[#8b0a31] text-white font-extrabold">+ Lançar nota</button>
        </div>
      </div>

      ${atrasadas.length || semana.length ? `
        <button type="button" onclick="STATE.contasFiltro='${atrasadas.length ? 'atrasadas' : 'semana'}';switchTab('fin_contas')" class="w-full text-left p-3.5 rounded-xl ${atrasadas.length ? 'bg-rose-50 border-2 border-rose-300 text-rose-950' : 'bg-amber-50 border-2 border-amber-300 text-amber-950'} flex flex-wrap items-center justify-between gap-2">
          <span class="font-bold">${atrasadas.length ? `🔴 ${atrasadas.length} conta(s) atrasada(s) — ${formatBRL(atrasadas.reduce((a, n) => a + (Number(n.valorTotal) || 0), 0))}` : ''}${atrasadas.length && semana.length ? ' · ' : ''}${semana.length ? `🟡 ${semana.length} vence(m) nos próximos 7 dias — ${formatBRL(semana.reduce((a, n) => a + (Number(n.valorTotal) || 0), 0))}` : ''}</span>
          <span class="font-black underline">Ver contas a pagar →</span>
        </button>` : ''}

      <div class="grid grid-cols-2 lg:grid-cols-5 gap-3">
        ${tile('Orçamento do mês', formatBRL(orc), `${centrosDeCusto().length} centro(s) de custo`, 'text-slate-900')}
        ${tile('Gasto (notas lançadas)', formatBRL(gasto), variacaoHtml(gasto, gastoAnt), 'text-[#8b0a31]', "STATE.notasModo='lista';switchTab('fin_notas')")}
        ${ehAtual ? tile('Comprometido', formatBRL(comprometido), 'cotações aprovadas esperando a nota', 'text-amber-600', "switchTab('fin_cot_aprovadas')") : tile('Notas no mês', String(notas.length), `${Object.keys(porForn).length} fornecedor(es)`, 'text-slate-900')}
        ${tile(ehAtual ? 'Livre para gastar' : 'Sobrou do orçamento', formatBRL(livre), livre < 0 ? '⚠️ passou do orçamento' : ehAtual ? 'orçamento − gasto − comprometido' : 'orçamento − gasto', livre < 0 ? 'text-rose-600' : 'text-emerald-700')}
        ${tile('A pagar (todas)', formatBRL(totalAPagar), `${aPagar.length} nota(s) em aberto${atrasadas.length ? ` · <b class="text-rose-600">${atrasadas.length} atrasada(s)</b>` : ''}`, 'text-slate-900', "switchTab('fin_contas')")}
      </div>

      ${orc > 0 ? `
        <div class="card-panel p-4 space-y-2">
          <div class="flex flex-wrap justify-between gap-2 font-bold text-slate-700"><span>Uso do orçamento de ${mesLongo}</span><span>${(pctGasto + pctComp).toFixed(0)}% usado${ehAtual && comprometido ? ' ou prometido' : ''}</span></div>
          <div class="h-4 rounded-full bg-slate-100 overflow-hidden flex">
            <div class="h-full bg-[#8b0a31]" style="width:${Math.min(100, pctGasto)}%" title="Gasto: ${formatBRL(gasto)}"></div>
            ${comprometido ? `<div class="h-full border-l-2 border-white" style="width:${Math.max(0, Math.min(100 - pctGasto, pctComp))}%;background:repeating-linear-gradient(45deg,#d97706 0 4px,#fbbf24 4px 8px)" title="Comprometido: ${formatBRL(comprometido)}"></div>` : ''}
          </div>
          <div class="flex flex-wrap gap-4 text-[11px] text-slate-600">
            <span class="flex items-center gap-1.5"><span class="w-3 h-3 rounded-sm bg-[#8b0a31]"></span>Gasto ${formatBRL(gasto)}</span>
            ${comprometido ? `<span class="flex items-center gap-1.5"><span class="w-3 h-3 rounded-sm" style="background:repeating-linear-gradient(45deg,#d97706 0 3px,#fbbf24 3px 6px)"></span>Comprometido ${formatBRL(comprometido)}</span>` : ''}
            <span class="flex items-center gap-1.5"><span class="w-3 h-3 rounded-sm bg-slate-200"></span>Livre ${formatBRL(Math.max(0, livre))}</span>
          </div>
        </div>` : `
        <button type="button" onclick="abrirModal('editar_orcamento')" class="w-full p-4 rounded-xl border-2 border-dashed border-slate-300 text-slate-600 font-bold hover:border-[#8b0a31]">💰 Nenhum orçamento definido. Clique para cadastrar os centros de custo e o teto de cada um.</button>`}

      <div class="grid grid-cols-1 lg:grid-cols-5 gap-5">
        <div class="lg:col-span-3 card-panel p-5">
          <h2 class="text-sm font-extrabold text-slate-900">Gasto por mês</h2>
          <p class="text-[11px] text-slate-500 mb-1">Soma das notas lançadas. A linha tracejada é o orçamento.</p>
          ${graficoMesesHtml()}
        </div>
        <div class="lg:col-span-2 card-panel p-5 space-y-2">
          <div class="flex items-center justify-between"><h2 class="text-sm font-extrabold text-slate-900">Próximos pagamentos</h2><button type="button" onclick="switchTab('fin_contas')" class="font-bold text-[#8b0a31] hover:underline">Ver todos →</button></div>
          ${proximas.length === 0 ? '<div class="p-6 text-center text-slate-500">🎉 Nenhuma conta em aberto.</div>' : `<div class="divide-y divide-slate-100">${proximas.map(n => {
            const s = situacaoPagamento(n);
            return `<div class="py-2 flex items-center justify-between gap-2">
              <button type="button" onclick="abrirModal('ver_nota',{id:'${n.id}'})" class="min-w-0 text-left">
                <div class="font-bold text-slate-900 truncate">${escapeHtml(n.fornecedor)}</div>
                <div class="text-[10px]"><span class="px-1.5 py-0.5 rounded-full font-extrabold ${s.cls}">${s.texto}</span> <span class="text-slate-500 font-mono">${escapeHtml(n.numero)}</span></div>
              </button>
              <div class="flex items-center gap-2 shrink-0"><b>${formatBRL(n.valorTotal)}</b><button type="button" onclick="abrirModal('pagar_nota',{id:'${n.id}'})" title="Marcar como paga" class="px-2 py-1 rounded-lg bg-emerald-600 text-white font-extrabold">💵</button></div>
            </div>`;
          }).join('')}</div>`}
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div class="card-panel p-5 space-y-3">
          <h2 class="text-sm font-extrabold text-slate-900">Por centro de custo</h2>
          ${centrosDeCusto().length === 0 ? `<div class="p-4 text-center text-slate-500">Nenhum centro de custo. <button type="button" onclick="abrirModal('editar_orcamento')" class="font-bold text-[#8b0a31] underline">Cadastrar</button></div>` : centrosDeCusto().map(c => {
            const g = porCentro[c.centro] || 0;
            const teto = Number(c.teto) || 0;
            const p = teto > 0 ? (g / teto) * 100 : 0;
            return `<div class="space-y-1">
              <div class="flex justify-between gap-2"><span class="font-extrabold text-slate-800 truncate">${escapeHtml(c.centro)}</span><span class="font-bold whitespace-nowrap ${p > 100 ? 'text-rose-600' : ''}">${formatBRL(g)} <span class="text-slate-400">/ ${formatBRL(teto)}</span>${p > 100 ? ' ⚠️' : ''}</span></div>
              <div class="h-2.5 rounded-full bg-slate-100 overflow-hidden"><div class="h-full rounded-full ${p > 100 ? 'bg-rose-600' : p > 85 ? 'bg-amber-500' : 'bg-[#8b0a31]'}" style="width:${Math.min(100, p)}%"></div></div>
            </div>`;
          }).join('')}
          ${semCentro > 0 ? `<button type="button" onclick="STATE.notasModo='lista';switchTab('fin_notas')" class="text-left text-[11px] text-amber-700 font-bold hover:underline">⚠️ ${formatBRL(semCentro)} em notas sem centro de custo — abra a nota para escolher</button>` : ''}
        </div>
        <div class="card-panel p-5 space-y-2">
          <h2 class="text-sm font-extrabold text-slate-900">Por grupo de materiais</h2>
          ${barrasHorizontaisHtml(ordena(porGrupo), 'Nenhuma nota neste mês.')}
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div class="card-panel p-5 space-y-2">
          <h2 class="text-sm font-extrabold text-slate-900">Materiais que mais custaram</h2>
          ${barrasHorizontaisHtml(topMat.map(m => [m.nome, m.valor, `${m.qtd} ${escapeHtml(m.un)}`]), 'Nenhum material com nota detalhada neste mês.')}
        </div>
        <div class="card-panel p-5 space-y-2">
          <h2 class="text-sm font-extrabold text-slate-900">Por fornecedor</h2>
          ${barrasHorizontaisHtml(ordena(porForn).slice(0, 6), 'Nenhuma nota neste mês.')}
        </div>
      </div>

      <div class="card-panel p-5 space-y-2">
        <div class="flex items-center justify-between"><h2 class="text-sm font-extrabold text-slate-900">Notas de ${mesLongo} (${notas.length})</h2>${notas.length > 6 ? `<button type="button" onclick="STATE.notasModo='lista';switchTab('fin_notas')" class="font-bold text-[#8b0a31] hover:underline">Ver todas →</button>` : ''}</div>
        ${notas.length === 0 ? '<div class="p-4 text-center text-slate-500">Nenhuma nota lançada neste mês.</div>' : `<div class="divide-y divide-slate-100">${notas.slice(0, 6).map(n => {
          const s = situacaoPagamento(n);
          return `<button type="button" onclick="abrirModal('ver_nota',{id:'${n.id}'})" class="w-full text-left py-2 flex items-center justify-between gap-3 hover:bg-slate-50 rounded-lg px-1">
            <span class="min-w-0"><b class="font-mono">${escapeHtml(n.numero)}</b> · <span class="font-semibold">${escapeHtml(n.fornecedor)}</span> <span class="text-slate-500">· ${escapeHtml(n.dataEntrada || '')}</span></span>
            <span class="flex items-center gap-2 shrink-0"><span class="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${s.cls}">${s.texto}</span><b>${formatBRL(n.valorTotal)}</b></span>
          </button>`;
        }).join('')}</div>`}
      </div>
    </div>`;
}

// ---------------------------------------------------------------- ORÇAMENTO EDITÁVEL
MODAIS['editar_orcamento'] = function () {
  const campo = 'w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-bold bg-white';
  return `
    <div class="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col border border-slate-200 text-xs overflow-hidden">
      <div class="px-5 py-4 bg-[#8b0a31] text-white flex items-center justify-between">
        <div><h3 class="text-base font-black">💰 Orçamento por centro de custo</h3><p class="text-rose-100 text-[11px]">Quanto cada área pode gastar por mês. As notas lançadas entram no centro escolhido.</p></div>
        <button type="button" onclick="fecharModal()" aria-label="Fechar" class="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/30 font-black">✕</button>
      </div>
      <div class="p-5 space-y-3 overflow-y-auto">
        <div class="grid grid-cols-12 gap-2 font-bold text-slate-500 text-[11px] uppercase"><span class="col-span-5">Centro de custo</span><span class="col-span-4">Grupo de materiais (opcional)</span><span class="col-span-2">Teto por mês</span></div>
        ${centrosDeCusto().map((c, i) => `
          <div class="grid grid-cols-12 gap-2 items-center">
            <input id="orc-nome-${i}" type="text" value="${escapeHtml(c.centro)}" aria-label="Nome do centro" class="col-span-5 ${campo}" />
            <select id="orc-grupo-${i}" aria-label="Grupo" class="col-span-4 ${campo}"><option value="">—</option>${listaGruposMateriais().map(g => `<option value="${escapeHtml(g)}" ${c.grupo === g ? 'selected' : ''}>${escapeHtml(g)}</option>`).join('')}</select>
            <input id="orc-teto-${i}" type="number" min="0" step="0.01" value="${Number(c.teto) || 0}" aria-label="Teto" class="col-span-2 ${campo}" />
            <button type="button" onclick="removerCentroCusto(${i})" title="Remover" class="col-span-1 h-8 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white font-black">✕</button>
          </div>`).join('')}
        <div class="grid grid-cols-12 gap-2 items-center p-2 rounded-xl bg-emerald-50 border border-emerald-200">
          <input id="orc-novo-nome" type="text" placeholder="Novo centro (ex.: Clínica de Fisioterapia)" class="col-span-5 ${campo}" />
          <select id="orc-novo-grupo" class="col-span-4 ${campo}"><option value="">—</option>${listaGruposMateriais().map(g => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`).join('')}</select>
          <input id="orc-novo-teto" type="number" min="0" step="0.01" placeholder="0,00" class="col-span-2 ${campo}" />
          <button type="button" onclick="adicionarCentroCusto()" class="col-span-1 h-8 rounded-lg bg-emerald-600 text-white font-black" title="Adicionar">+</button>
        </div>
        <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
          <label for="orc-geral" class="block font-bold">Orçamento geral do mês (R$)</label>
          <input id="orc-geral" type="number" min="0" step="0.01" value="${Number(STATE.orcamentoTotalMensal) || 0}" class="w-48 ${campo}" />
          <p class="text-[11px] text-slate-500">Deixe 0 para usar a soma dos centros (${formatBRL(centrosDeCusto().reduce((a, c) => a + (Number(c.teto) || 0), 0))}).</p>
        </div>
      </div>
      <div class="px-5 py-3 border-t border-slate-200 flex justify-end gap-2">
        <button type="button" onclick="fecharModal()" class="px-4 py-2 rounded-xl bg-slate-100 font-bold">Cancelar</button>
        <button type="button" onclick="salvarOrcamento()" class="px-5 py-2 rounded-xl bg-[#8b0a31] text-white font-extrabold">Salvar orçamento</button>
      </div>
    </div>`;
};

// guarda o que já foi digitado nas linhas antes de redesenhar a janela
function lerLinhasOrcamento() {
  centrosDeCusto().forEach((c, i) => {
    const n = document.getElementById('orc-nome-' + i);
    if (!n) return;
    c.centro = (n.value || '').trim() || c.centro;
    c.grupo = document.getElementById('orc-grupo-' + i).value;
    c.teto = Math.max(0, Number(document.getElementById('orc-teto-' + i).value) || 0);
  });
}

function adicionarCentroCusto() {
  lerLinhasOrcamento();
  const nome = (document.getElementById('orc-novo-nome').value || '').trim();
  if (!nome) { showToast('Digite o nome do centro de custo.', 'erro'); return; }
  if (centrosDeCusto().some(c => normalizarBusca(c.centro) === normalizarBusca(nome))) { showToast(`"${nome}" já existe.`, 'erro'); return; }
  STATE.gastosPorCentro.push({
    id: gerarId('gas-'),
    centro: nome,
    grupo: document.getElementById('orc-novo-grupo').value,
    teto: Math.max(0, Number(document.getElementById('orc-novo-teto').value) || 0),
    gasto: 0
  });
  renderModal();
  showToast(`Centro "${nome}" adicionado. Clique em Salvar orçamento.`, 'info');
}

function removerCentroCusto(i) {
  lerLinhasOrcamento();
  const c = centrosDeCusto()[i];
  if (!c) return;
  const usado = STATE.notasLancadas.filter(n => n.centro === c.centro).length;
  if (usado && !confirm(`${usado} nota(s) estão em "${c.centro}". Remover mesmo assim? As notas ficam como "Sem centro definido".`)) return;
  STATE.gastosPorCentro.splice(i, 1);
  renderModal();
}

function salvarOrcamento() {
  const antes = centrosDeCusto().map(c => c.centro);
  lerLinhasOrcamento();
  // nome do centro mudou? as notas acompanham
  centrosDeCusto().forEach((c, i) => {
    if (antes[i] && antes[i] !== c.centro) STATE.notasLancadas.forEach(n => { if (n.centro === antes[i]) n.centro = c.centro; });
  });
  const nomes = centrosDeCusto().map(c => normalizarBusca(c.centro));
  if (new Set(nomes).size !== nomes.length) { showToast('Há dois centros com o mesmo nome.', 'erro'); return; }
  STATE.orcamentoTotalMensal = Math.max(0, Number(document.getElementById('orc-geral').value) || 0);
  fecharModal();
  renderApp();
  showToast(`Orçamento salvo: ${formatBRL(orcamentoDoMes())} por mês.`);
}

// ---------------------------------------------------------------- COTAÇÕES APROVADAS → PEDIDO DE COMPRA
// Cada fornecedor ganhador tem seu pedido: Aprovada → Pedido enviado → Chegou → Nota lançada
function situacaoPedido(cot, forn) {
  if ((cot.notasFornecedor || {})[forn] || (cot.notaLancada && !cot.notasFornecedor)) return 'nota';
  const p = (cot.pedidos || {})[forn] || {};
  return p.status || 'aprovada';
}

const PASSOS_PEDIDO = [
  { id: 'aprovada', rotulo: 'Aprovada' },
  { id: 'enviado', rotulo: 'Pedido enviado' },
  { id: 'chegou', rotulo: 'Chegou' },
  { id: 'nota', rotulo: 'Nota lançada' }
];

function passosPedidoHtml(sit) {
  const atual = PASSOS_PEDIDO.findIndex(p => p.id === sit);
  return `<div class="flex items-center gap-1">${PASSOS_PEDIDO.map((p, i) => `
    <span class="flex items-center gap-1 ${i <= atual ? 'text-emerald-700' : 'text-slate-400'}">
      <span class="w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-black ${i <= atual ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-500'}">${i < atual || sit === 'nota' ? '✓' : i + 1}</span>
      <span class="font-bold text-[10px] whitespace-nowrap">${p.rotulo}</span>
    </span>${i < PASSOS_PEDIDO.length - 1 ? `<span class="w-4 h-px ${i < atual ? 'bg-emerald-500' : 'bg-slate-300'}"></span>` : ''}`).join('')}</div>`;
}

function marcarPedido(cotId, forn, status) {
  const cot = STATE.cotacoes.find(c => c.id === cotId);
  if (!cot) return;
  cot.pedidos = Object.assign({}, cot.pedidos || {});
  const p = Object.assign({}, cot.pedidos[forn] || {});
  p.status = status;
  if (status === 'enviado') p.dataEnvio = DATA_HOJE_BR;
  if (status === 'chegou') p.dataChegada = DATA_HOJE_BR;
  cot.pedidos[forn] = p;
  renderApp();
  showToast(status === 'enviado' ? `Pedido para ${forn} marcado como enviado.` : status === 'chegou' ? `Material de ${forn} chegou! Agora lance a nota fiscal.` : 'Situação atualizada.');
}

function numeroPedido(cot, forn) {
  const i = Math.max(0, ganhadoresCotacao(cot).indexOf(forn));
  return `PC-${String(cot.id).replace(/^COT-/, '')}-${i + 1}`;
}

function gerarPedidoCompraPdf(cotId, forn) {
  const cot = STATE.cotacoes.find(c => c.id === cotId);
  if (!cot) return;
  if (!window.jspdf || !window.jspdf.jsPDF) { showToast('O gerador de PDF ainda está carregando (precisa de internet). Tente de novo.', 'erro'); return; }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const itens = cot.itens.filter(it => it.ganhador === forn && Number(it.precos[forn]) > 0);
  const total = itens.reduce((a, it) => a + it.qtd * Number(it.precos[forn]), 0);
  const cad = cadastroFornecedor(forn) || {};
  const num = numeroPedido(cot, forn);

  doc.setFillColor(139, 10, 49);
  doc.rect(0, 0, 210, 30, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(16);
  doc.text('Faculdade Paulo Picanço', 12, 13);
  doc.setFontSize(10); doc.setFont('helvetica', 'normal');
  doc.text('PEDIDO DE COMPRA', 12, 21);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(14);
  doc.text(num, 198, 13, { align: 'right' });
  doc.setFontSize(9); doc.setFont('helvetica', 'normal');
  doc.text(`Emitido em ${DATA_HOJE_BR} · Cotação ${cot.id}`, 198, 21, { align: 'right' });

  doc.setTextColor(30, 30, 30);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
  doc.text('FORNECEDOR', 12, 40);
  doc.setFont('helvetica', 'normal');
  const linhasForn = [
    cad.nome || forn,
    cad.cnpj ? `CNPJ: ${cad.cnpj}` : '',
    [cad.telefone, cad.email].filter(Boolean).join(' · ') || cad.contato || '',
    cad.vendedor ? `Contato: ${cad.vendedor}` : '',
    cad.prazo ? `Prazo de entrega: ${cad.prazo}` : ''
  ].filter(Boolean);
  linhasForn.forEach((l, i) => doc.text(l, 12, 46 + i * 5));

  doc.autoTable({
    startY: 48 + linhasForn.length * 5,
    head: [['Produto', 'Unidade', 'Qtd', 'Valor unit.', 'Total']],
    body: itens.map(it => {
      const m = STATE.materiais.find(x => x.id === it.matId);
      return [it.nome, m ? m.unidade : '', String(it.qtd), formatBRL(it.precos[forn]), formatBRL(it.qtd * it.precos[forn])];
    }),
    foot: [['', '', '', 'TOTAL', formatBRL(total)]],
    headStyles: { fillColor: [24, 15, 29] },
    footStyles: { fillColor: [139, 10, 49], textColor: 255, fontStyle: 'bold' },
    styles: { fontSize: 9 },
    columnStyles: { 2: { halign: 'center' }, 3: { halign: 'right' }, 4: { halign: 'right' } }
  });

  let y = doc.lastAutoTable.finalY + 10;
  doc.setFontSize(9);
  doc.text(`Aprovado por ${cot.aprovadoPor || '-'} em ${cot.dataAprovacao || '-'}${cot.metodoAprovacao ? ` (${cot.metodoAprovacao})` : ''}.`, 12, y);
  y += 6;
  doc.text('Favor informar o número deste pedido na nota fiscal.', 12, y);
  y += 22;
  doc.line(12, y, 95, y); doc.line(115, y, 198, y);
  doc.text('Responsável pelas Compras', 12, y + 5);
  doc.text('Data', 115, y + 5);

  doc.save(`Pedido ${num} - ${forn}.pdf`);
  showToast(`Pedido ${num} gerado. Depois de mandar ao fornecedor, clique em "Marcar como enviado".`);
}

function renderTabFinCotAprovadas() {
  const aprovadas = STATE.cotacoes.filter(c => c.status === 'aprovada');
  const filtro = STATE.aprovadasFiltro || 'abertas';
  const abertas = aprovadas.filter(c => ganhadoresCotacao(c).some(f => situacaoPedido(c, f) !== 'nota'));
  const lista = filtro === 'abertas' ? abertas : aprovadas;
  return `
    <div class="card-panel p-5 space-y-4 text-xs">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-extrabold text-slate-900">✅ Cotações Aprovadas e Pedidos de Compra</h2>
          <p class="text-slate-500">Para cada fornecedor ganhador: gere o pedido em PDF, marque quando enviar, quando chegar e lance a nota fiscal.</p>
        </div>
        <div class="flex gap-1.5">
          <button type="button" onclick="STATE.aprovadasFiltro='abertas';renderApp()" class="px-3 py-1.5 rounded-lg font-extrabold ${filtro === 'abertas' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}">Em andamento (${abertas.length})</button>
          <button type="button" onclick="STATE.aprovadasFiltro='todas';renderApp()" class="px-3 py-1.5 rounded-lg font-extrabold ${filtro === 'todas' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}">Todas (${aprovadas.length})</button>
        </div>
      </div>
      ${lista.length === 0 ? `<div class="p-8 text-center text-slate-500">${filtro === 'abertas' ? 'Nenhum pedido em andamento. Tudo recebido!' : 'Nenhuma cotação aprovada ainda.'}</div>` : lista.map(c => `
        <div class="rounded-xl border border-slate-200 overflow-hidden">
          <div class="p-4 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
            <div class="space-y-1">
              <div class="flex flex-wrap items-center gap-2">
                <span class="px-2.5 py-0.5 rounded-lg bg-slate-900 text-white font-mono font-black">${escapeHtml(c.id)}</span>
                <strong class="text-sm text-slate-900">${escapeHtml(c.titulo)}</strong>
                <span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-extrabold text-[10px]">${escapeHtml(c.metodoAprovacao || 'Aprovada')}</span>
              </div>
              <div class="text-slate-600">Aprovada em <b>${escapeHtml(c.dataAprovacao || '-')}</b> por <b>${escapeHtml(c.aprovadoPor || '-')}</b> · Total: <b class="text-emerald-700">${formatBRL(valorCotacao(c))}</b></div>
              ${c.obsAprovacao ? `<div class="text-slate-500 italic">Despacho: "${escapeHtml(c.obsAprovacao)}"</div>` : ''}
            </div>
            <button type="button" onclick="abrirPreviewPdfCotacao('${c.id}')" class="px-3 py-1.5 rounded-lg bg-white border border-slate-300 font-extrabold">📄 Mapa da cotação</button>
          </div>
          <div class="divide-y divide-slate-100">
            ${ganhadoresCotacao(c).map(f => {
              const sit = situacaoPedido(c, f);
              const p = (c.pedidos || {})[f] || {};
              const nItens = c.itens.filter(it => it.ganhador === f).length;
              const fa = escapeHtml(f).replace(/'/g, '&#39;');
              const fj = encodeURIComponent(f);
              return `<div class="p-4 flex flex-wrap items-center justify-between gap-3">
                <div class="space-y-1.5 min-w-0">
                  <div class="font-black text-slate-900">${fa} <span class="font-semibold text-slate-500">· ${numeroPedido(c, f)} · ${nItens} item(ns) · ${formatBRL(valorCotacao(c, f))}</span></div>
                  ${passosPedidoHtml(sit)}
                  <div class="text-[10px] text-slate-500">${[p.dataEnvio ? `Enviado em ${p.dataEnvio}` : '', p.dataChegada ? `Chegou em ${p.dataChegada}` : '', (c.notasFornecedor || {})[f] ? `Nota ${escapeHtml(c.notasFornecedor[f])}` : ''].filter(Boolean).join(' · ')}</div>
                </div>
                <div class="flex flex-wrap gap-1.5">
                  <button type="button" onclick="gerarPedidoCompraPdf('${c.id}', decodeURIComponent('${fj}'))" class="px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-[#8b0a31] font-extrabold">📄 Pedido (PDF)</button>
                  ${sit === 'aprovada' ? `<button type="button" onclick="marcarPedido('${c.id}', decodeURIComponent('${fj}'), 'enviado')" class="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-extrabold">📤 Marcar como enviado</button>` : ''}
                  ${sit === 'enviado' ? `<button type="button" onclick="marcarPedido('${c.id}', decodeURIComponent('${fj}'), 'chegou')" class="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-extrabold">📦 Chegou</button>` : ''}
                  ${sit !== 'nota' ? `<button type="button" onclick="prepararNotaDaCotacao('${c.id}', decodeURIComponent('${fj}'))" class="px-3 py-1.5 rounded-lg bg-[#8b0a31] text-white font-extrabold">🧾 Lançar nota</button>` : `<span class="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-extrabold">✓ Nota lançada</span>`}
                </div>
              </div>`;
            }).join('') || '<div class="p-4 text-slate-500">Nenhum item com fornecedor ganhador.</div>'}
          </div>
        </div>`).join('')}
    </div>`;
}

// ---------------------------------------------------------------- NOTAS FISCAIS
function nfItens() {
  if (!Array.isArray(STATE.nfItens)) STATE.nfItens = [];
  return STATE.nfItens;
}

function prepararNotaDaCotacao(cotId, forn) {
  const cot = STATE.cotacoes.find(c => c.id === cotId);
  if (!cot) return;
  const f = forn || ganhadoresCotacao(cot)[0] || '';
  STATE.notaCotacaoRefId = cot.id;
  STATE.notaCotacaoForn = f;
  STATE.notaFornecedorInput = (cadastroFornecedor(f) || {}).nome || f;
  STATE.notaCentroInput = cot.centro || centroSugerido(cot.itens);
  STATE.nfItens = cot.itens.filter(it => it.ganhador === f && Number(it.precos[f]) > 0).map(it => ({
    matId: it.matId, nome: it.nome, qtd: Number(it.qtd) || 1, unit: Number(it.precos[f]) || 0, lote: '', validade: ''
  }));
  STATE.notasModo = 'lancar';
  STATE.tabAtiva = 'fin_notas';
  renderApp();
  showToast(`Itens de ${f} (cotação ${cot.id}) já estão na nota. Confira quantidades e preços.`);
}

function desvincularCotacaoNota() {
  STATE.notaCotacaoRefId = '';
  STATE.notaCotacaoForn = '';
  renderApp();
}

function ultimoPrecoPago(matId) {
  const t = STATE.transacoes.find(x => x.tipo === 'entrada' && x.materialId === matId && Number(x.custoUnit) > 0);
  return t ? Number(t.custoUnit) : 0;
}

function htmlResultadosNfMat() {
  const q = STATE.nfBuscaMat || '';
  if (!q.trim()) return '';
  const lista = buscaMateriaisSaida(q);
  if (!lista.length) return `<div class="mt-1 p-2.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 font-semibold">Nenhum material com "${escapeHtml(q)}".</div>`;
  return `<div class="mt-1 rounded-xl border border-slate-200 bg-white shadow-lg divide-y divide-slate-100 overflow-hidden">
    ${lista.map((m, i) => `<button type="button" onclick="adicionarItemNota('${m.id}')" class="w-full text-left px-3 py-2 flex items-center justify-between gap-3 hover:bg-rose-50 ${i === 0 ? 'bg-slate-50' : ''}">
      <span class="min-w-0"><span class="block font-bold text-slate-900 truncate">${escapeHtml(m.nome)}</span><span class="block text-[10px] text-slate-500 font-mono">${escapeHtml(m.codigo || '')}</span></span>
      <span class="shrink-0 text-slate-500">último preço: <b class="text-slate-800">${formatBRL(ultimoPrecoPago(m.id) || m.custoUnit || 0)}</b></span>
    </button>`).join('')}
  </div>`;
}

function filtrarNfMat(val) {
  STATE.nfBuscaMat = val;
  const r = document.getElementById('nf-mat-resultados');
  if (r) r.innerHTML = htmlResultadosNfMat();
}

function enterNfMat(ev) {
  if (ev.key !== 'Enter') return;
  ev.preventDefault();
  const q = (ev.target && ev.target.value) || STATE.nfBuscaMat || '';
  const m = materialPorCodigoExato(q) || buscaMateriaisSaida(q)[0];
  if (m) adicionarItemNota(m.id);
  else showToast(`Nenhum material encontrado com "${q.trim()}".`, 'erro');
}

function adicionarItemNota(matId) {
  const m = STATE.materiais.find(x => x.id === matId);
  if (!m) return;
  lerCabecalhoNota();
  const ja = nfItens().find(it => it.matId === matId);
  if (ja) ja.qtd += 1;
  else nfItens().push({ matId, nome: m.nome, qtd: 1, unit: ultimoPrecoPago(m.id) || Number(m.custoUnit) || 0, lote: '', validade: '' });
  STATE.nfBuscaMat = '';
  renderApp();
  const b = document.getElementById('nf-busca');
  if (b) b.focus();
}

function removerItemNota(i) {
  lerCabecalhoNota();
  nfItens().splice(i, 1);
  renderApp();
}

function mudarItemNota(i, campo, val) {
  const it = nfItens()[i];
  if (!it) return;
  if (campo === 'qtd') it.qtd = Math.max(0, Math.floor(Number(val) || 0));
  else if (campo === 'unit') it.unit = Math.max(0, Number(String(val).replace(',', '.')) || 0);
  else it[campo] = val;
  const tot = document.getElementById('nf-total');
  if (tot) tot.textContent = formatBRL(totalItensNota());
  const sub = document.getElementById('nf-sub-' + i);
  if (sub) sub.textContent = formatBRL(it.qtd * it.unit);
  const av = document.getElementById('nf-aviso-' + i);
  if (av) av.innerHTML = avisoPrecoItem(it);
}

function totalItensNota() {
  return nfItens().reduce((a, it) => a + (Number(it.qtd) || 0) * (Number(it.unit) || 0), 0);
}

function avisoPrecoItem(it) {
  const ant = ultimoPrecoPago(it.matId);
  if (!ant || !it.unit) return '';
  const pct = ((it.unit - ant) / ant) * 100;
  if (pct > 10) return `<span class="text-rose-600 font-bold">▲ ${pct.toFixed(0)}% mais caro que a última compra (${formatBRL(ant)})</span>`;
  if (pct < -10) return `<span class="text-emerald-700 font-bold">▼ ${Math.abs(pct).toFixed(0)}% mais barato que a última compra (${formatBRL(ant)})</span>`;
  return '';
}

// guarda os campos do topo antes de redesenhar a tela
function lerCabecalhoNota() {
  const v = id => { const el = document.getElementById(id); return el ? el.value : null; };
  if (v('nf-numero') !== null) STATE.notaNumeroInput = v('nf-numero');
  if (v('nf-fornecedor') !== null) STATE.notaFornecedorInput = v('nf-fornecedor');
  if (v('nf-lote') !== null) STATE.notaLoteInput = v('nf-lote');
  if (v('nf-validade') !== null) STATE.notaValidadeInput = v('nf-validade');
  if (v('nf-venc') !== null) STATE.notaVencInput = v('nf-venc');
  if (v('nf-centro') !== null) STATE.notaCentroInput = v('nf-centro');
  const pago = document.getElementById('nf-pago');
  if (pago) STATE.notaPagaInput = !!pago.checked;
}

function lancarNotaFiscal() {
  lerCabecalhoNota();
  const numero = String(STATE.notaNumeroInput || '').trim();
  const fornecedor = String(STATE.notaFornecedorInput || '').trim();
  const loteGeral = String(STATE.notaLoteInput || '').trim() || `L-${ANO_ATUAL}-NF`;
  const validadeGeral = STATE.notaValidadeInput || '';
  const itens = nfItens().filter(it => Number(it.qtd) > 0);

  if (!numero || !fornecedor) { showToast('Informe o número da nota e o fornecedor.', 'erro'); return; }
  if (!itens.length) { showToast('Adicione pelo menos 1 material na nota.', 'erro'); return; }

  const cotRef = STATE.notaCotacaoRefId ? STATE.cotacoes.find(c => c.id === STATE.notaCotacaoRefId) : null;
  const fornCot = STATE.notaCotacaoForn || '';
  if (cotRef && cotRef.status !== 'aprovada') { showToast(`A cotação ${cotRef.id} ainda não foi aprovada.`, 'erro'); return; }
  if (cotRef && situacaoPedido(cotRef, fornCot) === 'nota') { showToast(`A nota de ${fornCot} na cotação ${cotRef.id} já foi lançada. Lançar de novo dobraria o estoque.`, 'erro'); return; }
  const repetida = STATE.notasLancadas.find(n => normalizarBusca(n.numero) === normalizarBusca(numero) && mesmoFornecedor(n.fornecedor, fornecedor));
  if (repetida) { showToast(`A nota ${numero} de ${repetida.fornecedor} já foi lançada em ${repetida.dataEntrada}.`, 'erro'); return; }

  const notaId = gerarId('nf-');
  const gravados = [];
  itens.forEach(it => {
    const mat = STATE.materiais.find(m => m.id === it.matId);
    if (!mat) return;
    const lote = String(it.lote || '').trim() || loteGeral;
    const validade = it.validade || validadeGeral;
    adicionarLoteEstoque(mat, lote, validade, Number(it.qtd), Number(it.unit));
    registrarTransacao({
      tipo: 'entrada', materialId: mat.id, materialNome: mat.nome, qtd: Number(it.qtd), custoUnit: Number(it.unit),
      lote, local: mat.prateleira, responsavel: fornecedor, setor: 'Almoxarifado Central',
      origem: cotRef ? `${numero} (${cotRef.id})` : numero
    });
    gravados.push({ matId: mat.id, nome: mat.nome, qtd: Number(it.qtd), unit: Number(it.unit), lote, validade });
  });
  const valorTotal = gravados.reduce((a, it) => a + it.qtd * it.unit, 0);

  STATE.notasLancadas.unshift({
    id: notaId,
    cotacaoId: cotRef ? cotRef.id : '',
    numero,
    fornecedor,
    dataEntrada: DATA_HOJE_BR,
    dataIso: DATA_HOJE_ISO,
    valorTotal,
    itens: gravados,
    centro: STATE.notaCentroInput || centroSugerido(gravados),
    vencimento: STATE.notaVencInput || '',
    pago: !!STATE.notaPagaInput,
    dataPagamento: STATE.notaPagaInput ? DATA_HOJE_ISO : '',
    lancadoPor: STATE.operadorAtual
  });

  if (cotRef) {
    cotRef.notasFornecedor = Object.assign({}, cotRef.notasFornecedor || {}, { [fornCot]: numero });
    cotRef.valorJaLancado = (cotRef.valorJaLancado || 0) + valorCotacao(cotRef, fornCot);
    if (ganhadoresCotacao(cotRef).every(f => cotRef.notasFornecedor[f])) cotRef.notaLancada = true;
  }

  Object.assign(STATE, {
    nfItens: [], notaCotacaoRefId: '', notaCotacaoForn: '', notaNumeroInput: '', notaFornecedorInput: '',
    notaLoteInput: '', notaValidadeInput: '', notaVencInput: '', notaPagaInput: false, notaCentroInput: ''
  });
  renderApp();
  showToast(`Nota ${numero} lançada: ${gravados.length} material(is) entraram no estoque (${formatBRL(valorTotal)}).`);
}

function formLancarNotaHtml() {
  const cotRef = STATE.notaCotacaoRefId ? STATE.cotacoes.find(c => c.id === STATE.notaCotacaoRefId) : null;
  const campo = 'w-full rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white';
  const itens = nfItens();
  if (!STATE.notaVencInput && STATE.notaVencInput !== '') STATE.notaVencInput = '';
  return `
    <div class="card-panel p-5 space-y-4">
      <div>
        <h2 class="text-base font-extrabold text-slate-900">🧾 Lançar nota fiscal</h2>
        <p class="text-slate-500">Os materiais entram no estoque e a nota vai para Contas a Pagar.</p>
      </div>
      ${cotRef ? `
        <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2">
          <div class="text-emerald-950"><b>🔗 Cotação ${escapeHtml(cotRef.id)}</b> — ${escapeHtml(cotRef.titulo)} · itens de <b>${escapeHtml(STATE.notaCotacaoForn || '')}</b></div>
          <button type="button" onclick="desvincularCotacaoNota()" class="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-900 font-bold">Desvincular</button>
        </div>` : ''}

      <div class="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div><label for="nf-numero" class="block font-bold mb-1">Número da nota *</label><input id="nf-numero" type="text" value="${escapeHtml(STATE.notaNumeroInput || '')}" placeholder="Ex.: 004871" class="${campo} font-mono" /></div>
        <div class="sm:col-span-2"><label for="nf-fornecedor" class="block font-bold mb-1">Fornecedor *</label><input id="nf-fornecedor" type="text" list="nf-lista-forn" value="${escapeHtml(STATE.notaFornecedorInput || '')}" placeholder="Digite o nome do fornecedor" class="${campo}" />
          <datalist id="nf-lista-forn">${STATE.fornecedores.map(f => `<option value="${escapeHtml(f.nome)}"></option>`).join('')}</datalist></div>
        <div><label for="nf-centro" class="block font-bold mb-1">Centro de custo</label><select id="nf-centro" class="${campo}"><option value="">— escolher —</option>${centrosDeCusto().map(c => `<option value="${escapeHtml(c.centro)}" ${(STATE.notaCentroInput || centroSugerido(itens)) === c.centro ? 'selected' : ''}>${escapeHtml(c.centro)}</option>`).join('')}</select></div>
      </div>

      <div class="rounded-xl border border-slate-200 overflow-hidden">
        <div class="p-3 bg-slate-50 border-b border-slate-200">
          <label for="nf-busca" class="block font-bold mb-1">Adicionar material — digite o nome, o código ou passe o leitor</label>
          <div class="relative">
            <span class="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true">🔎</span>
            <input id="nf-busca" type="text" autocomplete="off" value="${escapeHtml(STATE.nfBuscaMat || '')}" oninput="filtrarNfMat(this.value)" onkeydown="enterNfMat(event)" placeholder="Ex.: luva, ODO-002 ou 7891234567890" class="w-full rounded-xl border-2 border-slate-300 focus:border-[#8b0a31] outline-none pl-9 pr-3 py-2 font-bold bg-white" />
          </div>
          <div id="nf-mat-resultados">${htmlResultadosNfMat()}</div>
        </div>
        ${itens.length === 0 ? '<div class="p-6 text-center text-slate-500">Nenhum material na nota ainda. Pesquise acima para adicionar.</div>' : `
          <div class="overflow-x-auto"><table class="w-full text-left">
            <thead><tr class="text-[10px] uppercase text-slate-500 border-b border-slate-200"><th class="py-2 px-3">Material</th><th class="py-2 px-2 w-20">Qtd</th><th class="py-2 px-2 w-28">Valor unit.</th><th class="py-2 px-2 w-28">Lote</th><th class="py-2 px-2 w-36">Validade</th><th class="py-2 px-2 text-right w-24">Subtotal</th><th class="w-8"></th></tr></thead>
            <tbody class="divide-y divide-slate-100">
              ${itens.map((it, i) => `<tr>
                <td class="py-2 px-3"><div class="font-extrabold text-slate-900">${escapeHtml(it.nome)}</div><div id="nf-aviso-${i}" class="text-[10px]">${avisoPrecoItem(it)}</div></td>
                <td class="py-2 px-2"><input type="number" min="0" value="${it.qtd}" aria-label="Quantidade" oninput="mudarItemNota(${i},'qtd',this.value)" class="w-full rounded-lg border border-slate-300 px-2 py-1 font-bold text-center" /></td>
                <td class="py-2 px-2"><input type="number" min="0" step="0.01" value="${Number(it.unit).toFixed(2)}" aria-label="Valor unitário" oninput="mudarItemNota(${i},'unit',this.value)" class="w-full rounded-lg border border-slate-300 px-2 py-1 font-mono font-bold" /></td>
                <td class="py-2 px-2"><input type="text" value="${escapeHtml(it.lote || '')}" aria-label="Lote" placeholder="igual abaixo" oninput="mudarItemNota(${i},'lote',this.value)" class="w-full rounded-lg border border-slate-300 px-2 py-1 font-mono" /></td>
                <td class="py-2 px-2"><input type="date" value="${escapeHtml(it.validade || '')}" aria-label="Validade" onchange="mudarItemNota(${i},'validade',this.value)" class="w-full rounded-lg border border-slate-300 px-2 py-1" /></td>
                <td id="nf-sub-${i}" class="py-2 px-2 text-right font-black">${formatBRL(it.qtd * it.unit)}</td>
                <td class="py-2 px-1 text-center"><button type="button" onclick="removerItemNota(${i})" title="Tirar da nota" class="text-slate-400 hover:text-rose-600 font-black">✕</button></td>
              </tr>`).join('')}
            </tbody>
            <tfoot><tr class="bg-slate-50 border-t border-slate-200"><td colspan="5" class="py-2.5 px-3 text-right font-bold">Total da nota</td><td id="nf-total" class="py-2.5 px-2 text-right font-black text-base text-[#8b0a31]">${formatBRL(totalItensNota())}</td><td></td></tr></tfoot>
          </table></div>`}
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div><label for="nf-lote" class="block font-bold mb-1">Lote (para todos)</label><input id="nf-lote" type="text" value="${escapeHtml(STATE.notaLoteInput || '')}" placeholder="opcional" class="${campo} font-mono" /></div>
        <div><label for="nf-validade" class="block font-bold mb-1">Validade (para todos)</label><input id="nf-validade" type="date" value="${escapeHtml(STATE.notaValidadeInput || '')}" class="${campo}" /></div>
        <div><label for="nf-venc" class="block font-bold mb-1">Vencimento do pagamento</label><input id="nf-venc" type="date" value="${escapeHtml(STATE.notaVencInput || '')}" class="${campo}" /></div>
        <div class="flex items-end"><label class="flex items-center gap-2 p-2.5 rounded-xl border border-slate-300 w-full cursor-pointer font-bold"><input id="nf-pago" type="checkbox" ${STATE.notaPagaInput ? 'checked' : ''} class="w-4 h-4 accent-emerald-600" /> Já está paga</label></div>
      </div>

      <button type="button" onclick="lancarNotaFiscal()" class="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold">📦 Lançar nota e dar entrada no estoque</button>
    </div>`;
}

function situacaoPagamento(n) {
  if (n.pago) return { id: 'paga', texto: 'Paga', cls: 'bg-emerald-100 text-emerald-800' };
  if (!n.vencimento) return { id: 'semvenc', texto: 'A pagar · sem vencimento', cls: 'bg-slate-100 text-slate-700' };
  const d = finDiasAte(n.vencimento);
  if (d < 0) return { id: 'atrasada', texto: `Atrasada ${Math.abs(d)} dia(s)`, cls: 'bg-rose-100 text-rose-800' };
  if (d === 0) return { id: 'hoje', texto: 'Vence hoje', cls: 'bg-amber-100 text-amber-900' };
  if (d <= 7) return { id: 'semana', texto: `Vence em ${d} dia(s)`, cls: 'bg-amber-100 text-amber-900' };
  return { id: 'apagar', texto: `Vence ${finIsoBR(n.vencimento)}`, cls: 'bg-slate-100 text-slate-700' };
}

function listaNotasHtml() {
  const q = STATE.notasBusca || '';
  const lista = STATE.notasLancadas.filter(n => casaBusca(q, n.numero, n.fornecedor, n.cotacaoId, n.centro, (n.itens || []).map(i => i.nome).join(' ')));
  if (!lista.length) return `<div class="p-8 text-center text-slate-500">${q ? `Nenhuma nota com "${escapeHtml(q)}".` : 'Nenhuma nota lançada ainda.'}</div>`;
  return lista.map(n => {
    const s = situacaoPagamento(n);
    return `<button type="button" onclick="abrirModal('ver_nota',{id:'${n.id}'})" class="w-full text-left p-3.5 rounded-xl border border-slate-200 bg-white hover:border-[#8b0a31] transition flex flex-wrap items-center justify-between gap-3">
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-2"><span class="font-mono font-black text-slate-900">${escapeHtml(n.numero)}</span><span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold ${s.cls}">${s.texto}</span>${n.cotacaoId ? `<span class="text-[10px] text-slate-500 font-mono">${escapeHtml(n.cotacaoId)}</span>` : ''}</div>
        <div class="text-slate-700 font-semibold truncate">${escapeHtml(n.fornecedor)}</div>
        <div class="text-[11px] text-slate-500">Entrada ${escapeHtml(n.dataEntrada || finIsoBR(n.dataIso))} · ${(n.itens || []).length ? `${n.itens.length} item(ns)` : 'itens não detalhados'}${n.centro ? ' · ' + escapeHtml(n.centro) : ''}</div>
      </div>
      <div class="text-right"><div class="font-black text-base text-slate-900">${formatBRL(n.valorTotal)}</div><div class="text-[10px] text-[#8b0a31] font-bold">Abrir →</div></div>
    </button>`;
  }).join('');
}

function filtrarNotas(val) {
  STATE.notasBusca = val;
  const el = document.getElementById('notas-lista');
  if (el) el.innerHTML = listaNotasHtml();
}

function renderTabFinNotas() {
  const modo = STATE.notasModo || (STATE.notasLancadas.length ? 'lista' : 'lancar');
  const btn = (id, txt) => `<button type="button" onclick="lerCabecalhoNota();STATE.notasModo='${id}';renderApp()" class="px-4 py-2 rounded-xl font-extrabold ${modo === id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-300 text-slate-700'}">${txt}</button>`;
  return `
    <div class="space-y-4 text-xs">
      <div class="flex flex-wrap gap-2">${btn('lancar', '+ Lançar nota')}${btn('lista', `📑 Notas lançadas (${STATE.notasLancadas.length})`)}</div>
      ${modo === 'lancar' ? formLancarNotaHtml() : `
        <div class="card-panel p-5 space-y-3">
          <div class="relative">
            <span class="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true">🔎</span>
            <input type="text" value="${escapeHtml(STATE.notasBusca || '')}" oninput="filtrarNotas(this.value)" aria-label="Pesquisar notas" placeholder="Pesquisar por número, fornecedor, material ou cotação..." class="w-full rounded-xl border-2 border-slate-300 focus:border-[#8b0a31] outline-none pl-9 pr-3 py-2 font-bold" />
          </div>
          <div id="notas-lista" class="space-y-2">${listaNotasHtml()}</div>
        </div>`}
    </div>`;
}

MODAIS['ver_nota'] = function () {
  const d = STATE.modalDados || {};
  const n = STATE.notasLancadas.find(x => x.id === d.id);
  if (!n) return '';
  const s = situacaoPagamento(n);
  const campo = 'w-full rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white';
  return `
    <div class="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[92vh] flex flex-col border border-slate-200 text-xs overflow-hidden">
      <div class="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3">
        <div><h3 class="text-base font-black">🧾 Nota ${escapeHtml(n.numero)}</h3><p class="text-slate-300 text-[11px]">Lançada em ${escapeHtml(n.dataEntrada || '')}${n.lancadoPor ? ' por ' + escapeHtml(n.lancadoPor) : ''}${n.cotacaoId ? ' · cotação ' + escapeHtml(n.cotacaoId) : ''}</p></div>
        <button type="button" onclick="fecharModal()" aria-label="Fechar" class="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/30 font-black">✕</button>
      </div>
      <div class="p-5 space-y-4 overflow-y-auto">
        ${d.excluir ? `
          <div class="p-4 rounded-xl bg-rose-50 border-2 border-rose-300 space-y-2 text-rose-950">
            <div class="font-black text-sm">Excluir a nota ${escapeHtml(n.numero)}?</div>
            ${(n.itens || []).length ? `<div>Os materiais desta nota <b>saem do estoque</b> (fica registrado como "Estorno" nas Transações). Use quando a nota foi lançada errada; depois lance a certa.</div>` : `<div>Esta nota é antiga e não guarda os itens: só o registro da nota será apagado, <b>o estoque não muda</b>.</div>`}
            <div class="flex gap-2"><button type="button" onclick="STATE.modalDados.excluir=false;renderModal()" class="px-4 py-2 rounded-xl bg-white border border-slate-300 font-bold">Não, voltar</button><button type="button" onclick="excluirNota('${n.id}')" class="px-4 py-2 rounded-xl bg-rose-600 text-white font-extrabold">Sim, excluir</button></div>
          </div>` : ''}
        <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div><label for="vn-numero" class="block font-bold mb-1">Número</label><input id="vn-numero" type="text" value="${escapeHtml(n.numero)}" class="${campo} font-mono" /></div>
          <div class="sm:col-span-2"><label for="vn-forn" class="block font-bold mb-1">Fornecedor</label><input id="vn-forn" type="text" list="vn-lista-forn" value="${escapeHtml(n.fornecedor)}" class="${campo}" /><datalist id="vn-lista-forn">${STATE.fornecedores.map(f => `<option value="${escapeHtml(f.nome)}"></option>`).join('')}</datalist></div>
          <div><label for="vn-centro" class="block font-bold mb-1">Centro de custo</label><select id="vn-centro" class="${campo}"><option value="">Sem centro definido</option>${centrosDeCusto().map(c => `<option value="${escapeHtml(c.centro)}" ${n.centro === c.centro ? 'selected' : ''}>${escapeHtml(c.centro)}</option>`).join('')}</select></div>
          <div><label for="vn-venc" class="block font-bold mb-1">Vencimento</label><input id="vn-venc" type="date" value="${escapeHtml(n.vencimento || '')}" class="${campo}" /></div>
          <div><span class="block font-bold mb-1">Pagamento</span><span class="inline-block px-3 py-2 rounded-xl font-extrabold ${s.cls}">${s.texto}${n.pago && n.dataPagamento ? ' em ' + finIsoBR(n.dataPagamento) : ''}${n.pago && n.formaPagamento ? ' · ' + escapeHtml(n.formaPagamento) : ''}</span></div>
        </div>
        <div class="rounded-xl border border-slate-200 overflow-hidden">
          ${(n.itens || []).length ? `<table class="w-full text-left"><thead><tr class="bg-slate-50 text-[10px] uppercase text-slate-500"><th class="py-2 px-3">Material</th><th class="py-2 px-2 text-center">Qtd</th><th class="py-2 px-2 text-right">Unit.</th><th class="py-2 px-2">Lote / validade</th><th class="py-2 px-3 text-right">Total</th></tr></thead><tbody class="divide-y divide-slate-100">
            ${n.itens.map(it => `<tr><td class="py-2 px-3 font-bold">${escapeHtml(it.nome)}</td><td class="py-2 px-2 text-center">${it.qtd}</td><td class="py-2 px-2 text-right">${formatBRL(it.unit)}</td><td class="py-2 px-2 font-mono text-[10px]">${escapeHtml(it.lote)}${it.validade ? ' · ' + finIsoBR(it.validade) : ''}</td><td class="py-2 px-3 text-right font-black">${formatBRL(it.qtd * it.unit)}</td></tr>`).join('')}
          </tbody></table>` : '<div class="p-4 text-slate-500">Nota antiga: os itens não foram guardados.</div>'}
          <div class="px-3 py-2.5 bg-slate-50 border-t border-slate-200 flex justify-between font-black"><span>Total</span><span class="text-[#8b0a31] text-base">${formatBRL(n.valorTotal)}</span></div>
        </div>
      </div>
      <div class="px-5 py-3 border-t border-slate-200 flex flex-wrap justify-between gap-2">
        <button type="button" onclick="STATE.modalDados.excluir=true;renderModal()" class="px-4 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-extrabold">🗑️ Excluir nota</button>
        <div class="flex gap-2">
          ${n.pago ? `<button type="button" onclick="desfazerPagamento('${n.id}')" class="px-4 py-2 rounded-xl bg-slate-100 font-bold">Desfazer pagamento</button>` : `<button type="button" onclick="abrirModal('pagar_nota',{id:'${n.id}'})" class="px-4 py-2 rounded-xl bg-emerald-600 text-white font-extrabold">💵 Marcar como paga</button>`}
          <button type="button" onclick="salvarEdicaoNota('${n.id}')" class="px-5 py-2 rounded-xl bg-slate-900 text-white font-extrabold">Salvar alterações</button>
        </div>
      </div>
    </div>`;
};

function salvarEdicaoNota(id) {
  const n = STATE.notasLancadas.find(x => x.id === id);
  if (!n) return;
  const numero = (document.getElementById('vn-numero').value || '').trim();
  const fornecedor = (document.getElementById('vn-forn').value || '').trim();
  if (!numero || !fornecedor) { showToast('Número e fornecedor não podem ficar vazios.', 'erro'); return; }
  const outra = STATE.notasLancadas.find(x => x.id !== id && normalizarBusca(x.numero) === normalizarBusca(numero) && mesmoFornecedor(x.fornecedor, fornecedor));
  if (outra) { showToast(`Já existe a nota ${numero} de ${outra.fornecedor}.`, 'erro'); return; }
  Object.assign(n, {
    numero,
    fornecedor,
    centro: document.getElementById('vn-centro').value,
    vencimento: document.getElementById('vn-venc').value || ''
  });
  fecharModal();
  renderApp();
  showToast(`Nota ${numero} atualizada.`);
}

function excluirNota(id) {
  const n = STATE.notasLancadas.find(x => x.id === id);
  if (!n) return;
  const itens = n.itens || [];
  // confere tudo antes de mexer: o lote ainda tem o que entrou?
  for (const it of itens) {
    const mat = STATE.materiais.find(m => m.id === it.matId);
    if (!mat) continue;
    const l = (mat.lotes || []).find(x => x.lote === it.lote && (x.validade || '') === (it.validade || ''));
    if (!l || Number(l.qtd) < it.qtd) {
      showToast(`Não dá para excluir: parte de "${it.nome}" (lote ${it.lote}) já saiu do estoque. Corrija pela Contagem do estoque.`, 'erro');
      return;
    }
  }
  itens.forEach(it => {
    const mat = STATE.materiais.find(m => m.id === it.matId);
    if (!mat) return;
    const l = mat.lotes.find(x => x.lote === it.lote && (x.validade || '') === (it.validade || ''));
    l.qtd = Number(l.qtd) - it.qtd;
    mat.lotes = mat.lotes.filter(x => Number(x.qtd) > 0);
    registrarTransacao({
      tipo: 'saida', materialId: mat.id, materialNome: mat.nome, qtd: it.qtd, custoUnit: it.unit,
      lote: it.lote, local: mat.prateleira, responsavel: STATE.operadorAtual, setor: 'Estorno',
      origem: `Exclusão da nota ${n.numero}`
    });
  });
  STATE.notasLancadas = STATE.notasLancadas.filter(x => x.id !== id);
  fecharModal();
  renderApp();
  showToast(`Nota ${n.numero} excluída${itens.length ? ' e materiais retirados do estoque' : ''}.`, 'info');
}

// ---------------------------------------------------------------- CONTAS A PAGAR
const FORMAS_PAGAMENTO = ['Boleto', 'PIX', 'Transferência', 'Cartão', 'Dinheiro'];

MODAIS['pagar_nota'] = function () {
  const n = STATE.notasLancadas.find(x => x.id === (STATE.modalDados || {}).id);
  if (!n) return '';
  return `
    <div class="bg-white rounded-2xl shadow-2xl max-w-md w-full p-5 space-y-3 border border-slate-200 text-xs">
      <div class="flex items-center justify-between"><h3 class="text-base font-black text-slate-900">💵 Marcar como paga</h3><button type="button" onclick="fecharModal()" aria-label="Fechar" class="text-slate-400 hover:text-slate-700 font-bold">✕</button></div>
      <div class="p-3 rounded-xl bg-slate-50 border border-slate-200"><b class="font-mono">${escapeHtml(n.numero)}</b> · ${escapeHtml(n.fornecedor)}<div class="text-base font-black text-slate-900">${formatBRL(n.valorTotal)}</div></div>
      <div class="grid grid-cols-2 gap-2">
        <div><label for="pg-data" class="block font-bold mb-1">Data do pagamento</label><input id="pg-data" type="date" value="${DATA_HOJE_ISO}" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" /></div>
        <div><label for="pg-forma" class="block font-bold mb-1">Forma</label><select id="pg-forma" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white">${FORMAS_PAGAMENTO.map(f => `<option>${f}</option>`).join('')}</select></div>
      </div>
      <div class="flex justify-end gap-2 pt-1">
        <button type="button" onclick="fecharModal()" class="px-4 py-2 rounded-xl bg-slate-100 font-bold">Cancelar</button>
        <button type="button" onclick="confirmarPagamento('${n.id}')" class="px-4 py-2 rounded-xl bg-emerald-600 text-white font-extrabold">Confirmar pagamento</button>
      </div>
    </div>`;
};

function confirmarPagamento(id) {
  const n = STATE.notasLancadas.find(x => x.id === id);
  if (!n) return;
  n.pago = true;
  n.dataPagamento = document.getElementById('pg-data').value || DATA_HOJE_ISO;
  n.formaPagamento = document.getElementById('pg-forma').value;
  n.pagoPor = STATE.operadorAtual;
  fecharModal();
  renderApp();
  showToast(`Nota ${n.numero} marcada como paga (${formatBRL(n.valorTotal)}).`, 'sucesso', { texto: '↩ Desfazer', onclick: `desfazerPagamento('${n.id}')` });
}

function desfazerPagamento(id) {
  const n = STATE.notasLancadas.find(x => x.id === id);
  if (!n) return;
  n.pago = false;
  n.dataPagamento = '';
  n.formaPagamento = '';
  if (STATE.modalAberto) fecharModal();
  renderApp();
  showToast(`Nota ${n.numero} voltou para "a pagar".`, 'info');
}

function definirVencimento(id, valor) {
  const n = STATE.notasLancadas.find(x => x.id === id);
  if (!n) return;
  n.vencimento = valor || '';
  renderApp();
}

function renderTabFinContas() {
  const filtro = STATE.contasFiltro || 'apagar';
  const todas = STATE.notasLancadas;
  const grupos = {
    atrasadas: todas.filter(n => situacaoPagamento(n).id === 'atrasada'),
    semana: todas.filter(n => ['hoje', 'semana'].includes(situacaoPagamento(n).id)),
    apagar: todas.filter(n => !n.pago),
    pagas: todas.filter(n => n.pago),
    todas
  };
  const soma = l => l.reduce((a, n) => a + (Number(n.valorTotal) || 0), 0);
  const lista = grupos[filtro].slice().sort((a, b) => {
    if (filtro === 'pagas') return String(b.dataPagamento || '').localeCompare(String(a.dataPagamento || ''));
    return String(a.vencimento || '9999').localeCompare(String(b.vencimento || '9999'));
  });
  const chip = (id, txt, cor) => `<button type="button" onclick="STATE.contasFiltro='${id}';renderApp()" class="px-3.5 py-2 rounded-xl font-extrabold text-left ${filtro === id ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-700 hover:border-slate-400'}"><span class="${filtro === id ? '' : cor}">${txt}</span> <span class="opacity-70">(${grupos[id].length})</span><div class="text-[11px] font-bold ${filtro === id ? 'text-slate-300' : 'text-slate-500'}">${formatBRL(soma(grupos[id]))}</div></button>`;
  return `
    <div class="space-y-4 text-xs">
      <div class="flex flex-wrap gap-2">
        ${chip('atrasadas', '🔴 Atrasadas', 'text-rose-700')}
        ${chip('semana', '🟡 Vencem em 7 dias', 'text-amber-700')}
        ${chip('apagar', 'Todas a pagar', '')}
        ${chip('pagas', '✓ Pagas', 'text-emerald-700')}
        ${chip('todas', 'Todas', '')}
      </div>
      <div class="card-panel overflow-hidden">
        ${lista.length === 0 ? `<div class="p-10 text-center text-slate-500">${filtro === 'atrasadas' ? '🎉 Nenhuma conta atrasada.' : 'Nada nesta lista.'}</div>` : `
          <div class="overflow-x-auto"><table class="w-full text-left">
            <thead><tr class="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500"><th class="py-2.5 px-4">Fornecedor / nota</th><th class="py-2.5 px-3">Vencimento</th><th class="py-2.5 px-3">Situação</th><th class="py-2.5 px-3 text-right">Valor</th><th class="py-2.5 px-4 text-right"></th></tr></thead>
            <tbody class="divide-y divide-slate-100">
              ${lista.map(n => {
                const s = situacaoPagamento(n);
                return `<tr class="${s.id === 'atrasada' ? 'bg-rose-50/50' : ''}">
                  <td class="py-3 px-4"><div class="font-extrabold text-slate-900">${escapeHtml(n.fornecedor)}</div><div class="text-[11px] text-slate-500"><span class="font-mono">${escapeHtml(n.numero)}</span> · entrada ${escapeHtml(n.dataEntrada || '')}${n.centro ? ' · ' + escapeHtml(n.centro) : ''}</div></td>
                  <td class="py-3 px-3">${n.pago ? escapeHtml(finIsoBR(n.vencimento) || '-') : `<input type="date" value="${escapeHtml(n.vencimento || '')}" aria-label="Vencimento" onchange="definirVencimento('${n.id}', this.value)" class="rounded-lg border border-slate-300 px-2 py-1 font-bold" />`}</td>
                  <td class="py-3 px-3"><span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold ${s.cls}">${s.texto}</span>${n.pago && n.dataPagamento ? `<div class="text-[10px] text-slate-500 mt-0.5">em ${finIsoBR(n.dataPagamento)}${n.formaPagamento ? ' · ' + escapeHtml(n.formaPagamento) : ''}</div>` : ''}</td>
                  <td class="py-3 px-3 text-right font-black text-sm">${formatBRL(n.valorTotal)}</td>
                  <td class="py-3 px-4 text-right whitespace-nowrap">
                    <button type="button" onclick="abrirModal('ver_nota',{id:'${n.id}'})" class="px-2.5 py-1.5 rounded-lg bg-slate-100 font-bold">Abrir</button>
                    ${n.pago ? `<button type="button" onclick="desfazerPagamento('${n.id}')" class="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 font-bold">Desfazer</button>` : `<button type="button" onclick="abrirModal('pagar_nota',{id:'${n.id}'})" class="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-extrabold">💵 Paga</button>`}
                  </td>
                </tr>`;
              }).join('')}
            </tbody>
          </table></div>`}
      </div>
    </div>`;
}

// ---------------------------------------------------------------- HISTÓRICO DE PREÇOS
const LIMITE_ALTA_PRECO = 10; // % de aumento que acende o alerta

function historicoPrecos(matId) {
  return STATE.transacoes
    .filter(t => t.tipo === 'entrada' && t.materialId === matId && Number(t.custoUnit) > 0)
    .map(t => ({ data: t.dataIso, preco: Number(t.custoUnit), fornecedor: t.responsavel, qtd: t.qtd, origem: t.origem }))
    .sort((a, b) => String(b.data).localeCompare(String(a.data)));
}

function resumoPrecos(m) {
  const h = historicoPrecos(m.id);
  const ultimo = h[0] ? h[0].preco : Number(m.custoUnit) || 0;
  const anterior = h[1] ? h[1].preco : Number(m.custoAnterior) || 0;
  const pct = anterior > 0 ? ((ultimo - anterior) / anterior) * 100 : 0;
  const menor = h.length ? h.reduce((a, b) => (b.preco < a.preco ? b : a)) : null;
  return { h, ultimo, anterior, pct, menor };
}

function alternarHistPreco(id) {
  STATE.precoAberto = STATE.precoAberto === id ? '' : id;
  renderApp();
}

function renderTabFinVariacao() {
  const q = STATE.precoBusca || '';
  const so = STATE.precoSoAlta;
  let lista = STATE.materiais.filter(m => casaBusca(q, m.nome, m.codigo, m.codigoBarras, m.grupo)).map(m => ({ m, r: resumoPrecos(m) }));
  const altas = STATE.materiais.map(m => resumoPrecos(m)).filter(r => r.pct > LIMITE_ALTA_PRECO).length;
  if (so) lista = lista.filter(x => x.r.pct > LIMITE_ALTA_PRECO);
  lista.sort((a, b) => b.r.pct - a.r.pct);
  return `
    <div class="card-panel p-5 space-y-4 text-xs">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-base font-extrabold text-slate-900">📈 Histórico de preços</h2>
          <p class="text-slate-500">Todos os preços já pagos em cada material (pelas entradas e notas). Clique no material para ver o histórico.</p>
        </div>
        <button type="button" onclick="STATE.precoSoAlta=!STATE.precoSoAlta;renderApp()" class="px-3.5 py-2 rounded-xl font-extrabold ${so ? 'bg-rose-600 text-white' : 'bg-rose-50 border border-rose-200 text-rose-700'}">▲ Subiu mais de ${LIMITE_ALTA_PRECO}% (${altas})</button>
      </div>
      <input type="text" value="${escapeHtml(q)}" oninput="STATE.precoBusca=this.value;renderAppDebounce()" aria-label="Pesquisar material" placeholder="🔎 Pesquisar material..." class="w-full rounded-xl border-2 border-slate-300 focus:border-[#8b0a31] outline-none px-3 py-2 font-bold" />
      <div class="overflow-x-auto border border-slate-200 rounded-xl">
        <table class="w-full text-left">
          <thead><tr class="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500"><th class="py-2.5 px-4">Material</th><th class="py-2.5 px-3 text-right">Anterior</th><th class="py-2.5 px-3 text-right">Último</th><th class="py-2.5 px-3 text-right">Variação</th><th class="py-2.5 px-3">Menor já pago</th><th class="py-2.5 px-3 text-center">Compras</th></tr></thead>
          <tbody class="divide-y divide-slate-100">
            ${lista.length === 0 ? '<tr><td colspan="6" class="p-8 text-center text-slate-500">Nada encontrado.</td></tr>' : lista.map(({ m, r }) => `
              <tr onclick="alternarHistPreco('${m.id}')" class="cursor-pointer hover:bg-slate-50 ${r.pct > LIMITE_ALTA_PRECO ? 'bg-rose-50/40' : ''}">
                <td class="py-2.5 px-4"><span class="text-slate-400 mr-1">${STATE.precoAberto === m.id ? '▾' : '▸'}</span><b class="text-slate-900">${escapeHtml(m.nome)}</b>${r.pct > LIMITE_ALTA_PRECO ? ' <span class="ml-1 px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[9px] font-black">ALERTA</span>' : ''}</td>
                <td class="py-2.5 px-3 text-right text-slate-500">${r.anterior ? formatBRL(r.anterior) : '-'}</td>
                <td class="py-2.5 px-3 text-right font-extrabold">${formatBRL(r.ultimo)}</td>
                <td class="py-2.5 px-3 text-right"><span class="px-2 py-0.5 rounded-full font-black ${r.pct > 0 ? 'bg-rose-100 text-rose-800' : r.pct < 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}">${r.pct > 0 ? '▲ +' : r.pct < 0 ? '▼ ' : ''}${r.pct.toFixed(1)}%</span></td>
                <td class="py-2.5 px-3">${r.menor ? `<b>${formatBRL(r.menor.preco)}</b> <span class="text-slate-500">· ${escapeHtml(r.menor.fornecedor || '')}</span>` : '-'}</td>
                <td class="py-2.5 px-3 text-center font-bold">${r.h.length}</td>
              </tr>
              ${STATE.precoAberto === m.id ? `<tr><td colspan="6" class="px-4 pb-4 pt-1 bg-slate-50">
                ${r.h.length === 0 ? '<div class="p-3 text-slate-500">Nenhuma compra registrada com preço ainda.</div>' : `
                  <div class="space-y-1.5">${r.h.map((x, i) => {
                    const ant = r.h[i + 1];
                    const v = ant ? ((x.preco - ant.preco) / ant.preco) * 100 : 0;
                    const maxP = Math.max(...r.h.map(y => y.preco));
                    return `<div class="flex items-center gap-3">
                      <span class="w-20 text-slate-500">${finIsoBR(x.data)}</span>
                      <span class="w-48 truncate font-bold text-slate-800" title="${escapeHtml(x.fornecedor || '')}">${escapeHtml(x.fornecedor || '-')}</span>
                      <div class="flex-1 h-2 rounded-full bg-slate-200 overflow-hidden"><div class="h-full rounded-[4px] bg-[#8b0a31]" style="width:${(x.preco / maxP) * 100}%"></div></div>
                      <span class="w-20 text-right font-black">${formatBRL(x.preco)}</span>
                      <span class="w-16 text-right text-[10px] font-bold ${v > 0 ? 'text-rose-600' : v < 0 ? 'text-emerald-700' : 'text-slate-400'}">${ant ? (v > 0 ? '+' : '') + v.toFixed(0) + '%' : ''}</span>
                      <span class="w-24 text-[10px] text-slate-500 truncate">${x.qtd} un · ${escapeHtml(x.origem || '')}</span>
                    </div>`;
                  }).join('')}</div>`}
              </td></tr>` : ''}
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>`;
}

// ---------------------------------------------------------------- FORNECEDORES
function resumoFornecedor(f) {
  const notas = STATE.notasLancadas.filter(n => mesmoFornecedor(n.fornecedor, f.nome));
  const cots = STATE.cotacoes.filter(c => c.status === 'aprovada' && ganhadoresCotacao(c).some(g => mesmoFornecedor(g, f.nome)));
  const participou = STATE.cotacoes.filter(c => (c.fornecedores || []).some(g => mesmoFornecedor(g, f.nome))).length;
  const total = notas.reduce((a, n) => a + (Number(n.valorTotal) || 0), 0);
  const ultima = notas.map(finDataNota).sort().pop() || '';
  return { notas, cots, participou, total, ultima };
}

function renderTabFinFornecedores() {
  const q = STATE.fornBusca || '';
  const lista = STATE.fornecedores.filter(f => casaBusca(q, f.nome, f.cnpj, f.produtos, f.contato, f.email, f.vendedor));
  return `
    <div class="card-panel p-5 space-y-4 text-xs">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-base font-extrabold text-slate-900">🏢 Fornecedores (${STATE.fornecedores.length})</h2>
        <button type="button" onclick="abrirModal('fornecedor',{})" class="px-4 py-2 rounded-xl bg-[#8b0a31] text-white font-extrabold">+ Novo fornecedor</button>
      </div>
      <input type="text" value="${escapeHtml(q)}" oninput="STATE.fornBusca=this.value;renderAppDebounce()" aria-label="Pesquisar fornecedor" placeholder="🔎 Pesquisar por nome, CNPJ ou o que vende..." class="w-full rounded-xl border-2 border-slate-300 focus:border-[#8b0a31] outline-none px-3 py-2 font-bold" />
      <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        ${lista.length === 0 ? '<div class="p-8 text-center text-slate-500 md:col-span-2 xl:col-span-3">Nenhum fornecedor encontrado.</div>' : lista.map(f => {
          const r = resumoFornecedor(f);
          return `<div class="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5 flex flex-col">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0"><div class="font-black text-sm text-slate-900">${escapeHtml(f.nome)}</div>${f.cnpj ? `<div class="text-slate-500 font-mono text-[11px]">CNPJ ${escapeHtml(f.cnpj)}</div>` : ''}</div>
              <div class="flex gap-1 shrink-0">
                <button type="button" onclick="abrirModal('fornecedor',{id:'${f.id}'})" title="Editar" aria-label="Editar" class="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200">✏️</button>
                <button type="button" onclick="excluirFornecedor('${f.id}')" title="Excluir" aria-label="Excluir" class="w-7 h-7 rounded-lg bg-rose-50 hover:bg-rose-100">🗑️</button>
              </div>
            </div>
            <div class="text-slate-600 space-y-0.5">
              ${f.telefone ? `<div>📞 ${escapeHtml(f.telefone)}</div>` : ''}
              ${f.email ? `<div>✉️ ${escapeHtml(f.email)}</div>` : ''}
              ${!f.telefone && !f.email && f.contato ? `<div>📞 ${escapeHtml(f.contato)}</div>` : ''}
              ${f.vendedor ? `<div>👤 ${escapeHtml(f.vendedor)}</div>` : ''}
              ${f.prazo ? `<div>🚚 Entrega: ${escapeHtml(f.prazo)}</div>` : ''}
              ${f.produtos ? `<div class="text-slate-500">📦 ${escapeHtml(f.produtos)}</div>` : ''}
            </div>
            <div class="mt-auto grid grid-cols-3 gap-1.5 text-center pt-2 border-t border-slate-100">
              <div><div class="font-black text-slate-900">${formatBRL(r.total)}</div><div class="text-[10px] text-slate-500">comprado</div></div>
              <div><div class="font-black text-slate-900">${r.notas.length}</div><div class="text-[10px] text-slate-500">notas</div></div>
              <div><div class="font-black text-slate-900">${r.cots.length}/${r.participou}</div><div class="text-[10px] text-slate-500">cotações ganhas</div></div>
            </div>
            <button type="button" onclick="abrirModal('historico_fornecedor',{id:'${f.id}'})" class="w-full py-1.5 rounded-lg bg-slate-50 border border-slate-200 font-extrabold text-[#8b0a31] hover:bg-rose-50">Ver histórico${r.ultima ? ` · última compra ${finIsoBR(r.ultima)}` : ''}</button>
          </div>`;
        }).join('')}
      </div>
    </div>`;
}

MODAIS['fornecedor'] = function () {
  const f = STATE.fornecedores.find(x => x.id === (STATE.modalDados || {}).id) || {};
  const campo = 'w-full rounded-xl border border-slate-300 px-3 py-2 font-bold';
  const v = k => escapeHtml(f[k] || '');
  return `
    <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-5 space-y-3 border border-slate-200 text-xs">
      <div class="flex items-center justify-between"><h3 class="text-base font-black text-slate-900">🏢 ${f.id ? 'Editar fornecedor' : 'Novo fornecedor'}</h3><button type="button" onclick="fecharModal()" aria-label="Fechar" class="text-slate-400 hover:text-slate-700 font-bold">✕</button></div>
      <div><label for="fo-nome" class="block font-bold mb-1">Nome / Razão social *</label><input id="fo-nome" type="text" value="${v('nome')}" class="${campo}" /></div>
      <div class="grid grid-cols-2 gap-2">
        <div><label for="fo-cnpj" class="block font-bold mb-1">CNPJ</label><input id="fo-cnpj" type="text" value="${v('cnpj')}" placeholder="00.000.000/0001-00" class="${campo} font-mono" /></div>
        <div><label for="fo-prazo" class="block font-bold mb-1">Prazo de entrega</label><input id="fo-prazo" type="text" value="${v('prazo')}" placeholder="Ex.: 5 dias úteis" class="${campo}" /></div>
        <div><label for="fo-tel" class="block font-bold mb-1">Telefone / WhatsApp</label><input id="fo-tel" type="text" value="${v('telefone')}" placeholder="(85) 0000-0000" class="${campo}" /></div>
        <div><label for="fo-email" class="block font-bold mb-1">E-mail</label><input id="fo-email" type="email" value="${v('email')}" placeholder="vendas@..." class="${campo}" /></div>
      </div>
      <div><label for="fo-vend" class="block font-bold mb-1">Vendedor / pessoa de contato</label><input id="fo-vend" type="text" value="${v('vendedor')}" class="${campo}" /></div>
      <div><label for="fo-prod" class="block font-bold mb-1">O que vende</label><input id="fo-prod" type="text" value="${v('produtos')}" placeholder="Ex.: luvas, anestésicos, materiais de laboratório" class="${campo}" /></div>
      ${f.contato && !f.telefone && !f.email ? `<div class="text-[11px] text-slate-500">Contato antigo: ${escapeHtml(f.contato)}</div>` : ''}
      <div><label for="fo-obs" class="block font-bold mb-1">Observações</label><textarea id="fo-obs" rows="2" class="${campo} font-semibold">${v('obs')}</textarea></div>
      <div class="flex justify-end gap-2 pt-1">
        <button type="button" onclick="fecharModal()" class="px-4 py-2 rounded-xl bg-slate-100 font-bold">Cancelar</button>
        <button type="button" onclick="salvarFornecedor('${f.id || ''}')" class="px-4 py-2 rounded-xl bg-[#8b0a31] text-white font-extrabold">Salvar</button>
      </div>
    </div>`;
};

function abrirModalNovoFornecedor() {
  abrirModal('fornecedor', {});
}

function salvarFornecedor(id) {
  const val = k => (document.getElementById(k).value || '').trim();
  const nome = val('fo-nome');
  if (!nome) { showToast('Informe o nome do fornecedor.', 'erro'); return; }
  const igual = STATE.fornecedores.find(f => f.id !== id && normalizarBusca(f.nome) === normalizarBusca(nome));
  if (igual) { showToast(`O fornecedor "${igual.nome}" já está cadastrado.`, 'erro'); return; }
  const dados = { nome, cnpj: val('fo-cnpj'), prazo: val('fo-prazo'), telefone: val('fo-tel'), email: val('fo-email'), vendedor: val('fo-vend'), produtos: val('fo-prod'), obs: val('fo-obs') };
  const f = STATE.fornecedores.find(x => x.id === id);
  if (f) {
    const nomeAntigo = f.nome;
    Object.assign(f, dados);
    // notas antigas acompanham o nome novo
    if (nomeAntigo !== nome) STATE.notasLancadas.forEach(n => { if (normalizarBusca(n.fornecedor) === normalizarBusca(nomeAntigo)) n.fornecedor = nome; });
  } else {
    STATE.fornecedores.unshift(Object.assign({ id: gerarId('forn-') }, dados));
  }
  fecharModal();
  renderApp();
  showToast(`Fornecedor "${nome}" ${f ? 'atualizado' : 'cadastrado'}!`);
}

function excluirFornecedor(id) {
  const f = STATE.fornecedores.find(x => x.id === id);
  if (!f) return;
  const r = resumoFornecedor(f);
  const msg = r.notas.length
    ? `Excluir "${f.nome}" do cadastro?\n\nAs ${r.notas.length} nota(s) dele continuam no histórico.`
    : `Excluir "${f.nome}" do cadastro?`;
  if (!confirm(msg)) return;
  STATE.fornecedores = STATE.fornecedores.filter(x => x.id !== id);
  renderApp();
  showToast(`"${f.nome}" excluído do cadastro.`, 'info');
}

MODAIS['historico_fornecedor'] = function () {
  const f = STATE.fornecedores.find(x => x.id === (STATE.modalDados || {}).id);
  if (!f) return '';
  const r = resumoFornecedor(f);
  return `
    <div class="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col border border-slate-200 text-xs overflow-hidden">
      <div class="px-5 py-4 bg-[#8b0a31] text-white flex items-center justify-between">
        <div><h3 class="text-base font-black">${escapeHtml(f.nome)}</h3><p class="text-rose-100 text-[11px]">Total comprado: <b>${formatBRL(r.total)}</b> em ${r.notas.length} nota(s) · ganhou ${r.cots.length} de ${r.participou} cotação(ões)</p></div>
        <button type="button" onclick="fecharModal()" aria-label="Fechar" class="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/30 font-black">✕</button>
      </div>
      <div class="p-5 space-y-4 overflow-y-auto">
        <div>
          <h4 class="font-black text-slate-900 mb-1.5">Notas fiscais</h4>
          ${r.notas.length === 0 ? '<div class="text-slate-500">Nenhuma nota lançada.</div>' : `<div class="divide-y divide-slate-100 border border-slate-200 rounded-xl">${r.notas.map(n => {
            const s = situacaoPagamento(n);
            return `<button type="button" onclick="abrirModal('ver_nota',{id:'${n.id}'})" class="w-full text-left px-3 py-2 flex justify-between gap-2 hover:bg-slate-50"><span><b class="font-mono">${escapeHtml(n.numero)}</b> · ${escapeHtml(n.dataEntrada || '')} <span class="ml-1 px-1.5 py-0.5 rounded-full text-[9px] font-extrabold ${s.cls}">${s.texto}</span></span><b>${formatBRL(n.valorTotal)}</b></button>`;
          }).join('')}</div>`}
        </div>
        <div>
          <h4 class="font-black text-slate-900 mb-1.5">Cotações que ganhou</h4>
          ${r.cots.length === 0 ? '<div class="text-slate-500">Nenhuma.</div>' : `<div class="divide-y divide-slate-100 border border-slate-200 rounded-xl">${r.cots.map(c => {
            const g = ganhadoresCotacao(c).find(x => mesmoFornecedor(x, f.nome));
            return `<div class="px-3 py-2 flex justify-between gap-2"><span><b class="font-mono">${escapeHtml(c.id)}</b> · ${escapeHtml(c.titulo)}</span><b>${formatBRL(valorCotacao(c, g))}</b></div>`;
          }).join('')}</div>`}
        </div>
      </div>
    </div>`;
};

// ---------------------------------------------------------------- TELAS DESTE MÓDULO
Object.assign(TELAS, {
  fin_visao: renderTabFinVisao,
  fin_cot_aprovadas: renderTabFinCotAprovadas,
  fin_notas: renderTabFinNotas,
  fin_contas: renderTabFinContas,
  fin_variacao: renderTabFinVariacao,
  fin_fornecedores: renderTabFinFornecedores
});
