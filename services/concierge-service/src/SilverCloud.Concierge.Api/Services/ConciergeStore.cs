using SilverCloud.Concierge.Api.Models;

namespace SilverCloud.Concierge.Api.Services;

public enum StoreErrorKind
{
    Validation,
    NotFound,
    Conflict
}

public sealed record StoreResult<T>(T? Value, StoreErrorKind? Error, string? Message)
{
    public bool Succeeded => Error is null;

    public static StoreResult<T> Ok(T value) => new(value, null, null);

    public static StoreResult<T> Fail(StoreErrorKind kind, string message) => new(default, kind, message);
}

/// <summary>
/// Thread-safe in-memory ledger for salon appointments and armored vault deliveries.
/// </summary>
public sealed class ConciergeStore
{
    public const int MinimumDurationMinutes = 30;
    public const int MaximumDurationMinutes = 120;
    public const decimal SovereignThresholdUsd = 15000m;

    public const string SovereignHandoff = "Two-factor biometric handoff";
    public const string StandardHandoff = "Signature and government ID verification";
    public const string SovereignCoverage = "Dedicated sovereign transit cover, agreed value, door to recipient";
    public const string StandardCoverage = "Armored courier declared-value cover";
    public const string Underwriter = "Silver Cloud Vault Underwriters, London";

    private readonly object _gate = new();
    private readonly TimeProvider _clock;
    private readonly Dictionary<string, Salon> _salons = new(StringComparer.OrdinalIgnoreCase);
    private readonly List<SalonAppointment> _appointments = new();
    private readonly List<VaultDelivery> _deliveries = new();
    private int _appointmentSequence;
    private int _deliverySequence;
    private int _certificateSequence;

    public ConciergeStore() : this(TimeProvider.System)
    {
    }

    public ConciergeStore(TimeProvider clock)
    {
        _clock = clock;
        Seed();
    }

    public IReadOnlyList<Salon> ListSalons()
    {
        lock (_gate)
        {
            return _salons.Values.OrderBy(s => s.City, StringComparer.Ordinal).ToList();
        }
    }

    public IReadOnlyList<SalonAppointment> ListAppointments(string? salonId, AppointmentStatus? status)
    {
        lock (_gate)
        {
            IEnumerable<SalonAppointment> query = _appointments;
            if (!string.IsNullOrWhiteSpace(salonId))
            {
                query = query.Where(a => string.Equals(a.SalonId, salonId, StringComparison.OrdinalIgnoreCase));
            }

            if (status is not null)
            {
                query = query.Where(a => a.Status == status);
            }

            return query.OrderBy(a => a.StartsAt).ThenBy(a => a.Id, StringComparer.Ordinal).ToList();
        }
    }

