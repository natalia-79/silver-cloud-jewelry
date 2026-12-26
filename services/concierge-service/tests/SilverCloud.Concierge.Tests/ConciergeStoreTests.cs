using Xunit;
using SilverCloud.Concierge.Api.Models;
using SilverCloud.Concierge.Api.Services;

namespace SilverCloud.Concierge.Tests;

public sealed class AppointmentSchedulingTests
{
    private static readonly DateTimeOffset LondonMorning =
        new(2027, 3, 10, 11, 0, 0, TimeSpan.Zero);

    [Fact]
    public void Seed_includes_four_maison_salons()
    {
        var store = new ConciergeStore();
        var salons = store.ListSalons();

        Assert.Equal(4, salons.Count);
        Assert.Contains(salons, s => s.Id == "mayfair-london" && s.City == "London");
        Assert.Contains(salons, s => s.Id == "place-vendome-paris" && s.City == "Paris");
        Assert.Contains(salons, s => s.Id == "fifth-avenue-new-york" && s.City == "New York");
        Assert.Contains(salons, s => s.Id == "ginza-tokyo" && s.City == "Tokyo");
        Assert.All(salons, s =>
        {
            Assert.Equal(10, s.OpenHour);
            Assert.Equal(19, s.CloseHour);
            Assert.False(string.IsNullOrWhiteSpace(s.MasterJeweler));
        });
    }

    [Fact]
    public void Create_appointment_succeeds_inside_salon_hours()
    {
        var store = new ConciergeStore();
        var result = store.CreateAppointment(Request("mayfair-london", LondonMorning, 60));

        Assert.True(result.Succeeded);
        Assert.Equal(AppointmentStatus.Scheduled, result.Value!.Status);
        Assert.Equal("mayfair-london", result.Value.SalonId);
        Assert.StartsWith("SC-APT-", result.Value.Id);
    }

    [Fact]
    public void Create_appointment_rejects_unknown_salon()
    {
        var store = new ConciergeStore();
        var result = store.CreateAppointment(Request("bond-street", LondonMorning, 60));

        Assert.False(result.Succeeded);
        Assert.Equal(StoreErrorKind.Validation, result.Error);
    }

    [Theory]
    [InlineData(9, 0, 60)]
    [InlineData(18, 30, 60)]
    [InlineData(19, 0, 30)]
    public void Create_appointment_rejects_slots_outside_salon_hours(int hour, int minute, int duration)
    {
        var store = new ConciergeStore();
        var start = new DateTimeOffset(2027, 3, 10, hour, minute, 0, TimeSpan.Zero);
        var result = store.CreateAppointment(Request("mayfair-london", start, duration));

        Assert.False(result.Succeeded);
        Assert.Equal(StoreErrorKind.Validation, result.Error);
    }

    [Fact]
    public void Create_appointment_accepts_slot_that_ends_at_closing()
    {
        var store = new ConciergeStore();
        var start = new DateTimeOffset(2027, 3, 10, 18, 0, 0, TimeSpan.Zero);
        var result = store.CreateAppointment(Request("mayfair-london", start, 60));

        Assert.True(result.Succeeded);
    }

    [Fact]
    public void Salon_hours_are_evaluated_in_the_salon_local_timezone()
    {
        var store = new ConciergeStore();
        // 01:00 UTC is 10:00 in Tokyo (UTC+9), the Ginza opening hour.
        var tokyoOpen = new DateTimeOffset(2027, 3, 10, 1, 0, 0, TimeSpan.Zero);
        var accepted = store.CreateAppointment(Request("ginza-tokyo", tokyoOpen, 60));
        Assert.True(accepted.Succeeded);

        // 00:30 UTC is 09:30 in Tokyo, before opening.
        var tokyoEarly = new DateTimeOffset(2027, 3, 11, 0, 30, 0, TimeSpan.Zero);
        var rejected = store.CreateAppointment(Request("ginza-tokyo", tokyoEarly, 60));
        Assert.False(rejected.Succeeded);
        Assert.Equal(StoreErrorKind.Validation, rejected.Error);
    }

    [Theory]
    [InlineData(15)]
    [InlineData(29)]
    [InlineData(121)]
    [InlineData(180)]
    public void Create_appointment_rejects_duration_outside_thirty_to_one_hundred_twenty_minutes(int duration)
    {
        var store = new ConciergeStore();
        var result = store.CreateAppointment(Request("mayfair-london", LondonMorning, duration));

        Assert.False(result.Succeeded);
        Assert.Equal(StoreErrorKind.Validation, result.Error);
    }

