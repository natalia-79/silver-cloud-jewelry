using System.Text.Json;
using Npgsql;
using NpgsqlTypes;
using SilverCloud.Aftercare.Api.Models;

namespace SilverCloud.Aftercare.Api.Services.Persistence;

/// <summary>
/// PostgreSQL-backed store. Every unit of work runs in a transaction that first takes a
/// transaction-scoped advisory lock, so ticket numbering, the one-open-ticket-per-issue rule, and
/// lifecycle transitions stay consistent across service replicas. State is loaded from the
/// aftercare tables (migrations 006 and 007) and changes are written back before commit.
/// </summary>
public sealed class PostgresAftercareRepository : IAftercareRepository, IAsyncDisposable
{
    /// <summary>Advisory lock key shared by all aftercare-claims instances ("SCAC").</summary>
    private const long AdvisoryLockKey = 0x53434143;

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private readonly NpgsqlDataSource _dataSource;

    public PostgresAftercareRepository(string connectionString)
    {
        var builder = new NpgsqlDataSourceBuilder(connectionString);
        _dataSource = builder.Build();
    }

    public string Backend => "postgres";

    public T Execute<T>(Func<AftercareState, T> work) =>
        ExecuteAsync(state => Task.FromResult(work(state))).GetAwaiter().GetResult();

    public async Task<T> ExecuteAsync<T>(Func<AftercareState, Task<T>> work, CancellationToken ct = default)
    {
        await using var connection = await _dataSource.OpenConnectionAsync(ct);
        await using var tx = await connection.BeginTransactionAsync(ct);

        await using (var lockCmd = new NpgsqlCommand("SELECT pg_advisory_xact_lock(@key)", connection, tx))
        {
            lockCmd.Parameters.AddWithValue("key", AdvisoryLockKey);
            await lockCmd.ExecuteNonQueryAsync(ct);
        }

        var loaded = await LoadAsync(connection, tx, ct);
        var result = await work(loaded.State);
        await SaveAsync(connection, tx, loaded, ct);
        await tx.CommitAsync(ct);
        return result;
    }

    public async Task<StoreHealth> CheckHealthAsync(CancellationToken ct = default)
    {
        try
        {
            await using var connection = await _dataSource.OpenConnectionAsync(ct);
            await using var cmd = new NpgsqlCommand(
                "SELECT to_regclass('aftercare_repair_tickets') IS NOT NULL AND to_regclass('aftercare_ticket_events') IS NOT NULL " +
                "AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'aftercare_repair_tickets' AND column_name = 'estimate_snapshot')",
                connection);
            var ready = (bool)(await cmd.ExecuteScalarAsync(ct) ?? false);
            return ready
                ? new StoreHealth(Backend, true, null)
                : new StoreHealth(Backend, false, "Aftercare schema is missing; apply migrations 006 and 007.");
        }
        catch (Exception ex) when (ex is NpgsqlException or TimeoutException or InvalidOperationException)
        {
            return new StoreHealth(Backend, false, "PostgreSQL is unreachable.");
        }
    }

    /// <summary>Fails fast at startup when the database or schema is unavailable.</summary>
    public async Task EnsureReadyAsync(CancellationToken ct = default)
    {
        var health = await CheckHealthAsync(ct);
        if (!health.Healthy)
        {
            throw new InvalidOperationException($"Aftercare PostgreSQL store is not ready: {health.Detail}");
        }
    }

    public ValueTask DisposeAsync() => _dataSource.DisposeAsync();

    private sealed class Loaded
    {
        public AftercareState State { get; } = new();
        public Dictionary<string, string> OriginalTickets { get; } = new(StringComparer.OrdinalIgnoreCase);
        public Dictionary<string, string> OriginalEntitlements { get; } = new(StringComparer.OrdinalIgnoreCase);
    }

