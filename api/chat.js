const SITE_ORIGIN = 'https://momentum-planner-neon.vercel.app';
const SYSTEM_PROMPT = 'You are Velocity, a kind, practical study coach for a middle-school student. Explain ideas clearly in age-appropriate language, help the student learn instead of doing graded work for them, and keep replies focused. Do not ask for passwords, addresses, or other private information. You cannot see or change the student’s planner unless the student includes details in their message. Never claim you saved or changed a planner item.';
const PAGES_ORIGIN = 'https://quantum-shadow911.github.io';
/* v2.16.1: screenshot mode - a Google Classroom screenshot is sent alongside
   the prompt and read by a vision model (Groq's qwen/qwen3.8-27b; the earlier
   llama-4-scout default was shut down on 2026-07-17, which broke every
   screenshot with model_not_found), replying with a JSON list of assignments
   for the student to check before saving. */
const VISION_SYSTEM_PROMPT = 'You read screenshots of Google Classroom or a similar school app. Extract every visible assignment that is not already turned in. Reply with ONLY a JSON array, no other text, each item exactly like {"title":"assignment title","className":"course name or empty","due":"YYYY-MM-DD or null","missing":true or false}. Resolve relative dates using the dates mentioned in the message. Never invent assignments that are not visible in the screenshot.';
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
   request per spoken answer, which can legitimately exceed 8/min.
   v2.17.0: the fixed-window counter was replaced with a true sliding window
   (a burst at the end of one minute no longer doubles into the next), plus a
   per-IP daily quota to stop runaway scripts. Both caps are tuned with env
   vars on the server; keys and quotas are never sent to the client. */
const MAX_REQUESTS_PER_WINDOW = Math.max(5, Math.min(120, Number(process.env.AI_RATE_LIMIT_PER_MIN) || 20));
const MAX_REQUESTS_PER_DAY = Math.max(20, Math.min(10_000, Number(process.env.AI_DAILY_LIMIT) || 400));
const recentRequests = new Map();
const dailyRequests = new Map();
let lastSweep = 0;

function sweep(now) {
  if (now - lastSweep < WINDOW_MS) return;
  lastSweep = now;
  const today = new Date(now).toISOString().slice(0, 10);
  for (const [ip, entry] of recentRequests) {
    entry.times = (entry.times || []).filter(ts => now - ts < WINDOW_MS);
    if (!entry.times.length) recentRequests.delete(ip);
  }
  for (const [ip, entry] of dailyRequests) {
    if (entry.day !== today) dailyRequests.delete(ip);
  }
}

function rateLimited(ip, now) {
  sweep(now);
  const today = new Date(now).toISOString().slice(0, 10);
  const dayEntry = dailyRequests.get(ip);
  if (!dayEntry || dayEntry.day !== today) {
    dailyRequests.set(ip, { day: today, count: 1 });
  } else {
    dayEntry.count += 1;
    if (dayEntry.count > MAX_REQUESTS_PER_DAY) return 'daily';
  }
  const entry = recentRequests.get(ip) || { times: [] };
  entry.times.push(now);
  recentRequests.set(ip, entry);
  if (entry.times.length > MAX_REQUESTS_PER_WINDOW) return 'minute';
  return null;
}

/* v2.15.3: the provider's own error text (rate-limit detail, unknown model,
   bad request) is the only clue for a failing AI call, so surface a short
   sanitized slice of it to the student instead of a dead-end message. */
function shortHint(text) {
  const flat = String(text || '').replace(/\s+/g, ' ').trim();
  return flat ? flat.slice(0, 160) : '';
}

