using System.Text.RegularExpressions;
using SilverCloud.Aftercare.Api.Models;

namespace SilverCloud.Aftercare.Api.Services;

/// <summary>In-memory aftercare registry, estimator, and repair ticket workflow.</summary>
public sealed partial class AftercareStore
{
    private readonly object _gate = new();
    private readonly Dictionary<string, RegisteredPiece> _pieces = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, RepairTicket> _tickets = new(StringComparer.OrdinalIgnoreCase);
    private readonly Dictionary<string, DateOnly> _lastWearCare = new(StringComparer.OrdinalIgnoreCase);
    private readonly HashSet<string> _complimentaryResizeUsed = new(StringComparer.OrdinalIgnoreCase);
    private readonly IProvenanceVerifier _verifier;
    private readonly TimeProvider _clock;
    private int _sequence;

    [GeneratedRegex("^SC-[0-9]{4}-[0-9]{4}$")]
    private static partial Regex SerialPattern();

    public AftercareStore(IProvenanceVerifier verifier, TimeProvider clock)
    {
        _verifier = verifier;
        _clock = clock;
        Seed();
    }

    public DateOnly Today => DateOnly.FromDateTime(_clock.GetUtcNow().UtcDateTime);

    public int PieceCount { get { lock (_gate) return _pieces.Count; } }

    public int TicketCount { get { lock (_gate) return _tickets.Count; } }

    public IReadOnlyList<RegisteredPiece> ListPieces()
    {
        lock (_gate) return _pieces.Values.OrderBy(p => p.CertificateSerial, StringComparer.Ordinal).ToList();
    }

    public async Task<ServiceResult<EligibilityDecision>> AssessEligibilityAsync(EligibilityRequest request, CancellationToken ct = default)
    {
        var issue = IssueTypes.Normalize(request.IssueType);
        if (issue is null)
        {
            return ServiceResult<EligibilityDecision>.Fail(ServiceErrorKind.Validation,
                $"issueType must be one of: {string.Join(", ", IssueTypes.All)}.");
        }

        var lookup = LookupPiece(request.CertificateSerial);
        if (!lookup.Succeeded) return ServiceResult<EligibilityDecision>.Fail(lookup.Kind, lookup.Message!);

        var decision = await DecideAsync(lookup.Value!, request.VerificationSeal, issue, request.ThirdPartyRepair, request.SizeChange, request.AsOf ?? Today, ct);
        return ServiceResult<EligibilityDecision>.Ok(decision);
    }

    public async Task<ServiceResult<CostEstimate>> EstimateAsync(EstimateRequest request, CancellationToken ct = default)
    {
        var issue = IssueTypes.Normalize(request.IssueType);
        if (issue is null)
        {
            return ServiceResult<CostEstimate>.Fail(ServiceErrorKind.Validation,
                $"issueType must be one of: {string.Join(", ", IssueTypes.All)}.");
        }

        var priority = Priorities.Normalize(request.Priority);
        if (priority is null)
        {
            return ServiceResult<CostEstimate>.Fail(ServiceErrorKind.Validation,
                $"priority must be one of: {string.Join(", ", Priorities.SlaBusinessDays.Keys)}.");
        }

        var lookup = LookupPiece(request.CertificateSerial);
        if (!lookup.Succeeded) return ServiceResult<CostEstimate>.Fail(lookup.Kind, lookup.Message!);
        var piece = lookup.Value!;

        var lines = ValidateLines(piece, request.Lines);
        if (!lines.Succeeded) return ServiceResult<CostEstimate>.Fail(lines.Kind, lines.Message!);

        var asOf = request.AsOf ?? Today;
        var sizeChange = lines.Value!.Where(l => l.Operation!.Trim().Equals("resize", StringComparison.OrdinalIgnoreCase)).Sum(l => l.SizeChange);
        var decision = await DecideAsync(piece, request.VerificationSeal, issue, request.ThirdPartyRepair, sizeChange, asOf, ct);
        return ServiceResult<CostEstimate>.Ok(BuildEstimate(piece, issue, priority, lines.Value!, decision, asOf));
    }

