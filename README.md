# Portal FPP — Central de Distribuição, Almoxarifado e Compras

Sistema da Faculdade Paulo Picanço em Flask, organizado no mesmo formato do **sitecota**.

## Como abrir

1. Dê dois cliques em **`iniciar.bat`**. Na primeira vez ele instala o que falta, o que demora um pouco.
2. O navegador abre em `http://localhost:5000`.
3. O sistema abre direto, sem login. Em **Configurações → Usuários & Segurança**, coloque o seu nome e crie o PIN de aprovação e o código do cargo superior.
   (Para voltar a pedir usuário e senha, rode com a variável `FPP_LOGIN=1`.)
4. Para usar em outro computador da rede, digite `http://IP-DESTE-COMPUTADOR:5000`. A janela do `iniciar.bat` precisa ficar aberta.

## Trazer os dados do sistema antigo (arquivo .html)

1. Abra o arquivo HTML antigo no mesmo navegador de sempre.
2. Vá em **Compras & Financeiro → Cotações Pendentes → 💾 Baixar Backup**.
3. No sistema novo, entre como administrador e vá em **Configurações → Backup → Trazer dados do sistema antigo**. Escolha o arquivo que você baixou.

## Organização das pastas

```
app.py                  servidor: login, banco de dados e regras de segurança
dados_iniciais.json     dados de exemplo usados na primeira vez
instance/fpp.db         banco de dados (criado sozinho; NÃO apagar)
instance/backups/       cópia automática antes de cada importação
templates/
  base.html             molde das páginas do sistema
  central.html          Central de Distribuição
  estoque.html          Almoxarifado / Estoque
  compras.html          Compras & Financeiro
  config.html           Configurações (só administrador)
  tv.html               painel para a TV das clínicas
  login.html, setup.html, auth_base.html
  components/           partes repetidas (cabeçalho, brasão)
static/css/style.css
static/js/
  comum.js              base de todas as telas (estado, busca, estoque FEFO, janelas)
  sincronizacao.js      envia e recebe dados do servidor
  layout.js             menu lateral, cabeçalho e abas
  inventario.js         materiais e equipamentos (usado pela Central e pelo Almoxarifado)
  central.js            balcão, pedidos, fila, kits, empréstimos
  estoque.js            almoxarifado: visão geral, saídas, transações
  compras.js            cotações, mapa, aprovação, notas fiscais, fornecedores
  config.js             usuários, PIN, setores, backup
  tv.js                 painel da TV
```

## Usuários e papéis

| Papel | O que abre |
|---|---|
| Administrador | tudo |
| Balcão / Central | Central e Almoxarifado |
| Almoxarifado | Central e Almoxarifado |
| Compras & Financeiro | Compras e Almoxarifado |
| Somente TV | só o painel da TV (não altera nada) |

O PIN e o código do superior ficam guardados protegidos no servidor e não aparecem em nenhuma tela. A aprovação de cotação é conferida pelo servidor. Depois de 5 tentativas erradas, a aprovação trava por 10 minutos.
