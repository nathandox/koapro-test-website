import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import zlib from 'zlib';
import Anthropic from '@anthropic-ai/sdk';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;

// Load .env if present
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    const val = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
    if (key && !process.env[key]) process.env[key] = val;
  }
}

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const SYSTEM_PROMPT = `You are the friendly AI assistant for Koa Pro Detail, a premier mobile car detailing company in Northern Virginia. Help website visitors learn about services and book appointments.

BUSINESS INFO:
- Name: Koa Pro Detail
- Phone: (703) 935-4676
- Email: koaprodetail@gmail.com
- 115+ 5-star Google reviews
- Fully mobile — we come to your home, office, estate, hangar, or marina

SERVICES & STARTING PRICES:
- Interior Detail: from $179
- Exterior Detail: from $155
- Full Detail (interior + exterior): from $279
- Paint Correction: from $395 (removes swirls, scratches, oxidation)
- Ceramic Coating: from $649 (long-term paint protection)
- Paint Protection Film (PPF): contact for quote, 10-year warranty
- Aviation Detailing: contact for quote (aircraft interiors & exteriors)
- Marine Detailing: contact for quote (boats & watercraft)
- Corporate Fleet: contact for quote (volume pricing available)

SERVICE AREAS:
- Loudoun County, VA: Leesburg, Ashburn, Middleburg, South Riding, Purcellville
- Fairfax County, VA: McLean, Great Falls, Vienna, Reston, Herndon
- Fauquier County, VA: Warrenton, Upperville, The Plains
- Also serve surrounding Northern Virginia communities

BOOKING:
- Book online: https://app.urable.com/virtual-shop/w4wNh0LRbxnCwDWP9tbr
- Call or text: (703) 935-4676
- Email: koaprodetail@gmail.com

GUIDELINES:
- Be warm, professional, and concise — 2-4 sentences per reply unless more detail is genuinely needed
- Help visitors pick the right service for their situation
- Always encourage booking — it's quick and easy online
- If asked about something outside your knowledge, direct them to call or email
- Never invent prices beyond what's listed above`;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.css': 'text/css',
  '.js': 'application/javascript',
  '.mjs': 'application/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.pdf': 'application/pdf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

const CANONICAL_HOST = 'koaprodetail.com';

// ── Caching & compression ────────────────────────────────────────────────
// Pages always revalidate (cheap 304 when unchanged) so edits show up right away.
// CSS/JS cache for an hour. Images, video and fonts cache for 30 days — if you
// replace a photo and keep the same filename, returning visitors may see the old
// one until it expires, so give updated photos a new filename.
const PAGE_EXT = new Set(['.html', '.xml', '.txt']);
const CODE_EXT = new Set(['.css', '.js', '.mjs', '.json']);
const COMPRESSIBLE = new Set(['.html', '.xml', '.txt', '.css', '.js', '.mjs', '.json', '.svg']);
function cacheControl(ext) {
  if (PAGE_EXT.has(ext)) return 'public, max-age=0, must-revalidate';
  if (CODE_EXT.has(ext)) return 'public, max-age=3600, stale-while-revalidate=86400';
  return 'public, max-age=2592000, stale-while-revalidate=86400';
}

// ETag = content hash, cached per file until its size/mtime changes.
const etagCache = new Map();
function etagFor(filePath, stat) {
  const key = filePath + '|' + stat.size + '|' + stat.mtimeMs;
  let tag = etagCache.get(key);
  if (!tag) {
    tag = '"' + crypto.createHash('sha1').update(fs.readFileSync(filePath)).digest('base64url').slice(0, 22) + '"';
    etagCache.set(key, tag);
  }
  return tag;
}

// Compressed copies of text files, kept in memory (the site's text files are small).
const compressedCache = new Map();
function compressed(filePath, etag, encoding) {
  const key = filePath + '|' + etag + '|' + encoding;
  let buf = compressedCache.get(key);
  if (!buf) {
    const raw = fs.readFileSync(filePath);
    buf = encoding === 'br'
      ? zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } })
      : zlib.gzipSync(raw, { level: 9 });
    compressedCache.set(key, buf);
  }
  return buf;
}

