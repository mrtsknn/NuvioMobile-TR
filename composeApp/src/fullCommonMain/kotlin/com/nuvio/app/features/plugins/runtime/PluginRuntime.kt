package com.nuvio.app.features.plugins.runtime

import com.nuvio.app.core.logging.InAppLogger
import com.nuvio.app.features.plugins.PluginRuntimeResult
import com.nuvio.app.features.plugins.PluginStorage
import com.nuvio.app.features.plugins.runtime.crypto.CryptoBridge
import com.nuvio.app.features.plugins.runtime.dom.DomBridge
import com.nuvio.app.features.plugins.runtime.host.HostApiRegistry
import com.nuvio.app.features.plugins.runtime.host.HostFunctions
import com.nuvio.app.features.plugins.runtime.js.JsBindings
import com.nuvio.app.features.plugins.runtime.js.JsRuntime
import com.dokar.quickjs.binding.function
import com.nuvio.app.features.plugins.runtime.network.FetchBridge
import com.nuvio.app.features.plugins.runtime.network.UrlBridge
import com.nuvio.app.features.plugins.runtime.wasm.WasmBridge
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.TimeMark
import kotlin.time.TimeSource
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonPrimitive
import com.nuvio.app.features.streams.toStreamClearKeys
import nuvio.composeapp.generated.resources.Res
import nuvio.composeapp.generated.resources.generic_unknown
import org.jetbrains.compose.resources.getString

internal const val PLUGIN_TIMEOUT_MS = 60_000L

/**
 * Budget for one provider while the streams screen is open. Working sites answer within a few
 * seconds; a slower one only holds a worker that queued providers are waiting for.
 */
internal const val PLUGIN_SCRAPE_TIMEOUT_MS = 20_000L

internal object PluginRuntime {
    private val json = Json { ignoreUnknownKeys = true }
    private val detachedScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    fun setSearchPaused(paused: Boolean) = Unit

    suspend fun executePlugin(
        code: String,
        tmdbId: String,
        mediaType: String,
        season: Int?,
        episode: Int?,
        scraperId: String,
        respectSearchPause: Boolean = true,
        contentUrl: String? = null,
    ): List<PluginRuntimeResult> = withContext(Dispatchers.Default) {
        val scraperSettingsJson = PluginStorage.loadScraperSettings(scraperId) ?: "{}"
        val scraperSettingsMap = runCatching {
            json.decodeFromString<Map<String, JsonElement>>(scraperSettingsJson)
        }.getOrElse { emptyMap() }

        InAppLogger.info(
            "Plugins/Runtime",
            "Execute scraper=$scraperId mediaType=$mediaType tmdbId=$tmdbId season=${season ?: -1} episode=${episode ?: -1} " +
                "settingsKeys=${scraperSettingsMap.keys.sorted().joinToString(",").ifBlank { "none" }}",
        )

        val deadline = TimeSource.Monotonic.markNow() + PLUGIN_SCRAPE_TIMEOUT_MS.milliseconds
        val run = detachedScope.async {
            val rawResult = executePluginInternal(
                code = code,
                scraperId = scraperId,
                scraperSettings = scraperSettingsMap,
                callCode = streamsCallCode(tmdbId, mediaType, season, episode, contentUrl),
                deadline = deadline,
            )
            parseJsonResults(rawResult).also { parsedResults ->
                InAppLogger.debug(
                    "Plugins/Runtime",
                    "Parsed scraper=$scraperId rawLength=${rawResult.length} results=${parsedResults.size}",
                )
            }
        }
        runCatching {
            try {
                withTimeout(PLUGIN_SCRAPE_TIMEOUT_MS) { run.await() }
            } finally {
                run.cancel()
            }
        }.onSuccess { results ->
            InAppLogger.info("Plugins/Runtime", "Completed scraper=$scraperId results=${results.size}")
        }.onFailure { error ->
            InAppLogger.warn("Plugins/Runtime", "Failed scraper=$scraperId error=${InAppLogger.throwableSummary(error)}")
        }.getOrThrow()
    }

