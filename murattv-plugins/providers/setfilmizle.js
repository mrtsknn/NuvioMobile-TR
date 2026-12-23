// @provider {"id":"setfilmizle", "name":"SetFilmİzle", "types":["movie","tv"], "domain":"setfilmizle.ltd", "version":"2.0.0", "description":"SetFilmİzle: Türkçe dublaj & altyazılı 1080p film ve diziler (SetPlay HLS + altyazı)."}
/*
 * MuratTv Türk Kaynakları v2.0 — Çökme Korumalı Ortak Çekirdek (_core.js)
 * - Her eklenti safeProvider() ile sarılır: senkron/asenkron tüm hatalar yakalanır, 22 sn genel zaman aşımı.
 * - Her HTTP isteğinde 8 sn zaman aşımı + yönlendirme (redirect) izleme.
 * - Kendi kendine iyileşen alan adı çözümleme: murattv-plugins/domains.json + cdn.izlelan.com/domains.json + yedek.
 * - QuickJS + Hermes + Node uyumlu saf ES5 (sıfır dış paket bağımlılığı).
 */
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
var CJ = (function () {
  try {
    if (typeof CryptoJS !== "undefined" && CryptoJS) return CryptoJS;
    if (typeof require === "function") return require("crypto-js");
  } catch (e) {}
  return null;
})();

var OWN_DOMAINS_URL = "https://raw.githubusercontent.com/mrtsknn/NuvioMobile-TR/tr/murattv-plugins/domains.json";
var IZLELAN_DOMAINS_URL = "https://cdn.izlelan.com/domains.json";

function withTimeout(promise, ms, fallbackVal) {
  return new Promise(function (resolve, reject) {
    var settled = false;
    var timer = typeof setTimeout === "function" ? setTimeout(function () {
      if (settled) return;
      settled = true;
      if (fallbackVal !== undefined) resolve(fallbackVal);
      else reject(new Error("timeout " + ms + "ms"));
    }, ms) : null;
    Promise.resolve(promise).then(function (v) {
      if (settled) return;
      settled = true;
      if (timer && typeof clearTimeout === "function") clearTimeout(timer);
      resolve(v);
    }, function (err) {
      if (settled) return;
      settled = true;
      if (timer && typeof clearTimeout === "function") clearTimeout(timer);
      if (fallbackVal !== undefined) resolve(fallbackVal);
      else reject(err);
    });
  });
}

function safeJson(text, fallback) {
  try { return JSON.parse(String(text || "")); } catch (e) { return fallback === undefined ? null : fallback; }
}

function reqFull(url, opts) {
  var o = opts || {};
  var headers = { "User-Agent": UA, "Accept-Language": "tr-TR,tr;q=0.9,en;q=0.8" };
  if (o.referer) headers.Referer = o.referer;
  if (o.origin) headers.Origin = o.origin;
  if (o.headers) for (var k in o.headers) if (o.headers[k] !== undefined && o.headers[k] !== null) headers[k] = String(o.headers[k]);
  var timeoutMs = o.timeout || 8500;
  return withTimeout(
    fetch(url, { method: o.method || "GET", headers: headers, body: o.body }).then(function (r) {
      return r.text().then(function (text) {
        return { ok: !!r.ok, status: Number(r.status || 0), url: String(r.url || url), text: String(text || "") };
      });
    }),
    timeoutMs
  );
}

function req(url, opts) {
  var o = opts || {};
  return reqFull(url, o).then(function (r) {
    if (!r.ok && !o.allowError) throw new Error("HTTP " + r.status + " " + url);
    return r.text;
  });
}

function reqJson(url, opts) {
  return req(url, opts).then(function (t) {
    var j = safeJson(t, null);
    if (j === null) throw new Error("JSON parse error");
    return j;
  });
}

var __domCache = null;
function loadDomains() {
  if (__domCache) return __domCache;
  __domCache = Promise.all([
    withTimeout(reqJson(OWN_DOMAINS_URL, { timeout: 2800 }), 3000, null),
    withTimeout(reqJson(IZLELAN_DOMAINS_URL, { timeout: 2800 }), 3000, null),
  ]).then(function (arr) {
    return {
      own: (arr[0] && typeof arr[0] === "object") ? arr[0] : {},
      izle: (arr[1] && arr[1].data && arr[1].data.domains) ? arr[1].data.domains : {},
    };
  }, function () { return { own: {}, izle: {} }; });
  return __domCache;
}

