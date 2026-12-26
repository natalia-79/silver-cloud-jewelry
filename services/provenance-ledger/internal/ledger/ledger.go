package ledger

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	// GenesisHash is the deterministic anchor hash for the first custody event.
	GenesisHash        = "0000000000000000000000000000000000000000000000000000000000000000"
	defaultAssayOffice = "London & Geneva Atelier Assay"
)

var (
	// ErrNotFound indicates a requested certificate serial does not exist.
	ErrNotFound = errors.New("certificate not found")
	// ErrValidation indicates an invalid client payload.
	ErrValidation = errors.New("validation failed")

	lotCodePattern = regexp.MustCompile("^[A-Z]{2,4}-[0-9]{4}-[A-Z0-9]{3,8}$")

	supportedMetals = map[string]MetalSpec{
		"platinum":  {ID: "platinum", DisplayName: "950 Platinum", HallmarkCode: "PT950", FinenessPerMille: 950},
		"champagne": {ID: "champagne", DisplayName: "18k Champagne Gold", HallmarkCode: "AU750C", FinenessPerMille: 750},
		"white":     {ID: "white", DisplayName: "18k White Gold", HallmarkCode: "AU750W", FinenessPerMille: 750},
		"sterling":  {ID: "sterling", DisplayName: "Brushed Sterling", HallmarkCode: "AG925", FinenessPerMille: 925},
	}

	supportedGemstones = map[string]bool{
		"diamond":   true,
		"moonstone": true,
		"sapphire":  true,
		"pearl":     true,
		"emerald":   true,
	}

	supportedClarity = map[string]bool{
		"FL":             true,
		"IF":             true,
		"VVS1":           true,
		"VVS2":           true,
		"VS1":            true,
		"ATELIER_SELECT": true,
	}

	validStages = map[string]bool{
		"atelier_bench":     true,
		"assay_office":      true,
		"vault_sealed":      true,
		"armored_transit":   true,
		"client_delivered":  true,
		"heirloom_transfer": true,
	}
)

// Store maintains certificates and the append-only SHA-256 custody hash chain.
type Store struct {
	mu           sync.RWMutex
	signingKey   []byte
	certificates map[string]*Certificate
	chain        []CustodyEvent
	nextSerial   int
	nowFn        func() time.Time
}

// NewStore initializes a Store with default Silver Cloud hallmark records.
func NewStore(signingKey string) *Store {
	if strings.TrimSpace(signingKey) == "" {
		signingKey = "silver-cloud-atelier-dev-hmac-key"
	}
	s := &Store{
		signingKey:   []byte(signingKey),
		certificates: make(map[string]*Certificate),
		chain:        make([]CustodyEvent, 0, 32),
		nextSerial:   1,
		nowFn:        func() time.Time { return time.Now().UTC() },
	}
	s.seedInitialRecords()
	return s
}

