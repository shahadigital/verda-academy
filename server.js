// VERDA funnel server: landing pages → Telegram bot, with Meta Pixel + Conversions API.
require('dotenv').config();
const express = require('express');
const compression = require('compression');
const crypto = require('crypto');
const path = require('path');
const db = require('./lib/db');
const capi = require('./lib/capi');
const renderLanding = require('./views/landing');
const offers = require('./offers.json');

// On Vercel a function may be frozen right after the response: keep CAPI calls alive with waitUntil.
let waitUntil = (p) => p.catch(() => {});
try { const vf = require('@vercel/functions'); if (vf && vf.waitUntil) waitUntil = (p) => vf.waitUntil(p.catch(() => {})); } catch (_) {}
// Async route wrapper: errors go to Express instead of crashing the function.
const A = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const {
  PORT = 3000,
  META_PIXEL_ID = '',
  BOT_USERNAME = 'Verda_akademiya_Bot',
  BOT_SECRET = '',
  ADMIN_KEY = '',
  ASSET_BASE = 'https://verda-akademiya.vercel.app',
  DEFAULT_OFFER = 'boshqaruv',
  COOKIE_DOMAIN = '',
} = process.env;

const app = express();
app.set('trust proxy', true); // behind nginx: req.ip = real client IP (X-Forwarded-For)
app.disable('x-powered-by');
app.use(compression());
app.use(express.json({ limit: '50kb' }));
app.use('/fonts', express.static(path.join(__dirname, 'public', 'fonts'), { maxAge: '365d', immutable: true }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1d' }));

const now = () => Date.now();
const B62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const rand62 = (n) => Array.from(crypto.randomBytes(n), (b) => B62[b % 62]).join('');
const BOT_UA = /bot|crawl|spider|facebookexternalhit|facebot|preview|slurp|headless/i;
const TOKEN_RE = /^[A-Za-z0-9_-]{4,64}$/;

function cookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach((c) => {
    const i = c.indexOf('=');
    if (i > 0) out[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim());
  });
  return out;
}
function setCookie(res, name, value, days) {
  let c = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${days * 86400}; SameSite=Lax; Secure`;
  if (COOKIE_DOMAIN) c += `; Domain=${COOKIE_DOMAIN}`;
  res.append('Set-Cookie', c);
}
const q = (v) => (typeof v === 'string' ? v.slice(0, 300) : null);

// ---------- Landing ----------
app.get('/', (req, res) => {
  const qs = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
  res.redirect(302, `/${DEFAULT_OFFER}${qs}`);
});

app.get('/:slug', A(async (req, res, next) => {
  const slug = req.params.slug;
  const offer = offers[slug];
  if (!offer) return next();

  const ua = req.get('user-agent') || '';
  const isBot = BOT_UA.test(ua);
  const ck = cookies(req);
  const t = now();

  // _fbp: browser id. Set first-party from the server so it survives ITP and matches the pixel.
  let fbp = ck._fbp;
  if (!fbp) { fbp = `fb.1.${t}.${crypto.randomInt(1e9, 1e10)}`; setCookie(res, '_fbp', fbp, 90); }
  // _fbc: click id from the ad (fbclid). Required for Ads Manager attribution of server events.
  let fbc = ck._fbc || null;
  const fbclid = q(req.query.fbclid);
  if (fbclid && !(fbc && fbc.endsWith('.' + fbclid))) { fbc = `fb.1.${t}.${fbclid}`; setCookie(res, '_fbc', fbc, 90); }

  const visitId = rand62(14);
  const url = `${req.protocol}://${req.get('host')}${req.originalUrl}`.slice(0, 1000);
  const visit = {
    id: visitId, created_at: t, offer: slug, url, referrer: q(req.get('referer')),
    utm_source: q(req.query.utm_source), utm_medium: q(req.query.utm_medium), utm_campaign: q(req.query.utm_campaign),
    utm_term: q(req.query.utm_term), utm_content: q(req.query.utm_content),
    campaign_id: q(req.query.cid), adset_id: q(req.query.asid), ad_id: q(req.query.aid),
    placement: q(req.query.pl), site_source: q(req.query.site),
    fbclid, fbc, fbp, ip: req.ip, ua: ua.slice(0, 400),
  };
  const pvEventId = 'pv_' + visitId;
  const vcEventId = 'vc_' + visitId;

  if (!isBot) {
    const cols = Object.keys(visit);
    await db.run(`INSERT INTO visits (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, cols.map((k) => visit[k]));
    waitUntil(Promise.all([
      capi.send({ event_name: 'PageView', event_id: pvEventId, visit }),
      capi.send({ event_name: 'ViewContent', event_id: vcEventId, visit, custom_data: { content_name: slug, content_category: 'landing' } }),
    ]));
  }

  res.set('Cache-Control', 'no-store');
  res.type('html').send(renderLanding({ slug, offer, visitId, pvEventId, vcEventId, pixelId: META_PIXEL_ID, assetBase: ASSET_BASE }));
}));

// ---------- CTA → Telegram ----------
app.get('/go/:slug', A(async (req, res) => {
  const slug = offers[req.params.slug] ? req.params.slug : DEFAULT_OFFER;
  const offer = offers[slug];
  let visit = req.query.v ? await db.get('SELECT * FROM visits WHERE id = ?', [String(req.query.v)]) : null;

  if (!visit) { // direct hit without a recorded visit (cookies off, crawler preview, old link)
    const ck = cookies(req);
    visit = { id: 'd' + rand62(13), created_at: now(), offer: slug, url: `${req.protocol}://${req.get('host')}/${slug}`,
      fbc: ck._fbc || null, fbp: ck._fbp || null, ip: req.ip, ua: (req.get('user-agent') || '').slice(0, 400) };
    await db.run('INSERT INTO visits (id,created_at,offer,url,fbc,fbp,ip,ua) VALUES (?,?,?,?,?,?,?,?)', [visit.id, visit.created_at, visit.offer, visit.url, visit.fbc, visit.fbp, visit.ip, visit.ua]);
  }

  const token = (offer.code || 'x') + rand62(11); // Telegram start param: A-Za-z0-9_- , max 64
  await db.run('INSERT INTO clicks (token,visit_id,created_at,place) VALUES (?,?,?,?)', [token, visit.id, now(), q(req.query.p)]);
  const eid = typeof req.query.e === 'string' && /^[\w-]{4,80}$/.test(req.query.e) ? req.query.e : 'bc_' + token;
  if (!BOT_UA.test(req.get('user-agent') || '')) {
    waitUntil(capi.send({ event_name: 'BotClick', event_id: eid, visit, custom_data: { place: q(req.query.p) } }));
  }

  const bot = offer.bot || BOT_USERNAME;
  res.set('Cache-Control', 'no-store');
  res.redirect(302, `https://t.me/${bot}?start=${token}`);
}));