    /**
     * Runs an optional plugin entry point (`getCatalog`, `search`, `comments`) with a single
     * JSON argument object and returns the plugin's JSON response unchanged.
     * A missing entry point or a thrown error yields [emptyResultJson].
     */
    suspend fun executeEntryPoint(
        code: String,
        scraperId: String,
        functionName: String,
        argsJson: String,
        emptyResultJson: String,
    ): String = withContext(Dispatchers.Default) {
        val scraperSettingsMap = runCatching {
            json.decodeFromString<Map<String, JsonElement>>(PluginStorage.loadScraperSettings(scraperId) ?: "{}")
        }.getOrElse { emptyMap() }
        val emptyResultArg = JsonPrimitive(emptyResultJson).toString()
        InAppLogger.info("Plugins/Runtime", "Execute $functionName scraper=$scraperId")
        runCatching {
            withTimeout(PLUGIN_TIMEOUT_MS) {
                executePluginInternal(
                    code = code,
                    scraperId = scraperId,
                    scraperSettings = scraperSettingsMap,
                    callCode = """
                        (async function() {
                            try {
                                var entry = module.exports.$functionName || globalThis.$functionName;
                                if (typeof entry !== 'function') {
                                    __capture_result($emptyResultArg);
                                    return;
                                }
                                var result = await entry(JSON.parse(__get_call_args()));
                                __capture_result(result == null ? $emptyResultArg : JSON.stringify(result));
                            } catch (e) {
                                console.error("$functionName error:", e && e.message ? e.message : e);
                                __capture_result($emptyResultArg);
                            }
                        })();
                    """.trimIndent(),
                    callArgsJson = argsJson,
                )
            }
        }.onFailure { error ->
            InAppLogger.warn("Plugins/Runtime", "Failed $functionName scraper=$scraperId error=${InAppLogger.throwableSummary(error)}")
        }.getOrDefault(emptyResultJson)
    }

    private fun streamsCallCode(
        tmdbId: String,
        mediaType: String,
        season: Int?,
        episode: Int?,
        contentUrl: String?,
    ): String {
        val tmdbIdArg = JsonPrimitive(tmdbId).toString()
        val mediaTypeArg = JsonPrimitive(mediaType).toString()
        val seasonArg = season?.toString() ?: "undefined"
        val episodeArg = episode?.toString() ?: "undefined"
        // Catalog plugins receive the provider page URL of the item as a fifth argument.
        val urlArg = contentUrl?.let { JsonPrimitive(it).toString() } ?: "undefined"
        return """
            (async function() {
                try {
                    var getStreams = module.exports.getStreams || globalThis.getStreams;
                    if (!getStreams) {
                        console.error("getStreams function not found on module.exports or globalThis");
                        __capture_result(JSON.stringify([]));
                        return;
                    }
                    var result = await getStreams($tmdbIdArg, $mediaTypeArg, $seasonArg, $episodeArg, $urlArg);
                    __capture_result(JSON.stringify(result || []));
                } catch (e) {
                    console.error("getStreams error:", e && e.message ? e.message : e, e && e.stack ? e.stack : "");
                    __capture_result(JSON.stringify([]));
                }
            })();
        """.trimIndent()
    }

    suspend fun getPluginSettingsLayout(
        code: String,
        scraperId: String,
    ): String? = withContext(Dispatchers.Default) {
        InAppLogger.debug("Plugins/Runtime", "Load settings layout scraper=$scraperId")
        withTimeout(PLUGIN_TIMEOUT_MS) {
            val jsRuntime = JsRuntime()
            val deferred = CompletableDeferred<String?>()

            try {
                jsRuntime.use {
                    HostApiRegistry().apply {
                        addModule(
                            HostFunctions(
                                scraperId = scraperId,
                                scraperSettingsJson = PluginStorage.loadScraperSettings(scraperId) ?: "{}",
                                onResult = {},
                            ),
                        )
                        addModule(FetchBridge())
                        addModule(UrlBridge())
                        addModule(CryptoBridge())
                    }.registerAll(this)
                    evaluate<Any?>(JsBindings.staticPolyfillCode)

                    val wrappedCode = """
                        var module = { exports: {} };
                        var exports = module.exports;
                        (function() {
                            $code
                        })();
                    """.trimIndent()
                    evaluate<Any?>(wrappedCode)

                    val callCode = """
                        (async function() {
                            try {
                                var onSettings = (typeof module !== 'undefined' && module.exports && module.exports.onSettings) || globalThis.onSettings;
                                if (typeof onSettings === 'function') {
                                    var layout = await onSettings();
                                    __capture_settings_result(JSON.stringify(layout || []));
                                } else {
                                    __capture_settings_result("[]");
                                }
                            } catch (e) {
                                console.error("onSettings error:", e);
                                __capture_settings_result("[]");
                            }
                        })();
                    """.trimIndent()
                    
                    function("__capture_settings_result") { args: Array<Any?> ->
                        deferred.complete(args.getOrNull(0)?.toString())
                        null
                    }
                    
                    evaluate<Any?>(callCode)
                    deferred.await()
                }
            } catch (e: Exception) {
                InAppLogger.warn("Plugins/Runtime", "Settings layout failed scraper=$scraperId error=${InAppLogger.throwableSummary(e)}")
                null
            }
        }
    }

