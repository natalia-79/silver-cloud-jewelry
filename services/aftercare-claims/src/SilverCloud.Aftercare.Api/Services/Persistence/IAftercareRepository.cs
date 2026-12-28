namespace SilverCloud.Aftercare.Api.Services.Persistence;

/// <summary>
/// Persistence boundary for the aftercare registry and repair tickets. Each call runs inside one
/// serialized unit of work: the callback sees a consistent <see cref="AftercareState"/>, and any
/// changes it makes are committed when it returns normally or discarded when it throws.
/// </summary>
public interface IAftercareRepository
{
    /// <summary>Backend identifier reported by health checks: <c>memory</c> or <c>postgres</c>.</summary>
    string Backend { get; }

    T Execute<T>(Func<AftercareState, T> work);

    Task<T> ExecuteAsync<T>(Func<AftercareState, Task<T>> work, CancellationToken ct = default);

    Task<StoreHealth> CheckHealthAsync(CancellationToken ct = default);
}
