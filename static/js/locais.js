/* =============================================================================
   LOCAIS.JS — Locais de armazenamento em árvore
   Ex.: SALA DA DISTRIBUIÇÃO › Prateleira 05. Cada local pode ter sublocais.
   O material guarda o caminho completo (prateleira) e o id do local (localId).
   ============================================================================= */

const ICONE_CADEADO = `<svg aria-hidden="true" class="w-3.5 h-3.5 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`;
const ICONE_ARMARIO = `<svg aria-hidden="true" class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M12 3v18M9.5 11v2M14.5 11v2"/></svg>`;
const ICONE_LOCAL = `<svg aria-hidden="true" class="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.6"/></svg>`;

function filhosDoLocal(paiId) {
  return STATE.locais
    .filter(l => (l.paiId || '') === (paiId || ''))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true, sensitivity: 'base' }));
}

function caminhoLocal(id) {
  const partes = [];
  let l = STATE.locais.find(x => x.id === id);
  let guarda = 0;
  while (l && guarda++ < 20) {
    partes.unshift(l.nome);
    l = l.paiId ? STATE.locais.find(x => x.id === l.paiId) : null;
  }
  return partes.join(' › ');
}

function idsDoRamo(id) {
  const ids = [id];
  filhosDoLocal(id).forEach(f => ids.push(...idsDoRamo(f.id)));
  return ids;
}

function materiaisNoLocal(id, comSublocais) {
  const ids = comSublocais ? idsDoRamo(id) : [id];
  return STATE.materiais.filter(m => m.localId && ids.includes(m.localId));
}

function todosCaminhosLocais() {
  return STATE.locais.map(l => ({ id: l.id, caminho: caminhoLocal(l.id) }))
    .sort((a, b) => a.caminho.localeCompare(b.caminho, 'pt-BR', { numeric: true, sensitivity: 'base' }));
}

// Campo "Prateleira / Local" do material: acha o local pelo caminho digitado
function localPorCaminho(texto) {
  const alvo = normalizarBusca(texto);
  const achado = todosCaminhosLocais().find(c => normalizarBusca(c.caminho) === alvo);
  return achado ? achado.id : '';
}

function opcoesDatalistLocais() {
  return todosCaminhosLocais().map(c => `<option value="${escapeHtml(c.caminho)}"></option>`).join('');
}

// Renomear ou mover um local muda o caminho escrito nos materiais dele e dos sublocais
function atualizarCaminhoMateriais(id) {
  const ids = idsDoRamo(id);
  STATE.materiais.forEach(m => {
    if (m.localId && ids.includes(m.localId)) m.prateleira = caminhoLocal(m.localId);
  });
}

function alternarLocal(id) {
  STATE.locaisAbertos = STATE.locaisAbertos || {};
  STATE.locaisAbertos[id] = !STATE.locaisAbertos[id];
  renderApp();
}

function filtrarLocais(val) {
  STATE.locaisBusca = val;
  const box = document.getElementById('locais-arvore');
  if (box) box.innerHTML = renderArvoreLocais();
}

// ---- Senha do armário: guardada só no servidor; aparece escondida até alguém clicar em "Ver"
async function verSenhaLocal(id) {
  try {
    const r = await _api('/api/locais/' + encodeURIComponent(id) + '/senha');
    STATE.senhasVistas = { ...(STATE.senhasVistas || {}), [id]: r.senha };
    renderApp();
    // esconde sozinha depois de 30 segundos
    setTimeout(() => {
      if (STATE.senhasVistas && STATE.senhasVistas[id] === r.senha) {
        delete STATE.senhasVistas[id];
        if (STATE.tabAtiva === 'est_locais' && !STATE.modalAberto) renderApp();
      }
    }, 30000);
  } catch (e) { showToast(e.message, 'erro'); }
}

function esconderSenhaLocal(id) {
  if (STATE.senhasVistas) delete STATE.senhasVistas[id];
  renderApp();
}

function copiarSenhaLocal(id) {
  const s = STATE.senhasVistas && STATE.senhasVistas[id];
  if (s) copiarParaAreaTransferencia(s, 'Senha copiada!');
}

