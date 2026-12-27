package com.silvercloud.ringatelier.engraving

import com.silvercloud.ringatelier.sizing.RingSizeChart
import kotlin.math.PI
import kotlin.math.floor
import kotlin.math.roundToInt

class EngravingException(message: String) : IllegalArgumentException(message)

enum class EngravingFont(
    val id: String,
    val displayName: String,
    /** Average advance width of a glyph as a multiple of the engraving height. */
    val widthFactor: Double,
    /** Minimum band width in mm needed for a legible engraving in this font. */
    val minBandWidthMm: Double,
    val allowsSymbols: Boolean,
    val handEngraved: Boolean,
) {
    MAISON_SCRIPT("maison_script", "Maison Script (hand-engraved copperplate)", 0.62, 2.5, false, true),
    ROMAN_SERIF("roman_serif", "Roman Serif (laser)", 0.72, 2.0, false, false),
    CELESTIAL_ITALIC("celestial_italic", "Celestial Italic (laser)", 0.66, 2.0, true, false),
    MODERN_SANS("modern_sans", "Modern Sans (laser)", 0.70, 1.8, false, false),
    BLOCK_MONOGRAM("block_monogram", "Block Monogram (hand-engraved)", 0.85, 3.0, false, true);

    companion object {
        fun parse(raw: String): EngravingFont {
            val key = raw.trim().lowercase().replace('-', '_').replace(' ', '_')
            return entries.firstOrNull { it.id == key }
                ?: throw EngravingException("unknown engraving font '$raw'; expected one of ${entries.joinToString { it.id }}")
        }
    }
}

data class MetalEngravingProfile(
    val metalId: String,
    val displayName: String,
    /** Multiplier on glyph width: softer metals need slightly wider, deeper strokes. */
    val strokeFactor: Double,
    val depthMm: Double,
    val allowsHandEngraving: Boolean,
    val surchargeUsd: Int,
)

data class EngravingRequest(
    val text: String,
    val font: String = "roman_serif",
    val metalId: String = "platinum",
    val bandWidthMm: Double = 3.0,
    val ringSizeUs: Double = 6.0,
    val location: String = "inside_band",
)

data class EngravingValidation(
    val valid: Boolean,
    val normalizedText: String,
    val characterCount: Int,
    val maxCharacters: Int,
    val font: EngravingFont,
    val metal: MetalEngravingProfile,
    val location: String,
    val engravingHeightMm: Double,
    val estimatedWidthMm: Double,
    val availableWidthMm: Double,
    val depthMm: Double,
    val technique: String,
    val benchMinutes: Int,
    val surchargeUsd: Int,
    val errors: List<String>,
    val warnings: List<String>,
)

object EngravingValidator {
    val metals: Map<String, MetalEngravingProfile> = listOf(
        MetalEngravingProfile("platinum", "950 Platinum", 1.00, 0.20, true, 0),
        MetalEngravingProfile("champagne", "18k Champagne Gold", 1.05, 0.25, true, 0),
        MetalEngravingProfile("white", "18k White Gold", 1.05, 0.25, true, 0),
        MetalEngravingProfile("sterling", "Brushed Sterling", 1.15, 0.30, false, 0),
    ).associateBy { it.metalId }

    val locations = setOf("inside_band", "outside_band")

    /** Hard ceiling matching the Custom Studio inscription field. */
    const val ABSOLUTE_MAX_CHARACTERS = 24

    private const val EDGE_MARGIN_MM = 0.6
    private val basePunctuation = setOf(' ', '.', ',', '\'', '-', '&', '+')
    private val celestialSymbols = setOf('★', '☆', '☾', '✦', '♡')

