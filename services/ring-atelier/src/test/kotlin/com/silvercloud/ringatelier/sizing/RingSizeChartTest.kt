package com.silvercloud.ringatelier.sizing

import kotlin.math.abs
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class RingSizeChartTest {
    @Test
    fun chartCoversQuarterSizesFromThreeToThirteen() {
        assertEquals(41, RingSizeChart.rows.size)
        assertEquals(3.0, RingSizeChart.rows.first().us)
        assertEquals(13.0, RingSizeChart.rows.last().us)
        RingSizeChart.rows.zipWithNext().forEach { (a, b) ->
            assertEquals(0.25, b.us - a.us, 1e-9)
            assertTrue(b.circumferenceMm > a.circumferenceMm)
        }
    }

    @Test
    fun usSevenMapsToUkNHalfEuAndJp() {
        val result = RingSizeChart.convert(SizeSystem.US, "7")
        assertEquals("N 1/2", result.row.uk)
        assertEquals(54.4, result.row.eu)
        assertEquals(14, result.row.jp)
        assertTrue(result.exactMatch)
        assertTrue(abs(result.row.diameterMm - 17.32) < 0.01)
    }

    @Test
    fun ukInputIsNormalised() {
        for (variant in listOf("n 1/2", "N1/2", "N½", " n  1/2 ")) {
            assertEquals(7.0, RingSizeChart.convert(SizeSystem.UK, variant).row.us, "variant $variant")
        }
        assertEquals(13.0, RingSizeChart.convert(SizeSystem.UK, "Z+1").row.us)
        assertEquals(6.5, RingSizeChart.convert(SizeSystem.UK, "m 1/2").row.us)
    }

    @Test
    fun euInputSnapsToNearestChartSize() {
        val exact = RingSizeChart.convert(SizeSystem.EU, "51.9")
        assertEquals(6.0, exact.row.us)
        assertTrue(exact.exactMatch)

        val near = RingSizeChart.convert(SizeSystem.EU, "52")
        assertEquals(6.0, near.row.us)
        assertFalse(near.exactMatch)
        assertTrue(near.note!!.contains("Nearest"))
    }

    @Test
    fun jpInputReportsSharedBand() {
        val result = RingSizeChart.convert(SizeSystem.JP, "13")
        assertEquals(13, result.row.jp)
        assertFalse(result.exactMatch)
        assertTrue(result.note!!.contains("spans"))
    }

    @Test
    fun usNonQuarterSizeRoundsToNearestQuarter() {
        val result = RingSizeChart.convert(SizeSystem.US, "6.6")
        assertEquals(6.5, result.row.us)
        assertFalse(result.exactMatch)
    }

    @Test
    fun rejectsOutOfRangeAndUnknownSizes() {
        assertFailsWith<SizingException> { RingSizeChart.convert(SizeSystem.US, "2.5") }
        assertFailsWith<SizingException> { RingSizeChart.convert(SizeSystem.US, "13.5") }
        assertFailsWith<SizingException> { RingSizeChart.convert(SizeSystem.US, "six") }
        assertFailsWith<SizingException> { RingSizeChart.convert(SizeSystem.UK, "AA") }
        assertFailsWith<SizingException> { RingSizeChart.convert(SizeSystem.JP, "13.5") }
        assertFailsWith<SizingException> { RingSizeChart.convert(SizeSystem.JP, "30") }
        assertFailsWith<SizingException> { RingSizeChart.convert(SizeSystem.EU, "80") }
        assertFailsWith<SizingException> { RingSizeChart.convert(SizeSystem.US, "") }
        assertFailsWith<SizingException> { SizeSystem.parse("FR") }
    }

    @Test
    fun systemAliasesAreAccepted() {
        assertEquals(SizeSystem.US, SizeSystem.parse("usa"))
        assertEquals(SizeSystem.UK, SizeSystem.parse("au"))
        assertEquals(SizeSystem.EU, SizeSystem.parse("ISO 8653".replace(" ", "")))
        assertEquals(SizeSystem.JP, SizeSystem.parse("Japan"))
    }

    @Test
    fun measurementLookupFindsClosestSize() {
        assertEquals(7.0, RingSizeChart.fromCircumference(54.4).us)
        assertEquals(7.0, RingSizeChart.fromDiameter(17.32).us)
        assertEquals(3.0, RingSizeChart.fromDiameter(14.07).us)
        assertFailsWith<SizingException> { RingSizeChart.fromDiameter(10.0) }
        assertFailsWith<SizingException> { RingSizeChart.fromCircumference(90.0) }
    }

    @Test
    fun comfortFitWideBandsSizeUp() {
        val row = RingSizeChart.convert(SizeSystem.US, "6").row
        val (narrow, narrowNote) = RingSizeChart.comfortFitAdjustment(row, 3.0, true)
        assertEquals(6.0, narrow.us)
        assertEquals(null, narrowNote)

        val (medium, _) = RingSizeChart.comfortFitAdjustment(row, 4.5, true)
        assertEquals(6.25, medium.us)

        val (wide, wideNote) = RingSizeChart.comfortFitAdjustment(row, 6.0, true)
        assertEquals(6.5, wide.us)
        assertTrue(wideNote!!.contains("half size"))

        val (standard, _) = RingSizeChart.comfortFitAdjustment(row, 6.0, false)
        assertEquals(6.0, standard.us)
    }

    @Test
    fun comfortFitClampsAtLargestSize() {
        val row = RingSizeChart.rows.last()
        val (adjusted, _) = RingSizeChart.comfortFitAdjustment(row, 8.0, true)
        assertEquals(13.0, adjusted.us)
    }
}
