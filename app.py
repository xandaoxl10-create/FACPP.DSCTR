"""
Portal Administrativo — Faculdade Paulo Picanço
Central de Distribuição · Almoxarifado / Estoque · Compras & Financeiro

Servidor Flask (mesmo estilo do sitecota):
  - páginas em templates/ (uma por módulo)
  - css e js em static/ (um arquivo por módulo)
  - banco de dados SQLite em instance/fpp.db
  - login com usuário e senha; cada usuário tem um papel (o que pode abrir)

Para rodar: python app.py  (ou dois cliques no iniciar.bat)
"""
import json
import os
import secrets
import threading
import uuid
from datetime import datetime, timedelta
from functools import wraps

from flask import (Flask, Response, abort, jsonify, redirect, render_template,
                   request, session, url_for)
from flask_sqlalchemy import SQLAlchemy
from werkzeug.security import check_password_hash, generate_password_hash

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

app = Flask(__name__, instance_relative_config=True)
# Atualizações nos arquivos valem sem reiniciar e sem o navegador usar cópia velha
app.config['TEMPLATES_AUTO_RELOAD'] = True


@app.url_defaults
def _versao_estatico(endpoint, values):
    if endpoint == 'static' and 'filename' in values:
        caminho = os.path.join(app.static_folder, values['filename'])
        # Na Vercel todos os arquivos têm a mesma data: usa o id da publicação
        publicacao = os.environ.get('VERCEL_DEPLOYMENT_ID') or os.environ.get('VERCEL_GIT_COMMIT_SHA')
        if publicacao:
            values['v'] = publicacao[-10:]
        elif os.path.isfile(caminho):
            values['v'] = int(os.path.getmtime(caminho))

# Na Vercel só a pasta /tmp aceita gravação (e ela é apagada de vez em quando):
# lá os dados ficam no Postgres (DATABASE_URL) e a chave vem de SECRET_KEY.
NA_VERCEL = bool(os.environ.get('VERCEL'))
if NA_VERCEL:
    app.instance_path = '/tmp/fpp-instance'
os.makedirs(app.instance_path, exist_ok=True)


def _url_do_banco():
    url = os.environ.get('DATABASE_URL') or os.environ.get('POSTGRES_URL')
    if not url:
        return 'sqlite:///' + os.path.join(app.instance_path, 'fpp.db')
    if url.startswith('postgres://'):  # SQLAlchemy só aceita "postgresql://"
        url = 'postgresql://' + url[len('postgres://'):]
    return url


def _chave_secreta():
    """Chave das sessões: do ambiente (servidor na nuvem) ou gerada uma vez e guardada em instance/."""
    if os.environ.get('SECRET_KEY'):
        return os.environ['SECRET_KEY']
    caminho = os.path.join(app.instance_path, 'secret_key')
    if not os.path.exists(caminho):
        with open(caminho, 'w', encoding='utf-8') as f:
            f.write(secrets.token_hex(32))
    with open(caminho, encoding='utf-8') as f:
        return f.read().strip()


app.config.update(
    SECRET_KEY=_chave_secreta(),
    SQLALCHEMY_DATABASE_URI=_url_do_banco(),
    # conexões curtas: o servidor da Vercel liga e desliga sozinho
    SQLALCHEMY_ENGINE_OPTIONS={'pool_pre_ping': True, 'pool_recycle': 280},
    SQLALCHEMY_TRACK_MODIFICATIONS=False,
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE='Lax',
    SESSION_COOKIE_SECURE=os.environ.get('COOKIE_SEGURO') == '1' or NA_VERCEL,
    PERMANENT_SESSION_LIFETIME=timedelta(days=30),
    MAX_CONTENT_LENGTH=30 * 1024 * 1024,
)
db = SQLAlchemy(app)
_trava = threading.Lock()  # uma gravação por vez (SQLite)

# --------------------------------------------------------------------------- PAPÉIS E PÁGINAS
PAPEIS = {
    'admin': 'Administrador',
    'balcao': 'Balcão / Central',
    'almoxarifado': 'Almoxarifado',
    'compras': 'Compras & Financeiro',
    'tv': 'Somente TV',
}
# módulo -> papéis que podem abrir
ACESSO = {
    'central': {'admin', 'balcao', 'almoxarifado'},
    'estoque': {'admin', 'balcao', 'almoxarifado', 'compras'},
    'financeiro': {'admin', 'compras'},
    'config': {'admin'},
}
PAGINAS = {  # rota -> (módulo, template, scripts do módulo)
    'central': ('central', 'central.html'),
    'estoque': ('estoque', 'estoque.html'),
    'compras': ('financeiro', 'compras.html'),
    'config': ('config', 'config.html'),
}
ROTA_DO_MODULO = {'central': 'central', 'estoque': 'estoque', 'financeiro': 'compras', 'config': 'config'}

