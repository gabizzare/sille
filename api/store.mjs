import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';

export const error = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const scryptAsync = promisify(scrypt);
const scryptOptions = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const days = n => n * 24 * 60 * 60 * 1000;
export const sessionDuration = days(14);
export const digest = value => createHash('sha256').update(value).digest('hex');
const token = () => randomBytes(32).toString('base64url');

export function normalizeEmail(input) {
  const email = typeof input === 'string' ? input.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw error(400, 'Saisissez une adresse e-mail valide.');
  return email;
}

export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 256) throw error(400, 'Choisissez un mot de passe de 12 à 256 caractères.');
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 64, scryptOptions);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

export async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || password.length > 256) return false;
  const [salt, expected] = (stored || `${'0'.repeat(32)}:${'0'.repeat(128)}`).split(':');
  const actual = await scryptAsync(password, Buffer.from(salt, 'hex'), 64, scryptOptions);
  return timingSafeEqual(actual, Buffer.from(expected, 'hex')) && Boolean(stored);
}

export function createStore(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, role TEXT NOT NULL CHECK(role IN ('admin','tester')),
      password TEXT, disabled INTEGER NOT NULL DEFAULT 0, invite_hash TEXT UNIQUE, invite_until INTEGER
    );
    CREATE UNIQUE INDEX IF NOT EXISTS single_admin ON accounts(role) WHERE role = 'admin';
    CREATE TABLE IF NOT EXISTS sessions (
      hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS feedback (
      id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id), created_at INTEGER NOT NULL,
      body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Nouveau', reply TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS feedback_author ON feedback(account_id, created_at);
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      feedback_id TEXT NOT NULL REFERENCES feedback(id) ON DELETE CASCADE, kind TEXT NOT NULL, created_at INTEGER NOT NULL,
      read_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS notifications_account ON notifications(account_id, created_at);
    CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS journals (
      account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
      revision INTEGER NOT NULL, body TEXT NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS journal_accesses (
      id INTEGER PRIMARY KEY, admin_id TEXT NOT NULL REFERENCES accounts(id),
      subject_id TEXT NOT NULL REFERENCES accounts(id), accessed_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      token_hash TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS password_reset_account ON password_reset_tokens(account_id);
  `);
  const query = sql => db.prepare(sql);
  function transaction(callback) {
    db.exec('BEGIN IMMEDIATE');
    try { const result = callback(); db.exec('COMMIT'); return result; }
    catch (exception) { db.exec('ROLLBACK'); throw exception; }
  }
  const byEmail = email => query('SELECT * FROM accounts WHERE email = ?').get(email);
  const activeInvite = hash => query('SELECT * FROM accounts WHERE invite_hash = ? AND disabled = 0 AND invite_until > ?').get(hash, Date.now());
  const viewAccount = ({ id, email, role, expires_at }) => ({ id, email, role, expiresAt: expires_at });
  function newSession(account) {
    const secret = token();
    const expires = Date.now() + sessionDuration;
    query('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
    query('INSERT INTO sessions VALUES (?, ?, ?)').run(digest(secret), account.id, expires);
    return { token: secret, account: viewAccount({ ...account, expires_at: expires }) };
  }
  function feedbackRow(row) {
    if (!row) return null;
    return { ...JSON.parse(row.body), id: row.id, author: row.email, createdAt: row.created_at, updatedAt: row.updated_at, status: row.status, reply: row.reply };
  }
  const readFeedback = id => query('SELECT f.*, a.email FROM feedback f JOIN accounts a ON a.id = f.account_id WHERE f.id = ?').get(id);
  function notify(account, feedback, kind) {
    query('INSERT INTO notifications (id, account_id, feedback_id, kind, created_at) VALUES (?, ?, ?, ?, ?)').run(randomUUID(), account, feedback, kind, Date.now());
  }
  function journal(id, since) {
    const row = query('SELECT revision, body, updated_at FROM journals WHERE account_id = ?').get(id);
    const revision = row?.revision ?? 0;
    const metadata = { revision, updatedAt: row?.updated_at ?? null };
    return since === revision ? metadata : { ...metadata, state: row ? JSON.parse(row.body) : null };
  }
  return {
    close: () => db.close(),
    byEmail,
    invite(inputEmail, role = 'tester') {
      const email = normalizeEmail(inputEmail);
      return transaction(() => {
        const existing = byEmail(email);
        if (existing && (existing.role !== role || existing.disabled)) throw error(409, 'Ce compte ne peut pas recevoir d’invitation.');
        if (role === 'admin' && !existing && query("SELECT id FROM accounts WHERE role = 'admin'").get()) throw error(409, 'Un compte administrateur existe déjà.');
        const id = existing?.id || randomUUID();
        const secret = token();
        const expiresAt = Date.now() + days(3);
        if (existing) query('UPDATE accounts SET invite_hash = ?, invite_until = ? WHERE id = ?').run(digest(secret), expiresAt, id);
        else query('INSERT INTO accounts (id, email, role, invite_hash, invite_until) VALUES (?, ?, ?, ?, ?)').run(id, email, role, digest(secret), expiresAt);
        return { id, email, token: secret, expiresAt };
      });
    },
    inviteInfo: hash => activeInvite(hash)?.email,
    activate(hash, password) {
      return transaction(() => {
        const account = activeInvite(hash);
        if (!account) throw error(404, 'Ce lien est invalide, expiré ou déjà utilisé.');
        query('UPDATE accounts SET password = ?, invite_hash = NULL, invite_until = NULL WHERE id = ?').run(password, account.id);
        query('DELETE FROM sessions WHERE account_id = ?').run(account.id);
        return newSession(account);
      });
    },
    login(id, checkedPassword) {
      return transaction(() => {
        const account = query('SELECT * FROM accounts WHERE id = ? AND disabled = 0 AND password = ?').get(id, checkedPassword);
        if (!account) throw error(401, 'Adresse e-mail ou mot de passe incorrect.');
        return newSession(account);
      });
    },
    session(hash) {
      const account = query('SELECT a.id, a.email, a.role, s.expires_at FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.hash = ? AND s.expires_at > ? AND a.disabled = 0').get(hash, Date.now());
      return account ? viewAccount(account) : null;
    },
    logout(hash) { query('DELETE FROM sessions WHERE hash = ?').run(hash); },
    accounts: () => query('SELECT id, email, role, disabled, password IS NOT NULL AS activated, invite_until AS inviteUntil FROM accounts ORDER BY role, email').all(),
    setDisabled(id, disabled) {
      transaction(() => {
        if (!query("UPDATE accounts SET disabled = ?, invite_hash = NULL, invite_until = NULL WHERE id = ? AND role = 'tester'").run(Number(disabled), id).changes) throw error(404, 'Compte introuvable.');
        if (disabled) query('DELETE FROM sessions WHERE account_id = ?').run(id);
      });
    },
    journal,
    saveJournal(account, expected, state) {
      return transaction(() => {
        const row = query('SELECT revision, body, updated_at FROM journals WHERE account_id = ?').get(account.id);
        const revision = row?.revision ?? 0;
        const body = JSON.stringify(state);
        if (row?.body === body) return { revision, updatedAt: row.updated_at };
        if (revision !== expected) throw error(409, 'Le journal a changé sur un autre appareil.');
        const now = Date.now();
        query('INSERT INTO journals VALUES (?, ?, ?, ?) ON CONFLICT(account_id) DO UPDATE SET revision=excluded.revision, body=excluded.body, updated_at=excluded.updated_at').run(account.id, revision + 1, body, now);
        return { revision: revision + 1, updatedAt: now };
      });
    },
    inspectJournal(admin, id) {
      return transaction(() => {
        const subject = query('SELECT id, email FROM accounts WHERE id = ?').get(id);
        if (!subject) throw error(404, 'Compte introuvable.');
        query('INSERT INTO journal_accesses (admin_id, subject_id, accessed_at) VALUES (?, ?, ?)').run(admin.id, subject.id, Date.now());
        return { subject, ...journal(subject.id) };
      });
    },
    getFeedback(account, id) {
      const row = readFeedback(id);
      if (!row || (account.role !== 'admin' && row.account_id !== account.id)) throw error(404, 'Retour introuvable.');
      return feedbackRow(row);
    },
    submittedFeedback(account, id) {
      const row = readFeedback(id);
      if (row && row.account_id !== account.id) throw error(409, 'Identifiant de retour déjà utilisé.');
      return feedbackRow(row);
    },
    listFeedback(account, offset) {
      const filter = account.role === 'admin' ? '' : 'WHERE f.account_id = ?';
      const argumentsForQuery = account.role === 'admin' ? [offset] : [account.id, offset];
      const rows = query(`SELECT f.*, a.email FROM feedback f JOIN accounts a ON a.id = f.account_id ${filter} ORDER BY f.created_at DESC, f.id DESC LIMIT 51 OFFSET ?`).all(...argumentsForQuery);
      const items = rows.slice(0, 50).map(row => {
        const { id, author, type, area, createdAt, status, summary, analysisStatus } = feedbackRow(row);
        return { id, author, type, area, createdAt, status, analysisStatus, title: summary?.title };
      });
      return { items, more: rows.length > 50 };
    },
    createFeedback(account, id, body) {
      return transaction(() => {
        const previous = readFeedback(id);
        if (previous) {
          if (previous.account_id !== account.id) throw error(409, 'Identifiant de retour déjà utilisé.');
          return feedbackRow(previous);
        }
        const now = Date.now();
        query('INSERT INTO feedback (id, account_id, created_at, body, updated_at) VALUES (?, ?, ?, ?, ?)').run(id, account.id, now, JSON.stringify(body), now);
        const owner = query("SELECT id FROM accounts WHERE role = 'admin'").get();
        if (owner && owner.id !== account.id) notify(owner.id, id, 'new');
        return feedbackRow(readFeedback(id));
      });
    },
    updateFeedback(account, id, status, reply) {
      return transaction(() => {
        const row = readFeedback(id);
        if (!row) throw error(404, 'Retour introuvable.');
        if (row.status !== status || row.reply !== reply) {
          query('UPDATE feedback SET status = ?, reply = ?, updated_at = ? WHERE id = ?').run(status, reply, Math.max(Date.now(), row.updated_at + 1), id);
          if (row.account_id !== account.id) notify(row.account_id, id, reply && row.reply !== reply ? 'reply' : 'status');
        }
        return feedbackRow(readFeedback(id));
      });
    },
    updateAnalysis(account, id, expectedUpdate, analysis) {
      return transaction(() => {
        const row = readFeedback(id);
        if (!row || (account.role !== 'admin' && row.account_id !== account.id)) throw error(404, 'Retour introuvable.');
        if (row.updated_at !== expectedUpdate) throw error(409, 'Le retour a changé. Réessayez après l’avoir rechargé.');
        const body = { ...JSON.parse(row.body), ...analysis };
        query('UPDATE feedback SET body = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(body), Math.max(Date.now(), row.updated_at + 1), id);
        return feedbackRow(readFeedback(id));
      });
    },
    deleteFeedback(id) {
      if (!query('DELETE FROM feedback WHERE id = ?').run(id).changes) throw error(404, 'Retour introuvable.');
    },
    notifications(account) {
      return {
        items: query('SELECT id, feedback_id AS feedbackId, kind, created_at AS createdAt, read_at AS readAt FROM notifications WHERE account_id = ? ORDER BY created_at DESC LIMIT 100').all(account.id),
        count: query('SELECT COUNT(*) AS count FROM notifications WHERE account_id = ? AND read_at IS NULL').get(account.id).count
      };
    },
    markRead(account, id) {
      if (id) query('UPDATE notifications SET read_at = ? WHERE account_id = ? AND id = ? AND read_at IS NULL').run(Date.now(), account.id, id);
      else query('UPDATE notifications SET read_at = ? WHERE account_id = ? AND read_at IS NULL').run(Date.now(), account.id);
    },
    voiceSeconds: () => query("SELECT value FROM settings WHERE name = 'voice_seconds'").get()?.value ?? 1800,
    setVoiceSeconds(seconds) { query("INSERT INTO settings VALUES ('voice_seconds', ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value").run(seconds); }
  };
}