    private suspend fun executePluginInternal(
        code: String,
        scraperId: String,
        scraperSettings: Map<String, JsonElement>,
        callCode: String,
        callArgsJson: String = "{}",
        deadline: TimeMark? = null,
    ): String {
        val jsRuntime = JsRuntime()
        val deferred = CompletableDeferred<String>()

        val domBridge = DomBridge()
        val hostRegistry = HostApiRegistry().apply {
            addModule(
                HostFunctions(
                    scraperId = scraperId,
                    scraperSettingsJson = JsonObject(scraperSettings).toString(),
                    callArgsJson = callArgsJson,
                    onResult = { deferred.complete(it) },
                ),
            )
            addModule(FetchBridge(deadline))
            addModule(UrlBridge())
            addModule(CryptoBridge())
            addModule(WasmBridge())
            addModule(domBridge)
        }

        try {
            jsRuntime.use {
                hostRegistry.registerAll(this)

                val settingsJson = JsonObject(scraperSettings).toString()
                evaluate<Any?>(JsBindings.staticPolyfillCode)
                // Host-owned notification API. It has no callback so plugin code never blocks on the UI.
                evaluate<Any?>(
                    """
                    globalThis.Nuvio = globalThis.Nuvio || {};
                    globalThis.Nuvio.showMessage = function(message, title) {
                        __show_plugin_message(String(message || ''), title == null ? null : String(title));
                    };
                    """.trimIndent(),
                )

                val wrappedCode = """
                    var module = { exports: {} };
                    var exports = module.exports;
                    (function() {
                        $code
                    })();
                """.trimIndent()
                evaluate<Any?>(wrappedCode)

                evaluate<Any?>(callCode)
                
                deferred.await()
            }
            
            // Result is captured inside use block, but returned outside to satisfy compiler
            return deferred.await()
        } finally {
            domBridge.clear()
        }
    }

    private fun parseJsonResults(rawJson: String): List<PluginRuntimeResult> {
        return runCatching {
            val array = json.parseToJsonElement(rawJson) as? JsonArray ?: return emptyList()
            array.mapNotNull { element ->
                val item = element as? JsonObject ?: return@mapNotNull null
                val url = when (val urlValue = item["url"]) {
                    is JsonPrimitive -> urlValue.contentOrNull?.takeIf { it.isNotBlank() }
                    is JsonObject -> urlValue["url"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }
                    else -> null
                } ?: return@mapNotNull null

                val headers = (item["headers"] as? JsonObject)
                    ?.mapNotNull { (key, value) ->
                        value.jsonPrimitive.contentOrNull?.let { key to it }
                    }
                    ?.toMap()
                    ?.takeIf { it.isNotEmpty() }

                val subtitles = (item["subtitles"] as? JsonArray)?.mapNotNull { subElement ->
                    val subObj = subElement as? JsonObject ?: return@mapNotNull null
                    val subUrl = subObj["url"]?.jsonPrimitive?.contentOrNull ?: return@mapNotNull null
                    val subLang = subObj["language"]?.jsonPrimitive?.contentOrNull ?: "Unknown"
                    val subName = subObj["name"]?.jsonPrimitive?.contentOrNull
                    val subHeaders = (subObj["headers"] as? JsonObject)
                        ?.mapNotNull { (key, value) ->
                            value.jsonPrimitive.contentOrNull?.let { key to it }
                        }
                        ?.toMap()
                        ?.takeIf { it.isNotEmpty() }
                    com.nuvio.app.features.plugins.PluginSubtitleResult(
                        url = subUrl,
                        language = subLang,
                        name = subName,
                        headers = subHeaders
                    )
                }?.takeIf { it.isNotEmpty() }

                PluginRuntimeResult(
                    title = item.stringOrNull("title") ?: item.stringOrNull("name") ?: runBlocking { getString(Res.string.generic_unknown) },
                    name = item.stringOrNull("name"),
                    url = url,
                    quality = item.stringOrNull("quality"),
                    size = item.stringOrNull("size"),
                    language = item.stringOrNull("language"),
                    provider = item.stringOrNull("provider"),
                    type = item.stringOrNull("type"),
                    seeders = item["seeders"]?.jsonPrimitive?.intOrNull,
                    peers = item["peers"]?.jsonPrimitive?.intOrNull,
                    infoHash = item.stringOrNull("infoHash"),
                    headers = headers,
                    subtitles = subtitles,
                    clearKeys = (item["behaviorHints"] as? JsonObject)?.get("clearKeys").toStreamClearKeys(),
                )
            }.filter { it.url.isNotBlank() }
        }.getOrElse { emptyList() }
    }

    private fun JsonObject.stringOrNull(key: String): String? =
        this[key]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() && !it.contains("[object") }

    private fun toJsonElement(value: Any?): JsonElement = when (value) {
        null -> JsonNull
        is JsonElement -> value
        is String -> JsonPrimitive(value)
        is Boolean -> JsonPrimitive(value)
        is Int -> JsonPrimitive(value)
        is Long -> JsonPrimitive(value)
        is Float -> JsonPrimitive(value)
        is Double -> JsonPrimitive(value)
        is Number -> JsonPrimitive(value.toDouble())
        is Map<*, *> -> JsonObject(
            value.entries
                .filter { it.key is String }
                .associate { (it.key as String) to toJsonElement(it.value) },
        )
        is Iterable<*> -> JsonArray(value.map(::toJsonElement))
        else -> JsonPrimitive(value.toString())
    }
}