# --------------------------------------------------------------------------- DADOS
# Listas sincronizadas com as telas
COLECOES = [
    'materiais', 'equipamentosClinicos', 'emprestimosAtivos', 'historicoVistoriasClinicas',
    'solicitacoes', 'kitsDocentes', 'historicoSaidasClinica', 'historicoSaidasAlmoxarifado',
    'transacoes', 'cotacoes', 'notasLancadas', 'fornecedores', 'pessoasSalvas',
    'pedidosEmprestimo', 'gastosPorCentro', 'locais',
]
# Listas em que o mais novo aparece primeiro
COLECOES_DESC = {
    'materiais', 'emprestimosAtivos', 'historicoVistoriasClinicas', 'historicoSaidasClinica',
    'historicoSaidasAlmoxarifado', 'transacoes', 'cotacoes', 'notasLancadas', 'fornecedores',
    'pedidosEmprestimo',
}
CONFIGS = ['setoresDestino', 'orcamentoTotalMensal', 'cargosSuperiores', 'contadores', 'gruposMateriais', 'cursosClinica']
# Campos da cotação que só o servidor muda (na aprovação)
CAMPOS_APROVACAO = ['status', 'dataAprovacao', 'aprovadoPor', 'metodoAprovacao', 'obsAprovacao', 'aprovadoPorUsuario']


