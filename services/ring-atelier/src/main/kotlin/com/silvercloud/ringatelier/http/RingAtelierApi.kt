package com.silvercloud.ringatelier.http

import com.silvercloud.ringatelier.engraving.EngravingException
import com.silvercloud.ringatelier.engraving.EngravingFont
import com.silvercloud.ringatelier.engraving.EngravingRequest
import com.silvercloud.ringatelier.engraving.EngravingValidation
import com.silvercloud.ringatelier.engraving.EngravingValidator
import com.silvercloud.ringatelier.json.Json
import com.silvercloud.ringatelier.json.JsonParseException
import com.silvercloud.ringatelier.json.JsonValue
import com.silvercloud.ringatelier.production.CommissionSpec
import com.silvercloud.ringatelier.production.Priority
import com.silvercloud.ringatelier.production.ProductionException
import com.silvercloud.ringatelier.production.ProductionPlan
import com.silvercloud.ringatelier.production.ProductionScheduler
import com.silvercloud.ringatelier.production.ScheduledCommission
import com.silvercloud.ringatelier.sizing.ConversionResult
import com.silvercloud.ringatelier.sizing.RingSizeChart
import com.silvercloud.ringatelier.sizing.SizeRow
import com.silvercloud.ringatelier.sizing.SizeSystem
import com.silvercloud.ringatelier.sizing.SizingException
import com.sun.net.httpserver.HttpExchange
import com.sun.net.httpserver.HttpServer
import java.net.InetSocketAddress
import java.net.URLDecoder
import java.nio.charset.StandardCharsets
import java.time.Clock
import java.time.LocalDate
import java.time.format.DateTimeParseException
import java.util.concurrent.Executors

class BadRequest(message: String) : IllegalArgumentException(message)

data class Response(val status: Int, val body: JsonValue)

