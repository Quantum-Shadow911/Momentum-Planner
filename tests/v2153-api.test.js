/* v2.15.3 tests: the AI API layer now survives reasoning-model empty replies,
   truncated JSON, and unexpected provider errors instead of dead-ending with
   "The AI helper couldn't be reached". */
import { describe, it, expect, vi, afterEach } from 'vitest';

const chat = (await import('../api/chat.js')).default;

function fakeRes() {
  const out = { headers: {}, status: 0, body: null };
  return {
    out,
    setHeader(k, v) { out.headers[k] = v; },
    status(c) { out.status = c; return { json(b) { out.body = b; } }; },
    end() {}
  };
}
function fakeReq(body, ip) {
  return { method: 'POST', headers: { origin: 'https://quantum-shadow911.github.io', 'x-forwarded-for': ip || '10.0.0.1' }, body };
}
afterEach(() => {
  delete process.env.GROQ_API_KEY;
  delete process.env.OPENAI_API_KEY;
  vi.restoreAllMocks();
});

describe('v2.15.3 AI API resilience', () => {
  it('asks Groq reasoning models for low reasoning effort so answers fit the budget', async () => {
    process.env.GROQ_API_KEY = 'groq-key';
    const calls = [];
    global.fetch = vi.fn(async (url, opts) => {
      calls.push({ url, body: JSON.parse(opts.body) });
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '[]' } }] }) };
    });
    const res = fakeRes();
    await chat(fakeReq({ messages: [{ role: 'user', content: 'hi' }] }), res);
    expect(res.out.status).toBe(200);
    expect(calls[0].body.reasoning_effort).toBe('low');
  });

  it('does not send reasoning_effort to non-reasoning OpenAI models', async () => {
    process.env.OPENAI_API_KEY = 'openai-key';
    const calls = [];
    global.fetch = vi.fn(async (url, opts) => {
      calls.push({ url, body: JSON.parse(opts.body) });
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'ok' } }] }) };
    });
    const res = fakeRes();
    await chat(fakeReq({ messages: [{ role: 'user', content: 'hi' }] }, '10.0.0.2'), res);
    expect(calls[0].body.reasoning_effort).toBeUndefined();
  });

  it('fails over to OpenAI when Groq returns an unexpected error like 500', async () => {
    process.env.GROQ_API_KEY = 'groq-key';
    process.env.OPENAI_API_KEY = 'openai-key';
    const calls = [];
    global.fetch = vi.fn(async (url) => {
      calls.push(String(url));
      if (String(url).includes('groq')) {
        return { ok: false, status: 500, text: async () => '{"error":"internal server error"}' };
      }
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'saved by failover' } }] }) };
    });
    const res = fakeRes();
    await chat(fakeReq({ messages: [{ role: 'user', content: 'hi' }] }, '10.0.0.3'), res);
    expect(res.out.status).toBe(200);
    expect(res.out.body.reply).toBe('saved by failover');
    expect(calls[0]).toContain('api.groq.com');
    expect(calls[1]).toContain('api.openai.com');
  });

  it('retries once with a bigger budget when the reply is cut off by the token cap', async () => {
    process.env.GROQ_API_KEY = 'groq-key';
    const calls = [];
    global.fetch = vi.fn(async (url, opts) => {
      calls.push(JSON.parse(opts.body));
      if (calls.length === 1) {
        return { ok: true, status: 200, json: async () => ({ choices: [{ finish_reason: 'length', message: { content: '[{"q":"cut off' } }] }) };
      }
      return { ok: true, status: 200, json: async () => ({ choices: [{ finish_reason: 'stop', message: { content: '[{"q":"whole array"}]' } }] }) };
    });
    const res = fakeRes();
    await chat(fakeReq({ messages: [{ role: 'user', content: 'hi' }], maxTokens: 1800 }, '10.0.0.4'), res);
    expect(res.out.status).toBe(200);
    expect(res.out.body.reply).toContain('whole array');
    expect(calls[0].max_tokens).toBe(1800);
    expect(calls[1].max_tokens).toBe(3600);
  });

  it('explains an empty reasoning-model reply instead of a dead-end 502', async () => {
    process.env.GROQ_API_KEY = 'groq-key';
    global.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ finish_reason: 'length', message: { content: '', reasoning: 'Let me think about photosynthesis step by step...' } }] })
    }));
    const res = fakeRes();
    await chat(fakeReq({ messages: [{ role: 'user', content: 'hi' }] }, '10.0.0.5'), res);
    expect(res.out.status).toBe(502);
    expect(res.out.body.error).toContain('thinking');
  });

  it('shows the provider error text when every provider fails', async () => {
    process.env.OPENAI_API_KEY = 'openai-key';
    global.fetch = vi.fn(async () => ({ ok: false, status: 400, text: async () => '{"error":{"message":"model_not_found: no such model"}}' }));
    const res = fakeRes();
    await chat(fakeReq({ messages: [{ role: 'user', content: 'hi' }] }, '10.0.0.6'), res);
    expect(res.out.status).toBe(502);
    expect(res.out.body.error).toContain('model_not_found');
  });
});
