// @provider {"id":"dizibal", "name":"DiziBal", "types":["movie","tv"], "domain":"dizibal.org", "version":"2.0.0", "description":"DiziBal: hızlı film ve dizi arşivi (Pilavyer HLS + Türkçe altyazı)."}

var getStreams = pilavyerProvider("DiziBal", "dizibal", "kalgara", "https://dizibal.org");

module.exports = { getStreams: getStreams };