class RingAtelierApi(
    val scheduler: ProductionScheduler,
    private val clock: Clock = Clock.systemUTC(),
) {
    companion object {
        const val MAX_BODY_BYTES = 65_536
        const val SERVICE = "silver-cloud-ring-atelier"
        const val VERSION = "1.0.0"
    }

    fun start(host: String, port: Int): HttpServer {
        val server = HttpServer.create(InetSocketAddress(host, port), 0)
        server.createContext("/") { exchange -> handle(exchange) }
        server.executor = Executors.newFixedThreadPool(8)
        server.start()
        return server
    }

    private fun handle(exchange: HttpExchange) {
        try {
            val method = exchange.requestMethod.uppercase()
            val path = exchange.requestURI.path.trimEnd('/').ifEmpty { "/" }
            val query = parseQuery(exchange.requestURI.rawQuery)
            val response = if (method == "OPTIONS") {
                Response(204, JsonValue.Null)
            } else {
                route(method, path, query) { readBody(exchange) }
            }
            send(exchange, response)
        } catch (e: Exception) {
            send(exchange, Response(500, Json.obj("error" to "internal_error", "message" to (e.message ?: "unexpected error"))))
        } finally {
            exchange.close()
        }
    }

    private fun readBody(exchange: HttpExchange): String {
        val bytes = exchange.requestBody.readNBytes(MAX_BODY_BYTES + 1)
        if (bytes.size > MAX_BODY_BYTES) throw BadRequest("request body exceeds $MAX_BODY_BYTES bytes")
        return String(bytes, StandardCharsets.UTF_8)
    }

    fun route(method: String, path: String, query: Map<String, String>, body: () -> String): Response {
        return try {
            dispatch(method, path, query, body)
        } catch (e: BadRequest) {
            error(400, "bad_request", e.message)
        } catch (e: JsonParseException) {
            error(400, "invalid_json", e.message)
        } catch (e: SizingException) {
            error(422, "sizing_error", e.message)
        } catch (e: EngravingException) {
            error(422, "engraving_error", e.message)
        } catch (e: ProductionException) {
            error(422, "production_error", e.message)
        }
    }

    private fun dispatch(method: String, path: String, query: Map<String, String>, body: () -> String): Response {
        val segments = path.split('/').filter { it.isNotEmpty() }
        when {
            path == "/healthz" || path == "/health" -> {
                if (method != "GET") return methodNotAllowed("GET")
                return Response(
                    200,
                    Json.obj(
                        "status" to "ok",
                        "service" to SERVICE,
                        "version" to VERSION,
                        "runtime" to "Kotlin ${KotlinVersion.CURRENT} on JVM ${System.getProperty("java.version")}",
                        "ringSizes" to RingSizeChart.rows.size,
                        "engravingFonts" to EngravingFont.entries.size,
                        "scheduledCommissions" to scheduler.bookedCount(),
                    ),
                )
            }
            path == "/api/v1/sizing/chart" -> {
                if (method != "GET") return methodNotAllowed("GET")
                return Response(
                    200,
                    Json.obj(
                        "systems" to SizeSystem.entries.map { Json.obj("code" to it.code, "label" to it.label) },
                        "sizes" to RingSizeChart.rows.map { sizeRow(it) },
                    ),
                )
            }
            path == "/api/v1/sizing/convert" -> {
                return when (method) {
                    "GET" -> {
                        val system = query["system"] ?: throw BadRequest("query parameter 'system' is required")
                        val size = query["size"] ?: throw BadRequest("query parameter 'size' is required")
                        conversionResponse(system, size, query["bandWidthMm"]?.let { parseDouble(it, "bandWidthMm") }, query["comfortFit"]?.toBooleanStrictOrNull() ?: false)
                    }
                    "POST" -> {
                        val obj = jsonObject(body())
                        val system = obj.string("system") ?: throw BadRequest("field 'system' is required")
                        val size = sizeField(obj) ?: throw BadRequest("field 'size' is required")
                        conversionResponse(system, size, obj.number("bandWidthMm"), obj.bool("comfortFit") ?: false)
                    }
                    else -> methodNotAllowed("GET, POST")
                }
            }
            path == "/api/v1/sizing/measure" -> {
                if (method != "POST") return methodNotAllowed("POST")
                val obj = jsonObject(body())
                val diameter = obj.number("diameterMm")
                val circumference = obj.number("circumferenceMm")
                val row = when {
                    diameter != null -> RingSizeChart.fromDiameter(diameter)
                    circumference != null -> RingSizeChart.fromCircumference(circumference)
                    else -> throw BadRequest("provide 'diameterMm' or 'circumferenceMm'")
                }
                val (recommended, note) = RingSizeChart.comfortFitAdjustment(row, obj.number("bandWidthMm") ?: 2.0, obj.bool("comfortFit") ?: false)
                return Response(
                    200,
                    Json.obj(
                        "measured" to Json.obj("diameterMm" to diameter, "circumferenceMm" to circumference),
                        "matched" to sizeRow(row),
                        "recommended" to sizeRow(recommended),
                        "note" to note,
                    ),
                )
            }
            path == "/api/v1/engraving/fonts" -> {
                if (method != "GET") return methodNotAllowed("GET")
                return Response(
                    200,
                    Json.obj(
                        "fonts" to EngravingFont.entries.map {
                            Json.obj(
                                "id" to it.id,
                                "name" to it.displayName,
                                "technique" to if (it.handEngraved) "hand_engraved" else "laser_engraved",
                                "minBandWidthMm" to it.minBandWidthMm,
                                "allowsCelestialSymbols" to it.allowsSymbols,
                            )
                        },
                        "metals" to EngravingValidator.metals.values.map {
                            Json.obj(
                                "id" to it.metalId,
                                "name" to it.displayName,
                                "depthMm" to it.depthMm,
                                "allowsHandEngraving" to it.allowsHandEngraving,
                            )
                        },
                        "locations" to EngravingValidator.locations.toList(),
                        "absoluteMaxCharacters" to EngravingValidator.ABSOLUTE_MAX_CHARACTERS,
                    ),
                )
            }
            path == "/api/v1/engraving/validate" -> {
                if (method != "POST") return methodNotAllowed("POST")
                val obj = jsonObject(body())
                val result = EngravingValidator.validate(engravingRequest(obj))
                return Response(200, engravingJson(result))
            }
            path == "/api/v1/production/estimate" -> {
                if (method != "POST") return methodNotAllowed("POST")
                val obj = jsonObject(body())
                val (spec, asOf) = commissionSpec(obj)
                return Response(200, planJson(scheduler.estimate(spec, asOf)))
            }
            path == "/api/v1/production/commissions" && method == "GET" -> {
                val status = query["priority"]
                val items = scheduler.list().filter { status == null || it.plan.spec.priority.id == status.lowercase() }
                return Response(200, Json.obj("count" to items.size, "commissions" to items.map { commissionJson(it) }))
            }
            path == "/api/v1/production/commissions" && method == "POST" -> {
                val obj = jsonObject(body())
                val (spec, asOf) = commissionSpec(obj)
                val booked = scheduler.book(spec, asOf)
                return Response(201, commissionJson(booked))
            }
            path == "/api/v1/production/commissions" -> return methodNotAllowed("GET, POST")
            segments.size == 5 && segments.take(4) == listOf("api", "v1", "production", "commissions") -> {
                if (method != "GET") return methodNotAllowed("GET")
                val found = scheduler.find(segments[4])
                    ?: return error(404, "not_found", "commission '${segments[4]}' was not found")
                return Response(200, commissionJson(found))
            }
            path == "/api/v1/production/capacity" -> {
                if (method != "GET") return methodNotAllowed("GET")
                val from = query["from"]?.let { parseDate(it, "from") } ?: today()
                val days = query["days"]?.let { it.toIntOrNull() ?: throw BadRequest("days must be an integer") } ?: 14
                val calendar = scheduler.capacity(from, days)
                return Response(
                    200,
                    Json.obj(
                        "from" to from.toString(),
                        "days" to days,
                        "hoursPerBench" to ProductionScheduler.HOURS_PER_BENCH,
                        "reservedPriorityShare" to ProductionScheduler.RESERVED_PRIORITY_SHARE,
                        "calendar" to calendar.map { day ->
                            Json.obj(
                                "date" to day.date.toString(),
                                "workingDay" to day.workingDay,
                                "stages" to day.stages.map {
                                    Json.obj(
                                        "stage" to it.stage.id,
                                        "capacityHours" to it.capacityHours,
                                        "bookedStandardHours" to it.bookedStandardHours,
                                        "bookedPriorityHours" to it.bookedPriorityHours,
                                        "standardAvailableHours" to it.standardAvailableHours,
                                        "priorityAvailableHours" to it.priorityAvailableHours,
                                    )
                                },
                            )
                        },
                    ),
                )
            }
        }
        return error(404, "not_found", "no route for $method $path")
    }

    private fun conversionResponse(system: String, size: String, bandWidthMm: Double?, comfortFit: Boolean): Response {
        val result = RingSizeChart.convert(SizeSystem.parse(system), size)
        val fields = LinkedHashMap<String, Any?>()
        fields["conversion"] = conversionJson(result)
        if (comfortFit) {
            val (recommended, note) = RingSizeChart.comfortFitAdjustment(result.row, bandWidthMm ?: 2.0, true)
            fields["comfortFit"] = Json.obj("recommended" to sizeRow(recommended), "note" to note)
        }
        return Response(200, Json.wrap(fields))
    }

    private fun sizeField(obj: JsonValue.Obj): String? = when (val v = obj["size"]) {
        is JsonValue.Str -> v.value
        is JsonValue.Num -> Json.formatNumber(v.value)
        else -> null
    }

    private fun engravingRequest(obj: JsonValue.Obj) = EngravingRequest(
        text = obj.string("text") ?: throw BadRequest("field 'text' is required"),
        font = obj.string("font") ?: "roman_serif",
        metalId = obj.string("metalId") ?: obj.string("metal_id") ?: "platinum",
        bandWidthMm = obj.number("bandWidthMm") ?: 3.0,
        ringSizeUs = obj.number("ringSizeUs") ?: 6.0,
        location = obj.string("location") ?: "inside_band",
    )

    private fun commissionSpec(obj: JsonValue.Obj): Pair<CommissionSpec, LocalDate> {
        val pieceType = obj.string("pieceType") ?: throw BadRequest("field 'pieceType' is required")
        val metalId = (obj.string("metalId") ?: throw BadRequest("field 'metalId' is required")).lowercase()
        val engravingText = obj.string("engraving")
        var characters = obj.number("engravingCharacters")?.toInt() ?: 0
        var hand = obj.bool("handEngraved") ?: false
        if (!engravingText.isNullOrBlank()) {
            val validation = EngravingValidator.validate(
                EngravingRequest(
                    text = engravingText,
                    font = obj.string("engravingFont") ?: "roman_serif",
                    metalId = metalId,
                    bandWidthMm = obj.number("bandWidthMm") ?: 3.0,
                    ringSizeUs = obj.number("ringSizeUs") ?: 6.0,
                ),
            )
            if (!validation.valid) {
                throw ProductionException("engraving rejected: ${validation.errors.joinToString("; ")}")
            }
            characters = validation.characterCount
            hand = validation.font.handEngraved
        }
        val spec = CommissionSpec(
            clientRef = obj.string("clientRef"),
            pieceId = obj.string("pieceId"),
            pieceType = pieceType.lowercase(),
            metalId = metalId,
            hasGemstone = obj.bool("hasGemstone") ?: true,
            pave = obj.bool("pave") ?: false,
            engravingCharacters = characters,
            handEngraved = hand,
            priority = Priority.parse(obj.string("priority") ?: "standard"),
            requestedStart = obj.string("requestedStart")?.let { parseDate(it, "requestedStart") },
            neededBy = obj.string("neededBy")?.let { parseDate(it, "neededBy") },
        )
        val asOf = obj.string("asOf")?.let { parseDate(it, "asOf") } ?: today()
        return spec to asOf
    }

    private fun today(): LocalDate = LocalDate.now(clock)

    private fun parseDate(raw: String, field: String): LocalDate = try {
        LocalDate.parse(raw.trim())
    } catch (e: DateTimeParseException) {
        throw BadRequest("field '$field' must be an ISO date (YYYY-MM-DD)")
    }

    private fun parseDouble(raw: String, field: String): Double =
        raw.toDoubleOrNull() ?: throw BadRequest("parameter '$field' must be numeric")

    private fun jsonObject(body: String): JsonValue.Obj {
        if (body.isBlank()) throw BadRequest("request body must be a JSON object")
        return Json.parse(body) as? JsonValue.Obj ?: throw BadRequest("request body must be a JSON object")
    }

    private fun methodNotAllowed(allowed: String) =
        Response(405, Json.obj("error" to "method_not_allowed", "message" to "allowed methods: $allowed"))

    private fun error(status: Int, code: String, message: String?) =
        Response(status, Json.obj("error" to code, "message" to (message ?: code)))

    private fun send(exchange: HttpExchange, response: Response) {
        val bytes = if (response.status == 204) ByteArray(0) else (Json.stringify(response.body) + "\n").toByteArray(StandardCharsets.UTF_8)
        val headers = exchange.responseHeaders
        headers.set("Content-Type", "application/json; charset=utf-8")
        headers.set("Access-Control-Allow-Origin", "*")
        headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        headers.set("Access-Control-Allow-Headers", "Content-Type")
        headers.set("X-Content-Type-Options", "nosniff")
        if (response.status == 204) {
            exchange.sendResponseHeaders(204, -1)
        } else {
            exchange.sendResponseHeaders(response.status, bytes.size.toLong())
            exchange.responseBody.use { it.write(bytes) }
        }
    }

    private fun parseQuery(raw: String?): Map<String, String> {
        if (raw.isNullOrEmpty()) return emptyMap()
        return raw.split('&').filter { it.isNotEmpty() }.associate {
            val idx = it.indexOf('=')
            if (idx < 0) decode(it) to "" else decode(it.substring(0, idx)) to decode(it.substring(idx + 1))
        }
    }

    private fun decode(s: String) = URLDecoder.decode(s, StandardCharsets.UTF_8)
}

