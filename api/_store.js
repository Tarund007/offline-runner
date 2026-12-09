const fs = require('fs');
const path = require('path');
const os = require('os');
const { createClient } = require('@supabase/supabase-js');

const STORE_PATH = path.join(os.tmpdir(), 'offline-runner-leaderboard.json');
const MAX_ENTRIES = 50;

const VALID_ANIMALS = new Set(['rex', 'cat', 'fox', 'capy']);

const DEFAULT_SCORES = [
  { alias: 'NeonRex', animal: 'rex', score: 420, updatedAt: '2026-01-01T00:00:00.000Z' },
  { alias: 'AstroKitty', animal: 'cat', score: 315, updatedAt: '2026-01-01T00:00:00.000Z' },
  { alias: 'PixelFox', animal: 'fox', score: 240, updatedAt: '2026-01-01T00:00:00.000Z' },
  { alias: 'YuzuCapy', animal: 'capy', score: 185, updatedAt: '2026-01-01T00:00:00.000Z' },
  { alias: 'Guest_054', animal: 'rex', score: 54, updatedAt: '2026-01-01T00:00:00.000Z' }
];

let memoryScores = null;
let supabaseClient = null;
const rateBuckets = new Map();
const presenceMap = new Map();

function getSupabaseClient() {
  if (supabaseClient) return supabaseClient;
  const url = (process.env.SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !key) return null;

  supabaseClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  return supabaseClient;
}

function readScores() {
  if (memoryScores) return memoryScores;
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        memoryScores = parsed;
        return memoryScores;
      }
    }
  } catch {
    // Fall back to in-memory seed if tmp storage is unavailable
  }
  memoryScores = DEFAULT_SCORES.map((entry) => ({ ...entry }));
  return memoryScores;
}

function writeScores(scores) {
  memoryScores = scores;
  try {
    fs.writeFileSync(STORE_PATH, JSON.stringify(scores), 'utf8');
  } catch {
    // Ignore read-only filesystem errors in constrained environments
  }
}

function getTopLeaderboard(limit = 10) {
  const scores = readScores();
  return [...scores]
    .sort((a, b) => b.score - a.score || a.updatedAt.localeCompare(b.updatedAt))
    .slice(0, limit);
}

function recordScore({ alias, animal, score }) {
  const scores = [...readScores()];
  const normalizedAlias = alias.trim();
  const now = new Date().toISOString();

  const existingIdx = scores.findIndex(
    (entry) => entry.alias.toLowerCase() === normalizedAlias.toLowerCase()
  );

  let isPersonalBest = true;
  if (existingIdx !== -1) {
    if (score > scores[existingIdx].score) {
      scores[existingIdx] = {
        alias: normalizedAlias,
        animal,
        score,
        updatedAt: now
      };
    } else {
      isPersonalBest = false;
    }
  } else {
    scores.push({
      alias: normalizedAlias,
      animal,
      score,
      updatedAt: now
    });
  }

  scores.sort((a, b) => b.score - a.score || a.updatedAt.localeCompare(b.updatedAt));
  const trimmed = scores.slice(0, MAX_ENTRIES);
  writeScores(trimmed);

  return {
    top10: trimmed.slice(0, 10),
    isPersonalBest
  };
}

function checkRateLimit(ip, limit = 20, windowMs = 60_000) {
  const now = Date.now();
  const key = ip || 'unknown';
  const bucket = rateBuckets.get(key) || { count: 0, resetAt: now + windowMs };

  if (now >= bucket.resetAt) {
    bucket.count = 0;
    bucket.resetAt = now + windowMs;
  }

  bucket.count += 1;
  rateBuckets.set(key, bucket);

  const remaining = Math.max(0, limit - bucket.count);
  const resetSeconds = Math.ceil(bucket.resetAt / 1000);

  return {
    allowed: bucket.count <= limit,
    limit,
    remaining,
    resetSeconds
  };
}

function recordPresence(sessionId) {
  const now = Date.now();
  const cutoff = now - 45_000;
  for (const [id, ts] of presenceMap.entries()) {
    if (ts < cutoff) presenceMap.delete(id);
  }
  if (sessionId) {
    presenceMap.set(sessionId, now);
  }
  return Math.max(1, presenceMap.size);
}

module.exports = {
  VALID_ANIMALS,
  getSupabaseClient,
  getTopLeaderboard,
  recordScore,
  checkRateLimit,
  recordPresence
};
