namespace SilverCloud.Concierge.Api.Models;

/// <summary>A Silver Cloud private salon where clients meet a master jeweler.</summary>
public sealed record Salon(
    string Id,
    string Name,
    string City,
    string Timezone,
    string MasterJeweler,
    int OpenHour,
    int CloseHour);

public enum AppointmentStatus
{
    Scheduled,
    Confirmed,
    Completed,
    Cancelled
}

public sealed record SalonAppointment(
    string Id,
    string SalonId,
    string ClientName,
    string ClientEmail,
    string Purpose,
    DateTimeOffset StartsAt,
    int DurationMinutes,
    AppointmentStatus Status,
    DateTimeOffset CreatedAt)
{
    public DateTimeOffset EndsAt => StartsAt.AddMinutes(DurationMinutes);
}

public sealed record CreateAppointmentRequest(
    string? SalonId,
    string? ClientName,
    string? ClientEmail,
    string? Purpose,
    DateTimeOffset? StartsAt,
    int? DurationMinutes);

public sealed record UpdateAppointmentStatusRequest(AppointmentStatus? Status);

public enum TransitTier
{
    StandardArmored,
    SovereignWhiteGlove
}

public enum DeliveryStatus
{
    Scheduled,
    VaultPacked,
    InTransit,
    Delivered,
    Cancelled
}

/// <summary>Declared-value cover issued with every armored vault movement.</summary>
public sealed record InsuranceCertificate(
    string CertificateNumber,
    decimal InsuredValueUsd,
    string Coverage,
    string Underwriter,
    DateTimeOffset IssuedAt);

public sealed record VaultDelivery(
    string TrackingCode,
    string RecipientName,
    string DestinationCity,
    string DestinationCountry,
    decimal ValuationUsd,
    DateOnly DeliveryDate,
    TransitTier TransitTier,
    DeliveryStatus Status,
    string HandoffProtocol,
    InsuranceCertificate InsuranceCertificate,
    DateTimeOffset CreatedAt);

public sealed record CreateDeliveryRequest(
    string? RecipientName,
    string? DestinationCity,
    string? DestinationCountry,
    decimal? ValuationUsd,
    DateOnly? DeliveryDate);
