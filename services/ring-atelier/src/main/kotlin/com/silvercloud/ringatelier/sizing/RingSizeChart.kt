package com.silvercloud.ringatelier.sizing

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.roundToInt

enum class SizeSystem(val code: String, val label: String) {
    US("US", "United States & Canada (numeric)"),
    UK("UK", "United Kingdom & Australia (alphabetic)"),
    EU("EU", "Europe / ISO 8653 (inner circumference in mm)"),
    JP("JP", "Japan (numeric)");

    companion object {
        fun parse(raw: String): SizeSystem {
            val key = raw.trim().uppercase()
            return entries.firstOrNull { it.code == key }
                ?: when (key) {
                    "USA", "CA", "CANADA" -> US
                    "GB", "AU", "UK/AU" -> UK
                    "ISO", "ISO8653", "EU/ISO" -> EU
                    "JAPAN", "JA" -> JP
                    else -> throw SizingException("unknown sizing system '$raw'; expected one of US, UK, EU, JP")
                }
        }
    }
}

class SizingException(message: String) : IllegalArgumentException(message)

/** One row of the Silver Cloud master ring-size chart. */
data class SizeRow(
    val us: Double,
    val uk: String,
    val eu: Double,
    val jp: Int,
    val diameterMm: Double,
    val circumferenceMm: Double,
)

data class ConversionResult(
    val inputSystem: SizeSystem,
    val inputSize: String,
    val row: SizeRow,
    val exactMatch: Boolean,
    val note: String?,
)

object RingSizeChart {
    /**
     * Master chart in quarter-size US steps. UK letters follow the British alphabetic scale
     * (A = 37.5 mm inner circumference, advancing 1.25 mm per letter, with half sizes),
     * EU follows ISO 8653 (inner circumference rounded to the nearest mm), and JP sizes
     * advance by roughly one unit per third of a millimetre of diameter.
     */
    val rows: List<SizeRow> = listOf(
        row(3.0, "F", 44.0, 4),
        row(3.25, "F 1/2", 45.0, 5),
        row(3.5, "G", 45.5, 5),
        row(3.75, "G 1/2", 46.0, 6),
        row(4.0, "H", 47.0, 7),
        row(4.25, "H 1/2", 47.5, 7),
        row(4.5, "I", 48.0, 8),
        row(4.75, "J", 48.8, 9),
        row(5.0, "J 1/2", 49.3, 9),
        row(5.25, "K", 50.0, 10),
        row(5.5, "K 1/2", 50.6, 10),
        row(5.75, "L", 51.2, 11),
        row(6.0, "L 1/2", 51.9, 12),
        row(6.25, "M", 52.5, 12),
        row(6.5, "M 1/2", 53.1, 13),
        row(6.75, "N", 53.8, 13),
        row(7.0, "N 1/2", 54.4, 14),
        row(7.25, "O", 55.1, 14),
        row(7.5, "O 1/2", 55.7, 15),
        row(7.75, "P", 56.3, 16),
        row(8.0, "P 1/2", 57.0, 16),
        row(8.25, "Q", 57.6, 17),
        row(8.5, "Q 1/2", 58.3, 17),
        row(8.75, "R", 58.9, 18),
        row(9.0, "R 1/2", 59.5, 18),
        row(9.25, "S", 60.2, 19),
        row(9.5, "S 1/2", 60.8, 19),
        row(9.75, "T", 61.4, 20),
        row(10.0, "T 1/2", 62.1, 20),
        row(10.25, "U", 62.7, 21),
        row(10.5, "U 1/2", 63.4, 22),
        row(10.75, "V", 64.0, 22),
        row(11.0, "V 1/2", 64.6, 23),
        row(11.25, "W", 65.3, 23),
        row(11.5, "W 1/2", 65.9, 24),
        row(11.75, "X", 66.6, 25),
        row(12.0, "X 1/2", 67.2, 25),
        row(12.25, "Y", 67.8, 26),
        row(12.5, "Z", 68.5, 26),
        row(12.75, "Z 1/2", 69.1, 27),
        row(13.0, "Z+1", 69.7, 27),
    )

    private fun row(us: Double, uk: String, eu: Double, jp: Int): SizeRow {
        val diameter = diameterForUs(us)
        return SizeRow(us, uk, eu, jp, round2(diameter), round2(diameter * PI))
    }

    /** Standard US/Canada sizing: inner diameter grows by 0.8128 mm (0.032 in) per full size from 11.63 mm at size 0. */
    fun diameterForUs(us: Double): Double = 11.63 + 0.8128 * us

