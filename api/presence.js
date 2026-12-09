const { getSupabaseClient, recordPresence } = require('./_store');

const SESSION_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;
const ONLINE_WINDOW_MS = 45_000;

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method !== 'POST' && req.method !== 'GET') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed. Use GET or POST.' });
  }

  let sessionId = null;
  if (req.method === 'POST') {
    let body = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        return res.status(400).json({ error: 'Invalid JSON payload.' });
      }
    }
    if (body && typeof body.sessionId === 'string' && SESSION_REGEX.test(body.sessionId)) {
      sessionId = body.sessionId;
    }
  }

  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const nowIso = new Date().toISOString();
      const activeCutoffIso = new Date(Date.now() - ONLINE_WINDOW_MS).toISOString();
      const cleanupCutoffIso = new Date(Date.now() - ONLINE_WINDOW_MS * 3).toISOString();

      if (sessionId) {
        const { error: upsertErr } = await supabase
          .from('online_presence')
          .upsert({ session_id: sessionId, last_seen: nowIso }, { onConflict: 'session_id' });
        if (upsertErr) throw upsertErr;
      }

      // Opportunistically prune stale sessions
      await supabase
        .from('online_presence')
        .delete()
        .lt('last_seen', cleanupCutoffIso);

      const { count, error: countErr } = await supabase
        .from('online_presence')
        .select('session_id', { count: 'exact', head: true })
        .gte('last_seen', activeCutoffIso);

      if (countErr) throw countErr;

      return res.status(200).json({
        onlineCount: Math.max(1, count || 1),
        source: 'supabase'
      });
    } catch {
      // Fall through to memory fallback
    }
  }

  const onlineCount = recordPresence(sessionId);
  return res.status(200).json({
    onlineCount,
    source: 'fallback'
  });
};