    public StoreResult<SalonAppointment> CreateAppointment(CreateAppointmentRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.SalonId))
        {
            return StoreResult<SalonAppointment>.Fail(StoreErrorKind.Validation, "salonId is required.");
        }

        if (string.IsNullOrWhiteSpace(request.ClientName))
        {
            return StoreResult<SalonAppointment>.Fail(StoreErrorKind.Validation, "clientName is required.");
        }

        if (string.IsNullOrWhiteSpace(request.ClientEmail) || !request.ClientEmail.Contains('@', StringComparison.Ordinal))
        {
            return StoreResult<SalonAppointment>.Fail(StoreErrorKind.Validation, "A valid clientEmail is required.");
        }

        if (request.StartsAt is null)
        {
            return StoreResult<SalonAppointment>.Fail(StoreErrorKind.Validation, "startsAt is required.");
        }

        if (request.DurationMinutes is null)
        {
            return StoreResult<SalonAppointment>.Fail(StoreErrorKind.Validation, "durationMinutes is required.");
        }

        var duration = request.DurationMinutes.Value;
        if (duration < MinimumDurationMinutes || duration > MaximumDurationMinutes)
        {
            return StoreResult<SalonAppointment>.Fail(
                StoreErrorKind.Validation,
                $"durationMinutes must be between {MinimumDurationMinutes} and {MaximumDurationMinutes}.");
        }

        lock (_gate)
        {
            if (!_salons.TryGetValue(request.SalonId.Trim(), out var salon))
            {
                return StoreResult<SalonAppointment>.Fail(StoreErrorKind.Validation, $"Unknown salon '{request.SalonId}'.");
            }

            var startsAt = request.StartsAt.Value;
            var hoursError = ValidateSalonHours(salon, startsAt, duration);
            if (hoursError is not null)
            {
                return StoreResult<SalonAppointment>.Fail(StoreErrorKind.Validation, hoursError);
            }

            var endsAt = startsAt.AddMinutes(duration);
            var conflict = _appointments.FirstOrDefault(existing =>
                existing.Status != AppointmentStatus.Cancelled
                && string.Equals(existing.SalonId, salon.Id, StringComparison.OrdinalIgnoreCase)
                && startsAt < existing.EndsAt
                && existing.StartsAt < endsAt);

            if (conflict is not null)
            {
                return StoreResult<SalonAppointment>.Fail(
                    StoreErrorKind.Conflict,
                    $"The requested slot overlaps appointment {conflict.Id} at {salon.Name}.");
            }

            _appointmentSequence++;
            var appointment = new SalonAppointment(
                $"SC-APT-{_appointmentSequence:D4}",
                salon.Id,
                request.ClientName.Trim(),
                request.ClientEmail.Trim(),
                string.IsNullOrWhiteSpace(request.Purpose) ? "Private salon consultation" : request.Purpose.Trim(),
                startsAt,
                duration,
                AppointmentStatus.Scheduled,
                _clock.GetUtcNow());

            _appointments.Add(appointment);
            return StoreResult<SalonAppointment>.Ok(appointment);
        }
    }

    public StoreResult<SalonAppointment> UpdateAppointmentStatus(string id, AppointmentStatus? next)
    {
        if (next is null)
        {
            return StoreResult<SalonAppointment>.Fail(StoreErrorKind.Validation, "status is required.");
        }

        lock (_gate)
        {
            var index = _appointments.FindIndex(a => string.Equals(a.Id, id, StringComparison.OrdinalIgnoreCase));
            if (index < 0)
            {
                return StoreResult<SalonAppointment>.Fail(StoreErrorKind.NotFound, $"Appointment '{id}' was not found.");
            }

            var current = _appointments[index];
            if (!IsAllowedTransition(current.Status, next.Value))
            {
                return StoreResult<SalonAppointment>.Fail(
                    StoreErrorKind.Conflict,
                    $"Cannot move appointment {current.Id} from {current.Status} to {next.Value}.");
            }

            var updated = current with { Status = next.Value };
            _appointments[index] = updated;
            return StoreResult<SalonAppointment>.Ok(updated);
        }
    }

    public static bool IsAllowedTransition(AppointmentStatus current, AppointmentStatus next)
    {
        return current switch
        {
            AppointmentStatus.Scheduled => next is AppointmentStatus.Confirmed or AppointmentStatus.Cancelled,
            AppointmentStatus.Confirmed => next is AppointmentStatus.Completed or AppointmentStatus.Cancelled,
            _ => false
        };
    }

    public IReadOnlyList<VaultDelivery> ListDeliveries()
    {
        lock (_gate)
        {
            return _deliveries.OrderBy(d => d.DeliveryDate).ThenBy(d => d.TrackingCode, StringComparer.Ordinal).ToList();
        }
    }

    public VaultDelivery? FindDelivery(string trackingCode)
    {
        lock (_gate)
        {
            return _deliveries.FirstOrDefault(d =>
                string.Equals(d.TrackingCode, trackingCode, StringComparison.OrdinalIgnoreCase));
        }
    }

    public StoreResult<VaultDelivery> CreateDelivery(CreateDeliveryRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.RecipientName))
        {
            return StoreResult<VaultDelivery>.Fail(StoreErrorKind.Validation, "recipientName is required.");
        }

        if (string.IsNullOrWhiteSpace(request.DestinationCity))
        {
            return StoreResult<VaultDelivery>.Fail(StoreErrorKind.Validation, "destinationCity is required.");
        }

        if (string.IsNullOrWhiteSpace(request.DestinationCountry))
        {
            return StoreResult<VaultDelivery>.Fail(StoreErrorKind.Validation, "destinationCountry is required.");
        }

        if (request.ValuationUsd is null || request.ValuationUsd <= 0)
        {
            return StoreResult<VaultDelivery>.Fail(StoreErrorKind.Validation, "valuationUsd must be greater than zero.");
        }

        if (request.DeliveryDate is null)
        {
            return StoreResult<VaultDelivery>.Fail(StoreErrorKind.Validation, "deliveryDate is required.");
        }

        var today = DateOnly.FromDateTime(_clock.GetUtcNow().UtcDateTime);
        if (request.DeliveryDate.Value < today)
        {
            return StoreResult<VaultDelivery>.Fail(StoreErrorKind.Validation, "deliveryDate cannot be in the past.");
        }

        var valuation = decimal.Round(request.ValuationUsd.Value, 2, MidpointRounding.AwayFromZero);
        var tier = SelectTransitTier(valuation);

        lock (_gate)
        {
            _deliverySequence++;
            _certificateSequence++;

            var deliveryDate = request.DeliveryDate.Value;
            var tracking = $"SC-VLT-{deliveryDate:yyyyMMdd}-{_deliverySequence:D4}";
            var certificateNumber = $"SC-INS-{deliveryDate:yyyy}-{_certificateSequence:D6}";
            var sovereign = tier == TransitTier.SovereignWhiteGlove;

            var certificate = new InsuranceCertificate(
                certificateNumber,
                valuation,
                sovereign ? SovereignCoverage : StandardCoverage,
                Underwriter,
                _clock.GetUtcNow());

            var delivery = new VaultDelivery(
                tracking,
                request.RecipientName.Trim(),
                request.DestinationCity.Trim(),
                request.DestinationCountry.Trim(),
                valuation,
                deliveryDate,
                tier,
                DeliveryStatus.Scheduled,
                sovereign ? SovereignHandoff : StandardHandoff,
                certificate,
                _clock.GetUtcNow());

            _deliveries.Add(delivery);
            return StoreResult<VaultDelivery>.Ok(delivery);
        }
    }

    /// <summary>
    /// Next-day armored cutoff: consignments valued at $15,000 or more travel under Sovereign White Glove escort.
    /// </summary>
    public static TransitTier SelectTransitTier(decimal valuationUsd) =>
        valuationUsd >= SovereignThresholdUsd ? TransitTier.SovereignWhiteGlove : TransitTier.StandardArmored;

    private static string? ValidateSalonHours(Salon salon, DateTimeOffset startsAt, int durationMinutes)
    {
        TimeZoneInfo zone;
        try
        {
            zone = TimeZoneInfo.FindSystemTimeZoneById(salon.Timezone);
        }
        catch (TimeZoneNotFoundException)
        {
            return $"Salon timezone '{salon.Timezone}' is not available.";
        }

        var localStart = TimeZoneInfo.ConvertTime(startsAt, zone);
        var localEnd = localStart.AddMinutes(durationMinutes);

        if (localEnd.Date != localStart.Date)
        {
            return $"{salon.Name} appointments must begin and end on the same local day.";
        }

        var open = localStart.Date.AddHours(salon.OpenHour);
        var close = localStart.Date.AddHours(salon.CloseHour);
        if (localStart.DateTime < open || localEnd.DateTime > close)
        {
            return $"{salon.Name} receives clients between {salon.OpenHour:D2}:00 and {salon.CloseHour:D2}:00 {salon.City} local time.";
        }

        return null;
    }

    private void Seed()
    {
        var salons = new[]
        {
            new Salon("mayfair-london", "Silver Cloud Mayfair", "London", "Europe/London", "Eleanor Hart", 10, 19),
            new Salon("place-vendome-paris", "Silver Cloud Place Vendôme", "Paris", "Europe/Paris", "Julien Moreau", 10, 19),
            new Salon("fifth-avenue-new-york", "Silver Cloud Fifth Avenue", "New York", "America/New_York", "Amara Cole", 10, 19),
            new Salon("ginza-tokyo", "Silver Cloud Ginza", "Tokyo", "Asia/Tokyo", "Hana Kobayashi", 10, 19)
        };

        foreach (var salon in salons)
        {
            _salons[salon.Id] = salon;
        }

        var created = new DateTimeOffset(2026, 12, 1, 9, 0, 0, TimeSpan.Zero);

        // London is on GMT in January, so 11:00Z is 11:00 local.
        _appointments.Add(new SalonAppointment(
            "SC-APT-0001",
            "mayfair-london",
            "Clara Whitmore",
            "clara.whitmore@example.com",
            "Engagement solitaire viewing",
            new DateTimeOffset(2027, 1, 14, 11, 0, 0, TimeSpan.Zero),
            60,
            AppointmentStatus.Confirmed,
            created));

        // Paris is CET (UTC+1) in January, so 14:00+01:00 is 14:00 local.
        _appointments.Add(new SalonAppointment(
            "SC-APT-0002",
            "place-vendome-paris",
            "Lucien Bernard",
            "lucien.bernard@example.com",
            "High jewelry private preview",
            new DateTimeOffset(2027, 1, 15, 14, 0, 0, TimeSpan.FromHours(1)),
            90,
            AppointmentStatus.Scheduled,
            created));

        _appointments.Add(new SalonAppointment(
            "SC-APT-0003",
            "fifth-avenue-new-york",
            "Helena Brooks",
            "helena.brooks@example.com",
            "Anniversary redesign consultation",
            new DateTimeOffset(2027, 1, 16, 15, 0, 0, TimeSpan.FromHours(-5)),
            45,
            AppointmentStatus.Cancelled,
            created));

        _appointmentSequence = 3;

        _deliveries.Add(new VaultDelivery(
            "SC-VLT-20270118-0001",
            "Clara Whitmore",
            "London",
            "United Kingdom",
            6850.00m,
            new DateOnly(2027, 1, 18),
            TransitTier.StandardArmored,
            DeliveryStatus.VaultPacked,
            StandardHandoff,
            new InsuranceCertificate(
                "SC-INS-2027-000001",
                6850.00m,
                StandardCoverage,
                Underwriter,
                created),
            created));

        _deliveries.Add(new VaultDelivery(
            "SC-VLT-20270120-0002",
            "Maison Client Desk",
            "Tokyo",
            "Japan",
            18500.00m,
            new DateOnly(2027, 1, 20),
            TransitTier.SovereignWhiteGlove,
            DeliveryStatus.Scheduled,
            SovereignHandoff,
            new InsuranceCertificate(
                "SC-INS-2027-000002",
                18500.00m,
                SovereignCoverage,
                Underwriter,
                created),
            created));

        _deliverySequence = 2;
        _certificateSequence = 2;
    }
}
