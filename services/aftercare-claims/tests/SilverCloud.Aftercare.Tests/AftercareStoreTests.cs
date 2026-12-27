using SilverCloud.Aftercare.Api.Models;
using SilverCloud.Aftercare.Api.Services;
using Xunit;

namespace SilverCloud.Aftercare.Tests;

public class AftercareStoreTests
{
    private static EstimateLineRequest[] Lines(params EstimateLineRequest[] lines) => lines;

    [Fact]
    public async Task Eligibility_rejects_mismatched_seal_as_ineligible()
    {
        var (store, _) = Fixtures.NewStore();
        var result = await store.AssessEligibilityAsync(new EligibilityRequest("SC-2026-0001", Fixtures.WrongSeal, "manufacturing_defect"));
        Assert.True(result.Succeeded);
        Assert.Equal(Coverage.Ineligible, result.Value!.Coverage);
        Assert.False(result.Value.SealVerified);
    }

    [Fact]
    public async Task Eligibility_validates_serial_issue_type_and_unknown_certificate()
    {
        var (store, _) = Fixtures.NewStore();
        Assert.Equal(ServiceErrorKind.Validation, (await store.AssessEligibilityAsync(new EligibilityRequest("bad", Fixtures.Seal1, "resizing"))).Kind);
        Assert.Equal(ServiceErrorKind.Validation, (await store.AssessEligibilityAsync(new EligibilityRequest("SC-2026-0001", Fixtures.Seal1, "polish"))).Kind);
        Assert.Equal(ServiceErrorKind.NotFound, (await store.AssessEligibilityAsync(new EligibilityRequest("SC-2026-0999", Fixtures.Seal1, "resizing"))).Kind);
    }

    [Fact]
    public async Task Defect_estimate_on_platinum_is_fully_covered_with_metal_multiplier()
    {
        var (store, _) = Fixtures.NewStore();
        var result = await store.EstimateAsync(new EstimateRequest("SC-2026-0001", Fixtures.Seal1, "manufacturing_defect",
            Lines(new EstimateLineRequest("prong_retip", 4), new EstimateLineRequest("polish_refinish"))));

        Assert.True(result.Succeeded, result.Message);
        var estimate = result.Value!;
        Assert.Equal(Coverage.Covered, estimate.Coverage);
        // 95 * 1.25 = 118.75 per prong; polish 120 * 1.25 = 150.
        Assert.Equal(475.00m, estimate.Lines[0].ListPriceUsd);
        Assert.Equal(150.00m, estimate.Lines[1].ListPriceUsd);
        Assert.Equal(625.00m, estimate.ListTotalUsd);
        Assert.Equal(0m, estimate.ClientTotalUsd);
        Assert.Equal(5, estimate.EstimatedBenchDays); // max(4, 2) + 1 extra line
    }

    [Fact]
    public async Task Partial_resize_charges_only_sizes_beyond_two()
    {
        var (store, _) = Fixtures.NewStore();
        var result = await store.EstimateAsync(new EstimateRequest("SC-2026-0001", Fixtures.Seal1, "resizing",
            Lines(new EstimateLineRequest("resize", 1, 3m))));

        var estimate = result.Value!;
        Assert.Equal(Coverage.Partial, estimate.Coverage);
        // 220 * 1.25 = 275 per size * 3 sizes + 60 splice = 885; covered portion 2/3 of 885 = 590.
        Assert.Equal(885.00m, estimate.ListTotalUsd);
        Assert.Equal(590.00m, estimate.CoveredTotalUsd);
        Assert.Equal(295.00m, estimate.ClientTotalUsd);
    }

    [Fact]
    public async Task Lost_stone_covers_prong_retipping_but_not_reset()
    {
        var (store, _) = Fixtures.NewStore();
        var result = await store.EstimateAsync(new EstimateRequest("SC-2026-0002", Fixtures.Seal2, "lost_stone",
            Lines(new EstimateLineRequest("prong_retip", 2), new EstimateLineRequest("stone_reset"))));

        var estimate = result.Value!;
        Assert.Equal(Coverage.Partial, estimate.Coverage);
        Assert.Equal(218.50m, estimate.Lines[0].CoveredUsd); // 95 * 1.15 * 2
        Assert.Equal(0m, estimate.Lines[1].CoveredUsd);
        Assert.Equal(391.00m, estimate.ClientTotalUsd); // 340 * 1.15
    }

