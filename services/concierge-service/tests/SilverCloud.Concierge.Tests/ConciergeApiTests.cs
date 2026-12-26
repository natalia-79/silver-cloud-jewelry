using Xunit;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;

namespace SilverCloud.Concierge.Tests;

public sealed class ConciergeApiTests : IClassFixture<WebApplicationFactory<Program>>
{
    private readonly WebApplicationFactory<Program> _factory;
    public ConciergeApiTests(WebApplicationFactory<Program> factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task Health_reports_concierge_service()
    {
        var client = _factory.CreateClient();
        var response = await client.GetAsync("/health");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal("ok", doc.RootElement.GetProperty("status").GetString());
        Assert.Equal("silver-cloud-concierge", doc.RootElement.GetProperty("service").GetString());
    }

    [Fact]
    public async Task Salons_lists_the_four_maison_locations()
    {
        var client = _factory.CreateClient();
        var response = await client.GetAsync("/api/v1/salons");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal(JsonValueKind.Array, doc.RootElement.ValueKind);
        Assert.Equal(4, doc.RootElement.GetArrayLength());
        var ids = doc.RootElement.EnumerateArray().Select(e => e.GetProperty("id").GetString()).ToArray();
        Assert.Contains("mayfair-london", ids);
        Assert.Contains("place-vendome-paris", ids);
        Assert.Contains("fifth-avenue-new-york", ids);
        Assert.Contains("ginza-tokyo", ids);
    }

    [Fact]
    public async Task Create_appointment_returns_created_then_conflict_on_overlap()
    {
        var client = _factory.CreateClient();
        var slot = new
        {
            salonId = "ginza-tokyo",
            clientName = "Aiko Tanaka",
            clientEmail = "aiko.tanaka@example.com",
            purpose = "Bridal suite appointment",
            startsAt = "2027-04-08T02:00:00Z",
            durationMinutes = 60
        };

        var created = await client.PostAsJsonAsync("/api/v1/appointments", slot);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        using var createdDoc = JsonDocument.Parse(await created.Content.ReadAsStringAsync());
        Assert.Equal("Scheduled", createdDoc.RootElement.GetProperty("status").GetString());
        var id = createdDoc.RootElement.GetProperty("id").GetString();
        Assert.False(string.IsNullOrWhiteSpace(id));

        var overlap = await client.PostAsJsonAsync("/api/v1/appointments", new
        {
            salonId = "ginza-tokyo",
            clientName = "Ren Sato",
            clientEmail = "ren.sato@example.com",
            purpose = "Private viewing",
            startsAt = "2027-04-08T02:30:00Z",
            durationMinutes = 45
        });
        Assert.Equal(HttpStatusCode.Conflict, overlap.StatusCode);

        var listed = await client.GetAsync("/api/v1/appointments?salonId=ginza-tokyo&status=Scheduled");
        Assert.Equal(HttpStatusCode.OK, listed.StatusCode);
        using var listDoc = JsonDocument.Parse(await listed.Content.ReadAsStringAsync());
        Assert.Contains(listDoc.RootElement.EnumerateArray(), e => e.GetProperty("id").GetString() == id);
    }

    [Fact]
    public async Task Create_appointment_outside_hours_returns_bad_request()
    {
        var client = _factory.CreateClient();
        var response = await client.PostAsJsonAsync("/api/v1/appointments", new
        {
            salonId = "mayfair-london",
            clientName = "Owen Blake",
            clientEmail = "owen.blake@example.com",
            startsAt = "2027-04-09T07:00:00Z",
            durationMinutes = 60
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Patch_appointment_status_confirms_then_rejects_invalid_transition()
    {
        var client = _factory.CreateClient();
        var created = await client.PostAsJsonAsync("/api/v1/appointments", new
        {
            salonId = "fifth-avenue-new-york",
            clientName = "Maren Ellis",
            clientEmail = "maren.ellis@example.com",
            purpose = "Heirloom reset",
            startsAt = "2027-04-12T16:00:00-04:00",
            durationMinutes = 60
        });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        using var createdDoc = JsonDocument.Parse(await created.Content.ReadAsStringAsync());
        var id = createdDoc.RootElement.GetProperty("id").GetString();

        var confirmed = await PatchStatus(client, id!, "Confirmed");
        Assert.Equal(HttpStatusCode.OK, confirmed.StatusCode);
        using var confirmedDoc = JsonDocument.Parse(await confirmed.Content.ReadAsStringAsync());
        Assert.Equal("Confirmed", confirmedDoc.RootElement.GetProperty("status").GetString());

        var invalid = await PatchStatus(client, id!, "Scheduled");
        Assert.Equal(HttpStatusCode.Conflict, invalid.StatusCode);

        var missing = await PatchStatus(client, "SC-APT-4040", "Confirmed");
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
    }

    [Fact]
    public async Task Deliveries_can_be_created_and_retrieved_by_tracking_code()
    {
        var client = _factory.CreateClient();
        var deliveryDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(5));

        var sovereign = await client.PostAsJsonAsync("/api/v1/deliveries", new
        {
            recipientName = "Helena Ward",
            destinationCity = "London",
            destinationCountry = "United Kingdom",
            valuationUsd = 18500,
            deliveryDate = deliveryDate.ToString("yyyy-MM-dd")
        });
        Assert.Equal(HttpStatusCode.Created, sovereign.StatusCode);
        using var sovereignDoc = JsonDocument.Parse(await sovereign.Content.ReadAsStringAsync());
        Assert.Equal("SovereignWhiteGlove", sovereignDoc.RootElement.GetProperty("transitTier").GetString());
        var tracking = sovereignDoc.RootElement.GetProperty("trackingCode").GetString();
        Assert.Matches(@"^SC-VLT-\d{8}-\d{4}$", tracking);
        var certificate = sovereignDoc.RootElement.GetProperty("insuranceCertificate").GetProperty("certificateNumber").GetString();
        Assert.Matches(@"^SC-INS-\d{4}-\d{6}$", certificate);

        var fetched = await client.GetAsync($"/api/v1/deliveries/{tracking}");
        Assert.Equal(HttpStatusCode.OK, fetched.StatusCode);
        using var fetchedDoc = JsonDocument.Parse(await fetched.Content.ReadAsStringAsync());
        Assert.Equal(tracking, fetchedDoc.RootElement.GetProperty("trackingCode").GetString());

        var standard = await client.PostAsJsonAsync("/api/v1/deliveries", new
        {
            recipientName = "Paul Nguyen",
            destinationCity = "New York",
            destinationCountry = "United States",
            valuationUsd = 6400,
            deliveryDate = deliveryDate.ToString("yyyy-MM-dd")
        });
        Assert.Equal(HttpStatusCode.Created, standard.StatusCode);
        using var standardDoc = JsonDocument.Parse(await standard.Content.ReadAsStringAsync());
        Assert.Equal("StandardArmored", standardDoc.RootElement.GetProperty("transitTier").GetString());

        var listed = await client.GetAsync("/api/v1/deliveries");
        Assert.Equal(HttpStatusCode.OK, listed.StatusCode);
        using var listDoc = JsonDocument.Parse(await listed.Content.ReadAsStringAsync());
        Assert.True(listDoc.RootElement.GetArrayLength() >= 3);

        var missing = await client.GetAsync("/api/v1/deliveries/SC-VLT-19990101-9999");
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
    }

    [Fact]
    public async Task Delivery_with_past_date_returns_bad_request()
    {
        var client = _factory.CreateClient();
        var response = await client.PostAsJsonAsync("/api/v1/deliveries", new
        {
            recipientName = "Helena Ward",
            destinationCity = "Paris",
            destinationCountry = "France",
            valuationUsd = 9000,
            deliveryDate = "2020-01-01"
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    private static Task<HttpResponseMessage> PatchStatus(HttpClient client, string id, string status)
    {
        var request = new HttpRequestMessage(HttpMethod.Patch, $"/api/v1/appointments/{id}/status")
        {
            Content = new StringContent(JsonSerializer.Serialize(new { status }), Encoding.UTF8, "application/json")
        };
        return client.SendAsync(request);
    }
}
