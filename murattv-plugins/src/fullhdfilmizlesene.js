// @provider {"id":"fullhdfilmizlesene", "name":"FullHDFilmizlesene", "types":["movie"], "domain":"fullhdfilmizlesene.now", "version":"2.0.0", "description":"FullHDFilmizlesene: Türkçe dublaj & altyazılı 1080p filmler (RapidVid/FirePlayer HLS)."}

function fhdfSearch(base, q) {
  return reqFull(base + "/arama/" + encodeURIComponent(q), { referer: base + "/" }).then(function (r) {
    var actualBase = originOf(r.url) || base;
    var items = [], seen = {};
    all(/<li[^>]+class="[^"]*\bfilm\b[^"]*"[^>]*>([\s\S]*?)<\/li>/gi, r.text).forEach(function (m) {
      var li = m[1];
      var href = first(/href="([^"]*\/film\/[^"]+)"/i, li);
      if (!href) return;
      var u = abs(actualBase, href);
      if (seen[u]) return;
      seen[u] = 1;
      var title = decode(first(/class="film-title"[^>]*>([^<]+)/i, li) || "");
      var alt = decode(first(/class="kt"[^>]*>([^<]+)/i, li) || "");
      var yr = first(/class="film-yil"[^>]*>(\d{4})/i, li);
      if (title || alt) items.push({ url: u, title: title || alt, alt: alt, year: yr });
    });
    return items;
  }).catch(function () { return []; });
}

var getStreams = safeProvider("FullHDFilmizlesene", function (id, mediaType) {
  if (mediaType === "tv" || mediaType === "series") return [];
  var base, info, pageUrl;
  return Promise.all([
    resolveDomain("fullhdfilmizlesene", "xebec", "https://www.fullhdfilmizlesene.now"),
    titlesFor(id, mediaType),
  ]).then(function (arr) {
    base = arr[0]; info = arr[1];
    return findByTitles(info, function (q) { return fhdfSearch(base, q); });
  }).then(function (hit) {
    if (!hit) return null;
    pageUrl = hit.url;
    return req(pageUrl, { referer: base + "/" });
  }).then(function (html) {
    if (!html) return [];
    var scx = jsonAfter(html, "scx =") || jsonAfter(html, "scx=");
    if (!scx) return [];
    var players = [];
    Object.keys(scx).forEach(function (k) {
      var e = scx[k] || {}, sx = e.sx || {};
      var name = e.tt ? b64decode(e.tt) : k;
      var list = [].concat(sx.t || []);
      (sx.p || []).forEach(function (p) {
        if (typeof p === "string") list.push(p);
        else if (p && typeof p === "object") Object.keys(p).forEach(function (kk) { if (typeof p[kk] === "string") list.push(p[kk]); });
      });
      list.forEach(function (enc) {
        var link = b64decode(rot13(enc));
        if (/^https?:\/\//.test(link)) players.push({ name: name, url: link, order: e.order || 99 });
      });
    });
    players.sort(function (a, b) { return a.order - b.order; });
    return seq(players.slice(0, 6), function (p) {
      return extract(p.url, pageUrl, null).then(function (s) {
        if (!s) return [];
        var isDub = /dublaj/i.test(p.name);
        var isSub = /altyaz/i.test(p.name);
        var r = row("FullHDFilmizlesene", p.name, s.file, {
          referer: s.referer, hls: /\.m3u8|\/hls\/|\/list\//i.test(s.file),
          lang: isDub ? "dublaj" : isSub ? "altyazi" : "",
          quality: "1080p", subtitles: s.subs
        });
        return r ? [r] : [];
      });
    });
  });
});

module.exports = { getStreams: getStreams };