func (s *Store) seedInitialRecords() {
	baseTime := time.Date(2026, time.December, 15, 10, 0, 0, 0, time.UTC)
	s.nowFn = func() time.Time {
		t := baseTime
		baseTime = baseTime.Add(4 * time.Hour)
		return t
	}

	seeds := []struct {
		req       IssueRequest
		transfers []CustodyTransferRequest
	}{
		{
			req: IssueRequest{
				PieceID:       "lunaria-solitaire",
				PieceName:     "Lunaria Solitaire",
				MetalID:       "platinum",
				WeightGrams:   6.40,
				AssayOffice:   "London Assay Office — Goldsmiths Hall",
				MasterJeweler: "M. Laurent",
				Gemstone: GemstoneProvenance{
					GemstoneID:   "diamond",
					CaratWeight:  2.15,
					ClarityGrade: "VVS1",
					OriginRegion: "Botswana (Jwaneng Kimberley-Certified)",
					LotCode:      "KP-2026-BOT441",
					LabReportRef: "GIA-6492810442",
				},
				Notes: "Hand-forged cathedral platinum gallery with laser-inscribed girdle.",
			},
			transfers: []CustodyTransferRequest{
				{Stage: "vault_sealed", Actor: "C. Vance", Location: "Mayfair Flagship Vault", Notes: "Sealed in numbered obsidian coffret."},
			},
		},
		{
			req: IssueRequest{
				PieceID:       "eclipse-halo-ring",
				PieceName:     "Eclipse Halo Ring",
				MetalID:       "white",
				WeightGrams:   5.80,
				AssayOffice:   "Geneva Bureau of Precious Metals",
				MasterJeweler: "E. Moreau",
				Gemstone: GemstoneProvenance{
					GemstoneID:   "sapphire",
					CaratWeight:  3.05,
					ClarityGrade: "ATELIER_SELECT",
					OriginRegion: "Ratnapura, Sri Lanka",
					LotCode:      "SL-2026-RAT209",
					LabReportRef: "SSEF-134902",
				},
				Notes: "Unheated royal Ceylon sapphire set in micro-pave white gold halo.",
			},
			transfers: []CustodyTransferRequest{
				{Stage: "vault_sealed", Actor: "H. Lindqvist", Location: "Geneva Rue du Rhone Vault", Notes: "Passed final optical symmetry inspection."},
			},
		},
		{
			req: IssueRequest{
				PieceID:       "constellation-chandelier",
				PieceName:     "Constellation Chandeliers",
				MetalID:       "champagne",
				WeightGrams:   9.80,
				AssayOffice:   "London & Geneva Atelier Assay",
				MasterJeweler: "S. Takahashi",
				Gemstone: GemstoneProvenance{
					GemstoneID:   "sapphire",
					CaratWeight:  4.40,
					ClarityGrade: "VVS2",
					OriginRegion: "Ratnapura, Sri Lanka",
					LotCode:      "SL-2026-RAT815",
					LabReportRef: "GUBELIN-260188",
				},
				Notes: "Matched articulated drop pair balanced to 0.02g tolerance.",
			},
		},
		{
			req: IssueRequest{
				PieceID:       "eternity-tennis",
				PieceName:     "Eternity Riviere Bracelet",
				MetalID:       "platinum",
				WeightGrams:   18.50,
				AssayOffice:   "London Assay Office — Goldsmiths Hall",
				MasterJeweler: "M. Laurent",
				Gemstone: GemstoneProvenance{
					GemstoneID:   "diamond",
					CaratWeight:  8.50,
					ClarityGrade: "FL",
					OriginRegion: "Northwest Territories, Canada",
					LotCode:      "CAN-2026-DIA902",
					LabReportRef: "GIA-6499102831",
				},
				Notes: "42 graduated internally flawless rounds with concealed safety clasp.",
			},
			transfers: []CustodyTransferRequest{
				{Stage: "vault_sealed", Actor: "C. Vance", Location: "Mayfair Flagship Vault", Notes: "Assigned sovereign escort clearance."},
				{Stage: "armored_transit", Actor: "Brinks Sovereign Unit 4", Location: "London -> New York", Notes: "Dual-custody diplomatic pouch manifest."},
			},
		},
	}

	for _, item := range seeds {
		cert, err := s.IssueCertificate(item.req)
		if err != nil {
			panic(fmt.Sprintf("failed to seed certificate: %v", err))
		}
		for _, tr := range item.transfers {
			if _, err := s.RecordCustodyEvent(cert.Serial, tr); err != nil {
				panic(fmt.Sprintf("failed to seed custody event: %v", err))
			}
		}
	}

	s.nowFn = func() time.Time { return time.Now().UTC() }
}

// Health returns a point-in-time health and chain status summary.
func (s *Store) Health() HealthSummary {
	s.mu.RLock()
	defer s.mu.RUnlock()

	head := GenesisHash
	if len(s.chain) > 0 {
		head = s.chain[len(s.chain)-1].EventHash
	}
	return HealthSummary{
		Status:           "ok",
		Service:          "provenance-ledger",
		CertificateCount: len(s.certificates),
		ChainLength:      len(s.chain),
		HeadHash:         head,
	}
}

