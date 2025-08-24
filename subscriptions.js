// subscriptions.js
const Database = require('better-sqlite3');
const path = require('path');

const db = new Database(path.join(__dirname, 'subscriptions.sqlite'));

// Création table si besoin
db.prepare(`CREATE TABLE IF NOT EXISTS subscriptions (
  user_id TEXT PRIMARY KEY,
  is_premium INTEGER DEFAULT 0,
  granted_at INTEGER,
  expires_at TEXT,
  provider TEXT,
  provider_tx_id TEXT,
  meta TEXT
)`).run();

function isPremium(userId) {
  const row = db.prepare('SELECT is_premium, expires_at FROM subscriptions WHERE user_id = ?').get(userId.toString());
  if (!row) return false;
  if (!row.is_premium) return false;
  // si expires_at est défini, on vérifie la date
  if (row.expires_at) {
    const exp = Date.parse(row.expires_at);
    if (isNaN(exp)) return !!row.is_premium;
    return Date.now() <= exp;
  }
  return true;
}

function grantPremium(userId, opts = {}) {
  const now = Date.now();
  // Par défaut on donne 30 jours si opts.days non fourni (modifiable)
  const days = opts.days || 30;
  const expires_at = opts.expires_at || new Date(now + days * 24 * 60 * 60 * 1000).toISOString();

  const stmt = db.prepare(`INSERT INTO subscriptions
    (user_id, is_premium, granted_at, expires_at, provider, provider_tx_id, meta)
    VALUES (@user_id, @is_premium, @granted_at, @expires_at, @provider, @provider_tx_id, @meta)
    ON CONFLICT(user_id) DO UPDATE SET
      is_premium=excluded.is_premium,
      granted_at=excluded.granted_at,
      expires_at=excluded.expires_at,
      provider=excluded.provider,
      provider_tx_id=excluded.provider_tx_id,
      meta=excluded.meta
  `);

  stmt.run({
    user_id: userId.toString(),
    is_premium: 1,
    granted_at: now,
    expires_at,
    provider: opts.provider || null,
    provider_tx_id: opts.providerTxId || opts.provider_tx_id || null,
    meta: opts.note ? JSON.stringify({ note: opts.note }) : null
  });
}

function revokePremium(userId) {
  const stmt = db.prepare('UPDATE subscriptions SET is_premium = 0, expires_at = NULL WHERE user_id = ?');
  stmt.run(userId.toString());
}

function getSubscriptionInfo(userId) {
  return db.prepare('SELECT * FROM subscriptions WHERE user_id = ?').get(userId.toString());
}

// Pour les tâches périodiques : nettoyer expirations
function cleanupExpired() {
  const now = new Date().toISOString();
  const stmt = db.prepare('UPDATE subscriptions SET is_premium=0 WHERE expires_at IS NOT NULL AND expires_at < ?');
  stmt.run(now);
}

module.exports = {
  isPremium,
  grantPremium,
  revokePremium,
  getSubscriptionInfo,
  cleanupExpired
};
