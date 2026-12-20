const KV_KEY = 'announcement:current';
const STATUS_KEY = 'site:status';

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-cache',
    'content-type': 'application/json; charset=utf-8',
  };
}

function getKV(env) {
  return env?.STATS_KV ?? globalThis?.STATS_KV;
}

function getAdminPassword(env) {
  const password = env?.ADMIN_PASSWORD ?? globalThis?.ADMIN_PASSWORD;
  return typeof password === 'string' && password.length > 0 ? password : '';
}

function extractBearerToken(request) {
  const header = request.headers.get('Authorization') || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

function timingSafeEqual(a, b) {
  const encoder = new TextEncoder();
  const ba = encoder.encode(a);
  const bb = encoder.encode(b);
  let diff = ba.length ^ bb.length;
  const len = Math.max(ba.length, bb.length, 1);
  for (let i = 0; i < len; i += 1) {
    diff |= (ba.length ? ba[i % ba.length] : 0) ^ (bb.length ? bb[i % bb.length] : 0);
  }
  return diff === 0;
}

function isAdminAuthorized(request, env) {
  const adminPassword = getAdminPassword(env);
  if (!adminPassword) return false;
  const providedPassword = extractBearerToken(request);
  if (!providedPassword) return false;
  return timingSafeEqual(providedPassword, adminPassword);
}

async function isSiteActive(env) {
  const flag = env?.ANNOUNCEMENT_ENABLED ?? globalThis?.ANNOUNCEMENT_ENABLED;
  // Env var override: explicitly disabled at deployment level
  if (flag === false || flag === '0' || flag === 'false') return false;

  const kv = getKV(env);
  if (!kv) return false;

  try {
    const status = await kv.get(STATUS_KEY, 'json');
    return status?.enabled !== false;
  } catch {
    return true;
  }
}

const HISTORY_KEY = 'announcement:history';
const MAX_HISTORY = 20;
const SEMANTIC_ROUTE_PATTERN = /^[a-z0-9][a-z0-9._-]{0,127}$/i;
const RESERVED_ROUTE_PARAMS = { route: true, plugin: true, page: true };

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeAnnouncementAction(value) {
  if (!isRecord(value)) return { error: 'action must be an object' };
  const label = typeof value.label === 'string' ? value.label.trim() : '';
  const route = typeof value.route === 'string' ? value.route.trim() : '';
  if (!label || !route) return { error: 'action.label and action.route are required' };
  if (!SEMANTIC_ROUTE_PATTERN.test(route)) {
    return { error: 'action.route must be an internal semantic route identifier' };
  }
  if (value.dismissOnClick !== undefined && typeof value.dismissOnClick !== 'boolean') {
    return { error: 'action.dismissOnClick must be a boolean' };
  }

  let params;
  if (value.params !== undefined) {
    if (!isRecord(value.params)) return { error: 'action.params must be an object' };
    const entries = Object.entries(value.params);
    for (const [key, param] of entries) {
      if (!key || key !== key.trim() || RESERVED_ROUTE_PARAMS[key]) {
        return { error: `Invalid action params key: ${key || '(empty)'}` };
      }
      if (typeof param !== 'string') {
        return { error: `action.params.${key} must be a string` };
      }
    }
    params = Object.fromEntries(entries);
  }

  return {
    action: {
      label,
      route,
      ...(params !== undefined ? { params } : {}),
      dismissOnClick: value.dismissOnClick !== false,
    },
  };
}

function supportsActions(url) {
  return url.searchParams.getAll('capabilities').some((value) =>
    value.split(',').some((capability) => capability.trim() === 'actions')
  );
}

export async function onRequestGet({ request, env }) {
  try {
    const kv = getKV(env);
    if (!kv) {
      return new Response(
        JSON.stringify({ error: 'KV not configured' }),
        { status: 503, headers: corsHeaders() }
      );
    }

    const isAdmin = isAdminAuthorized(request, env);
    const url = new URL(request.url);
    const wantHistory = url.searchParams.get('history') === 'true';

    if (wantHistory) {
      const [active, history] = await Promise.all([
        isAdmin ? Promise.resolve(true) : isSiteActive(env),
        kv.get(HISTORY_KEY, 'json'),
      ]);
      if (!active) {
        return new Response(
          JSON.stringify({ message: 'Announcement system disabled' }),
          { status: 404, headers: corsHeaders() }
        );
      }
      return new Response(JSON.stringify(history || { entries: [] }), {
        headers: corsHeaders(),
      });
    }

    const [active, data] = await Promise.all([
      isAdmin ? Promise.resolve(true) : isSiteActive(env),
      kv.get(KV_KEY, 'json'),
    ]);
    if (!active) {
      return new Response(
        JSON.stringify({ message: 'Announcement system disabled' }),
        { status: 404, headers: corsHeaders() }
      );
    }

    if (!data) {
      return new Response(
        JSON.stringify({ message: 'No active announcement' }),
        { status: 404, headers: corsHeaders() }
      );
    }

    // Filter future announcements on the edge
    if (data.publishedAt && new Date(data.publishedAt).getTime() > Date.now()) {
      return new Response(
        JSON.stringify({ message: 'Announcement not yet published' }),
        { status: 404, headers: corsHeaders() }
      );
    }

    // Filter expired on the edge so clients never see stale data
    if (data.expireAt && new Date(data.expireAt).getTime() <= Date.now()) {
      return new Response(
        JSON.stringify({ message: 'Announcement expired' }),
        { status: 404, headers: corsHeaders() }
      );
    }

    if (!isAdmin && !supportsActions(url) && isRecord(data) && data.action !== undefined) {
      return new Response(
        JSON.stringify({ message: 'Announcement requires an action-capable client' }),
        { status: 404, headers: corsHeaders() }
      );
    }

    return new Response(JSON.stringify(data), {
      headers: corsHeaders(),
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err.message }),
      { status: 500, headers: corsHeaders() }
    );
  }
}

