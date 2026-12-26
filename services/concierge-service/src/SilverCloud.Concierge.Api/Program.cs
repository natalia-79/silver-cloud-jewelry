using System.Text.Json.Serialization;
using SilverCloud.Concierge.Api.Models;
using SilverCloud.Concierge.Api.Services;

var builder = WebApplication.CreateBuilder(args);

builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
    options.SerializerOptions.PropertyNamingPolicy = System.Text.Json.JsonNamingPolicy.CamelCase;
});

builder.Services.AddSingleton<ConciergeStore>();

var app = builder.Build();

app.MapGet("/health", () => Results.Ok(new { status = "ok", service = "silver-cloud-concierge" }));

app.MapGet("/api/v1/salons", (ConciergeStore store) => Results.Ok(store.ListSalons()));

app.MapGet("/api/v1/appointments", (string? salonId, string? status, ConciergeStore store) =>
{
    AppointmentStatus? parsed = null;
    if (!string.IsNullOrWhiteSpace(status))
    {
        if (!Enum.TryParse<AppointmentStatus>(status, ignoreCase: true, out var value) || !Enum.IsDefined(value))
        {
            return Results.BadRequest(new { error = $"Unknown appointment status '{status}'." });
        }

        parsed = value;
    }

    return Results.Ok(store.ListAppointments(salonId, parsed));
});

app.MapPost("/api/v1/appointments", (CreateAppointmentRequest request, ConciergeStore store) =>
{
    var result = store.CreateAppointment(request);
    if (!result.Succeeded)
    {
        return ToError(result.Error!.Value, result.Message!);
    }

    var appointment = result.Value!;
    return Results.Created($"/api/v1/appointments/{appointment.Id}", appointment);
});

app.MapPatch("/api/v1/appointments/{id}/status", (string id, UpdateAppointmentStatusRequest request, ConciergeStore store) =>
{
    var result = store.UpdateAppointmentStatus(id, request.Status);
    if (!result.Succeeded)
    {
        return ToError(result.Error!.Value, result.Message!);
    }

    return Results.Ok(result.Value);
});

app.MapGet("/api/v1/deliveries", (ConciergeStore store) => Results.Ok(store.ListDeliveries()));

app.MapPost("/api/v1/deliveries", (CreateDeliveryRequest request, ConciergeStore store) =>
{
    var result = store.CreateDelivery(request);
    if (!result.Succeeded)
    {
        return ToError(result.Error!.Value, result.Message!);
    }

    var delivery = result.Value!;
    return Results.Created($"/api/v1/deliveries/{delivery.TrackingCode}", delivery);
});

app.MapGet("/api/v1/deliveries/{trackingCode}", (string trackingCode, ConciergeStore store) =>
{
    var delivery = store.FindDelivery(trackingCode);
    return delivery is null
        ? Results.NotFound(new { error = $"Delivery '{trackingCode}' was not found." })
        : Results.Ok(delivery);
});

app.Run();

static IResult ToError(StoreErrorKind kind, string message) => kind switch
{
    StoreErrorKind.NotFound => Results.NotFound(new { error = message }),
    StoreErrorKind.Conflict => Results.Conflict(new { error = message }),
    _ => Results.BadRequest(new { error = message })
};

public partial class Program { }
