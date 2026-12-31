// @provider {"id":"ultrafilmizle", "name":"UltraFilmizle", "types":["movie"], "domain":"hdultrafilm.com", "version":"2.0.1", "description":"UltraFilmizle (hdultrafilm): yeni çıkan yerli/yabancı filmler (hotstream bePlayer HLS, AES)."}

function bePlayerDecrypt(hash, params) {
  if (!CJ || !hash || !params || !params.ct || !params.s || !params.iv) return null;
  try {
    var pass = CJ.enc.Utf8.parse(hash), salt = CJ.enc.Hex.parse(params.s);
    var a = CJ.MD5(pass.clone().concat(salt));
    var b = CJ.MD5(a.clone().concat(pass).concat(salt));
    var key = CJ.lib.WordArray.create(a.words.concat(b.words), 32);
    var plain = CJ.AES.decrypt({ ciphertext: CJ.enc.Base64.parse(params.ct) }, key, {
      iv: CJ.enc.Hex.parse(params.iv), mode: CJ.mode.CBC, padding: CJ.pad.Pkcs7
    });
    return safeJson(plain.toString(CJ.enc.Utf8), null);
  } catch (e) { return null; }
}

function ultraSearch(base, q) {
  return reqFull(base + "/?s=" + encodeURIComponent(q), { referer: base + "/" }).then(function (r) {
    var actualBase = originOf(r.url) || base;
    var items = [], seen = {};
    // Film yolu değişebiliyor (/filmizle/… iken /4kfilm/… oldu): "/bölüm/film-adı/" biçimindeki her bağlantı aday, ada göre seçilir
    all(/<a[^>]+href="(https?:\/\/[^"\/]+\/(?!page\/|tag\/|etiket\/|category\/|kategori\/|author\/|wp-)[^"\/?#]+\/[^"\/?#]+\/?)"[^>]*>([\s\S]*?)<\/a>/gi, r.text).forEach(function (m) {
      var u = abs(actualBase, m[1]);
      if (!u || seen[u]) return;
      seen[u] = 1;
      var attrTitle = decode(first(/title="([^"]+)"/, m[0]) || "");
      var alt = decode(first(/alt="([^"]+)"/, m[0]) || "");
      var txt = decode(m[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
      var raw = attrTitle || alt || txt;
      var title = raw.replace(/\s+izle$/i, "").replace(/\s*\(?(19|20)\d{2}\)?\s*$/, "").trim();
      var yr = first(/\b((?:19|20)\d{2})\b/, raw);
      if (title) items.push({ url: u, title: title, year: yr });
    });
    return items;
  }).catch(function () { return []; });
}

var getStreams = safeProvider("UltraFilmizle", function (id, mediaType) {
  if (mediaType === "tv" || mediaType === "series" || !CJ) return [];
  var base, info, pageUrl, embed;
  return Promise.all([
    resolveDomain("ultrafilmizle", null, "https://hdultrafilm.com"),
    titlesFor(id, mediaType),
  ]).then(function (arr) {
    base = arr[0]; info = arr[1];
    return findByTitles(info, function (q) { return ultraSearch(base, q); });
  }).then(function (hit) {
    if (!hit) return null;
    pageUrl = hit.url;
    base = originOf(pageUrl) || base;
    return req(pageUrl, { referer: base + "/" });
  }).then(function (html) {
    if (!html) return null;
    var code = first(/ilkpartkod\s*=\s*'([^']+)'/, html);
    embed = code ? first(/src="([^"]+)"/, b64decode(code)) : null;
    if (!embed) {
      var frames = all(/<iframe[^>]+(?:data-src|src)="([^"]+)"/gi, html).map(function (m) { return m[1]; })
        .filter(function (u) { return !/youtube|facebook|google/i.test(u); });
      embed = frames[0];
    }
    if (!embed) return null;
    embed = abs(base, embed);
    return req(embed, { referer: pageUrl, headers: { "Sec-Fetch-Dest": "iframe" } });
  }).then(function (e) {
    if (!e) return [];
    var player = null;
    var bp = /bePlayer\('([^']+)'\s*,\s*'(\{[\s\S]*?\})'/.exec(e);
    if (bp) player = bePlayerDecrypt(bp[1], safeJson(bp[2], null));
    if (!player) {
      var raw = first(/id="be-player-config"[^>]*data-config="([^"]+)"/, e);
      var cfg = raw ? safeJson(decode(raw), null) : null;
      if (cfg && cfg.videoId && cfg.settings) player = bePlayerDecrypt(cfg.videoId, safeJson(cfg.settings, null));
    }
    var stream = player && String(player.video_location || "").trim();
    if (!stream || !/^https?:/.test(stream)) return [];
    var embedOrigin = embed.split("/embed/")[0];
    var subs = (player.strSubtitles || []).filter(function (s) { return s && s.file && s.file.charAt(0) === "/"; }).map(function (s) {
      return { url: embedOrigin + s.file, lang: "tr", label: s.label || "Türkçe" };
    });
    return [row("UltraFilmizle", "", stream, { referer: embed, hls: true, headers: { Accept: "*/*" }, subtitles: subs })];
  });
});

module.exports = { getStreams: getStreams };