// ---------- Bot API (called by the Telegram bot backend) ----------
function botAuth(req, res, next) {
  const got = Buffer.from(String(req.get('x-bot-secret') || ''));
  const exp = Buffer.from(BOT_SECRET);
  if (!BOT_SECRET || got.length !== exp.length || !crypto.timingSafeEqual(got, exp)) return res.status(401).json({ ok: false, error: 'unauthorized' });
  next();
}

async function contextFor(tgId) {
  const user = await db.get('SELECT * FROM bot_users WHERE tg_id = ?', [tgId]);
  const click = user && user.token ? await db.get('SELECT * FROM clicks WHERE token = ?', [user.token]) : null;
  const visit = click ? await db.get('SELECT * FROM visits WHERE id = ?', [click.visit_id]) : null;
  return { user, click, visit };
}
async function alreadySent(tgId, name, step = null) {
  return !!(await db.get(`SELECT 1 AS x FROM events WHERE tg_id = ? AND name = ? AND COALESCE(step,'') = COALESCE(?, '') AND capi_status IN ('sent','dry_run') LIMIT 1`, [tgId, name, step]));
}
async function logEvent(tgId, token, name, step, status) {
  await db.run('INSERT INTO events (created_at,tg_id,token,name,step,capi_status) VALUES (?,?,?,?,?,?)', [now(), tgId, token, name, step, status]);
}