function resolveDomain(ownKey, izleKey, fallback) {
  return loadDomains().then(function (d) {
    var u = (izleKey && d.izle[izleKey]) || (ownKey && d.own[ownKey]) || fallback;
    return String(u || fallback || "").replace(/\/+$/, "");
  }, function () { return String(fallback || "").replace(/\/+$/, ""); });
}

function first(re, s) {
  try {
    var m = re.exec(String(s || ""));
    if (!m) return null;
    return m[1] === undefined ? m[0] : m[1];
  } catch (e) { return null; }
}

function all(re, s) {
  var out = [], m, src = String(s || "");
  try {
    re.lastIndex = 0;
    var guard = 0;
    while ((m = re.exec(src)) !== null && guard++ < 500) {
      out.push(m);
      if (m.index === re.lastIndex) re.lastIndex++;
    }
  } catch (e) {}
  return out;
}

function decode(s) {
  return String(s || "")
    .replace(/&#x([0-9a-f]+);/gi, function (_, h) { return String.fromCharCode(parseInt(h, 16)); })
    .replace(/&#(\d+);/g, function (_, d) { return String.fromCharCode(parseInt(d, 10)); })
    .replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
}

function jsUnescape(v) {
  return String(v || "").replace(/\\u([0-9a-fA-F]{4})|\\x([0-9a-fA-F]{2})|\\(.)/g, function (_, u, x, c) {
    if (u) return String.fromCharCode(parseInt(u, 16));
    if (x) return String.fromCharCode(parseInt(x, 16));
    return c === "n" ? "\n" : c === "t" ? "\t" : c;
  });
}

function originOf(url) { return first(/^(https?:\/\/[^/]+)/, url) || ""; }

function abs(base, href) {
  if (!href) return null;
  href = decode(String(href).trim());
  if (/^https?:/i.test(href)) return href;
  if (href.indexOf("//") === 0) return "https:" + href;
  var o = originOf(base);
  if (href.charAt(0) === "/") return o ? o + href : href;
  return String(base || "").replace(/[^/]*$/, "") + href;
}

var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function b64bytes(s) {
  s = String(s || "").replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+/]/g, "");
  var bytes = [], buf = 0, bits = 0;
  for (var i = 0; i < s.length; i++) {
    var v = B64.indexOf(s.charAt(i));
    if (v < 0) continue;
    buf = (buf << 6) | v; bits += 6;
    if (bits >= 8) { bits -= 8; bytes.push((buf >> bits) & 255); }
  }
  return bytes;
}

function b64decode(s) {
  var bytes = b64bytes(s), out = "", j = 0;
  while (j < bytes.length) {
    var c = bytes[j++];
    if (c < 128) out += String.fromCharCode(c);
    else if (c < 224 && j < bytes.length) out += String.fromCharCode(((c & 31) << 6) | (bytes[j++] & 63));
    else if (c < 240 && j + 1 < bytes.length) out += String.fromCharCode(((c & 15) << 12) | ((bytes[j++] & 63) << 6) | (bytes[j++] & 63));
    else { j += 3; out += "?"; }
  }
  return out;
}

function b64latin1(s) {
  var b = b64bytes(s), out = "";
  for (var i = 0; i < b.length; i++) out += String.fromCharCode(b[i]);
  return out;
}

function rot13(s) {
  return String(s || "").replace(/[a-zA-Z]/g, function (c) {
    var b = c <= "Z" ? 65 : 97;
    return String.fromCharCode((c.charCodeAt(0) - b + 13) % 26 + b);
  });
}

function unpackAll(source) {
  var text = String(source || ""), out = [];
  var re = /\}\s*\(\s*'([\s\S]*?)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'([\s\S]*?)'\.split\('\|'\)/g, m;
  var digits = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  while ((m = re.exec(text)) !== null) {
    var payload = m[1].replace(/\\'/g, "'"), radix = parseInt(m[2], 10), words = m[4].split("|");
    out.push(payload.replace(/\b\w+\b/g, function (w) {
      var v = 0;
      for (var i = 0; i < w.length; i++) { var d = digits.indexOf(w.charAt(i)); if (d < 0 || d >= radix) return w; v = v * radix + d; }
      return v < words.length && words[v] ? words[v] : w;
    }));
  }
  return out.join("\n");
}

function norm(s) {
  return decode(s).toLowerCase()
    .replace(/[ıİ]/g, "i").replace(/ş/g, "s").replace(/ğ/g, "g")
    .replace(/ü/g, "u").replace(/ö/g, "o").replace(/ç/g, "c")
    .replace(/[âàá]/g, "a").replace(/[éè]/g, "e")
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(?:izle|film|filmi|dizi|dizisi|full|hd|1080p|720p|4k|turkce|dublaj|altyazili|tum|bolumleri)\b/g, " ")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ").trim()
    .replace(/^(?:the|a|an)\s+/, "");
}