function pilulaSenha(l) {
  if (!l.temSenha) return '';
  const vista = STATE.senhasVistas && STATE.senhasVistas[l.id];
  if (vista) {
    return `
      <span class="inline-flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-lg bg-amber-50 border border-amber-300 text-amber-900">
        ${ICONE_CADEADO}<span class="font-mono font-black text-[13px] tracking-wider">${escapeHtml(vista)}</span>
        <button type="button" onclick="copiarSenhaLocal('${l.id}')" class="px-2 py-0.5 rounded-md bg-white border border-amber-200 hover:bg-amber-100 text-[10px] font-extrabold">Copiar</button>
        <button type="button" onclick="esconderSenhaLocal('${l.id}')" class="px-2 py-0.5 rounded-md hover:bg-amber-100 text-[10px] font-extrabold">Esconder</button>
      </span>`;
  }
  return `
    <button type="button" onclick="verSenhaLocal('${l.id}')" title="Ver a senha deste armário" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-[#8b0a31] text-white transition">
      ${ICONE_CADEADO}<span class="font-mono tracking-widest text-[11px]">••••</span><span class="text-[10px] font-extrabold">Ver senha</span>
    </button>`;
}

function botoesLocal(l) {
  const bt = 'w-8 h-8 rounded-lg flex items-center justify-center border border-transparent hover:border-slate-300 hover:bg-white text-slate-500 hover:text-slate-900 transition';
  return `
    <span class="flex items-center gap-0.5">
      <button type="button" onclick="abrirModalLocal('', '${l.id}')" title="Criar um local dentro de ${escapeHtml(l.nome)}" aria-label="Criar dentro" class="${bt} font-black text-base">+</button>
      <button type="button" onclick="abrirModalLocal('${l.id}')" title="Editar" aria-label="Editar ${escapeHtml(l.nome)}" class="${bt}"><svg aria-hidden="true" class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>
      <button type="button" onclick="excluirLocal('${l.id}')" title="Excluir" aria-label="Excluir ${escapeHtml(l.nome)}" class="${bt} hover:text-rose-700"><svg aria-hidden="true" class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg></button>
    </span>`;
}

function renderArvoreLocais() {
  const q = (STATE.locaisBusca || '').trim();
  const abertos = STATE.locaisAbertos || {};
  let visiveis = null;
  if (q) {
    // mostra quem combina + o caminho até ele
    visiveis = new Set();
    STATE.locais.forEach(l => {
      if (casaBusca(q, l.nome, l.descricao)) {
        let x = l, guarda = 0;
        while (x && guarda++ < 20) { visiveis.add(x.id); x = x.paiId ? STATE.locais.find(y => y.id === x.paiId) : null; }
      }
    });
    if (!visiveis.size) return '<div class="py-10 text-center text-slate-500">Nenhum local com essa busca.</div>';
  }
  const resumo = l => {
    const filhos = filhosDoLocal(l.id).length;
    const mats = materiaisNoLocal(l.id, true).length;
    return [filhos ? `${filhos} dentro` : '', mats ? `${mats} material${mats > 1 ? 'is' : ''}` : ''].filter(Boolean).join(' · ');
  };
  // locais de dentro: linhas com uma linha-guia à esquerda
  const linha = (l, nivel) => {
    if (visiveis && !visiveis.has(l.id)) return '';
    const filhos = filhosDoLocal(l.id);
    const aberto = q ? true : !!abertos[l.id];
    const r = resumo(l);
    return `
      <div class="flex flex-wrap items-center gap-2 py-1.5 pr-1 rounded-lg hover:bg-slate-50" style="padding-left:${(nivel - 1) * 22}px">
        ${filhos.length
          ? `<button type="button" onclick="alternarLocal('${l.id}')" aria-label="${aberto ? 'Fechar' : 'Abrir'} ${escapeHtml(l.nome)}" class="w-6 h-6 rounded-md hover:bg-slate-200 text-slate-500 font-black flex items-center justify-center">${aberto ? '▾' : '›'}</button>`
          : '<span class="w-6 flex justify-center"><span class="w-1.5 h-1.5 rounded-full bg-slate-300"></span></span>'}
        <div class="min-w-0 flex-1">
          <span class="font-bold text-slate-800 text-[13px]">${escapeHtml(l.nome)}</span>
          ${l.descricao ? `<span class="ml-1.5 text-[11px] text-slate-400">${escapeHtml(l.descricao)}</span>` : ''}
          ${r ? `<span class="ml-1.5 text-[10px] font-bold text-slate-400">· ${r}</span>` : ''}
        </div>
        ${pilulaSenha(l)}
        ${botoesLocal(l)}
      </div>
      ${aberto && filhos.length ? `<div class="ml-3 pl-3 border-l-2 border-slate-100">${filhos.map(f => linha(f, nivel + 1)).join('')}</div>` : ''}`;
  };
  // locais principais: um cartão cada
  const cartao = l => {
    if (visiveis && !visiveis.has(l.id)) return '';
    const filhos = filhosDoLocal(l.id);
    const aberto = q ? true : !!abertos[l.id];
    const r = resumo(l);
    return `
      <div class="rounded-2xl border ${aberto && filhos.length ? 'border-slate-300 shadow-sm' : 'border-slate-200'} bg-white overflow-hidden">
        <div class="flex flex-wrap items-center gap-3 px-4 py-3">
          <button type="button" ${filhos.length ? `onclick="alternarLocal('${l.id}')"` : 'disabled'} class="flex items-center gap-3 min-w-0 flex-1 text-left ${filhos.length ? '' : 'cursor-default'}">
            <span class="w-10 h-10 rounded-xl ${l.temSenha ? 'bg-[#8b0a31] text-white' : 'bg-rose-50 text-[#8b0a31]'} flex items-center justify-center flex-shrink-0">${ICONE_ARMARIO}</span>
            <span class="min-w-0">
              <span class="block font-black text-slate-900 text-sm truncate">${escapeHtml(l.nome)}</span>
              <span class="block text-[11px] text-slate-500 truncate">${[escapeHtml(l.descricao || ''), r].filter(Boolean).join(' · ') || 'Vazio'}</span>
            </span>
            ${filhos.length ? `<span class="ml-1 text-slate-400 font-black">${aberto ? '▾' : '›'}</span>` : ''}
          </button>
          ${pilulaSenha(l)}
          ${botoesLocal(l)}
        </div>
        ${aberto && filhos.length ? `<div class="px-4 pb-3 pt-1 border-t border-slate-100 bg-slate-50/40">${filhos.map(f => linha(f, 1)).join('')}</div>` : ''}
      </div>`;
  };
  return filhosDoLocal('').map(cartao).join('');
}

