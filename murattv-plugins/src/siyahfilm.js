// @provider {"id":"siyahfilm", "name":"SiyahFilm", "types":["movie"], "domain":"siyahfilmizle.vip", "version":"2.1.1", "description":"SiyahFilm: Türkçe dublaj & altyazılı 1080p filmler (Vidmoly + Videoseyred HLS)."}

function wpLitespeedMovie(provider, ownKey, izleKey, defaultDomain) {
  function extractEmbeds(html, pageUrl) {
    var out = [], seen = {};
    all(/<iframe[^>]+(?:data-litespeed-src|data-src|src)="([^"]+)"/gi, html).forEach(function (m) {
      var raw = decode(m[1] || "");
      if (!raw || raw === "about:blank" || /youtube|facebook|google/i.test(raw)) return;
      var inner = first(/[?&]url=(https?:\/\/[^&]+)/i, raw);
      var u = inner ? decodeURIComponent(inner) : abs(pageUrl, raw);
      if (u && !seen[u]) { seen[u] = 1; out.push(u); }
    });
    return out;
  }
  return safeProvider(provider, function (id, mediaType) {
    if (mediaType === "tv" || mediaType === "series") return [];
    var base, info, pageUrl;
    return Promise.all([
      resolveDomain(ownKey, izleKey, defaultDomain),
      titlesFor(id, mediaType),
    ]).then(function (arr) {
      base = arr[0]; info = arr[1];
      return findByTitles(info, function (q) {
        return reqFull(base + "/?s=" + encodeURIComponent(q), { referer: base + "/" }).then(function (r) {
          var actualBase = originOf(r.url) || base;
          var items = [], seen = {};
          all(/<a[^>]+href="(https?:\/\/[^"?#]+-izle(?:-\d+)?\/?)"[^>]*>([\s\S]*?)<\/a>/gi, r.text).forEach(function (m) {
            var u = m[1].replace(/\/\d+\/?$/, "/");
            if (seen[u] || /\/(?:tur|kategori|yil|etiket|oyuncu|page)\//i.test(u)) return;
            seen[u] = 1;
            var title = decode(first(/title="([^"]*)"/, m[0]) || first(/alt="([^"]*)"/, m[0]) || m[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
            var yr = first(/\b((?:19|20)\d{2})\b/, title + " " + u);
            if (title) items.push({ url: u, base: actualBase, title: title, year: yr });
          });
          return items;
        }).catch(function () { return []; });
      });
    }).then(function (hit) {
      if (!hit || !hit.url) return [];
      pageUrl = hit.url.replace(/\/+$/, "") + "/";
      return req(pageUrl, { referer: base + "/" }).then(function (html) {
        var pages = [{ url: pageUrl, html: html }];
        var partUrls = [], seenP = {};
        var escBase = pageUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        all(new RegExp('href="(' + escBase + '\\d+/?)"', "gi"), html).forEach(function (m) {
          var pu = m[1].replace(/\/+$/, "") + "/";
          if (!seenP[pu]) { seenP[pu] = 1; partUrls.push(pu); }
        });
        return seq(partUrls.slice(0, 3), function (pu) {
          return req(pu, { referer: pageUrl }).then(function (ph) { pages.push({ url: pu, html: ph }); }, function () {});
        }).then(function () {
          var embeds = [], seenE = {};
          pages.forEach(function (pg) {
            extractEmbeds(pg.html, pg.url).forEach(function (u) {
              if (!seenE[u]) { seenE[u] = 1; embeds.push({ url: u, ref: pg.url }); }
            });
          });
          // Videoseyred & Vidmoly öncelikli
          embeds.sort(function (a, b) {
            var sa = /videoseyred/i.test(a.url) ? 0 : /vidmoly/i.test(a.url) ? 1 : 2;
            var sb = /videoseyred/i.test(b.url) ? 0 : /vidmoly/i.test(b.url) ? 1 : 2;
            return sa - sb;
          });
          return seq(embeds.slice(0, 4), function (em) {
            return extract(em.url, em.ref, info).then(function (s) {
              if (!s) return [];
              var r = row(provider, "", s.file, { referer: s.referer, hls: /\.m3u8|#/i.test(s.file) || !/\.mp4/i.test(s.file), quality: "1080p", subtitles: s.subs });
              return r ? [r] : [];
            });
          });
        });
      });
    });
  });
}

var getStreams = wpLitespeedMovie("SiyahFilm", "siyahfilm", "garp", "https://siyahfilmizle.vip");

module.exports = { getStreams: getStreams };
