// @provider {"id":"roketdizi", "name":"RoketDizi", "types":["movie","tv"], "domain":"roketdizi.life", "version":"2.0.0", "description":"RoketDizi: yabancı/yerli dizi ve filmler (pichive HLS, AES + iş kanıtı imzası)."}

function roketSearch(base, q) {
  return req(base + "/arama-yap?s=" + encodeURIComponent(q), { referer: base + "/" }).then(function (html) {
    return all(/<a[^>]*class="(?:tc|rk-mv|rk-rank-item|rk-ep)"[^>]*>/g, html).map(function (m) {
      var tag = m[0];
      var href = first(/href="([^"?]+)/, tag);
      var aria = decode(first(/aria-label="([^"]*)"/, tag) || "");
      if (!href || !/^\/(dizi|film)\//.test(href) || /^\/dizi\/tur\//.test(href)) return null;
      var parts = aria.replace(/^\d+\.\s*/, "").split(",");
      return { url: base + href.replace(/\/sezon-\d+\/bolum-\d+.*$/, ""), title: parts[0].trim(), year: first(/\b((?:19|20)\d{2})\b/, aria), film: /^\/film\//.test(href) };
    }).filter(Boolean);
  });
}

var getStreams = safeProvider("RoketDizi", function (id, mediaType, season, episode) {
  if (!CJ) return [];
  var tv = mediaType === "tv" || mediaType === "series";
  if (tv && (!season || !episode)) return [];
  var base, info;
  return Promise.all([
    resolveDomain("roketdizi", "roger", "https://roketdizi.life"),
    titlesFor(id, mediaType),
  ]).then(function (arr) {
    base = arr[0]; info = arr[1];
    if (tv) {
      return findByTitles(info, function (q) {
        return roketSearch(base, q).then(function (items) { return items.filter(function (x) { return !x.film; }); });
      }).then(function (hit) {
        if (hit) return req(hit.url + "/sezon-" + season + "/bolum-" + episode, { referer: base + "/" });
        var slugs = [];
        info.titles.forEach(function (t) { var s = slugify(t); if (s && slugs.indexOf(s) < 0) slugs.push(s); });
        return slugs.slice(0, 2).reduce(function (p, sl) {
          return p.then(function (h) {
            if (h) return h;
            return req(base + "/dizi/" + sl + "/sezon-" + season + "/bolum-" + episode, { referer: base + "/" }).catch(function () { return null; });
          });
        }, Promise.resolve(null));
      });
    }
    var slugs = [];
    info.titles.forEach(function (t) { var s = slugify(t); if (s && slugs.indexOf(s) < 0) slugs.push(s); });
    return slugs.slice(0, 3).reduce(function (p, slug) {
      return p.then(function (found) {
        if (found) return found;
        return req(base + "/film/" + slug + "/izle", { referer: base + "/" }).then(function (h) {
          var t = h.replace(/\\"/g, '"');
          var title = first(/"mjTitle":"([^"]+)"/, t), year = parseInt(first(/"mjYear":"?(\d{4})/, t) || "0", 10);
          return title && pick([{ title: title, year: year || null }], info) ? h : null;
        }, function () { return null; });
      });
    }, Promise.resolve(null));
  }).then(function (html) {
    if (!html) return [];
    var text = html.replace(/\\"/g, '"').replace(/\\\//g, "/");
    var player = decryptPbkdfPlayer(text) || first(/https?:\/\/[a-z0-9.-]*pichive\.[a-z]+\/iframe\.php\?v=[a-f0-9]+/i, text);
    if (!player) return [];
    return exPichive(player, base + "/").then(function (list) {
      return list.map(function (s) {
        return row("RoketDizi", s.label, s.url, { referer: s.referer, hls: true, lang: /dublaj/i.test(s.label) ? "dublaj" : /altyaz|orijinal/i.test(s.label) ? "altyazi" : "", subtitles: s.subs });
      });
    });
  });
});

module.exports = { getStreams: getStreams };
