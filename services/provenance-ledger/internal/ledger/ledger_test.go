package ledger

import (
	"errors"
	"sync"
	"testing"
)

func TestSeededLedgerIntegrity(t *testing.T) {
	store := NewStore("test-secret-key")

	health := store.Health()
	if health.CertificateCount != 4 {
		t.Fatalf("expected 4 seeded certificates, got %d", health.CertificateCount)
	}
	if health.ChainLength < 8 {
		t.Fatalf("expected at least 8 seeded custody blocks, got %d", health.ChainLength)
	}

	audit := store.VerifyLedger()
	if !audit.Valid {
		t.Fatalf("expected valid seeded ledger, got failure at block %d: %s", audit.FailedAtBlock, audit.Reason)
	}

	certs := store.ListCertificates(CertificateFilter{})
	for _, c := range certs {
		v, err := store.VerifyCertificate(c.Serial)
		if err != nil {
			t.Fatalf("verify %s failed: %v", c.Serial, err)
		}
		if !v.Valid || !v.SealValid || !v.ChainValid {
			t.Fatalf("expected valid certificate %s, got %+v", c.Serial, v)
		}
	}
}

func TestIssueTransferAndFilter(t *testing.T) {
	store := NewStore("test-secret-key")

	issued, err := store.IssueCertificate(IssueRequest{
		PieceID:       "emerald-nocturne-ring",
		PieceName:     "Emerald Nocturne Ring",
		MetalID:       "champagne",
		WeightGrams:   7.25,
		AssayOffice:   "Geneva Bureau of Precious Metals",
		MasterJeweler: "A. Delacroix",
		Gemstone: GemstoneProvenance{
			GemstoneID:   "emerald",
			CaratWeight:  2.80,
			ClarityGrade: "VVS1",
			OriginRegion: "Muzo, Colombia",
			LotCode:      "CO-2026-MUZ310",
			LabReportRef: "SSEF-198811",
		},
		Notes: "Octagonal step-cut emerald with cedar-oil clarity report.",
	})
	if err != nil {
		t.Fatalf("unexpected issue error: %v", err)
	}
	if issued.HallmarkCode != "AU750C" || issued.FinenessPerMille != 750 {
		t.Fatalf("unexpected hallmark metadata: %s / %d", issued.HallmarkCode, issued.FinenessPerMille)
	}
	if len(issued.CustodyTimeline) != 2 {
		t.Fatalf("expected 2 initial custody events, got %d", len(issued.CustodyTimeline))
	}

	updated, err := store.RecordCustodyEvent(issued.Serial, CustodyTransferRequest{
		Stage:    "client_delivered",
		Actor:    "Silver Cloud White-Glove Desk",
		Location: "Zurich Private Salon",
		Notes:    "Signed receipt verified against hallmark laser inscription.",
	})
	if err != nil {
		t.Fatalf("unexpected transfer error: %v", err)
	}
	if updated.CurrentStage != "client_delivered" || len(updated.CustodyTimeline) != 3 {
		t.Fatalf("unexpected post-transfer state: stage=%s len=%d", updated.CurrentStage, len(updated.CustodyTimeline))
	}

	filtered := store.ListCertificates(CertificateFilter{
		MetalID:    "champagne",
		GemstoneID: "emerald",
		Origin:     "colombia",
		Stage:      "client_delivered",
	})
	if len(filtered) != 1 || filtered[0].Serial != issued.Serial {
		t.Fatalf("expected 1 matching certificate, got %d", len(filtered))
	}
}

func TestValidationAndNotFoundErrors(t *testing.T) {
	store := NewStore("test-secret-key")

	_, err := store.IssueCertificate(IssueRequest{
		PieceID:     "bad-piece",
		PieceName:   "Bad Piece",
		MetalID:     "titanium",
		WeightGrams: 5.0,
		Gemstone: GemstoneProvenance{
			GemstoneID:   "diamond",
			CaratWeight:  1.0,
			ClarityGrade: "VVS1",
			OriginRegion: "Canada",
			LotCode:      "CAN-2026-001",
			LabReportRef: "GIA-123",
		},
	})
	if !errors.Is(err, ErrValidation) {
		t.Fatalf("expected ErrValidation for unsupported metal, got %v", err)
	}

	_, err = store.IssueCertificate(IssueRequest{
		PieceID:     "bad-lot",
		PieceName:   "Bad Lot",
		MetalID:     "platinum",
		WeightGrams: 5.0,
		Gemstone: GemstoneProvenance{
			GemstoneID:   "diamond",
			CaratWeight:  1.0,
			ClarityGrade: "VVS1",
			OriginRegion: "Canada",
			LotCode:      "INVALID",
			LabReportRef: "GIA-123",
		},
	})
	if !errors.Is(err, ErrValidation) {
		t.Fatalf("expected ErrValidation for bad lotCode, got %v", err)
	}

	if _, err := store.GetCertificate("SC-9999-9999"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}
}

func TestTamperDetection(t *testing.T) {
	store := NewStore("test-secret-key")

	store.mu.Lock()
	store.certificates["SC-2026-0001"].WeightGrams = 99.99
	store.mu.Unlock()

	v, err := store.VerifyCertificate("SC-2026-0001")
	if err != nil {
		t.Fatalf("unexpected verify error: %v", err)
	}
	if v.Valid || v.SealValid {
		t.Fatalf("expected tampered seal to fail verification, got %+v", v)
	}

	store.mu.Lock()
	store.chain[2].Location = "Unauthorized Location"
	store.mu.Unlock()

	audit := store.VerifyLedger()
	if audit.Valid || audit.FailedAtBlock != 3 {
		t.Fatalf("expected ledger audit to fail at block 3, got %+v", audit)
	}
}

func TestConcurrentAccess(t *testing.T) {
	store := NewStore("concurrent-test-key")
	var wg sync.WaitGroup

	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			cert, err := store.IssueCertificate(IssueRequest{
				PieceID:     "diamond-stud-earrings",
				PieceName:   "First Light Studs",
				MetalID:     "platinum",
				WeightGrams: 2.60,
				Gemstone: GemstoneProvenance{
					GemstoneID:   "diamond",
					CaratWeight:  1.20,
					ClarityGrade: "VVS1",
					OriginRegion: "Botswana",
					LotCode:      "KP-2026-BOT999",
					LabReportRef: "GIA-7771234",
				},
			})
			if err != nil {
				t.Errorf("concurrent issue failed: %v", err)
				return
			}
			if _, err := store.RecordCustodyEvent(cert.Serial, CustodyTransferRequest{
				Stage:    "vault_sealed",
				Actor:    "Vault Desk",
				Location: "London Vault",
			}); err != nil {
				t.Errorf("concurrent transfer failed: %v", err)
			}
		}()
	}
	wg.Wait()

	if audit := store.VerifyLedger(); !audit.Valid {
		t.Fatalf("expected valid ledger after concurrent writes, got %+v", audit)
	}
}
