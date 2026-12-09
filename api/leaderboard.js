const { getSupabaseClient, getTopLeaderboard } = require('./_store');

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed. Use GET.' });
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('leaderboard')
        .select('alias, animal, score, updated_at')
        .order('score', { ascending: false })
        .order('updated_at', { ascending: true })
        .limit(10);

      if (!error && Array.isArray(data)) {
        const leaderboard = data.map((row) => ({
          alias: row.alias,
          animal: row.animal,
          score: row.score,
          updatedAt: row.updated_at
        }));
        return res.status(200).json({ leaderboard, source: 'supabase' });
      }
    } catch {
      // Fall through to graceful fallback
    }
  }

  const leaderboard = getTopLeaderboard(10);
  return res.status(200).json({
    leaderboard,
    source: 'fallback'
  });
};