function slugify(s) {
  return decode(s).toLowerCase()
    .replace(/[ıİ]/g, "i").replace(/ş/g, "s").replace(/ğ/g, "g")
    .replace(/ü/g, "u").replace(/ö/g, "o").replace(/ç/g, "c")
    .replace(/&/g, " and ").replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function pick(items, info) {
  var wants = [];
  for (var i = 0; i < (info.titles || []).length; i++) {
    var w = norm(info.titles[i]);
    if (w && wants.indexOf(w) < 0) wants.push(w);
  }
  if (!wants.length) return null;
  var loose = null;
  for (var j = 0; j < (items || []).length; j++) {
    var it = items[j];
    if (!it) continue;
    var candidates = [it.title, it.alt].filter(Boolean);
    var yearOk = !info.year || !it.year || Math.abs(parseInt(it.year, 10) - info.year) <= 1;
    var exactYear = info.year && it.year && parseInt(it.year, 10) === info.year;
    for (var c = 0; c < candidates.length; c++) {
      var raw = String(candidates[c]);
      var parts = raw.split(/\s+[-–|]\s+|\s*\(\d{4}\)\s*/).concat([raw]);
      for (var p = 0; p < parts.length; p++) {
        var have = norm(parts[p]);
        if (!have) continue;
        for (var k = 0; k < wants.length; k++) {
          if (have === wants[k] && yearOk) return it;
          if (!loose && yearOk && it.year && have.indexOf(wants[k] + " ") === 0) loose = it;
          if (!loose && exactYear && wants[k].split(" ").every(function (wd) { return (" " + have + " ").indexOf(" " + wd + " ") >= 0; })) loose = it;
        }
      }
    }
  }
  return loose;
}

/** Hızlı başlık çözümleme: TMDB_API_KEY varsa tek istek (~150ms); yoksa Cinemeta yedeği. */
function titlesFor(id, mediaType) {
  var raw = String(id || "").replace(/^tmdb:/, "");
  var tv = mediaType === "tv" || mediaType === "series";
  var info = { titles: [], year: null, imdb: /^tt\d+$/.test(raw) ? raw : null, tmdb: /^\d+$/.test(raw) ? raw : null };
  function add(t) {
    t = decode(String(t || "")).replace(/\s*\([^)]*\)\s*$/, "").trim();
    if (t && info.titles.indexOf(t) < 0) info.titles.push(t);
  }
  if (/^q:/.test(raw)) {
    var qp = raw.slice(2).split("|");
    add(decodeURIComponent(qp[0]));
    info.year = qp[1] ? parseInt(qp[1], 10) : null;
    return Promise.resolve(info);
  }
  var key = (typeof TMDB_API_KEY !== "undefined" && TMDB_API_KEY) ? TMDB_API_KEY : "";
  var p = (info.tmdb && key)
    ? reqJson("https://api.themoviedb.org/3/" + (tv ? "tv" : "movie") + "/" + info.tmdb + "?language=tr-TR&append_to_response=external_ids&api_key=" + encodeURIComponent(key), { timeout: 6000 })
        .then(function (j) {
          if (!j) return;
          add(j.title || j.name);
          add(j.original_title || j.original_name);
          var d = j.release_date || j.first_air_date;
          if (d) info.year = parseInt(String(d).slice(0, 4), 10) || null;
          if (j.external_ids && j.external_ids.imdb_id) info.imdb = j.external_ids.imdb_id;
        }).catch(function () {})
    : Promise.resolve();
  return p.then(function () {
    if (info.titles.length >= 1) return info;
    if (!info.imdb) return info;
    return reqJson("https://v3-cinemeta.strem.io/meta/" + (tv ? "series" : "movie") + "/" + info.imdb + ".json", { timeout: 5000 })
      .then(function (j) {
        var m = j && j.meta;
        if (m) {
          add(m.name);
          if (!info.year) info.year = parseInt(String(m.releaseInfo || m.year || "").slice(0, 4), 10) || null;
        }
        return info;
      }).catch(function () { return info; });
  });
}