    fun validate(request: EngravingRequest): EngravingValidation {
        val font = EngravingFont.parse(request.font)
        val metal = metals[request.metalId.trim().lowercase()]
            ?: throw EngravingException("unknown metal '${request.metalId}'; expected one of ${metals.keys.joinToString()}")
        val location = request.location.trim().lowercase().replace('-', '_')
        if (location !in locations) throw EngravingException("unknown engraving location '${request.location}'; expected inside_band or outside_band")
        if (request.bandWidthMm < 1.2 || request.bandWidthMm > 14.0) {
            throw EngravingException("bandWidthMm ${request.bandWidthMm} is outside the supported range 1.2 to 14.0")
        }
        if (request.ringSizeUs < 3.0 || request.ringSizeUs > 13.0) {
            throw EngravingException("ringSizeUs ${request.ringSizeUs} is outside the made-to-order range 3 to 13")
        }

        val errors = mutableListOf<String>()
        val warnings = mutableListOf<String>()

        val text = normalize(request.text)
        val chars = text.codePoints().toArray().map { String(Character.toChars(it)) }
        val count = chars.size

        if (count == 0) errors += "engraving text must not be empty"
        if (text != request.text.trim() && request.text.contains(Regex("\\s{2,}"))) {
            warnings += "repeated whitespace was collapsed to single spaces"
        }

        val allowedSymbols = if (font.allowsSymbols) celestialSymbols else emptySet()
        val rejected = chars.filter { ch ->
            val c = ch[0]
            !(ch.length == 1 && (c in 'A'..'Z' || c in 'a'..'z' || c in '0'..'9' || c in basePunctuation || c in allowedSymbols))
        }.distinct()
        if (rejected.isNotEmpty()) {
            val hint = if (!font.allowsSymbols && rejected.any { it[0] in celestialSymbols }) {
                " (celestial symbols are only available in celestial_italic)"
            } else ""
            errors += "unsupported characters for ${font.id}: ${rejected.joinToString(" ")}$hint"
        }

        if (font == EngravingFont.BLOCK_MONOGRAM && count > 3) {
            errors += "block_monogram supports at most 3 initials"
        }
        if (font.handEngraved && !metal.allowsHandEngraving) {
            errors += "${metal.displayName} is too soft for hand engraving; choose a laser font (roman_serif, celestial_italic, modern_sans)"
        }
        if (request.bandWidthMm < font.minBandWidthMm) {
            errors += "${font.id} requires a band at least ${fmt(font.minBandWidthMm)} mm wide (received ${fmt(request.bandWidthMm)} mm)"
        }
        if (location == "outside_band" && request.bandWidthMm < 4.0) {
            errors += "outside_band engraving requires a band at least 4.0 mm wide"
        }

        val height = engravingHeight(request.bandWidthMm, location)
        val glyphWidth = height * font.widthFactor * metal.strokeFactor
        val available = availableWidth(request.ringSizeUs, location)
        val capacity = if (glyphWidth > 0) floor(available / glyphWidth).toInt() else 0
        val maxCharacters = maxOf(0, minOf(ABSOLUTE_MAX_CHARACTERS, capacity))
        val estimatedWidth = round2(count * glyphWidth)

        if (count > ABSOLUTE_MAX_CHARACTERS) {
            errors += "engraving is limited to $ABSOLUTE_MAX_CHARACTERS characters (received $count)"
        } else if (count > maxCharacters) {
            errors += "$count characters exceed the $maxCharacters that fit on a ${fmt(request.bandWidthMm)} mm band in ${font.id} at US size ${RingSizeChart.fmt(request.ringSizeUs)}"
        } else if (count > 0 && maxCharacters - count <= 2) {
            warnings += "engraving uses nearly all available space; consider a narrower font"
        }
        if (metal.metalId == "sterling" && request.bandWidthMm < 2.5) {
            warnings += "thin sterling bands can distort during engraving; 2.5 mm or wider is recommended"
        }

        val technique = if (font.handEngraved) "hand_engraved" else "laser_engraved"
        val minutes = if (font.handEngraved) 25 + 6 * count else 8 + 2 * count
        val surcharge = when {
            count == 0 -> 0
            font.handEngraved -> 180 + 12 * count
            else -> 60
        }

        return EngravingValidation(
            valid = errors.isEmpty(),
            normalizedText = text,
            characterCount = count,
            maxCharacters = maxCharacters,
            font = font,
            metal = metal,
            location = location,
            engravingHeightMm = round2(height),
            estimatedWidthMm = estimatedWidth,
            availableWidthMm = round2(available),
            depthMm = metal.depthMm,
            technique = technique,
            benchMinutes = minutes,
            surchargeUsd = surcharge,
            errors = errors,
            warnings = warnings,
        )
    }

    fun normalize(text: String): String = text.trim().replace(Regex("\\s+"), " ")

    /** Engraving height scales with band width, leaving a polished margin on each edge. */
    fun engravingHeight(bandWidthMm: Double, location: String): Double {
        val usable = bandWidthMm - 2 * EDGE_MARGIN_MM
        val cap = if (location == "outside_band") 3.0 else 2.2
        return maxOf(0.6, minOf(usable * 0.8, cap))
    }

    /**
     * Inside-band inscriptions follow the inner circumference and may span up to 40% of it;
     * outside-band inscriptions sit on the outer surface across up to 30% of the circumference.
     */
    fun availableWidth(ringSizeUs: Double, location: String): Double {
        val innerCircumference = RingSizeChart.diameterForUs(ringSizeUs) * PI
        return if (location == "outside_band") (innerCircumference + 2 * PI * 1.8) * 0.30 else innerCircumference * 0.40
    }

    private fun fmt(d: Double) = RingSizeChart.fmt(d)
    private fun round2(d: Double) = (d * 100).roundToInt() / 100.0
}