fun sizeRow(row: SizeRow): JsonValue = Json.obj(
    "us" to RingSizeChart.fmt(row.us),
    "uk" to row.uk,
    "eu" to row.eu,
    "jp" to row.jp,
    "diameterMm" to row.diameterMm,
    "circumferenceMm" to row.circumferenceMm,
)

fun conversionJson(result: ConversionResult): JsonValue = Json.obj(
    "input" to Json.obj("system" to result.inputSystem.code, "size" to result.inputSize),
    "equivalents" to sizeRow(result.row),
    "exactMatch" to result.exactMatch,
    "note" to result.note,
)

fun engravingJson(v: EngravingValidation): JsonValue = Json.obj(
    "valid" to v.valid,
    "normalizedText" to v.normalizedText,
    "characterCount" to v.characterCount,
    "maxCharacters" to v.maxCharacters,
    "font" to v.font.id,
    "metalId" to v.metal.metalId,
    "location" to v.location,
    "technique" to v.technique,
    "engravingHeightMm" to v.engravingHeightMm,
    "estimatedWidthMm" to v.estimatedWidthMm,
    "availableWidthMm" to v.availableWidthMm,
    "depthMm" to v.depthMm,
    "benchMinutes" to v.benchMinutes,
    "surchargeUsd" to v.surchargeUsd,
    "errors" to v.errors,
    "warnings" to v.warnings,
)

