namespace SilverCloud.Aftercare.Api.Services.Persistence;

/// <summary>Process-local store used for development and tests. Data lives only as long as the process.</summary>
public sealed class InMemoryAftercareRepository : IAftercareRepository
{
    private readonly SemaphoreSlim _gate = new(1, 1);
    private readonly AftercareState _state = new();

    public InMemoryAftercareRepository(bool seedPieces = true)
    {
        if (!seedPieces) return;
        foreach (var piece in RegisteredPieceSeed.Pieces) _state.Pieces[piece.CertificateSerial] = piece;
    }

    public string Backend => "memory";

    public T Execute<T>(Func<AftercareState, T> work)
    {
        _gate.Wait();
        try
        {
            return work(_state);
        }
        finally
        {
            _gate.Release();
        }
    }

    public async Task<T> ExecuteAsync<T>(Func<AftercareState, Task<T>> work, CancellationToken ct = default)
    {
        await _gate.WaitAsync(ct);
        try
        {
            return await work(_state);
        }
        finally
        {
            _gate.Release();
        }
    }

    public Task<StoreHealth> CheckHealthAsync(CancellationToken ct = default) =>
        Task.FromResult(new StoreHealth(Backend, true, null));
}
