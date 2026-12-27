package com.silvercloud.ringatelier.production

import java.time.DayOfWeek
import java.time.LocalDate
import java.time.MonthDay
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.roundToInt

class ProductionException(message: String) : IllegalArgumentException(message)

enum class Stage(val id: String, val label: String, val benches: Int) {
    DESIGN_APPROVAL("design_approval", "Design approval & wax modelling", 2),
    CASTING("casting", "Casting & forging", 2),
    STONE_SETTING("stone_setting", "Stone setting", 3),
    ENGRAVING("engraving", "Engraving", 1),
    HALLMARKING("hallmarking", "Assay & hallmarking", 1),
    FINISHING_QC("finishing_qc", "Finishing, polishing & quality control", 2);

    companion object {
        fun parse(raw: String): Stage = entries.firstOrNull { it.id == raw.trim().lowercase() }
            ?: throw ProductionException("unknown stage '$raw'")
    }
}

enum class Priority(val id: String, val label: String) {
    STANDARD("standard", "Standard atelier queue"),
    PRIORITY_VAULT("priority_vault", "Priority vault commission"),
    BRIDAL_RUSH("bridal_rush", "Bridal rush (ceremony date guaranteed)");

    val usesReservedCapacity: Boolean get() = this != STANDARD

    companion object {
        fun parse(raw: String): Priority = entries.firstOrNull { it.id == raw.trim().lowercase() }
            ?: throw ProductionException("unknown priority '$raw'; expected standard, priority_vault, or bridal_rush")
    }
}

data class CommissionSpec(
    val clientRef: String?,
    val pieceId: String?,
    val pieceType: String,
    val metalId: String,
    val hasGemstone: Boolean,
    val pave: Boolean,
    val engravingCharacters: Int,
    val handEngraved: Boolean,
    val priority: Priority,
    val requestedStart: LocalDate?,
    val neededBy: LocalDate?,
)

data class StageAllocation(
    val stage: Stage,
    val hours: Double,
    val startDate: LocalDate,
    val endDate: LocalDate,
    /** Bench-hours consumed per working day. */
    val dailyHours: LinkedHashMap<LocalDate, Double>,
)

data class ProductionPlan(
    val reference: String?,
    val spec: CommissionSpec,
    val startDate: LocalDate,
    val completionDate: LocalDate,
    val dispatchDate: LocalDate,
    val businessDays: Int,
    val leadTimeWeeks: Int,
    val totalBenchHours: Double,
    val stages: List<StageAllocation>,
    val meetsNeededBy: Boolean?,
    val notes: List<String>,
)

data class ScheduledCommission(
    val reference: String,
    val plan: ProductionPlan,
    val status: String,
    val bookedAt: LocalDate,
)

/**
 * Workshop calendar and capacity planner for made-to-order commissions.
 *
 * Each stage owns a pool of benches working [HOURS_PER_BENCH] hours per weekday. Standard commissions may
 * use up to 80% of a stage's daily capacity; the remaining 20% is held for priority and bridal-rush work,
 * which may draw on the full daily capacity. Stages run sequentially, and a stage that finishes part-way
 * through a day hands over to the next stage on the following working day.
 */
class ProductionScheduler(seedReferenceYear: Int = 2026) {
    companion object {
        const val HOURS_PER_BENCH = 7.5
        const val RESERVED_PRIORITY_SHARE = 0.20
        const val DISPATCH_BUFFER_BUSINESS_DAYS = 1
        val PIECE_TYPES = setOf("ring", "necklace", "earrings", "bracelet")
        val METALS = setOf("platinum", "champagne", "white", "sterling")
        val CLOSURES: Set<MonthDay> = setOf(
            MonthDay.of(1, 1),
            MonthDay.of(12, 24),
            MonthDay.of(12, 25),
            MonthDay.of(12, 26),
            MonthDay.of(12, 31),
        )
    }

