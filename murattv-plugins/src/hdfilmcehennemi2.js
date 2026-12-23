// @provider {"id":"hdfilmcehennemi2", "name":"HDFilmCehennemi2", "types":["movie","tv"], "domain":"hdfilmcehennemi2.biz", "version":"2.0.0", "description":"HDFilmCehennemi2: Türkçe dublaj/altyazılı film ve diziler (vidload, vidmoly HLS)."}

var getStreams = safeProvider("HDFilmCehennemi2", function (id, mediaType, season, episode) {
  var tv = mediaType === "tv" || mediaType === "series";
  if (tv && (!season || !episode)) return [];
  var base, info;
  return Promise.all([
    resolveDomain("hdfilmcehennemi2", "shiki", "https://www.hdfilmcehennemi2.biz"),
    titlesFor(id, mediaType),
  ]).then(function (arr) {
    base = arr[0]; info = arr[1];
    return findByTitles(info, laravelSearch(base, tv));
  }).then(function (hit) {
    if (!hit) return [];
    var url = tv ? hit.url.replace(/\/+$/, "") + "/sezon-" + season + "/bolum-" + episode + "/" : hit.url;
    return laravelPlayers("HDFilmCehennemi2", base, url, tv ? null : info);
  });
});

module.exports = { getStreams: getStreams };
