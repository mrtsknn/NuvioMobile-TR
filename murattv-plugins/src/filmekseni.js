// @provider {"id":"filmekseni", "name":"FilmEkseni", "types":["movie"], "domain":"filmekseni.pro", "version":"2.0.0", "description":"FilmEkseni: Türkçe dublaj/altyazılı filmler (Laravel API + eksenload HLS)."}

var getStreams = safeProvider("FilmEkseni", function (id, mediaType, season, episode) {
  var tv = mediaType === "tv" || mediaType === "series";
  if (tv && (!season || !episode)) return [];
  var base, info;
  return Promise.all([
    resolveDomain("filmekseni", "shanks", "https://filmekseni.pro"),
    titlesFor(id, mediaType),
  ]).then(function (arr) {
    base = arr[0]; info = arr[1];
    return findByTitles(info, laravelSearch(base, tv));
  }).then(function (hit) {
    if (!hit) return [];
    var url = tv ? hit.url.replace(/\/+$/, "") + "/sezon-" + season + "/bolum-" + episode + "/" : hit.url;
    return laravelPlayers("FilmEkseni", base, url, tv ? null : info);
  });
});

module.exports = { getStreams: getStreams };