    [Fact]
    public async Task Estimate_rejects_operations_not_offered_for_piece_type_and_bad_size_steps()
    {
        var (store, _) = Fixtures.NewStore();
        var braceletResize = await store.EstimateAsync(new EstimateRequest("SC-2026-0004", Fixtures.Seal4, "resizing",
            Lines(new EstimateLineRequest("resize", 1, 1m))));
        Assert.Equal(ServiceErrorKind.Validation, braceletResize.Kind);

        var badStep = await store.EstimateAsync(new EstimateRequest("SC-2026-0001", Fixtures.Seal1, "resizing",
            Lines(new EstimateLineRequest("resize", 1, 0.3m))));
        Assert.Equal(ServiceErrorKind.Validation, badStep.Kind);

        var unknownOp = await store.EstimateAsync(new EstimateRequest("SC-2026-0001", Fixtures.Seal1, "resizing",
            Lines(new EstimateLineRequest("laser_weld"))));
        Assert.Equal(ServiceErrorKind.Validation, unknownOp.Kind);
    }

    [Fact]
    public async Task Priority_shortens_bench_turnaround_and_skips_weekends()
    {
        var (store, _) = Fixtures.NewStore();
        var standard = (await store.EstimateAsync(new EstimateRequest("SC-2026-0001", Fixtures.Seal1, "resizing",
            Lines(new EstimateLineRequest("resize", 1, 1m)), AsOf: new DateOnly(2026, 12, 24)))).Value!;
        var rush = (await store.EstimateAsync(new EstimateRequest("SC-2026-0001", Fixtures.Seal1, "resizing",
            Lines(new EstimateLineRequest("resize", 1, 1m)), Priority: "bridal_rush", AsOf: new DateOnly(2026, 12, 24)))).Value!;

        Assert.Equal(5, standard.EstimatedBenchDays);
        Assert.Equal(new DateOnly(2026, 12, 31), standard.EstimatedReadyDate);
        Assert.Equal(3, rush.EstimatedBenchDays);
        Assert.Equal(new DateOnly(2026, 12, 29), rush.EstimatedReadyDate);
    }

    private static async Task<RepairTicketView> Open(AftercareStore store, string serial, string seal, string issue, string? priority = null, string? received = null, params EstimateLineRequest[] lines)
    {
        var result = await store.OpenTicketAsync(new OpenTicketRequest(serial, seal, null, issue, "Client reported issue at salon intake.",
            lines.Length == 0 ? Lines(new EstimateLineRequest("polish_refinish")) : lines, priority, ReceivedOn: received is null ? null : DateOnly.Parse(received)));
        Assert.True(result.Succeeded, result.Message);
        return result.Value!;
    }

    private static RepairTicketView Move(AftercareStore store, string reference, string action, string? on = null)
    {
        var result = store.Transition(reference, new TransitionRequest(action, null, "bench", on is null ? null : DateOnly.Parse(on)));
        Assert.True(result.Succeeded, result.Message);
        return result.Value!;
    }

    [Fact]
    public async Task Ticket_references_are_sequential_and_unauthenticated_claims_are_rejected()
    {
        var (store, _) = Fixtures.NewStore();
        var first = await Open(store, "SC-2026-0001", Fixtures.Seal1, "manufacturing_defect");
        var second = await Open(store, "SC-2026-0002", Fixtures.Seal2, "wear_and_tear");
        Assert.Equal("SC-AC-2026-0001", first.Reference);
        Assert.Equal("SC-AC-2026-0002", second.Reference);
        Assert.Equal("received", first.Status);
        Assert.Equal("CL-2001", first.ClientRef);

        var rejected = await store.OpenTicketAsync(new OpenTicketRequest("SC-2026-0004", Fixtures.WrongSeal, null, "clasp_failure", "Clasp loose",
            Lines(new EstimateLineRequest("clasp_repair"))));
        Assert.Equal(ServiceErrorKind.Unprocessable, rejected.Kind);
    }

    [Fact]
    public async Task Duplicate_open_claim_for_same_piece_and_issue_conflicts()
    {
        var (store, _) = Fixtures.NewStore();
        await Open(store, "SC-2026-0001", Fixtures.Seal1, "manufacturing_defect");
        var dup = await store.OpenTicketAsync(new OpenTicketRequest("SC-2026-0001", Fixtures.Seal1, null, "manufacturing_defect", "Again",
            Lines(new EstimateLineRequest("polish_refinish"))));
        Assert.Equal(ServiceErrorKind.Conflict, dup.Kind);
    }

    [Fact]
    public async Task Covered_ticket_flows_to_completion_and_meets_sla()
    {
        var (store, _) = Fixtures.NewStore();
        var t = await Open(store, "SC-2026-0001", Fixtures.Seal1, "manufacturing_defect", received: "2026-12-14");
        var r = t.Reference;
        Move(store, r, "start_review", "2026-12-14");
        Move(store, r, "issue_estimate", "2026-12-15");

        var approvalNeeded = store.Transition(r, new TransitionRequest("request_approval", null, null, new DateOnly(2026, 12, 15)));
        Assert.Equal(ServiceErrorKind.Conflict, approvalNeeded.Kind);

        Move(store, r, "approve", "2026-12-15");
        Move(store, r, "start_work", "2026-12-16");
        Move(store, r, "submit_qc", "2026-12-18");
        Move(store, r, "rework", "2026-12-18");
        Move(store, r, "submit_qc", "2026-12-21");
        var ready = Move(store, r, "pass_qc", "2026-12-22");
        Assert.Equal("met", ready.Sla.State);
        Assert.Equal(new DateOnly(2026, 12, 28), ready.Sla.DueOn);

        var done = Move(store, r, "complete", "2026-12-23");
        Assert.Equal("completed", done.Status);
        Assert.Empty(done.AllowedActions);
        Assert.Equal(10, done.History.Count);

        var closed = store.Transition(r, new TransitionRequest("cancel", null, null, null));
        Assert.Equal(ServiceErrorKind.Conflict, closed.Kind);
    }

