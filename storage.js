// Fotos enviadas pelos restaurantes.
// - Com BLOB_READ_WRITE_TOKEN (Vercel Blob): salva na nuvem e devolve a URL pública.
// - Sem a variável (local): salva em ./uploads e devolve /uploads/<arquivo>.
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, 'uploads');
const USE_BLOB = !!process.env.BLOB_READ_WRITE_TOKEN;

const IMAGE_EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'image/avif': '.avif' };

// Confere os primeiros bytes do arquivo: só passa imagem de verdade
function sniffImage(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.toString('ascii', 0, 4) === 'GIF8') return 'image/gif';
  if (buf.toString('ascii', 4, 8) === 'ftyp' && /avi[fs]/.test(buf.toString('ascii', 8, 12))) return 'image/avif';
  return null;
}

async function saveImage(file) {
  const type = sniffImage(file?.buffer);
  if (!type) {
    const err = new Error('Envie uma imagem (JPG, PNG, WEBP, GIF ou AVIF).');
    err.expose = true;
    throw err;
  }
  const name = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${IMAGE_EXT[type]}`;
  if (USE_BLOB) {
    const { put } = require('@vercel/blob');
    const blob = await put(`uploads/${name}`, file.buffer, { access: 'public', contentType: type, addRandomSuffix: false });
    return blob.url;
  }
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  await fs.promises.writeFile(path.join(UPLOAD_DIR, name), file.buffer);
  return `/uploads/${name}`;
}

async function removeImage(url) {
  if (!url) return;
  try {
    if (/^https:\/\/[^/]+\.blob\.vercel-storage\.com\//.test(url)) {
      if (USE_BLOB) await require('@vercel/blob').del(url);
    } else if (url.startsWith('/uploads/')) {
      await fs.promises.unlink(path.join(UPLOAD_DIR, path.basename(url)));
    }
    // outras URLs (ex.: fotos de exemplo do Unsplash) não são nossas: não apaga
  } catch (e) {
    console.warn('Não consegui apagar a imagem', url, e.message);
  }
}

module.exports = { saveImage, removeImage, UPLOAD_DIR, USE_BLOB };
