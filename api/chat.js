const SITE_ORIGIN = 'https://momentum-planner-neon.vercel.app';
const PAGES_ORIGIN = 'https://quantum-shadow911.github.io';
const ALLOWED_ORIGINS = new Set([SITE_ORIGIN, PAGES_ORIGIN]);

function applyCors(req, res) {
  const origin = String(req.headers.origin || '');
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}
const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 8;
const recentRequests = new Map();

function rateLimited(ip, now) {
  const entry = recentRequests.get(ip);
  if (!entry || now - entry.startedAt >= WINDOW_MS) {
    recentRequests.set(ip, { startedAt: now, count: 1 });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_REQUESTS_PER_WINDOW;
}

function cleanMessages(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 12) return null;
  const result = [];
  for (const item of value) {
    if (!item || !['user', 'assistant'].includes(item.role) || typeof item.content !== 'string') return null;
    const content = item.content.trim();
    if (!content || content.length > 1800) return null;
    result.push({ role: item.role, content });
  }
  return result;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  applyCors(req, res);

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(405).json({ error: 'Use POST to send a chat message.' });
  }

  const requestOrigin = String(req.headers.origin || '');
  if (requestOrigin && !ALLOWED_ORIGINS.has(requestOrigin)) {
    return res.status(403).json({ error: 'This site is not allowed to use the chat service.' });
  }

  const forwardedFor = String(req.headers['x-forwarded-for'] || 'unknown');
  const ip = forwardedFor.split(',')[0].trim().slice(0, 80) || 'unknown';
  if (rateLimited(ip, Date.now())) {
    return res.status(429).json({ error: 'Please wait a minute before asking more questions.' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  if (!body || JSON.stringify(body).length > 12_000) {
    return res.status(413).json({ error: 'That message is too long. Please shorten it and try again.' });
  }

  const messages = cleanMessages(body.messages);
  if (!messages) return res.status(400).json({ error: 'Please send a short chat message and try again.' });

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) return res.status(503).json({ error: 'Groq is not connected yet. Add GROQ_API_KEY in Vercel and redeploy.' });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 22_000);
  try {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
        messages: [
          {
            role: 'system',
            content: 'You are Momentum, a kind, practical study buddy for a middle-school student. Explain ideas clearly in age-appropriate language, help the student learn instead of doing graded work for them, and keep replies focused. Do not ask for passwords, addresses, or other private information. You cannot see or change the student’s planner unless the student includes details in their message. Never claim you saved or changed a planner item.'
          },
          ...messages
        ],
        max_tokens: 600,
        temperature: 0.4
      }),
      signal: controller.signal
    });

    if (!response.ok) {
      if (response.status === 429) return res.status(429).json({ error: 'Groq is busy right now. Wait a minute, then try again.' });
      console.error('Groq request failed with status', response.status);
      return res.status(502).json({ error: 'Groq could not answer right now. Please try again.' });
    }

    const data = await response.json();
    const reply = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (typeof reply !== 'string' || !reply.trim()) return res.status(502).json({ error: 'Groq returned an empty reply. Please try again.' });
    return res.status(200).json({ reply: reply.trim().slice(0, 5000) });
  } catch (error) {
    if (error && error.name === 'AbortError') return res.status(504).json({ error: 'Groq took too long to answer. Please try again.' });
    console.error('Groq chat request failed.');
    return res.status(502).json({ error: 'Groq could not answer right now. Please try again.' });
  } finally {
    clearTimeout(timeout);
  }
}