function renderTabLocais() {
  const semLocal = [...new Set(STATE.materiais.filter(m => !m.localId && (m.prateleira || '').trim()).map(m => m.prateleira.trim()))];
  const comSenha = STATE.locais.filter(l => l.temSenha).length;
  const guardados = STATE.materiais.filter(m => m.localId).length;
  return `
    <div class="space-y-4 text-xs">
      <div class="card-panel overflow-hidden">
        <div class="p-5 bg-gradient-to-r from-[#530419] via-[#6d0826] to-[#8b0a31] text-white flex flex-wrap items-end justify-between gap-4">
          <div>
            <div class="text-[10px] uppercase tracking-[0.2em] font-bold text-rose-200/80">Almoxarifado</div>
            <h2 class="text-xl font-black mt-0.5">Locais &amp; Armários</h2>
            <p class="text-rose-100/80 mt-0.5">Onde cada material fica guardado — e a senha de cada armário.</p>
          </div>
          <div class="flex gap-2">
            <div class="px-3.5 py-2 rounded-xl bg-white/10 text-center"><div class="text-xl font-black leading-none">${STATE.locais.length}</div><div class="text-[10px] text-rose-100/80 font-bold mt-1">locais</div></div>
            <div class="px-3.5 py-2 rounded-xl bg-white/10 text-center"><div class="text-xl font-black leading-none">${comSenha}</div><div class="text-[10px] text-rose-100/80 font-bold mt-1">com senha</div></div>
            <div class="px-3.5 py-2 rounded-xl bg-white/10 text-center"><div class="text-xl font-black leading-none">${guardados}</div><div class="text-[10px] text-rose-100/80 font-bold mt-1">materiais</div></div>
          </div>
        </div>
        <div class="px-4 py-3 flex flex-wrap items-center gap-2 bg-white">
          <input type="text" value="${escapeHtml(STATE.locaisBusca || '')}" oninput="filtrarLocais(this.value)" placeholder="🔎 Buscar armário, sala ou prateleira..." class="flex-1 min-w-[220px] rounded-xl border border-slate-300 px-3.5 py-2 font-semibold" />
          <button type="button" onclick="abrirModalLocal('', '')" class="px-4 py-2 rounded-xl bg-[#8b0a31] hover:bg-[#6d0826] text-white font-extrabold">+ Novo local</button>
        </div>
      </div>

      <div id="locais-arvore" class="space-y-2.5">
        ${STATE.locais.length ? renderArvoreLocais() : `
          <div class="card-panel py-12 text-center space-y-3">
            <div class="w-14 h-14 mx-auto rounded-2xl bg-rose-50 text-[#8b0a31] flex items-center justify-center">${ICONE_ARMARIO}</div>
            <div class="text-sm font-extrabold text-slate-800">Nenhum local cadastrado ainda</div>
            <div class="text-slate-500">Comece pela sala ou pelo armário. Depois crie as prateleiras dentro.</div>
            <div class="flex flex-wrap justify-center gap-2 pt-1">
              <button type="button" onclick="abrirModalLocal('', '')" class="px-4 py-2 rounded-xl bg-[#8b0a31] text-white font-extrabold">+ Criar o primeiro local</button>
              ${semLocal.length ? `<button type="button" onclick="importarLocaisDosMateriais()" class="px-4 py-2 rounded-xl bg-white border border-slate-300 font-extrabold">Usar as ${semLocal.length} prateleiras que já estão nos materiais</button>` : ''}
            </div>
          </div>`}
      </div>
      ${STATE.locais.length && semLocal.length ? `
        <div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex flex-wrap items-center justify-between gap-2">
          <span>${semLocal.length} prateleira(s) escrita(s) nos materiais ainda não estão aqui (ex.: <strong>${escapeHtml(semLocal[0])}</strong>).</span>
          <button type="button" onclick="importarLocaisDosMateriais()" class="px-3 py-1.5 rounded-lg bg-white border border-amber-300 font-extrabold">Adicionar</button>
        </div>` : ''}
    </div>
  `;
}