function hlsMark(url) {
  var u = String(url || "");
  if (/\.m3u8(\?|$)/i.test(u) || u.indexOf("#") !== -1) return u;
  return u + "#.m3u8";
}

function isValidStreamUrl(url) {
  var u = String(url || "").trim();
  if (!/^https?:\/\/[^/\s]+/i.test(u)) return false;
  if (/youtube\.com|youtu\.be|facebook\.com|google\.com\/|doubleclick|googlesyndication|\.(?:jpg|jpeg|png|webp|gif|svg|css|ico)(\?|$)/i.test(u)) return false;
  return true;
}

function row(provider, label, url, opts) {
  if (!isValidStreamUrl(url)) return null;
  var o = opts || {};
  var tags = [];
  if (/dublaj|^tr$/i.test(o.lang || label || "")) tags.push("TR Dublaj");
  else if (/altyaz|^en$|orijinal/i.test(o.lang || label || "")) tags.push("Altyazılı");
  var headers = { "User-Agent": UA };
  if (o.referer) headers.Referer = o.referer;
  if (o.origin) headers.Origin = o.origin;
  if (o.headers) for (var k in o.headers) if (o.headers[k] !== undefined && o.headers[k] !== null) headers[k] = String(o.headers[k]);
  var q = o.quality || "1080p";
  var subs = (o.subtitles || []).filter(function (s) { return s && /^https?:\/\//i.test(String(s.url || "")); });
  return {
    name: provider,
    title: provider + (label ? " - " + label : ""),
    url: o.hls ? hlsMark(url) : url,
    quality: tags.length ? q + " • " + tags.join(" • ") : q,
    headers: headers,
    subtitles: subs,
  };
}

function sanitizeStreams(list) {
  var out = [], seen = {};
  for (var i = 0; i < (list || []).length; i++) {
    var it = list[i];
    if (!it || !isValidStreamUrl(it.url) || seen[it.url]) continue;
    seen[it.url] = 1;
    out.push(it);
  }
  return out;
}

/** Çökme kalkanı: tüm eklentiler bu sarmalayıcıyla dışa açılır. */
function safeProvider(name, fn) {
  return function (id, mediaType, season, episode) {
    try {
      return withTimeout(
        Promise.resolve().then(function () { return fn(id, mediaType, season, episode); })
          .then(sanitizeStreams, function (e) {
            if (typeof console !== "undefined" && console.log) console.log("[" + name + "] hata: " + (e && e.message || e));
            return [];
          }),
        22000,
        []
      );
    } catch (e) {
      return Promise.resolve([]);
    }
  };
}

function seq(list, fn) {
  var out = [], p = Promise.resolve();
  (list || []).forEach(function (x, i) {
    p = p.then(function () { return fn(x, i); }).then(function (r) {
      if (Array.isArray(r)) out = out.concat(r);
      else if (r) out.push(r);
    }, function () {});
  });
  return p.then(function () { return out; });
}

function findByTitles(info, searchFn) {
  var tried = {};
  return (info.titles || []).reduce(function (p, t) {
    return p.then(function (hit) {
      var q = String(t).replace(/^(?:the|a|an)\s+/i, "").trim();
      if (hit || !q || tried[norm(q)]) return hit;
      tried[norm(q)] = 1;
      return Promise.resolve().then(function () { return searchFn(q); })
        .then(function (items) { return pick(items || [], info); }, function () { return null; });
    });
  }, Promise.resolve(null));
}

function jsonAfter(text, marker) {
  var s = String(text || "");
  var at = s.indexOf(marker);
  if (at < 0) return null;
  var start = s.indexOf("{", at + marker.length);
  if (start < 0) return null;
  var depth = 0, inStr = false, esc = false;
  for (var i = start; i < s.length; i++) {
    var c = s.charAt(i);
    if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}") { depth--; if (depth === 0) return safeJson(s.slice(start, i + 1), null); }
  }
  return null;
}

/* ================================================================= Oynatıcı Çözücüleri */

function exJwSetup(embed, referer) {
  return req(embed, { referer: referer }).then(function (e) {
    var cfg = first(/setup\(JSON\.parse\('([^']*)'\)/, e);
    if (!cfg) return null;
    var c = safeJson(jsUnescape(cfg), null);
    var file = c && (c.file || (c.sources && c.sources[0] && c.sources[0].file));
    if (!file) return null;
    var subs = (c.tracks || []).filter(function (t) { return t && t.file && (!t.kind || t.kind === "captions"); }).map(function (t) {
      return { url: abs(embed, t.file), lang: /ing|eng/i.test(t.label || "") ? "en" : "tr", label: t.label || "Türkçe" };
    });
    return { file: abs(embed, file), subs: subs, referer: embed };
  });
}

function exVideoseyred(embed, referer, info) {
  var id = first(/\/embed\/(\d+)/, embed);
  var o = originOf(embed);
  if (!id || !o) return Promise.resolve(null);
  return reqJson(o + "/playlist/" + id + ".json", { referer: embed }).then(function (list) {
    var it = Array.isArray(list) ? list[0] : list;
    if (!it || !it.sources || !it.sources.length) return null;
    if (info && info.titles && info.titles.length && it.title && !pick([{ title: it.title }], { titles: info.titles })) return null;
    var subs = (it.tracks || []).filter(function (t) { return t && t.kind === "captions" && t.file; }).map(function (t) {
      return { url: t.file, lang: /tur|t[uü]rk/i.test((t.language || "") + (t.label || "")) ? "tr" : (t.language || "tr"), label: t.label || "Türkçe" };
    });
    return { file: it.sources[0].file, subs: subs, referer: embed };
  });
}

function exVidmoly(embed, referer) {
  var url = String(embed).replace(/^\/\//, "https://");
  return req(url, { referer: referer, headers: { "Sec-Fetch-Dest": "iframe" } }).then(function (e) {
    var file = first(/sources\s*:\s*\[\s*\{\s*file\s*:\s*["']([^"']+)["']/, e) || first(/file\s*:\s*["'](https?:[^"']+\.m3u8[^"']*)["']/, e);
    if (!file) return null;
    return { file: file, subs: [], referer: originOf(url) + "/" };
  });
}

function exFirePlayer(embed, referer) {
  var id = first(/\/(?:video|v|e|embed)\/([a-f0-9]{16,})/i, embed) || first(/[?&]data=([a-f0-9]{16,})/i, embed);
  var o = originOf(embed);
  if (!id || !o) return Promise.resolve(null);
  var body = "hash=" + id + "&r=" + encodeURIComponent(referer || "");
  return reqJson(o + "/player/index.php?data=" + id + "&do=getVideo", {
    method: "POST", referer: embed, origin: o, body: body,
    headers: { "X-Requested-With": "XMLHttpRequest", "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8" }
  }).then(function (j) {
    var file = j && (j.securedLink || j.videoSource);
    return file ? { file: file, subs: [], referer: embed } : null;
  });
}

function decodeP8(p8) {
  var rev = String(p8 || "").split("").reverse().join("");
  var bytes = b64latin1(rev), n = "";
  for (var i = 0; i < bytes.length; i++) n += String.fromCharCode(bytes.charCodeAt(i) - ("K9L".charCodeAt(i % 3) % 5 + 1));
  return safeJson(b64decode(n), null);
}

function exRapidVid(embed, referer, html) {
  var p = html ? Promise.resolve(html) : req(embed, { referer: referer, headers: { "Sec-Fetch-Dest": "iframe" } });
  return p.then(function (page) {
    var p8 = first(/_p8\s*=\s*'([^']+)'/, page);
    var cfg = p8 && decodeP8(p8);
    if (!cfg || !cfg.cm) return null;
    var subs = (cfg.ct || []).filter(function (t) { return t && t.file; }).map(function (t) {
      return { url: t.file, lang: /ing|eng/i.test(t.label || "") ? "en" : "tr", label: decode(t.label || "Türkçe") };
    });
    return { file: cfg.cm, subs: subs, referer: originOf(embed) + "/" };
  });
}

function exGeneric(embed, referer) {
  return req(embed, { referer: referer, headers: { "Sec-Fetch-Dest": "iframe" } }).then(function (e) {
    if (/setup\(JSON\.parse\('/.test(e)) {
      var cfg = first(/setup\(JSON\.parse\('([^']*)'\)/, e);
      var c = cfg ? safeJson(jsUnescape(cfg), null) : null;
      var jf = c && (c.file || (c.sources && c.sources[0] && c.sources[0].file));
      if (jf) {
        var jsubs = (c.tracks || []).filter(function (t) { return t && t.file && (!t.kind || t.kind === "captions"); }).map(function (t) {
          return { url: abs(embed, t.file), lang: /ing|eng/i.test(t.label || "") ? "en" : "tr", label: t.label || "Türkçe" };
        });
        return { file: abs(embed, jf), subs: jsubs, referer: embed };
      }
    }
    if (/_p8\s*=/.test(e)) return exRapidVid(embed, referer, e);
    var t = (String(e) + "\n" + unpackAll(e)).replace(/\\\//g, "/");
    var file = first(/(?:file|src|source|hls|videoUrl)\s*["']?\s*[:=]\s*["'](https?:\/\/[^"'\s<>]+?\.(?:m3u8|mp4)(?:\?[^"'\s<>]*)?)["']/i, t)
      || first(/["'](https?:\/\/[^"'\s<>]+?\.(?:m3u8|mp4)(?:\?[^"'\s<>]*)?)["']/i, t);
    return file ? { file: file, subs: [], referer: embed } : null;
  });
}

function extract(embed, referer, info) {
  if (!embed || /youtube\.com|youtu\.be|facebook\.com/i.test(embed)) return Promise.resolve(null);
  if (/\.m3u8(\?|$)/i.test(embed)) return Promise.resolve({ file: embed, subs: [], referer: referer });
  var run = /videoseyred\./i.test(embed) ? exVideoseyred(embed, referer, info)
    : /vidmoly\./i.test(embed) ? exVidmoly(embed, referer)
    : /(?:hdload|vidload|eksenload)\.top/i.test(embed) ? exJwSetup(embed, referer)
    : /\/video\/[a-f0-9]{16,}|\/player\/index\.php|\/(?:v|e)\/[a-f0-9]{24,}/i.test(embed) ? exFirePlayer(embed, referer).then(function (r) { return r || exGeneric(embed, referer); })
    : exGeneric(embed, referer);
  return run.catch(function () { return null; });
}

/* Pichive oynatıcısı (Dizist, RoketDizi, Dizilla, SelcukFlix) */
function shaWord(msg, idx) { return (CJ.SHA256(msg).words[idx] || 0) >>> 0; }

function gateNonce(html) {
  if (!CJ) return null;
  var g = /"gate"\s*:\s*\{\s*"n"\s*:\s*"([^"]+)"(?:\s*,\s*"b"\s*:\s*(\d+))?/.exec(html);
  if (!g) return null;
  var n = g[1], bits = Math.min(22, Math.max(1, parseInt(g[2] || "12", 10)));
  var MAX = 1500000, i;
  var fn = /window\.NP_GATE\s*=\s*function\(\s*(\w+)\s*,\s*(\w+)\s*\)\s*\{([\s\S]*?)\};/.exec(html);
  if (!fn) {
    for (i = 0; i < MAX; i++) if ((shaWord(n + ":" + i, 0) >>> (32 - bits)) === 0) return String(i);
    return null;
  }
  var nVar = fn[1], body = fn[3];
  var cm = /var\s+(\w+)\s*=\s*String\.fromCharCode\(([\d,\s]+)\)/.exec(body);
  if (!cm) return null;
  var saltVar = cm[1], salt = cm[2].split(",").map(function (x) { return String.fromCharCode(parseInt(x, 10)); }).join("");
  var nm = /var\s+(\w+)\s*=\s*(?:\w+\.toString\((\d*)\)|String\(\w+\))/.exec(body);
  if (!nm) return null;
  var nonceVar = nm[1], radix = Math.min(36, Math.max(2, parseInt(nm[2] || "10", 10) || 10));
  var im = /\(\s*\w+\(([^)]+)\)\[(\d+)\]\s*(>>>|&)\s*(\d+)\s*\)\s*===?\s*0/.exec(body);
  if (!im) return null;
  var parts = im[1].split("+").map(function (p) { return p.trim(); });
  var idx = parseInt(im[2], 10) || 0, op = im[3], rhs = parseInt(im[4], 10);
  for (i = 0; i < MAX; i++) {
    var nonce = i.toString(radix), msg = "";
    for (var k = 0; k < parts.length; k++) {
      var p = parts[k];
      msg += p === nVar ? n : p === saltVar ? salt : p === nonceVar ? nonce : p.replace(/^['"]|['"]$/g, "");
    }
    var w = shaWord(msg, idx);
    if (op === ">>>" ? (w >>> rhs) === 0 : ((w & rhs) >>> 0) === 0) return nonce;
  }
  return null;
}

function pichiveSign(url, nonce) {
  if (!/\/(nm|nsub)\.php/.test(url) || url.indexOf("&p=") >= 0 || !nonce) return url;
  return url + "&p=" + nonce;
}

function exPichive(player, referer) {
  if (!player) return Promise.resolve([]);
  player = String(player).replace(/^\/\//, "https://");
  return req(player, { referer: referer, headers: { "Sec-Fetch-Dest": "iframe" } }).then(function (ph) {
    var cfg = jsonAfter(ph, "NP_CONFIG");
    if (!cfg) return [];
    var nonce = /\/(nm|nsub)\.php/.test(ph) ? gateNonce(ph) : null;
    var o = originOf(player);
    var subs = (cfg.subtitles || []).map(function (t) {
      if (!t) return null;
      var raw = /^http/.test(t.url || "") ? t.url : t.tok ? o + "/nsub.php?v=" + t.tok : null;
      return raw ? { url: pichiveSign(raw, nonce), lang: /ing|eng/i.test((t.lang || "") + (t.label || "")) ? "en" : "tr", label: t.label || "Türkçe" } : null;
    }).filter(Boolean);
    return (cfg.sources || []).filter(function (s) { return s && /^http/.test(s.master || ""); }).map(function (s) {
      return { label: String(s.title || "").trim(), url: pichiveSign(s.master, nonce), subs: subs, referer: player };
    });
  }).catch(function () { return []; });
}

/* PBKDF2-SHA512 + AES-256-CBC (RoketDizi, SelcukFlix) */
function decryptPbkdfPlayer(text) {
  if (!CJ) return null;
  var em = /"enc":\{"ciphertext":"([^"]+)","iv":"([0-9a-f]+)","salt":"([0-9a-f]+)"\},"k":"([^"]+)"/.exec(text);
  if (!em) return null;
  try {
    var key = CJ.PBKDF2(em[4], CJ.enc.Hex.parse(em[3]), { keySize: 8, iterations: 999, hasher: CJ.algo.SHA512 });
    var clear = CJ.AES.decrypt({ ciphertext: CJ.enc.Base64.parse(em[1]) }, key, { iv: CJ.enc.Hex.parse(em[2]), mode: CJ.mode.CBC, padding: CJ.pad.Pkcs7 }).toString(CJ.enc.Utf8);
    clear = String(clear || "").replace(/[\s\u0000-\u001f]+/g, "");
    if (clear.indexOf("//") === 0) clear = "https:" + clear;
    return /^https?:\/\//.test(clear) ? clear : null;
  } catch (e) { return null; }
}

/* Pilavyer oynatıcısı (DiziBal, DDiziBox, DiziIzle3) */
function exPilavyerFromPage(html, pageUrl, provider) {
  var pvBase = first(/<script[^>]+src="(https?:\/\/[^"]+pilavyer[^"]*)\/(?:assets\/js\/core|e\/c)\.js/i, html) || "https://pilavyerplay.top";
  var slug = first(/data-pv="([^"]+)"/, html) || first(/PV\.mount\(\s*['"]([^'"]+)['"]/, html);
  if (!slug) return Promise.resolve([]);
  var sphpUrl = pvBase.replace(/\/+$/, "") + "/assets/js/s.php?s=" + encodeURIComponent(slug);
  var siteOrigin = originOf(pageUrl) + "/";
  return req(sphpUrl, { referer: siteOrigin, headers: { "Sec-Fetch-Dest": "iframe" } }).then(function (ph) {
    var cfg = jsonAfter(ph, "window.__PLAYER__") || jsonAfter(ph, "__PLAYER__");
    if (!cfg || !cfg.stream) return [];
    var subs = (cfg.subtitles || cfg.tracks || []).map(function (t) {
      if (!t) return null;
      var su = t.url || t.src || t.file;
      if (!su) return null;
      var lb = String(t.label || t.name || t.lang || "Türkçe");
      return { url: abs(sphpUrl, su), lang: /ing|eng/i.test(lb + (t.lang || "")) ? "en" : "tr", label: lb };
    }).filter(Boolean);
    var audioLabel = (cfg.audio && cfg.audio.length > 1) ? "Dublaj & Altyazı" : "";
    var r = row(provider, audioLabel, cfg.stream, { referer: pvBase + "/", origin: pvBase, hls: true, quality: "1080p", subtitles: subs });
    return r ? [r] : [];
  }).catch(function () { return []; });
}

function pilavyerProvider(provider, ownKey, izleKey, defaultDomain) {
  return safeProvider(provider, function (id, mediaType, season, episode) {
    var tv = mediaType === "tv" || mediaType === "series";
    if (tv && (!season || !episode)) return [];
    var base, info;
    return Promise.all([resolveDomain(ownKey, izleKey, defaultDomain), titlesFor(id, mediaType)]).then(function (arr) {
      base = arr[0]; info = arr[1];
      return findByTitles(info, function (q) {
        return reqJson(base + "/ara/oneri?q=" + encodeURIComponent(q), { referer: base + "/" }).then(function (j) {
          var bucket = tv ? (j.series || []) : (j.movies || []);
          return bucket.map(function (x) {
            return { url: abs(base, x.url), title: decode(x.title || ""), alt: decode(x.alt || ""), year: x.year };
          }).filter(function (x) { return x.url; });
        });
      });
    }).then(function (hit) {
      if (!hit) return [];
      var target = hit.url.replace(/\/+$/, "");
      if (tv) {
        if (/\/dizi\//.test(target)) target = target + "/sezon-" + season + "/bolum-" + episode;
        else target = target + "/season/" + season + "/episode/" + episode;
      }
      return req(target, { referer: base + "/" }).then(function (html) {
        return exPilavyerFromPage(html, target, provider);
      });
    });
  });
}

/* Laravel film/dizi altyapısı (FullHDFilm, HDFilmCehennemi2, FilmEkseni) */
function laravelSearch(base, wantSeries) {
  return function (q) {
    return reqJson(base + "/api/search?q=" + encodeURIComponent(q), { headers: { Accept: "application/json" } }).then(function (j) {
      return (j.data || []).filter(function (x) {
        return /Series/i.test(x.contentableType || "") === !!wantSeries;
      }).map(function (x) {
        return { url: base + "/" + String(x.slug || "").replace(/^\/+|\/+$/g, "") + "/", title: decode(x.title), year: x.releaseYear };
      });
    });
  };
}

function laravelPlayers(provider, base, pageUrl, info) {
  return req(pageUrl, { referer: base + "/" }).then(function (html) {
    var payload = first(/x-data="videoPlayerData\(JSON\.parse\('([^']*)'\)/, html);
    if (!payload) return [];
    var videos = safeJson(jsUnescape(decode(payload)), null);
    if (!videos) return [];
    var jobs = [];
    for (var lang in videos) (videos[lang] || []).forEach(function (it) { jobs.push({ lang: lang, it: it }); });
    return seq(jobs.slice(0, 8), function (job) {
      var markup = b64decode(job.it.template || "").replace(/\{slug\}/g, job.it.slug || "").replace(/\{url\}/g, job.it.link || "");
      var embed = abs(base, first(/(?:data-)?src="([^"]+)"/, markup));
      if (!embed) return [];
      return extract(embed, pageUrl, info).then(function (s) {
        if (!s) return [];
        var dual = job.lang === "dual" || /dual/i.test(job.it.note || "");
        var langTxt = dual ? "Dublaj & Altyazı" : job.lang === "tr" ? "Dublaj" : job.lang === "en" ? "Altyazı" : String(job.lang).toUpperCase();
        var label = [langTxt, job.it.service_name].filter(Boolean).join(" · ");
        var r = row(provider, label, s.file, {
          referer: s.referer, hls: /\.m3u8|\/hls\/|\/list\//i.test(s.file),
          lang: job.lang === "en" ? "altyazi" : "dublaj",
          quality: job.it.quality || "1080p", subtitles: s.subs,
        });
        return r ? [r] : [];
      });
    });
  });
}

/* === SetFilmİzle === */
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
