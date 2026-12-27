package com.silvercloud.ringatelier.http

import com.silvercloud.ringatelier.json.Json
import com.silvercloud.ringatelier.json.JsonParseException
import com.silvercloud.ringatelier.json.JsonValue
import com.silvercloud.ringatelier.production.ProductionScheduler
import com.silvercloud.ringatelier.production.seedMaisonCommissions
import com.sun.net.httpserver.HttpServer
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue

class JsonTest {
    @Test
    fun parsesNestedDocuments() {
        val value = Json.parse("""{"a": [1, 2.5, "x\n", true, null], "b": {"c": "\u2726"}}""") as JsonValue.Obj
        val arr = value["a"] as JsonValue.Arr
        assertEquals(5, arr.items.size)
        assertEquals("x\n", (arr.items[2] as JsonValue.Str).value)
        assertEquals("✦", ((value["b"] as JsonValue.Obj)["c"] as JsonValue.Str).value)
    }

    @Test
    fun rejectsMalformedDocuments() {
        for (bad in listOf("", "{", "{\"a\":}", "[1,]", "tru", "{\"a\": 1} x", "\"unterminated")) {
            assertFailsWith<JsonParseException>("expected failure for $bad") { Json.parse(bad) }
        }
    }

    @Test
    fun writesAndReparsesValues() {
        val original = Json.obj("name" to "Luna \"Moon\" & Sol", "n" to 6.5, "i" to 3, "list" to listOf(1, 2), "nil" to null)
        val text = Json.stringify(original)
        assertTrue(text.contains("\"i\": 3"))
        val parsed = Json.parse(text) as JsonValue.Obj
        assertEquals("Luna \"Moon\" & Sol", parsed.string("name"))
        assertEquals(6.5, parsed.number("n"))
    }
}

class RingAtelierApiTest {
    private lateinit var server: HttpServer
    private lateinit var scheduler: ProductionScheduler
    private val client: HttpClient = HttpClient.newHttpClient()
    private var base = ""

    @BeforeTest
    fun setUp() {
        scheduler = ProductionScheduler().also { it.seedMaisonCommissions() }
        val clock = Clock.fixed(Instant.parse("2026-12-26T12:00:00Z"), ZoneOffset.UTC)
        server = RingAtelierApi(scheduler, clock).start("127.0.0.1", 0)
        base = "http://127.0.0.1:${server.address.port}"
    }

    @AfterTest
    fun tearDown() {
        server.stop(0)
    }

    private fun get(path: String): HttpResponse<String> =
        client.send(HttpRequest.newBuilder(URI.create(base + path)).GET().build(), HttpResponse.BodyHandlers.ofString())

    private fun post(path: String, body: String): HttpResponse<String> =
        client.send(
            HttpRequest.newBuilder(URI.create(base + path))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build(),
            HttpResponse.BodyHandlers.ofString(),
        )

    private fun json(response: HttpResponse<String>) = Json.parse(response.body()) as JsonValue.Obj

    @Test
    fun healthReportsSeededState() {
        val response = get("/healthz")
        assertEquals(200, response.statusCode())
        assertTrue(response.headers().firstValue("Content-Type").get().startsWith("application/json"))
        val body = json(response)
        assertEquals("ok", body.string("status"))
        assertEquals(4.0, body.number("scheduledCommissions"))
        assertEquals(41.0, body.number("ringSizes"))
    }

    @Test
    fun convertsSizesOverGetAndPost() {
        val getResponse = get("/api/v1/sizing/convert?system=UK&size=N%201%2F2")
        assertEquals(200, getResponse.statusCode())
        val equivalents = (json(getResponse)["conversion"] as JsonValue.Obj)["equivalents"] as JsonValue.Obj
        assertEquals("7", equivalents.string("us"))
        assertEquals(14.0, equivalents.number("jp"))

        val postResponse = post("/api/v1/sizing/convert", """{"system":"US","size":6,"comfortFit":true,"bandWidthMm":6.5}""")
        assertEquals(200, postResponse.statusCode())
        val comfort = json(postResponse)["comfortFit"] as JsonValue.Obj
        assertEquals("6.5", (comfort["recommended"] as JsonValue.Obj).string("us"))
    }

    @Test
    fun sizingErrorsUseProperStatusCodes() {
        assertEquals(400, get("/api/v1/sizing/convert?system=US").statusCode())
        assertEquals(422, get("/api/v1/sizing/convert?system=US&size=20").statusCode())
        assertEquals(422, get("/api/v1/sizing/convert?system=XX&size=6").statusCode())
        assertEquals(400, post("/api/v1/sizing/convert", "{not json").statusCode())
        assertEquals(400, post("/api/v1/sizing/convert", "[1,2]").statusCode())
    }

    @Test
    fun chartAndMeasurementEndpoints() {
        val chart = json(get("/api/v1/sizing/chart"))
        assertEquals(41, (chart["sizes"] as JsonValue.Arr).items.size)
        assertEquals(4, (chart["systems"] as JsonValue.Arr).items.size)

        val measured = post("/api/v1/sizing/measure", """{"diameterMm": 17.32}""")
        assertEquals(200, measured.statusCode())
        assertEquals("7", (json(measured)["matched"] as JsonValue.Obj).string("us"))
        assertEquals(400, post("/api/v1/sizing/measure", "{}").statusCode())
    }