    private val lock = Any()
    private val booked = LinkedHashMap<String, ScheduledCommission>()
    private val usage = HashMap<Stage, HashMap<LocalDate, DoubleArray>>() // [standardHours, priorityHours]
    private val sequence = AtomicInteger(0)
    private var referenceYear = seedReferenceYear

    fun isWorkingDay(date: LocalDate): Boolean =
        date.dayOfWeek != DayOfWeek.SATURDAY && date.dayOfWeek != DayOfWeek.SUNDAY && MonthDay.from(date) !in CLOSURES

    fun nextWorkingDay(date: LocalDate): LocalDate {
        var d = date
        while (!isWorkingDay(d)) d = d.plusDays(1)
        return d
    }

    fun addBusinessDays(date: LocalDate, days: Int): LocalDate {
        var d = date
        var remaining = days
        while (remaining > 0) {
            d = d.plusDays(1)
            if (isWorkingDay(d)) remaining--
        }
        return d
    }

    fun dailyCapacity(stage: Stage): Double = stage.benches * HOURS_PER_BENCH

    fun stageHours(spec: CommissionSpec): LinkedHashMap<Stage, Double> {
        val hours = LinkedHashMap<Stage, Double>()
        hours[Stage.DESIGN_APPROVAL] = when (spec.pieceType) {
            "ring" -> 1.5
            "earrings" -> 2.0
            else -> 2.5
        } + if (spec.pave) 1.0 else 0.0
        hours[Stage.CASTING] = when (spec.pieceType) {
            "ring" -> 3.0
            "necklace" -> 4.5
            "earrings" -> 3.5
            else -> 5.0
        } + when (spec.metalId) {
            "platinum" -> 1.0
            "sterling" -> -0.5
            else -> 0.0
        }
        hours[Stage.STONE_SETTING] = (if (spec.hasGemstone) 2.0 else 0.5) +
            (if (spec.pave) 3.0 else 0.0) +
            (if (spec.pieceType == "necklace" || spec.pieceType == "bracelet") 1.0 else 0.0)
        if (spec.engravingCharacters > 0) {
            hours[Stage.ENGRAVING] = if (spec.handEngraved) 0.5 + 0.1 * spec.engravingCharacters else 0.25 + 0.04 * spec.engravingCharacters
        }
        hours[Stage.HALLMARKING] = if (spec.metalId == "sterling") 0.5 else 0.8
        hours[Stage.FINISHING_QC] = 2.0 + (if (spec.pave) 0.5 else 0.0) + (if (spec.metalId == "platinum") 0.5 else 0.0)
        return hours
    }

    /** Plan without reserving capacity. */
    fun estimate(spec: CommissionSpec, asOf: LocalDate): ProductionPlan = synchronized(lock) { plan(spec, asOf, null) }

    /** Plan and reserve capacity, returning the booked commission. */
    fun book(spec: CommissionSpec, asOf: LocalDate): ScheduledCommission = synchronized(lock) {
        val reference = nextReference(asOf)
        val plan = plan(spec, asOf, reference)
        for (allocation in plan.stages) {
            for ((day, hours) in allocation.dailyHours) {
                val slot = usage.getOrPut(allocation.stage) { HashMap() }.getOrPut(day) { DoubleArray(2) }
                if (spec.priority.usesReservedCapacity) slot[1] += hours else slot[0] += hours
            }
        }
        val commission = ScheduledCommission(reference, plan, "scheduled", asOf)
        booked[reference] = commission
        commission
    }

