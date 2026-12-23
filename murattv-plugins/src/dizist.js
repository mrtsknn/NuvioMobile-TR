// @provider {"id":"dizist", "name":"Dizist", "types":["tv"], "domain":"dizist.live", "version":"2.0.0", "description":"Dizist: Türkçe altyazılı/dublaj yabancı diziler (pichive HLS)."}

var getStreams = safeProvider("Dizist", function (id, mediaType, season, episode) {
  if (!CJ || !(mediaType === "tv" || mediaType === "series") || !season || !episode) return [];
  var base, info, pageUrl;
  return Promise.all([
    resolveDomain("dizist", null, "https://dizist.live"),
    titlesFor(id, mediaType),
  ]).then(function (arr) {
    base = arr[0]; info = arr[1];
    // Dizist yabancı dizileri özgün (İngilizce) adla açar; önce özgün ad denenir ki 429 tetiklenmesin
    var ordered = info.titles.slice().reverse();
    var slugs = [];
    ordered.forEach(function (t) { var s = slugify(t); if (s && slugs.indexOf(s) < 0) slugs.push(s); });
    return slugs.slice(0, 2).reduce(function (p, slug) {
      return p.then(function (html) {
        if (html) return html;
        var url = base + "/izle/" + slug + "-" + season + "-sezon-" + episode + "-bolum";
        return reqFull(url, { referer: base + "/" }).then(function (r) {
          if (!r.ok) return null;
          var title = decode(first(/<title>([^<]*)/, r.text) || "");
          if (!pick([{ title: title.replace(/\s+\d+\.\s*Sezon[\s\S]*$/i, "") }], info)) return null;
          pageUrl = r.url || url;
          return r.text;
        }, function () { return null; });
      });
    }, Promise.resolve(null));
  }).then(function (html) {
    if (!html) return [];
    var player = first(/<iframe[^>]+(?:data-src|data-lazy-src|src)="([^"]*iframe\.php[^"]*)"/i, html)
      || first(/(?:https?:)?\/\/[a-z0-9.-]*pichive\.[a-z]+\/iframe\.php\?v=[a-f0-9]+/i, html);
    if (!player) return [];
    player = abs(base, player);
    return exPichive(player, pageUrl).then(function (list) {
      return list.map(function (s) {
        return row("Dizist", s.label, s.url, { referer: s.referer, hls: true, lang: /dublaj/i.test(s.label) ? "dublaj" : /altyaz|orijinal/i.test(s.label) ? "altyazi" : "", subtitles: s.subs });
      });
    });
  });
});

module.exports = { getStreams: getStreams };
