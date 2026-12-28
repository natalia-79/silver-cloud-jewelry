using Microsoft.Extensions.Configuration;
using Npgsql;

namespace SilverCloud.Aftercare.Api.Services.Persistence;

/// <summary>Chooses the aftercare store backend from configuration.</summary>
public static class AftercareStorage
{
    public const string Memory = "memory";
    public const string Postgres = "postgres";

    public sealed record Selection(string Backend, string? ConnectionString);

    /// <summary>
    /// <c>AFTERCARE_DB</c> selects <c>memory</c> or <c>postgres</c>. When it is unset, PostgreSQL is used if a
    /// connection string is configured (<c>ConnectionStrings:Aftercare</c>, <c>AFTERCARE_CONNECTION_STRING</c>,
    /// or <c>DATABASE_URL</c>); otherwise the in-memory store is used.
    /// </summary>
    public static Selection Resolve(IConfiguration configuration)
    {
        var connection = FirstNonEmpty(
            configuration.GetConnectionString("Aftercare"),
            configuration["AFTERCARE_CONNECTION_STRING"],
            configuration["DATABASE_URL"]);
        if (connection is not null) connection = NormalizeConnectionString(connection);

        var requested = configuration["AFTERCARE_DB"]?.Trim().ToLowerInvariant();
        return requested switch
        {
            null or "" => connection is null ? new Selection(Memory, null) : new Selection(Postgres, connection),
            Memory or "inmemory" or "in-memory" => new Selection(Memory, null),
            Postgres or "postgresql" => connection is null
                ? throw new InvalidOperationException(
                    "AFTERCARE_DB=postgres requires a connection string in ConnectionStrings:Aftercare, AFTERCARE_CONNECTION_STRING, or DATABASE_URL.")
                : new Selection(Postgres, connection),
            _ => throw new InvalidOperationException($"AFTERCARE_DB must be 'memory' or 'postgres', not '{requested}'."),
        };
    }

    /// <summary>Accepts Npgsql keyword connection strings and <c>postgres://</c> / <c>postgresql://</c> URLs.</summary>
    public static string NormalizeConnectionString(string value)
    {
        var trimmed = value.Trim();
        if (!trimmed.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase) &&
            !trimmed.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase))
        {
            return trimmed;
        }

        var uri = new Uri(trimmed);
        var builder = new NpgsqlConnectionStringBuilder
        {
            Host = uri.Host,
            Port = uri.IsDefaultPort ? 5432 : uri.Port,
        };
        var database = Uri.UnescapeDataString(uri.AbsolutePath.TrimStart('/'));
        if (database.Length > 0) builder.Database = database;
        if (!string.IsNullOrEmpty(uri.UserInfo))
        {
            var parts = uri.UserInfo.Split(':', 2);
            builder.Username = Uri.UnescapeDataString(parts[0]);
            if (parts.Length == 2) builder.Password = Uri.UnescapeDataString(parts[1]);
        }

        var query = uri.Query.TrimStart('?');
        foreach (var pair in query.Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var kv = pair.Split('=', 2);
            var key = Uri.UnescapeDataString(kv[0]).ToLowerInvariant();
            var val = kv.Length == 2 ? Uri.UnescapeDataString(kv[1]) : "";
            if (key == "sslmode" && Enum.TryParse<SslMode>(val.Replace("-", ""), ignoreCase: true, out var ssl))
            {
                builder.SslMode = ssl;
            }
        }

        return builder.ConnectionString;
    }

    private static string? FirstNonEmpty(params string?[] values) =>
        values.FirstOrDefault(v => !string.IsNullOrWhiteSpace(v));
}
