namespace SilverCloud.Aftercare.Api.Services;

/// <summary>Repair ticket lifecycle. Terminal states are completed, declined, and cancelled.</summary>
public static class RepairLifecycle
{
    public const string Received = "received";
    public const string EligibilityReview = "eligibility_review";
    public const string EstimateIssued = "estimate_issued";
    public const string AwaitingApproval = "awaiting_approval";
    public const string Approved = "approved";
    public const string InWorkshop = "in_workshop";
    public const string QualityCheck = "quality_check";
    public const string ReadyForCollection = "ready_for_collection";
    public const string Completed = "completed";
    public const string Declined = "declined";
    public const string Cancelled = "cancelled";

    public sealed record Transition(string Action, string From, string To);

    private static readonly Transition[] Transitions =
    [
        new("start_review", Received, EligibilityReview),
        new("issue_estimate", EligibilityReview, EstimateIssued),
        new("decline", EligibilityReview, Declined),
        new("request_approval", EstimateIssued, AwaitingApproval),
        new("approve", EstimateIssued, Approved),
        new("approve", AwaitingApproval, Approved),
        new("decline", AwaitingApproval, Declined),
        new("start_work", Approved, InWorkshop),
        new("submit_qc", InWorkshop, QualityCheck),
        new("pass_qc", QualityCheck, ReadyForCollection),
        new("rework", QualityCheck, InWorkshop),
        new("complete", ReadyForCollection, Completed),
        new("cancel", Received, Cancelled),
        new("cancel", EligibilityReview, Cancelled),
        new("cancel", EstimateIssued, Cancelled),
        new("cancel", AwaitingApproval, Cancelled),
        new("cancel", Approved, Cancelled),
    ];

    public static readonly IReadOnlySet<string> Statuses = Transitions
        .SelectMany(t => new[] { t.From, t.To })
        .ToHashSet(StringComparer.Ordinal);

    public static readonly IReadOnlySet<string> TerminalStatuses =
        new HashSet<string>(StringComparer.Ordinal) { Completed, Declined, Cancelled };

    public static bool IsTerminal(string status) => TerminalStatuses.Contains(status);

    public static string? Next(string from, string action) =>
        Transitions.FirstOrDefault(t => t.From == from && t.Action == NormalizeAction(action))?.To;

    public static IReadOnlyList<string> AllowedActions(string status) =>
        Transitions.Where(t => t.From == status).Select(t => t.Action).Distinct().OrderBy(a => a, StringComparer.Ordinal).ToList();

    public static string NormalizeAction(string action) => action.Trim().ToLowerInvariant();
}