    /** Record a pre-planned commission (used for seed data) and reserve its capacity. */
    fun seed(reference: String, spec: CommissionSpec, asOf: LocalDate): ScheduledCommission = synchronized(lock) {
        val plan = plan(spec, asOf, reference)
        for (allocation in plan.stages) {
            for ((day, hours) in allocation.dailyHours) {
                val slot = usage.getOrPut(allocation.stage) { HashMap() }.getOrPut(day) { DoubleArray(2) }
                if (spec.priority.usesReservedCapacity) slot[1] += hours else slot[0] += hours
            }
        }
        val commission = ScheduledCommission(reference, plan, "scheduled", asOf)
        booked[reference] = commission
        val n = reference.substringAfterLast('-').toIntOrNull()
        if (n != null && n > sequence.get()) sequence.set(n)
        commission
    }

    fun list(): List<ScheduledCommission> = synchronized(lock) { booked.values.toList() }

    fun find(reference: String): ScheduledCommission? = synchronized(lock) { booked[reference] }

    fun bookedCount(): Int = synchronized(lock) { booked.size }

    data class DayCapacity(
        val date: LocalDate,
        val workingDay: Boolean,
        val stages: List<StageDay>,
    )

    data class StageDay(
        val stage: Stage,
        val capacityHours: Double,
        val bookedStandardHours: Double,
        val bookedPriorityHours: Double,
        val standardAvailableHours: Double,
        val priorityAvailableHours: Double,
    )

    fun capacity(from: LocalDate, days: Int): List<DayCapacity> = synchronized(lock) {
        if (days < 1 || days > 90) throw ProductionException("days must be between 1 and 90")
        (0 until days).map { offset ->
            val date = from.plusDays(offset.toLong())
            val working = isWorkingDay(date)
            DayCapacity(
                date,
                working,
                Stage.entries.map { stage ->
                    val slot = usage[stage]?.get(date) ?: DoubleArray(2)
                    val cap = if (working) dailyCapacity(stage) else 0.0
                    StageDay(
                        stage,
                        cap,
                        round2(slot[0]),
                        round2(slot[1]),
                        round2(standardAvailable(stage, date, working)),
                        round2(priorityAvailable(stage, date, working)),
                    )
                },
            )
        }
    }

    private fun standardAvailable(stage: Stage, date: LocalDate, working: Boolean = isWorkingDay(date)): Double {
        if (!working) return 0.0
        val slot = usage[stage]?.get(date) ?: DoubleArray(2)
        val cap = dailyCapacity(stage)
        val standardCap = cap * (1 - RESERVED_PRIORITY_SHARE)
        val priorityOverflow = maxOf(0.0, slot[1] - cap * RESERVED_PRIORITY_SHARE)
        return maxOf(0.0, standardCap - slot[0] - priorityOverflow)
    }

    private fun priorityAvailable(stage: Stage, date: LocalDate, working: Boolean = isWorkingDay(date)): Double {
        if (!working) return 0.0
        val slot = usage[stage]?.get(date) ?: DoubleArray(2)
        return maxOf(0.0, dailyCapacity(stage) - slot[0] - slot[1])
    }