export async function onRequestPost({ request, env }) {
  try {
    const kv = getKV(env);

    if (!kv) {
      return new Response(
        JSON.stringify({ error: 'KV not configured' }),
        { status: 503, headers: corsHeaders() }
      );
    }

    if (!getAdminPassword(env)) {
      return new Response(
        JSON.stringify({ error: 'Admin not configured' }),
        { status: 403, headers: corsHeaders() }
      );
    }

    if (!isAdminAuthorized(request, env)) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: corsHeaders() }
      );
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return new Response(
        JSON.stringify({ error: 'Invalid JSON body' }),
        { status: 400, headers: corsHeaders() }
      );
    }

    const id = String(body.id || '').trim();
    const title = String(body.title || '').trim();
    const content = String(body.content || '').trim();
    const level = String(body.level || 'info').trim();
    const publishedAt = String(body.publishedAt || new Date().toISOString()).trim();
    const expireAt = body.expireAt ? String(body.expireAt).trim() : '';

    if (!id || !title || !content) {
      return new Response(
        JSON.stringify({ error: 'Missing required fields: id, title, content' }),
        { status: 400, headers: corsHeaders() }
      );
    }

    if (!['info', 'warning', 'critical'].includes(level)) {
      return new Response(
        JSON.stringify({ error: 'Invalid level. Must be info, warning, or critical' }),
        { status: 400, headers: corsHeaders() }
      );
    }

    let action;
    if (body.action !== undefined) {
      const normalized = normalizeAnnouncementAction(body.action);
      if (normalized.error) {
        return new Response(JSON.stringify({ error: normalized.error }), {
          status: 400,
          headers: corsHeaders(),
        });
      }
      action = normalized.action;
    }

    // Archive current announcement to history before overwriting
    const current = await kv.get(KV_KEY, 'json');
    if (current) {
      const history = (await kv.get(HISTORY_KEY, 'json')) || { entries: [] };
      history.entries.unshift(current);
      if (history.entries.length > MAX_HISTORY) {
        history.entries = history.entries.slice(0, MAX_HISTORY);
      }
      await kv.put(HISTORY_KEY, JSON.stringify(history));
    }

    const announcement = {
      id,
      title,
      content,
      level,
      publishedAt,
      submittedAt: new Date().toISOString(),
      ...(expireAt ? { expireAt } : {}),
      ...(action ? { action } : {}),
    };

    await kv.put(KV_KEY, JSON.stringify(announcement));

    return new Response(JSON.stringify({ success: true, announcement }), {
      headers: corsHeaders(),
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err.message }),
      { status: 500, headers: corsHeaders() }
    );
  }
}

export async function onRequestOptions() {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}
