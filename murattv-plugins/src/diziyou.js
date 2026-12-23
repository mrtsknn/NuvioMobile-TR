// @provider {"id":"diziyou", "name":"DiziYou", "types":["tv"], "domain":"diziyou.love", "version":"2.0.0", "description":"DiziYou: Türkçe dublaj & altyazılı 1080p yabancı diziler (doğrudan HLS + TR/EN altyazı)."}

function diziyouSearch(base, q) {
  return req(base + "/?s=" + encodeURIComponent(q), { referer: base + "/" }).then(function (html) {
    var items = [], seen = {};
    all(/<div[^>]+id="list-series"[\s\S]*?<a[^>]+href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, html).forEach(function (m) {
      var u = m[1];
      if (seen[u]) return;
      seen[u] = 1;
      var title = decode(m[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
      if (title) items.push({ url: u, title: title });
    });
    if (!items.length) {
      all(/<a[^>]+href="(https?:\/\/[^/]+\/([a-z0-9-]+)\/)"[^>]*title="([^"]{2,90})"/gi, html).forEach(function (m) {
        var u = m[1], slug = m[2];
        if (seen[u] || /-sezon-|-bolum|^(?:category|page|tag|feed|uye-ol|giris|dizi-arsivi)$/.test(slug)) return;
        seen[u] = 1;
        items.push({ url: u, title: decode(m[3]) });
      });
    }
    return items;
  }).catch(function () { return []; });
}

var getStreams = safeProvider("DiziYou", function (id, mediaType, season, episode) {
  if (!(mediaType === "tv" || mediaType === "series") || !season || !episode) return [];
  var base, info, epUrl;
  return Promise.all([
    resolveDomain("diziyou", null, "https://www.diziyou.love"),
    titlesFor(id, mediaType),
  ]).then(function (arr) {
    base = arr[0]; info = arr[1];
    // 1. Önce hızlı doğrudan slug dene (özgün ad öne alınır)
    var ordered = info.titles.slice().reverse();
    var slugs = [];
    ordered.forEach(function (t) { var s = slugify(t); if (s && slugs.indexOf(s) < 0) slugs.push(s); });
    return slugs.slice(0, 2).reduce(function (p, sl) {
      return p.then(function (html) {
        if (html) return html;
        var u = base + "/" + sl + "-" + season + "-sezon-" + episode + "-bolum/";
        return reqFull(u, { referer: base + "/" }).then(function (r) {
          if (r.ok && /player\/\d+\.html/i.test(r.text)) {
            base = originOf(r.url) || base;
            epUrl = r.url || u;
            return r.text;
          }
          return null;
        }, function () { return null; });
      });
    }, Promise.resolve(null)).then(function (html) {
      if (html) return html;
      // 2. Doğrudan slug tutmadıysa site içi arama
      return findByTitles(info, function (q) { return diziyouSearch(base, q); }).then(function (hit) {
        if (!hit) return null;
        return req(hit.url, { referer: base + "/" }).then(function (sh) {
          var re = new RegExp('href="(https?:\\/\\/[^"]*-' + season + '-sezon-' + episode + '-bolum[^"]*)"', "i");
          var found = first(re, sh);
          if (!found) return null;
          epUrl = found;
          return req(epUrl, { referer: hit.url });
        });
      });
    });
  }).then(function (html) {
    if (!html) return [];
    var player = abs(epUrl || base, first(/<iframe[^>]+id="diziyouPlayer"[^>]+src="([^"]+)"/i, html) || first(/<iframe[^>]+src="([^"]*\/player\/\d+\.html[^"]*)"/i, html));
    if (!player) return [];
    return req(player, { referer: epUrl || base + "/", headers: { "Sec-Fetch-Dest": "iframe" } });
  }).then(function (ph) {
    if (!ph) return [];
    var src = first(/<source[^>]+src="([^"]+\.m3u8[^"]*)"/i, ph) || first(/["'](https?:\/\/[^"']+\/episodes\/[^"']+\.m3u8)["']/i, ph);
    if (!src) return [];
    var subs = [], seenSub = {};
    all(/["'](https?:\/\/[^"']+\/subtitles\/[^"']+\/(\w+)\.vtt)["']/gi, ph).forEach(function (m) {
      if (seenSub[m[1]]) return;
      seenSub[m[1]] = 1;
      subs.push({ url: m[1], lang: m[2].toLowerCase(), label: m[2] === "tr" ? "Türkçe" : m[2] === "en" ? "İngilizce" : m[2] });
    });
    var siteOrigin = originOf(epUrl || base) + "/";
    var out = [];
    var dub = src.replace(/\/episodes\/(\d+)\//, "/episodes/$1_tr/");
    var checkDub = dub !== src
      ? reqFull(dub, { referer: siteOrigin, timeout: 4000 }).then(function (pr) {
          if (pr.ok && /#EXTM3U/.test(pr.text)) {
            var dr = row("DiziYou", "Türkçe Dublaj", dub, { referer: siteOrigin, hls: true, lang: "dublaj", quality: "1080p" });
            if (dr) out.push(dr);
          }
        }).catch(function () {})
      : Promise.resolve();
    return checkDub.then(function () {
      var sr = row("DiziYou", "Altyazılı", src, { referer: siteOrigin, hls: true, lang: "altyazi", quality: "1080p", subtitles: subs });
      if (sr) out.push(sr);
      return out;
    });
  });
});

module.exports = { getStreams: getStreams };
