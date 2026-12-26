// @provider {"id":"yesilcamtv", "name":"YesilcamTV", "types":["movie"], "domain":"yesilcamtv.com.tr", "version":"2.2.1", "description":"YesilcamTV: Türk sineması ve Yeşilçam klasikleri (Rumble / Vidmoly HLS)."}

function yesilcamSearch(base, q) {
  return reqJson(base + "/wp-json/wp/v2/search?per_page=20&subtype=post&search=" + encodeURIComponent(q), { referer: base + "/" }).then(function (arr) {
    if (Array.isArray(arr) && arr.length) {
      return arr.filter(function (x) { return x && x.url && x.title; }).map(function (x) {
        var t = decode(x.title).replace(/\s+(?:full\s*hd\s*)?(?:izle|izleyin)$/i, "").trim();
        return { url: x.url, title: t, year: first(/\b((?:19|20)\d{2})\b/, t) };
      });
    }
    return reqFull(base + "/?s=" + encodeURIComponent(q), { referer: base + "/" }).then(function (r) {
      var items = [], seen = {};
      all(/<a[^>]+href="(https?:\/\/[^"]+-izle(?:-\d+)?\/)"[^>]*>([\s\S]*?)<\/a>/gi, r.text).forEach(function (m) {
        if (seen[m[1]]) return;
        seen[m[1]] = 1;
        var alt = decode(first(/alt="([^"]+)"/, m[2]) || first(/title="([^"]+)"/, m[0]) || "");
        var txt = decode(m[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
        var t = (alt || txt).replace(/\s+(?:full\s*hd\s*)?(?:izle|izleyin)$/i, "").trim();
        if (t) items.push({ url: m[1], title: t, year: first(/\b((?:19|20)\d{2})\b/, t) });
      });
      return items;
    });
  }).catch(function () { return []; });
}

var getStreams = safeProvider("YesilcamTV", function (id, mediaType) {
  if (mediaType === "tv" || mediaType === "series") return [];
  var base, info, pageUrl;
  return Promise.all([
    resolveDomain("yesilcamtv", null, "https://yesilcamtv.com.tr"),
    titlesFor(id, mediaType),
  ]).then(function (arr) {
    base = arr[0]; info = arr[1];
    return findByTitles(info, function (q) { return yesilcamSearch(base, q); });
  }).then(function (hit) {
    if (!hit) return null;
    pageUrl = hit.url;
    return req(pageUrl, { referer: base + "/" });
  }).then(function (html) {
    if (!html) return [];
    // Aynı adlı filmlerde arama sonucu yılı içermeyebilir.
    var year = first(/Yapım Yılı:\s*<\/span>\s*<a[^>]*>\s*((?:19|20)\d{2})\s*<\/a>/i, html);
    if (year && info.year && Number(year) !== info.year) return [];
    var frames = [], seen = {};
    all(/<iframe[^>]+(?:data-src|src)="([^"]+)"/gi, html).forEach(function (m) {
      var u = abs(pageUrl, m[1]);
      if (u && !/youtube|facebook|google|disqus/i.test(u) && !seen[u]) { seen[u] = 1; frames.push(u); }
    });
    return seq(frames.slice(0, 4), function (src) {
      if (/rumble\.com\/embed/i.test(src)) {
        return req(src, { referer: pageUrl, headers: { "Sec-Fetch-Dest": "iframe" } }).then(function (rh) {
          var t = rh.replace(/\\\//g, "/");
          var hls = first(/["'](https?:\/\/rumble\.com\/hls-vod\/[^"'\s<>]+?\.m3u8(?:\?[^"'\s<>]*)?)["']/i, t)
            || first(/["'](https?:\/\/[^"'\s<>]+?\.m3u8(?:\?[^"'\s<>]*)?)["']/i, t);
          var mp4 = !hls ? first(/["'](https?:\/\/[^"'\s<>]+?\.mp4(?:\?[^"'\s<>]*)?)["']/i, t) : null;
          var file = hls || mp4;
          if (!file) return [];
          var r = row("YesilcamTV", "Yerli · Rumble", file, { referer: src, hls: !!hls, quality: "720p" });
          return r ? [r] : [];
        }).catch(function () { return []; });
      }
      return extract(src, pageUrl, null).then(function (s) {
        if (!s) return [];
        var host = first(/^https?:\/\/(?:www\.)?([^./]+)/, src) || "";
        var r = row("YesilcamTV", "Yerli" + (host ? " · " + host : ""), s.file, {
          referer: s.referer, hls: /\.m3u8|\/hls\//i.test(s.file), quality: "720p", subtitles: s.subs
        });
        return r ? [r] : [];
      });
    });
  });
});

module.exports = { getStreams: getStreams };