    @Test
    fun engravingValidationEndpoint() {
        val fonts = get("/api/v1/engraving/fonts")
        assertEquals(200, fonts.statusCode())
        assertEquals(5, (json(fonts)["fonts"] as JsonValue.Arr).items.size)

        val ok = post("/api/v1/engraving/validate", """{"text":"Luna & Sol","font":"roman_serif","metalId":"platinum","bandWidthMm":3.0}""")
        assertEquals(200, ok.statusCode())
        assertEquals(true, json(ok).bool("valid"))

        val invalid = post("/api/v1/engraving/validate", """{"text":"Forever","font":"maison_script","metalId":"sterling","bandWidthMm":3.0}""")
        assertEquals(200, invalid.statusCode())
        assertEquals(false, json(invalid).bool("valid"))

        assertEquals(422, post("/api/v1/engraving/validate", """{"text":"A","font":"wingdings"}""").statusCode())
        assertEquals(400, post("/api/v1/engraving/validate", """{"font":"roman_serif"}""").statusCode())
    }

    @Test
    fun productionEstimateUsesServerClockWhenAsOfMissing() {
        val response = post("/api/v1/production/estimate", """{"pieceType":"ring","metalId":"platinum","engraving":"For E."}""")
        assertEquals(200, response.statusCode(), response.body())
        val body = json(response)
        assertEquals("2026-12-28", body.string("startDate"))
        assertTrue((body["stages"] as JsonValue.Arr).items.any { ((it as JsonValue.Obj).string("stage")) == "engraving" })
    }

    @Test
    fun bookingCreatesCommissionAndListsIt() {
        val created = post(
            "/api/v1/production/commissions",
            """{"clientRef":"CL-3001","pieceId":"lunaria-solitaire","pieceType":"ring","metalId":"white","priority":"priority_vault","neededBy":"2027-02-14"}""",
        )
        assertEquals(201, created.statusCode(), created.body())
        val body = json(created)
        assertEquals("SC-MTO-2026-0005", body.string("reference"))
        assertEquals("scheduled", body.string("status"))

        val fetched = get("/api/v1/production/commissions/SC-MTO-2026-0005")
        assertEquals(200, fetched.statusCode())
        assertEquals("CL-3001", json(fetched).string("clientRef"))

        val priority = json(get("/api/v1/production/commissions?priority=priority_vault"))
        assertEquals(2.0, priority.number("count"))
        assertEquals(5.0, json(get("/api/v1/production/commissions")).number("count"))

        assertEquals(404, get("/api/v1/production/commissions/SC-MTO-2026-9999").statusCode())
    }

    @Test
    fun bookingRejectsInvalidEngravingAndSpecs() {
        val badEngraving = post(
            "/api/v1/production/commissions",
            """{"pieceType":"ring","metalId":"sterling","engraving":"Forever","engravingFont":"maison_script"}""",
        )
        assertEquals(422, badEngraving.statusCode())
        assertTrue(badEngraving.body().contains("engraving rejected"))

        assertEquals(400, post("/api/v1/production/estimate", """{"metalId":"platinum"}""").statusCode())
        assertEquals(422, post("/api/v1/production/estimate", """{"pieceType":"tiara","metalId":"platinum"}""").statusCode())
        assertEquals(400, post("/api/v1/production/estimate", """{"pieceType":"ring","metalId":"platinum","neededBy":"14/02/2027"}""").statusCode())
    }

    @Test
    fun capacityEndpoint() {
        val response = get("/api/v1/production/capacity?from=2026-12-26&days=3")
        assertEquals(200, response.statusCode())
        val calendar = json(response)["calendar"] as JsonValue.Arr
        assertEquals(3, calendar.items.size)
        assertEquals(false, (calendar.items[0] as JsonValue.Obj).bool("workingDay"))
        assertEquals(400, get("/api/v1/production/capacity?days=many").statusCode())
        assertEquals(422, get("/api/v1/production/capacity?days=120").statusCode())
    }

    @Test
    fun unknownRoutesAndMethods() {
        assertEquals(404, get("/api/v1/unknown").statusCode())
        val put = client.send(
            HttpRequest.newBuilder(URI.create(base + "/healthz")).PUT(HttpRequest.BodyPublishers.noBody()).build(),
            HttpResponse.BodyHandlers.ofString(),
        )
        assertEquals(405, put.statusCode())
        val options = client.send(
            HttpRequest.newBuilder(URI.create(base + "/api/v1/sizing/chart")).method("OPTIONS", HttpRequest.BodyPublishers.noBody()).build(),
            HttpResponse.BodyHandlers.ofString(),
        )
        assertEquals(204, options.statusCode())
        assertEquals("*", options.headers().firstValue("Access-Control-Allow-Origin").get())
    }
}
