using SilverCloud.Aftercare.Api.Models;
using SilverCloud.Aftercare.Api.Services;
using SilverCloud.Aftercare.Api.Services.Persistence;
using Xunit;

namespace SilverCloud.Aftercare.Tests;

/// <summary>Repository contract shared by the in-memory and PostgreSQL stores.</summary>
public abstract class AftercareRepositoryContractTests
{
    protected abstract IAftercareRepository CreateRepository();

    private (AftercareStore Store, FixedClock Clock) NewStore(IAftercareRepository repository)
    {
        var clock = new FixedClock(Fixtures.Now);
        return (new AftercareStore(new RegistryProvenanceVerifier(), clock, repository), clock);
    }

    private static Task<ServiceResult<RepairTicketView>> Open(AftercareStore store, string serial, string seal, string issue,
        string? priority = null, params EstimateLineRequest[] lines) =>
        store.OpenTicketAsync(new OpenTicketRequest(serial, seal, null, issue, "Client reported issue at salon intake.",
            lines.Length == 0 ? [new EstimateLineRequest("polish_refinish")] : lines, priority));

    [SkippableFact]
    public async Task Repository_reports_backend_and_healthy_store()
    {
        var repository = CreateRepository();
        var health = await repository.CheckHealthAsync();
        Assert.True(health.Healthy, health.Detail);
        Assert.Equal(repository.Backend, health.Backend);
        Assert.Contains(repository.Backend, new[] { "memory", "postgres" });
    }

    [SkippableFact]
    public void Registered_pieces_are_available()
    {
        var (store, _) = NewStore(CreateRepository());
        var pieces = store.ListPieces();
        Assert.Contains(pieces, p => p.CertificateSerial == "SC-2026-0001" && p.PieceName == "Lunaria Solitaire");
        Assert.True(store.PieceCount >= 4);
    }

    [SkippableFact]
    public async Task Opened_ticket_and_history_survive_a_new_store_instance()
    {
        var repository = CreateRepository();
        var (store, _) = NewStore(repository);
        var opened = await Open(store, "SC-2026-0003", Fixtures.Seal3, "accidental_damage");
        Assert.True(opened.Succeeded, opened.Message);
        var reference = opened.Value!.Reference;

        Assert.True(store.Transition(reference, new TransitionRequest("start_review", "Checked in", "M. Okafor")).Succeeded);

        var (reloaded, _) = NewStore(repository);
        var ticket = reloaded.FindTicket(reference);
        Assert.NotNull(ticket);
        Assert.Equal("eligibility_review", ticket!.Status);
        Assert.Equal(2, ticket.History.Count);
        Assert.Equal("Checked in", ticket.History[1].Note);
        Assert.Equal("M. Okafor", ticket.History[1].Actor);
        Assert.Equal(opened.Value.Estimate.ListTotalUsd, ticket.Estimate.ListTotalUsd);
        Assert.Equal(opened.Value.Estimate.Lines.Count, ticket.Estimate.Lines.Count);
        Assert.Equal(opened.Value.Sla.DueOn, ticket.Sla.DueOn);
    }

    [SkippableFact]
    public async Task Ticket_references_continue_after_reload_and_duplicates_conflict()
    {
        var repository = CreateRepository();
        var (store, _) = NewStore(repository);
        var first = await Open(store, "SC-2026-0004", Fixtures.Seal4, "accidental_damage");
        Assert.True(first.Succeeded, first.Message);

        var (reloaded, _) = NewStore(repository);
        var duplicate = await Open(reloaded, "SC-2026-0004", Fixtures.Seal4, "accidental_damage");
        Assert.Equal(ServiceErrorKind.Conflict, duplicate.Kind);

        var next = await Open(reloaded, "SC-2026-0004", Fixtures.Seal4, "lost_stone", lines: new EstimateLineRequest("stone_reset"));
        Assert.True(next.Succeeded, next.Message);
        var firstSeq = int.Parse(first.Value!.Reference[^4..]);
        var nextSeq = int.Parse(next.Value!.Reference[^4..]);
        Assert.Equal(firstSeq + 1, nextSeq);
    }