// Cria locais a partir do que já está escrito em "Prateleira / Local" dos materiais
function importarLocaisDosMateriais() {
  let criados = 0;
  STATE.materiais.forEach(m => {
    if (m.localId || !(m.prateleira || '').trim()) return;
    let id = localPorCaminho(m.prateleira);
    if (!id) {
      id = gerarId('loc-');
      STATE.locais.push({ id, nome: m.prateleira.trim(), descricao: '', paiId: '' });
      criados++;
    }
    m.localId = id;
  });
  renderApp();
  showToast(criados ? `${criados} local(is) criado(s) a partir dos materiais.` : 'Materiais ligados aos locais.');
}

async function abrirModalLocal(id, paiId) {
  const l = id ? STATE.locais.find(x => x.id === id) : null;
  let senha = '';
  if (l && l.temSenha) {
    try { senha = (await _api('/api/locais/' + encodeURIComponent(l.id) + '/senha')).senha || ''; }
    catch (e) { showToast('Não consegui buscar a senha atual: ' + e.message, 'erro'); }
  }
  STATE.localModo = 'um';
  abrirModal('local', { id: l ? l.id : '', nome: l ? l.nome : '', descricao: l ? l.descricao || '' : '', paiId: l ? l.paiId || '' : (paiId || ''), senha, senhaOriginal: senha });
  setTimeout(() => { const i = document.getElementById('loc-nome'); if (i) i.focus(); }, 30);
}

function nomesSequencia() {
  const base = (document.getElementById('loc-base').value || '').trim().replace(/\s+/g, ' ');
  const de = Math.floor(Number(document.getElementById('loc-de').value));
  const ate = Math.floor(Number(document.getElementById('loc-ate').value));
  if (!base || !(de >= 0) || !(ate >= de) || ate - de > 199) return { base, nomes: [] };
  const casas = Math.max(2, String(ate).length);
  const nomes = [];
  for (let n = de; n <= ate; n++) nomes.push(`${base} ${String(n).padStart(casas, '0')}`);
  return { base, nomes };
}

function atualizarPreviaSequencia() {
  const { nomes } = nomesSequencia();
  const el = document.getElementById('loc-previa');
  if (el) el.textContent = nomes.length
    ? `Vai criar ${nomes.length}: ${nomes.slice(0, 3).join(', ')}${nomes.length > 3 ? ' … ' + nomes[nomes.length - 1] : ''}`
    : 'Preencha o nome e os números (até 200 de uma vez).';
}

