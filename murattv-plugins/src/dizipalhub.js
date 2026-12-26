// @provider {"id":"dizipalhub", "name":"DiziPalHub", "types":["tv"], "domain":"ddizipal2.fit", "version":"1.0.0", "description":"DiziPalHub: Türkçe dizi arşivi (Pilavyer HLS)."}

var getStreams = pilavyerProvider("DiziPalHub", "dizipalhub", null, "https://ddizipal2.fit");

module.exports = { getStreams: getStreams };
