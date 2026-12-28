using SilverCloud.Aftercare.Api.Models;

namespace SilverCloud.Aftercare.Api.Services.Persistence;

/// <summary>
/// Working set of aftercare data loaded for a single operation: registered pieces, repair tickets,
/// entitlement usage, and the ticket reference counter.
/// </summary>
public sealed class AftercareState
{
    public Dictionary<string, RegisteredPiece> Pieces { get; } = new(StringComparer.OrdinalIgnoreCase);
    public Dictionary<string, RepairTicket> Tickets { get; } = new(StringComparer.OrdinalIgnoreCase);
    public Dictionary<string, DateOnly> LastWearCare { get; } = new(StringComparer.OrdinalIgnoreCase);
    public HashSet<string> ComplimentaryResizeUsed { get; } = new(StringComparer.OrdinalIgnoreCase);
    public int Sequence { get; set; }
}

/// <summary>Outcome of a store health probe.</summary>
public sealed record StoreHealth(string Backend, bool Healthy, string? Detail);

/// <summary>The four pieces registered for lifetime atelier care in the development registry.</summary>
public static class RegisteredPieceSeed
{
    // Seals are the HMAC-SHA256 verification seals issued by the provenance ledger for these certificates.
    public static readonly IReadOnlyList<RegisteredPiece> Pieces =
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
}
