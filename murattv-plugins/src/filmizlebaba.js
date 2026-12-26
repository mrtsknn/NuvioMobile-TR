// @provider {"id":"filmizlebaba", "name":"FilmİzleBaba", "types":["movie"], "domain":"filmizlebabam.live", "version":"1.0.0", "description":"FilmİzleBaba: Türkçe film arşivi (Pilavyer HLS)."}

var getStreams = pilavyerProvider("FilmİzleBaba", "filmizlebaba", null, "https://filmizlebabam.live");

module.exports = { getStreams: getStreams };
