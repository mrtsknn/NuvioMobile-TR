// @provider {"id":"filmmodu", "name":"FilmModu", "types":["movie"], "domain":"filmmodu2.live", "version":"2.0.0", "description":"FilmModu (filmmodu2): hızlı 1080p Türkçe dublaj/altyazılı filmler (Pilavyer HLS)."}

var getStreams = safeProvider("FilmModu", function (id, mediaType) {
  if (mediaType === "tv" || mediaType === "series") return [];
  var base, info;
  return Promise.all([
    resolveDomain("filmmodu", null, "https://filmmodu2.live"),
    titlesFor(id, mediaType),
  ]).then(function (arr) {
    base = arr[0]; info = arr[1];
    return findByTitles(info, function (q) {
      return reqJson(base + "/ara/oneri?q=" + encodeURIComponent(q), { referer: base + "/" }).then(function (j) {
        var bucket = (j && (j.movies || j.films)) || [];
        return bucket.map(function (x) {
          return { url: abs(base, x.url), title: decode(x.title || ""), alt: decode(x.alt || ""), year: x.year };
        }).filter(function (x) { return x.url; });
      }).catch(function () {
        return req(base + "/ara?q=" + encodeURIComponent(q), { referer: base + "/" }).then(function (html) {
          var out = [], seen = {};
          all(/<a[^>]+href="(https?:\/\/[^"]+\/(?:film|movie)\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, html).forEach(function (m) {
            var u = m[1];
            if (seen[u]) return;
            seen[u] = 1;
            var alt = decode(first(/alt="([^"]*)"/, m[0]) || "");
            var txt = decode(m[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
            var title = alt || txt;
            var yr = first(/\b((?:19|20)\d{2})\b/, txt + " " + alt);
            if (title) out.push({ url: u, title: title, year: yr });
          });
          return out;
        });
      });
    });
  }).then(function (hit) {
    if (!hit) return [];
    return req(hit.url, { referer: base + "/" }).then(function (html) {
      return exPilavyerFromPage(html, hit.url, "FilmModu");
    });
  });
});

module.exports = { getStreams: getStreams };
