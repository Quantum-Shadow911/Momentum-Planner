const SITE_ORIGIN = 'https://momentum-planner-neon.vercel.app';
const SYSTEM_PROMPT = 'You are Momentum, a kind, practical study buddy for a middle-school student. Explain ideas clearly in age-appropriate language, help the student learn instead of doing graded work for them, and keep replies focused. Do not ask for passwords, addresses, or other private information. You cannot see or change the student’s planner unless the student includes details in their message. Never claim you saved or changed a planner item.';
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
/* v2.12.0: raised from 8 to 20 - Velocity speaking mode makes one small
   request per spoken answer, which can legitimately exceed 8/min. */
const MAX_REQUESTS_PER_WINDOW = 20;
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
  for (let i = 0; i < value.length; i++) {
    const item = value[i];
    if (!item || !['user', 'assistant', 'system'].includes(item.role) || typeof item.content !== 'string') return null;
    /* v2.12.0 BUG FIX: feature prompts (practice sets, graded replies) send
       their formatting instructions as a system role. That used to be rejected
       here, which made those AI calls fail with 400 every single time - this
       was the real reason "AI flashcards are not working". A system message is
       now allowed, but only in first position. */
    if (item.role === 'system' && i !== 0) return null;
    const content = item.content.trim();
    /* v2.15.2: raised from 1800 to 4000 - the study features paste real notes
       into one message, and 1800 silently 400'd anything longer. The 12 KB
       whole-body cap still bounds abuse. */
    if (!content || content.length > 4000) return null;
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

  /* v2.15.2: the study features ask for a whole JSON array (quiz questions or
     flashcards) in one reply. 600 tokens truncated that mid-array, which made
     every "research this topic" request fail with an invalid JSON error.
     Clients can now request a bigger budget, still tightly capped. */
  const requestedTokens = Number(body.maxTokens);
  const maxTokens = Number.isFinite(requestedTokens) ? Math.min(Math.max(Math.round(requestedTokens), 200), 2500) : 600;

  /* v2.12.0: provider chain with failover - Groq first (if a key exists),
     then the student's OpenAI key. If the first provider is rate-limited
     (429) or rejects the key (401/403), the next one gets a try instead of
     failing the request. */
  const groqKey = process.env.GROQ_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;
  const candidates = [];
  if (groqKey) {
    candidates.push({
      url: 'https://api.groq.com/openai/v1/chat/completions',
      key: groqKey,
      model: process.env.GROQ_MODEL || 'openai/gpt-oss-20b',
      name: 'Groq'
    });
  }
  if (openaiKey) {
    candidates.push({
      url: 'https://api.openai.com/v1/chat/completions',
      key: openaiKey,
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
      name: 'OpenAI'
    });
  }
  if (!candidates.length) {
    return res.status(503).json({ error: 'The AI helper is not connected yet. Add GROQ_API_KEY or OPENAI_API_KEY in Vercel and redeploy.' });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 22_000);
  let lastStatus = 502;
  let lastBody = '';
  try {
    for (let i = 0; i < candidates.length; i++) {
      const provider = candidates[i];
      const isLast = i === candidates.length - 1;
      let response;
      try {
        response = await fetch(provider.url, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${provider.key}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: provider.model,
            messages: [
              { role: 'system', content: SYSTEM_PROMPT },
              ...messages
            ],
            max_tokens: maxTokens,
            temperature: 0.4
          }),
          signal: controller.signal
        });
      } catch (error) {
        if (error && error.name === 'AbortError') {
          return res.status(504).json({ error: 'The AI took too long to answer. Please try again.' });
        }
        lastStatus = 502;
        continue; /* network error: try the next provider if there is one */
      }

      if (!response.ok) {
        lastStatus = response.status;
        try {
          const errText = await response.text();
          if (typeof errText === 'string') lastBody = errText;
        } catch (_) { /* body unreadable: keep going */ }
        console.error(provider.name + ' request failed with status', response.status);
        if ((response.status === 429 || response.status === 401 || response.status === 403) && !isLast) {
          continue; /* provider busy or key rejected: fail over */
        }
        break;
      }

      const data = await response.json();
      const reply = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      if (typeof reply !== 'string' || !reply.trim()) {
        lastStatus = 502;
        continue;
      }
      return res.status(200).json({ reply: reply.trim().slice(0, 5000) });
    }

    /* v2.12.1: OpenAI answers 429 BOTH when it is momentarily rate-limited
       AND when the key's quota/billing is exhausted (insufficient_quota).
       Those need very different messages for a student, so peek at the body. */
    if (lastStatus === 429) {
      if (/insufficient_quota|quota|billing|exceeded your current/i.test(lastBody)) {
        return res.status(429).json({ error: 'The AI key has run out of free credit. Add a small amount of credit (or a payment method) at platform.openai.com, or add a GROQ_API_KEY instead, then redeploy.' });
      }
      return res.status(429).json({ error: 'The AI is busy right now. Wait a minute, then try again.' });
    }
    if (lastStatus === 401 || lastStatus === 403) return res.status(502).json({ error: 'The AI key was rejected. Check the key in Vercel and redeploy.' });
    return res.status(502).json({ error: 'The AI could not answer right now. Please try again.' });
  } finally {
    clearTimeout(timeout);
  }
}
