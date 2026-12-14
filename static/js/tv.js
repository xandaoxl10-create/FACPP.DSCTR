/* =============================================================================
   TV.JS — painel para deixar na TV das clínicas (página /tv, só leitura)
   Atualiza sozinho: pergunta ao servidor a cada 3 segundos se algo mudou.
   ============================================================================= */
let _tvRelogio = null;
let _tvAtualizar = null;

function telaCheiaTv() {
  try {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen();
  } catch (e) {}
}

function iniciarTimersTv() {
  pararTimersTv();
  _tvRelogio = setInterval(atualizarRelogioTv, 1000);
  _tvAtualizar = setInterval(() => { if (STATE.tvModeOpen) renderTvMode(); }, 30000);
}

function pararTimersTv() {
  clearInterval(_tvRelogio);
  clearInterval(_tvAtualizar);
}

function atualizarRelogioTv() {
  const el = document.getElementById('tv-relogio');
  if (!el) return;
  const d = new Date();
  el.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const seg = document.getElementById('tv-segundos');
  if (seg) seg.textContent = String(d.getSeconds()).padStart(2, '0');
}

function nomeCurtoTv(nome) {
  const partes = String(nome || '').trim().split(/\s+/).filter(Boolean);
  const titulos = /^(prof|profa|dr|dra)\.?$/i;
  const titulo = partes.find(p => titulos.test(p) && /^prof/i.test(p));
  const nomes = partes.filter(p => !titulos.test(p));
  if (!nomes.length) return nome || '';
  const primeiro = nomes[0];
  const ultimo = nomes.length > 1 ? ` ${nomes[nomes.length - 1][0].toUpperCase()}.` : '';
  return `${titulo ? titulo.replace(/\.?$/, '.') + ' ' : ''}${primeiro}${ultimo}`;
}