async function gravarSenhaLocal(id, senha) {
  const r = await _api('/api/locais/' + encodeURIComponent(id) + '/senha', { method: 'POST', body: { senha } });
  const l = STATE.locais.find(x => x.id === id);
  if (l) l.temSenha = !!r.temSenha;
  if (STATE.senhasVistas) delete STATE.senhasVistas[id];
}

async function salvarLocal() {
  const d = STATE.modalDados || {};
  const paiId = document.getElementById('loc-pai').value || '';
  const irmaos = filhosDoLocal(paiId).filter(x => x.id !== d.id);
  const existe = nome => irmaos.some(x => normalizarBusca(x.nome) === normalizarBusca(nome));

  if (!d.id && STATE.localModo === 'varios') {
    const { nomes } = nomesSequencia();
    if (!nomes.length) { showToast('Preencha o nome e os números de início e fim.', 'erro'); return; }
    const novos = nomes.filter(n => !existe(n));
    novos.forEach(nome => STATE.locais.push({ id: gerarId('loc-'), nome, descricao: '', paiId }));
    if (paiId) STATE.locaisAbertos = { ...(STATE.locaisAbertos || {}), [paiId]: true };
    fecharModal();
    renderApp();
    showToast(`${novos.length} local(is) criado(s)${nomes.length - novos.length ? ` (${nomes.length - novos.length} já existiam)` : ''}.`);
    return;
  }

  const nome = (document.getElementById('loc-nome').value || '').trim().replace(/\s+/g, ' ');
  const descricao = (document.getElementById('loc-desc').value || '').trim();
  const senhaEl = document.getElementById('loc-senha');
  const senha = ((senhaEl && senhaEl.value) || '').trim();
  if (!nome) { showToast('Digite o nome do local.', 'erro'); return; }
  if (existe(nome)) { showToast(`Já existe "${nome}" neste mesmo lugar.`, 'erro'); return; }
  let id = d.id;
  if (id) {
    if (paiId && idsDoRamo(id).includes(paiId)) { showToast('Um local não pode ficar dentro dele mesmo.', 'erro'); return; }
    const l = STATE.locais.find(x => x.id === id);
    if (!l) return;
    Object.assign(l, { nome, descricao, paiId });
    atualizarCaminhoMateriais(l.id);
  } else {
    id = gerarId('loc-');
    STATE.locais.push({ id, nome, descricao, paiId });
  }
  if (senha !== (d.senhaOriginal || '')) {
    try { await gravarSenhaLocal(id, senha); }
    catch (e) { showToast('O local foi salvo, mas a senha não: ' + e.message, 'erro'); }
  }
  if (paiId) STATE.locaisAbertos = { ...(STATE.locaisAbertos || {}), [paiId]: true };
  fecharModal();
  renderApp();
  showToast(d.id ? 'Local atualizado!' : `Local "${nome}" criado!`);
}

async function excluirLocal(id) {
  const l = STATE.locais.find(x => x.id === id);
  if (!l) return;
  if (filhosDoLocal(id).length) { showToast(`"${l.nome}" tem locais dentro. Exclua ou mova esses antes.`, 'erro'); return; }
  const mats = materiaisNoLocal(id, false);
  if (mats.length) { showToast(`Não dá para excluir: ${mats.length} material(is) estão em "${l.nome}".`, 'erro'); return; }
  if (l.temSenha) { try { await gravarSenhaLocal(id, ''); } catch (e) { /* a senha órfã não aparece em lugar nenhum */ } }
  STATE.locais = STATE.locais.filter(x => x.id !== id);
  renderApp();
  showToast('Local excluído.');
}

