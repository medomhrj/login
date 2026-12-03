// Gemini API proxy: keeps your Gemini API key on the server, not in the app.
// Windows PowerShell:
//   $env:GEMINI_API_KEY="your-gemini-api-key"; node server.js
// macOS / Linux:
//   GEMINI_API_KEY="your-gemini-api-key" node server.js
// Node.js 18+ is required.

const http = require('http');

const KEY = process.env.GEMINI_API_KEY;
const TOKEN = process.env.APP_TOKEN || '';
const PORT = process.env.PORT || 3000;
const MODEL = process.env.MODEL || 'gemini-2.5-flash';

if (!KEY) {
  console.error('Missing GEMINI_API_KEY environment variable.');
  process.exit(1);
}

const FORMAT =
  'أعد JSON فقط بلا أي نص آخر ولا علامات Markdown، وبالشكل التالي: ' +
  '{"name":"اسم الوجبة بالعربية","kcal":رقم صحيح,"protein":رقم صحيح بالغرام,"note":"جملة قصيرة بالعربية عن الكميات التي اعتمدتها"}';

const ask = (mode, ingredients) =>
  'أنت خبير تغذية. ' +
  (mode === 'ingredients'
    ? 'هذه مكونات الوجبة وكمياتها كما كتبها المستخدم: ' +
      ingredients +
      '. اعتمد هذه الكميات بالضبط، واستعن بالصورة لمعرفة طريقة التحضير، ثم احسب السعرات الحرارية الإجمالية والبروتين. '
    : 'انظر إلى صورة الوجبة وقدّر الكميات بنفسك، ثم احسب السعرات الحرارية الإجمالية والبروتين. ') +
  FORMAT;

const server = http.createServer(async (req, res) => {
  const send = (status, data) => {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
    });
    res.end(JSON.stringify(data));
  };

  if (req.method !== 'POST' || req.url !== '/estimate') {
    return send(404, { error: 'not found' });
  }

  if (TOKEN && req.headers['x-token'] !== TOKEN) {
    return send(401, { error: 'bad token' });
  }

  try {
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 8e6) {
        return send(413, { error: 'too big' });
      }
    }

    const { image, mode, ingredients } = JSON.parse(body || '{}');

    if (!image) {
      return send(400, { error: 'image is required' });
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': KEY,
        },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inline_data: {
                    mime_type: 'image/jpeg',
                    data: image,
                  },
                },
                {
                  text: ask(mode, ingredients || ''),
                },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            maxOutputTokens: 500,
          },
        }),
      }
    );

    const result = await response.json();

    if (!response.ok) {
      console.error('Gemini API error:', result);
      return send(502, { error: 'Gemini API request failed' });
    }

    const text = (result.candidates?.[0]?.content?.parts || [])
      .filter((part) => typeof part.text === 'string')
      .map((part) => part.text)
      .join('')
      .trim();

    if (!text) {
      console.error('Gemini returned no text:', result);
      return send(502, { error: 'Gemini returned an empty response' });
    }

    const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    return send(200, JSON.parse(cleaned));
  } catch (error) {
    console.error('Request failed:', error.message);
    return send(500, { error: 'failed' });
  }
});

server.listen(PORT, () => {
  console.log(`Gemini calorie server listening on port ${PORT}`);
});