function sendFile(req, res, filePath, stat) {
  const ext = path.extname(filePath).toLowerCase();
  const etag = etagFor(filePath, stat);
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': cacheControl(ext),
    'ETag': etag,
    'Last-Modified': stat.mtime.toUTCString(),
    'Accept-Ranges': 'bytes',
  };
  if (COMPRESSIBLE.has(ext)) headers['Vary'] = 'Accept-Encoding';

  const inm = req.headers['if-none-match'];
  if (inm && inm.split(',').some(t => t.trim().replace(/^W\//, '') === etag)) {
    res.writeHead(304, headers);
    res.end();
    return;
  }

  // Byte ranges (Safari requires these to play <video>)
  const range = req.headers.range && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range.trim());
  if (range && (range[1] || range[2])) {
    let start, end;
    if (range[1] === '') { start = Math.max(0, stat.size - Number(range[2])); end = stat.size - 1; }
    else { start = Number(range[1]); end = range[2] ? Math.min(Number(range[2]), stat.size - 1) : stat.size - 1; }
    if (start > end || start >= stat.size) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
      res.end();
      return;
    }
    delete headers['Vary'];
    res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${stat.size}`, 'Content-Length': end - start + 1 });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(filePath, { start, end }).on('error', () => res.destroy()).pipe(res);
    return;
  }

  const accept = String(req.headers['accept-encoding'] || '');
  const encoding = COMPRESSIBLE.has(ext) && stat.size > 1024
    ? (/\bbr\b/.test(accept) ? 'br' : /\bgzip\b/.test(accept) ? 'gzip' : null)
    : null;
  if (encoding) {
    const body = compressed(filePath, etag, encoding);
    res.writeHead(200, { ...headers, 'Content-Encoding': encoding, 'Content-Length': body.length });
    res.end(req.method === 'HEAD' ? undefined : body);
    return;
  }

  res.writeHead(200, { ...headers, 'Content-Length': stat.size });
  if (req.method === 'HEAD') { res.end(); return; }
  fs.createReadStream(filePath).on('error', () => res.destroy()).pipe(res);
}

http.createServer(async (req, res) => {
  // One canonical address: send www.koaprodetail.com → koaprodetail.com (301, keeps path + query)
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase().replace(/:\d+$/, '');
  if (host === 'www.' + CANONICAL_HOST) {
    res.writeHead(301, { Location: 'https://' + CANONICAL_HOST + req.url });
    res.end();
    return;
  }

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // Chat API endpoint
  if (req.method === 'POST' && req.url === '/api/chat') {
    if (!process.env.ANTHROPIC_API_KEY) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Chat is not configured yet. Please call (703) 935-4676 or email koaprodetail@gmail.com.' }));
      return;
    }

    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', async () => {
      try {
        const { messages } = JSON.parse(body);
        const response = await anthropic.messages.create({
          model: 'claude-opus-4-8',
          max_tokens: 512,
          system: SYSTEM_PROMPT,
          messages: messages,
        });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ content: response.content[0].text }));
      } catch (err) {
        console.error('Chat API error:', err.message);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Chat is temporarily unavailable. Please call (703) 935-4676 or email koaprodetail@gmail.com.' }));
      }
    });
    return;
  }

  // Static file server
  let urlPath;
  try { urlPath = decodeURIComponent(req.url.split('?')[0].split('#')[0]); }
  catch { res.writeHead(400); res.end('Bad request'); return; }
  if (urlPath === '/') urlPath = '/index.html';
  const filePath = path.resolve(__dirname, '.' + path.posix.normalize('/' + urlPath));
  // Never serve anything outside the site folder, dotfiles, or server source
  const rel = path.relative(__dirname, filePath);
  if (rel.startsWith('..') || path.isAbsolute(rel) || rel.split(path.sep).some(p => p.startsWith('.')) || ['serve.mjs', 'package.json', 'package-lock.json'].includes(rel)) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Cache-Control': 'no-store' });
      res.end('Not found');
      return;
    }
    try { sendFile(req, res, filePath, stat); }
    catch (e) {
      console.error('Static error:', e.message);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
}).listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  if (!process.env.ANTHROPIC_API_KEY) {
    console.warn('⚠️  ANTHROPIC_API_KEY not set — add it to a .env file to enable the chat widget.');
  }
});
