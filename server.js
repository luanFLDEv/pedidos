// Servidor local (no computador). Na Vercel quem responde é api/index.js.
const app = require('./app');
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`\n  ▶ Servidor rodando em http://localhost:${PORT}\n`));