    [Fact]
    public void Overlapping_slot_at_the_same_salon_is_a_conflict()
    {
        var store = new ConciergeStore();
        var first = store.CreateAppointment(Request("mayfair-london", LondonMorning, 60));
        Assert.True(first.Succeeded);

        var overlap = store.CreateAppointment(Request("mayfair-london", LondonMorning.AddMinutes(30), 60));

        Assert.False(overlap.Succeeded);
        Assert.Equal(StoreErrorKind.Conflict, overlap.Error);
    }

    [Fact]
    public void Adjacent_slot_at_the_same_salon_is_accepted()
    {
        var store = new ConciergeStore();
        Assert.True(store.CreateAppointment(Request("mayfair-london", LondonMorning, 60)).Succeeded);

        var adjacent = store.CreateAppointment(Request("mayfair-london", LondonMorning.AddMinutes(60), 45));
        Assert.True(adjacent.Succeeded);
    }

    [Fact]
    public void Same_slot_at_a_different_salon_is_accepted()
    {
        var store = new ConciergeStore();
        Assert.True(store.CreateAppointment(Request("mayfair-london", LondonMorning, 60)).Succeeded);

        // 11:00 UTC is 12:00 in Paris in March (CET), inside Place Vendôme hours.
        var paris = store.CreateAppointment(Request("place-vendome-paris", LondonMorning, 60));
        Assert.True(paris.Succeeded);
    }

    [Fact]
    public void Cancelled_appointments_do_not_block_the_slot()
    {
        var store = new ConciergeStore();
        var first = store.CreateAppointment(Request("mayfair-london", LondonMorning, 60));
        Assert.True(first.Succeeded);

        var cancelled = store.UpdateAppointmentStatus(first.Value!.Id, AppointmentStatus.Cancelled);
        Assert.True(cancelled.Succeeded);

        var replacement = store.CreateAppointment(Request("mayfair-london", LondonMorning, 60));
        Assert.True(replacement.Succeeded);
    }

    [Theory]
    [InlineData(AppointmentStatus.Scheduled, AppointmentStatus.Confirmed, true)]
    [InlineData(AppointmentStatus.Scheduled, AppointmentStatus.Cancelled, true)]
    [InlineData(AppointmentStatus.Scheduled, AppointmentStatus.Completed, false)]
    [InlineData(AppointmentStatus.Confirmed, AppointmentStatus.Completed, true)]
    [InlineData(AppointmentStatus.Confirmed, AppointmentStatus.Cancelled, true)]
    [InlineData(AppointmentStatus.Confirmed, AppointmentStatus.Scheduled, false)]
    [InlineData(AppointmentStatus.Completed, AppointmentStatus.Cancelled, false)]
    [InlineData(AppointmentStatus.Cancelled, AppointmentStatus.Confirmed, false)]
    public void Status_transition_rules(AppointmentStatus current, AppointmentStatus next, bool allowed)
    {
        Assert.Equal(allowed, ConciergeStore.IsAllowedTransition(current, next));
    }

    [Fact]
    public void Invalid_status_transition_returns_conflict()
    {
        var store = new ConciergeStore();
        var created = store.CreateAppointment(Request("mayfair-london", LondonMorning, 60));
        Assert.True(created.Succeeded);

        var invalid = store.UpdateAppointmentStatus(created.Value!.Id, AppointmentStatus.Completed);
        Assert.False(invalid.Succeeded);
        Assert.Equal(StoreErrorKind.Conflict, invalid.Error);

        var confirmed = store.UpdateAppointmentStatus(created.Value.Id, AppointmentStatus.Confirmed);
        Assert.True(confirmed.Succeeded);
        Assert.Equal(AppointmentStatus.Confirmed, confirmed.Value!.Status);

        var completed = store.UpdateAppointmentStatus(created.Value.Id, AppointmentStatus.Completed);
        Assert.True(completed.Succeeded);
        Assert.Equal(AppointmentStatus.Completed, completed.Value!.Status);
    }

    [Fact]
    public void Updating_unknown_appointment_returns_not_found()
    {
        var store = new ConciergeStore();
        var result = store.UpdateAppointmentStatus("SC-APT-9999", AppointmentStatus.Confirmed);

        Assert.False(result.Succeeded);
        Assert.Equal(StoreErrorKind.NotFound, result.Error);
    }

    private static CreateAppointmentRequest Request(string salonId, DateTimeOffset startsAt, int duration) =>
        new(salonId, "Isabel Laurent", "isabel.laurent@example.com", "Private viewing", startsAt, duration);
}

public sealed class VaultDeliveryTests
{
    private sealed class FixedClock : TimeProvider
    {
        private readonly DateTimeOffset _utc;
        public FixedClock(DateTimeOffset utc) => _utc = utc;
        public override DateTimeOffset GetUtcNow() => _utc;
    }

    private static ConciergeStore StoreOn(int year, int month, int day) =>
        new(new FixedClock(new DateTimeOffset(year, month, day, 12, 0, 0, TimeSpan.Zero)));