    public async Task<ServiceResult<RepairTicketView>> OpenTicketAsync(OpenTicketRequest request, CancellationToken ct = default)
    {
        var issue = IssueTypes.Normalize(request.IssueType);
        if (issue is null)
        {
            return ServiceResult<RepairTicketView>.Fail(ServiceErrorKind.Validation,
                $"issueType must be one of: {string.Join(", ", IssueTypes.All)}.");
        }

        var priority = Priorities.Normalize(request.Priority);
        if (priority is null)
        {
            return ServiceResult<RepairTicketView>.Fail(ServiceErrorKind.Validation,
                $"priority must be one of: {string.Join(", ", Priorities.SlaBusinessDays.Keys)}.");
        }

        if (string.IsNullOrWhiteSpace(request.Description) || request.Description.Trim().Length > 500)
        {
            return ServiceResult<RepairTicketView>.Fail(ServiceErrorKind.Validation, "description is required and must be at most 500 characters.");
        }

        var lookup = LookupPiece(request.CertificateSerial);
        if (!lookup.Succeeded) return ServiceResult<RepairTicketView>.Fail(lookup.Kind, lookup.Message!);
        var piece = lookup.Value!;

        var lines = ValidateLines(piece, request.Lines);
        if (!lines.Succeeded) return ServiceResult<RepairTicketView>.Fail(lines.Kind, lines.Message!);

        var receivedOn = request.ReceivedOn ?? Today;
        if (receivedOn > Today)
        {
            return ServiceResult<RepairTicketView>.Fail(ServiceErrorKind.Validation, "receivedOn cannot be in the future.");
        }

        var sizeChange = lines.Value!.Where(l => l.Operation!.Trim().Equals("resize", StringComparison.OrdinalIgnoreCase)).Sum(l => l.SizeChange);
        var decision = await DecideAsync(piece, request.VerificationSeal, issue, request.ThirdPartyRepair, sizeChange, receivedOn, ct);
        if (decision.Coverage == Coverage.Ineligible)
        {
            return ServiceResult<RepairTicketView>.Fail(ServiceErrorKind.Unprocessable,
                "Certificate could not be authenticated against the provenance record: " + string.Join(" ", decision.Reasons));
        }

        var estimate = BuildEstimate(piece, issue, priority, lines.Value!, decision, receivedOn);

        lock (_gate)
        {
            var open = _tickets.Values.FirstOrDefault(t =>
                string.Equals(t.CertificateSerial, piece.CertificateSerial, StringComparison.OrdinalIgnoreCase) &&
                t.IssueType == issue && !RepairLifecycle.IsTerminal(t.Status));
            if (open is not null)
            {
                return ServiceResult<RepairTicketView>.Fail(ServiceErrorKind.Conflict,
                    $"Ticket {open.Reference} is already open for {piece.CertificateSerial} ({issue}).");
            }

            _sequence++;
            var ticket = new RepairTicket
            {
                Reference = $"SC-AC-{receivedOn.Year}-{_sequence:D4}",
                CertificateSerial = piece.CertificateSerial,
                PieceId = piece.PieceId,
                ClientRef = string.IsNullOrWhiteSpace(request.ClientRef) ? piece.ClientRef : request.ClientRef.Trim(),
                IssueType = issue,
                Description = request.Description.Trim(),
                Priority = priority,
                Coverage = decision.Coverage,
                Status = RepairLifecycle.Received,
                ReceivedOn = receivedOn,
                Estimate = estimate,
            };
            ticket.History.Add(new TicketEvent(1, null, RepairLifecycle.Received, "open", "client", null, At(receivedOn)));
            _tickets[ticket.Reference] = ticket;
            return ServiceResult<RepairTicketView>.Ok(View(ticket, _clock.GetUtcNow()));
        }
    }

