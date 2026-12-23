// @provider {"id":"jetfilmizle", "name":"JetFilmIzle", "types":["movie"], "domain":"jetfilmizle2.biz", "version":"2.1.0", "description":"JetFilmIzle: hızlı 1080p Türkçe dublaj & altyazılı filmler (Pilavyer HLS)."}

function jetSearch(base, q) {
  return reqFull(base + "/ara?q=" + encodeURIComponent(q), { referer: base + "/" }).then(function (r) {
    var actualBase = originOf(r.url) || base;
    var items = [], seen = {};
    all(/<a[^>]+href="(https?:\/\/[^"]+\/film\/[^"?#]+)"[^>]*>([\s\S]*?)<\/a>/gi, r.text).forEach(function (m) {
      var u = m[1].replace(/\/izle\/?$/, "");
      if (seen[u]) return;
      seen[u] = 1;
      var alt = decode(first(/alt="([^"]*)"/, m[0]) || "");
      var txt = decode(m[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
      var title = alt || txt;
      var yr = first(/\b((?:19|20)\d{2})\b/, txt + " " + alt);
      if (title) items.push({ url: u, title: title, year: yr });
    });
    return items;
  }).catch(function () { return []; });
}

var getStreams = safeProvider("JetFilmIzle", function (id, mediaType) {
  if (mediaType === "tv" || mediaType === "series") return [];
  var base, info;
  return Promise.all([
    resolveDomain("jetfilmizle", null, "https://jetfilmizle2.biz"),
    titlesFor(id, mediaType),
  ]).then(function (arr) {
    base = arr[0]; info = arr[1];
    return findByTitles(info, function (q) { return jetSearch(base, q); });
  }).then(function (hit) {
    if (!hit) return [];
    var playPage = hit.url.replace(/\/+$/, "") + "/izle";
    return req(playPage, { referer: base + "/" }).then(function (html) {
      return exPilavyerFromPage(html, playPage, "JetFilmIzle");
    });
  });
});

module.exports = { getStreams: getStreams };