// POST /api/bot/start  { token?, tg_id, username?, first_name?, last_name?, language_code? }
app.post('/api/bot/start', botAuth, A(async (req, res) => {
  const b = req.body || {};
  const tgId = String(b.tg_id || '').trim();
  if (!/^\d{3,20}$/.test(tgId)) return res.status(400).json({ ok: false, error: 'tg_id required' });
  const token = typeof b.token === 'string' && TOKEN_RE.test(b.token) ? b.token : null;
  const click = token ? await db.get('SELECT * FROM clicks WHERE token = ?', [token]) : null;

  const existing = await db.get('SELECT * FROM bot_users WHERE tg_id = ?', [tgId]);
  const t = now();
  if (!existing) {
    await db.run('INSERT INTO bot_users (tg_id,token,username,first_name,last_name,first_start_at) VALUES (?,?,?,?,?,?)',
      [tgId, click ? token : null, q(b.username), q(b.first_name), q(b.last_name), t]);
  } else {
    await db.run('UPDATE bot_users SET token = COALESCE(?, token), username = COALESCE(?, username), first_name = COALESCE(?, first_name), last_name = COALESCE(?, last_name) WHERE tg_id = ?',
      [click ? token : null, q(b.username), q(b.first_name), q(b.last_name), tgId]);
  }
  if (click && !click.started_at) await db.run('UPDATE clicks SET started_at = ?, tg_id = ? WHERE token = ?', [t, tgId, token]);

  const { visit } = await contextFor(tgId);
  let capiStatus = 'skipped';
  if (visit && !(await alreadySent(tgId, 'CompleteRegistration'))) {
    capiStatus = await capi.send({
      event_name: 'CompleteRegistration', event_id: 'reg_' + tgId, visit,
      user: { tg_id: tgId, first_name: b.first_name, last_name: b.last_name },
      custom_data: { content_name: 'telegram_bot_start', status: 'started' },
    });
    await logEvent(tgId, token, 'CompleteRegistration', null, capiStatus);
  }

  const offer = visit ? offers[visit.offer] : null;
  res.json({
    ok: true,
    source: visit ? 'ads_or_site' : 'organic',
    is_new: !existing,
    offer: visit ? visit.offer : null,           // boshqaruv | qoidalar | xodimlar | vaqt | bonus
    offer_video_title: offer ? offer.videoTitle : null,
    campaign: visit ? visit.utm_campaign : null,
    adset: visit ? visit.utm_term : null,
    ad: visit ? visit.utm_content : null,
    capi: capiStatus,
  });
}));

