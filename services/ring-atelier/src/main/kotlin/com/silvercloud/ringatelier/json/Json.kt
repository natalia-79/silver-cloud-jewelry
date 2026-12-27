package com.silvercloud.ringatelier.json

/**
 * Minimal JSON reader/writer so the service stays dependency-free on the JVM.
 */
sealed class JsonValue {
    data class Obj(val fields: LinkedHashMap<String, JsonValue>) : JsonValue() {
        operator fun get(key: String): JsonValue? = fields[key]
        fun string(key: String): String? = (fields[key] as? Str)?.value
        fun number(key: String): Double? = (fields[key] as? Num)?.value
        fun bool(key: String): Boolean? = (fields[key] as? Bool)?.value
        fun has(key: String): Boolean = fields.containsKey(key) && fields[key] !is Null
    }

    data class Arr(val items: List<JsonValue>) : JsonValue()
    data class Str(val value: String) : JsonValue()
    data class Num(val value: Double) : JsonValue()
    data class Bool(val value: Boolean) : JsonValue()
    data object Null : JsonValue()
}

class JsonParseException(message: String) : IllegalArgumentException(message)

object Json {
    fun parse(text: String): JsonValue {
        val parser = Parser(text)
        val value = parser.parseValue()
        parser.skipWhitespace()
        if (!parser.atEnd()) throw JsonParseException("unexpected trailing content at position ${parser.position}")
        return value
    }

    fun obj(vararg pairs: Pair<String, Any?>): JsonValue.Obj {
        val map = LinkedHashMap<String, JsonValue>()
        for ((k, v) in pairs) map[k] = wrap(v)
        return JsonValue.Obj(map)
    }

    fun arr(items: Iterable<Any?>): JsonValue.Arr = JsonValue.Arr(items.map { wrap(it) })

    fun wrap(value: Any?): JsonValue = when (value) {
        null -> JsonValue.Null
        is JsonValue -> value
        is String -> JsonValue.Str(value)
        is Boolean -> JsonValue.Bool(value)
        is Int -> JsonValue.Num(value.toDouble())
        is Long -> JsonValue.Num(value.toDouble())
        is Double -> JsonValue.Num(value)
        is Float -> JsonValue.Num(value.toDouble())
        is Iterable<*> -> arr(value)
        is Map<*, *> -> {
            val map = LinkedHashMap<String, JsonValue>()
            for ((k, v) in value) map[k.toString()] = wrap(v)
            JsonValue.Obj(map)
        }
        else -> JsonValue.Str(value.toString())
    }

    fun stringify(value: JsonValue, indent: Int = 2): String {
        val sb = StringBuilder()
        write(sb, value, indent, 0)
        return sb.toString()
    }

    private fun write(sb: StringBuilder, value: JsonValue, indent: Int, depth: Int) {
        when (value) {
            is JsonValue.Null -> sb.append("null")
            is JsonValue.Bool -> sb.append(value.value)
            is JsonValue.Num -> sb.append(formatNumber(value.value))
            is JsonValue.Str -> writeString(sb, value.value)
            is JsonValue.Arr -> {
                if (value.items.isEmpty()) {
                    sb.append("[]")
                    return
                }
                sb.append('[')
                value.items.forEachIndexed { i, item ->
                    if (i > 0) sb.append(',')
                    newline(sb, indent, depth + 1)
                    write(sb, item, indent, depth + 1)
                }
                newline(sb, indent, depth)
                sb.append(']')
            }
            is JsonValue.Obj -> {
                if (value.fields.isEmpty()) {
                    sb.append("{}")
                    return
                }
                sb.append('{')
                value.fields.entries.forEachIndexed { i, (k, v) ->
                    if (i > 0) sb.append(',')
                    newline(sb, indent, depth + 1)
                    writeString(sb, k)
                    sb.append(if (indent > 0) ": " else ":")
                    write(sb, v, indent, depth + 1)
                }
                newline(sb, indent, depth)
                sb.append('}')
            }
        }
    }

    private fun newline(sb: StringBuilder, indent: Int, depth: Int) {
        if (indent <= 0) return
        sb.append('\n')
        repeat(indent * depth) { sb.append(' ') }
    }

    fun formatNumber(d: Double): String {
        if (d.isNaN() || d.isInfinite()) return "null"
        if (d == Math.floor(d) && Math.abs(d) < 1e15) return d.toLong().toString()
        return d.toString()
    }

