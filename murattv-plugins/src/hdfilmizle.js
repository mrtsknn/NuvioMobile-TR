// @provider {"id":"hdfilmizle", "name":"HDFilmIzle", "types":["movie","tv"], "domain":"www.hdfilmizle.best", "version":"2.1.0", "description":"HDFilmIzle (hdfilmizle.best): çift sesli 1080p Türkçe film ve diziler (HLS + çoklu altyazı)."}

function hfiSearch(base, wantSeries, q) {
  return reqFull(base + "/?s=" + encodeURIComponent(q), { referer: base + "/" }).then(function (r) {
    var actualBase = originOf(r.url) || base;
    var prefix = wantSeries ? "/dizi/" : "/film/";
    var items = [], seen = {};
    all(/<a[^>]+href="(https?:\/\/[^"?#]+)"[^>]*>([\s\S]*?)<\/a>/gi, r.text).forEach(function (m) {
      var u = m[1];
      if (u.indexOf(prefix) < 0 || /\/(?:tur|yil|etiket|oyuncu|yonetmen|sayfa)\//i.test(u)) return;
      var norm = u.replace(/\/+$/, "") + "/";
      if (seen[norm]) return;
      seen[norm] = 1;
      var title = decode(first(/title="([^"]*)"/, m[0]) || first(/alt="([^"]*)"/, m[0]) || m[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
      var yr = first(/\b((?:19|20)\d{2})\b/, title + " " + m[2]);
      if (title) items.push({ url: norm, base: actualBase, title: title, year: yr });
    });
    return items;
  }).catch(function () { return []; });
}

function hfiFetchVideo(pageUrl, base) {
  return reqFull(pageUrl, { referer: base + "/" }).then(function (r) {
    var actualBase = originOf(r.url) || base;
    var html = r.text;
    var postId = first(/data-post=["'](\d+)["']/, html) || first(/id=["']hdf-pjs-(\d+)["']/, html);
    var nonce = first(/_hdfNonce_\s*=\s*["']([^"']+)["']/, html) || "";
    if (!postId) return [];
    var api = actualBase + "/ajax/videosrc/?id=" + encodeURIComponent(postId) + "&lang=tr&mr=0";
    return reqJson(api, {
      method: "POST",
      referer: r.url || pageUrl,
      headers: {
        "X-HDF-Nonce": nonce,
        "X-Requested-With": "XMLHttpRequest",
        Origin: actualBase,
      },
    }).then(function (j) {
      if (!j || j.sonuc !== "ok" || !j.src) return [];
      var src = j.src;
      if (j.srcver) src += (src.indexOf("?") < 0 ? "?" : "&") + "_hv=" + j.srcver;
      var subs = [], seenSub = {};
      (Array.isArray(j.tracks) ? j.tracks : []).forEach(function (t) {
        if (!t || !t.src || t.forced || seenSub[t.src]) return;
        var lc = String(t.srclang || "").toLowerCase();
        if (lc !== "tr" && lc !== "en") return;
        seenSub[t.src] = 1;
        subs.push({ url: t.src, lang: lc, label: t.label || (lc === "tr" ? "Türkçe" : "İngilizce") });
      });
      var st = row("HDFilmIzle", "Çift Ses", src, {
        referer: actualBase + "/",
        origin: actualBase,
        hls: true,
        quality: "1080p",
        subtitles: subs,
      });
      return st ? [st] : [];
    });
  }).catch(function () { return []; });
}

var getStreams = safeProvider("HDFilmIzle", function (id, mediaType, season, episode) {
  var tv = mediaType === "tv" || mediaType === "series";
  if (tv && (!season || !episode)) return [];
  var base, info;
  return Promise.all([
    resolveDomain("hdfilmizle", "joyboy", "https://www.hdfilmizle.best"),
    titlesFor(id, mediaType),
  ]).then(function (arr) {
    base = arr[0]; info = arr[1];
    return findByTitles(info, function (q) { return hfiSearch(base, tv, q); });
  }).then(function (hit) {
    if (!hit || !hit.url) return [];
    base = hit.base || originOf(hit.url) || base;
    if (!tv) return hfiFetchVideo(hit.url, base);
    var slug = first(/\/dizi\/([^\/?#]+)/, hit.url);
    var directEp = slug ? (base + "/bolum/" + slug + "-" + season + "-sezon-" + episode + "-bolum/") : null;
    var tryDirect = directEp ? hfiFetchVideo(directEp, base) : Promise.resolve([]);
    return tryDirect.then(function (out) {
      if (out && out.length) return out;
      return req(hit.url, { referer: base + "/" }).then(function (html) {
        var re = new RegExp('href="(https?://[^"?#]+/(?:bolum|dizi)/[^"?#]*?(?:' + season + '-sezon|sezon-' + season + ')[^"?#]*?(?:' + episode + '-bolum|bolum-' + episode + ')[^"?#]*)"', "i");
        var epUrl = first(re, html);
        return epUrl ? hfiFetchVideo(epUrl, base) : [];
      });
    });
  });
});

module.exports = { getStreams: getStreams };