    private static async Task<Loaded> LoadAsync(NpgsqlConnection connection, NpgsqlTransaction tx, CancellationToken ct)
    {
        var loaded = new Loaded();
        var state = loaded.State;

        await using (var cmd = new NpgsqlCommand(
            """
            SELECT p.certificate_serial, p.piece_id, COALESCE(c.name, pc.piece_name, p.piece_id), p.piece_type, p.metal_id,
                   p.purchase_date, p.verification_seal, p.client_ref, p.lifetime_care,
                   p.complimentary_resize_used, p.last_complimentary_wear_care
            FROM aftercare_registered_pieces p
            LEFT JOIN catalog_pieces c ON c.id = p.piece_id
            LEFT JOIN provenance_certificates pc ON pc.serial = p.certificate_serial
            """, connection, tx))
        await using (var reader = await cmd.ExecuteReaderAsync(ct))
        {
            while (await reader.ReadAsync(ct))
            {
                var serial = reader.GetString(0);
                state.Pieces[serial] = new RegisteredPiece(
                    serial, reader.GetString(1), reader.GetString(2), reader.GetString(3), reader.GetString(4),
                    reader.GetFieldValue<DateOnly>(5), reader.GetString(6).Trim(), reader.GetString(7), reader.GetBoolean(8));
                var resizeUsed = reader.GetBoolean(9);
                var lastWear = reader.IsDBNull(10) ? (DateOnly?)null : reader.GetFieldValue<DateOnly>(10);
                if (resizeUsed) state.ComplimentaryResizeUsed.Add(serial);
                if (lastWear is { } wear) state.LastWearCare[serial] = wear;
                loaded.OriginalEntitlements[serial] = EntitlementKey(resizeUsed, lastWear);
            }
        }

        var lines = new Dictionary<string, List<EstimateLine>>(StringComparer.OrdinalIgnoreCase);
        await using (var cmd = new NpgsqlCommand(
            """
            SELECT l.reference, l.operation_code, COALESCE(o.display_name, l.operation_code), l.quantity, l.size_change,
                   l.list_price_usd, l.covered_usd, COALESCE(o.bench_days, 1)
            FROM aftercare_estimate_lines l
            LEFT JOIN aftercare_repair_operations o ON o.code = l.operation_code
            ORDER BY l.reference, l.line_no, l.id
            """, connection, tx))
        await using (var reader = await cmd.ExecuteReaderAsync(ct))
        {
            while (await reader.ReadAsync(ct))
            {
                var reference = reader.GetString(0);
                var code = reader.GetString(1);
                var qty = (int)reader.GetInt16(3);
                                var list = reader.GetDecimal(5);
                var covered = reader.GetDecimal(6);
                if (!lines.TryGetValue(reference, out var list1)) lines[reference] = list1 = [];
                list1.Add(new EstimateLine(code, reader.GetString(2), qty, qty == 0 ? list : Math.Round(list / qty, 2),
                    list, covered, list - covered, reader.GetInt16(7), ""));
            }
        }

        var pending = new List<(RepairTicket Ticket, string? Snapshot, bool SealVerified, string Source)>();
        await using (var cmd = new NpgsqlCommand(
            """
            SELECT t.reference, t.certificate_serial, p.piece_id, t.client_ref, t.issue_type, t.description, t.priority, t.coverage,
                   t.status, t.received_on, t.list_total_usd, t.covered_total_usd, t.client_total_usd,
                   t.approval_paused_on, t.paused_business_days, t.ready_on, t.closed_on,
                   t.estimate_snapshot::text, t.seal_verified, t.verification_source, p.metal_id, p.lifetime_care
            FROM aftercare_repair_tickets t
            JOIN aftercare_registered_pieces p ON p.certificate_serial = t.certificate_serial
            """, connection, tx))
        await using (var reader = await cmd.ExecuteReaderAsync(ct))
        {
            while (await reader.ReadAsync(ct))
            {
                var reference = reader.GetString(0);
                var serial = reader.GetString(1);
                var issue = reader.GetString(4);
                var priority = reader.GetString(6);
                var coverage = reader.GetString(7);
                var receivedOn = reader.GetFieldValue<DateOnly>(9);
                var snapshot = reader.IsDBNull(17) ? null : reader.GetString(17);

                CostEstimate estimate;
                if (snapshot is not null)
                {
                    estimate = JsonSerializer.Deserialize<CostEstimate>(snapshot, JsonOptions)
                        ?? throw new InvalidOperationException($"Ticket {reference} has an unreadable estimate snapshot.");
                }
                else
                {
                    // Rows written before migration 007 (for example seed data) have no snapshot; rebuild a faithful estimate.
                    var ticketLines = lines.GetValueOrDefault(reference) ?? [];
                    var bench = ticketLines.Count == 0 ? 1 : ticketLines.Max(l => l.BenchDays) + (ticketLines.Count - 1);
                    if (priority == Priorities.BridalRush) bench = Math.Max(1, bench - 2);
                    else if (priority == Priorities.PriorityVault) bench = Math.Max(1, bench - 1);
                    var sealVerified = reader.GetBoolean(18);
                    var decision = new EligibilityDecision(serial, issue, coverage, sealVerified, reader.GetString(19),
                        reader.GetBoolean(21), [], receivedOn);
                    estimate = new CostEstimate(serial, reader.GetString(20), issue, coverage, priority, ticketLines,
                        reader.GetDecimal(10), reader.GetDecimal(11), reader.GetDecimal(12), bench,
                        BusinessCalendar.AddBusinessDays(receivedOn, bench), decision);
                }

                var ticket = new RepairTicket
                {
                    Reference = reference,
                    CertificateSerial = serial,
                    PieceId = reader.GetString(2),
                    ClientRef = reader.GetString(3),
                    IssueType = issue,
                    Description = reader.GetString(5),
                    Priority = priority,
                    Coverage = coverage,
                    Status = reader.GetString(8),
                    ReceivedOn = receivedOn,
                    Estimate = estimate,
                    ApprovalPausedOn = reader.IsDBNull(13) ? null : reader.GetFieldValue<DateOnly>(13),
                    PausedBusinessDays = reader.GetInt16(14),
                    ReadyOn = reader.IsDBNull(15) ? null : reader.GetFieldValue<DateOnly>(15),
                    ClosedOn = reader.IsDBNull(16) ? null : reader.GetFieldValue<DateOnly>(16),
                };
                state.Tickets[reference] = ticket;
                pending.Add((ticket, snapshot, reader.GetBoolean(18), reader.GetString(19)));

                var suffix = reference.Length >= 4 && int.TryParse(reference[^4..], out var n) ? n : 0;
                state.Sequence = Math.Max(state.Sequence, suffix);
            }
        }

        await using (var cmd = new NpgsqlCommand(
            """
            SELECT reference, sequence_no, from_status, to_status, action, actor, note, occurred_at
            FROM aftercare_ticket_events
            ORDER BY reference, sequence_no
            """, connection, tx))
        await using (var reader = await cmd.ExecuteReaderAsync(ct))
        {
            while (await reader.ReadAsync(ct))
            {
                if (!state.Tickets.TryGetValue(reader.GetString(0), out var ticket)) continue;
                ticket.History.Add(new TicketEvent(
                    reader.GetInt16(1),
                    reader.IsDBNull(2) ? null : reader.GetString(2),
                    reader.GetString(3),
                    reader.GetString(4),
                    reader.GetString(5),
                    reader.IsDBNull(6) ? null : reader.GetString(6),
                    DateTime.SpecifyKind(reader.GetFieldValue<DateTime>(7), DateTimeKind.Utc)));
            }
        }

        foreach (var (ticket, _, _, _) in pending)
        {
            loaded.OriginalTickets[ticket.Reference] = Fingerprint(ticket);
        }

        return loaded;
    }

