const { VALID_ANIMALS, getSupabaseClient, recordScore, checkRateLimit } = require('./_store');

const ALIAS_REGEX = /^[a-zA-Z0-9_-]{2,14}$/;
const PROFANITY_BLOCKLIST = [
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'cunt',
  'dick',
  'cock',
  'pussy',
  'whore',
  'slut',
  'faggot',
  'nigger',
  'nigga',
  'retard',
  'nazi',
  'hitler',
  'kike',
  'chink'
];

function containsProfanity(alias) {
  const normalized = alias.toLowerCase().replace(/[_-]/g, '');
  return PROFANITY_BLOCKLIST.some((word) => normalized.includes(word));
}

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  const rate = checkRateLimit(getClientIp(req));
  res.setHeader('X-RateLimit-Limit', String(rate.limit));
  res.setHeader('X-RateLimit-Remaining', String(rate.remaining));
  res.setHeader('X-RateLimit-Reset', String(rate.resetSeconds));

  if (!rate.allowed) {
    return res.status(429).json({ error: 'Too many score submissions. Please wait a moment.' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: 'Invalid JSON payload.' });
    }
  }

  if (!body || typeof body !== 'object') {
    return res.status(400).json({ error: 'Request body is required.' });
  }

  const { alias, animal, score, elapsedMs } = body;

  if (typeof alias !== 'string' || !ALIAS_REGEX.test(alias.trim())) {
    return res.status(400).json({
      error: 'Alias must be 2-14 alphanumeric, underscore, or hyphen characters.'
    });
  }

  if (containsProfanity(alias)) {
    return res.status(400).json({ error: 'Please choose a different alias.' });
  }

  if (typeof animal !== 'string' || !VALID_ANIMALS.has(animal)) {
    return res.status(400).json({ error: 'Unknown animal ID.' });
  }

  if (!Number.isInteger(score) || score < 1 || score > 99999) {
    return res.status(400).json({ error: 'Score must be an integer between 1 and 99999.' });
  }

  if (typeof elapsedMs !== 'number' || !Number.isFinite(elapsedMs) || elapsedMs < 100) {
    return res.status(400).json({ error: 'Invalid elapsedMs value.' });
  }

  const maxPlausibleScore = (elapsedMs / 1000) * 28 + 15;
  if (score > maxPlausibleScore) {
    return res.status(403).json({ error: 'Score failed physics plausibility check.' });
  }

  const cleanAlias = alias.trim();
  const supabase = getSupabaseClient();

  if (supabase) {
    try {
      const { data: existing, error: selectErr } = await supabase
        .from('leaderboard')
        .select('alias, score')
        .ilike('alias', cleanAlias)
        .limit(1)
        .maybeSingle();

      if (selectErr) throw selectErr;

      let isPersonalBest = true;
      if (!existing || score > existing.score) {
        const { error: upsertErr } = await supabase
          .from('leaderboard')
          .upsert(
            {
              alias: existing ? existing.alias : cleanAlias,
              animal,
              score,
              updated_at: new Date().toISOString()
            },
            { onConflict: 'alias' }
          );
        if (upsertErr) throw upsertErr;
      } else {
        isPersonalBest = false;
      }

      const { data: topRows, error: topErr } = await supabase
        .from('leaderboard')
        .select('alias, animal, score, updated_at')
        .order('score', { ascending: false })
        .order('updated_at', { ascending: true })
        .limit(10);

      if (topErr) throw topErr;

      const leaderboard = (topRows || []).map((row) => ({
        alias: row.alias,
        animal: row.animal,
        score: row.score,
        updatedAt: row.updated_at
      }));

      return res.status(200).json({
        ok: true,
        isPersonalBest,
        leaderboard,
        source: 'supabase'
      });
    } catch {
      // Fall through to local fallback if Supabase request fails
    }
  }

  const result = recordScore({ alias: cleanAlias, animal, score });

  return res.status(200).json({
    ok: true,
    isPersonalBest: result.isPersonalBest,
    leaderboard: result.top10,
    source: 'fallback'
  });
};
