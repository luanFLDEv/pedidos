# Plataforma de Delivery — Vitrine (nome provisório)

Marketplace onde todos os restaurantes da região ficam no mesmo lugar. Quem tem fotos melhores, preços atrativos e **está aberto no momento** aparece primeiro para o cliente e leva o pedido.

---

## O que foi feito até aqui

### 1. Área do Restaurante (`/entrar` e `/painel`)
- **Cadastro e Login** (`/entrar`): criação de conta com nome do restaurante, e-mail e senha (criptografada com `crypto.scrypt` e salt único) e autenticação via cookie de sessão (`httpOnly`, duração de 30 dias).
- **Gestão de Cardápio** (`/painel#cardapio`):
  - **Categorias**: criar, renomear, reordenar e excluir categorias.
  - **Produtos**: criar, editar e excluir produtos com nome, descrição, preço, preço promocional (calculando automaticamente o percentual de desconto), porção ("serve X pessoas"), categoria, destaque e disponibilidade.
  - **Upload de imagens**: arrastar e soltar (drag & drop) ou selecionar arquivo, com compressão automática em WebP no navegador antes do envio.
  - **Ações rápidas**: marcar/desmarcar **⭐ Destaque** com 1 clique, ativar/pausar disponibilidade, busca por texto, filtros (`Todos`, `Destaques`, `Promoções`, `Pausados`) e resumo numérico.
- **Perfil da Loja** (`/painel#perfil`):
  - Upload e remoção de **foto de perfil (logo)** e **banner de fundo**, com prévia em tempo real.
  - Edição de nome, categoria, descrição, link personalizado (`/loja/:slug`), telefone/WhatsApp, endereço, taxa de entrega, pedido mínimo e tempo estimado de entrega.
- **Horários de Funcionamento** (`/painel#horarios`):
  - Configuração individual para os 7 dias da semana, com suporte a turnos que passam da meia-noite (ex.: `18:00` até `02:00`).
  - Botão de **pausar/abrir loja** no topo do painel para fechar imediatamente quando necessário.
- **Conta** (`/painel#conta`): visualização do e-mail de login e alteração de senha.

### 2. Vitrine Pública e Página da Loja (`/` e `/loja/:slug`)
- **Vitrine Principal (`/`)**:
  - Saudação dinâmica conforme o horário do dia.
  - Listagem de todos os restaurantes com **lojas abertas sempre no topo**, seguidas pelas fechadas.
  - Exibição de badge de status (`Aberto` / próximo horário de abertura), tempo de entrega, taxa (ou `Grátis`) e quantidade de promoções ativas.
  - Busca por nome/categoria e filtro por chips de categoria.
- **Página da Loja (`/loja/:slug`)**, inspirada no layout do iFood:
  - Banner de fundo, logo, nome, badge de aberto/fechado, tempo e taxa de entrega, pedido mínimo e modal **"Ver mais"** com endereço, telefone e tabela de horários da semana.
  - Barra de categorias fixa no topo que acompanha a rolagem da página + busca interna no cardápio.
  - Seção **Destaques** (cards grandes em carrossel horizontal) e seção **Promoções 🔥**.
  - Grade de produtos por categoria com preço promocional riscado, badge de desconto e modal de detalhes do produto com botão **"Pedir pelo WhatsApp"** (quando a loja está aberta e tem telefone cadastrado).

---

## Tecnologias e Estrutura

- **Back-end**: Node.js (22.13+), Express, Multer (uploads), `cookie-parser` e SQLite nativo (`node:sqlite`, sem necessidade de instalar banco externo).
- **Front-end**: HTML, CSS e JavaScript puro (sem etapa de build).

```text
├── server.js          # Servidor Express, rotas da API e páginas
├── db.js              # Schema SQLite (restaurants, sessions, categories, products)
├── hours.js           # Cálculo de aberto/fechado e próximo horário (inclui virada de meia-noite)
├── seed.js            # Script opcional para criar loja de demonstração
├── public/
│   ├── index.html     # Vitrine principal
│   ├── entrar.html    # Login e cadastro do restaurante
│   ├── painel.html    # Painel administrativo do restaurante
│   ├── loja.html      # Página pública da loja
│   ├── css/           # base.css, painel.css, loja.css
│   └── js/            # common.js, painel.js, loja.js
└── uploads/           # Imagens enviadas (ignoradas no git)
```

---

## Como rodar localmente

Requer **Node.js 22.13+**.

```bash
npm install
npm run seed     # (opcional) cria a loja demo: demo@demo.com / 123456
npm start        # inicia em http://localhost:3000
```

Para desenvolvimento com reload automático:
```bash
npm run dev
```

### Personalização de marca
- **Nome da plataforma**: altere `window.BRAND` em `public/js/common.js`.
- **Cor principal**: altere a variável `--brand` em `public/css/base.css`.

---

## Rotas principais

| Rota | Descrição |
|---|---|
| `GET /` | Vitrine pública de restaurantes |
| `GET /entrar` | Login e cadastro de restaurantes |
| `GET /painel` | Painel de gestão do restaurante (requer login) |
| `GET /loja/:slug` | Cardápio público da loja |
| `POST /api/auth/register` | Cadastro de restaurante |
| `POST /api/auth/login` | Login |
| `POST /api/auth/logout` | Logout |
| `GET / PUT /api/me` | Dados e configurações do restaurante logado |
| `POST / DELETE /api/me/logo` | Upload/remoção da foto de perfil |
| `POST / DELETE /api/me/banner` | Upload/remoção do banner de fundo |
| `GET / POST / PUT / DELETE /api/categories` | CRUD e reordenação de categorias |
| `GET / POST / PUT / DELETE /api/products` | CRUD de produtos (com upload de imagem) |
| `GET /api/public/restaurants` | Lista pública de restaurantes (abertos primeiro) |
| `GET /api/public/restaurants/:slug` | Dados públicos e cardápio de uma loja |