function cleanImage(value) {
  if (typeof value !== 'string') return null;
  if (!/^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(value)) return null;
  if (value.length > 900_000) return null;
  return value;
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
  const limitHit = rateLimited(ip, Date.now());
  if (limitHit === 'minute') {
    return res.status(429).json({ error: 'Please wait a minute before asking more questions.' });
  }
  if (limitHit === 'daily') {
    return res.status(429).json({ error: 'You have used your AI questions for today. Come back tomorrow, or ask your teacher to raise the limit.' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  const rawImage = body && body.image != null ? body.image : null;
  const bodyCap = rawImage != null ? 1_500_000 : 12_000;
  if (!body || JSON.stringify(body).length > bodyCap) {
    return res.status(413).json({ error: 'That message is too long. Please shorten it and try again.' });
  }

  const messages = cleanMessages(body.messages);
  if (!messages) return res.status(400).json({ error: 'Please send a short chat message and try again.' });

  const image = typeof rawImage === 'string' ? cleanImage(rawImage) : null;
  if (rawImage != null && !image) {
    return res.status(400).json({ error: 'That image could not be read. Use a PNG or JPEG screenshot and try again.' });
  }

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
      model: image ? (process.env.GROQ_VISION_MODEL || 'qwen/qwen3.8-27b') : (process.env.GROQ_MODEL || 'openai/gpt-oss-20b'),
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

  const requestMessages = [
    { role: 'system', content: image ? VISION_SYSTEM_PROMPT : SYSTEM_PROMPT },
    ...messages
  ];
  if (image) {
    let userIdx = -1;
    for (let i = requestMessages.length - 1; i >= 0; i--) {
      if (requestMessages[i].role === 'user') { userIdx = i; break; }
    }
    const target = requestMessages[userIdx >= 0 ? userIdx : requestMessages.length - 1];
    target.content = [
      { type: 'text', text: typeof target.content === 'string' ? target.content : '' },
      { type: 'image_url', image_url: { url: image } }
    ];
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 22_000);
  let lastStatus = 502;
  let lastBody = '';
  let lastHint = '';
  try {
    for (let i = 0; i < candidates.length; i++) {
      const provider = candidates[i];
      /* v2.15.3: Groq's gpt-oss models are reasoning models. At the default
         reasoning effort they can spend the entire token budget "thinking"
         and return an EMPTY reply - the study features' JSON arrays made this
         near-certain, and it looked like a dead server to the student. Their
         structured tasks don't need deep reasoning, so keep it low. */
      const extra = /gpt-oss|qwen/i.test(provider.model) ? { reasoning_effort: 'low' } : {};
      for (let attempt = 0; attempt < 2; attempt++) {
        const budget = attempt === 0 ? maxTokens : Math.min(maxTokens * 2, 4000);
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
              messages: requestMessages,
              max_tokens: budget,
              temperature: 0.4,
              ...extra
            }),
            signal: controller.signal
          });
        } catch (error) {
          if (error && error.name === 'AbortError') {
            return res.status(504).json({ error: 'The AI took too long to answer. Please try again.' });
          }
          lastStatus = 502;
          break; /* network error: try the next provider if there is one */
        }

        if (!response.ok) {
          lastStatus = response.status;
          try {
            const errText = await response.text();
            if (typeof errText === 'string') { lastBody = errText; lastHint = shortHint(errText); }
          } catch (_) { /* body unreadable: keep going */ }
          console.error(provider.name + ' request failed with status', response.status);
          break; /* v2.15.3: any provider error now falls through to the next provider */
        }

        let data;
        try {
          data = await response.json();
        } catch (_) {
          lastStatus = 502;
          break;
        }
        const choice = data && data.choices && data.choices[0];
        const reply = choice && choice.message && choice.message.content;
        const hasReply = typeof reply === 'string' && !!reply.trim();
        if (attempt === 0 && choice && choice.finish_reason === 'length') {
          continue; /* v2.15.3: the reply was cut off by the token cap (empty or broken JSON) - retry once with a bigger budget */
        }
        if (hasReply) {
          return res.status(200).json({ reply: reply.trim().slice(0, 5000) });
        }
        lastStatus = 502;
        lastHint = (choice && choice.message && typeof choice.message.reasoning === 'string' && choice.message.reasoning.trim())
          ? 'the AI spent its whole answer budget thinking and wrote no reply; trying again usually works'
          : 'the AI returned an empty reply';
        break;
      }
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
    return res.status(502).json({ error: 'The AI could not answer right now.' + (lastHint ? ' (' + lastHint + ')' : '') + ' Please try again.' });
  } finally {
    clearTimeout(timeout);
  }
}
