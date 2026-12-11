// Meta Conversions API sender.
// Docs: https://developers.facebook.com/docs/marketing-api/conversions-api
const crypto = require('crypto');

const PIXEL_ID = process.env.META_PIXEL_ID;
const TOKEN = process.env.META_CAPI_TOKEN;
const API_VERSION = process.env.META_API_VERSION || 'v23.0';
const TEST_CODE = process.env.META_TEST_EVENT_CODE || '';

const sha256 = (v) => crypto.createHash('sha256').update(String(v).trim().toLowerCase()).digest('hex');

// Uzbek numbers: keep digits, add country code if the user typed a local 9-digit number.
function normPhone(p) {
  if (!p) return null;
  let d = String(p).replace(/\D/g, '');
  if (d.length === 9) d = '998' + d;
  if (d.startsWith('00')) d = d.slice(2);
  return d.length >= 10 ? d : null;
}

// Build user_data from a stored visit row (+ optional bot user fields).
function userData(visit, extra = {}) {
  const u = {};
  if (visit) {
    if (visit.fbc) u.fbc = visit.fbc;
    if (visit.fbp) u.fbp = visit.fbp;
    if (visit.ip) u.client_ip_address = visit.ip;
    if (visit.ua) u.client_user_agent = visit.ua;
  }
  if (extra.tg_id) u.external_id = [sha256('tg:' + extra.tg_id)];
  const ph = normPhone(extra.phone);
  if (ph) u.ph = [sha256(ph)];
  if (extra.first_name) u.fn = [sha256(extra.first_name)];
  if (extra.last_name) u.ln = [sha256(extra.last_name)];
  u.country = [sha256('uz')];
  return u;
}

// Attribution fields copied into custom_data so they are visible in Events Manager
// test tool and in our own logs. Ads Manager attribution itself comes from fbc/fbp.
function adData(visit) {
  if (!visit) return {};
  const d = { offer: visit.offer };
  for (const k of ['campaign_id', 'adset_id', 'ad_id', 'placement', 'utm_campaign', 'utm_term', 'utm_content']) {
    if (visit[k]) d[k] = visit[k];
  }
  return d;
}

/**
 * send({ event_name, event_id, event_time?, visit, user, custom_data, event_source_url })
 * Returns 'sent' | 'dry_run' | 'error:<msg>'
 */
async function send({ event_name, event_id, event_time, visit, user = {}, custom_data = {}, event_source_url }) {
  const event = {
    event_name,
    event_time: event_time || Math.floor(Date.now() / 1000),
    event_id,
    action_source: 'website',
    event_source_url: event_source_url || (visit && visit.url) || undefined,
    user_data: userData(visit, user),
    custom_data: { ...adData(visit), ...custom_data },
  };
  const body = { data: [event] };
  if (TEST_CODE) body.test_event_code = TEST_CODE;

  if (!PIXEL_ID || !TOKEN) {
    console.log('[CAPI dry-run]', JSON.stringify(event));
    return 'dry_run';
  }
  try {
    const res = await fetch(`https://graph.facebook.com/${API_VERSION}/${PIXEL_ID}/events?access_token=${encodeURIComponent(TOKEN)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error('[CAPI error]', event_name, res.status, JSON.stringify(json));
      return 'error:' + (json.error && json.error.message ? json.error.message : res.status);
    }
    return 'sent';
  } catch (e) {
    console.error('[CAPI exception]', event_name, e.message);
    return 'error:' + e.message;
  }
}

module.exports = { send, sha256, normPhone };
