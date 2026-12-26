// @provider {"id":"ddizi", "name":"DDizi", "types":["tv"], "domain":"ddizici3.online", "version":"1.0.0", "description":"DDizi: Türkçe dizi arşivi (Pilavyer HLS)."}

var getStreams = pilavyerProvider("DDizi", "ddizi", null, "https://ddizici3.online");

module.exports = { getStreams: getStreams };