    [Theory]
    [InlineData(14999.99, TransitTier.StandardArmored)]
    [InlineData(15000, TransitTier.SovereignWhiteGlove)]
    [InlineData(18500, TransitTier.SovereignWhiteGlove)]
    public void Transit_tier_follows_the_fifteen_thousand_dollar_threshold(decimal valuation, TransitTier expected)
    {
        Assert.Equal(expected, ConciergeStore.SelectTransitTier(valuation));
    }

    [Fact]
    public void Standard_armored_delivery_uses_signature_and_id_handoff()
    {
        var store = StoreOn(2027, 2, 1);
        var result = store.CreateDelivery(Delivery(8200m, new DateOnly(2027, 2, 3)));

        Assert.True(result.Succeeded);
        var delivery = result.Value!;
        Assert.Equal(TransitTier.StandardArmored, delivery.TransitTier);
        Assert.Equal(ConciergeStore.StandardHandoff, delivery.HandoffProtocol);
        Assert.Equal(DeliveryStatus.Scheduled, delivery.Status);
        Assert.Matches(@"^SC-VLT-20270203-\d{4}$", delivery.TrackingCode);
        Assert.Matches(@"^SC-INS-2027-\d{6}$", delivery.InsuranceCertificate.CertificateNumber);
        Assert.Equal(8200m, delivery.InsuranceCertificate.InsuredValueUsd);
    }

    [Fact]
    public void Sovereign_white_glove_delivery_issues_biometric_handoff_and_dedicated_certificate()
    {
        var store = StoreOn(2027, 2, 1);
        var result = store.CreateDelivery(Delivery(15000m, new DateOnly(2027, 2, 4)));

        Assert.True(result.Succeeded);
        var delivery = result.Value!;
        Assert.Equal(TransitTier.SovereignWhiteGlove, delivery.TransitTier);
        Assert.Equal(ConciergeStore.SovereignHandoff, delivery.HandoffProtocol);
        Assert.Equal(ConciergeStore.SovereignCoverage, delivery.InsuranceCertificate.Coverage);
        Assert.Matches(@"^SC-INS-2027-\d{6}$", delivery.InsuranceCertificate.CertificateNumber);
        Assert.Equal(15000m, delivery.InsuranceCertificate.InsuredValueUsd);
    }

    [Fact]
    public void Tracking_codes_and_certificates_are_deterministic_and_unique()
    {
        var store = StoreOn(2027, 2, 1);
        var first = store.CreateDelivery(Delivery(4000m, new DateOnly(2027, 2, 8))).Value!;
        var second = store.CreateDelivery(Delivery(22000m, new DateOnly(2027, 2, 8))).Value!;

        Assert.Equal("SC-VLT-20270208-0003", first.TrackingCode);
        Assert.Equal("SC-VLT-20270208-0004", second.TrackingCode);
        Assert.Equal("SC-INS-2027-000003", first.InsuranceCertificate.CertificateNumber);
        Assert.Equal("SC-INS-2027-000004", second.InsuranceCertificate.CertificateNumber);
        Assert.Equal(first, store.FindDelivery(first.TrackingCode));
    }

    [Fact]
    public void Delivery_rejects_non_positive_valuation()
    {
        var store = StoreOn(2027, 2, 1);
        var result = store.CreateDelivery(Delivery(0m, new DateOnly(2027, 2, 3)));

        Assert.False(result.Succeeded);
        Assert.Equal(StoreErrorKind.Validation, result.Error);
    }

    [Fact]
    public void Delivery_rejects_missing_destination()
    {
        var store = StoreOn(2027, 2, 1);
        var result = store.CreateDelivery(new CreateDeliveryRequest("Isabel Laurent", " ", "France", 5000m, new DateOnly(2027, 2, 3)));

        Assert.False(result.Succeeded);
        Assert.Equal(StoreErrorKind.Validation, result.Error);
    }

    [Fact]
    public void Delivery_rejects_a_date_in_the_past()
    {
        var store = StoreOn(2027, 2, 1);
        var result = store.CreateDelivery(Delivery(5000m, new DateOnly(2027, 1, 31)));

        Assert.False(result.Succeeded);
        Assert.Equal(StoreErrorKind.Validation, result.Error);
    }

    [Fact]
    public void Delivery_accepts_today()
    {
        var store = StoreOn(2027, 2, 1);
        var result = store.CreateDelivery(Delivery(5000m, new DateOnly(2027, 2, 1)));

        Assert.True(result.Succeeded);
    }

    private static CreateDeliveryRequest Delivery(decimal valuation, DateOnly date) =>
        new("Isabel Laurent", "Paris", "France", valuation, date);
}
