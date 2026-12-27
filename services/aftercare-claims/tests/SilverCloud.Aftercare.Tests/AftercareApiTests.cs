using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Xunit;

namespace SilverCloud.Aftercare.Tests;

public sealed class AftercareApiTests : IClassFixture<WebApplicationFactory<Program>>
{
    private readonly HttpClient _client;

    public AftercareApiTests(WebApplicationFactory<Program> factory)
    {
        _client = factory.CreateClient();
    }

    private static async Task<JsonDocument> ReadJson(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync());

    [Fact]
    public async Task Health_reports_aftercare_service_and_registry()
    {
        var response = await _client.GetAsync("/health");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var doc = await ReadJson(response);
        Assert.Equal("silver-cloud-aftercare-claims", doc.RootElement.GetProperty("service").GetString());
        Assert.Equal(4, doc.RootElement.GetProperty("registeredPieces").GetInt32());
        Assert.Equal("registry", doc.RootElement.GetProperty("provenanceVerification").GetString());
    }

    [Fact]
    public async Task Operations_lists_repair_catalog_without_exposing_seals()
    {
        var response = await _client.GetAsync("/api/v1/aftercare/operations");
        using var doc = await ReadJson(response);
        Assert.Equal(8, doc.RootElement.GetProperty("operations").GetArrayLength());

        var pieces = await _client.GetStringAsync("/api/v1/aftercare/pieces");
        Assert.DoesNotContain("verificationSeal", pieces);
        Assert.Contains("SC-2026-0001", pieces);
    }

    [Fact]
    public async Task Eligibility_endpoint_returns_coverage_decision()
    {
        var response = await _client.PostAsJsonAsync("/api/v1/aftercare/eligibility", new
        {
            certificateSerial = "SC-2026-0001",
            verificationSeal = Fixtures.Seal1,
            issueType = "manufacturing_defect",
        });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var doc = await ReadJson(response);
        Assert.Equal("covered", doc.RootElement.GetProperty("coverage").GetString());
        Assert.True(doc.RootElement.GetProperty("sealVerified").GetBoolean());
    }

    [Fact]
    public async Task Estimate_endpoint_prices_rhodium_replating_for_white_gold()
    {
        var response = await _client.PostAsJsonAsync("/api/v1/aftercare/estimates", new
        {
            certificateSerial = "SC-2026-0002",
            verificationSeal = Fixtures.Seal2,
            issueType = "accidental_damage",
            lines = new[] { new { operation = "rhodium_replate", quantity = 1 } },
        });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var doc = await ReadJson(response);
        Assert.Equal("chargeable", doc.RootElement.GetProperty("coverage").GetString());
        Assert.Equal(207.00m, doc.RootElement.GetProperty("clientTotalUsd").GetDecimal()); // 180 * 1.15
    }

    [Fact]
    public async Task Ticket_lifecycle_over_http_returns_expected_status_codes()
    {
        var created = await _client.PostAsJsonAsync("/api/v1/aftercare/tickets", new
        {
            certificateSerial = "SC-2026-0003",
            verificationSeal = "988445946c1814cb9973a336463b1f2656e1a89ce38f98689ab93e49d3e5353c",
            issueType = "manufacturing_defect",
            description = "Earring post solder joint cracked.",
            lines = new[] { new { operation = "polish_refinish", quantity = 1 } },
        });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        using var createdDoc = await ReadJson(created);
        var reference = createdDoc.RootElement.GetProperty("reference").GetString()!;
        Assert.Equal($"/api/v1/aftercare/tickets/{reference}", created.Headers.Location?.OriginalString);

        var invalid = await _client.PostAsJsonAsync($"/api/v1/aftercare/tickets/{reference}/transitions", new { action = "complete" });
        Assert.Equal(HttpStatusCode.Conflict, invalid.StatusCode);

        var review = await _client.PostAsJsonAsync($"/api/v1/aftercare/tickets/{reference}/transitions", new { action = "start_review", actor = "M. Okafor" });
        Assert.Equal(HttpStatusCode.OK, review.StatusCode);
        using var reviewDoc = await ReadJson(review);
        Assert.Equal("eligibility_review", reviewDoc.RootElement.GetProperty("status").GetString());

        var sla = await _client.GetAsync($"/api/v1/aftercare/tickets/{reference}/sla");
        Assert.Equal(HttpStatusCode.OK, sla.StatusCode);

        var list = await _client.GetAsync("/api/v1/aftercare/tickets?status=eligibility_review");
        using var listDoc = await ReadJson(list);
        Assert.True(listDoc.RootElement.GetProperty("count").GetInt32() >= 1);

        Assert.Equal(HttpStatusCode.BadRequest, (await _client.GetAsync("/api/v1/aftercare/tickets?status=lost")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await _client.GetAsync("/api/v1/aftercare/tickets/SC-AC-2026-9999")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await _client.GetAsync("/api/v1/aftercare/sla")).StatusCode);
    }

    [Fact]
    public async Task Unauthenticated_ticket_returns_422()
    {
        var response = await _client.PostAsJsonAsync("/api/v1/aftercare/tickets", new
        {
            certificateSerial = "SC-2026-0004",
            verificationSeal = Fixtures.WrongSeal,
            issueType = "clasp_failure",
            description = "Clasp will not close.",
            lines = new[] { new { operation = "clasp_repair", quantity = 1 } },
        });
        Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
    }
}