class Usuario(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    nome = db.Column(db.String(120), nullable=False)
    login = db.Column(db.String(60), unique=True, nullable=False)
    senha_hash = db.Column(db.String(255), nullable=False)
    papel = db.Column(db.String(20), nullable=False, default='balcao')
    ativo = db.Column(db.Boolean, nullable=False, default=True)
    criado_em = db.Column(db.DateTime, default=datetime.now)

    def para_json(self):
        return {'id': self.id, 'nome': self.nome, 'login': self.login, 'papel': self.papel, 'ativo': self.ativo}


class Registro(db.Model):
    """Um item de uma lista (um material, um empréstimo, uma cotação...). Guardado como JSON."""
    colecao = db.Column(db.String(40), primary_key=True)
    item_id = db.Column(db.String(80), primary_key=True)
    seq = db.Column(db.Integer, nullable=False, default=0)
    dados = db.Column(db.Text, nullable=False, default='null')
    versao = db.Column(db.Integer, nullable=False, default=0, index=True)
    apagado = db.Column(db.Boolean, nullable=False, default=False)
    alterado_em = db.Column(db.DateTime, default=datetime.now)
    alterado_por = db.Column(db.String(120))


class Configuracao(db.Model):
    chave = db.Column(db.String(60), primary_key=True)
    valor = db.Column(db.Text, nullable=False, default='null')
    versao = db.Column(db.Integer, nullable=False, default=0, index=True)


class Meta(db.Model):
    """Valores internos do servidor (versão, PIN protegido...). Nunca vão para o navegador."""
    chave = db.Column(db.String(60), primary_key=True)
    valor = db.Column(db.Text, nullable=False, default='')


def _meta(chave, padrao=''):
    m = db.session.get(Meta, chave)
    return m.valor if m else padrao


def _set_meta(chave, valor):
    m = db.session.get(Meta, chave)
    if m is None:
        m = Meta(chave=chave)
        db.session.add(m)
    m.valor = str(valor)


def _nova_versao():
    v = int(_meta('versao', '0')) + 1
    _set_meta('versao', v)
    return v


def _novo_seq():
    s = int(_meta('seq', '0')) + 1
    _set_meta('seq', s)
    return s


# --------------------------------------------------------------------------- MESCLAGEM
# Se duas pessoas mexem no mesmo item ao mesmo tempo, junta as mudanças campo a campo.
# Nos lotes dos materiais soma as diferenças (duas baixas ao mesmo tempo = as duas valem).
_FALTA = object()


def _mesclar_lotes(atual, base, novo):
    def mapa(lotes):
        m = {}
        for l in lotes or []:
            k = (str(l.get('lote', '')), str(l.get('validade', '') or ''))
            m[k] = m.get(k, 0) + (float(l.get('qtd') or 0))
        return m
    a, b, n = mapa(atual), mapa(base), mapa(novo)
    chaves = list(a.keys()) + [k for k in n.keys() if k not in a]
    res = []
    for k in chaves:
        q = a.get(k, 0) + n.get(k, 0) - b.get(k, 0)
        if q > 0:
            res.append({'lote': k[0], 'validade': k[1], 'qtd': int(q) if float(q).is_integer() else q})
    res.sort(key=lambda l: l['validade'] or '9999-12-31')
    return res


def _mesclar(colecao, atual, base, novo):
    if base is None or atual == base:
        return novo
    res = dict(atual)
    for k in set(base) | set(novo):
        if novo.get(k, _FALTA) == base.get(k, _FALTA):
            continue  # não mudou no computador que mandou
        if colecao == 'materiais' and k == 'lotes':
            res['lotes'] = _mesclar_lotes(atual.get('lotes'), base.get('lotes'), novo.get('lotes'))
        elif k in novo:
            res[k] = novo[k]
        else:
            res.pop(k, None)
    return res


def _proteger_cotacao(atual, novo, avisos):
    """Status de aprovação só muda pela rota de aprovação (com PIN conferido aqui)."""
    if atual is None:
        if novo.get('status') == 'aprovada':
            avisos.append(f"A cotação {novo.get('id')} não pode ser criada já aprovada.")
        novo['status'] = 'pendente'
        for k in CAMPOS_APROVACAO[1:]:
            novo.pop(k, None)
        novo['notaLancada'] = False
        return novo
    for k in CAMPOS_APROVACAO:
        if k in atual:
            novo[k] = atual[k]
        else:
            novo.pop(k, None)
    if atual.get('status') != 'aprovada':
        novo['notaLancada'] = False
    elif atual.get('notaLancada'):
        novo['notaLancada'] = True  # nota lançada não volta atrás
    if atual.get('status') == 'aprovada':
        # cotação aprovada não muda itens, preços nem fornecedores
        for k in ('itens', 'fornecedores', 'titulo'):
            if k in atual:
                novo[k] = atual[k]
    return novo


# --------------------------------------------------------------------------- LOGIN / PERMISSÕES
# Sem login (padrão): o sistema abre direto. Para voltar a pedir usuário e senha, rode com FPP_LOGIN=1.
LOGIN_OBRIGATORIO = os.environ.get('FPP_LOGIN') == '1'


def _usuario_padrao():
    u = Usuario.query.filter_by(papel='admin', ativo=True).order_by(Usuario.id).first()
    if not u:
        with _trava:
            u = Usuario.query.filter_by(papel='admin', ativo=True).order_by(Usuario.id).first()
            if not u:
                login_ = 'admin'
                while Usuario.query.filter_by(login=login_).first():
                    login_ = 'admin' + secrets.token_hex(2)
                u = Usuario(nome='Operador', login=login_,
                            senha_hash=generate_password_hash(secrets.token_hex(16)), papel='admin')
                db.session.add(u)
                db.session.commit()
    return u


def usuario_atual():
    if not LOGIN_OBRIGATORIO:
        _csrf()
        return _usuario_padrao()
    uid = session.get('uid')
    if not uid:
        return None
    u = db.session.get(Usuario, uid)
    if not u or not u.ativo or session.get('ver') != _versao_senha(u):
        return None
    return u


def _versao_senha(u):
    # trocar a senha derruba as sessões antigas daquela pessoa
    return u.senha_hash[-12:]


def _csrf():
    if 'csrf' not in session:
        session['csrf'] = secrets.token_urlsafe(32)
    return session['csrf']


def _conferir_csrf():
    enviado = request.headers.get('X-CSRF-Token') or request.form.get('csrf') or ''
    if not enviado or not secrets.compare_digest(enviado, session.get('csrf', '')):
        abort(400, 'Sessão inválida. Recarregue a página.')


def modulos_do(u):
    return [m for m, papeis in ACESSO.items() if u.papel in papeis]


def login_obrigatorio(f):
    @wraps(f)
    def interno(*a, **kw):
        u = usuario_atual()
        if not u:
            if request.path.startswith('/api/'):
                return jsonify({'erro': 'Faça login de novo.'}), 401
            return redirect(url_for('login', proximo=request.full_path if request.query_string else request.path))
        if request.method == 'POST':
            _conferir_csrf()
        return f(u, *a, **kw)
    return interno


def admin_obrigatorio(f):
    @wraps(f)
    @login_obrigatorio
    def interno(u, *a, **kw):
        if u.papel != 'admin':
            return jsonify({'erro': 'Só o administrador pode fazer isso.'}), 403
        return f(u, *a, **kw)
    return interno


@app.errorhandler(400)
def _erro400(e):
    if request.path.startswith('/api/'):
        return jsonify({'erro': getattr(e, 'description', 'Pedido inválido.')}), 400
    return e


@app.after_request
def _cabecalhos(resp):
    resp.headers.setdefault('X-Content-Type-Options', 'nosniff')
    resp.headers.setdefault('X-Frame-Options', 'SAMEORIGIN')
    resp.headers.setdefault('Referrer-Policy', 'same-origin')
    if request.path.startswith('/api/'):
        resp.headers['Cache-Control'] = 'no-store'
    return resp


def _ctx_pagina(u, modulo, pagina):
    return {
        'pagina': pagina,
        'modulo': modulo,
        'usuario': {'id': u.id, 'nome': u.nome, 'papel': u.papel, 'papelNome': PAPEIS.get(u.papel, u.papel)},
        'modulos': modulos_do(u),
        'csrf': _csrf(),
        'somenteLeitura': u.papel == 'tv' or pagina == 'tv',
        'tv': pagina == 'tv',
        'semLogin': not LOGIN_OBRIGATORIO,
    }


def _primeira_pagina(u):
    if u.papel == 'tv':
        return '/tv'
    mods = modulos_do(u)
    return '/' + ROTA_DO_MODULO[mods[0]] if mods else '/tv'


# --------------------------------------------------------------------------- PÁGINAS
@app.route('/')
def inicio():
    if not LOGIN_OBRIGATORIO:
        return redirect(_primeira_pagina(usuario_atual()))
    if Usuario.query.count() == 0:
        return redirect(url_for('setup'))
    u = usuario_atual()
    return redirect(_primeira_pagina(u) if u else url_for('login'))


@app.route('/setup', methods=['GET', 'POST'])
def setup():
    """Primeira vez: cria o administrador e o PIN de aprovação."""
    if not LOGIN_OBRIGATORIO:
        return redirect(url_for('inicio'))
    if Usuario.query.count() > 0:
        return redirect(url_for('login'))
    erro = ''
    if request.method == 'POST':
        _conferir_csrf()
        nome = (request.form.get('nome') or '').strip()
        login_ = (request.form.get('login') or '').strip().lower()
        senha = request.form.get('senha') or ''
        senha2 = request.form.get('senha2') or ''
        pin = (request.form.get('pin') or '').strip()
        codigo = (request.form.get('codigo') or '').strip()
        if not nome or not login_:
            erro = 'Preencha o nome e o login.'
        elif len(senha) < 6:
            erro = 'A senha precisa ter pelo menos 6 caracteres.'
        elif senha != senha2:
            erro = 'As duas senhas não são iguais.'
        elif len(pin) < 4:
            erro = 'O PIN de aprovação precisa ter pelo menos 4 caracteres.'
        elif len(codigo) < 4:
            erro = 'O código do cargo superior precisa ter pelo menos 4 caracteres.'
        else:
            with _trava:
                u = Usuario(nome=nome, login=login_, senha_hash=generate_password_hash(senha), papel='admin')
                db.session.add(u)
                _set_meta('pin_hash', generate_password_hash(pin))
                _set_meta('codigo_hash', generate_password_hash(codigo))
                db.session.commit()
            session.clear()
            session.permanent = True
            session['uid'] = u.id
            session['ver'] = _versao_senha(u)
            return redirect('/central')
    return render_template('setup.html', erro=erro, csrf=_csrf())


@app.route('/login', methods=['GET', 'POST'])
def login():
    if not LOGIN_OBRIGATORIO:
        return redirect(url_for('inicio'))
    if Usuario.query.count() == 0:
        return redirect(url_for('setup'))
    erro = ''
    proximo = request.values.get('proximo') or ''
    if not proximo.startswith('/') or proximo.startswith('//'):
        proximo = ''
    if request.method == 'POST':
        _conferir_csrf()
        login_ = (request.form.get('login') or '').strip().lower()
        senha = request.form.get('senha') or ''
        u = Usuario.query.filter_by(login=login_).first()
        if u and u.ativo and check_password_hash(u.senha_hash, senha):
            session.clear()
            session.permanent = True
            session['uid'] = u.id
            session['ver'] = _versao_senha(u)
            return redirect(proximo or _primeira_pagina(u))
        erro = 'Login ou senha incorretos.'
    return render_template('login.html', erro=erro, csrf=_csrf(), proximo=proximo)


@app.route('/sair', methods=['POST'])
def sair():
    _conferir_csrf()
    session.clear()
    return redirect(url_for('login') if LOGIN_OBRIGATORIO else url_for('inicio'))


def _pagina(nome):
    @login_obrigatorio
    def view(u):
        modulo, template = PAGINAS[nome]
        if u.papel not in ACESSO[modulo]:
            return redirect(_primeira_pagina(u))
        return render_template(template, fpp=_ctx_pagina(u, modulo, nome))
    view.__name__ = 'pagina_' + nome
    return view


for _nome in PAGINAS:
    app.add_url_rule('/' + _nome, view_func=_pagina(_nome))


@app.route('/apresentacao')
def apresentacao():
    """Passo a passo da Central de Distribuição para quem vai testar (só imagens, sem dados)."""
    return render_template('apresentacao.html')


@app.route('/tv')
@login_obrigatorio
def pagina_tv(u):
    return render_template('tv.html', fpp=_ctx_pagina(u, 'central', 'tv'))


# --------------------------------------------------------------------------- API: DADOS
def _registros_desde(desde):
    """Tudo que mudou depois da versão 'desde'. Lê a versão ANTES dos dados (nada fica para trás)."""
    versao = int(_meta('versao', '0'))
    alteracoes = []
    for r in Registro.query.filter(Registro.versao > desde).order_by(Registro.versao).all():
        alteracoes.append({'c': r.colecao, 'id': r.item_id, 'seq': r.seq,
                           'dados': None if r.apagado else json.loads(r.dados)})
    config = {c.chave: json.loads(c.valor) for c in Configuracao.query.filter(Configuracao.versao > desde).all()}
    return versao, alteracoes, config


def _resposta_sync(desde, **extra):
    versao, alteracoes, config = _registros_desde(desde)
    return jsonify(dict(versao=versao, reset=int(_meta('reset', '0')), alteracoes=alteracoes, config=config, **extra))


@app.route('/api/dados')
@login_obrigatorio
def api_dados(u):
    versao = int(_meta('versao', '0'))
    colecoes = {c: [] for c in COLECOES}
    for r in Registro.query.filter_by(apagado=False).order_by(Registro.seq).all():
        if r.colecao in colecoes:
            colecoes[r.colecao].append({'id': r.item_id, 'seq': r.seq, 'dados': json.loads(r.dados)})
    config = {c.chave: json.loads(c.valor) for c in Configuracao.query.all()}
    return jsonify({'versao': versao, 'reset': int(_meta('reset', '0')), 'colecoes': colecoes, 'config': config})


@app.route('/api/sync', methods=['GET'])
@login_obrigatorio
def api_sync_get(u):
    return _resposta_sync(request.args.get('desde', type=int) or 0)


def _texto_seguro(v, limite=80):
    return isinstance(v, str) and 0 < len(v) <= limite


@app.route('/api/sync', methods=['POST'])
@login_obrigatorio
def api_sync_post(u):
    if u.papel == 'tv':
        return jsonify({'erro': 'O usuário da TV só pode ver.'}), 403
    corpo = request.get_json(silent=True) or {}
    desde = int(corpo.get('desde') or 0)
    mudancas = corpo.get('mudancas') or []
    config = corpo.get('config') or {}
    avisos = []
    if not isinstance(mudancas, list) or not isinstance(config, dict):
        return jsonify({'erro': 'Formato inválido.'}), 400

    with _trava:
        versao = None

        def v():
            nonlocal versao
            if versao is None:
                versao = _nova_versao()
            return versao

        for m in mudancas:
            if not isinstance(m, dict):
                continue
            c, item_id, dados, base = m.get('c'), m.get('id'), m.get('dados'), m.get('base')
            if c not in COLECOES or not _texto_seguro(item_id):
                continue
            reg = db.session.get(Registro, (c, item_id))
            atual = json.loads(reg.dados) if reg and not reg.apagado else None

            if dados is None:  # apagar
                if atual is None:
                    continue
                if c == 'cotacoes' and atual.get('status') == 'aprovada':
                    avisos.append(f"A cotação {item_id} já foi aprovada e não pode ser apagada.")
                    reg.versao = v()  # manda de volta para quem tentou apagar
                    continue
                reg.apagado = True
                reg.versao = v()
                reg.alterado_em = datetime.now()
                reg.alterado_por = u.nome
                continue

            if not isinstance(dados, dict):
                continue
            novo = _mesclar(c, atual, base if isinstance(base, dict) else None, dados) if atual is not None else dados
            if c == 'cotacoes':
                novo = _proteger_cotacao(atual, novo, avisos)
            novo['id'] = item_id
            texto = json.dumps(novo, ensure_ascii=False)
            if reg is None:
                reg = Registro(colecao=c, item_id=item_id, seq=_novo_seq())
                db.session.add(reg)
            elif reg.apagado:
                reg.seq = _novo_seq()
            if reg.dados != texto or reg.apagado:
                reg.dados = texto
                reg.apagado = False
                reg.versao = v()
                reg.alterado_em = datetime.now()
                reg.alterado_por = u.nome

        for chave, valor in config.items():
            if chave not in CONFIGS:
                continue
            cfg = db.session.get(Configuracao, chave)
            if chave == 'contadores' and isinstance(valor, dict):
                antigo = json.loads(cfg.valor) if cfg else {}
                if not isinstance(antigo, dict):
                    antigo = {}
                for k, n in valor.items():
                    try:
                        antigo[k] = max(int(antigo.get(k) or 0), int(n or 0))
                    except (TypeError, ValueError):
                        pass
                valor = antigo
            texto = json.dumps(valor, ensure_ascii=False)
            if cfg is None:
                cfg = Configuracao(chave=chave)
                db.session.add(cfg)
            if cfg.valor != texto:
                cfg.valor = texto
                cfg.versao = v()
        db.session.commit()

    return _resposta_sync(desde, avisos=avisos)


# --------------------------------------------------------------------------- API: APROVAÇÃO DE COTAÇÃO
@app.route('/api/cotacoes/<cot_id>/aprovar', methods=['POST'])
@login_obrigatorio
def api_aprovar(u, cot_id):
    if u.papel not in ACESSO['financeiro']:
        return jsonify({'erro': 'Seu usuário não pode aprovar cotações.'}), 403
    corpo = request.get_json(silent=True) or {}
    modo = corpo.get('modo')
    obs = str(corpo.get('obs') or '')[:500]

    # tentativas erradas seguidas travam por alguns minutos (contra "chute" de PIN)
    chave_falhas = f'falhas_pin_{u.id}'
    try:
        falhas = json.loads(_meta(chave_falhas, '[]'))
    except ValueError:
        falhas = []
    agora = datetime.now().timestamp()
    falhas = [t for t in falhas if agora - t < 600]
    if len(falhas) >= 5:
        return jsonify({'erro': 'Muitas tentativas erradas. Aguarde 10 minutos.'}), 429

    with _trava:
        reg = db.session.get(Registro, ('cotacoes', cot_id))
        if not reg or reg.apagado:
            return jsonify({'erro': 'Cotação não encontrada.'}), 404
        cot = json.loads(reg.dados)
        if cot.get('status') != 'pendente':
            return jsonify({'erro': 'Esta cotação já foi aprovada.'}), 409

        if modo == 'pin':
            if not _meta('pin_hash'):
                return jsonify({'erro': 'O PIN de aprovação ainda não foi criado. Crie em Configurações → Usuários & Segurança.'}), 400
            ok = bool(_meta('pin_hash')) and check_password_hash(_meta('pin_hash'), str(corpo.get('pin') or ''))
            if not ok:
                falhas.append(agora)
                _set_meta(chave_falhas, json.dumps(falhas))
                db.session.commit()
                return jsonify({'erro': 'PIN institucional incorreto.'}), 403
            cot['aprovadoPor'] = u.nome
            cot['metodoAprovacao'] = 'PIN Institucional'
        elif modo == 'superior':
            nome = str(corpo.get('nome') or '').strip()[:120]
            cargo = str(corpo.get('cargo') or '').strip()[:120]
            if not nome:
                return jsonify({'erro': 'Informe o nome da autoridade superior.'}), 400
            if not _meta('codigo_hash'):
                return jsonify({'erro': 'O código do cargo superior ainda não foi criado. Crie em Configurações → Usuários & Segurança.'}), 400
            ok = bool(_meta('codigo_hash')) and check_password_hash(_meta('codigo_hash'), str(corpo.get('codigo') or ''))
            if not ok:
                falhas.append(agora)
                _set_meta(chave_falhas, json.dumps(falhas))
                db.session.commit()
                return jsonify({'erro': 'Código de autorização superior inválido.'}), 403
            cot['aprovadoPor'] = f'{nome} ({cargo})' if cargo else nome
            cot['metodoAprovacao'] = 'Autorização Cargo Superior'
        else:
            return jsonify({'erro': 'Modo de aprovação inválido.'}), 400

        _set_meta(chave_falhas, '[]')
        cot['status'] = 'aprovada'
        cot['dataAprovacao'] = datetime.now().strftime('%d/%m/%Y')
        cot['obsAprovacao'] = obs
        cot['aprovadoPorUsuario'] = u.nome
        reg.dados = json.dumps(cot, ensure_ascii=False)
        reg.versao = _nova_versao()
        reg.alterado_em = datetime.now()
        reg.alterado_por = u.nome
        db.session.commit()
    # devolve só a cotação aprovada (sem 'versao', para não pular mudanças de outros computadores)
    return jsonify({'alteracoes': [{'c': 'cotacoes', 'id': cot_id, 'seq': reg.seq, 'dados': cot}]})


# --------------------------------------------------------------------------- API: USUÁRIOS E SEGURANÇA
@app.route('/api/usuarios')
@admin_obrigatorio
def api_usuarios(u):
    return jsonify({
        'usuarios': [x.para_json() for x in Usuario.query.order_by(Usuario.nome).all()],
        'papeis': PAPEIS,
        'seguranca': {'pin': bool(_meta('pin_hash')), 'codigo': bool(_meta('codigo_hash'))},
    })


@app.route('/api/usuarios', methods=['POST'])
@admin_obrigatorio
def api_criar_usuario(u):
    c = request.get_json(silent=True) or {}
    nome = str(c.get('nome') or '').strip()[:120]
    login_ = str(c.get('login') or '').strip().lower()[:60]
    senha = str(c.get('senha') or '')
    papel = c.get('papel')
    if not nome or not login_:
        return jsonify({'erro': 'Preencha o nome e o login.'}), 400
    if not login_.replace('.', '').replace('_', '').replace('-', '').isalnum():
        return jsonify({'erro': 'O login só pode ter letras, números, ponto, traço e _.'}), 400
    if len(senha) < 6:
        return jsonify({'erro': 'A senha precisa ter pelo menos 6 caracteres.'}), 400
    if papel not in PAPEIS:
        return jsonify({'erro': 'Papel inválido.'}), 400
    with _trava:
        if Usuario.query.filter_by(login=login_).first():
            return jsonify({'erro': f'O login "{login_}" já existe.'}), 409
        db.session.add(Usuario(nome=nome, login=login_, senha_hash=generate_password_hash(senha), papel=papel))
        db.session.commit()
    return jsonify({'ok': True})


@app.route('/api/usuarios/<int:uid>', methods=['POST'])
@admin_obrigatorio
def api_alterar_usuario(u, uid):
    c = request.get_json(silent=True) or {}
    alvo = db.session.get(Usuario, uid)
    if not alvo:
        return jsonify({'erro': 'Usuário não encontrado.'}), 404
    with _trava:
        if 'nome' in c:
            nome = str(c['nome'] or '').strip()[:120]
            if not nome:
                return jsonify({'erro': 'O nome não pode ficar vazio.'}), 400
            alvo.nome = nome
        if 'papel' in c:
            if c['papel'] not in PAPEIS:
                return jsonify({'erro': 'Papel inválido.'}), 400
            if alvo.id == u.id and c['papel'] != 'admin':
                return jsonify({'erro': 'Você não pode tirar o seu próprio acesso de administrador.'}), 400
            alvo.papel = c['papel']
        if 'ativo' in c:
            if alvo.id == u.id:
                return jsonify({'erro': 'Você não pode desativar o seu próprio usuário.'}), 400
            alvo.ativo = bool(c['ativo'])
        if 'senha' in c:
            if len(str(c['senha'])) < 6:
                return jsonify({'erro': 'A senha precisa ter pelo menos 6 caracteres.'}), 400
            alvo.senha_hash = generate_password_hash(str(c['senha']))
        if Usuario.query.filter_by(papel='admin', ativo=True).count() == 0:
            db.session.rollback()
            return jsonify({'erro': 'Precisa existir pelo menos um administrador ativo.'}), 400
        db.session.commit()
        if alvo.id == u.id:
            session['ver'] = _versao_senha(alvo)
    return jsonify({'ok': True})


# --------------------------------------------------------------------------- API: SENHAS DOS ARMÁRIOS
# Ficam só no servidor (fora da sincronização, do backup e da TV) e cada vez que alguém
# vê uma senha fica anotado quem viu e quando.
def _pode_senha_armario(u):
    return u.papel in ACESSO['estoque']


@app.route('/api/locais/<loc_id>/senha')
@login_obrigatorio
def api_ver_senha_local(u, loc_id):
    if not _pode_senha_armario(u):
        return jsonify({'erro': 'Sem permissão para ver senhas dos armários.'}), 403
    loc_id = str(loc_id)[:40]
    senha = _meta('senha_local:' + loc_id)
    if not senha:
        return jsonify({'erro': 'Este armário não tem senha cadastrada.'}), 404
    with _trava:
        try:
            log = json.loads(_meta('log_senhas_locais', '[]'))
        except ValueError:
            log = []
        log.append({'local': loc_id, 'quem': u.nome, 'quando': datetime.now().strftime('%d/%m/%Y %H:%M')})
        _set_meta('log_senhas_locais', json.dumps(log[-300:], ensure_ascii=False))
        db.session.commit()
    return jsonify({'senha': senha})


@app.route('/api/locais/<loc_id>/senha', methods=['POST'])
@login_obrigatorio
def api_salvar_senha_local(u, loc_id):
    if not _pode_senha_armario(u) or u.papel == 'tv':
        return jsonify({'erro': 'Sem permissão para mudar senhas dos armários.'}), 403
    loc_id = str(loc_id)[:40]
    senha = str((request.get_json(silent=True) or {}).get('senha') or '').strip()[:60]
    with _trava:
        if senha:
            _set_meta('senha_local:' + loc_id, senha)
        else:
            m = db.session.get(Meta, 'senha_local:' + loc_id)
            if m:
                db.session.delete(m)
        db.session.commit()
    return jsonify({'ok': True, 'temSenha': bool(senha)})


@app.route('/api/minha-senha', methods=['POST'])
@login_obrigatorio
def api_minha_senha(u):
    c = request.get_json(silent=True) or {}
    if not check_password_hash(u.senha_hash, str(c.get('atual') or '')):
        return jsonify({'erro': 'A senha atual está errada.'}), 403
    nova = str(c.get('nova') or '')
    if len(nova) < 6:
        return jsonify({'erro': 'A nova senha precisa ter pelo menos 6 caracteres.'}), 400
    with _trava:
        u.senha_hash = generate_password_hash(nova)
        db.session.commit()
    session['ver'] = _versao_senha(u)
    return jsonify({'ok': True})


@app.route('/api/seguranca', methods=['POST'])
@admin_obrigatorio
def api_seguranca(u):
    c = request.get_json(silent=True) or {}
    if LOGIN_OBRIGATORIO and not check_password_hash(u.senha_hash, str(c.get('senha') or '')):
        return jsonify({'erro': 'Sua senha está errada.'}), 403
    pin = str(c.get('pin') or '').strip()
    codigo = str(c.get('codigo') or '').strip()
    if pin and len(pin) < 4:
        return jsonify({'erro': 'O PIN precisa ter pelo menos 4 caracteres.'}), 400
    if codigo and len(codigo) < 4:
        return jsonify({'erro': 'O código precisa ter pelo menos 4 caracteres.'}), 400
    with _trava:
        if pin:
            _set_meta('pin_hash', generate_password_hash(pin))
        if codigo:
            _set_meta('codigo_hash', generate_password_hash(codigo))
        db.session.commit()
    return jsonify({'ok': True})


# --------------------------------------------------------------------------- BACKUP / IMPORTAÇÃO
def _exportar_tudo():
    dados = {c: [] for c in COLECOES}
    for r in Registro.query.filter_by(apagado=False).order_by(Registro.seq).all():
        if r.colecao in dados:
            dados[r.colecao].append(json.loads(r.dados))
    for c in COLECOES_DESC:
        dados[c].reverse()
    for cfg in Configuracao.query.all():
        dados[cfg.chave] = json.loads(cfg.valor)
    dados['_exportadoEm'] = datetime.now().isoformat(timespec='seconds')
    dados['_sistema'] = 'FPP Central/Almoxarifado/Compras'
    return dados


def _carregar_tudo(dados, quem):
    """Substitui todos os dados (listas e configurações) pelos do arquivo. Usuários não mudam."""
    resumo = []
    versao = _nova_versao()
    Registro.query.delete()
    for c in COLECOES:
        lista = dados.get(c)
        if not isinstance(lista, list):
            lista = []
        itens = [x for x in lista if isinstance(x, dict)]
        if c in COLECOES_DESC:
            itens = list(reversed(itens))  # o primeiro da lista é o mais novo
        vistos = set()
        for item in itens:
            iid = str(item.get('id') or '')
            if not iid or iid in vistos or len(iid) > 80:
                iid = f'{c[:3]}-{uuid.uuid4().hex[:10]}'
            vistos.add(iid)
            item['id'] = iid
            db.session.add(Registro(colecao=c, item_id=iid, seq=_novo_seq(), dados=json.dumps(item, ensure_ascii=False),
                                    versao=versao, alterado_em=datetime.now(), alterado_por=quem))
        if itens:
            resumo.append(f'{len(itens)} {c}')
    for chave in CONFIGS:
        if chave in dados:
            cfg = db.session.get(Configuracao, chave)
            if cfg is None:
                cfg = Configuracao(chave=chave)
                db.session.add(cfg)
            cfg.valor = json.dumps(dados[chave], ensure_ascii=False)
            cfg.versao = versao
    # as telas abertas em outros computadores precisam recarregar tudo
    _set_meta('versao', versao + 1)
    _set_meta('reset', versao + 1)
    return ', '.join(resumo) or 'nenhum item'


def _dados_iniciais():
    with open(os.path.join(BASE_DIR, 'dados_iniciais.json'), encoding='utf-8') as f:
        bruto = json.load(f)
    dados = dict(bruto['colecoes'])
    dados.update(bruto.get('config') or {})
    return dados


@app.route('/api/backup')
@admin_obrigatorio
def api_backup(u):
    nome = f"backup-fpp-{datetime.now().strftime('%Y-%m-%d_%H%M')}.json"
    return Response(json.dumps(_exportar_tudo(), ensure_ascii=False, indent=1), mimetype='application/json',
                    headers={'Content-Disposition': f'attachment; filename="{nome}"'})


@app.route('/api/importar', methods=['POST'])
@admin_obrigatorio
def api_importar(u):
    dados = request.get_json(silent=True)
    if not isinstance(dados, dict) or not any(isinstance(dados.get(c), list) for c in COLECOES):
        return jsonify({'erro': 'Este arquivo não parece um backup do sistema.'}), 400
    with _trava:
        # backup automático do que existia antes, por segurança
        pasta = os.path.join(app.instance_path, 'backups')
        os.makedirs(pasta, exist_ok=True)
        with open(os.path.join(pasta, f"antes-de-importar-{datetime.now().strftime('%Y%m%d-%H%M%S')}.json"), 'w', encoding='utf-8') as f:
            json.dump(_exportar_tudo(), f, ensure_ascii=False)
        resumo = _carregar_tudo(dados, u.nome)
        db.session.commit()
    return jsonify({'ok': True, 'resumo': resumo})


@app.route('/api/restaurar-padrao', methods=['POST'])
@admin_obrigatorio
def api_restaurar(u):
    with _trava:
        pasta = os.path.join(app.instance_path, 'backups')
        os.makedirs(pasta, exist_ok=True)
        with open(os.path.join(pasta, f"antes-de-restaurar-{datetime.now().strftime('%Y%m%d-%H%M%S')}.json"), 'w', encoding='utf-8') as f:
            json.dump(_exportar_tudo(), f, ensure_ascii=False)
        _carregar_tudo(_dados_iniciais(), u.nome)
        db.session.commit()
    return jsonify({'ok': True})


@app.route('/api/versao')
@login_obrigatorio
def api_versao(u):
    return jsonify({'versao': int(_meta('versao', '0')), 'reset': int(_meta('reset', '0'))})


# --------------------------------------------------------------------------- INÍCIO
def preparar_banco():
    with app.app_context():
        db.create_all()
        if Registro.query.count() == 0 and not _meta('semeado'):
            with _trava:
                _carregar_tudo(_dados_iniciais(), 'sistema')
                _set_meta('semeado', '1')
                db.session.commit()


preparar_banco()

if __name__ == '__main__':
    porta = int(os.environ.get('PORT', 5000))
    print('=' * 60)
    print(' Portal FPP rodando!')
    print(f' Neste computador:  http://localhost:{porta}')
    print(' Em outro computador da rede: http://IP-DESTE-COMPUTADOR:%d' % porta)
    print(' Para parar: feche esta janela (ou Ctrl+C)')
    print('=' * 60)
    try:
        from waitress import serve
        serve(app, host='0.0.0.0', port=porta, threads=8)
    except ImportError:
        app.run(host='0.0.0.0', port=porta, debug=False, threaded=True)