    [SkippableFact]
    public async Task Approval_pause_and_entitlement_usage_are_persisted()
    {
        var repository = CreateRepository();
        var (store, clock) = NewStore(repository);
        var opened = await Open(store, "SC-2026-0001", Fixtures.Seal1, "resizing", lines: new EstimateLineRequest("resize", 1, -1m));
        Assert.True(opened.Succeeded, opened.Message);
        var r = opened.Value!.Reference;
        foreach (var action in new[] { "start_review", "issue_estimate" })
        {
            Assert.True(store.Transition(r, new TransitionRequest(action, null, null)).Succeeded);
        }

        // Make the resize chargeable? First resize is complimentary, so approve directly and complete.
        foreach (var action in new[] { "approve", "start_work", "submit_qc", "pass_qc", "complete" })
        {
            var moved = store.Transition(r, new TransitionRequest(action, null, null));
            Assert.True(moved.Succeeded, moved.Message);
        }

        var (reloaded, _) = NewStore(repository);
        var again = await reloaded.AssessEligibilityAsync(new EligibilityRequest("SC-2026-0001", Fixtures.Seal1, "resizing", SizeChange: 1m));
        Assert.Equal(Coverage.Chargeable, again.Value!.Coverage);
        Assert.Equal("completed", reloaded.FindTicket(r)!.Status);
        Assert.NotNull(reloaded.FindTicket(r)!.ClosedOn);
        _ = clock;
    }

    [SkippableFact]
    public async Task Awaiting_approval_pause_survives_reload()
    {
        var repository = CreateRepository();
        var (store, clock) = NewStore(repository);
        var opened = await Open(store, "SC-2026-0002", Fixtures.Seal2, "accidental_damage",
            lines: new EstimateLineRequest("rhodium_replate"));
        Assert.True(opened.Succeeded, opened.Message);
        Assert.True(opened.Value!.Estimate.ClientTotalUsd > 0);
        var r = opened.Value.Reference;
        Assert.True(store.Transition(r, new TransitionRequest("start_review", null, null)).Succeeded);
        Assert.True(store.Transition(r, new TransitionRequest("issue_estimate", null, null)).Succeeded);
        var waiting = store.Transition(r, new TransitionRequest("request_approval", null, null));
        Assert.True(waiting.Succeeded, waiting.Message);
        Assert.Equal("paused", waiting.Value!.Sla.State);

        clock.Now = Fixtures.Now.AddDays(3);
        var (reloaded, reloadedClock) = NewStore(repository);
        reloadedClock.Now = clock.Now;
        var ticket = reloaded.FindTicket(r)!;
        Assert.Equal("awaiting_approval", ticket.Status);
        Assert.Equal("paused", ticket.Sla.State);
        Assert.True(ticket.Sla.PausedBusinessDays > 0);

        var approved = reloaded.Transition(r, new TransitionRequest("approve", null, null));
        Assert.True(approved.Succeeded, approved.Message);
        Assert.Equal(ticket.Sla.PausedBusinessDays, approved.Value!.PausedBusinessDays);
    }

    [SkippableFact]
    public async Task Failed_operations_do_not_change_stored_state()
    {
        var repository = CreateRepository();
        var (store, _) = NewStore(repository);
        var before = store.TicketCount;
        var rejected = await store.OpenTicketAsync(new OpenTicketRequest("SC-2026-0004", Fixtures.WrongSeal, null, "wear_and_tear", "Clasp loose",
            [new EstimateLineRequest("polish_refinish")]));
        Assert.Equal(ServiceErrorKind.Unprocessable, rejected.Kind);
        Assert.Equal(before, store.TicketCount);
    }
}

public sealed class InMemoryAftercareRepositoryTests : AftercareRepositoryContractTests
{
    protected override IAftercareRepository CreateRepository() => new InMemoryAftercareRepository();

    [SkippableFact]
    public void Default_store_uses_memory_backend()
    {
        var (store, _) = Fixtures.NewStore();
        Assert.Equal("memory", store.StoreBackend);
    }
}
