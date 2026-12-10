/* Momentum — auth: local per-person profiles + lock screen.
   Profiles are LOCAL ONLY — they live in this browser's storage and are not
   online accounts; nothing is synced or uploaded. Passwords are verified with
   standard Web Crypto PBKDF2-SHA256 (v2.17.0); profiles created before that
   use a salted iterated hash and are transparently upgraded on their next
   successful sign-in. Each profile gets its own storage key. */
(function (global) {
  'use strict';

  const PROFILES_KEY = 'momentum.profiles.v1';
  const SESSION_KEY = 'momentum.session.v1';
  const LAST_KEY = 'momentum.lastLogin.v1';
  const DATA_BASE = 'momentum.data.v1';
  /* v2.11.0: hashing was raised from 250 to 50,000 rounds. Old profiles are
     transparently upgraded the next time they sign in successfully.
     v2.17.0: new profiles use standard Web Crypto PBKDF2-SHA256 instead of
     the homemade iterated hash; the old code stays only to verify and
     upgrade profiles that were created before this change. */
  const HASH_ROUNDS = 50000;
  const PBKDF2_ITERATIONS = 150000;
  const KDF = 'pbkdf2-sha256';
  const BACKUP_BASE = 'momentum.backups.v1';

  /* Salted iterated hash — legacy verification only, never used for new profiles. */
  function hash(pw, salt) {
    let h1 = 0xdeadbeef ^ salt.length;
    let h2 = 0x41c6ce57 ^ String(pw).length;
    const s = salt + '::' + pw + '::' + salt;
    for (let r = 0; r < HASH_ROUNDS; r++) {
      for (let i = 0; i < s.length; i++) {
        const ch = s.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
      }
      const t = (h1 ^ (h1 >>> 15)) >>> 0;
      h1 = (h2 ^ (h2 >>> 13)) >>> 0;
      h2 = t;
    }
    return (h1 >>> 0).toString(36) + '.' + (h2 >>> 0).toString(36);
  }

  /* CryptoUtil lives on the window/global object; resolve it lazily so this
     module also works under test harnesses with split globals. */
  function CU() {
    return global.CryptoUtil || (typeof CryptoUtil !== 'undefined' ? CryptoUtil : null);
  }

  /* Standard Web Crypto verification hash (PBKDF2-SHA256, 150k iterations). */
  async function strongHash(value, salt) {
    return CU().deriveBitsHex(String(value), String(salt), PBKDF2_ITERATIONS);
  }

  /* Verify `value` against a profile/field that may use either hash format. */
  async function verifySecret(record, value, saltField, hashField) {
    const stored = record[hashField];
    if (!stored) return true;
    const plain = String(value || '');
    if (record.kdf === KDF) return CU().constantTimeEqual(await strongHash(plain, record[saltField]), stored);
    return hash(plain, record[saltField] || '') === stored;
  }

  async function upgradeSecret(record, value, saltField, hashField) {
    record[saltField] = Utils.uid('s');
    record.kdf = KDF;
    record.iterations = PBKDF2_ITERATIONS;
    record[hashField] = await strongHash(value, record[saltField]);
  }

  function loadProfiles() {
    try {
      const raw = global.localStorage.getItem(PROFILES_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (e) { return []; }
  }

  function saveProfiles(list) {
    try { global.localStorage.setItem(PROFILES_KEY, JSON.stringify(list)); return true; }
    catch (e) { return false; }
  }

  function profiles() { return loadProfiles(); }

  function sessionProfile() {
    let sid = null;
    try {
      const s = JSON.parse(global.localStorage.getItem(SESSION_KEY) || 'null');
      sid = s && s.profileId;
    } catch (e) { sid = null; }
    if (!sid) return null;
    return loadProfiles().find(p => p.id === sid) || null;
  }

  const USERNAME_RE = /^[a-zA-Z0-9._-]{3,20}$/;
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function validateUsername(username, list, exceptId) {
    const u = String(username || '').trim();
    if (!u) return { error: 'Please choose a username.' };
    if (!USERNAME_RE.test(u)) return { error: 'Usernames are 3–20 characters: letters, numbers, dots, dashes or underscores.' };
    if (list.some(p => p.id !== exceptId && (p.username || '').toLowerCase() === u.toLowerCase())) return { error: 'That username is already taken.' };
    return { value: u };
  }

  function validateEmail(email, list, exceptId) {
    const e = String(email || '').trim();
    if (!e) return { error: 'Please enter an email.' };
    if (!EMAIL_RE.test(e)) return { error: 'That email doesn\u2019t look right — check for typos.' };
    if (list.some(p => p.id !== exceptId && (p.email || '').toLowerCase() === e.toLowerCase())) return { error: 'That email is already used by another account.' };
    return { value: e };
  }

  async function createProfile(fields) {
    fields = fields || {};
    const clean = String(fields.name || '').trim().slice(0, 40);
    if (!clean) return { error: 'Please enter your name.' };
    const list = loadProfiles();
    const u = validateUsername(fields.username, list);
    if (u.error) return u;
    /* v2.17.0: email is optional — it is only used for password recovery and
       is never sent anywhere. No other personal information is collected. */
    let email = '';
    if (String(fields.email || '').trim()) {
      const e = validateEmail(fields.email, list);
      if (e.error) return e;
      email = e.value;
    }
    const password = fields.password;
    if (!password || String(password).length < 8) return { error: 'Password must be at least 8 characters.' };
    const p = {
      id: Utils.uid('prof'),
      name: clean,
      username: u.value,
      email,
      icon: fields.icon || '🙂',
      kdf: KDF,
      iterations: PBKDF2_ITERATIONS,
      salt: null,
      passHash: null,
      fresh: true,
      createdAt: new Date().toISOString()
    };
    await upgradeSecret(p, String(password), 'salt', 'passHash');
    const rq = String(fields.recoveryQ || '').trim().slice(0, 120);
    const ra = String(fields.recoveryA || '').trim().toLowerCase();
    if (rq && ra) {
      p.recoveryQ = rq;
      await upgradeSecret(p, ra, 'recoverySalt', 'recoveryAHash');
    }
    list.push(p);
    if (!saveProfiles(list)) return { error: 'Could not save the account — your browser is blocking storage.' };
    return { profile: p };
  }

  /* Older profiles (created before usernames) can sign in with their display name. */
  function findAccount(idOr) {
    const q = String(idOr || '').trim().toLowerCase();
    if (!q) return null;
    return loadProfiles().find(p =>
      (p.username || '').toLowerCase() === q ||
      (p.email || '').toLowerCase() === q ||
      (p.name || '').toLowerCase() === q) || null;
  }

  async function login(idOr, password) {
    const p = findAccount(idOr);
    if (!p) return false;
    if (p.passHash && !(await verifySecret(p, password, 'salt', 'passHash'))) return false;
    /* Legacy profile (pre-PBKDF2 hash): transparently upgrade it now that we
       know the password is correct. */
    if (p.passHash && p.kdf !== KDF) {
      const list = loadProfiles();
      const lp = list.find(x => x.id === p.id);
      if (lp) {
        await upgradeSecret(lp, String(password || ''), 'salt', 'passHash');
        saveProfiles(list);
      }
    }
    try {
      global.localStorage.setItem(SESSION_KEY, JSON.stringify({ profileId: p.id, at: Date.now() }));
      global.localStorage.setItem(LAST_KEY, p.username || p.email || '');
    }
    catch (e) { return false; }
    return true;
  }

  /* Identifier (username or email) of the most recent successful sign-in on
     this device, so the sign-in screen can prefill it. Not a password. */
  function lastLogin() {
    try { return global.localStorage.getItem(LAST_KEY) || ''; }
    catch (e) { return ''; }
  }

  function completeProfile(id, username, email) {
    const list = loadProfiles();
    const p = list.find(x => x.id === id);
    if (!p) return { error: 'Account not found.' };
    const u = validateUsername(username, list, id);
    if (u.error) return u;
    if (String(email || '').trim()) {
      const e = validateEmail(email, list, id);
      if (e.error) return e;
      p.email = e.value;
    }
    p.username = u.value;
    if (!saveProfiles(list)) return { error: 'Could not save — your browser is blocking storage.' };
    return { ok: true };
  }

  function logout() {
    try { global.localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
  }

  async function setPassword(id, currentPw, newPw) {
    const list = loadProfiles();
    const p = list.find(x => x.id === id);
    if (!p) return { error: 'Profile not found.' };
    if (p.passHash && !(await verifySecret(p, currentPw, 'salt', 'passHash'))) return { error: 'Current password is incorrect.' };
    if (newPw && String(newPw).length < 8) return { error: 'New password must be at least 8 characters — or leave empty for no password.' };
    if (newPw) {
      await upgradeSecret(p, String(newPw), 'salt', 'passHash');
    } else {
      p.rounds = null;
      p.kdf = null;
      p.iterations = null;
      p.salt = null;
      p.passHash = null;
    }
    saveProfiles(list);
    return { ok: true };
  }

  /* Password recovery: a question chosen by the user at sign-up (answer stored
     hashed, compared case-insensitively). Accounts without a question fall back
     to confirming the account email — honest "casual lock" level, like the
     rest of the local-account system. */
  function normAnswer(a) { return String(a || '').trim().toLowerCase(); }

  function recoveryInfo(idOr) {
    const p = findAccount(idOr);
    if (!p) return { found: false };
    return {
      found: true,
      id: p.id,
      username: p.username,
      hasPassword: !!p.passHash,
      hasQuestion: !!p.recoveryAHash,
      question: p.recoveryQ || '',
      email: p.email || ''
    };
  }

  async function resetPassword(idOr, answer, newPw, emailConfirm) {
    const list = loadProfiles();
    const byId = list.find(x => x.id === idOr);
    const found = byId || findAccount(idOr);
    const p = found ? list.find(x => x.id === found.id) : null;
    if (!p) return { error: 'No account found with that username or email.' };
    if (!p.passHash) return { error: 'This account has no password — just sign in without one.' };
    if (!p.recoveryAHash) {
      const typed = String(emailConfirm || '').trim().toLowerCase();
      if (!typed || typed !== (p.email || '').toLowerCase()) return { error: 'That email does not match this account.' };
    } else if (!(await verifySecret(p, normAnswer(answer), 'recoverySalt', 'recoveryAHash'))) {
      return { error: 'That answer is not correct — try again.' };
    }
    if (!newPw || String(newPw).length < 8) return { error: 'New password must be at least 8 characters.' };
    await upgradeSecret(p, String(newPw), 'salt', 'passHash');
    if (!saveProfiles(list)) return { error: 'Could not save — your browser is blocking storage.' };
    return { ok: true, username: p.username };
  }

  async function setRecovery(id, question, answer) {
    const list = loadProfiles();
    const p = list.find(x => x.id === id);
    if (!p) return { error: 'Profile not found.' };
    const q = String(question || '').trim().slice(0, 120);
    const a = normAnswer(answer);
    if (!q || !a) return { error: 'Pick a question and enter an answer.' };
    await upgradeSecret(p, a, 'recoverySalt', 'recoveryAHash');
    p.recoveryQ = q;
    if (!saveProfiles(list)) return { error: 'Could not save — your browser is blocking storage.' };
    return { ok: true };
  }

  function deleteProfile(id, confirmName) {
    const list = loadProfiles();
    const p = list.find(x => x.id === id);
    if (!p) return { error: 'Profile not found.' };
    if ((confirmName || '').trim().toLowerCase() !== p.name.toLowerCase()) return { error: 'Type the name exactly to confirm.' };
    try {
      global.localStorage.removeItem(DATA_BASE + '.' + id);
      global.localStorage.removeItem(BACKUP_BASE + '.' + id);
    } catch (e) { /* ignore */ }
    try {
      const last = (global.localStorage.getItem(LAST_KEY) || '').trim().toLowerCase();
      if (last && (last === (p.username || '').toLowerCase() || last === (p.email || '').toLowerCase() || last === (p.name || '').toLowerCase())) {
        global.localStorage.removeItem(LAST_KEY);
      }
    } catch (e) { /* ignore */ }
    saveProfiles(list.filter(x => x.id !== id));
    return { ok: true };
  }

  /* Flag the owner profile so its sample classes are never purged. */
  function markKeepSample(id) {
    const list = loadProfiles();
    const p = list.find(x => x.id === id);
    if (!p || p.keepSample) return;
    p.keepSample = true;
    saveProfiles(list);
  }

  /* Move pre-login data (momentum.data.v1) into the first profile created. */
  function migrateLegacy(profileId) {
    try {
      const legacy = global.localStorage.getItem(DATA_BASE);
      if (!legacy) return false;
      const target = DATA_BASE + '.' + profileId;
      if (!global.localStorage.getItem(target)) global.localStorage.setItem(target, legacy);
      global.localStorage.removeItem(DATA_BASE);
      return true;
    } catch (e) { return false; }
  }

  function hasLegacy() {
    try { return !!global.localStorage.getItem(DATA_BASE); } catch (e) { return false; }
  }

  const Auth = {
    PROFILES_KEY, SESSION_KEY, LAST_KEY, DATA_BASE, BACKUP_BASE,
    hash, HASH_ROUNDS, profiles, sessionProfile, createProfile, findAccount, completeProfile, login, logout, lastLogin,
    setPassword, deleteProfile, markKeepSample, migrateLegacy, hasLegacy, USERNAME_RE, EMAIL_RE,
    recoveryInfo, resetPassword, setRecovery
  };

  global.Auth = Auth;
  if (typeof module !== 'undefined' && module.exports) module.exports = Auth;
})(typeof window !== 'undefined' ? window : globalThis);