// POST /api/bot/event  { tg_id, type: video|lead|purchase|custom, step?, phone?, first_name?, last_name?, value?, currency?, order_id?, name? }
app.post('/api/bot/event', botAuth, A(async (req, res) => {
  const b = req.body || {};
  const tgId = String(b.tg_id || '').trim();
  if (!/^\d{3,20}$/.test(tgId)) return res.status(400).json({ ok: false, error: 'tg_id required' });
  const { user, visit } = await contextFor(tgId);
  if (!user) return res.status(404).json({ ok: false, error: 'unknown tg_id: call /api/bot/start first' });

  const type = String(b.type || '');
  const step = b.step != null ? String(b.step).slice(0, 40) : null;
  const userFields = { tg_id: tgId, phone: b.phone || user.phone, first_name: b.first_name || user.first_name, last_name: b.last_name || user.last_name };
  let name, eventId, custom = {}, once = true;

  if (type === 'video') {
    name = 'VideoWatched'; eventId = `vid_${tgId}_${step}`; custom = { video_step: step };
  } else if (type === 'lead') {
    name = 'Lead'; eventId = 'lead_' + tgId; custom = { content_name: 'telegram_bot_contact' };
    const ph = capi.normPhone(b.phone);
    await db.run('UPDATE bot_users SET phone = COALESCE(?, phone), lead_at = COALESCE(lead_at, ?) WHERE tg_id = ?', [ph, now(), tgId]);
  } else if (type === 'purchase') {
    const value = Number(b.value);
    if (!(value > 0)) return res.status(400).json({ ok: false, error: 'value required' });
    const currency = /^[A-Z]{3}$/.test(b.currency || '') ? b.currency : 'UZS';
    name = 'Purchase'; once = false;
    eventId = 'pur_' + (b.order_id ? String(b.order_id).slice(0, 60) : tgId + '_' + now());
    custom = { value, currency };
    await db.run('UPDATE bot_users SET purchase_at = ?, purchase_value = ?, purchase_currency = ? WHERE tg_id = ?', [now(), value, currency, tgId]);
  } else if (type === 'custom' && /^[A-Za-z][A-Za-z0-9_]{2,39}$/.test(b.name || '')) {
    name = b.name; eventId = `c_${name}_${tgId}_${step || ''}`;
  } else {
    return res.status(400).json({ ok: false, error: 'type must be video | lead | purchase | custom' });
  }

  if (once && (await alreadySent(tgId, name, type === 'video' ? step : null))) return res.json({ ok: true, capi: 'duplicate_skipped' });
  let status = 'no_ad_context';
  if (visit) status = await capi.send({ event_name: name, event_id: eventId, visit, user: userFields, custom_data: custom });
  await logEvent(tgId, user.token, name, type === 'video' ? step : null, status);
  res.json({ ok: true, event: name, capi: status, source: visit ? 'ads_or_site' : 'organic' });
}));

// ---------- Report ----------
function adminAuth(req, res, next) {
  if (!ADMIN_KEY || req.query.key !== ADMIN_KEY) return res.status(401).send('unauthorized');
  next();
}
app.get('/admin/report.json', adminAuth, A(async (req, res) => res.json(await report(req))));
app.get('/admin', adminAuth, A(async (req, res) => {
  const r = await report(req);
  const row = (x) => `<tr><td>${esc(x.k1)}</td><td>${esc(x.k2)}</td><td>${esc(x.k3)}</td><td>${x.visits}</td><td>${x.clicks}</td><td>${x.starts}</td><td>${x.leads}</td><td>${x.sales}</td><td>${pct(x.clicks, x.visits)}</td><td>${pct(x.starts, x.clicks)}</td><td>${pct(x.leads, x.starts)}</td></tr>`;
  res.type('html').send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Verda funnel</title>
  <style>body{font:14px Inter,system-ui;margin:24px;color:#0e1b3d}table{border-collapse:collapse;width:100%;margin:12px 0 32px}td,th{border:1px solid #ddd;padding:6px 8px;text-align:left}th{background:#0d1a3a;color:#f0c674}h2{margin-top:28px}</style>
  <h1>Verda funnel — oxirgi ${r.days} kun</h1>
  <p>Jami: ${r.total.visits} tashrif · ${r.total.clicks} botga bosish · ${r.total.starts} start · ${r.total.leads} kontakt · ${r.total.sales} sotuv</p>
  <h2>Offer boʻyicha</h2><table><tr><th>Offer</th><th></th><th></th><th>Tashrif</th><th>Bosish</th><th>Start</th><th>Lead</th><th>Sotuv</th><th>Sayt→bosish</th><th>Bosish→start</th><th>Start→lead</th></tr>${r.byOffer.map(row).join('')}</table>
  <h2>Kampaniya / auditoriya (ad set) / video (ad)</h2><table><tr><th>Kampaniya</th><th>Ad set</th><th>Ad</th><th>Tashrif</th><th>Bosish</th><th>Start</th><th>Lead</th><th>Sotuv</th><th>Sayt→bosish</th><th>Bosish→start</th><th>Start→lead</th></tr>${r.byAd.map(row).join('')}</table>
  <p><a href="/admin/leads.csv?key=${encodeURIComponent(req.query.key)}&days=${r.days}">Leadlarni CSV yuklab olish</a> · ?days=1 | 7 | 30</p>`);
}));
app.get('/admin/leads.csv', adminAuth, A(async (req, res) => {
  const since = now() - Math.min(Number(req.query.days) || 30, 365) * 86400000;
  const rows = await db.all(`SELECT u.tg_id,u.username,u.first_name,u.phone,u.first_start_at,u.lead_at,u.purchase_value,
    v.offer,v.utm_campaign,v.utm_term,v.utm_content,v.campaign_id,v.adset_id,v.ad_id,v.placement
    FROM bot_users u LEFT JOIN clicks c ON c.token=u.token LEFT JOIN visits v ON v.id=c.visit_id
    WHERE u.first_start_at >= ? ORDER BY u.first_start_at DESC`, [since]);
  const cols = ['tg_id', 'username', 'first_name', 'phone', 'first_start_at', 'lead_at', 'purchase_value', 'offer', 'utm_campaign', 'utm_term', 'utm_content', 'campaign_id', 'adset_id', 'ad_id', 'placement'];
  const fmt = (k, v) => (k.endsWith('_at') && v ? new Date(Number(v)).toISOString() : v ?? '');
  const csv = [cols.join(',')].concat(rows.map((r) => cols.map((k) => `"${String(fmt(k, r[k])).replace(/"/g, '""')}"`).join(','))).join('\n');
  res.type('text/csv').set('Content-Disposition', 'attachment; filename="verda-leads.csv"').send('﻿' + csv);
}));
app.get('/health', A(async (req, res) => { let dbOk = false; try { await db.get('SELECT 1 AS x'); dbOk = true; } catch (_) {} res.json({ ok: true, db: db.kind, db_ok: dbOk, pixel: !!META_PIXEL_ID, capi: !!process.env.META_CAPI_TOKEN, bot: BOT_USERNAME, bot_secret: !!BOT_SECRET }); }));

