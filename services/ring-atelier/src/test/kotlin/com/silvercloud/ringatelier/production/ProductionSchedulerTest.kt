package com.silvercloud.ringatelier.production

import java.time.DayOfWeek
import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class ProductionSchedulerTest {
    private fun spec(
        pieceType: String = "ring",
        metalId: String = "platinum",
        hasGemstone: Boolean = true,
        pave: Boolean = false,
        engraving: Int = 0,
        hand: Boolean = false,
        priority: Priority = Priority.STANDARD,
        start: LocalDate? = null,
        neededBy: LocalDate? = null,
    ) = CommissionSpec(null, null, pieceType, metalId, hasGemstone, pave, engraving, hand, priority, start, neededBy)

    @Test
    fun weekendsAndMaisonClosuresAreNotWorkingDays() {
        val s = ProductionScheduler()
        assertFalse(s.isWorkingDay(LocalDate.of(2026, 12, 26))) // Saturday + closure
        assertFalse(s.isWorkingDay(LocalDate.of(2026, 12, 27))) // Sunday
        assertFalse(s.isWorkingDay(LocalDate.of(2027, 1, 1)))
        assertFalse(s.isWorkingDay(LocalDate.of(2026, 12, 24)))
        assertTrue(s.isWorkingDay(LocalDate.of(2026, 12, 28)))
        assertEquals(LocalDate.of(2026, 12, 28), s.nextWorkingDay(LocalDate.of(2026, 12, 24)))
    }

    @Test
    fun estimateStartsOnNextWorkingDayAndSkipsClosures() {
        val plan = ProductionScheduler().estimate(spec(), LocalDate.of(2026, 12, 26))
        assertEquals(LocalDate.of(2026, 12, 28), plan.startDate)
        plan.stages.forEach { stage ->
            stage.dailyHours.keys.forEach { day ->
                assertTrue(day.dayOfWeek != DayOfWeek.SATURDAY && day.dayOfWeek != DayOfWeek.SUNDAY, "weekend $day")
            }
        }
        assertTrue(plan.completionDate.isAfter(plan.startDate))
        assertTrue(plan.dispatchDate.isAfter(plan.completionDate))
        assertNull(plan.reference)
    }

    @Test
    fun stagesRunSequentiallyWithoutEngravingWhenNoInscription() {
        val plan = ProductionScheduler().estimate(spec(), LocalDate.of(2027, 2, 1))
        assertEquals(
            listOf(Stage.DESIGN_APPROVAL, Stage.CASTING, Stage.STONE_SETTING, Stage.HALLMARKING, Stage.FINISHING_QC),
            plan.stages.map { it.stage },
        )
        plan.stages.zipWithNext().forEach { (a, b) -> assertTrue(b.startDate.isAfter(a.endDate)) }
        assertEquals(plan.stages.sumOf { it.hours }, plan.totalBenchHours, 0.01)
    }

    @Test
    fun engravingStageIsAddedForInscriptions() {
        val plan = ProductionScheduler().estimate(spec(engraving = 8, hand = true), LocalDate.of(2027, 2, 1))
        val engraving = plan.stages.first { it.stage == Stage.ENGRAVING }
        assertEquals(1.3, engraving.hours, 1e-9)
    }

    @Test
    fun paveAndPlatinumAddBenchHours() {
        val s = ProductionScheduler()
        val plain = s.estimate(spec(metalId = "sterling"), LocalDate.of(2027, 2, 1))
        val pave = s.estimate(spec(metalId = "platinum", pave = true), LocalDate.of(2027, 2, 1))
        assertTrue(pave.totalBenchHours > plain.totalBenchHours)
    }

    @Test
    fun neededByIsEvaluatedAgainstDispatchDate() {
        val s = ProductionScheduler()
        val late = s.estimate(spec(neededBy = LocalDate.of(2027, 2, 2)), LocalDate.of(2027, 2, 1))
        assertEquals(false, late.meetsNeededBy)
        assertTrue(late.notes.any { it.contains("priority_vault") })

        val ok = s.estimate(spec(neededBy = LocalDate.of(2027, 3, 1)), LocalDate.of(2027, 2, 1))
        assertEquals(true, ok.meetsNeededBy)
    }

    @Test
    fun requestedStartDelaysProduction() {
        val plan = ProductionScheduler().estimate(spec(start = LocalDate.of(2027, 3, 1)), LocalDate.of(2027, 2, 1))
        assertEquals(LocalDate.of(2027, 3, 1), plan.startDate)
    }

    @Test
    fun bookingReservesCapacityAndAssignsReferences() {
        val s = ProductionScheduler()
        val asOf = LocalDate.of(2027, 2, 1)
        val first = s.book(spec(), asOf)
        val second = s.book(spec(), asOf)
        assertEquals("SC-MTO-2027-0001", first.reference)
        assertEquals("SC-MTO-2027-0002", second.reference)
        assertEquals(2, s.bookedCount())
        assertNotNull(s.find(first.reference))
        assertNull(s.find("SC-MTO-2027-9999"))

        val day = s.capacity(asOf, 1).single()
        val design = day.stages.first { it.stage == Stage.DESIGN_APPROVAL }
        assertEquals(3.0, design.bookedStandardHours, 1e-9)
        assertEquals(12.0 - 3.0, design.standardAvailableHours, 1e-9)
    }

    @Test
    fun standardCommissionsCannotConsumeReservedPriorityCapacity() {
        val s = ProductionScheduler()
        val asOf = LocalDate.of(2027, 2, 1) // Monday
        // Engraving has one bench: 7.5 h/day, 6.0 h available to standard work.
        // Each hand-engraved 24-character inscription takes 2.9 h.
        repeat(2) { s.book(spec(engraving = 24, hand = true), asOf) }
        val baseline = s.estimate(spec(engraving = 24, hand = true), asOf)
        val engravingDay = baseline.stages.first { it.stage == Stage.ENGRAVING }.startDate

        // Fill the engraving bench with more standard work on that day by booking many commissions.
        repeat(6) { s.book(spec(engraving = 24, hand = true), asOf) }
        val day = s.capacity(engravingDay, 1).single().stages.first { it.stage == Stage.ENGRAVING }
        assertTrue(day.bookedStandardHours <= 6.0 + 1e-9, "standard bookings exceeded 80% of capacity: ${day.bookedStandardHours}")
    }

    @Test
    fun priorityWorkUsesReservedCapacity() {
        val s = ProductionScheduler()
        val asOf = LocalDate.of(2027, 2, 1)
        val booked = s.book(spec(priority = Priority.PRIORITY_VAULT), asOf)
        val design = booked.plan.stages.first()
        val day = s.capacity(design.startDate, 1).single().stages.first { it.stage == Stage.DESIGN_APPROVAL }
        assertEquals(1.5, day.bookedPriorityHours, 1e-9)
        assertEquals(0.0, day.bookedStandardHours, 1e-9)
    }

    @Test
    fun estimateDoesNotReserveCapacity() {
        val s = ProductionScheduler()
        val asOf = LocalDate.of(2027, 2, 1)
        s.estimate(spec(), asOf)
        assertEquals(0, s.bookedCount())
        val design = s.capacity(asOf, 1).single().stages.first()
        assertEquals(0.0, design.bookedStandardHours)
    }

    @Test
    fun queueingPushesLaterCommissionsOut() {
        val s = ProductionScheduler()
        val asOf = LocalDate.of(2027, 2, 1)
        val empty = s.estimate(spec(pieceType = "bracelet", metalId = "platinum", pave = true), asOf)
        // Saturate stone setting (3 benches, 22.5 h/day, 18 h standard) with pavé bracelets.
        repeat(12) { s.book(spec(pieceType = "bracelet", metalId = "platinum", pave = true), asOf) }
        val queued = s.estimate(spec(pieceType = "bracelet", metalId = "platinum", pave = true), asOf)
        assertTrue(
            !queued.completionDate.isBefore(empty.completionDate),
            "queued ${queued.completionDate} should not finish before ${empty.completionDate}",
        )
    }

    @Test
    fun seededCommissionsAreListed() {
        val s = ProductionScheduler()
        s.seedMaisonCommissions()
        assertEquals(4, s.list().size)
        val next = s.book(spec(), LocalDate.of(2026, 12, 28))
        assertEquals("SC-MTO-2026-0005", next.reference)
    }

    @Test
    fun rejectsInvalidSpecs() {
        val s = ProductionScheduler()
        val asOf = LocalDate.of(2027, 2, 1)
        assertFailsWith<ProductionException> { s.estimate(spec(pieceType = "tiara"), asOf) }
        assertFailsWith<ProductionException> { s.estimate(spec(metalId = "titanium"), asOf) }
        assertFailsWith<ProductionException> { s.estimate(spec(hasGemstone = false, pave = true), asOf) }
        assertFailsWith<ProductionException> { s.estimate(spec(engraving = 30), asOf) }
        assertFailsWith<ProductionException> {
            s.estimate(spec(start = LocalDate.of(2027, 3, 10), neededBy = LocalDate.of(2027, 3, 1)), asOf)
        }
        assertFailsWith<ProductionException> { s.capacity(asOf, 0) }
        assertFailsWith<ProductionException> { Priority.parse("overnight") }
    }

    @Test
    fun capacityMarksNonWorkingDays() {
        val days = ProductionScheduler().capacity(LocalDate.of(2026, 12, 26), 3)
        assertFalse(days[0].workingDay)
        assertFalse(days[1].workingDay)
        assertTrue(days[2].workingDay)
        assertEquals(0.0, days[0].stages.first().capacityHours)
    }
}
