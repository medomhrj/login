[gemini-code-1796323210559.json](https://github.com/user-attachments/files/35829042/gemini-code-1796323210559.json)
[gemini-code-1796323199937.js](https://github.com/user-attachments/files/35829043/gemini-code-1796323199937.js)// Tiny proxy: keeps the Gemini API key on your computer, not inside the app.
// Run:  GEMINI_API_KEY=AIza... node server.js     (Node 18+)
const http = require('http');

const KEY = process.env.GEMINI_API_KEY;
const TOKEN = process.env.APP_TOKEN || '';
const PORT = process.env.PORT || 3000;
const MODEL = process.env.MODEL || 'gemini-2.5-flash';
const MIME_TYPE = process.env.IMAGE_MIME_TYPE || 'image/jpeg';

if (!KEY) {
  console.error('Set GEMINI_API_KEY');
  process.exit(1);
}

const FORMAT = 'أعد JSON فقط بلا أي نص آخر ولا علامات ```: {"name":"اسم الوجبة بالعربية","kcal":رقم صحيح,"protein":رقم صحيح بالغرام,"note":"جملة قصيرة بالعربية عن الكميات التي اعتمدتها"}';

const ask = (mode, ing) =>
  'أنت خبير تغذية. ' +
  (mode === 'ingredients'
    ? 'هذه مكونات الوجبة وكمياتها كما كتبها المستخدم: ' +
      ing +
      '. اعتمد هذه الكميات بالضبط، واستعن بالصورة لمعرفة طريقة التحضير، ثم احسب السعرات الحرارية الإجمالية والبروتين. '
    : 'انظر إلى صورة الوجبة وقدّر الكميات بنفسك، ثم احسب السعرات الحرارية الإجمالية والبروتين. ') +
  FORMAT;

http
  .createServer(async (req, res) => {
    const send = (c, o) => {
      res.writeHead(c, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(o));
    };

    if (req.method !== 'POST' || req.url !== '/estimate') {
      return send(404, { error: 'not found' });
    }
    if (TOKEN && req.headers['x-token'] !== TOKEN) {
      return send(401, { error: 'bad token' });
    }

    let body = '';
    for await (const c of req) {
      body += c;
      if (body.length > 8e6) return send(413, { error: 'too big' });
    }

    try {
      const { image, mode, ingredients } = JSON.parse(body);
      const base64Data = typeof image === 'string'
        ? image.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '')
        : '';

      const url = `[https://generativelanguage.googleapis.com/v1beta/models/$](https://generativelanguage.googleapis.com/v1beta/models/$){encodeURIComponent(MODEL)}:generateContent?key=${encodeURIComponent(KEY)}`;

      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inlineData: {
                    mimeType: MIME_TYPE,
                    data: base64Data,
                  },
                },
                {
                  text: ask(mode, ingredients || ''),
                },
              ],
            },
          ],
          generationConfig: {
            maxOutputTokens: 500,
            responseMimeType: 'application/json',
          },
        }),
      });

      const j = await r.json();
      if (!r.ok) throw new Error(JSON.stringify(j));

      const parts = j.candidates?.[0]?.content?.parts || [];
      const txt = parts.map((p) => p.text || '').join('');
      send(200, JSON.parse(txt.replace(/```json|```/g, '').trim()));
    } catch (e) {
      console.error(e.message);
      send(500, { error: 'failed' });
    }
  })
  .listen(PORT, () => console.log('Listening on ' + PORT));
