// @provider {"id":"dizisol", "name":"DiziSol", "types":["movie","tv"], "domain":"dizisol.com", "version":"2.1.0", "description":"DiziSol: doğrudan TMDB API ile 1080p Türkçe film ve diziler (HLS + TR/EN altyazı)."}

var getStreams = safeProvider("DiziSol", function (id, mediaType, season, episode) {
  var tv = mediaType === "tv" || mediaType === "series";
  if (tv && (!season || !episode)) return [];
  var rawId = String(id || "").replace(/^tmdb:/, "");
  if (!/^\d+$/.test(rawId)) return [];
  var base;
  return resolveDomain("dizisol", "dragon", "https://dizisol.com").then(function (b) {
    base = b;
    var url = base + "/api/movies/by-tmdb/" + rawId + (tv ? ("?season=" + season + "&episode=" + episode) : "");
    return reqJson(url, { referer: base + "/" });
  }).then(function (j) {
    if (!j || typeof j !== "object") return [];
    var out = [], seen = {}, embeds = [], seenEm = {};
    function isDeadProxy(u) {
      return /workers\.dev\/play|^https?:\/\/s\d+\.dizisol\.com/i.test(u);
    }
    function addStream(u, prov, subTr, subEn) {
      if (!u || seen[u] || isDeadProxy(u)) return;
      seen[u] = 1;
      var subs = [];
      if (subTr && !isDeadProxy(subTr) && !/workers\.dev\//i.test(subTr)) subs.push({ url: subTr, lang: "tr", label: "Türkçe" });
      if (subEn && !isDeadProxy(subEn) && !/workers\.dev\//i.test(subEn)) subs.push({ url: subEn, lang: "en", label: "İngilizce" });
      var r = row("DiziSol", prov || "", u, { referer: base + "/", origin: base, hls: true, quality: "1080p", subtitles: subs });
      if (r) out.push(r);
    }
    var list = Array.isArray(j.sources) ? j.sources : [];
    list.sort(function (a, b) { return (a.priority || 99) - (b.priority || 99); });
    list.forEach(function (s) {
      if (!s) return;
      if (s.m3u8Url) addStream(s.m3u8Url, s.provider || "", s.subtitleTr || j.subtitleTr, s.subtitleEn || j.subtitleEn);
      if (s.sourceUrl) {
        var em = first(/(https?:\/\/[^\s|"'<>]+(?:pichive\.online|rapidvid\.net|vidmoly\.(?:to|net|me)|videoseyred\.in)[^\s|"'<>]*)/i, s.sourceUrl);
        if (em && !seenEm[em]) { seenEm[em] = 1; embeds.push({ url: em, label: s.provider || "" }); }
      }
    });
    if (j.m3u8Url) addStream(j.m3u8Url, "", j.subtitleTr, j.subtitleEn);
    if (out.length) return out.slice(0, 4);
    // Doğrudan CDN yoksa sourceUrl içindeki Pichive/RapidVid/Vidmoly gömmelerini çöz
    return seq(embeds.slice(0, 2), function (em) {
      if (/pichive\./i.test(em.url)) {
        return exPichive(em.url, "https://dizilla.so/").then(function (arr) {
          return (arr || []).map(function (s) {
            return row("DiziSol", s.label || em.label, s.url, { referer: s.referer, hls: true, quality: "1080p", subtitles: s.subs });
          }).filter(Boolean);
        });
      }
      return extract(em.url, base + "/", null).then(function (s) {
        if (!s) return [];
        var r = row("DiziSol", em.label, s.file, { referer: s.referer, hls: true, quality: "1080p", subtitles: s.subs });
        return r ? [r] : [];
      });
    });
  });
});

module.exports = { getStreams: getStreams };
