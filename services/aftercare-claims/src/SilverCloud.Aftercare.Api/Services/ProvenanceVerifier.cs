using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using SilverCloud.Aftercare.Api.Models;

namespace SilverCloud.Aftercare.Api.Services;

public sealed record SealCheck(bool Verified, string Source, string? Reason);

public interface IProvenanceVerifier
{
    /// <summary>Checks the seal presented by the client against the provenance record for the certificate.</summary>
    Task<SealCheck> VerifyAsync(RegisteredPiece piece, string? presentedSeal, CancellationToken cancellationToken = default);
}

public static partial class SealFormat
{
    [GeneratedRegex("^[0-9a-f]{64}$")]
    private static partial Regex HexSeal();

    public static bool IsWellFormed(string? seal) => seal is not null && HexSeal().IsMatch(seal);

    public static bool Matches(string expected, string presented) =>
        CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(expected), Encoding.ASCII.GetBytes(presented));
}

/// <summary>Verifies seals against the locally registered provenance seal for each certificate.</summary>
public sealed class RegistryProvenanceVerifier : IProvenanceVerifier
{
    public Task<SealCheck> VerifyAsync(RegisteredPiece piece, string? presentedSeal, CancellationToken cancellationToken = default)
    {
        if (!SealFormat.IsWellFormed(presentedSeal))
        {
            return Task.FromResult(new SealCheck(false, "registry", "Verification seal must be a 64-character lowercase hex SHA-256 value."));
        }

        var ok = SealFormat.Matches(piece.VerificationSeal, presentedSeal!);
        return Task.FromResult(ok
            ? new SealCheck(true, "registry", null)
            : new SealCheck(false, "registry", "Presented seal does not match the provenance record for this certificate."));
    }
}

/// <summary>
/// Verifies certificates against the Go Provenance &amp; Assay Ledger (<c>GET /api/v1/certificates/{serial}</c> and
/// <c>/verify</c>), and confirms the presented seal matches the ledger's recorded seal. Falls back to the local
/// registry when the ledger is unreachable.
/// </summary>
public sealed class LedgerProvenanceVerifier : IProvenanceVerifier
{
    private readonly HttpClient _http;
    private readonly RegistryProvenanceVerifier _fallback = new();
    private readonly ILogger<LedgerProvenanceVerifier> _logger;

    public LedgerProvenanceVerifier(HttpClient http, ILogger<LedgerProvenanceVerifier> logger)
    {
        _http = http;
        _logger = logger;
    }

    public async Task<SealCheck> VerifyAsync(RegisteredPiece piece, string? presentedSeal, CancellationToken cancellationToken = default)
    {
        if (!SealFormat.IsWellFormed(presentedSeal))
        {
            return new SealCheck(false, "provenance_ledger", "Verification seal must be a 64-character lowercase hex SHA-256 value.");
        }

        var serial = Uri.EscapeDataString(piece.CertificateSerial);
        try
        {
            using var verifyResponse = await _http.GetAsync($"/api/v1/certificates/{serial}/verify", cancellationToken);
            if (verifyResponse.StatusCode == HttpStatusCode.NotFound)
            {
                return new SealCheck(false, "provenance_ledger", "Certificate is not present in the provenance ledger.");
            }

            if (verifyResponse.StatusCode is not (HttpStatusCode.OK or HttpStatusCode.Conflict))
            {
                throw new HttpRequestException($"Ledger verify returned {(int)verifyResponse.StatusCode}.");
            }

            using var verifyDoc = JsonDocument.Parse(await verifyResponse.Content.ReadAsStringAsync(cancellationToken));
            var valid = verifyDoc.RootElement.TryGetProperty("valid", out var v) && v.ValueKind == JsonValueKind.True;
            if (!valid)
            {
                var reason = verifyDoc.RootElement.TryGetProperty("reason", out var r) ? r.GetString() : null;
                return new SealCheck(false, "provenance_ledger", $"Provenance ledger rejected the certificate{(reason is null ? "." : ": " + reason)}");
            }

            using var certResponse = await _http.GetAsync($"/api/v1/certificates/{serial}", cancellationToken);
            certResponse.EnsureSuccessStatusCode();
            using var certDoc = JsonDocument.Parse(await certResponse.Content.ReadAsStringAsync(cancellationToken));
            var ledgerSeal = certDoc.RootElement.TryGetProperty("verificationSeal", out var s) ? s.GetString() : null;
            if (!SealFormat.IsWellFormed(ledgerSeal) || !SealFormat.Matches(ledgerSeal!, presentedSeal!))
            {
                return new SealCheck(false, "provenance_ledger", "Presented seal does not match the provenance ledger record.");
            }

            return new SealCheck(true, "provenance_ledger", null);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException)
        {
            _logger.LogWarning(ex, "Provenance ledger unavailable for {Serial}; falling back to registered seal.", piece.CertificateSerial);
            var local = await _fallback.VerifyAsync(piece, presentedSeal, cancellationToken);
            return local with { Source = "registry_fallback" };
        }
    }
}
