# Contexto do Projeto (para IA)

> Leia este arquivo para entender a ideia de negócio, tudo o que já existe pronto no sistema e como o código está organizado.

---

## 1. A ideia do site (proposta de valor)

**Problema que resolve:**
*Como um cliente que ainda não está acostumado a comprar com você te encontra?*

A plataforma coloca **você e seus concorrentes da região no mesmo lugar** (uma vitrine única de restaurantes e lanchonetes).
O diferencial de quem vende mais ali dentro é simples e visual:
1. **Quem está aberto aparece primeiro** — se está cedo ou tarde da noite e o cliente vê que você está aberto naquela hora, é com você que ele faz o pedido.
2. **Quem se destaca visualmente leva o cliente** — fotos bonitas dos produtos, banner caprichado, logo, destaques no topo e preços/promoções atrativos fazem o cliente escolher a sua loja mesmo nunca tendo comprado antes.

*Nome da plataforma:* **Quem Tá Aberto?** (definido em `window.BRAND`, `public/js/common.js`; cor em `public/css/base.css`).

---

## 2. Tudo o que o sistema já faz hoje

### A. Vitrine Pública (`/`)
- Saudação dinâmica conforme o horário do dia (madrugada, café, almoço, lanche, jantar).
- **Ordenação automática:** lojas **abertas agora** aparecem no topo; lojas fechadas aparecem abaixo com o próximo horário de abertura (ex.: *"Abre amanhã às 10:30"*).
- Mostra logo, categoria, tempo de entrega, taxa (ou `Grátis`), status e quantidade de promoções ativas.
- Busca por nome/categoria e filtro por chips de categoria.
- CTA para restaurantes se cadastrarem.

### B. Página Pública da Loja (`/loja/:slug`) — estilo iFood
- **Cabeçalho da loja:** banner de fundo, logo circular, selo `Aberto agora` / `Fechado`, tempo de entrega, taxa, pedido mínimo, descrição e modal **"Ver mais"** (endereço, telefone e tabela de horários da semana).
- **Navegação de categorias fixa no topo** (`Destaques`, `Pizzas 🍕`, `Promoções 🔥`, categorias do cardápio) que acompanha a rolagem da página e permite **arrastar para o lado** (toque no mobile e clique+arraste ou rodinha do mouse no PC), além de busca interna no cardápio.
- **Destaques:** grade fixa com **no máximo 4 itens** — no mobile aparece em bloco **2×2** (sem carrossel lateral); no desktop em 4 colunas.
- **Promoções 🔥:** seção automática com todos os itens em oferta, preço riscado e selo de `%` de desconto.
- **Montador de Pizzas Multi-Sabores:** quando ativado pela pizzaria, o cliente escolhe o tamanho (ex.: `Pequena`, `Média`, `Grande`, `Família`), vê quantas fatias e quantos sabores cada tamanho permite, combina os sabores com fração automática (`½`, `⅓`, `¼`) e o preço é calculado em tempo real (pelo sabor de maior valor; cada sabor pode ter preço promocional por tamanho; uma borda por pizza e adicionais livres).
- **Sacola (`Sua sacola`):**
  - Persiste em `localStorage`.
  - **Regra de 1 estabelecimento por vez:** se o cliente tentar adicionar item de outra loja, aparece um modal perguntando se quer limpar a sacola anterior ou manter.
  - Botão no cabeçalho + barra fixa inferior no mobile.
  - Ajuste de quantidade, observação por item, escolha entre **Entrega** ou **Retirar na loja** (zera taxa na retirada), validação de pedido mínimo, dados do cliente (nome, WhatsApp, endereço), forma de pagamento (**Pix**, **Cartão**, **Dinheiro** com troco) e observação geral.
  - **Envio duplo:** ao finalizar, o pedido é **salvo no painel** e **abre o WhatsApp da loja** com o resumo pronto (o cliente toca em enviar; não usa a API do WhatsApp).
  - Pede o WhatsApp antes do nome; `POST /api/public/customer` devolve só o primeiro nome de quem já pediu.