MODAIS['local'] = function () {
  const d = Object.assign({ id: '', nome: '', descricao: '', paiId: '', senha: '' }, STATE.modalDados || {});
  const editando = !!d.id;
  const varios = !editando && STATE.localModo === 'varios';
  const proibidos = editando ? idsDoRamo(d.id) : [];
  const opcoesPai = todosCaminhosLocais().filter(c => !proibidos.includes(c.id))
    .map(c => `<option value="${c.id}" ${c.id === d.paiId ? 'selected' : ''}>${escapeHtml(c.caminho)}</option>`).join('');
  const campo = 'w-full rounded-xl border border-slate-300 px-3 py-2.5 font-bold';
  const aba = (modo, rot) => `<button type="button" onclick="STATE.localModo='${modo}';renderModal();setTimeout(()=>{const i=document.getElementById('${modo === 'varios' ? 'loc-base' : 'loc-nome'}');if(i)i.focus()},30)" class="px-3.5 py-1.5 rounded-lg font-extrabold ${STATE.localModo === modo ? 'bg-white text-[#8b0a31] shadow' : 'text-rose-100 hover:text-white'}">${rot}</button>`;
  return `
    <div class="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200 text-xs">
      <div class="px-5 py-4 bg-[#530419] text-white flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="text-[10px] uppercase tracking-[0.18em] font-bold text-rose-200/80">Locais &amp; Armários</div>
          <h3 class="text-base font-black">${editando ? 'Editar local' : 'Novo local'}</h3>
        </div>
        <div class="flex items-center gap-2">
          ${editando ? '' : `<div class="flex rounded-xl bg-white/10 p-1">${aba('um', 'Um')}${aba('varios', 'Vários em sequência')}</div>`}
          <button type="button" onclick="fecharModal()" aria-label="Fechar" class="w-8 h-8 rounded-lg bg-white/15 hover:bg-white/30 font-black">✕</button>
        </div>
      </div>
      <div class="p-5 space-y-3">
        ${varios ? `
          <div class="grid grid-cols-4 gap-2">
            <div class="col-span-2"><label for="loc-base" class="block font-bold mb-1">Nome</label><input id="loc-base" type="text" value="Prateleira" oninput="atualizarPreviaSequencia()" class="${campo}" /></div>
            <div><label for="loc-de" class="block font-bold mb-1">De</label><input id="loc-de" type="number" min="0" value="1" oninput="atualizarPreviaSequencia()" class="${campo}" /></div>
            <div><label for="loc-ate" class="block font-bold mb-1">Até</label><input id="loc-ate" type="number" min="0" value="10" oninput="atualizarPreviaSequencia()" class="${campo}" /></div>
          </div>
          <div id="loc-previa" class="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-600">Vai criar 10: Prateleira 01, Prateleira 02, Prateleira 03 … Prateleira 10</div>
        ` : `
          <div><label for="loc-nome" class="block font-bold mb-1">Nome *</label><input id="loc-nome" type="text" value="${escapeHtml(d.nome)}" placeholder="Ex.: ARM 18" onkeydown="if(event.key==='Enter')salvarLocal()" class="${campo}" /></div>
          <div><label for="loc-desc" class="block font-bold mb-1">Descrição <span class="font-normal text-slate-400">(opcional)</span></label><input id="loc-desc" type="text" value="${escapeHtml(d.descricao)}" placeholder="Ex.: Corredor do 2º andar" onkeydown="if(event.key==='Enter')salvarLocal()" class="${campo}" /></div>
          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <label for="loc-senha" class="flex items-center gap-1.5 font-bold text-slate-800">${ICONE_CADEADO} Senha do armário <span class="font-normal text-slate-400">(opcional)</span></label>
            <input id="loc-senha" type="text" autocomplete="off" spellcheck="false" value="${escapeHtml(d.senha)}" placeholder="Deixe vazio se não tiver senha" onkeydown="if(event.key==='Enter')salvarLocal()" class="${campo} font-mono tracking-wider bg-white" />
            <div class="text-[10px] text-slate-500">Na lista ela fica escondida (••••). Para ver, clique em "Ver senha".</div>
          </div>
        `}
        <div>
          <label for="loc-pai" class="block font-bold mb-1">Fica dentro de</label>
          <select id="loc-pai" class="${campo} bg-white"><option value="">— Nenhum (local principal) —</option>${opcoesPai}</select>
        </div>
        <div class="flex justify-end gap-2 pt-1">
          <button type="button" onclick="fecharModal()" class="px-4 py-2.5 rounded-xl bg-slate-100 font-bold">Cancelar</button>
          <button type="button" onclick="salvarLocal()" class="px-5 py-2.5 rounded-xl bg-[#8b0a31] hover:bg-[#6d0826] text-white font-black">${editando ? 'Salvar' : varios ? 'Criar todos' : 'Criar local'}</button>
        </div>
      </div>
    </div>
  `;
};

TELAS['est_locais'] = renderTabLocais;
