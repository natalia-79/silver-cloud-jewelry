package httpapi

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/natalia-79/silver-cloud-jewelry/services/provenance-ledger/internal/ledger"
)

func TestHTTPProvenanceWorkflow(t *testing.T) {
	store := ledger.NewStore("http-test-key")
	ts := httptest.NewServer(NewServer(store))
	defer ts.Close()

	resp, err := http.Get(ts.URL + "/healthz")
	if err != nil {
		t.Fatalf("GET /healthz failed: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200, got %d", resp.StatusCode)
	}

	listResp, err := http.Get(ts.URL + "/api/v1/certificates?metal=platinum")
	if err != nil {
		t.Fatalf("GET list failed: %v", err)
	}
	defer listResp.Body.Close()
	var listBody struct {
		Count        int                  `json:"count"`
		Certificates []ledger.Certificate `json:"certificates"`
	}
	if err := json.NewDecoder(listResp.Body).Decode(&listBody); err != nil {
		t.Fatalf("decode list failed: %v", err)
	}
	if listBody.Count != 2 {
		t.Fatalf("expected 2 platinum certificates, got %d", listBody.Count)
	}

	issuePayload := []byte(`{
		"pieceId": "sapphire-drop-pendant",
		"pieceName": "Sapphire Drop Pendant",
		"metalId": "white",
		"weightGrams": 4.90,
		"assayOffice": "London Assay Office",
		"masterJeweler": "L. Beaumont",
		"gemstone": {
			"gemstoneId": "sapphire",
			"caratWeight": 1.95,
			"clarityGrade": "VVS1",
			"originRegion": "Ratnapura, Sri Lanka",
			"lotCode": "SL-2026-RAT550",
			"labReportRef": "SSEF-145020"
		}
	}`)
	createResp, err := http.Post(ts.URL+"/api/v1/certificates", "application/json", bytes.NewReader(issuePayload))
	if err != nil {
		t.Fatalf("POST issue failed: %v", err)
	}
	defer createResp.Body.Close()
	if createResp.StatusCode != http.StatusCreated {
		t.Fatalf("expected 201 Created, got %d", createResp.StatusCode)
	}
	var created ledger.Certificate
	if err := json.NewDecoder(createResp.Body).Decode(&created); err != nil {
		t.Fatalf("decode created failed: %v", err)
	}
	if created.Serial == "" || created.VerificationSeal == "" {
		t.Fatalf("expected serial and seal, got %+v", created)
	}

	transferPayload := []byte(`{
		"stage": "vault_sealed",
		"actor": "C. Vance",
		"location": "Mayfair Flagship Vault",
		"notes": "Prepared for private salon unveiling."
	}`)
	trResp, err := http.Post(ts.URL+"/api/v1/certificates/"+created.Serial+"/transfer", "application/json", bytes.NewReader(transferPayload))
	if err != nil {
		t.Fatalf("POST transfer failed: %v", err)
	}
	defer trResp.Body.Close()
	if trResp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on transfer, got %d", trResp.StatusCode)
	}

	verResp, err := http.Get(ts.URL + "/api/v1/certificates/" + created.Serial + "/verify")
	if err != nil {
		t.Fatalf("GET verify failed: %v", err)
	}
	defer verResp.Body.Close()
	var verBody ledger.CertificateVerification
	if err := json.NewDecoder(verResp.Body).Decode(&verBody); err != nil {
		t.Fatalf("decode verify failed: %v", err)
	}
	if !verBody.Valid || verBody.EventsChecked != 3 {
		t.Fatalf("expected valid verification with 3 events, got %+v", verBody)
	}

	ledResp, err := http.Get(ts.URL + "/api/v1/ledger/verify")
	if err != nil {
		t.Fatalf("GET ledger verify failed: %v", err)
	}
	defer ledResp.Body.Close()
	var ledBody ledger.LedgerVerification
	if err := json.NewDecoder(ledResp.Body).Decode(&ledBody); err != nil {
		t.Fatalf("decode ledger verify failed: %v", err)
	}
	if !ledBody.Valid {
		t.Fatalf("expected valid ledger audit, got %+v", ledBody)
	}
}

func TestHTTPErrorHandling(t *testing.T) {
	store := ledger.NewStore("http-test-key")
	ts := httptest.NewServer(NewServer(store))
	defer ts.Close()

	resp, err := http.Get(ts.URL + "/api/v1/certificates/SC-0000-9999")
	if err != nil {
		t.Fatalf("GET 404 failed: %v", err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusNotFound {
		t.Fatalf("expected 404, got %d", resp.StatusCode)
	}

	badResp, err := http.Post(ts.URL+"/api/v1/certificates", "application/json", bytes.NewReader([]byte(`{"unknownField":true}`)))
	if err != nil {
		t.Fatalf("POST bad failed: %v", err)
	}
	badResp.Body.Close()
	if badResp.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", badResp.StatusCode)
	}
}
