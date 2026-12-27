using SilverCloud.Aftercare.Api.Models;
using SilverCloud.Aftercare.Api.Services;

var builder = WebApplication.CreateBuilder(args);

builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.PropertyNamingPolicy = System.Text.Json.JsonNamingPolicy.CamelCase;
});

builder.Services.AddSingleton(TimeProvider.System);

var ledgerUrl = builder.Configuration["PROVENANCE_LEDGER_URL"];
if (!string.IsNullOrWhiteSpace(ledgerUrl))
{
    builder.Services.AddHttpClient<IProvenanceVerifier, LedgerProvenanceVerifier>(client =>
    {
        client.BaseAddress = new Uri(ledgerUrl);
        client.Timeout = TimeSpan.FromSeconds(3);
    });
}
else
{
    builder.Services.AddSingleton<IProvenanceVerifier, RegistryProvenanceVerifier>();
}

builder.Services.AddSingleton<AftercareStore>();

var app = builder.Build();

app.MapGet("/health", (AftercareStore store) => Results.Ok(new
{
    status = "ok",
    service = "silver-cloud-aftercare-claims",
    registeredPieces = store.PieceCount,
    tickets = store.TicketCount,
    provenanceVerification = string.IsNullOrWhiteSpace(ledgerUrl) ? "registry" : "provenance_ledger",
}));
app.MapGet("/healthz", () => Results.Redirect("/health"));

app.MapGet("/api/v1/aftercare/operations", () => Results.Ok(new
{
    operations = RepairCatalog.Operations,
    metalMultipliers = RepairCatalog.MetalMultipliers,
    issueTypes = IssueTypes.All,
    slaBusinessDays = Priorities.SlaBusinessDays,
}));

app.MapGet("/api/v1/aftercare/pieces", (AftercareStore store) =>
    Results.Ok(store.ListPieces().Select(p => new
    {
        p.CertificateSerial, p.PieceId, p.PieceName, p.PieceType, p.MetalId, p.PurchaseDate, p.ClientRef, p.LifetimeCare,
    })));

app.MapPost("/api/v1/aftercare/eligibility", async (EligibilityRequest request, AftercareStore store, CancellationToken ct) =>
{
    var result = await store.AssessEligibilityAsync(request, ct);
    return result.Succeeded ? Results.Ok(result.Value) : ToError(result.Kind, result.Message!);
});

app.MapPost("/api/v1/aftercare/estimates", async (EstimateRequest request, AftercareStore store, CancellationToken ct) =>
{
    var result = await store.EstimateAsync(request, ct);
    return result.Succeeded ? Results.Ok(result.Value) : ToError(result.Kind, result.Message!);
});

app.MapGet("/api/v1/aftercare/tickets", (string? status, string? priority, string? sla, AftercareStore store) =>
{
    if (!string.IsNullOrWhiteSpace(status) && !RepairLifecycle.Statuses.Contains(status.Trim().ToLowerInvariant()))
    {
        return Results.BadRequest(new { error = $"Unknown ticket status '{status}'." });
    }
    var normalizedPriority = string.IsNullOrWhiteSpace(priority) ? null : Priorities.Normalize(priority);
    if (!string.IsNullOrWhiteSpace(priority) && normalizedPriority is null)
    {
        return Results.BadRequest(new { error = $"Unknown priority '{priority}'." });
    }

    var tickets = store.ListTickets(status?.Trim().ToLowerInvariant(), normalizedPriority, sla?.Trim().ToLowerInvariant());
    return Results.Ok(new { count = tickets.Count, tickets });
});

app.MapPost("/api/v1/aftercare/tickets", async (OpenTicketRequest request, AftercareStore store, CancellationToken ct) =>
{
    var result = await store.OpenTicketAsync(request, ct);
    if (!result.Succeeded) return ToError(result.Kind, result.Message!);
    return Results.Created($"/api/v1/aftercare/tickets/{result.Value!.Reference}", result.Value);
});

app.MapGet("/api/v1/aftercare/tickets/{reference}", (string reference, AftercareStore store) =>
{
    var ticket = store.FindTicket(reference);
    return ticket is null
        ? Results.NotFound(new { error = $"Ticket '{reference}' was not found." })
        : Results.Ok(ticket);
});

app.MapPost("/api/v1/aftercare/tickets/{reference}/transitions", (string reference, TransitionRequest request, AftercareStore store) =>
{
    var result = store.Transition(reference, request);
    return result.Succeeded ? Results.Ok(result.Value) : ToError(result.Kind, result.Message!);
});

app.MapGet("/api/v1/aftercare/tickets/{reference}/sla", (string reference, AftercareStore store) =>
{
    var ticket = store.FindTicket(reference);
    return ticket is null
        ? Results.NotFound(new { error = $"Ticket '{reference}' was not found." })
        : Results.Ok(new { ticket.Reference, ticket.Status, sla = ticket.Sla });
});

app.MapGet("/api/v1/aftercare/sla", (AftercareStore store) => Results.Ok(store.SlaSummary()));

app.Run();

static IResult ToError(ServiceErrorKind kind, string message) => kind switch
{
    ServiceErrorKind.NotFound => Results.NotFound(new { error = message }),
    ServiceErrorKind.Conflict => Results.Conflict(new { error = message }),
    ServiceErrorKind.Unprocessable => Results.UnprocessableEntity(new { error = message }),
    _ => Results.BadRequest(new { error = message }),
};

public partial class Program { }
