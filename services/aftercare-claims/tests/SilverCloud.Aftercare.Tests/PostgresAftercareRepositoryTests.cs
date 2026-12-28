using Npgsql;
using SilverCloud.Aftercare.Api.Models;
using SilverCloud.Aftercare.Api.Services;
using SilverCloud.Aftercare.Api.Services.Persistence;
using Xunit;

namespace SilverCloud.Aftercare.Tests;

/// <summary>
/// Runs the repository contract against PostgreSQL when <c>AFTERCARE_TEST_CONNECTION_STRING</c> points at a
/// database initialised with migrations 001-007 and their seeds. Skipped otherwise.
/// </summary>
public sealed class PostgresAftercareRepositoryTests : AftercareRepositoryContractTests
{
    internal const string EnvVar = "AFTERCARE_TEST_CONNECTION_STRING";

    internal static string? ConnectionString =>
        Environment.GetEnvironmentVariable(EnvVar) is { Length: > 0 } cs ? cs : null;

    protected override IAftercareRepository CreateRepository()
    {
        var cs = ConnectionString;
        Skip.If(cs is null, $"{EnvVar} is not set.");
        ResetDatabase(cs!);
        return new PostgresAftercareRepository(cs!);
    }

    /// <summary>Returns the database to the seeded state so each test starts from the same data.</summary>
    internal static void ResetDatabase(string cs)
    {
        using var connection = new NpgsqlConnection(cs);
        connection.Open();
        using var cmd = new NpgsqlCommand(
            """
            DELETE FROM aftercare_repair_tickets WHERE reference > 'SC-AC-2026-0004';
            UPDATE aftercare_registered_pieces SET complimentary_resize_used = FALSE, last_complimentary_wear_care = NULL;
            """, connection);
        cmd.ExecuteNonQuery();
    }

    [SkippableFact]
    public void Seeded_tickets_load_with_history_and_approval_pause()
    {
        var cs = ConnectionString;
        Skip.If(cs is null, $"{EnvVar} is not set.");
        ResetDatabase(cs!);
        var store = new AftercareStore(new RegistryProvenanceVerifier(), new FixedClock(Fixtures.Now), new PostgresAftercareRepository(cs!));

        Assert.Equal("postgres", store.StoreBackend);
        var waiting = store.FindTicket("SC-AC-2026-0002");
        Assert.NotNull(waiting);
        Assert.Equal("awaiting_approval", waiting!.Status);
        Assert.Equal("paused", waiting.Sla.State);
        Assert.Equal(4, waiting.History.Count);

        var done = store.FindTicket("sc-ac-2026-0004");
        Assert.NotNull(done);
        Assert.Equal("completed", done!.Status);
        Assert.Equal(8, done.History.Count);
    }

    [SkippableFact]
    public async Task Concurrent_opens_for_the_same_piece_and_issue_create_one_ticket()
    {
        var cs = ConnectionString;
        Skip.If(cs is null, $"{EnvVar} is not set.");
        ResetDatabase(cs!);

        // Two repositories stand in for two service replicas sharing the database.
        var stores = new[]
        {
            new AftercareStore(new RegistryProvenanceVerifier(), new FixedClock(Fixtures.Now), new PostgresAftercareRepository(cs!)),
            new AftercareStore(new RegistryProvenanceVerifier(), new FixedClock(Fixtures.Now), new PostgresAftercareRepository(cs!)),
        };

        var attempts = Enumerable.Range(0, 8).Select(i => Task.Run(() => stores[i % 2].OpenTicketAsync(
            new OpenTicketRequest("SC-2026-0003", Fixtures.Seal3, null, "lost_stone", "Centre stone is missing.",
                [new EstimateLineRequest("stone_reset")])))).ToArray();
        var results = await Task.WhenAll(attempts);

        Assert.Single(results, r => r.Succeeded);
        Assert.All(results.Where(r => !r.Succeeded), r => Assert.Equal(ServiceErrorKind.Conflict, r.Kind));
        Assert.Single(stores[0].ListTickets(null, null, null), t => t.CertificateSerial == "SC-2026-0003" && t.IssueType == "lost_stone");
    }

    [SkippableFact]
    public async Task Health_reports_unavailable_database()
    {
        Skip.If(ConnectionString is null, $"{EnvVar} is not set.");
        await using var repository = new PostgresAftercareRepository(
            "Host=127.0.0.1;Port=1;Database=missing;Username=nobody;Password=nobody;Timeout=2");
        var health = await repository.CheckHealthAsync();
        Assert.False(health.Healthy);
        Assert.Equal("postgres", health.Backend);
    }
}
