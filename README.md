# Plataforma de Delivery — Vitrine (nome provisório)

Marketplace onde todos os restaurantes da região ficam no mesmo lugar. Quem tem fotos melhores, preços atrativos e **está aberto no momento** aparece primeiro para o cliente e leva o pedido.

> Para um resumo completo da ideia de negócio, funcionalidades e arquitetura pronto para IA ler, veja [CONTEXTO_IA.md](./CONTEXTO_IA.md).

---

## O que já está pronto

### 1. Vitrine Pública e Página da Loja (`/` e `/loja/:slug`)
- **Vitrine (`/`)**: lista de restaurantes com **lojas abertas sempre no topo**, filtro por categoria, busca e contagem de promoções.
- **Página da Loja (`/loja/:slug`)**, no estilo iFood:
  - Banner, logo, status `Aberto agora` / próximo horário, entrega, pedido mínimo e modal "Ver mais".
  - Barra de categorias fixa que acompanha a rolagem (arrastável no mobile e no PC) + busca no cardápio.
  - **Destaques** em grade fixa (até 4 itens: **2×2 no mobile**, 4 colunas no desktop) e seção **Promoções 🔥**.
  - **Montador de Pizzas multi-sabores**: escolha de tamanho, limite de sabores por tamanho, frações automáticas (`½`, `⅓`, `¼`) e preço calculado em tempo real.
  - **Sacola (`Sua sacola`)**: trava de 1 estabelecimento por vez, entrega ou retirada, pagamento (`Pix`, `Cartão`, `Dinheiro` com troco), validação de pedido mínimo, **envio direto para o painel do restaurante + resumo no WhatsApp**.

### 2. Área do Restaurante (`/entrar` e `/painel`)
- **Pedidos em tempo real (`/painel#pedidos`)**: quadro estilo cozinha (`Novos`, `Em preparo`, `Saiu / Pronto`), chegada ao vivo via SSE, aviso sonoro, cronômetro por comanda, impressão de comanda (`🖨`), link pro WhatsApp do cliente e histórico.
- **Cardápio (`/painel#cardapio`)**: categorias (criar, renomear, reordenar, excluir) e produtos com upload de foto (drag & drop + compressão WebP), preço promocional, destaque em 1 clique e disponibilidade.
- **Pizzas (`/painel#pizzas`)**: ativação do montador, regra de preço (maior valor ou média), tamanhos (fatias e máx. sabores) e sabores com foto e preço por tamanho.
- **Perfil (`/painel#perfil`)**: foto de perfil (logo), banner de fundo, link personalizado, entrega e informações da loja.
- **Horários (`/painel#horarios`)**: horário por dia da semana (suporta virada de meia-noite) + pausa imediata da loja.
- **Conta (`/painel#conta`)**: alteração de senha.

---

## Como rodar localmente

Requer **Node.js 22.13+** (usa SQLite nativo `node:sqlite`, sem instalar banco).

```bash
npm install
npm run seed     # cria 6 lojas de exemplo com fotos (senha: 123456)
npm start        # http://localhost:3000
```

Lojas do `seed` (todas com senha `123456`):
- `demo@demo.com` — Burger da Esquina (`/loja/burger-da-esquina`)
- `pizza@demo.com` — Pizzaria Bella Napoli (`/loja/bella-napoli`, montador de pizzas ativo)
- `pastel@demo.com` — Pastel do Zé (`/loja/pastel-do-ze`)
- `churros@demo.com` — Churros da Praça (`/loja/churros-da-praca`)
- `salgados@demo.com` — Rei dos Salgados (`/loja/rei-dos-salgados`)
- `restaurante@demo.com` — Sabor da Casa Restaurante (`/loja/sabor-da-casa`, horário de almoço)

### Personalização de marca
- **Nome da plataforma:** `window.BRAND` em `public/js/common.js`
- **Cor principal:** `--brand` em `public/css/base.css`

---

## Publicar online

O sistema precisa de um servidor Node **sempre ligado** com **disco persistente** (SQLite + fotos enviadas + pedidos em tempo real via SSE).
Por isso **não roda na Vercel/Netlify** (funções serverless apagam o disco e cortam conexões longas).

Hospedagens que servem: **Railway**, **Render** (com Disk) ou **Fly.io** (com Volume). Use o `Dockerfile` do repositório e:

1. Crie um volume/disco montado em **`/data`**.
2. Variáveis de ambiente (já definidas no Dockerfile):
   - `DATA_DIR=/data/db` — onde fica o `app.db`
   - `UPLOAD_DIR=/data/uploads` — fotos enviadas
   - `PORT` — a hospedagem costuma definir sozinha
3. (Opcional) Para ter as lojas de exemplo, rode uma vez no console do servidor: `node seed.js`.

## Segurança (resumo)
- O **preço de cada item é recalculado no servidor** a partir do cardápio (o navegador só informa o que foi escolhido: `prod-<id>` ou `pizza-<tamanho>-<sabores>`).
- Uploads só aceitam imagens; a extensão vem do tipo da imagem e `/uploads` só serve `.jpg/.png/.webp/.gif/.avif`.
- Limite de tentativas por IP no login/cadastro (20 a cada 15 min) e nos pedidos (15 a cada 10 min).
- Cookie de sessão `httpOnly`, `SameSite=Lax` e `Secure` quando acessado por HTTPS.
