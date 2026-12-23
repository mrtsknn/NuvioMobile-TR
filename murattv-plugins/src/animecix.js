// @provider {"id":"animecix", "name":"AnimeciX", "types":["tv"], "domain":"animecix.tv", "version":"2.1.0", "description":"AnimeciX: 1080p/720p Türkçe altyazılı anime dizileri (Tau Video MP4)."}

function resolveTauVideo(embed, referer) {
  var id = first(/\/embed\/([a-zA-Z0-9_-]+)/, embed);
  var o = originOf(embed);
  if (!id || !o) return Promise.resolve([]);
  return reqJson(o + "/api/video/" + id, { referer: embed, headers: { Accept: "application/json" } }).then(function (j) {
    var urls = (j && Array.isArray(j.urls)) ? j.urls : [];
    var sorted = urls.slice().sort(function (a, b) { return (parseInt(b.label || "0", 10) || 0) - (parseInt(a.label || "0", 10) || 0); });
    return sorted.slice(0, 2).map(function (u) {
      return { url: u.url, quality: u.label || "720p", referer: o + "/" };
    }).filter(function (x) { return x.url; });
  }).catch(function () { return []; });
}

var getStreams = safeProvider("AnimeciX", function (id, mediaType, season, episode) {
  if (mediaType !== "tv" && mediaType !== "series") return [];
  if (!season || !episode) return [];
  var base, info;
  return Promise.all([
    resolveDomain("animecix", "fujitora", "https://animecix.tv"),
    titlesFor(id, mediaType),
  ]).then(function (arr) {
    base = arr[0]; info = arr[1];
    var ordered = info.titles.slice().reverse();
    return findByTitles({ titles: ordered, year: info.year }, function (q) {
      return reqJson(base + "/secure/search/" + encodeURIComponent(q) + "?limit=10", {
        referer: base + "/", headers: { Accept: "application/json" }
      }).then(function (j) {
        return ((j && j.results) || []).map(function (x) {
          return {
            id: x.id,
            title: x.name_english || x.name || "",
            alt: x.name_romanji || x.name || "",
            year: x.year,
            isMovie: x.title_type === "movie" || x.is_series === false,
          };
        }).filter(function (x) { return !x.isMovie; });
      });
    });
  }).then(function (hit) {
    if (!hit || !hit.id) return [];
    var epApi = base + "/secure/episode-videos?episode=" + episode + "&season=" + season + "&titleId=" + hit.id;
    return reqJson(epApi, { referer: base + "/", headers: { Accept: "application/json" } }).then(function (list) {
      if (!Array.isArray(list) || !list.length) return [];
      var taus = list.filter(function (v) { return v && /tau-video/i.test(v.url || ""); });
      var chosen = taus.length ? taus.slice(0, 2) : list.slice(0, 2);
      return seq(chosen, function (v) {
        if (/tau-video/i.test(v.url || "")) {
          return resolveTauVideo(v.url, base + "/").then(function (streams) {
            return streams.map(function (st) {
              var lbl = [v.extra || v.name || "Tau", st.quality].filter(Boolean).join(" · ");
              return row("AnimeciX", lbl, st.url, { referer: st.referer, hls: /\.m3u8/i.test(st.url), lang: "altyazi", quality: st.quality });
            });
          });
        }
        return extract(v.url, base + "/", null).then(function (st) {
          if (!st) return [];
          return [row("AnimeciX", v.name || "", st.file, { referer: st.referer, hls: /\.m3u8/i.test(st.file), lang: "altyazi", quality: "720p", subtitles: st.subs })];
        });
      });
    });
  });
});

module.exports = { getStreams: getStreams };
