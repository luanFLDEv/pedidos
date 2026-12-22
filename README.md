# Quem Tá Aberto? — plataforma de delivery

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
- **Pedidos em tempo real (`/painel#pedidos`)**: quadro estilo cozinha (`Novos`, `Em preparo`, `Saiu / Pronto`), chegada automática (consulta a cada 5 s), aviso sonoro, cronômetro por comanda, impressão de comanda (`🖨`), link pro WhatsApp do cliente e histórico.
- **Cardápio (`/painel#cardapio`)**: categorias (criar, renomear, reordenar, excluir) e produtos com upload de foto (drag & drop + compressão WebP), preço promocional, destaque em 1 clique e disponibilidade.
- **Pizzas (`/painel#pizzas`)**: ativação do montador, regra de preço (maior valor ou média), tamanhos (fatias e máx. sabores) e sabores com foto e preço por tamanho.
- **Perfil (`/painel#perfil`)**: foto de perfil (logo), banner de fundo, link personalizado, entrega e informações da loja.
- **Horários (`/painel#horarios`)**: horário por dia da semana (suporta virada de meia-noite) + pausa imediata da loja.
- **Conta (`/painel#conta`)**: alteração de senha.

---

## Como rodar localmente

Requer **Node.js 22+**. Sem variáveis de ambiente, usa um Postgres embutido (PGlite) em `data/pg`, sem instalar nada.

```bash
npm install
npm run seed     # cria 6 lojas de exemplo com fotos
npm start        # http://localhost:3000
```

Lojas do `seed` (sem login por senha; só a Bella Napoli abre, pelo botão da demo):
- `demo@demo.com` — Burger da Esquina (`/loja/burger-da-esquina`)
- `pizza@demo.com` — Pizzaria Bella Napoli (`/loja/bella-napoli`, montador de pizzas ativo)
- `pastel@demo.com` — Pastel do Zé (`/loja/pastel-do-ze`)
- `churros@demo.com` — Churros da Praça (`/loja/churros-da-praca`)
- `salgados@demo.com` — Rei dos Salgados (`/loja/rei-dos-salgados`)
- `restaurante@demo.com` — Sabor da Casa Restaurante (`/loja/sabor-da-casa`, horário de almoço)

### Restaurante demo (sem cadastro)
Em `/entrar` há o botão **Entrar no restaurante demo**, que abre o painel da **Pizzaria Bella Napoli** (`pizza@demo.com`, ou `DEMO_EMAIL`), com montador de pizza e pedidos de exemplo.
Na demo ficam travados: trocar senha, enviar fotos, excluir itens e mudar o link da loja. A cada 12 h, no próximo acesso pelo botão, a demo volta ao original e os pedidos das lojas de exemplo são limpos.

### Personalização de marca
- **Nome da plataforma:** `window.BRAND` em `public/js/common.js`
- **Cor principal:** `--brand` em `public/css/base.css`

---

## Novidades da rodada 1
- **Vitrine:** busca por prato ("coxinha" mostra quem tem), filtros *Entrega grátis*, *Aberto de madrugada* e *Com promoção*, selo **Fecha em X min** e lista que se atualiza sozinha a cada minuto.
- **Loja:** status atualiza sem recarregar; aviso quando a sacola é de outra loja; pagamento deixado claro como **na entrega/retirada**; WhatsApp não abre mais sozinho (vira botão opcional); validação de WhatsApp com DDD, endereço com número, troco e loja que fechou; sem envio duplo.
- **Painel → Perfil → Divulgue sua loja:** link para copiar/mandar no WhatsApp, **QR Code** para baixar e imagem de **story “Aberto agora”** pronta (1080×1920).
- Favicon, imagem de compartilhamento (`public/og.png`) e descrições para Google/WhatsApp.

