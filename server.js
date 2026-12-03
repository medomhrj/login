// Tiny proxy: keeps the Anthropic API key on your computer, not inside the app.
// Run:  ANTHROPIC_API_KEY=sk-ant-... node server.js     (Node 18+)
const http = require('http');
const KEY = process.env.ANTHROPIC_API_KEY, TOKEN = process.env.APP_TOKEN || '', PORT = process.env.PORT || 3000;
const MODEL = process.env.MODEL || 'claude-sonnet-5-5';
if (!KEY) { console.error('Set ANTHROPIC_API_KEY'); process.exit(1); }

const FORMAT = 'أعد JSON فقط بلا أي نص آخر ولا علامات ```: {"name":"اسم الوجبة بالعربية","kcal":رقم صحيح,"protein":رقم صحيح بالغرام,"note":"جملة قصيرة بالعربية عن الكميات التي اعتمدتها"}';
const ask = (mode, ing) => 'أنت خبير تغذية. ' + (mode === 'ingredients'
  ? 'هذه مكونات الوجبة وكمياتها كما كتبها المستخدم: ' + ing + '. اعتمد هذه الكميات بالضبط، واستعن بالصورة لمعرفة طريقة التحضير، ثم احسب السعرات الحرارية الإجمالية والبروتين. '
  : 'انظر إلى صورة الوجبة وقدّر الكميات بنفسك، ثم احسب السعرات الحرارية الإجمالية والبروتين. ') + FORMAT;

http.createServer(async (req, res) => {
  const send = (c, o) => { res.writeHead(c, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (req.method !== 'POST' || req.url !== '/estimate') return send(404, { error: 'not found' });
  if (TOKEN && req.headers['x-token'] !== TOKEN) return send(401, { error: 'bad token' });
  let body = ''; for await (const c of req) { body += c; if (body.length > 8e6) return send(413, { error: 'too big' }); }
  try {
    const { image, mode, ingredients } = JSON.parse(body);
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL, max_tokens: 500, messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } },
        { type: 'text', text: ask(mode, ingredients || '') }] }] }) });
    const j = await r.json(); if (!r.ok) throw new Error(JSON.stringify(j));
    const txt = j.content.filter(b => b.type === 'text').map(b => b.text).join('');
    send(200, JSON.parse(txt.replace(/```json|```/g, '').trim()));
  } catch (e) { console.error(e.message); send(500, { error: 'failed' }); }
}).listen(PORT, () => console.log('Listening on ' + PORT));