fun planJson(plan: ProductionPlan): JsonValue = Json.obj(
    "reference" to plan.reference,
    "clientRef" to plan.spec.clientRef,
    "pieceId" to plan.spec.pieceId,
    "pieceType" to plan.spec.pieceType,
    "metalId" to plan.spec.metalId,
    "priority" to plan.spec.priority.id,
    "startDate" to plan.startDate.toString(),
    "completionDate" to plan.completionDate.toString(),
    "dispatchDate" to plan.dispatchDate.toString(),
    "businessDays" to plan.businessDays,
    "leadTimeWeeks" to plan.leadTimeWeeks,
    "totalBenchHours" to plan.totalBenchHours,
    "neededBy" to plan.spec.neededBy?.toString(),
    "meetsNeededBy" to plan.meetsNeededBy,
    "stages" to plan.stages.map { s ->
        Json.obj(
            "stage" to s.stage.id,
            "label" to s.stage.label,
            "hours" to s.hours,
            "startDate" to s.startDate.toString(),
            "endDate" to s.endDate.toString(),
        )
    },
    "notes" to plan.notes,
)

fun commissionJson(c: ScheduledCommission): JsonValue {
    val base = planJson(c.plan) as JsonValue.Obj
    val fields = LinkedHashMap<String, JsonValue>()
    fields["reference"] = JsonValue.Str(c.reference)
    fields.putAll(base.fields.filterKeys { it != "reference" })
    fields["status"] = JsonValue.Str(c.status)
    fields["bookedAt"] = JsonValue.Str(c.bookedAt.toString())
    return JsonValue.Obj(fields)
}
