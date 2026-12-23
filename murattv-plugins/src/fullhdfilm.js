// @provider {"id":"fullhdfilm", "name":"FullHDFilm", "types":["movie"], "domain":"fullhdfilmizlebox.vip", "version":"2.0.0", "description":"FullHDFilm (fullhdfilmizlebox): Türkçe dublaj/altyazılı filmler (videoseyred, hdload HLS)."}

var getStreams = safeProvider("FullHDFilm", function (id, mediaType) {
  if (mediaType === "tv" || mediaType === "series") return [];
  var base, info;
  return Promise.all([
    resolveDomain("fullhdfilm", null, "https://fullhdfilmizlebox.vip"),
    titlesFor(id, mediaType),
  ]).then(function (arr) {
    base = arr[0]; info = arr[1];
    return findByTitles(info, laravelSearch(base, false));
  }).then(function (hit) {
    return hit ? laravelPlayers("FullHDFilm", base, hit.url, info) : [];
  });
});

module.exports = { getStreams: getStreams };
