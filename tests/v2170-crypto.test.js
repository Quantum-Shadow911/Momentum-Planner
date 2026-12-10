/* v2.17.0 Phase 1 — passphrase-based AES-GCM encryption for planner backups
   and transfer codes (Web Crypto only, no dependencies). Standalone test: no
   DOM boot needed. */
import { describe, it, expect } from 'vitest';
import '../js/cryptoutil.js';
const CU = globalThis.CryptoUtil;

describe('v2.17.0 CryptoUtil availability', () => {
  it('is present and reports Web Crypto support', () => {
    expect(CU).toBeTruthy();
    expect(typeof CU.encryptString).toBe('function');
    expect(typeof CU.decryptString).toBe('function');
    expect(typeof CU.deriveBitsHex).toBe('function');
    expect(CU.available()).toBe(true);
  });
});

describe('v2.17.0 AES-GCM backup encryption', () => {
  it('roundtrips a planner backup through a passphrase', async () => {
    const backup = JSON.stringify({ app: 'Momentum', version: 3, tasks: [{ id: 't1', title: 'Read chapter 4', due: '2026-12-10' }], settings: { theme: 'dark' } });
    const blob = await CU.encryptString('correct horse battery staple', backup);
    expect(CU.isEncrypted(blob)).toBe(true);
    expect(blob.startsWith('MOMENTUMENC1.')).toBe(true);
    const out = await CU.decryptString('correct horse battery staple', blob);
    expect(out).toBe(backup);
  });

  it('rejects a wrong passphrase', async () => {
    const blob = await CU.encryptString('right-passphrase', 'secret planner data');
    await expect(CU.decryptString('wrong-passphrase', blob)).rejects.toThrow();
    await expect(CU.decryptString('', blob)).rejects.toThrow();
  });

  it('rejects tampered or damaged payloads', async () => {
    const blob = await CU.encryptString('pass', 'planner data');
    const parts = blob.split('.');
    const flipped = parts[0] + '.' + parts[1] + '.' + parts[2] + '.' + parts[3].slice(0, -2) + (parts[3].endsWith('AA') ? 'BB' : 'AA');
    await expect(CU.decryptString('pass', flipped)).rejects.toThrow();
    await expect(CU.decryptString('pass', 'MOMENTUMENC1.nonsense')).rejects.toThrow();
  });

  it('uses a fresh salt and IV for every encryption', async () => {
    const a = await CU.encryptString('pass', 'same text');
    const b = await CU.encryptString('pass', 'same text');
    expect(a).not.toBe(b);
    expect(a.split('.')[1]).not.toBe(b.split('.')[1]);
  });

  it('detects unencrypted backups so plain import still works', () => {
    expect(CU.isEncrypted('{"app":"Momentum","tasks":[]}')).toBe(false);
    expect(CU.isEncrypted('MOMENTUM1.ABC')).toBe(false);
    expect(CU.isEncrypted('')).toBe(false);
  });
});

describe('v2.17.0 PBKDF2 password hashing', () => {
  it('derives deterministic hex hashes that depend on the salt', async () => {
    const a1 = await CU.deriveBitsHex('pw1', 'salt-a', 1000);
    const a2 = await CU.deriveBitsHex('pw1', 'salt-a', 1000);
    const b = await CU.deriveBitsHex('pw1', 'salt-b', 1000);
    const c = await CU.deriveBitsHex('pw2', 'salt-a', 1000);
    expect(a1).toBe(a2);
    expect(a1).not.toBe(b);
    expect(a1).not.toBe(c);
    expect(/^[0-9a-f]+$/.test(a1)).toBe(true);
  });

  it('compares secrets in constant time', () => {
    expect(CU.constantTimeEqual('abc', 'abc')).toBe(true);
    expect(CU.constantTimeEqual('abc', 'abd')).toBe(false);
    expect(CU.constantTimeEqual('abc', 'abcd')).toBe(false);
    expect(CU.constantTimeEqual('', '')).toBe(true);
  });
});
