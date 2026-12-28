using SilverCloud.Aftercare.Api.Models;
using SilverCloud.Aftercare.Api.Services;
using Xunit;

namespace SilverCloud.Aftercare.Tests;

internal sealed class FixedClock : TimeProvider
{
    public FixedClock(DateTimeOffset now) => Now = now;
    public DateTimeOffset Now { get; set; }
    public override DateTimeOffset GetUtcNow() => Now;
}

internal static class Fixtures
{
    public const string Seal1 = "5c7d9d8d2d70ebb389f555699ca5776dd00934b289090213d7becfd5ab0c27d4";
    public const string Seal2 = "6e7cbef1836d1550b6f77bcbf0d5071f5790f888b04df2c2627446a0877aa7de";
    public const string Seal3 = "988445946c1814cb9973a336463b1f2656e1a89ce38f98689ab93e49d3e5353c";
    public const string Seal4 = "f42cfebb89ace3acb8371d50b1581cc4ce07e61b05b36a9dc49dc25eb09efde1";
    public const string WrongSeal = "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff";

    public static readonly DateTimeOffset Now = new(2026, 12, 28, 9, 0, 0, TimeSpan.Zero);

    public static (AftercareStore Store, FixedClock Clock) NewStore()
    {
        var clock = new FixedClock(Now);
        return (new AftercareStore(new RegistryProvenanceVerifier(), clock), clock);
    }
}

public class BusinessCalendarTests
{
    [Theory]
    [InlineData("2026-12-28", 0, "2026-12-28")] // Monday
    [InlineData("2026-12-28", 5, "2027-01-04")]
    [InlineData("2026-12-24", 2, "2026-12-28")] // Thursday + 2 skips weekend
    [InlineData("2026-12-26", 1, "2026-12-28")] // Saturday + 1 = Monday
    public void AddBusinessDays_skips_weekends(string start, int days, string expected)
    {
        Assert.Equal(DateOnly.Parse(expected), BusinessCalendar.AddBusinessDays(DateOnly.Parse(start), days));
    }

    [Fact]
    public void BusinessDaysBetween_counts_only_weekdays_after_start()
    {
        Assert.Equal(5, BusinessCalendar.BusinessDaysBetween(new DateOnly(2026, 12, 25), new DateOnly(2027, 1, 1)));
        Assert.Equal(0, BusinessCalendar.BusinessDaysBetween(new DateOnly(2026, 12, 28), new DateOnly(2026, 12, 28)));
        Assert.Equal(0, BusinessCalendar.BusinessDaysBetween(new DateOnly(2026, 12, 28), new DateOnly(2026, 12, 20)));
    }
}

public class RepairLifecycleTests
{
    [Theory]
    [InlineData("received", "start_review", "eligibility_review")]
    [InlineData("eligibility_review", "issue_estimate", "estimate_issued")]
    [InlineData("estimate_issued", "request_approval", "awaiting_approval")]
    [InlineData("awaiting_approval", "approve", "approved")]
    [InlineData("approved", "start_work", "in_workshop")]
    [InlineData("in_workshop", "submit_qc", "quality_check")]
    [InlineData("quality_check", "rework", "in_workshop")]
    [InlineData("quality_check", "pass_qc", "ready_for_collection")]
    [InlineData("ready_for_collection", "complete", "completed")]
    [InlineData("approved", "cancel", "cancelled")]
    public void Allows_forward_transitions(string from, string action, string to)
    {
        Assert.Equal(to, RepairLifecycle.Next(from, action));
    }

    [Theory]
    [InlineData("received", "complete")]
    [InlineData("completed", "cancel")]
    [InlineData("declined", "start_review")]
    [InlineData("in_workshop", "cancel")]
    [InlineData("ready_for_collection", "rework")]
    public void Rejects_invalid_transitions(string from, string action)
    {
        Assert.Null(RepairLifecycle.Next(from, action));
    }

    [Fact]
    public void Terminal_states_have_no_actions()
    {
        foreach (var s in RepairLifecycle.TerminalStatuses)
        {
            Assert.Empty(RepairLifecycle.AllowedActions(s));
            Assert.True(RepairLifecycle.IsTerminal(s));
        }
    }
}

public class WarrantyPolicyTests
{
    private static RegisteredPiece Ring(string type = "ring", string metal = "platinum", string purchased = "2026-03-14") =>
        new("SC-2026-0001", "lunaria-solitaire", "Lunaria Solitaire", type, metal, DateOnly.Parse(purchased), Fixtures.Seal1, "CL-2001");

    private static readonly DateOnly AsOf = new(2026, 12, 28);

    [Fact]
    public void Manufacturing_defect_is_covered_for_life()
    {
        var outcome = WarrantyPolicy.Evaluate(Ring(purchased: "2010-01-01"), IssueTypes.ManufacturingDefect, false, 0, AsOf, null);
        Assert.Equal(Coverage.Covered, outcome.Coverage);
    }

    [Fact]
    public void Accidental_damage_is_chargeable()
    {
        Assert.Equal(Coverage.Chargeable, WarrantyPolicy.Evaluate(Ring(), IssueTypes.AccidentalDamage, false, 0, AsOf, null).Coverage);
    }

    [Fact]
    public void Third_party_repair_voids_structural_warranty()
    {
        var outcome = WarrantyPolicy.Evaluate(Ring(), IssueTypes.ManufacturingDefect, true, 0, AsOf, null);
        Assert.Equal(Coverage.Chargeable, outcome.Coverage);
        Assert.Contains(outcome.Reasons, r => r.Contains("third party"));
    }

    [Fact]
    public void First_resize_within_a_year_is_complimentary_up_to_two_sizes()
    {
        Assert.Equal(Coverage.Covered, WarrantyPolicy.Evaluate(Ring(), IssueTypes.Resizing, false, 1.5m, AsOf, null).Coverage);
        Assert.Equal(Coverage.Partial, WarrantyPolicy.Evaluate(Ring(), IssueTypes.Resizing, false, -3m, AsOf, null).Coverage);
    }

    [Fact]
    public void Resize_after_a_year_is_chargeable()
    {
        Assert.Equal(Coverage.Chargeable, WarrantyPolicy.Evaluate(Ring(purchased: "2025-11-02"), IssueTypes.Resizing, false, 1m, AsOf, null).Coverage);
    }

    [Fact]
    public void Wear_care_is_complimentary_once_per_twelve_months()
    {
        Assert.Equal(Coverage.Covered, WarrantyPolicy.Evaluate(Ring(), IssueTypes.WearAndTear, false, 0, AsOf, null).Coverage);
        Assert.Equal(Coverage.Covered, WarrantyPolicy.Evaluate(Ring(), IssueTypes.WearAndTear, false, 0, AsOf, new DateOnly(2025, 12, 1)).Coverage);
        Assert.Equal(Coverage.Chargeable, WarrantyPolicy.Evaluate(Ring(), IssueTypes.WearAndTear, false, 0, AsOf, new DateOnly(2026, 6, 1)).Coverage);
    }

    [Fact]
    public void Lost_stone_is_partially_covered()
    {
        Assert.Equal(Coverage.Partial, WarrantyPolicy.Evaluate(Ring(), IssueTypes.LostStone, false, 0, AsOf, null).Coverage);
    }
}
