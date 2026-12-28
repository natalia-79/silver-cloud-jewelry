namespace SilverCloud.Aftercare.Api.Models;

/// <summary>A piece registered for lifetime atelier care, keyed by its provenance certificate serial.</summary>
public sealed record RegisteredPiece(
    string CertificateSerial,
    string PieceId,
    string PieceName,
    string PieceType,
    string MetalId,
    DateOnly PurchaseDate,
    string VerificationSeal,
    string ClientRef,
    bool LifetimeCare = true);

public sealed record RepairOperation(
    string Code,
    string DisplayName,
    decimal BasePriceUsd,
    int BenchDays,
    bool ComplimentaryUnderCarePlan,
    IReadOnlyList<string> ApplicablePieceTypes);

public sealed record EstimateLineRequest(string? Operation, int Quantity = 1, decimal SizeChange = 0);

public sealed record EstimateRequest(
    string? CertificateSerial,
    string? VerificationSeal,
    string? IssueType,
    IReadOnlyList<EstimateLineRequest>? Lines,
    string? Priority = null,
    bool ThirdPartyRepair = false,
    DateOnly? AsOf = null);

public sealed record EstimateLine(
    string Operation,
    string DisplayName,
    int Quantity,
    decimal UnitPriceUsd,
    decimal ListPriceUsd,
    decimal CoveredUsd,
    decimal ClientPaysUsd,
    int BenchDays,
    string CoverageNote);

public sealed record CostEstimate(
    string CertificateSerial,
    string MetalId,
    string IssueType,
    string Coverage,
    string Priority,
    IReadOnlyList<EstimateLine> Lines,
    decimal ListTotalUsd,
    decimal CoveredTotalUsd,
    decimal ClientTotalUsd,
    int EstimatedBenchDays,
    DateOnly EstimatedReadyDate,
    EligibilityDecision Eligibility);

public sealed record EligibilityRequest(
    string? CertificateSerial,
    string? VerificationSeal,
    string? IssueType,
    bool ThirdPartyRepair = false,
    decimal SizeChange = 0,
    DateOnly? AsOf = null);

public sealed record EligibilityDecision(
    string CertificateSerial,
    string IssueType,
    string Coverage,
    bool SealVerified,
    string VerificationSource,
    bool WarrantyActive,
    IReadOnlyList<string> Reasons,
    DateOnly AssessedOn);

public sealed record OpenTicketRequest(
    string? CertificateSerial,
    string? VerificationSeal,
    string? ClientRef,
    string? IssueType,
    string? Description,
    IReadOnlyList<EstimateLineRequest>? Lines,
    string? Priority = null,
    bool ThirdPartyRepair = false,
    DateOnly? ReceivedOn = null);

public sealed record TransitionRequest(string? Action, string? Note, string? Actor, DateOnly? On = null);

public sealed record TicketEvent(
    int Sequence,
    string? FromStatus,
    string ToStatus,
    string Action,
    string Actor,
    string? Note,
    DateTimeOffset OccurredAt);

public sealed record SlaSnapshot(
    string Priority,
    int TargetBusinessDays,
    DateOnly StartedOn,
    DateOnly DueOn,
    int PausedBusinessDays,
    int BusinessDaysElapsed,
    int BusinessDaysRemaining,
    string State,
    bool Paused,
    DateTimeOffset EvaluatedAt);

public sealed class RepairTicket
{
    public required string Reference { get; init; }
    public required string CertificateSerial { get; init; }
    public required string PieceId { get; init; }
    public required string ClientRef { get; init; }
    public required string IssueType { get; init; }
    public required string Description { get; init; }
    public required string Priority { get; init; }
    public required string Coverage { get; init; }
    public required string Status { get; set; }
    public required DateOnly ReceivedOn { get; init; }
    public required CostEstimate Estimate { get; init; }
    public DateOnly? ApprovalPausedOn { get; set; }
    public int PausedBusinessDays { get; set; }
    public DateOnly? ReadyOn { get; set; }
    public DateOnly? ClosedOn { get; set; }
    public List<TicketEvent> History { get; } = new();

    /// <summary>Requested size change per estimate line, in line order; persisted with the quoted lines.</summary>
    [System.Text.Json.Serialization.JsonIgnore]
    public List<decimal>? LineSizeChanges { get; set; }
}

public sealed record RepairTicketView(
    string Reference,
    string CertificateSerial,
    string PieceId,
    string ClientRef,
    string IssueType,
    string Description,
    string Priority,
    string Coverage,
    string Status,
    DateOnly ReceivedOn,
    CostEstimate Estimate,
    int PausedBusinessDays,
    DateOnly? ReadyOn,
    DateOnly? ClosedOn,
    IReadOnlyList<string> AllowedActions,
    SlaSnapshot Sla,
    IReadOnlyList<TicketEvent> History);

public enum ServiceErrorKind
{
    Validation,
    NotFound,
    Conflict,
    Unprocessable
}

public readonly record struct ServiceResult<T>(bool Succeeded, T? Value, ServiceErrorKind Kind, string? Message)
{
    public static ServiceResult<T> Ok(T value) => new(true, value, ServiceErrorKind.Validation, null);
    public static ServiceResult<T> Fail(ServiceErrorKind kind, string message) => new(false, default, kind, message);
}
