// @provider {"id":"dizilla", "name":"Dizilla", "types":["tv"], "domain":"dizilla.so", "version":"2.0.1", "description":"Dizilla: 1080p Türkçe dublaj & altyazılı yabancı diziler (pichive HLS)."}

function dizillaSearch(base, q) {
  return reqFull(base + "/ara?q=" + encodeURIComponent(q), { referer: base + "/" }).then(function (r) {
    var actualBase = originOf(r.url) || base;
    var items = [], seen = {};
    all(/<a[^>]+href="(\/dizi\/[^"?#]+)"[^>]*>([\s\S]*?)<\/a>/gi, r.text).forEach(function (m) {
      var href = m[1];
      if (/\/dizi-turu\//.test(href)) return;
      var u = actualBase + href;
      if (seen[u]) return;
      seen[u] = 1;
      var fullTag = m[0];
      var aria = decode(first(/aria-label="([^"]*)"/, fullTag) || "");
      var alt = decode(first(/alt="([^"]*)"/, fullTag) || "");
      var text = decode(m[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
      var title = alt || (aria && !/^\d+\.\s*sırada/i.test(aria) ? aria.split(/,\s*/)[0] : "") || text;
      var yr = first(/\b((?:19|20)\d{2})\b/, aria + " " + text);
      if (title) items.push({ url: u, title: title, year: yr });
    });
    return items;
  }).catch(function () { return []; });
}

var getStreams = safeProvider("Dizilla", function (id, mediaType, season, episode) {
  if (!CJ || !(mediaType === "tv" || mediaType === "series") || !season || !episode) return [];
  var base, info, epUrl;
  return Promise.all([
    resolveDomain("dizilla", "crocodile", "https://dizilla.so"),
    titlesFor(id, mediaType),
  ]).then(function (arr) {
    base = arr[0]; info = arr[1];
    return findByTitles(info, function (q) { return dizillaSearch(base, q); });
  }).then(function (hit) {
    if (!hit) return null;
    base = originOf(hit.url) || base;
    return req(hit.url, { referer: base + "/" });
  }).then(function (sh) {
    if (!sh) return null;
    // Bölüm listesi sayfadaki JSON'da: "url":"/breaking-bad-1-sezon-1-bolum-c02" (tırnaklar kaçışlı, adres kısa ya da tam)
    var re = new RegExp('"url"\\s*:\\s*"([^"]*-' + season + '-sezon-' + episode + '-bolum[^"]*)"', "i");
    epUrl = abs(base, first(re, sh.replace(/\\"/g, '"').replace(/\\\//g, "/")));
    if (!epUrl) {
      var re2 = new RegExp('href="([^"]*-' + season + '-sezon-' + episode + '-bolum[^"]*)"', "i");
      var rel = first(re2, sh);
      if (rel) epUrl = abs(base, rel);
    }
    if (!epUrl) return null;
    return req(epUrl, { referer: base + "/" });
  }).then(function (html) {
    if (!html) return [];
    var t = html.replace(/\\"/g, '"').replace(/\\\//g, "/");
    var players = [], seen = {};
    all(/\{"key":"[^"]*","lang":"(\w+)","langLabel":"([^"]*)","n":\d+,"name":"([^"]*)","quality":"([^"]*)","src":"([^"]+)"/g, t).forEach(function (m) {
      var src = m[5];
      if (!src || seen[src]) return;
      seen[src] = 1;
      players.push({ lang: m[1], langLabel: m[2], name: m[3], quality: m[4], src: src });
    });
    if (!players.length) {
      all(/https?:\/\/[a-z0-9.-]*pichive\.[a-z]+\/iframe\.php\?v=[a-f0-9]+/gi, t).forEach(function (m) {
        if (!seen[m[0]]) { seen[m[0]] = 1; players.push({ lang: "", langLabel: "", name: "", quality: "1080p", src: m[0] }); }
      });
    }
    return seq(players.slice(0, 4), function (p) {
      return exPichive(p.src, epUrl).then(function (list) {
        return list.map(function (s) {
          var lbl = [p.langLabel, p.name, s.label].filter(Boolean).join(" · ");
          var isDub = /dub/i.test(p.lang + " " + lbl);
          var isSub = /sub|altyaz/i.test(p.lang + " " + lbl);
          return row("Dizilla", lbl, s.url, {
            referer: s.referer, hls: true,
            lang: isDub ? "dublaj" : isSub ? "altyazi" : "",
            quality: p.quality || "1080p", subtitles: s.subs
          });
        });
      });
    });
  });
});

module.exports = { getStreams: getStreams };
