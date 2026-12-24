// @provider {"id":"selcukflix", "name":"SelcukFlix", "types":["movie","tv"], "domain":"selcukflix.app", "version":"2.1.0", "description":"SelcukFlix: 1080p Türkçe dublaj & altyazılı film ve diziler (PBKDF2/AES + pichive HLS)."}

function selcukSearch(base, wantSeries, q) {
  return reqFull(base + "/kesfet?s=" + encodeURIComponent(q), { referer: base + "/" }).then(function (r) {
    var actualBase = originOf(r.url) || base;
    var items = [], seen = {};
    var wantPrefix = wantSeries ? "/dizi/" : "/film/";
    all(/<a[^>]+href="(\/(?:dizi|film)\/[^"?#]+)"[^>]*>([\s\S]*?)<\/a>/gi, r.text).forEach(function (m) {
      var href = m[1];
      if (href.indexOf(wantPrefix) !== 0 || /\/sezon-/.test(href)) return;
      var u = actualBase + href;
      if (seen[u]) return;
      seen[u] = 1;
      var tag = m[0];
      var alt = decode(first(/alt="([^"]*)"/, tag) || "");
      var aria = decode(first(/aria-label="([^"]*)"/, tag) || "");
      var txt = decode(m[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
      var title = alt || (aria && !/^\d+\.\s*sırada/i.test(aria) ? aria.split(/,\s*/)[0] : "") || txt;
      var yr = first(/\b((?:19|20)\d{2})\b/, aria + " " + txt);
      if (title) items.push({ url: u, title: title, year: yr });
    });
    return items;
  }).catch(function () { return []; });
}

var getStreams = safeProvider("SelcukFlix", function (id, mediaType, season, episode) {
  if (!CJ) return [];
  var tv = mediaType === "tv" || mediaType === "series";
  if (tv && (!season || !episode)) return [];
  var base, info, pageUrl;
  return Promise.all([
    resolveDomain("selcukflix", "enel", "https://selcukflix.app"),
    titlesFor(id, mediaType),
  ]).then(function (arr) {
    base = arr[0]; info = arr[1];
    if (!tv) {
      // /kesfet?s= film araması yapmıyor; doğrudan /film/<slug>/izle denenir (önce özgün ad)
      var slugs = [];
      info.titles.slice().reverse().concat(info.titles).forEach(function (t) {
        var sl = slugify(t);
        if (sl && slugs.indexOf(sl) < 0) slugs.push(sl);
      });
      return slugs.slice(0, 3).reduce(function (p, sl) {
        return p.then(function (found) {
          if (found) return found;
          var u = base + "/film/" + sl + "/izle";
          return reqFull(u, { referer: base + "/" }).then(function (r) {
            if (!r.ok || !r.text) return null;
            var ttl = decode(first(/<title>([^<]*)/, r.text) || "").replace(/\s*[–—|].*$/, "").trim();
            if (!ttl || !pick([{ title: ttl }], info)) return null;
            pageUrl = r.url || u;
            base = originOf(pageUrl) || base;
            return r.text;
          }, function () { return null; });
        });
      }, Promise.resolve(null));
    }
    return findByTitles(info, function (q) { return selcukSearch(base, tv, q); }).then(function (hit) {
      if (!hit) return null;
      base = originOf(hit.url) || base;
      pageUrl = hit.url.replace(/\/+$/, "") + "/sezon-" + season + "/bolum-" + episode;
      return req(pageUrl, { referer: base + "/" });
    });
  }).then(function (html) {
    if (!html) return [];
    var t = html.replace(/\\"/g, '"').replace(/\\\//g, "/");
    var sources = [], seenHref = {};
    var block = first(/"sources":(\[[^\]]*\])/, t);
    var parsed = safeJson(block, []);
    if (Array.isArray(parsed)) {
      parsed.forEach(function (s) {
        if (s && s.href && !seenHref[s.href]) { seenHref[s.href] = 1; sources.push(s); }
      });
    }
    if (!sources.length) sources.push({ label: "", quality: "1080p", href: pageUrl.replace(base, ""), on: true });
    return seq(sources.slice(0, 4), function (s, i) {
      var u = abs(base + "/", s.href);
      var p = ((i === 0 && s.on) || u === pageUrl) ? Promise.resolve(t)
        : req(u, { referer: pageUrl }).then(function (h) { return h.replace(/\\"/g, '"').replace(/\\\//g, "/"); });
      return p.then(function (pt) {
        var embed = decryptPbkdfPlayer(pt) || first(/https?:\/\/[a-z0-9.-]*pichive\.[a-z]+\/iframe\.php\?v=[a-f0-9]+/i, pt);
        if (!embed) return [];
        return exPichive(embed, u).then(function (list) {
          return list.map(function (st) {
            var lbl = [s.label, st.label].filter(Boolean).join(" · ");
            var isDub = s.dub || /dublaj/i.test(lbl);
            var isSub = /altyaz/i.test(lbl);
            return row("SelcukFlix", lbl, st.url, {
              referer: st.referer, hls: true,
              lang: isDub ? "dublaj" : isSub ? "altyazi" : "",
              quality: s.quality || "1080p", subtitles: st.subs
            });
          });
        });
      });
    });
  });
});

module.exports = { getStreams: getStreams };
