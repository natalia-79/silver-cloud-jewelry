using SilverCloud.Aftercare.Api.Models;

namespace SilverCloud.Aftercare.Api.Services;

/// <summary>Lifetime atelier care and warranty eligibility rules.</summary>
public static class WarrantyPolicy
{
    public const int ComplimentaryResizeWindowDays = 365;
    public const decimal ComplimentaryResizeMaxSizes = 2.0m;
    public const int WearCareIntervalDays = 365;

    public sealed record CoverageOutcome(string Coverage, IReadOnlyList<string> Reasons);

    /// <summary>
    /// Determines claim-level coverage once the certificate seal has been verified.
    /// </summary>
    public static CoverageOutcome Evaluate(
        RegisteredPiece piece,
        string issueType,
        bool thirdPartyRepair,
        decimal sizeChange,
        DateOnly asOf,
        DateOnly? lastComplimentaryWearCare)
    {
        var reasons = new List<string>();

        if (!piece.LifetimeCare)
        {
            reasons.Add("Piece is not enrolled in lifetime atelier care.");
            return new CoverageOutcome(Coverage.Chargeable, reasons);
        }

        if (thirdPartyRepair && issueType != IssueTypes.AccidentalDamage)
        {
            reasons.Add("Warranty is void for structural claims after repair or alteration by a third party; paid repair remains available.");
            return new CoverageOutcome(Coverage.Chargeable, reasons);
        }

        switch (issueType)
        {
            case IssueTypes.ManufacturingDefect:
                reasons.Add("Manufacturing defects are covered for the lifetime of the piece.");
                return new CoverageOutcome(Coverage.Covered, reasons);

            case IssueTypes.ClaspFailure:
                reasons.Add("Clasp mechanism failure is covered under lifetime atelier care.");
                return new CoverageOutcome(Coverage.Covered, reasons);

            case IssueTypes.AccidentalDamage:
                reasons.Add("Accidental damage (impact, loss, chemical exposure) is excluded from warranty and quoted as a paid repair.");
                return new CoverageOutcome(Coverage.Chargeable, reasons);

            case IssueTypes.WearAndTear:
                if (lastComplimentaryWearCare is { } last && asOf.DayNumber - last.DayNumber < WearCareIntervalDays)
                {
                    reasons.Add($"Complimentary wear care was last used on {last:yyyy-MM-dd}; one complimentary service is offered per 12 months.");
                    return new CoverageOutcome(Coverage.Chargeable, reasons);
                }
                reasons.Add("Annual wear care (inspection, polish, rhodium re-plating) is complimentary once per 12 months.");
                return new CoverageOutcome(Coverage.Covered, reasons);

            case IssueTypes.LostStone:
                reasons.Add("Resetting a lost stone is chargeable; worn or loose prongs found on inspection are retipped under warranty.");
                return new CoverageOutcome(Coverage.Partial, reasons);

            case IssueTypes.Resizing:
                if (piece.PieceType != "ring")
                {
                    reasons.Add("Resizing applies only to rings.");
                    return new CoverageOutcome(Coverage.Chargeable, reasons);
                }
                var age = asOf.DayNumber - piece.PurchaseDate.DayNumber;
                if (age > ComplimentaryResizeWindowDays)
                {
                    reasons.Add($"The complimentary first resize window closed on {piece.PurchaseDate.AddDays(ComplimentaryResizeWindowDays):yyyy-MM-dd}.");
                    return new CoverageOutcome(Coverage.Chargeable, reasons);
                }
                if (Math.Abs(sizeChange) > ComplimentaryResizeMaxSizes)
                {
                    reasons.Add($"First resize within 12 months is complimentary up to {ComplimentaryResizeMaxSizes:0} US sizes; additional sizes and shank splicing are chargeable.");
                    return new CoverageOutcome(Coverage.Partial, reasons);
                }
                reasons.Add("First resize within 12 months of purchase is complimentary.");
                return new CoverageOutcome(Coverage.Covered, reasons);

            default:
                reasons.Add($"Unknown issue type '{issueType}'.");
                return new CoverageOutcome(Coverage.Chargeable, reasons);
        }
    }

    /// <summary>Whether an individual operation is covered when the claim coverage is <c>covered</c>.</summary>
    public static bool OperationCovered(string issueType, RepairOperation operation) => issueType switch
    {
        IssueTypes.ManufacturingDefect => true,
        IssueTypes.ClaspFailure => operation.Code is "clasp_repair" or "chain_repair" or "inspection_clean" or "polish_refinish",
        IssueTypes.WearAndTear => operation.ComplimentaryUnderCarePlan,
        IssueTypes.Resizing => operation.Code is "resize" or "inspection_clean" or "polish_refinish",
        _ => false,
    };
}
