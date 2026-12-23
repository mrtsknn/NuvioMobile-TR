// @provider {"id":"setfilmizle", "name":"SetFilmİzle", "types":["movie","tv"], "domain":"setfilmizle.ltd", "version":"2.0.0", "description":"SetFilmİzle: Türkçe dublaj & altyazılı 1080p film ve diziler (SetPlay HLS + altyazı)."}

function spgFrame(html) {
  var m = /SPG\.cerceve\("\w+"\s*,\s*"([^"]+)"\s*,\s*"([^"]+)"\)/.exec(html);
  if (!m) return null;
  var a = b64bytes(m[1].replace(/\\\//g, "/")), k = b64bytes(m[2]), s = "";
  if (!k.length) return null;
  for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i] ^ k[i % k.length]);
  var u = s.split("|")[0];
  return /^https?:\/\//.test(u) ? u : null;
}

function resolveSetPlay(bridge, referer) {
  return req(bridge, { referer: referer, headers: { "Sec-Fetch-Dest": "iframe" } }).then(function (bh) {
    var inner = spgFrame(bh);
    if (!inner) return null;
    var bo = originOf(bridge) + "/";
    return req(inner, { referer: bo, headers: { "Sec-Fetch-Dest": "iframe" } }).then(function (ih) {
      var src = first(/src\s*:\s*"([^"]+master[^"]*)"/, ih) || first(/src\s*:\s*"(\/manifests\/[^"]+)"/, ih);
      if (!src) return null;
      var io = originOf(inner);
      var subs = [];
      var sm = /subtitles\s*:\s*(\[[\s\S]*?\])\s*,\s*\n/.exec(ih);
      if (sm) {
        (safeJson(sm[1], []) || []).forEach(function (t) {
          if (t && t.file && t.kind !== "thumbnails" && !t.forced) {
            subs.push({ url: abs(io + "/", t.file), lang: /tur/i.test(t.lang || "") ? "tr" : "en", label: t.label || t.lang || "Türkçe" });
          }
        });
      }
      return { file: abs(io + "/", src), subs: subs, referer: io + "/", headers: { Referer: io + "/", "User-Agent": "Mozilla/5.0" } };
    });
  }).catch(function () { return null; });
}

function setfilmSearch(base, wantSeries, q) {
  return reqJson(base + "/wp-admin/admin-ajax.php?action=stf_live_search&keyword=" + encodeURIComponent(q), {
    referer: base + "/", headers: { "X-Requested-With": "XMLHttpRequest" }
  }).then(function (j) {
    var out = [];
    if (j && typeof j === "object") {
      Object.keys(j).forEach(function (k) {
        var it = j[k];
        if (!it || !it.url || !it.title) return;
        var isSer = /\/dizi\//.test(it.url);
        if (isSer !== !!wantSeries) return;
        var yr = it.extra && it.extra.date ? parseInt(it.extra.date, 10) : null;
        out.push({ url: it.url, title: decode(it.title), year: yr });
      });
    }
    return out;
  }).catch(function () { return []; });
}

var getStreams = safeProvider("SetFilmİzle", function (id, mediaType, season, episode) {
  var tv = mediaType === "tv" || mediaType === "series";
  if (tv && (!season || !episode)) return [];
  var base, info, targetUrl;
  return Promise.all([
    resolveDomain("setfilmizle", null, "https://www.setfilmizle.ltd"),
    titlesFor(id, mediaType),
  ]).then(function (arr) {
    base = arr[0]; info = arr[1];
    return findByTitles(info, function (q) { return setfilmSearch(base, tv, q); });
  }).then(function (hit) {
    if (!hit) return null;
    base = originOf(hit.url) || base;
    if (!tv) {
      targetUrl = hit.url;
      return req(targetUrl, { referer: base + "/" });
    }
    return req(hit.url, { referer: base + "/" }).then(function (sh) {
      var re = new RegExp('href="(https?:\\/\\/[^"]*\\/bolum\\/[^"]*-' + season + '-sezon-' + episode + '-bolum[^"]*)"', "i");
      targetUrl = first(re, sh);
      return targetUrl ? req(targetUrl, { referer: hit.url }) : null;
    });
  }).then(function (html) {
    if (!html) return [];
    var nonce = first(/nonces\s*:\s*\{\s*video\s*:\s*"([^"]+)"/, html);
    var postId = first(/data-post-id="(\d+)"/, html);
    if (!nonce || !postId) return [];
    var players = [];
    all(/data-player-name="([^"]+)"\s+data-part-key="([^"]*)"/g, html).forEach(function (m) {
      players.push({ name: m[1], part: m[2] });
    });
    if (!players.length) players.push({ name: "SetPlay", part: "" });
    return seq(players.slice(0, 4), function (p) {
      var body = "action=get_video_url&nonce=" + encodeURIComponent(nonce) + "&post_id=" + postId + "&player_name=" + encodeURIComponent(p.name) + "&part_key=" + encodeURIComponent(p.part);
      return reqJson(base + "/wp-admin/admin-ajax.php", {
        method: "POST", referer: targetUrl, body: body,
        headers: { "X-Requested-With": "XMLHttpRequest", "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" }
      }).then(function (j) {
        var st = j && j.data && j.data.stream;
        if (!st || !st.url) return [];
        var resolveP = /stfplay|setplay/i.test(st.url) ? resolveSetPlay(st.url, targetUrl) : extract(st.url, targetUrl, null);
        return resolveP.then(function (s) {
          if (!s) return [];
          var isDub = /dublaj/i.test(p.part);
          var isSub = /altyaz/i.test(p.part);
          var lbl = [isDub ? "Dublaj" : isSub ? "Altyazılı" : "", p.name].filter(Boolean).join(" · ");
          var r = row("SetFilmİzle", lbl, s.file, {
            referer: s.referer, hls: true,
            lang: isDub ? "dublaj" : isSub ? "altyazi" : "",
            quality: "1080p", headers: s.headers, subtitles: s.subs
          });
          return r ? [r] : [];
        });
      }).catch(function () { return []; });
    });
  });
});

module.exports = { getStreams: getStreams };