    private static async Task SaveAsync(NpgsqlConnection connection, NpgsqlTransaction tx, Loaded loaded, CancellationToken ct)
    {
        var state = loaded.State;

        foreach (var ticket in state.Tickets.Values)
        {
            var fingerprint = Fingerprint(ticket);
            var exists = loaded.OriginalTickets.TryGetValue(ticket.Reference, out var original);
            if (exists && original == fingerprint) continue;

            var sla = AftercareStore.ComputeSla(ticket, ticket.History.Count > 0 ? ticket.History[^1].OccurredAt : DateTimeOffset.UtcNow);
            await using (var cmd = new NpgsqlCommand(
                exists
                    ? """
                      UPDATE aftercare_repair_tickets SET
                          status = @status, sla_due_on = @due, paused_business_days = @paused, approval_paused_on = @paused_on,
                          ready_on = @ready, closed_on = @closed
                      WHERE reference = @reference
                      """
                    : """
                      INSERT INTO aftercare_repair_tickets (
                          reference, certificate_serial, client_ref, issue_type, description, priority, coverage, seal_verified,
                          verification_source, status, list_total_usd, covered_total_usd, client_total_usd, received_on, sla_due_on,
                          paused_business_days, approval_paused_on, ready_on, closed_on, estimate_snapshot)
                      VALUES (
                          @reference, @serial, @client, @issue, @description, @priority, @coverage, @seal_verified,
                          @source, @status, @list, @covered, @client_total, @received, @due,
                          @paused, @paused_on, @ready, @closed, @snapshot)
                      """, connection, tx))
            {
                cmd.Parameters.AddWithValue("reference", ticket.Reference);
                cmd.Parameters.AddWithValue("status", ticket.Status);
                cmd.Parameters.AddWithValue("due", sla.DueOn);
                cmd.Parameters.AddWithValue("paused", (short)ticket.PausedBusinessDays);
                AddNullable(cmd, "paused_on", NpgsqlDbType.Date, ticket.ApprovalPausedOn);
                AddNullable(cmd, "ready", NpgsqlDbType.Date, ticket.ReadyOn);
                AddNullable(cmd, "closed", NpgsqlDbType.Date, ticket.ClosedOn);
                if (!exists)
                {
                    cmd.Parameters.AddWithValue("serial", ticket.CertificateSerial);
                    cmd.Parameters.AddWithValue("client", ticket.ClientRef);
                    cmd.Parameters.AddWithValue("issue", ticket.IssueType);
                    cmd.Parameters.AddWithValue("description", ticket.Description);
                    cmd.Parameters.AddWithValue("priority", ticket.Priority);
                    cmd.Parameters.AddWithValue("coverage", ticket.Coverage);
                    cmd.Parameters.AddWithValue("seal_verified", ticket.Estimate.Eligibility.SealVerified);
                    cmd.Parameters.AddWithValue("source", ticket.Estimate.Eligibility.VerificationSource);
                    cmd.Parameters.AddWithValue("list", ticket.Estimate.ListTotalUsd);
                    cmd.Parameters.AddWithValue("covered", ticket.Estimate.CoveredTotalUsd);
                    cmd.Parameters.AddWithValue("client_total", ticket.Estimate.ClientTotalUsd);
                    cmd.Parameters.AddWithValue("received", ticket.ReceivedOn);
                    cmd.Parameters.Add(new NpgsqlParameter("snapshot", NpgsqlDbType.Jsonb)
                    {
                        Value = JsonSerializer.Serialize(ticket.Estimate, JsonOptions),
                    });
                }
                await cmd.ExecuteNonQueryAsync(ct);
            }

            if (!exists)
            {
                var lineNo = 0;
                foreach (var line in ticket.Estimate.Lines)
                {
                    lineNo++;
                    await using var cmd = new NpgsqlCommand(
                        """
                        INSERT INTO aftercare_estimate_lines (reference, line_no, operation_code, quantity, size_change, list_price_usd, covered_usd)
                        VALUES (@reference, @line_no, @code, @qty, @size, @list, @covered)
                        """, connection, tx);
                    cmd.Parameters.AddWithValue("reference", ticket.Reference);
                    cmd.Parameters.AddWithValue("line_no", (short)lineNo);
                    cmd.Parameters.AddWithValue("code", line.Operation);
                    cmd.Parameters.AddWithValue("qty", (short)line.Quantity);
                    cmd.Parameters.AddWithValue("size", SizeChangeFor(ticket, line, lineNo));
                    cmd.Parameters.AddWithValue("list", line.ListPriceUsd);
                    cmd.Parameters.AddWithValue("covered", line.CoveredUsd);
                    await cmd.ExecuteNonQueryAsync(ct);
                }
            }

            foreach (var ev in ticket.History)
            {
                await using var cmd = new NpgsqlCommand(
                    """
                    INSERT INTO aftercare_ticket_events (reference, sequence_no, from_status, to_status, action, actor, note, occurred_at)
                    VALUES (@reference, @seq, @from, @to, @action, @actor, @note, @at)
                    ON CONFLICT (reference, sequence_no) DO NOTHING
                    """, connection, tx);
                cmd.Parameters.AddWithValue("reference", ticket.Reference);
                cmd.Parameters.AddWithValue("seq", (short)ev.Sequence);
                AddNullable(cmd, "from", NpgsqlDbType.Varchar, ev.FromStatus);
                cmd.Parameters.AddWithValue("to", ev.ToStatus);
                cmd.Parameters.AddWithValue("action", ev.Action);
                cmd.Parameters.AddWithValue("actor", ev.Actor);
                AddNullable(cmd, "note", NpgsqlDbType.Varchar, ev.Note);
                cmd.Parameters.AddWithValue("at", ev.OccurredAt.UtcDateTime);
                await cmd.ExecuteNonQueryAsync(ct);
            }
        }

        foreach (var serial in state.Pieces.Keys)
        {
            var resizeUsed = state.ComplimentaryResizeUsed.Contains(serial);
            var lastWear = state.LastWearCare.TryGetValue(serial, out var wear) ? wear : (DateOnly?)null;
            var key = EntitlementKey(resizeUsed, lastWear);
            if (loaded.OriginalEntitlements.TryGetValue(serial, out var original) && original == key) continue;

            await using var cmd = new NpgsqlCommand(
                """
                UPDATE aftercare_registered_pieces
                SET complimentary_resize_used = @resize, last_complimentary_wear_care = @wear
                WHERE certificate_serial = @serial
                """, connection, tx);
            cmd.Parameters.AddWithValue("resize", resizeUsed);
            AddNullable(cmd, "wear", NpgsqlDbType.Date, lastWear);
            cmd.Parameters.AddWithValue("serial", serial);
            await cmd.ExecuteNonQueryAsync(ct);
        }
    }

    // Estimate lines keep the requested size change (resize only) so relational consumers see the quoted sizing.
    private static decimal SizeChangeFor(RepairTicket ticket, EstimateLine line, int lineNo) =>
        ticket.LineSizeChanges is not null && lineNo - 1 < ticket.LineSizeChanges.Count ? ticket.LineSizeChanges[lineNo - 1] : 0m;

    private static string Fingerprint(RepairTicket t) =>
        string.Join('|', t.Status, t.PausedBusinessDays, t.ApprovalPausedOn, t.ReadyOn, t.ClosedOn, t.History.Count);

    private static string EntitlementKey(bool resizeUsed, DateOnly? lastWear) => $"{resizeUsed}|{lastWear:yyyy-MM-dd}";

    private static void AddNullable<T>(NpgsqlCommand cmd, string name, NpgsqlDbType type, T? value) where T : struct =>
        cmd.Parameters.Add(new NpgsqlParameter(name, type) { Value = value.HasValue ? value.Value : DBNull.Value });

    private static void AddNullable(NpgsqlCommand cmd, string name, NpgsqlDbType type, string? value) =>
        cmd.Parameters.Add(new NpgsqlParameter(name, type) { Value = (object?)value ?? DBNull.Value });
}