    [Fact]
    public async Task Chargeable_ticket_requires_client_approval_and_pause_extends_sla()
    {
        var (store, clock) = Fixtures.NewStore();
        var t = await Open(store, "SC-2026-0002", Fixtures.Seal2, "resizing", priority: "priority_vault", received: "2026-12-14",
            lines: new EstimateLineRequest("resize", 1, 1m));
        Assert.True(t.Estimate.ClientTotalUsd > 0);
        var r = t.Reference;
        Move(store, r, "start_review", "2026-12-14");
        Move(store, r, "issue_estimate", "2026-12-15");

        var direct = store.Transition(r, new TransitionRequest("approve", null, null, new DateOnly(2026, 12, 15)));
        Assert.Equal(ServiceErrorKind.Conflict, direct.Kind);

        var waiting = Move(store, r, "request_approval", "2026-12-15");
        Assert.Equal("paused", waiting.Sla.State);

        clock.Now = new DateTimeOffset(2026, 12, 18, 9, 0, 0, TimeSpan.Zero);
        var approved = Move(store, r, "approve", "2026-12-18");
        Assert.Equal(3, approved.PausedBusinessDays);
        // priority_vault target 5 business days from Mon 14 Dec = Mon 21 Dec, plus 3 paused days = Thu 24 Dec.
        Assert.Equal(new DateOnly(2026, 12, 24), approved.Sla.DueOn);
        Assert.Equal("on_track", approved.Sla.State);
    }

    [Fact]
    public async Task Sla_reports_at_risk_and_breached_as_time_passes()
    {
        var (store, clock) = Fixtures.NewStore();
        clock.Now = new DateTimeOffset(2026, 12, 21, 9, 0, 0, TimeSpan.Zero);
        var t = await Open(store, "SC-2026-0004", Fixtures.Seal4, "clasp_failure", priority: "bridal_rush", received: "2026-12-21",
            lines: new EstimateLineRequest("clasp_repair"));
        Assert.Equal("on_track", t.Sla.State);
        Assert.Equal(new DateOnly(2026, 12, 25), t.Sla.DueOn); // Monday + 4 business days = Friday

        clock.Now = new DateTimeOffset(2026, 12, 24, 9, 0, 0, TimeSpan.Zero);
        Assert.Equal("at_risk", store.FindTicket(t.Reference)!.Sla.State);

        clock.Now = new DateTimeOffset(2026, 12, 28, 9, 0, 0, TimeSpan.Zero);
        Assert.Equal("breached", store.FindTicket(t.Reference)!.Sla.State);
        Assert.Single(store.ListTickets(null, null, "breached"));
    }

    [Fact]
    public async Task Transition_dates_cannot_move_backwards_or_into_the_future()
    {
        var (store, _) = Fixtures.NewStore();
        var t = await Open(store, "SC-2026-0001", Fixtures.Seal1, "wear_and_tear", received: "2026-12-20");
        Assert.Equal(ServiceErrorKind.Validation, store.Transition(t.Reference, new TransitionRequest("start_review", null, null, new DateOnly(2026, 12, 19))).Kind);
        Assert.Equal(ServiceErrorKind.Validation, store.Transition(t.Reference, new TransitionRequest("start_review", null, null, new DateOnly(2026, 12, 29))).Kind);
        Assert.Equal(ServiceErrorKind.NotFound, store.Transition("SC-AC-2026-9999", new TransitionRequest("start_review", null, null, null)).Kind);
    }

    [Fact]
    public async Task Completed_complimentary_resize_consumes_the_first_resize_entitlement()
    {
        var (store, _) = Fixtures.NewStore();
        var t = await Open(store, "SC-2026-0001", Fixtures.Seal1, "resizing", lines: new EstimateLineRequest("resize", 1, -1m));
        Assert.Equal(Coverage.Covered, t.Coverage);
        foreach (var action in new[] { "start_review", "issue_estimate", "approve", "start_work", "submit_qc", "pass_qc", "complete" })
        {
            Move(store, t.Reference, action);
        }

        var again = await store.AssessEligibilityAsync(new EligibilityRequest("SC-2026-0001", Fixtures.Seal1, "resizing", SizeChange: 1m));
        Assert.Equal(Coverage.Chargeable, again.Value!.Coverage);
    }
}
