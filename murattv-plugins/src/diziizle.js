// @provider {"id":"diziizle", "name":"DiziIzle", "types":["tv"], "domain":"diziizle3.biz", "version":"2.0.0", "description":"DiziIzle (diziizle3): hızlı yabancı dizi arşivi (Pilavyer HLS + altyazı)."}

var getStreams = pilavyerProvider("DiziIzle", "diziizle", "sengoku", "https://diziizle3.biz");

module.exports = { getStreams: getStreams };