// ListCertificates returns certificates matching the provided filter, sorted by serial.
func (s *Store) ListCertificates(filter CertificateFilter) []Certificate {
	s.mu.RLock()
	defer s.mu.RUnlock()

	metal := strings.ToLower(strings.TrimSpace(filter.MetalID))
	gem := strings.ToLower(strings.TrimSpace(filter.GemstoneID))
	origin := strings.ToLower(strings.TrimSpace(filter.Origin))
	stage := strings.ToLower(strings.TrimSpace(filter.Stage))

	out := make([]Certificate, 0, len(s.certificates))
	for _, cert := range s.certificates {
		if metal != "" && cert.MetalID != metal {
			continue
		}
		if gem != "" && cert.Gemstone.GemstoneID != gem {
			continue
		}
		if origin != "" && !strings.Contains(strings.ToLower(cert.Gemstone.OriginRegion), origin) {
			continue
		}
		if stage != "" && cert.CurrentStage != stage {
			continue
		}
		out = append(out, cloneCertificate(cert))
	}

	sort.Slice(out, func(i, j int) bool {
		return out[i].Serial < out[j].Serial
	})
	return out
}

// GetCertificate fetches a single certificate by serial number.
func (s *Store) GetCertificate(serial string) (Certificate, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	cert, ok := s.certificates[strings.ToUpper(strings.TrimSpace(serial))]
	if !ok {
		return Certificate{}, ErrNotFound
	}
	return cloneCertificate(cert), nil
}

