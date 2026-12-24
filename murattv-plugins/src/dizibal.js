// @provider {"id":"dizibal", "name":"DiziBal", "types":["movie","tv"], "domain":"dizibal.icu", "version":"2.1.0", "description":"DiziBal: hızlı film ve dizi arşivi (Pilavyer HLS + Türkçe altyazı)."}

var getStreams = pilavyerProvider("DiziBal", "dizibal", "kalgara", "https://dizibal.icu");

module.exports = { getStreams: getStreams };
