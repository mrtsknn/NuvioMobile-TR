// @provider {"id":"webdramaturkey", "name":"WebDramaTurkey", "types":["movie","tv"], "domain":"webdramaturkey2.com", "version":"2.2.0", "description":"WebDramaTurkey: Kore, Çin, Japon ve Asya dizileri/filmleri (WDT FirePlayer / Vidmoly HLS)."}

function wdtSearch(base, wantSeries, q) {
  return reqFull(base + "/arama/" + encodeURIComponent(q), { referer: base + "/" }).then(function (r) {
    var actualBase = originOf(r.url) || base;
    var items = [], seen = {};
    var wantType = wantSeries ? "/dizi/" : "/film/";
    all(/<a[^>]*class="[^"]*list-title[^"]*"[^>]*>([\s\S]*?)<\/a>/gi, r.text).forEach(function (m) {
      var href = first(/href="([^"?#]+)"/i, m[0]);
      if (!href || href.indexOf(wantType) < 0 || /-bolum/i.test(href)) return;
      var u = abs(actualBase, href);
      if (!u || seen[u]) return;
      var title = decode(m[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").replace(/\s+izle$/i, "").trim();
      if (!title) return;
      seen[u] = 1;
      items.push({ url: u, title: title, year: first(/\b((?:19|20)\d{2})\b/, title) });
    });
    return items;
  }).catch(function () { return []; });
}

var getStreams = safeProvider("WebDramaTurkey", function (id, mediaType, season, episode) {
  var tv = mediaType === "tv" || mediaType === "series";
  if (tv && (!season || !episode)) return [];
  var base, info, pageUrl;
  return Promise.all([
    resolveDomain("webdramaturkey", "mihawk", "https://webdramaturkey2.com"),
    titlesFor(id, mediaType),
  ]).then(function (arr) {
    base = arr[0]; info = arr[1];
    return findByTitles(info, function (q) { return wdtSearch(base, tv, q); });
  }).then(function (hit) {
    if (!hit) return null;
    base = originOf(hit.url) || base;
    pageUrl = tv ? (hit.url.replace(/\/+$/, "") + "/" + season + "-sezon/" + episode + "-bolum") : hit.url;
    return req(pageUrl, { referer: base + "/" });
  }).then(function (html) {
    if (!html) return [];
    var players = [], seen = {};
    all(/<button[^>]*data-embed="(\d+)"[^>]*>\s*<span[^>]*class="name"[^>]*>([^<]*)<\/span>/gi, html).forEach(function (m) {
      if (seen[m[1]]) return;
      seen[m[1]] = 1;
      players.push({ id: m[1], name: decode(m[2]).replace(/\s*\((?:Aşırı\s*)?Reklamlı\)/i, "").trim() });
    });
    if (!players.length) {
      var one = first(/data-embed="(\d+)"/, html);
      if (one) players.push({ id: one, name: "WDT" });
    }
    players.sort(function (a, b) { return (/WDT/i.test(b.name) ? 1 : 0) - (/WDT/i.test(a.name) ? 1 : 0); });
    return seq(players.slice(0, 4), function (p) {
      return req(base + "/ajax/embed", {
        method: "POST", referer: pageUrl, body: "id=" + p.id,
        headers: { "X-Requested-With": "XMLHttpRequest", "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" }
      }).then(function (frag) {
        var src = abs(pageUrl, first(/<iframe[^>]+src="([^"]+)"/i, frag));
        if (!src) return [];
        var resolveTarget = /\/video\.php\?/.test(src)
          ? req(src, { referer: pageUrl, headers: { "Sec-Fetch-Dest": "iframe" } }).then(function (vh) {
              var inner = abs(src, first(/<iframe[^>]+id="main-iframe"[^>]+src="([^"]+)"/i, vh) || first(/<iframe[^>]+src="([^"]+)"/i, vh));
              if (inner) return extract(inner, base + "/", null);
              var f = first(/(?:file|src|source)\s*["']?\s*[:=]\s*["'](https?:\/\/[^"'\s<>]+\.(?:m3u8|mp4)[^"'\s<>]*)["']/i, vh.replace(/\\\//g, "/"));
              return f ? { file: f, subs: [], referer: src } : null;
            })
          : extract(src, pageUrl, null);
        return resolveTarget.then(function (s) {
          if (!s) return [];
          var r = row("WebDramaTurkey", p.name, s.file, {
            referer: s.referer, hls: /\.m3u8|\/hls\//i.test(s.file), lang: "altyazi", quality: "1080p", subtitles: s.subs
          });
          return r ? [r] : [];
        });
      }).catch(function () { return []; });
    });
  });
});

module.exports = { getStreams: getStreams };