const esc = (s) => String(s ?? '—').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 + '%' : '—');

async function report(req) {
  const days = Math.min(Number(req.query.days) || 7, 365);
  const since = now() - days * 86400000;
  const agg = (groupCols) => `
    SELECT ${groupCols.map((c) => 'v.' + c).join(', ')},
      COUNT(DISTINCT v.id) AS visits,
      COUNT(DISTINCT c.token) AS clicks,
      COUNT(DISTINCT c.tg_id) AS starts,
      COUNT(DISTINCT CASE WHEN u.lead_at IS NOT NULL AND u.token = c.token THEN u.tg_id END) AS leads,
      COUNT(DISTINCT CASE WHEN u.purchase_at IS NOT NULL AND u.token = c.token THEN u.tg_id END) AS sales
    FROM visits v
    LEFT JOIN clicks c ON c.visit_id = v.id
    LEFT JOIN bot_users u ON u.tg_id = c.tg_id
    WHERE v.created_at >= ?
    GROUP BY ${groupCols.map((c) => 'v.' + c).join(', ')}`;
  const byOffer = (await db.all(agg(['offer']) + ' ORDER BY visits DESC', [since]))
    .map((x) => ({ k1: x.offer, k2: '', k3: '', ...x }));
  const byAd = (await db.all(agg(['utm_campaign', 'utm_term', 'utm_content']) + ' ORDER BY starts DESC, visits DESC', [since]))
    .map((x) => ({ k1: x.utm_campaign, k2: x.utm_term, k3: x.utm_content, ...x }));
  const total = byOffer.reduce((a, x) => ({ visits: a.visits + x.visits, clicks: a.clicks + x.clicks, starts: a.starts + x.starts, leads: a.leads + x.leads, sales: a.sales + x.sales }), { visits: 0, clicks: 0, starts: 0, leads: 0, sales: 0 });
  return { days, total, byOffer, byAd };
}

app.use((err, req, res, next) => { console.error('[error]', err && err.stack || err); res.status(500).json({ ok: false, error: 'server_error' }); });
app.use((req, res) => res.status(404).type('html').send('<meta charset="utf-8"><p style="font:16px system-ui;padding:40px">Sahifa topilmadi. <a href="/">Bosh sahifa</a></p>'));

if (require.main === module) app.listen(PORT, () => console.log(`Verda funnel on :${PORT} — offers: ${Object.keys(offers).join(', ')}`));
module.exports = app;
