/* =============================================================================
   CONFIG.JS — Configurações (só administrador)
   Nomes salvos, setores, usuários e senhas, PIN de aprovação e backup.
   O PIN e o código do cargo superior ficam guardados no servidor e nunca
   aparecem na tela.
   ============================================================================= */

const CFG = { usuarios: [], papeis: {}, carregandoUsuarios: false, seguranca: null };

function renderTabConfig() {
  return `
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
      <div class="card-panel p-5 space-y-4">
        <h2 class="text-base font-extrabold text-slate-900">👤 Nomes Salvos (Responsáveis &amp; Solicitantes)</h2>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input id="cfg-pessoa-nome" type="text" placeholder="Nome completo..." class="rounded-xl border border-slate-300 px-3 py-2 font-semibold" />
          <input id="cfg-pessoa-cargo" type="text" placeholder="Cargo / Curso" class="rounded-xl border border-slate-300 px-3 py-2 font-semibold" />
          <button type="button" onclick="adicionarPessoaSalva('cfg-pessoa-nome','cfg-pessoa-cargo','config')" class="px-4 py-2 rounded-xl bg-emerald-600 text-white font-extrabold">+ Adicionar</button>
        </div>
        <div class="divide-y divide-slate-100 border border-slate-200 rounded-xl max-h-[460px] overflow-y-auto">
          ${STATE.pessoasSalvas.map(p => `
            <div class="p-3 flex items-center justify-between">
              <div><div class="font-extrabold text-slate-900">${escapeHtml(p.nome)}</div><div class="text-slate-500">${escapeHtml(p.cargo)}${p.matricula ? ' · Mat. ' + escapeHtml(p.matricula) : ''}</div></div>
              <button type="button" onclick="removerPessoaSalva('${escapeHtml(p.id)}')" class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 font-bold">Remover</button>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="space-y-6">
        <div class="card-panel p-5 space-y-4">
          <h2 class="text-base font-extrabold text-slate-900">🏢 Setores de Destino</h2>
          <div class="flex gap-2">
            <input id="cfg-novo-setor" type="text" placeholder="Novo setor..." onkeydown="if(event.key==='Enter')adicionarSetorDestino('cfg-novo-setor')" class="flex-1 rounded-xl border border-slate-300 px-3 py-2 font-semibold" />
            <button type="button" onclick="adicionarSetorDestino('cfg-novo-setor')" class="px-4 py-2 rounded-xl bg-slate-900 text-white font-extrabold">+ Setor</button>
          </div>
          <div class="flex flex-wrap gap-2">
            ${STATE.setoresDestino.map((s, idx) => `<span class="px-3 py-1.5 rounded-lg bg-slate-100 font-bold flex items-center gap-2">${escapeHtml(s)} <button type="button" onclick="removerSetorDestino(${idx})" class="text-rose-600">✕</button></span>`).join('')}
          </div>
        </div>

        <div class="card-panel p-5 space-y-4">
          <div>
            <h2 class="text-base font-extrabold text-slate-900">🎓 Cursos / Clínicas</h2>
            <p class="text-slate-500">Aparecem no Balcão e na Fila de Pedidos. Clique no nome para corrigir.</p>
          </div>
          <div class="flex gap-2">
            <input id="cfg-novo-curso" type="text" placeholder="Novo curso ou clínica... (ex.: Ortodontia)" onkeydown="if(event.key==='Enter'&&adicionarCursoClinica(this.value)){this.value='';renderApp()}" class="flex-1 rounded-xl border border-slate-300 px-3 py-2 font-semibold" />
            <button type="button" onclick="const i=document.getElementById('cfg-novo-curso');if(adicionarCursoClinica(i.value)){i.value='';renderApp()}" class="px-4 py-2 rounded-xl bg-slate-900 text-white font-extrabold">+ Adicionar</button>
          </div>
          <div class="flex flex-wrap gap-2">
            ${listaCursosClinica().map(c => STATE.cursoEditando === c ? `
              <span class="flex items-center gap-1.5">
                <input id="cfg-curso-edit" type="text" value="${escapeHtml(c)}" onkeydown="if(event.key==='Enter')renomearCursoClinica(decodeURIComponent('${encodeURIComponent(c)}'));if(event.key==='Escape'){event.stopPropagation();STATE.cursoEditando='';renderApp()}" class="rounded-lg border-2 border-[#8b0a31] px-2.5 py-1 font-bold" />
                <button type="button" onclick="renomearCursoClinica(decodeURIComponent('${encodeURIComponent(c)}'))" class="px-2.5 py-1.5 rounded-lg bg-[#8b0a31] text-white font-extrabold">Salvar</button>
              </span>` : `
              <span class="px-3 py-1.5 rounded-lg bg-slate-100 font-bold flex items-center gap-2">
                <button type="button" onclick="STATE.cursoEditando=decodeURIComponent('${encodeURIComponent(c)}');renderApp();setTimeout(()=>{const i=document.getElementById('cfg-curso-edit');if(i)i.focus()},30)" class="hover:text-[#8b0a31] hover:underline" title="Corrigir o nome">${escapeHtml(c)}</button>
                <button type="button" onclick="removerCursoClinica(decodeURIComponent('${encodeURIComponent(c)}'))" class="text-rose-600" title="Remover">✕</button>
              </span>`).join('')}
          </div>
        </div>

        <div class="card-panel p-5 space-y-4">
          <div>
            <h2 class="text-base font-extrabold text-slate-900">📦 Grupos de Materiais</h2>
            <p class="text-slate-500">Aparecem no cadastro de material e no filtro do inventário.</p>
          </div>
          <div class="flex gap-2">
            <input id="cfg-novo-grupo" type="text" placeholder="Novo grupo... (ex.: Radiologia)" onkeydown="if(event.key==='Enter')adicionarGrupoMaterial('cfg-novo-grupo')" class="flex-1 rounded-xl border border-slate-300 px-3 py-2 font-semibold" />
            <button type="button" onclick="adicionarGrupoMaterial('cfg-novo-grupo')" class="px-4 py-2 rounded-xl bg-slate-900 text-white font-extrabold">+ Grupo</button>
          </div>
          <div class="flex flex-wrap gap-2">
            ${listaGruposMateriais().map(g => {
              const qtd = STATE.materiais.filter(m => m.grupo === g).length;
              return `<span class="px-3 py-1.5 rounded-lg bg-slate-100 font-bold flex items-center gap-2">${escapeHtml(g)} <span class="text-[10px] text-slate-400">${qtd} mat.</span>${qtd ? '' : `<button type="button" onclick="removerGrupoMaterial(decodeURIComponent('${encodeURIComponent(g)}'))" class="text-rose-600" title="Remover">✕</button>`}</span>`;
            }).join('')}
          </div>
        </div>

        <div class="card-panel p-5 space-y-3">
          <h2 class="text-base font-extrabold text-slate-900">💰 Orçamento Mensal</h2>
          <div class="flex gap-2 items-center">
            <span class="font-bold text-slate-500">R$</span>
            <input id="cfg-orcamento" type="number" min="0" step="0.01" value="${Number(STATE.orcamentoTotalMensal) || 0}" class="w-40 rounded-xl border border-slate-300 px-3 py-2 font-bold" />
            <button type="button" onclick="salvarOrcamentoMensal()" class="px-4 py-2 rounded-xl bg-slate-900 text-white font-extrabold">Salvar</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function salvarOrcamentoMensal() {
  const v = Math.max(0, Number(document.getElementById('cfg-orcamento').value) || 0);
  STATE.orcamentoTotalMensal = v;
  renderApp();
  showToast(`Orçamento mensal: ${formatBRL(v)}`);
}

// ---------------------------------------------------------------- USUÁRIOS & SEGURANÇA
async function carregarUsuarios() {
  CFG.carregandoUsuarios = true;
  try {
    const d = await _api('/api/usuarios');
    CFG.usuarios = d.usuarios;
    CFG.papeis = d.papeis;
    CFG.seguranca = d.seguranca;
  } catch (e) {
    showToast(e.message, 'erro');
  }
  CFG.carregandoUsuarios = false;
  if (STATE.tabAtiva === 'cfg_usuarios') renderApp();
}

function renderTabUsuarios() {
  if (!CFG.usuarios.length && !CFG.carregandoUsuarios) carregarUsuarios();
  const opcoesPapel = sel => Object.keys(CFG.papeis).map(k => `<option value="${k}" ${sel === k ? 'selected' : ''}>${escapeHtml(CFG.papeis[k])}</option>`).join('');
  const blocoSemLogin = `
      <div class="xl:col-span-2 card-panel p-5 space-y-4">
        <div>
          <h2 class="text-base font-extrabold text-slate-900">👤 Quem está usando</h2>
          <p class="text-slate-500">O sistema abre direto, sem login. Este nome aparece nas saídas, entradas e aprovações.</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <input id="cfg-meu-nome" type="text" value="${escapeHtml(FPP.usuario.nome || '')}" class="flex-1 min-w-[200px] rounded-xl border border-slate-300 px-3 py-2 font-bold" />
          <button type="button" onclick="salvarNomeConfig()" class="px-4 py-2 rounded-xl bg-emerald-600 text-white font-extrabold">Salvar nome</button>
        </div>
      </div>`;
  return `
    <div class="grid grid-cols-1 xl:grid-cols-3 gap-6 text-xs">
      ${FPP.semLogin ? blocoSemLogin : `
      <div class="xl:col-span-2 card-panel p-5 space-y-4">
        <div>
          <h2 class="text-base font-extrabold text-slate-900">🔑 Usuários do Sistema</h2>
          <p class="text-slate-500">Cada pessoa entra com o próprio login. O nome dela fica registrado em cada saída, entrada e aprovação.</p>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-5 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
          <input id="nu-nome" type="text" placeholder="Nome completo" class="sm:col-span-2 rounded-xl border border-slate-300 px-3 py-2 font-semibold" />
          <input id="nu-login" type="text" placeholder="Login (ex.: isabeli)" autocomplete="off" class="rounded-xl border border-slate-300 px-3 py-2 font-semibold" />
          <input id="nu-senha" type="password" placeholder="Senha (mín. 6)" autocomplete="new-password" class="rounded-xl border border-slate-300 px-3 py-2 font-semibold" />
          <select id="nu-papel" class="rounded-xl border border-slate-300 px-3 py-2 font-bold bg-white">${opcoesPapel('balcao')}</select>
          <button type="button" onclick="criarUsuario()" class="sm:col-span-5 px-4 py-2 rounded-xl bg-emerald-600 text-white font-extrabold">+ Criar usuário</button>
        </div>
        <div class="divide-y divide-slate-100 border border-slate-200 rounded-xl">
          ${CFG.carregandoUsuarios && !CFG.usuarios.length ? '<div class="p-6 text-center text-slate-500">Carregando...</div>' : CFG.usuarios.map(u => `
            <div class="p-3 flex flex-wrap items-center justify-between gap-2 ${u.ativo ? '' : 'opacity-60'}">
              <div class="min-w-0">
                <div class="font-extrabold text-slate-900">${escapeHtml(u.nome)} ${u.id === FPP.usuario.id ? '<span class="text-[10px] text-emerald-700">(você)</span>' : ''}</div>
                <div class="text-slate-500">Login: <span class="font-mono">${escapeHtml(u.login)}</span>${u.ativo ? '' : ' · <strong class="text-rose-700">DESATIVADO</strong>'}</div>
              </div>
              <div class="flex flex-wrap items-center gap-1.5">
                <select onchange="alterarUsuario(${u.id}, {papel: this.value})" class="rounded-lg border border-slate-300 px-2 py-1.5 font-bold bg-white" ${u.id === FPP.usuario.id ? 'disabled' : ''}>${opcoesPapel(u.papel)}</select>
                <button type="button" onclick="redefinirSenhaUsuario(${u.id}, '${escapeHtml(u.nome)}')" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold">Nova senha</button>
                ${u.id === FPP.usuario.id ? '' : `<button type="button" onclick="alterarUsuario(${u.id}, {ativo: ${u.ativo ? 'false' : 'true'}})" class="px-2.5 py-1.5 rounded-lg ${u.ativo ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'} font-bold">${u.ativo ? 'Desativar' : 'Reativar'}</button>`}
              </div>
            </div>
          `).join('')}
        </div>
        <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 space-y-1">
          <div><strong>Administrador:</strong> tudo, inclusive esta tela. <strong>Balcão / Central:</strong> Central e Almoxarifado. <strong>Almoxarifado:</strong> Central e Almoxarifado.</div>
          <div><strong>Compras &amp; Financeiro:</strong> Compras e Almoxarifado (para ver o estoque). <strong>Somente TV:</strong> abre só o painel da TV.</div>
        </div>
      </div>`}

      <div class="card-panel p-5 space-y-4">
        <h2 class="text-base font-extrabold text-slate-900">🔐 Aprovação de Cotações</h2>
        <p class="text-slate-500">O PIN e o código ficam guardados no servidor de forma protegida. Ninguém consegue ver — só trocar.</p>
        <div class="space-y-2">
          <label class="block font-bold">Novo PIN institucional</label>
          <input id="seg-pin" type="password" autocomplete="new-password" placeholder="Deixe em branco para não mudar" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono font-bold" />
          <label class="block font-bold pt-1">Novo código do cargo superior</label>
          <input id="seg-cod" type="password" autocomplete="new-password" placeholder="Deixe em branco para não mudar" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono font-bold" />
          ${FPP.semLogin ? '' : `<label class="block font-bold pt-1">Sua senha (para confirmar)</label>
          <input id="seg-senha" type="password" autocomplete="current-password" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" />`}
          <button type="button" onclick="salvarSeguranca()" class="w-full py-2.5 rounded-xl bg-[#8b0a31] text-white font-extrabold">Salvar PIN / código</button>
        </div>
        ${CFG.seguranca ? `<div class="text-[11px] text-slate-500">PIN definido: <strong>${CFG.seguranca.pin ? 'sim' : 'NÃO'}</strong> · Código superior definido: <strong>${CFG.seguranca.codigo ? 'sim' : 'NÃO'}</strong></div>` : ''}
      </div>
    </div>
  `;
}

async function salvarNomeConfig() {
  const nome = (document.getElementById('cfg-meu-nome').value || '').trim();
  if (!nome) { showToast('Digite um nome.', 'erro'); return; }
  try {
    await _api('/api/usuarios/' + FPP.usuario.id, { method: 'POST', body: { nome } });
    FPP.usuario.nome = nome;
    STATE.operadorAtual = nome;
    renderApp();
    showToast('Nome salvo!');
  } catch (e) { showToast(e.message, 'erro'); }
}

async function criarUsuario() {
  const corpo = {
    nome: document.getElementById('nu-nome').value.trim(),
    login: document.getElementById('nu-login').value.trim(),
    senha: document.getElementById('nu-senha').value,
    papel: document.getElementById('nu-papel').value
  };
  try {
    await _api('/api/usuarios', { method: 'POST', body: corpo });
    showToast(`Usuário ${corpo.login} criado!`);
    CFG.usuarios = [];
    await carregarUsuarios();
  } catch (e) { showToast(e.message, 'erro'); }
}

async function alterarUsuario(id, mudanca) {
  try {
    await _api('/api/usuarios/' + id, { method: 'POST', body: mudanca });
    showToast('Usuário atualizado.');
    await carregarUsuarios();
  } catch (e) { showToast(e.message, 'erro'); await carregarUsuarios(); }
}

function redefinirSenhaUsuario(id, nome) {
  abrirModal('nova_senha_usuario', { id, nome });
  setTimeout(() => { const i = document.getElementById('nsu-senha'); if (i) i.focus(); }, 30);
}

async function confirmarNovaSenhaUsuario() {
  const d = STATE.modalDados;
  const senha = document.getElementById('nsu-senha').value;
  try {
    await _api('/api/usuarios/' + d.id, { method: 'POST', body: { senha } });
    fecharModal();
    showToast(`Senha de ${d.nome} trocada.`);
  } catch (e) { showToast(e.message, 'erro'); }
}

MODAIS['nova_senha_usuario'] = function () {
  const d = STATE.modalDados;
  return `
    <div class="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-5 space-y-3 border border-slate-200 text-xs">
      <h3 class="text-base font-black text-slate-900">Nova senha para ${escapeHtml(d.nome)}</h3>
      <input id="nsu-senha" type="password" autocomplete="new-password" placeholder="Mínimo 6 caracteres" onkeydown="if(event.key==='Enter')confirmarNovaSenhaUsuario()" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" />
      <div class="flex justify-end gap-2">
        <button type="button" onclick="fecharModal()" class="px-4 py-2 rounded-xl bg-slate-100 font-bold">Cancelar</button>
        <button type="button" onclick="confirmarNovaSenhaUsuario()" class="px-4 py-2 rounded-xl bg-[#8b0a31] text-white font-extrabold">Salvar</button>
      </div>
    </div>
  `;
};

async function salvarSeguranca() {
  const corpo = {
    pin: document.getElementById('seg-pin').value.trim(),
    codigo: document.getElementById('seg-cod').value.trim(),
    senha: (document.getElementById('seg-senha') || {}).value || ''
  };
  if (!corpo.pin && !corpo.codigo) { showToast('Digite o novo PIN e/ou o novo código.', 'erro'); return; }
  try {
    await _api('/api/seguranca', { method: 'POST', body: corpo });
    showToast('PIN / código de aprovação atualizados!');
    ['seg-pin', 'seg-cod', 'seg-senha'].forEach(id => { const i = document.getElementById(id); if (i) i.value = ''; });
    await carregarUsuarios();
  } catch (e) { showToast(e.message, 'erro'); }
}

// ---------------------------------------------------------------- BACKUP
function renderTabBackup() {
  return `
    <div class="grid grid-cols-1 lg:grid-cols-3 gap-6 text-xs">
      <div class="card-panel p-5 space-y-3">
        <h2 class="text-base font-extrabold text-slate-900">💾 Baixar backup</h2>
        <p class="text-slate-500">Arquivo com todos os dados (materiais, empréstimos, cotações...). Guarde em um lugar seguro de vez em quando.</p>
        <a href="/api/backup" class="inline-block px-4 py-2 rounded-xl bg-slate-900 text-white font-extrabold">💾 Baixar backup agora</a>
      </div>

      <div class="card-panel p-5 space-y-3">
        <h2 class="text-base font-extrabold text-slate-900">📂 Trazer dados do sistema antigo</h2>
        <p class="text-slate-500">No arquivo HTML antigo, clique em <strong>Compras &amp; Financeiro → Cotações Pendentes → 💾 Baixar Backup</strong>. Depois escolha aqui o arquivo que baixou.</p>
        <p class="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-bold">Atenção: os dados atuais do servidor são substituídos pelos do arquivo. Os usuários e senhas não mudam.</p>
        <label class="inline-block px-4 py-2 rounded-xl bg-[#8b0a31] text-white font-extrabold cursor-pointer">
          📂 Escolher arquivo de backup (.json)
          <input type="file" accept=".json,application/json" onchange="importarBackupServidor(event)" class="hidden" />
        </label>
      </div>

      <div class="card-panel p-5 space-y-3">
        <h2 class="text-base font-extrabold text-slate-900">🔄 Voltar aos dados de exemplo</h2>
        <p class="text-slate-500">Apaga todos os dados e coloca de volta os materiais e registros de exemplo. Use só para testes.</p>
        <button type="button" onclick="abrirModal('confirmar_reset')" class="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-extrabold">🔄 Restaurar dados de exemplo</button>
      </div>
    </div>
  `;
}

function importarBackupServidor(event) {
  const file = event.target && event.target.files && event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async function (e) {
    let dados;
    try { dados = JSON.parse(e.target.result); } catch (err) { showToast('Arquivo de backup inválido.', 'erro'); return; }
    try {
      const r = await _api('/api/importar', { method: 'POST', body: dados });
      showToast(`Backup importado: ${r.resumo}. Recarregando...`);
      setTimeout(() => location.reload(), 1200);
    } catch (err) { showToast(err.message, 'erro'); }
  };
  reader.readAsText(file);
  event.target.value = '';
}

MODAIS['confirmar_reset'] = function () {
  return `
    <div class="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-5 space-y-3 border border-slate-200 text-xs">
      <h3 class="text-base font-black text-rose-700">Apagar tudo e voltar aos dados de exemplo?</h3>
      <p class="text-slate-600">Baixe um backup antes, se tiver dados reais. Digite <strong>APAGAR</strong> para confirmar.</p>
      <input id="reset-conf" type="text" class="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold" />
      <div class="flex justify-end gap-2">
        <button type="button" onclick="fecharModal()" class="px-4 py-2 rounded-xl bg-slate-100 font-bold">Cancelar</button>
        <button type="button" onclick="confirmarResetServidor()" class="px-4 py-2 rounded-xl bg-rose-600 text-white font-extrabold">Apagar e restaurar</button>
      </div>
    </div>
  `;
};

async function confirmarResetServidor() {
  if (document.getElementById('reset-conf').value.trim().toUpperCase() !== 'APAGAR') {
    showToast('Digite APAGAR para confirmar.', 'erro');
    return;
  }
  try {
    await _api('/api/restaurar-padrao', { method: 'POST', body: {} });
    showToast('Dados de exemplo restaurados. Recarregando...');
    setTimeout(() => location.reload(), 1000);
  } catch (e) { showToast(e.message, 'erro'); }
}

// ---------------------------------------------------------------- TELAS DESTE MÓDULO
Object.assign(TELAS, {
  cfg_geral: renderTabConfig,
  cfg_usuarios: renderTabUsuarios,
  cfg_backup: renderTabBackup
});
