// @provider {"id":"ddizibox", "name":"DiziBox", "types":["movie","tv"], "domain":"ddizibox.live", "version":"2.0.0", "description":"DiziBox (ddizibox): hızlı film ve yabancı dizi arşivi (Pilavyer HLS + altyazı)."}

var getStreams = pilavyerProvider("DiziBox", "ddizibox", "teach", "https://ddizibox.live");

module.exports = { getStreams: getStreams };
