// @provider {"id":"dizipal", "name":"DiziPal", "types":["movie","tv"], "domain":"dizipalorj5.live", "version":"2.2.0", "description":"DiziPal: Türkçe dublaj & altyazılı film ve diziler (doğrudan embed.php HLS)."}

function dizipalSearch(base, wantSeries, q) {
  return reqFull(base + "/ara?q=" + encodeURIComponent(q), { referer: base + "/" }).then(function (r) {
    var actualBase = originOf(r.url) || base;
    var prefix = wantSeries ? "/dizi/" : "/film/";
    var items = [], seen = {};
    all(/<a[^>]+href="(\/(?:dizi|film)\/[^"?#]+)"[^>]*>([\s\S]*?)<\/a>/gi, r.text).forEach(function (m) {
      var href = m[1];
      if (href.indexOf(prefix) !== 0) return;
      var slug = href.slice(prefix.length).replace(/\/+$/, "");
      if (!slug || seen[slug]) return;
      seen[slug] = 1;
      var alt = decode(first(/alt="([^"]*)"/, m[0]) || "");
      var txt = decode(m[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
      var title = alt || txt;
      var yr = first(/\b((?:19|20)\d{2})\b/, txt + " " + alt);
      if (title) items.push({ url: actualBase + href, slug: slug, title: title, year: yr });
    });
    return items;
  }).catch(function () { return []; });
}

function dizipalEmbed(base, slug, tv) {
  var epUrl = base + (tv ? "/bolum/" + slug : "/film/" + slug);
  var api = base + "/embed.php?slug=" + encodeURIComponent(slug) + (tv ? "" : "&type=film") + "&json=1";
  return reqJson(api, { referer: epUrl, headers: { "X-Requested-With": "XMLHttpRequest" } }).then(function (j) {
    if (!j || !j.ok || !j.src) return [];
    var subs = (j.subtitles || []).map(function (s) {
      if (!s || !s.url) return null;
      return { url: abs(base, s.url), lang: /ing|eng/i.test(s.label || s.lang || "") ? "en" : "tr", label: s.label || "Türkçe" };
    }).filter(Boolean);
    var r = row("DiziPal", "", abs(base, j.src), { referer: epUrl, origin: base, hls: true, quality: "1080p", subtitles: subs });
    return r ? [r] : [];
  }).catch(function () { return []; });
}

var getStreams = safeProvider("DiziPal", function (id, mediaType, season, episode) {
  var tv = mediaType === "tv" || mediaType === "series";
  if (tv && (!season || !episode)) return [];
  var base, info;
  return Promise.all([
    resolveDomain("dizipal", "vista", "https://dizipalorj5.live"),
    titlesFor(id, mediaType),
  ]).then(function (arr) {
    base = arr[0]; info = arr[1];
    return findByTitles(info, function (q) { return dizipalSearch(base, tv, q); });
  }).then(function (hit) {
    var slugs = [];
    if (hit && hit.slug) {
      base = originOf(hit.url) || base;
      slugs.push(tv ? (hit.slug + "-" + season + "-sezon-" + episode + "-bolum") : hit.slug);
    } else {
      (info.titles || []).slice(0, 2).forEach(function (t) {
        var sl = slugify(t);
        if (sl) slugs.push(tv ? (sl + "-" + season + "-sezon-" + episode + "-bolum") : sl);
      });
    }
    return slugs.reduce(function (p, sl) {
      return p.then(function (out) { return out.length ? out : dizipalEmbed(base, sl, tv); });
    }, Promise.resolve([]));
  });
});

module.exports = { getStreams: getStreams };
