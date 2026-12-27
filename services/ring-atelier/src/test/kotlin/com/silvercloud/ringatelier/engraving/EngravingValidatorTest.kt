package com.silvercloud.ringatelier.engraving

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class EngravingValidatorTest {
    @Test
    fun acceptsClassicInscription() {
        val result = EngravingValidator.validate(
            EngravingRequest("Luna & Sol", "roman_serif", "platinum", 3.0, 6.5),
        )
        assertTrue(result.valid, result.errors.joinToString())
        assertEquals(10, result.characterCount)
        assertEquals("laser_engraved", result.technique)
        assertEquals(60, result.surchargeUsd)
        assertEquals(0.20, result.depthMm)
    }

    @Test
    fun collapsesWhitespaceAndCountsCharacters() {
        val result = EngravingValidator.validate(EngravingRequest("  For   E.  ", "modern_sans", "white", 3.0, 6.0))
        assertEquals("For E.", result.normalizedText)
        assertEquals(6, result.characterCount)
        assertTrue(result.warnings.any { it.contains("whitespace") })
    }

    @Test
    fun rejectsEmptyText() {
        val result = EngravingValidator.validate(EngravingRequest("   "))
        assertFalse(result.valid)
        assertTrue(result.errors.any { it.contains("empty") })
    }

    @Test
    fun celestialSymbolsOnlyInCelestialItalic() {
        val allowed = EngravingValidator.validate(EngravingRequest("Luna ✦ ☾", "celestial_italic", "platinum", 3.0, 7.0))
        assertTrue(allowed.valid, allowed.errors.joinToString())
        assertEquals(8, allowed.characterCount)

        val rejected = EngravingValidator.validate(EngravingRequest("Luna ✦", "roman_serif", "platinum", 3.0, 7.0))
        assertFalse(rejected.valid)
        assertTrue(rejected.errors.any { it.contains("celestial_italic") })
    }

    @Test
    fun rejectsUnsupportedCharacters() {
        val result = EngravingValidator.validate(EngravingRequest("Love <3> @home", "modern_sans"))
        assertFalse(result.valid)
        assertTrue(result.errors.any { it.contains("unsupported") })
    }

    @Test
    fun sterlingCannotBeHandEngraved() {
        val result = EngravingValidator.validate(EngravingRequest("Forever", "maison_script", "sterling", 3.0, 6.0))
        assertFalse(result.valid)
        assertTrue(result.errors.any { it.contains("too soft") })

        val gold = EngravingValidator.validate(EngravingRequest("Forever", "maison_script", "champagne", 3.0, 6.0))
        assertTrue(gold.valid, gold.errors.joinToString())
        assertEquals("hand_engraved", gold.technique)
        assertTrue(gold.surchargeUsd > 180)
    }

    @Test
    fun enforcesMinimumBandWidthPerFont() {
        val result = EngravingValidator.validate(EngravingRequest("E+L", "block_monogram", "platinum", 2.4, 6.0))
        assertFalse(result.valid)
        assertTrue(result.errors.any { it.contains("at least 3 mm") })
    }

    @Test
    fun monogramLimitedToThreeInitials() {
        val result = EngravingValidator.validate(EngravingRequest("ELNA", "block_monogram", "platinum", 4.0, 6.0))
        assertFalse(result.valid)
        assertTrue(result.errors.any { it.contains("3 initials") })
    }

    @Test
    fun characterCapacityDependsOnBandWidthAndSize() {
        // Wider bands carry taller lettering, so fewer characters fit along the shank.
        val narrow = EngravingValidator.validate(EngravingRequest("To the moon", "roman_serif", "platinum", 2.0, 5.0))
        val wide = EngravingValidator.validate(EngravingRequest("To the moon and back", "roman_serif", "platinum", 6.0, 5.0))
        assertTrue(narrow.valid, narrow.errors.joinToString())
        assertTrue(narrow.maxCharacters > wide.maxCharacters)
        assertFalse(wide.valid)
        assertTrue(wide.errors.any { it.contains("exceed") })

        val smallFinger = EngravingValidator.validate(EngravingRequest("To the moon", "roman_serif", "platinum", 3.0, 4.0))
        val largeFinger = EngravingValidator.validate(EngravingRequest("To the moon", "roman_serif", "platinum", 3.0, 11.0))
        assertTrue(largeFinger.maxCharacters > smallFinger.maxCharacters)
    }

    @Test
    fun absoluteLimitIsTwentyFourCharacters() {
        val result = EngravingValidator.validate(EngravingRequest("A".repeat(25), "modern_sans", "platinum", 8.0, 12.0))
        assertFalse(result.valid)
        assertTrue(result.errors.any { it.contains("24 characters") })
        assertTrue(result.maxCharacters <= 24)
    }

    @Test
    fun outsideBandRequiresWideBand() {
        val result = EngravingValidator.validate(EngravingRequest("SC", "modern_sans", "platinum", 3.0, 6.0, "outside_band"))
        assertFalse(result.valid)
        assertTrue(result.errors.any { it.contains("outside_band") })

        val ok = EngravingValidator.validate(EngravingRequest("SC", "modern_sans", "platinum", 4.5, 6.0, "outside-band"))
        assertTrue(ok.valid, ok.errors.joinToString())
        assertEquals("outside_band", ok.location)
    }

    @Test
    fun thinSterlingProducesWarning() {
        val result = EngravingValidator.validate(EngravingRequest("Luna", "modern_sans", "sterling", 2.0, 6.0))
        assertTrue(result.warnings.any { it.contains("sterling") })
    }

    @Test
    fun rejectsUnknownFontMetalAndBadDimensions() {
        assertFailsWith<EngravingException> { EngravingValidator.validate(EngravingRequest("A", "comic")) }
        assertFailsWith<EngravingException> { EngravingValidator.validate(EngravingRequest("A", "roman_serif", "titanium")) }
        assertFailsWith<EngravingException> { EngravingValidator.validate(EngravingRequest("A", "roman_serif", "platinum", 0.5)) }
        assertFailsWith<EngravingException> { EngravingValidator.validate(EngravingRequest("A", "roman_serif", "platinum", 3.0, 14.0)) }
        assertFailsWith<EngravingException> { EngravingValidator.validate(EngravingRequest("A", location = "clasp")) }
    }
}