    private fun plan(spec: CommissionSpec, asOf: LocalDate, reference: String?): ProductionPlan {
        validate(spec)
        val notes = mutableListOf<String>()
        var start = nextWorkingDay(asOf)
        spec.requestedStart?.let {
            if (it.isAfter(start)) start = nextWorkingDay(it)
        }
        if (start != asOf) notes += "Workshop opens on working days only; production starts $start"

        val allocations = mutableListOf<StageAllocation>()
        var cursor = start
        for ((stage, hours) in stageHours(spec)) {
            var remaining = hours
            var day = cursor
            var stageStart: LocalDate? = null
            val daily = LinkedHashMap<LocalDate, Double>()
            var guard = 0
            while (remaining > 1e-9) {
                if (++guard > 730) throw ProductionException("workshop capacity exhausted for stage ${stage.id}")
                if (isWorkingDay(day)) {
                    val available = if (spec.priority.usesReservedCapacity) priorityAvailable(stage, day) else standardAvailable(stage, day)
                    if (available > 1e-9) {
                        val used = minOf(available, remaining)
                        daily[day] = round2(used)
                        remaining -= used
                        if (stageStart == null) stageStart = day
                    }
                }
                if (remaining > 1e-9) day = day.plusDays(1)
            }
            allocations += StageAllocation(stage, round2(hours), stageStart!!, day, daily)
            cursor = nextWorkingDay(day.plusDays(1))
        }

        val completion = allocations.last().endDate
        val dispatch = addBusinessDays(completion, DISPATCH_BUFFER_BUSINESS_DAYS)
        val businessDays = countWorkingDays(start, completion)
        val weeks = maxOf(1, Math.ceil(businessDays / 5.0).toInt())
        val meets = spec.neededBy?.let { !dispatch.isAfter(it) }
        if (meets == false) {
            notes += "Estimated dispatch $dispatch is after the requested date ${spec.neededBy}; consider priority_vault or bridal_rush"
        }
        if (spec.priority == Priority.BRIDAL_RUSH) {
            notes += "Bridal rush draws on reserved bench capacity and is confirmed against the ceremony date"
        }
        return ProductionPlan(
            reference, spec, start, completion, dispatch, businessDays, weeks,
            round2(allocations.sumOf { it.hours }), allocations, meets, notes,
        )
    }

    private fun countWorkingDays(from: LocalDate, to: LocalDate): Int {
        var d = from
        var count = 0
        while (!d.isAfter(to)) {
            if (isWorkingDay(d)) count++
            d = d.plusDays(1)
        }
        return count
    }

    private fun validate(spec: CommissionSpec) {
        if (spec.pieceType !in PIECE_TYPES) throw ProductionException("unknown pieceType '${spec.pieceType}'; expected one of ${PIECE_TYPES.joinToString()}")
        if (spec.metalId !in METALS) throw ProductionException("unknown metalId '${spec.metalId}'; expected one of ${METALS.joinToString()}")
        if (spec.engravingCharacters < 0 || spec.engravingCharacters > 24) throw ProductionException("engravingCharacters must be between 0 and 24")
        if (spec.pave && !spec.hasGemstone) throw ProductionException("pavé work requires hasGemstone to be true")
        if (spec.neededBy != null && spec.requestedStart != null && spec.neededBy.isBefore(spec.requestedStart)) {
            throw ProductionException("neededBy must not be before requestedStart")
        }
    }

    private fun nextReference(asOf: LocalDate): String {
        if (asOf.year > referenceYear) referenceYear = asOf.year
        val n = sequence.incrementAndGet()
        return "SC-MTO-%d-%04d".format(referenceYear, n)
    }

    private fun round2(d: Double) = (d * 100).roundToInt() / 100.0
}

/** Seed the planner with the commissions mirrored in db/seeds/005_ring_atelier_seed.sql. */
fun ProductionScheduler.seedMaisonCommissions() {
    seed(
        "SC-MTO-2026-0001",
        CommissionSpec("CL-2201", "lunaria-solitaire", "ring", "platinum", true, false, 9, false, Priority.STANDARD, null, null),
        LocalDate.of(2026, 11, 30),
    )
    seed(
        "SC-MTO-2026-0002",
        CommissionSpec("CL-2202", "eclipse-halo-ring", "ring", "white", true, true, 0, false, Priority.PRIORITY_VAULT, null, LocalDate.of(2026, 12, 18)),
        LocalDate.of(2026, 12, 1),
    )
    seed(
        "SC-MTO-2026-0003",
        CommissionSpec("CL-2203", "three-wishes-ring", "ring", "champagne", true, false, 12, true, Priority.BRIDAL_RUSH, null, LocalDate.of(2027, 1, 15)),
        LocalDate.of(2026, 12, 2),
    )
    seed(
        "SC-MTO-2026-0004",
        CommissionSpec("CL-2204", "celestial-cuff", "bracelet", "sterling", false, false, 7, false, Priority.STANDARD, null, null),
        LocalDate.of(2026, 12, 3),
    )
}