    fun normalizeUk(raw: String): String {
        var s = raw.trim().uppercase().replace("½", " 1/2").replace("-", " ")
        s = s.replace(Regex("\\s+"), " ").trim()
        s = s.replace(Regex("^([A-Z])1/2$"), "$1 1/2")
        s = s.replace(Regex("^([A-Z])\\+$"), "$1+1")
        return s
    }

    fun convert(system: SizeSystem, size: String): ConversionResult {
        val raw = size.trim()
        if (raw.isEmpty()) throw SizingException("size must not be empty")
        return when (system) {
            SizeSystem.US -> {
                val us = raw.toDoubleOrNull() ?: throw SizingException("US size '$raw' must be numeric, e.g. 6.5")
                if (us < 3.0 || us > 13.0) throw SizingException("US size $raw is outside the made-to-order range 3 to 13")
                val nearest = rows.minBy { abs(it.us - us) }
                val exact = abs(nearest.us - us) < 1e-9
                if (!exact && abs(nearest.us - us) > 0.125 + 1e-9) {
                    throw SizingException("US size $raw is not a quarter-size step")
                }
                ConversionResult(system, raw, nearest, exact, if (exact) null else "Rounded to the nearest quarter size US ${fmt(nearest.us)}")
            }
            SizeSystem.UK -> {
                val key = normalizeUk(raw)
                val match = rows.firstOrNull { it.uk == key }
                    ?: throw SizingException("UK size '$raw' is not on the chart (supported: F to Z+1, including half sizes)")
                ConversionResult(system, raw, match, true, null)
            }
            SizeSystem.EU -> {
                val eu = raw.toDoubleOrNull() ?: throw SizingException("EU size '$raw' must be numeric (inner circumference in mm)")
                if (eu < 43.0 || eu > 70.5) throw SizingException("EU size $raw is outside the made-to-order range 44 to 70")
                val nearest = rows.minBy { abs(it.eu - eu) }
                val exact = abs(nearest.eu - eu) < 0.05
                ConversionResult(system, raw, nearest, exact, if (exact) null else "Nearest ISO 8653 chart size EU ${fmt(nearest.eu)} (US ${fmt(nearest.us)})")
            }
            SizeSystem.JP -> {
                val jp = raw.toDoubleOrNull() ?: throw SizingException("JP size '$raw' must be numeric")
                if (jp != Math.floor(jp)) throw SizingException("JP sizes are whole numbers")
                val candidates = rows.filter { it.jp == jp.toInt() }
                if (candidates.isEmpty()) throw SizingException("JP size $raw is outside the made-to-order range 4 to 27")
                // Several quarter sizes share a JP number; pick the middle of the shared band.
                val match = candidates[candidates.size / 2]
                ConversionResult(
                    system, raw, match, candidates.size == 1,
                    if (candidates.size == 1) null else "JP $raw spans US ${fmt(candidates.first().us)} to ${fmt(candidates.last().us)}; showing the middle size",
                )
            }
        }
    }

    /** Suggest a size from a measured inner diameter in millimetres (e.g. from a ring sizer gauge). */
    fun fromDiameter(diameterMm: Double): SizeRow {
        if (diameterMm < 13.5 || diameterMm > 22.8) {
            throw SizingException("inner diameter $diameterMm mm is outside the made-to-order range 13.5 to 22.8 mm")
        }
        return rows.minBy { abs(it.diameterMm - diameterMm) }
    }

    /** Suggest a size from a measured finger circumference in millimetres. */
    fun fromCircumference(circumferenceMm: Double): SizeRow = fromDiameter(circumferenceMm / PI).let {
        rows.minBy { r -> abs(r.circumferenceMm - circumferenceMm) }
    }

    /**
     * Comfort-fit bands sit closer to the finger, so wide comfort-fit bands are usually ordered a
     * quarter to half size larger. Returns the recommended production size.
     */
    fun comfortFitAdjustment(row: SizeRow, bandWidthMm: Double, comfortFit: Boolean): Pair<SizeRow, String?> {
        if (!comfortFit) return row to null
        val steps = when {
            bandWidthMm >= 6.0 -> 2
            bandWidthMm >= 4.0 -> 1
            else -> 0
        }
        if (steps == 0) return row to null
        val idx = rows.indexOf(row)
        val adjusted = rows[minOf(idx + steps, rows.lastIndex)]
        val fraction = if (steps == 2) "half" else "quarter"
        return adjusted to "Comfort-fit band ${fmt(bandWidthMm)} mm wide: order a $fraction size up (US ${fmt(adjusted.us)})"
    }

    fun fmt(d: Double): String {
        val rounded = (d * 100).roundToInt() / 100.0
        return if (rounded == Math.floor(rounded)) rounded.toInt().toString() else rounded.toString()
    }

    private fun round2(d: Double) = (d * 100).roundToInt() / 100.0
}