### C. Área do Restaurante (`/entrar` e `/painel`)
- **Restaurante demo (`/entrar`):** botão que entra na Pizzaria Bella Napoli (`pizza@demo.com`) sem cadastro, com pedidos de exemplo e reset automático a cada 12 h (`resetDemo` em `seed.js`); senha, fotos, exclusões e link da loja ficam travados (`noDemo` em `app.js`).
- **Login e Cadastro (`/entrar`):** e-mail e senha (hash `scrypt` + salt) com sessão em cookie `httpOnly` (30 dias).
- **Pedidos (`/painel#pedidos`) — tela inicial do painel:**
  - **Quadro estilo cozinha** com 3 colunas (`Novos`, `Em preparo`, `Saiu / Pronto`) e comandas individuais com código (`#1001`), etiqueta `ENTREGA` / `RETIRADA`, cronômetro ao vivo, link direto para o WhatsApp do cliente, observações e **botão de imprimir comanda (`🖨`)** formatado para impressora térmica.
  - **Quase tempo real:** o painel consulta os pedidos a cada 5 s e novos pedidos chegam sem recarregar a página, com **aviso sonoro** (botão para ligar/desligar) e badge vermelho na sidebar.
  - Fluxo de status: `Aceitar` → `Saiu p/ entrega` / `Pronto p/ retirar` → `Entregue` / `Cliente retirou` (ou `Recusar`).
  - Aba **Histórico** (concluídos e cancelados) + resumo do dia (`Hoje: X pedidos · R$ Y`).
- **Cardápio (`/painel#cardapio`):**
  - CRUD de categorias (criar, renomear, reordenar, excluir).
  - CRUD de produtos com upload de foto (drag & drop com compressão automática para WebP no navegador), preço, preço promocional com `%` automática, porção ("serve X pessoas"), ⭐ destaque em 1 clique e toggle de disponibilidade.
  - Busca, filtros (`Todos`, `Destaques`, `Promoções`, `Pausados`) e resumo numérico.
- **Pizzas (`/painel#pizzas`):**
  - Ativar/desativar montador de pizzas na loja e escolher regra de cobrança (maior valor ou média).
  - CRUD de **Tamanhos** (nome, fatias, máximo de sabores).
  - CRUD de **Sabores** (nome, categoria, descrição, foto, preço por tamanho, disponibilidade).
- **Perfil da loja (`/painel#perfil`):**
  - Upload/remoção de **foto de perfil (logo)** e **banner de fundo** com prévia ao vivo.
  - Nome, categoria, descrição, slug personalizado (`/loja/:slug`), telefone/WhatsApp, endereço, taxa de entrega, pedido mínimo e tempo estimado.
- **Horários (`/painel#horarios`):**
  - Horário por dia da semana com suporte a virada de meia-noite (ex.: `18:00` → `02:00`).
  - Switch rápido no topo do painel para pausar/abrir a loja imediatamente.
- **Conta (`/painel#conta`):** visualização do e-mail e alteração de senha.

---

## 3. Arquitetura e Stack (para IA desenvolvedora)

- **Hospedagem:** Vercel. `public/` é servido como site estático e `api/index.js` (Express) responde `/api/*` (ver `vercel.json`).
- **Runtime:** Node.js 22+, Express 5, Multer (upload em memória), `cookie-parser`.
- **Banco:** Postgres via `pg` (`DATABASE_URL`/`POSTGRES_URL`, Supabase ou Neon). Localmente, sem variável, usa PGlite em `data/pg`. Tabelas criadas automaticamente em `db.js`.
- **Fotos:** Vercel Blob (`BLOB_READ_WRITE_TOKEN`) ou `uploads/` local (`storage.js`).
- **Front-end:** HTML, CSS e JS puro em `public/` (sem frameworks ou bundler).
- **Arquivos principais:**
  - `app.js` — API REST inteira (auth, perfil, cardápio, pizzas, pedidos, vitrine).
  - `server.js` — sobe o `app.js` localmente; `api/index.js` — entrada na Vercel.
  - `db.js` — conexão e tabelas `restaurants`, `sessions`, `categories`, `products`, `pizza_sizes`, `pizza_flavors`, `orders`, `rate_limits`.
  - `storage.js` — salvar/apagar imagens (confere o tipo real do arquivo).
  - `hours.js` — aberto/fechado no fuso `APP_TZ` (padrão America/Sao_Paulo), com turnos que passam da meia-noite.
  - `seed.js` — 6 lojas de exemplo com fotos do Unsplash (sem login por senha); `npm run seed` ou `SEED_DEMO=1` na Vercel.
  - `public/index.html`, `public/entrar.html`, `public/loja.html` + `js/loja.js`, `public/painel.html` + `js/painel.js`, `js/common.js` + `css/base.css`.
- **Regra importante:** preço dos pedidos é sempre recalculado no servidor (`priceOrderItem` em `app.js`).

## 3.1 Foco do produto
O foco é a **vitrine de quem está aberto agora** (descoberta). Pedido pelo site e acompanhamento no painel são um **adicional**, não o centro.

## 4. O que ainda não existe (próximos passos naturais)

- Adicionais / complementos genéricos para produtos comuns (ex.: bacon extra, ponto da carne, borda recheada de pizza).
- Pagamento online integrado (Pix automático / cartão online).
- Busca por bairro, CEP ou geolocalização / raio de entrega.
- Cupons de desconto e avaliações de clientes.
- Acompanhamento de status do pedido pelo cliente em tempo real.
