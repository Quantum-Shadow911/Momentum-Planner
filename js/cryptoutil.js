/* Momentum — v2.17.0: CryptoUtil. Passphrase-based AES-GCM encryption for
   planner backups and transfer codes, plus PBKDF2-SHA256 key/verification
   derivation, both built on the browser's standard Web Crypto API. Nothing is
   homemade: keys come from PBKDF2 (210,000 iterations, SHA-256), data is
   sealed with AES-GCM (96-bit random IV, 128-bit auth tag), and the output is
   a portable "MOMENTUMENC1.<salt>.<iv>.<ciphertext>" base64url blob. When Web
   Crypto is unavailable (some non-HTTPS contexts), available() returns false
   and callers keep plain formats instead of pretending to encrypt. */
(function (global) {
  'use strict';

  const PREFIX = 'MOMENTUMENC1';
  const ITERATIONS = 210000;

  function subtle() {
    const w = global.window || global;
    if (w.crypto && w.crypto.subtle) return w.crypto.subtle;
    if (typeof crypto !== 'undefined' && crypto.subtle) return crypto.subtle;
    return null;
  }

  function available() { return !!subtle(); }

  function te(value) {
    const E = (global.window || global).TextEncoder || TextEncoder;
    return new E().encode(String(value));
  }

  function td(bytes) {
    const D = (global.window || global).TextDecoder || TextDecoder;
    return new D().decode(bytes);
  }

  function toB64(bytes) {
    let bin = '';
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function fromB64(text) {
    const b64 = String(text).replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64 + '==='.slice((b64.length + 3) % 4);
    const bin = atob(pad);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function randomBytes(n) {
    const w = global.window || global;
    const arr = new Uint8Array(n);
    const c = w.crypto || (typeof crypto !== 'undefined' ? crypto : null);
    if (c && c.getRandomValues) { c.getRandomValues(arr); return arr; }
    for (let i = 0; i < n; i++) arr[i] = Math.floor(Math.random() * 256);
    return arr;
  }

  async function deriveKey(passphrase, saltBytes, iterations, usages) {
    const s = subtle();
    if (!s) throw new Error('Web Crypto is not available in this browser context.');
    const base = await s.importKey('raw', te(passphrase), 'PBKDF2', false, ['deriveKey', 'deriveBits']);
    return s.deriveKey(
      { name: 'PBKDF2', salt: saltBytes, iterations: iterations || ITERATIONS, hash: 'SHA-256' },
      base,
      { name: 'AES-GCM', length: 256 },
      false,
      usages
    );
  }

  /* 256-bit PBKDF2 output as hex — used for password verification hashing. */
  async function deriveBitsHex(passphrase, saltText, iterations) {
    const s = subtle();
    if (!s) throw new Error('Web Crypto is not available in this browser context.');
    const base = await s.importKey('raw', te(passphrase), 'PBKDF2', false, ['deriveBits']);
    const bits = await s.deriveBits(
      { name: 'PBKDF2', salt: te(saltText), iterations: iterations || ITERATIONS, hash: 'SHA-256' },
      base,
      256
    );
    const bytes = new Uint8Array(bits);
    let hex = '';
    for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, '0');
    return hex;
  }

  function constantTimeEqual(a, b) {
    const x = String(a || '');
    const y = String(b || '');
    if (x.length !== y.length) return false;
    let diff = 0;
    for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
    return diff === 0;
  }

  async function encryptString(passphrase, plaintext) {
    if (!passphrase) throw new Error('A passphrase is required.');
    const s = subtle();
    if (!s) throw new Error('Web Crypto is not available in this browser context.');
    const salt = randomBytes(16);
    const iv = randomBytes(12);
    const key = await deriveKey(passphrase, salt, ITERATIONS, ['encrypt']);
    const sealed = await s.encrypt({ name: 'AES-GCM', iv }, key, te(plaintext));
    return PREFIX + '.' + toB64(salt) + '.' + toB64(iv) + '.' + toB64(sealed);
  }

  async function decryptString(passphrase, blob) {
    const s = subtle();
    if (!s) throw new Error('Web Crypto is not available in this browser context.');
    const parts = String(blob || '').trim().split('.');
    if (parts.length !== 4 || parts[0] !== PREFIX) throw new Error('That is not an encrypted Momentum payload.');
    const salt = fromB64(parts[1]);
    const iv = fromB64(parts[2]);
    const sealed = fromB64(parts[3]);
    let key;
    try {
      key = await deriveKey(passphrase, salt, ITERATIONS, ['decrypt']);
      const plain = await s.decrypt({ name: 'AES-GCM', iv }, key, sealed);
      return td(plain);
    } catch (e) {
      throw new Error('Wrong passphrase, or the payload is damaged.');
    }
  }

  function isEncrypted(blob) {
    return String(blob || '').trim().startsWith(PREFIX + '.');
  }

  global.CryptoUtil = {
    PREFIX, ITERATIONS,
    available, encryptString, decryptString, isEncrypted,
    deriveBitsHex, constantTimeEqual, toB64, fromB64
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.CryptoUtil;
})(typeof window !== 'undefined' ? window : globalThis);