// IssueCertificate validates assay details, issues a new certificate, and anchors it in the hash chain.
func (s *Store) IssueCertificate(req IssueRequest) (Certificate, error) {
	if err := validateIssueRequest(req); err != nil {
		return Certificate{}, err
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	metal := supportedMetals[strings.ToLower(strings.TrimSpace(req.MetalID))]
	assayOffice := strings.TrimSpace(req.AssayOffice)
	if assayOffice == "" {
		assayOffice = defaultAssayOffice
	}
	jeweler := strings.TrimSpace(req.MasterJeweler)
	if jeweler == "" {
		jeweler = "Silver Cloud Master Bench"
	}

	issuedAt := s.nowFn().UTC().Truncate(time.Second)
	serial := fmt.Sprintf("SC-%04d-%04d", issuedAt.Year(), s.nextSerial)
	s.nextSerial++

	cert := &Certificate{
		Serial:           serial,
		PieceID:          strings.TrimSpace(req.PieceID),
		PieceName:        strings.TrimSpace(req.PieceName),
		MetalID:          metal.ID,
		HallmarkCode:     metal.HallmarkCode,
		FinenessPerMille: metal.FinenessPerMille,
		WeightGrams:      req.WeightGrams,
		Gemstone: GemstoneProvenance{
			GemstoneID:   strings.ToLower(strings.TrimSpace(req.Gemstone.GemstoneID)),
			CaratWeight:  req.Gemstone.CaratWeight,
			ClarityGrade: strings.ToUpper(strings.TrimSpace(req.Gemstone.ClarityGrade)),
			OriginRegion: strings.TrimSpace(req.Gemstone.OriginRegion),
			LotCode:      strings.ToUpper(strings.TrimSpace(req.Gemstone.LotCode)),
			LabReportRef: strings.ToUpper(strings.TrimSpace(req.Gemstone.LabReportRef)),
		},
		AssayOffice:     assayOffice,
		CurrentStage:    "assay_office",
		IssuedAt:        issuedAt,
		CustodyTimeline: make([]CustodyEvent, 0, 4),
	}
	cert.VerificationSeal = s.computeSeal(cert)

	benchEvent := s.appendEventLocked(serial, "atelier_bench", jeweler, "Silver Cloud Paris & London Bench", strings.TrimSpace(req.Notes), issuedAt)
	assayEvent := s.appendEventLocked(serial, "assay_office", assayOffice, assayOffice, fmt.Sprintf("Hallmarked %s (%d per mille)", cert.HallmarkCode, cert.FinenessPerMille), issuedAt.Add(time.Second))
	cert.CustodyTimeline = append(cert.CustodyTimeline, benchEvent, assayEvent)

	s.certificates[serial] = cert
	return cloneCertificate(cert), nil
}

// RecordCustodyEvent appends a new audited custody event to both the global chain and the certificate.
func (s *Store) RecordCustodyEvent(serial string, req CustodyTransferRequest) (Certificate, error) {
	stage := strings.ToLower(strings.TrimSpace(req.Stage))
	if !validStages[stage] {
		return Certificate{}, fmt.Errorf("%w: unsupported custody stage %q", ErrValidation, req.Stage)
	}
	if strings.TrimSpace(req.Actor) == "" {
		return Certificate{}, fmt.Errorf("%w: actor is required", ErrValidation)
	}
	if strings.TrimSpace(req.Location) == "" {
		return Certificate{}, fmt.Errorf("%w: location is required", ErrValidation)
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	key := strings.ToUpper(strings.TrimSpace(serial))
	cert, ok := s.certificates[key]
	if !ok {
		return Certificate{}, ErrNotFound
	}

	ev := s.appendEventLocked(cert.Serial, stage, strings.TrimSpace(req.Actor), strings.TrimSpace(req.Location), strings.TrimSpace(req.Notes), s.nowFn().UTC().Truncate(time.Second))
	cert.CustodyTimeline = append(cert.CustodyTimeline, ev)
	cert.CurrentStage = stage

	return cloneCertificate(cert), nil
}

// VerifyCertificate checks both the HMAC-SHA256 verification seal and every hash-linked custody event.
func (s *Store) VerifyCertificate(serial string) (CertificateVerification, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	key := strings.ToUpper(strings.TrimSpace(serial))
	cert, ok := s.certificates[key]
	if !ok {
		return CertificateVerification{}, ErrNotFound
	}

	expectedSeal := s.computeSeal(cert)
	sealValid := hmac.Equal([]byte(expectedSeal), []byte(cert.VerificationSeal))

	chainValid := len(cert.CustodyTimeline) > 0
	var reason string
	if !sealValid {
		reason = "HMAC verification seal mismatch"
	}

	for _, ev := range cert.CustodyTimeline {
		idx := int(ev.Sequence - 1)
		if idx < 0 || idx >= len(s.chain) {
			chainValid = false
			reason = fmt.Sprintf("event sequence %d outside ledger bounds", ev.Sequence)
			break
		}
		ledgerEv := s.chain[idx]
		if ledgerEv != ev {
			chainValid = false
			reason = fmt.Sprintf("timeline event %d diverges from canonical ledger", ev.Sequence)
			break
		}
		expectedPrev := GenesisHash
		if idx > 0 {
			expectedPrev = s.chain[idx-1].EventHash
		}
		if ledgerEv.PreviousHash != expectedPrev || computeEventHash(ledgerEv) != ledgerEv.EventHash {
			chainValid = false
			reason = fmt.Sprintf("hash chain broken at block %d", ev.Sequence)
			break
		}
	}

	return CertificateVerification{
		Serial:        cert.Serial,
		Valid:         sealValid && chainValid,
		SealValid:     sealValid,
		ChainValid:    chainValid,
		EventsChecked: len(cert.CustodyTimeline),
		Reason:        reason,
	}, nil
}

// VerifyLedger audits the entire global custody hash chain from genesis to tip.
func (s *Store) VerifyLedger() LedgerVerification {
	s.mu.RLock()
	defer s.mu.RUnlock()

	res := LedgerVerification{
		Valid:       true,
		BlockCount:  len(s.chain),
		GenesisHash: GenesisHash,
		HeadHash:    GenesisHash,
	}

	prev := GenesisHash
	for i, ev := range s.chain {
		expectedSeq := int64(i + 1)
		if ev.Sequence != expectedSeq {
			res.Valid = false
			res.FailedAtBlock = expectedSeq
			res.Reason = fmt.Sprintf("expected sequence %d, got %d", expectedSeq, ev.Sequence)
			return res
		}
		if ev.PreviousHash != prev {
			res.Valid = false
			res.FailedAtBlock = expectedSeq
			res.Reason = fmt.Sprintf("previous hash mismatch at block %d", expectedSeq)
			return res
		}
		if computeEventHash(ev) != ev.EventHash {
			res.Valid = false
			res.FailedAtBlock = expectedSeq
			res.Reason = fmt.Sprintf("event hash mismatch at block %d", expectedSeq)
			return res
		}
		prev = ev.EventHash
	}

	res.HeadHash = prev
	return res
}

func (s *Store) appendEventLocked(serial, stage, actor, location, notes string, recordedAt time.Time) CustodyEvent {
	prevHash := GenesisHash
	if len(s.chain) > 0 {
		prevHash = s.chain[len(s.chain)-1].EventHash
	}
	ev := CustodyEvent{
		Sequence:     int64(len(s.chain) + 1),
		Serial:       serial,
		Stage:        stage,
		Actor:        actor,
		Location:     location,
		Notes:        notes,
		RecordedAt:   recordedAt.UTC().Truncate(time.Second),
		PreviousHash: prevHash,
	}
	ev.EventHash = computeEventHash(ev)
	s.chain = append(s.chain, ev)
	return ev
}

func (s *Store) computeSeal(cert *Certificate) string {
	canonical := fmt.Sprintf(
		"%s|%s|%s|%s|%s|%d|%.2f|%s|%.2f|%s|%s|%s|%s|%s|%s",
		cert.Serial,
		cert.PieceID,
		cert.PieceName,
		cert.MetalID,
		cert.HallmarkCode,
		cert.FinenessPerMille,
		cert.WeightGrams,
		cert.Gemstone.GemstoneID,
		cert.Gemstone.CaratWeight,
		cert.Gemstone.ClarityGrade,
		cert.Gemstone.OriginRegion,
		cert.Gemstone.LotCode,
		cert.Gemstone.LabReportRef,
		cert.AssayOffice,
		cert.IssuedAt.UTC().Format(time.RFC3339),
	)
	mac := hmac.New(sha256.New, s.signingKey)
	mac.Write([]byte(canonical))
	return hex.EncodeToString(mac.Sum(nil))
}

func computeEventHash(ev CustodyEvent) string {
	payload := fmt.Sprintf(
		"%d|%s|%s|%s|%s|%s|%s|%s",
		ev.Sequence,
		ev.PreviousHash,
		ev.Serial,
		ev.Stage,
		ev.Actor,
		ev.Location,
		ev.Notes,
		ev.RecordedAt.UTC().Format(time.RFC3339),
	)
	sum := sha256.Sum256([]byte(payload))
	return hex.EncodeToString(sum[:])
}

func validateIssueRequest(req IssueRequest) error {
	if strings.TrimSpace(req.PieceID) == "" {
		return fmt.Errorf("%w: pieceId is required", ErrValidation)
	}
	if strings.TrimSpace(req.PieceName) == "" {
		return fmt.Errorf("%w: pieceName is required", ErrValidation)
	}
	if _, ok := supportedMetals[strings.ToLower(strings.TrimSpace(req.MetalID))]; !ok {
		return fmt.Errorf("%w: unsupported metalId %q", ErrValidation, req.MetalID)
	}
	if req.WeightGrams <= 0 || req.WeightGrams > 500 {
		return fmt.Errorf("%w: weightGrams must be between 0 and 500", ErrValidation)
	}
	gemID := strings.ToLower(strings.TrimSpace(req.Gemstone.GemstoneID))
	if !supportedGemstones[gemID] {
		return fmt.Errorf("%w: unsupported gemstoneId %q", ErrValidation, req.Gemstone.GemstoneID)
	}
	if req.Gemstone.CaratWeight < 0.10 || req.Gemstone.CaratWeight > 50.0 {
		return fmt.Errorf("%w: caratWeight must be between 0.10 and 50.00", ErrValidation)
	}
	clarity := strings.ToUpper(strings.TrimSpace(req.Gemstone.ClarityGrade))
	if !supportedClarity[clarity] {
		return fmt.Errorf("%w: unsupported clarityGrade %q", ErrValidation, req.Gemstone.ClarityGrade)
	}
	if strings.TrimSpace(req.Gemstone.OriginRegion) == "" {
		return fmt.Errorf("%w: gemstone originRegion is required", ErrValidation)
	}
	lot := strings.ToUpper(strings.TrimSpace(req.Gemstone.LotCode))
	if !lotCodePattern.MatchString(lot) {
		return fmt.Errorf("%w: lotCode must match pattern XX-YYYY-CODE (e.g. KP-2026-BOT441)", ErrValidation)
	}
	if strings.TrimSpace(req.Gemstone.LabReportRef) == "" {
		return fmt.Errorf("%w: gemstone labReportRef is required", ErrValidation)
	}
	return nil
}

func cloneCertificate(src *Certificate) Certificate {
	cp := *src
	cp.CustodyTimeline = make([]CustodyEvent, len(src.CustodyTimeline))
	copy(cp.CustodyTimeline, src.CustodyTimeline)
	return cp
}