    private fun writeString(sb: StringBuilder, s: String) {
        sb.append('"')
        for (c in s) {
            when (c) {
                '"' -> sb.append("\\\"")
                '\\' -> sb.append("\\\\")
                '\n' -> sb.append("\\n")
                '\r' -> sb.append("\\r")
                '\t' -> sb.append("\\t")
                else -> if (c.code < 0x20) sb.append(String.format("\\u%04x", c.code)) else sb.append(c)
            }
        }
        sb.append('"')
    }

    private class Parser(private val text: String) {
        var position = 0
            private set

        fun atEnd() = position >= text.length

        fun skipWhitespace() {
            while (position < text.length && text[position].isWhitespace()) position++
        }

        fun parseValue(): JsonValue {
            skipWhitespace()
            if (atEnd()) throw JsonParseException("unexpected end of JSON input")
            return when (val c = text[position]) {
                '{' -> parseObject()
                '[' -> parseArray()
                '"' -> JsonValue.Str(parseString())
                't' -> literal("true", JsonValue.Bool(true))
                'f' -> literal("false", JsonValue.Bool(false))
                'n' -> literal("null", JsonValue.Null)
                else -> if (c == '-' || c.isDigit()) parseNumber() else throw JsonParseException("unexpected character '$c' at position $position")
            }
        }

        private fun literal(word: String, value: JsonValue): JsonValue {
            if (!text.startsWith(word, position)) throw JsonParseException("invalid literal at position $position")
            position += word.length
            return value
        }

        private fun parseObject(): JsonValue.Obj {
            position++ // '{'
            val map = LinkedHashMap<String, JsonValue>()
            skipWhitespace()
            if (!atEnd() && text[position] == '}') {
                position++
                return JsonValue.Obj(map)
            }
            while (true) {
                skipWhitespace()
                if (atEnd() || text[position] != '"') throw JsonParseException("expected object key at position $position")
                val key = parseString()
                skipWhitespace()
                if (atEnd() || text[position] != ':') throw JsonParseException("expected ':' after key '$key'")
                position++
                map[key] = parseValue()
                skipWhitespace()
                if (atEnd()) throw JsonParseException("unterminated object")
                when (text[position]) {
                    ',' -> position++
                    '}' -> {
                        position++
                        return JsonValue.Obj(map)
                    }
                    else -> throw JsonParseException("expected ',' or '}' at position $position")
                }
            }
        }

        private fun parseArray(): JsonValue.Arr {
            position++ // '['
            val items = ArrayList<JsonValue>()
            skipWhitespace()
            if (!atEnd() && text[position] == ']') {
                position++
                return JsonValue.Arr(items)
            }
            while (true) {
                items.add(parseValue())
                skipWhitespace()
                if (atEnd()) throw JsonParseException("unterminated array")
                when (text[position]) {
                    ',' -> position++
                    ']' -> {
                        position++
                        return JsonValue.Arr(items)
                    }
                    else -> throw JsonParseException("expected ',' or ']' at position $position")
                }
            }
        }

        private fun parseString(): String {
            position++ // opening quote
            val sb = StringBuilder()
            while (true) {
                if (atEnd()) throw JsonParseException("unterminated string")
                val c = text[position++]
                when {
                    c == '"' -> return sb.toString()
                    c == '\\' -> {
                        if (atEnd()) throw JsonParseException("unterminated escape")
                        when (val e = text[position++]) {
                            '"' -> sb.append('"')
                            '\\' -> sb.append('\\')
                            '/' -> sb.append('/')
                            'b' -> sb.append('\b')
                            'f' -> sb.append('\u000C')
                            'n' -> sb.append('\n')
                            'r' -> sb.append('\r')
                            't' -> sb.append('\t')
                            'u' -> {
                                if (position + 4 > text.length) throw JsonParseException("truncated unicode escape")
                                val hex = text.substring(position, position + 4)
                                val code = hex.toIntOrNull(16) ?: throw JsonParseException("invalid unicode escape '$hex'")
                                sb.append(code.toChar())
                                position += 4
                            }
                            else -> throw JsonParseException("invalid escape '\\$e'")
                        }
                    }
                    c.code < 0x20 -> throw JsonParseException("unescaped control character in string")
                    else -> sb.append(c)
                }
            }
        }

        private fun parseNumber(): JsonValue.Num {
            val start = position
            if (text[position] == '-') position++
            while (position < text.length && (text[position].isDigit() || text[position] in ".eE+-")) position++
            val raw = text.substring(start, position)
            val value = raw.toDoubleOrNull() ?: throw JsonParseException("invalid number '$raw'")
            return JsonValue.Num(value)
        }
    }
}
