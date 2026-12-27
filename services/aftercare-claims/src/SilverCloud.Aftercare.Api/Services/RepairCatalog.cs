using SilverCloud.Aftercare.Api.Models;

namespace SilverCloud.Aftercare.Api.Services;

/// <summary>Bench price list for aftercare and repair operations.</summary>
public static class RepairCatalog
{
    private static readonly string[] All = ["ring", "necklace", "earrings", "bracelet"];

    public static readonly IReadOnlyList<RepairOperation> Operations =
    [
        new("inspection_clean", "Ultrasonic inspection & hand clean", 0m, 1, true, All),
        new("polish_refinish", "Polish & refinish", 120m, 2, true, All),
        new("rhodium_replate", "Rhodium re-plating", 180m, 3, true, All),
        new("prong_retip", "Prong retipping (per prong)", 95m, 4, false, ["ring", "earrings", "necklace"]),
        new("resize", "Ring resizing (per US size)", 220m, 5, false, ["ring"]),
        new("clasp_repair", "Clasp repair or replacement", 260m, 6, false, ["necklace", "bracelet"]),
        new("chain_repair", "Chain link repair", 150m, 4, false, ["necklace", "bracelet"]),
        new("stone_reset", "Stone reset & setting check", 340m, 7, false, All),
    ];

    /// <summary>Bench surcharge reflecting hardness, finishing, and plating requirements of each maison metal.</summary>
    public static readonly IReadOnlyDictionary<string, decimal> MetalMultipliers = new Dictionary<string, decimal>
    {
        ["platinum"] = 1.25m,
        ["white"] = 1.15m,
        ["champagne"] = 1.10m,
        ["sterling"] = 0.85m,
    };

    /// <summary>Resizing beyond two US sizes requires a shank splice with additional metal.</summary>
    public const decimal ResizeIncludedSizes = 2.0m;
    public const decimal ResizeSpliceSurchargePerSize = 60m;
    public const decimal ResizeMaximumSizes = 4.0m;

    public static RepairOperation? Find(string? code) =>
        code is null ? null : Operations.FirstOrDefault(o => string.Equals(o.Code, code.Trim(), StringComparison.OrdinalIgnoreCase));

    public static decimal MetalMultiplier(string metalId) =>
        MetalMultipliers.TryGetValue(metalId, out var m) ? m : 1.00m;
}

/// <summary>Issue types a client can report when opening an aftercare claim.</summary>
public static class IssueTypes
{
    public const string ManufacturingDefect = "manufacturing_defect";
    public const string WearAndTear = "wear_and_tear";
    public const string AccidentalDamage = "accidental_damage";
    public const string Resizing = "resizing";
    public const string LostStone = "lost_stone";
    public const string ClaspFailure = "clasp_failure";

    public static readonly IReadOnlyList<string> All =
        [ManufacturingDefect, WearAndTear, AccidentalDamage, Resizing, LostStone, ClaspFailure];

    public static string? Normalize(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var v = value.Trim().ToLowerInvariant();
        return All.Contains(v) ? v : null;
    }
}

public static class Priorities
{
    public const string Standard = "standard";
    public const string PriorityVault = "priority_vault";
    public const string BridalRush = "bridal_rush";

    public static readonly IReadOnlyDictionary<string, int> SlaBusinessDays = new Dictionary<string, int>
    {
        [Standard] = 10,
        [PriorityVault] = 5,
        [BridalRush] = 4,
    };

    public static string? Normalize(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return Standard;
        var v = value.Trim().ToLowerInvariant();
        return SlaBusinessDays.ContainsKey(v) ? v : null;
    }
}

public static class Coverage
{
    public const string Covered = "covered";
    public const string Partial = "partial";
    public const string Chargeable = "chargeable";
    public const string Ineligible = "ineligible";
}
