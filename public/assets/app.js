(function () {
  var offer = (window.__V || {}).offer;
  function rid(p) { return p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  // CTA → fire browser BotClick with the same event_id the server will send via CAPI (dedup),
  // then let the link navigate to /go/... which redirects to Telegram with a unique start token.
  document.querySelectorAll('[data-cta]').forEach(function (a) {
    a.addEventListener('click', function () {
      var eid = rid('bc');
      var place = a.getAttribute('data-place') || '';
      try { if (window.fbq) fbq('trackCustom', 'BotClick', { offer: offer, place: place }, { eventID: eid }); } catch (e) {}
      var u = new URL(a.href, location.href);
      u.searchParams.set('e', eid);
      a.href = u.pathname + u.search;
    });
  });

  // Testimonial video modal
  var dlg = document.getElementById('vmodal');
  if (dlg && dlg.showModal) {
    var vid = dlg.querySelector('video');
    document.querySelectorAll('.vc').forEach(function (b) {
      b.addEventListener('click', function () {
        vid.src = b.getAttribute('data-video');
        dlg.showModal();
        vid.play().catch(function () {});
      });
    });
    var close = function () { vid.pause(); vid.removeAttribute('src'); vid.load(); dlg.close(); };
    dlg.querySelector('.vclose').addEventListener('click', close);
    dlg.addEventListener('click', function (e) { if (e.target === dlg) close(); });
    dlg.addEventListener('cancel', function () { vid.pause(); });
  }
})();