function renderTvMode() {
  const root = document.getElementById('tv-root');
  if (!root) return;
  if (!STATE.tvModeOpen) {
    root.innerHTML = '';
    return;
  }

  const agora = new Date();
  const diasSemana = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  const meses = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const dataExtenso = `${diasSemana[agora.getDay()]}, ${agora.getDate()} de ${meses[agora.getMonth()]}`;
  const hh = String(agora.getHours()).padStart(2, '0'), mi = String(agora.getMinutes()).padStart(2, '0'), ss = String(agora.getSeconds()).padStart(2, '0');

  const equips = STATE.equipamentosClinicos;
  const disponiveis = equips.filter(e => e.status === 'disponivel').length;
  const emUso = STATE.emprestimosAtivos.map(e => ({ ...e, tempo: tempoDesdeTv(e.retirada) }))
    .sort((a, b) => (b.tempo.atrasado - a.tempo.atrasado) || (b.tempo.minutos - a.tempo.minutos));
  const atrasados = emUso.filter(e => e.tempo.atrasado).length;
  const pedidos = pedidosEsperando();
  const fila = STATE.solicitacoes;

  const tile = (valor, rotulo, cor) => `
    <div class="rounded-2xl bg-slate-900 border border-slate-800 px-6 py-4">
      <div class="text-5xl font-black leading-none ${cor}">${valor}</div>
      <div class="mt-2 text-base font-bold text-slate-400">${rotulo}</div>
    </div>`;

  const statusEquip = e => {
    if (e.status === 'disponivel') return `<span class="w-4 h-4 rounded-full bg-emerald-400 flex-shrink-0"></span><span class="font-black text-emerald-400">DISPONÍVEL</span>`;
    if (e.status === 'manutencao') return `<span class="w-4 h-4 rounded-full bg-amber-400 flex-shrink-0"></span><span class="font-black text-amber-400">MANUTENÇÃO</span>`;
    const emp = STATE.emprestimosAtivos.find(x => x.equipId === e.id || x.patrimonio === e.patrimonio);
    return `<span class="w-4 h-4 rounded-full bg-indigo-400 flex-shrink-0"></span><span class="font-black text-indigo-300">EM USO${emp && emp.box ? ' · ' + escapeHtml(emp.box) : ''}</span>`;
  };

  const MAX = 7;
  const mais = (lista) => lista.length > MAX ? `<div class="text-center text-slate-500 text-lg font-bold pt-1">+ ${lista.length - MAX} outros</div>` : '';

  root.innerHTML = `
    <div class="fixed inset-0 z-[80] bg-slate-950 text-white flex flex-col overflow-hidden select-none">
      <div class="h-2 bg-gradient-to-r from-[#530419] via-[#8b0a31] to-[#530419] flex-shrink-0"></div>

      <header class="flex items-center justify-between gap-6 px-10 pt-6 pb-4 flex-shrink-0">
        <div>
          <div class="text-sm font-black uppercase tracking-[0.25em] text-rose-300/80">Faculdade Paulo Picanço</div>
          <h1 class="text-4xl font-black mt-1">Central de Distribuição</h1>
        </div>
        <div class="text-right">
          <div class="font-black leading-none tabular-nums"><span id="tv-relogio" class="text-6xl">${hh}:${mi}</span><span id="tv-segundos" class="text-2xl text-slate-500 ml-1">${ss}</span></div>
          <div class="text-lg font-bold text-slate-400 mt-1 capitalize">${dataExtenso}</div>
        </div>
      </header>

      <section class="grid grid-cols-4 gap-5 px-10 flex-shrink-0">
        ${tile(`${disponiveis}<span class="text-2xl text-slate-500">/${equips.length}</span>`, 'Equipamentos disponíveis', 'text-emerald-400')}
        ${tile(emUso.length, 'Itens emprestados', 'text-indigo-300')}
        ${tile(pedidos.length + fila.length, 'Pedidos aguardando', 'text-amber-300')}
        ${tile(atrasados, 'Devoluções atrasadas', atrasados ? 'text-rose-400' : 'text-slate-500')}
      </section>

      <main class="grid grid-cols-3 gap-5 px-10 py-5 flex-1 min-h-0">
        <div class="rounded-2xl bg-slate-900 border border-slate-800 p-5 flex flex-col min-h-0">
          <h2 class="text-2xl font-black mb-4">🔌 Equipamentos agora</h2>
          <div class="space-y-2.5 overflow-hidden">
            ${equips.slice(0, MAX + 1).map(e => `
              <div class="p-3.5 rounded-xl bg-slate-800/70 border border-slate-700/60">
                <div class="text-xl font-extrabold leading-tight truncate">${escapeHtml(e.nome)}</div>
                <div class="mt-1.5 flex items-center gap-2 text-base">${statusEquip(e)}</div>
              </div>
            `).join('') || '<div class="text-slate-500 text-xl">Nenhum equipamento cadastrado.</div>'}
            ${equips.length > MAX + 1 ? `<div class="text-center text-slate-500 text-lg font-bold">+ ${equips.length - MAX - 1} outros</div>` : ''}
          </div>
        </div>

        <div class="rounded-2xl bg-slate-900 border border-slate-800 p-5 flex flex-col min-h-0">
          <h2 class="text-2xl font-black mb-4">↩ Aguardando devolução</h2>
          <div class="space-y-2.5 overflow-hidden">
            ${emUso.slice(0, MAX).map(e => `
              <div class="p-3.5 rounded-xl border ${e.tempo.atrasado ? 'bg-rose-950/60 border-rose-700' : 'bg-slate-800/70 border-slate-700/60'}">
                <div class="flex items-start justify-between gap-3">
                  <div class="min-w-0">
                    <div class="text-xl font-extrabold leading-tight truncate">${escapeHtml(e.equipamentoNome)}</div>
                    <div class="text-base text-slate-300 mt-1">${escapeHtml(nomeCurtoTv(e.aluno))}${e.box ? ' · ' + escapeHtml(e.box) : ''}</div>
                  </div>
                  <span class="text-base font-black whitespace-nowrap ${e.tempo.atrasado ? 'text-rose-300' : 'text-slate-400'}">${e.tempo.atrasado ? '⚠️ ' : ''}${escapeHtml(e.tempo.texto)}</span>
                </div>
              </div>
            `).join('') || '<div class="text-slate-500 text-xl">Tudo devolvido. 👏</div>'}
            ${mais(emUso)}
          </div>
        </div>

        <div class="rounded-2xl bg-slate-900 border border-slate-800 p-5 flex flex-col min-h-0">
          <h2 class="text-2xl font-black mb-4">📋 Pedidos</h2>
          <div class="space-y-2.5 overflow-hidden">
            ${fila.slice(0, 3).map(s => `
              <div class="p-3.5 rounded-xl bg-amber-400/10 border border-amber-400/40 flex items-center gap-3">
                <span class="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-mono font-black text-xl">${escapeHtml(s.senha)}</span>
                <div class="min-w-0">
                  <div class="text-xl font-extrabold truncate">${escapeHtml(nomeCurtoTv(s.solicitante))}</div>
                  <div class="text-base text-amber-200/80">Em separação · ${escapeHtml(s.box)}</div>
                </div>
              </div>
            `).join('')}
            ${pedidos.slice(0, Math.max(0, MAX - Math.min(3, fila.length))).map(p => {
              const d = diasEntre(DATA_HOJE_ISO, p.precisaData);
              const quando = d < 0 ? `<span class="text-rose-300">atrasado</span>` : d === 0 ? `hoje${p.precisaHora ? ' ' + escapeHtml(p.precisaHora) : ''}` : d === 1 ? 'amanhã' : `em ${d} dias`;
              return `
                <div class="p-3.5 rounded-xl bg-slate-800/70 border border-slate-700/60">
                  <div class="flex items-start justify-between gap-3">
                    <div class="min-w-0">
                      <div class="text-xl font-extrabold leading-tight truncate">${escapeHtml(p.itemNome)}</div>
                      <div class="text-base text-slate-300 mt-1">${escapeHtml(nomeCurtoTv(p.solicitante))}</div>
                    </div>
                    <span class="text-base font-black whitespace-nowrap text-amber-300">${quando}</span>
                  </div>
                </div>`;
            }).join('')}
            ${!fila.length && !pedidos.length ? '<div class="text-slate-500 text-xl">Nenhum pedido aguardando.</div>' : ''}
            ${(pedidos.length + Math.min(3, fila.length)) > MAX ? `<div class="text-center text-slate-500 text-lg font-bold">+ mais pedidos no balcão</div>` : ''}
          </div>
        </div>
      </main>

      <footer class="flex items-center justify-between gap-4 px-10 py-3 bg-slate-900 border-t border-slate-800 flex-shrink-0">
        <div class="text-lg font-bold text-slate-300">🦷 Terminou o atendimento? <span class="text-white">Devolva o equipamento no balcão</span> para liberar para o próximo colega.</div>
        <div class="flex items-center gap-3">
          <span class="text-sm text-slate-500">Atualizado às ${hh}:${mi}</span>
          <button type="button" onclick="telaCheiaTv()" class="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-xs font-bold text-slate-400">⛶ Tela cheia</button>
          ${FPP.usuario.papel !== 'tv' ? `<a href="/central?aba=central_painel" class="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-xs font-bold text-slate-400">✕ Voltar ao sistema</a>` : ''}
        </div>
      </footer>
    </div>
  `;
}

// Mudou algo no balcão? redesenha a TV na hora
function aoReceberNovidades() {
  renderTvMode();
}

async function initTv() {
  document.title = 'TV · Central de Distribuição';
  STATE.tvModeOpen = true;
  const root = document.getElementById('tv-root');
  try {
    await carregarDadosServidor();
  } catch (e) {
    if (root) root.innerHTML = `<div class="fixed inset-0 bg-slate-950 text-white flex items-center justify-center text-2xl font-black">Sem conexão com o servidor — tentando de novo...</div>`;
    setTimeout(() => location.reload(), 10000);
    return;
  }
  renderTvMode();
  iniciarTimersTv();
  iniciarBuscaPeriodica(3000);
}