    public ServiceResult<RepairTicketView> Transition(string reference, TransitionRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Action))
        {
            return ServiceResult<RepairTicketView>.Fail(ServiceErrorKind.Validation, "action is required.");
        }

        var action = RepairLifecycle.NormalizeAction(request.Action);
        var on = request.On ?? Today;
        if (on > Today)
        {
            return ServiceResult<RepairTicketView>.Fail(ServiceErrorKind.Validation, "on cannot be in the future.");
        }

        lock (_gate)
        {
            if (!_tickets.TryGetValue(reference.Trim(), out var ticket))
            {
                return ServiceResult<RepairTicketView>.Fail(ServiceErrorKind.NotFound, $"Ticket '{reference}' was not found.");
            }

            var lastDate = DateOnly.FromDateTime(ticket.History[^1].OccurredAt.UtcDateTime);
            if (on < lastDate)
            {
                return ServiceResult<RepairTicketView>.Fail(ServiceErrorKind.Validation,
                    $"on cannot be earlier than the previous event ({lastDate:yyyy-MM-dd}).");
            }

            var next = RepairLifecycle.Next(ticket.Status, action);
            if (next is null)
            {
                var allowed = RepairLifecycle.AllowedActions(ticket.Status);
                var hint = allowed.Count == 0 ? "the ticket is closed" : "allowed actions: " + string.Join(", ", allowed);
                return ServiceResult<RepairTicketView>.Fail(ServiceErrorKind.Conflict,
                    $"Action '{action}' is not valid while ticket {ticket.Reference} is '{ticket.Status}' ({hint}).");
            }

            var clientPays = ticket.Estimate.ClientTotalUsd;
            if (ticket.Status == RepairLifecycle.EstimateIssued && action == "approve" && clientPays > 0)
            {
                return ServiceResult<RepairTicketView>.Fail(ServiceErrorKind.Conflict,
                    $"Estimate has a client balance of {clientPays:0.00} USD; use request_approval and record the client's approval.");
            }
            if (ticket.Status == RepairLifecycle.EstimateIssued && action == "request_approval" && clientPays == 0)
            {
                return ServiceResult<RepairTicketView>.Fail(ServiceErrorKind.Conflict,
                    "Estimate is fully covered; approve it directly.");
            }

            var from = ticket.Status;
            if (next == RepairLifecycle.AwaitingApproval)
            {
                ticket.ApprovalPausedOn = on;
            }
            if (from == RepairLifecycle.AwaitingApproval && ticket.ApprovalPausedOn is { } pausedOn)
            {
                ticket.PausedBusinessDays += BusinessCalendar.BusinessDaysBetween(pausedOn, on);
                ticket.ApprovalPausedOn = null;
            }
            if (next == RepairLifecycle.ReadyForCollection)
            {
                ticket.ReadyOn = on;
            }
            if (RepairLifecycle.IsTerminal(next))
            {
                ticket.ClosedOn = on;
            }

            ticket.Status = next;
            ticket.History.Add(new TicketEvent(ticket.History.Count + 1, from, next, action,
                string.IsNullOrWhiteSpace(request.Actor) ? "atelier" : request.Actor.Trim(),
                string.IsNullOrWhiteSpace(request.Note) ? null : request.Note.Trim(), At(on)));

            if (next == RepairLifecycle.Completed)
            {
                RecordEntitlementUse(ticket, on);
            }

            return ServiceResult<RepairTicketView>.Ok(View(ticket, _clock.GetUtcNow()));
        }
    }

    public IReadOnlyList<RepairTicketView> ListTickets(string? status, string? priority, string? slaState)
    {
        lock (_gate)
        {
            var now = _clock.GetUtcNow();
            return _tickets.Values
                .Where(t => status is null || t.Status == status)
                .Where(t => priority is null || t.Priority == priority)
                .Select(t => View(t, now))
                .Where(v => slaState is null || v.Sla.State == slaState)
                .OrderBy(v => v.Reference, StringComparer.Ordinal)
                .ToList();
        }
    }

    public RepairTicketView? FindTicket(string reference)
    {
        lock (_gate)
        {
            return _tickets.TryGetValue(reference.Trim(), out var t) ? View(t, _clock.GetUtcNow()) : null;
        }
    }

    public object SlaSummary()
    {
        lock (_gate)
        {
            var now = _clock.GetUtcNow();
            var views = _tickets.Values.Select(t => View(t, now)).ToList();
            var groups = views.GroupBy(v => v.Sla.State).ToDictionary(g => g.Key, g => g.Count());
            return new
            {
                evaluatedAt = now,
                total = views.Count,
                byState = new
                {
                    onTrack = groups.GetValueOrDefault("on_track"),
                    atRisk = groups.GetValueOrDefault("at_risk"),
                    breached = groups.GetValueOrDefault("breached"),
                    paused = groups.GetValueOrDefault("paused"),
                    met = groups.GetValueOrDefault("met"),
                    missed = groups.GetValueOrDefault("missed"),
                    closed = groups.GetValueOrDefault("closed"),
                },
                attention = views.Where(v => v.Sla.State is "at_risk" or "breached")
                    .OrderBy(v => v.Sla.DueOn)
                    .Select(v => new { v.Reference, v.Status, v.Priority, v.Sla.DueOn, v.Sla.State, v.Sla.BusinessDaysRemaining })
                    .ToList(),
            };
        }
    }

    private ServiceResult<RegisteredPiece> LookupPiece(string? serial)
    {
        if (string.IsNullOrWhiteSpace(serial) || !SerialPattern().IsMatch(serial.Trim()))
        {
            return ServiceResult<RegisteredPiece>.Fail(ServiceErrorKind.Validation,
                "certificateSerial is required and must match SC-YYYY-NNNN.");
        }

        lock (_gate)
        {
            return _pieces.TryGetValue(serial.Trim(), out var piece)
                ? ServiceResult<RegisteredPiece>.Ok(piece)
                : ServiceResult<RegisteredPiece>.Fail(ServiceErrorKind.NotFound, $"No registered piece for certificate '{serial.Trim()}'.");
        }
    }

    private async Task<EligibilityDecision> DecideAsync(RegisteredPiece piece, string? seal, string issue, bool thirdParty, decimal sizeChange, DateOnly asOf, CancellationToken ct)
    {
        var check = await _verifier.VerifyAsync(piece, seal?.Trim(), ct);
        if (!check.Verified)
        {
            return new EligibilityDecision(piece.CertificateSerial, issue, Coverage.Ineligible, false, check.Source,
                false, [check.Reason ?? "Certificate seal could not be verified."], asOf);
        }

        DateOnly? lastWear;
        bool resizeUsed;
        lock (_gate)
        {
            lastWear = _lastWearCare.TryGetValue(piece.CertificateSerial, out var d) ? d : null;
            resizeUsed = _complimentaryResizeUsed.Contains(piece.CertificateSerial);
        }

        var outcome = WarrantyPolicy.Evaluate(piece, issue, thirdParty, sizeChange, asOf, lastWear);
        var reasons = outcome.Reasons.ToList();
        var coverage = outcome.Coverage;
        if (issue == IssueTypes.Resizing && resizeUsed && coverage != Coverage.Chargeable)
        {
            coverage = Coverage.Chargeable;
            reasons.Clear();
            reasons.Add("The complimentary first resize has already been used for this piece.");
        }

        return new EligibilityDecision(piece.CertificateSerial, issue, coverage, true, check.Source, piece.LifetimeCare, reasons, asOf);
    }

    private static ServiceResult<List<EstimateLineRequest>> ValidateLines(RegisteredPiece piece, IReadOnlyList<EstimateLineRequest>? lines)
    {
        if (lines is null || lines.Count == 0)
        {
            return ServiceResult<List<EstimateLineRequest>>.Fail(ServiceErrorKind.Validation, "lines must contain at least one repair operation.");
        }
        if (lines.Count > 12)
        {
            return ServiceResult<List<EstimateLineRequest>>.Fail(ServiceErrorKind.Validation, "lines may contain at most 12 operations.");
        }

        foreach (var line in lines)
        {
            var op = RepairCatalog.Find(line.Operation);
            if (op is null)
            {
                return ServiceResult<List<EstimateLineRequest>>.Fail(ServiceErrorKind.Validation,
                    $"Unknown repair operation '{line.Operation}'. Known operations: {string.Join(", ", RepairCatalog.Operations.Select(o => o.Code))}.");
            }
            if (line.Quantity < 1 || line.Quantity > 20)
            {
                return ServiceResult<List<EstimateLineRequest>>.Fail(ServiceErrorKind.Validation, $"quantity for '{op.Code}' must be between 1 and 20.");
            }
            if (!op.ApplicablePieceTypes.Contains(piece.PieceType))
            {
                return ServiceResult<List<EstimateLineRequest>>.Fail(ServiceErrorKind.Validation,
                    $"'{op.Code}' is not offered for {piece.PieceType} pieces.");
            }
            if (op.Code == "resize")
            {
                var change = Math.Abs(line.SizeChange);
                if (change <= 0 || change > RepairCatalog.ResizeMaximumSizes || change * 4 != Math.Floor(change * 4))
                {
                    return ServiceResult<List<EstimateLineRequest>>.Fail(ServiceErrorKind.Validation,
                        $"sizeChange for resize must be a non-zero quarter-size step up to {RepairCatalog.ResizeMaximumSizes:0} US sizes.");
                }
            }
            else if (line.SizeChange != 0)
            {
                return ServiceResult<List<EstimateLineRequest>>.Fail(ServiceErrorKind.Validation, "sizeChange is only valid for resize.");
            }
        }

        return ServiceResult<List<EstimateLineRequest>>.Ok(lines.ToList());
    }

    private static CostEstimate BuildEstimate(RegisteredPiece piece, string issue, string priority, List<EstimateLineRequest> requests, EligibilityDecision decision, DateOnly asOf)
    {
        var multiplier = RepairCatalog.MetalMultiplier(piece.MetalId);
        var lines = new List<EstimateLine>();

        foreach (var req in requests)
        {
            var op = RepairCatalog.Find(req.Operation)!;
            var unit = Math.Round(op.BasePriceUsd * multiplier, 2, MidpointRounding.AwayFromZero);
            var list = unit * req.Quantity;
            var note = "";

            if (op.Code == "resize")
            {
                var sizes = Math.Abs(req.SizeChange);
                var billableSizes = Math.Max(1m, Math.Ceiling(sizes));
                var splice = Math.Max(0m, sizes - RepairCatalog.ResizeIncludedSizes) * RepairCatalog.ResizeSpliceSurchargePerSize;
                list = Math.Round(unit * billableSizes + splice, 2, MidpointRounding.AwayFromZero);
                unit = list;
            }

            decimal covered = 0m;
            switch (decision.Coverage)
            {
                case Coverage.Covered when WarrantyPolicy.OperationCovered(issue, op):
                    covered = list;
                    note = "Covered under lifetime atelier care.";
                    break;
                case Coverage.Covered:
                    note = "Operation is outside the scope of this covered claim.";
                    break;
                case Coverage.Partial when issue == IssueTypes.LostStone && op.Code == "prong_retip":
                    covered = list;
                    note = "Prong inspection and retipping covered; stone replacement charged separately.";
                    break;
                case Coverage.Partial when issue == IssueTypes.Resizing && op.Code == "resize":
                    var sizes = Math.Abs(req.SizeChange);
                    var coveredPortion = Math.Round(unit * Math.Min(sizes, WarrantyPolicy.ComplimentaryResizeMaxSizes) / Math.Max(1m, Math.Ceiling(sizes)), 2, MidpointRounding.AwayFromZero);
                    covered = Math.Min(list, coveredPortion);
                    note = "Complimentary portion covers the first two US sizes.";
                    break;
                case Coverage.Partial when op.Code == "inspection_clean":
                    covered = list;
                    note = "Inspection is complimentary.";
                    break;
                case Coverage.Partial:
                    note = "Chargeable under partial coverage.";
                    break;
                case Coverage.Ineligible:
                    note = "Certificate not authenticated; quoted as a paid repair subject to bench inspection.";
                    break;
                default:
                    note = "Chargeable repair.";
                    if (op.BasePriceUsd == 0)
                    {
                        covered = list;
                        note = "Inspection is complimentary.";
                    }
                    break;
            }

            lines.Add(new EstimateLine(op.Code, op.DisplayName, req.Quantity, unit, list, covered, list - covered, op.BenchDays, note));
        }

        var benchDays = lines.Max(l => l.BenchDays) + (lines.Count - 1);
        if (priority == Priorities.BridalRush) benchDays = Math.Max(1, benchDays - 2);
        else if (priority == Priorities.PriorityVault) benchDays = Math.Max(1, benchDays - 1);

        var listTotal = lines.Sum(l => l.ListPriceUsd);
        var coveredTotal = lines.Sum(l => l.CoveredUsd);

        return new CostEstimate(
            piece.CertificateSerial,
            piece.MetalId,
            issue,
            decision.Coverage,
            priority,
            lines,
            listTotal,
            coveredTotal,
            listTotal - coveredTotal,
            benchDays,
            BusinessCalendar.AddBusinessDays(asOf, benchDays),
            decision);
    }

    private void RecordEntitlementUse(RepairTicket ticket, DateOnly on)
    {
        if (ticket.Estimate.CoveredTotalUsd <= 0) return;
        if (ticket.IssueType == IssueTypes.WearAndTear)
        {
            _lastWearCare[ticket.CertificateSerial] = on;
        }
        if (ticket.IssueType == IssueTypes.Resizing)
        {
            _complimentaryResizeUsed.Add(ticket.CertificateSerial);
        }
    }

    private RepairTicketView View(RepairTicket t, DateTimeOffset now) => new(
        t.Reference, t.CertificateSerial, t.PieceId, t.ClientRef, t.IssueType, t.Description, t.Priority, t.Coverage,
        t.Status, t.ReceivedOn, t.Estimate, t.PausedBusinessDays, t.ReadyOn, t.ClosedOn,
        RepairLifecycle.AllowedActions(t.Status), ComputeSla(t, now), t.History.ToList());

    internal static SlaSnapshot ComputeSla(RepairTicket t, DateTimeOffset now)
    {
        var target = Priorities.SlaBusinessDays[t.Priority];
        var today = DateOnly.FromDateTime(now.UtcDateTime);
        var pausedNow = t.Status == RepairLifecycle.AwaitingApproval && t.ApprovalPausedOn is not null;
        var pausedDays = t.PausedBusinessDays + (pausedNow ? BusinessCalendar.BusinessDaysBetween(t.ApprovalPausedOn!.Value, today) : 0);
        var due = BusinessCalendar.AddBusinessDays(t.ReceivedOn, target + pausedDays);

        // The SLA clock stops when the piece is ready for collection.
        var clockEnd = t.ReadyOn ?? (RepairLifecycle.IsTerminal(t.Status) ? t.ClosedOn ?? today : today);
        var elapsed = BusinessCalendar.BusinessDaysBetween(t.ReceivedOn, clockEnd);
        var remaining = target + pausedDays - elapsed;

        string state;
        if (t.ReadyOn is { } ready)
        {
            state = ready <= due ? "met" : "missed";
        }
        else if (RepairLifecycle.IsTerminal(t.Status))
        {
            state = "closed";
        }
        else if (pausedNow)
        {
            state = "paused";
        }
        else if (today > due)
        {
            state = "breached";
        }
        else if (remaining <= 1)
        {
            state = "at_risk";
        }
        else
        {
            state = "on_track";
        }

        return new SlaSnapshot(t.Priority, target, t.ReceivedOn, due, pausedDays, elapsed, remaining, state, pausedNow, now);
    }

    private static DateTimeOffset At(DateOnly day) => new(day.ToDateTime(new TimeOnly(12, 0)), TimeSpan.Zero);

    private void Seed()
    {
        // Seals are the HMAC-SHA256 verification seals issued by the provenance ledger for these certificates.
        RegisteredPiece[] pieces =
        [
            new("SC-2026-0001", "lunaria-solitaire", "Lunaria Solitaire", "ring", "platinum", new DateOnly(2026, 3, 14),
                "5c7d9d8d2d70ebb389f555699ca5776dd00934b289090213d7becfd5ab0c27d4", "CL-2001"),
            new("SC-2026-0002", "eclipse-halo-ring", "Eclipse Halo Ring", "ring", "white", new DateOnly(2025, 11, 2),
                "6e7cbef1836d1550b6f77bcbf0d5071f5790f888b04df2c2627446a0877aa7de", "CL-2002"),
            new("SC-2026-0003", "constellation-chandelier", "Constellation Chandeliers", "earrings", "champagne", new DateOnly(2026, 6, 20),
                "988445946c1814cb9973a336463b1f2656e1a89ce38f98689ab93e49d3e5353c", "CL-2003"),
            new("SC-2026-0004", "eternity-tennis", "Eternity Riviere Bracelet", "bracelet", "platinum", new DateOnly(2026, 9, 5),
                "f42cfebb89ace3acb8371d50b1581cc4ce07e61b05b36a9dc49dc25eb09efde1", "CL-2004"),
        ];
        foreach (var p in pieces) _pieces[p.CertificateSerial] = p;
    }
}