## Novidades da rodada 2
- **Lojas de exemplo** marcadas na vitrine e na loja ("Loja de exemplo", pedidos de teste), com o WhatsApp de testes (`DEMO_PHONE` em `db.js`) e sem endereço fictício. `HIDE_DEMO_STORES=1` esconde elas da vitrine quando houver lojas reais.
- **Demo sempre aberta** (24 h) para dar para testar a qualquer hora; horário `de == até` vale como 24 horas.
- **Montador de pizza:** com mais de um sabor vale sempre o **sabor mais caro**; **bordas/adicionais** cadastráveis no painel (Pizzas → Bordas e adicionais). O servidor confere sabores e adicionais.
- **Sacola:** item que esgotou ou foi pausado aparece marcado e trava o envio.
- **Story:** com a loja fechada mostra "Abre hoje às …" em vez de "Aberto agora".
- Marca **Quem Tá Aberto?**.

## Novidades da rodada 3
- **Compra:** pede o WhatsApp antes do nome. Se o número já fez pedido, o primeiro nome é preenchido sozinho (no mesmo aparelho, também o endereço). Nada do que foi digitado some quando a sacola muda.
- **WhatsApp:** ao fazer o pedido, ele é salvo no painel e o WhatsApp da loja abre com a mensagem pronta; o cliente só toca em enviar.
- **Valores:** se a loja mudar preço ou taxa com a sacola aberta, o cliente vê o novo total antes de enviar.
- **Vitrine:** só aparece loja com WhatsApp e item no cardápio. Loja nova começa fechada até definir os horários.
- **Painel:** botão para responder o cliente em cada etapa, desfazer, aviso de internet caída, som que repete até responder, histórico com detalhes, impressão e reabertura.
- **Lojas de exemplo:** não aceitam mais login por senha.

## Novidades da rodada 4
- **Pizza por tamanho:** a loja mostra Pequena, Média, Grande e Família; dentro de cada uma o cliente escolhe sabores, uma borda e os adicionais.
- **Promoção por sabor:** preço promocional por tamanho em cada sabor. Aparece em Promoções e já abre com o sabor marcado. Com mais de um sabor, vale o preço (já com promoção) do mais caro.

## Publicar na Vercel

O app roda na Vercel como **site estático (`public/`) + uma função (`api/index.js`)** que responde todas as rotas `/api/*`.

| Peça | Na Vercel | No computador (sem variáveis) |
|---|---|---|
| Banco | Postgres (`DATABASE_URL` ou `POSTGRES_URL`: Supabase ou Neon) | PGlite, um Postgres embutido em `data/pg` |
| Fotos | Vercel Blob (`BLOB_READ_WRITE_TOKEN`) | pasta `uploads/` |
| Pedidos ao vivo | painel consulta `/api/orders` a cada 5 s | igual |

As tabelas são criadas sozinhas no primeiro acesso.

**Passo a passo**
1. Importe o repositório na Vercel (Framework: *Other*; o `vercel.json` já define tudo).
2. **Storage → Create → Blob** e conecte ao projeto (cria `BLOB_READ_WRITE_TOKEN`).
3. **Storage → Postgres** (Neon ou Supabase) e conecte ao projeto (cria `DATABASE_URL`/`POSTGRES_URL`).
   - Supabase direto: use a *connection string* do **Transaction pooler** (porta 6543).
4. (Opcional) `SEED_DEMO=1` para criar as 6 lojas de exemplo na primeira visita se o banco estiver vazio.
5. (Opcional) `APP_TZ` (padrão `America/Sao_Paulo`) para o horário de abertura das lojas.
6. Faça o deploy.

> Plano Hobby da Vercel é só para uso não comercial. Para cobrar dos restaurantes, use o plano Pro.

## Segurança (resumo)
- O **preço de cada item é recalculado no servidor** a partir do cardápio (o navegador só informa o que foi escolhido: `prod-<id>` ou `pizza-<tamanho>-<sabores>`).
- Uploads só aceitam imagens de verdade (confere os primeiros bytes do arquivo), até 4 MB.
- Limite de tentativas por IP, guardado no banco: login/cadastro (20 a cada 15 min) e pedidos (15 a cada 10 min).
- Cookie de sessão `httpOnly`, `SameSite=Lax` e `Secure` em HTTPS.
