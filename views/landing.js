// Server-side render of one offer landing page.
const testimonials = require('./testimonials.json');

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const fs = require('fs');
const path = require('path');
// CSS and JS are inlined into the HTML: one request instead of three, nothing render-blocking.
const CSS = fs.readFileSync(path.join(__dirname, '..', 'public', 'assets', 'style.css'), 'utf8').replace(/\s*\n\s*/g, '');
const JS = fs.readFileSync(path.join(__dirname, '..', 'public', 'assets', 'app.js'), 'utf8');

module.exports = function renderLanding({ slug, offer, visitId, pvEventId, vcEventId, pixelId, assetBase, preview, inline = true }) {
  const assetOrigin = /^https?:\/\//.test(assetBase || '') ? new URL(assetBase).origin : '';
  const A = (p) => (p.startsWith('http') ? p : assetBase + p);
  const go = (place) => `/go/${esc(slug)}?v=${esc(visitId)}&p=${esc(place)}`;
  const cta = (place, cls = 'btn btn-gold') =>
    `<a class="${cls}" href="${go(place)}" data-place="${esc(place)}" data-cta>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.6-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z"/></svg>
      <span>${esc(offer.cta)}</span></a>`;

  const pixel = pixelId && !preview ? `
<script>
!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
fbq('init','${esc(pixelId)}');
fbq('track','PageView',{},{eventID:'${esc(pvEventId)}'});
fbq('track','ViewContent',{content_name:'${esc(slug)}',content_category:'landing'},{eventID:'${esc(vcEventId)}'});
</script>` : '';

  const cards = testimonials.map((t) => `
      <button type="button" class="vc" data-video="${esc(A(t.video))}" aria-label="${esc(t.name)}, ${esc(t.company)}: videoni koʻrish">
        <img src="${esc(A(t.poster))}" alt="" width="540" height="960" loading="lazy">
        <span class="vc-play" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.6-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z"/></svg></span>
        <span class="vc-who"><b>${esc(t.name)}</b><span>${esc(t.company)}</span></span>
      </button>`).join('');

  return `<!doctype html>
<html lang="uz">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(offer.title)}</title>
<meta name="description" content="${esc(offer.videoTitle)} — bepul video dars, Telegram botda.">
<meta name="robots" content="noindex">
<link rel="preload" href="/fonts/inter-latin.woff2" as="font" type="font/woff2" crossorigin>
${assetOrigin ? `<link rel="preconnect" href="${esc(assetOrigin)}">` : ''}
<link rel="preconnect" href="https://t.me">
${pixelId && !preview ? '<link rel="preconnect" href="https://connect.facebook.net">' : ''}
${inline ? `<style>${CSS}</style>` : '<link rel="stylesheet" href="/assets/style.css">'}
<meta name="theme-color" content="#0d1a3a">
${pixel}
</head>
<body data-offer="${esc(slug)}">
<header class="bar"><div class="wrap bar-in">
  <a class="brand" href="#top">VERDA <span>AKADEMIYA</span></a>
  ${cta('header', 'btn btn-gold btn-sm')}
</div></header>

<main id="top">
<section class="hero"><div class="wrap hero-grid">
  <div class="hero-copy">
    <p class="eyebrow">${esc(offer.kicker)}</p>
    <h1>${offer.h1}</h1>
    <p class="sub">${esc(offer.sub)}</p>
    <p class="label">${esc(offer.painsTitle)}</p>
    <ul class="pains">${offer.pains.map((p) => `<li><span class="x" aria-hidden="true">✕</span><span>${p}</span></li>`).join('')}</ul>
    <p class="cause">${offer.cause}</p>
    <a class="vchip" href="${go('chip')}" data-place="chip" data-cta><span class="vchip-ic" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.6-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z"/></svg></span><span><small>${esc(offer.videoLen)}</small>«${esc(offer.videoTitle)}»</span></a>
    <div class="cta-row">${cta('hero')}<p class="micro">Telegram botda · 0 soʻm · roʻyxatdan oʻtish shart emas</p></div>
  </div>
  <aside class="vcard">
    <div class="vthumb">
      <img src="${esc(A(offer.image))}" alt="VERDA qoʻllanmasi" width="900" height="1080" loading="lazy" decoding="async">
      <a class="vplay" href="${go('thumb')}" data-place="thumb" data-cta aria-label="${esc(offer.cta)}">
        <svg width="34" height="34" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.6-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z"/></svg>
      </a>
    </div>
    <p class="vtag">${esc(offer.videoLen)}</p>
    <p class="vtitle">«${esc(offer.videoTitle)}»</p>
  </aside>
</div></section>

<section class="cost"><div class="wrap">
  <p class="eyebrow dark">Raqamlarda</p>
  <h2>${esc(offer.costTitle)}</h2>
  <div class="cost-grid">${offer.costs.map((c) => `<div class="cost-item"><b>${esc(c.n)}</b><span>${esc(c.t)}</span></div>`).join('')}</div>
</div></section>

<section class="learn"><div class="wrap learn-grid">
  <div>
    <p class="eyebrow dark">Bepul videoda</p>
    <h2>«${esc(offer.videoTitle)}»</h2>
    <p class="muted">Nazariya emas — Oʻzbekistondagi korxonalarda ishlatilgan tayyor tartib.</p>
  </div>
  <ol class="learn-list">${offer.learn.map((l, i) => `<li><span class="n">${String(i + 1).padStart(2, '0')}</span><span>${l}</span></li>`).join('')}</ol>
</div>
<div class="wrap center">${cta('learn')}</div></section>

<section class="proof"><div class="wrap">
  <p class="eyebrow dark">Qoʻllanmani ishlatganlar</p>
  <h2>${offer.proofTitle}</h2>
</div>
<div class="loop" aria-label="Mijozlar fikri"><div class="loop-track">${cards}</div></div>
</section>

<section class="steps"><div class="wrap">
  <p class="eyebrow dark">Qanday koʻriladi</p>
  <h2>3 qadam — 1 daqiqa</h2>
  <div class="step-grid">
    <div class="step"><b>1</b><span>Pastdagi <strong>«${esc(offer.cta)}»</strong> tugmasini bosing</span></div>
    <div class="step"><b>2</b><span>Telegram ochiladi — <strong>«Start»</strong> ni bosing</span></div>
    <div class="step"><b>3</b><span>Bot videoni <strong>darhol</strong> yuboradi</span></div>
  </div>
</div></section>

<section class="final"><div class="wrap final-in">
  <h2>${offer.finalH}</h2>
  <p>Video bepul. Telegram bot orqali hozir koʻrishingiz mumkin.</p>
  ${cta('final')}
</div></section>
</main>

<footer class="foot"><div class="wrap">© VERDA akademiya</div></footer>

<div class="sticky">${cta('sticky', 'btn btn-gold btn-block')}</div>

<dialog class="vmodal" id="vmodal"><button class="vclose" type="button" aria-label="Yopish">✕</button><video playsinline controls preload="none"></video></dialog>

<script>window.__V=${JSON.stringify({ offer: slug })};</script>
${inline ? `<script>${JS}</script>` : '<script src="/assets/app.js" defer></script>'}
</body>
</html>`;
};
