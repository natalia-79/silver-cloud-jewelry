package ledger

import "time"

// MetalSpec defines assay metadata for a supported Silver Cloud precious metal.
type MetalSpec struct {
	ID               string `json:"id"`
	DisplayName      string `json:"displayName"`
	HallmarkCode     string `json:"hallmarkCode"`
	FinenessPerMille int    `json:"finenessPerMille"`
}

// CustodyEvent represents a single hash-linked custody or assay step for a piece.
type CustodyEvent struct {
	Sequence     int64     `json:"sequence"`
	Serial       string    `json:"serial"`
	Stage        string    `json:"stage"`
	Actor        string    `json:"actor"`
	Location     string    `json:"location"`
	Notes        string    `json:"notes,omitempty"`
	RecordedAt   time.Time `json:"recordedAt"`
	PreviousHash string    `json:"previousHash"`
	EventHash    string    `json:"eventHash"`
}

// GemstoneProvenance captures ethical sourcing and gemological lab attributes.
type GemstoneProvenance struct {
	GemstoneID   string  `json:"gemstoneId"`
	CaratWeight  float64 `json:"caratWeight"`
	ClarityGrade string  `json:"clarityGrade"`
	OriginRegion string  `json:"originRegion"`
	LotCode      string  `json:"lotCode"`
	LabReportRef string  `json:"labReportRef"`
}

// Certificate is a hallmarked provenance record for a Silver Cloud piece.
type Certificate struct {
	Serial           string             `json:"serial"`
	PieceID          string             `json:"pieceId"`
	PieceName        string             `json:"pieceName"`
	MetalID          string             `json:"metalId"`
	HallmarkCode     string             `json:"hallmarkCode"`
	FinenessPerMille int                `json:"finenessPerMille"`
	WeightGrams      float64            `json:"weightGrams"`
	Gemstone         GemstoneProvenance `json:"gemstone"`
	AssayOffice      string             `json:"assayOffice"`
	CurrentStage     string             `json:"currentStage"`
	IssuedAt         time.Time          `json:"issuedAt"`
	VerificationSeal string             `json:"verificationSeal"`
	CustodyTimeline  []CustodyEvent     `json:"custodyTimeline"`
}

// CertificateFilter narrows certificate list results.
type CertificateFilter struct {
	MetalID    string
	GemstoneID string
	Origin     string
	Stage      string
}

// IssueRequest carries the payload to issue a new hallmark provenance certificate.
type IssueRequest struct {
	PieceID       string             `json:"pieceId"`
	PieceName     string             `json:"pieceName"`
	MetalID       string             `json:"metalId"`
	WeightGrams   float64            `json:"weightGrams"`
	Gemstone      GemstoneProvenance `json:"gemstone"`
	AssayOffice   string             `json:"assayOffice"`
	MasterJeweler string             `json:"masterJeweler"`
	Notes         string             `json:"notes,omitempty"`
}

// CustodyTransferRequest appends a new custody event to an existing certificate.
type CustodyTransferRequest struct {
	Stage    string `json:"stage"`
	Actor    string `json:"actor"`
	Location string `json:"location"`
	Notes    string `json:"notes,omitempty"`
}

// CertificateVerification summarizes cryptographic verification of a certificate.
type CertificateVerification struct {
	Serial        string `json:"serial"`
	Valid         bool   `json:"valid"`
	SealValid     bool   `json:"sealValid"`
	ChainValid    bool   `json:"chainValid"`
	EventsChecked int    `json:"eventsChecked"`
	Reason        string `json:"reason,omitempty"`
}

// LedgerVerification summarizes full hash-chain integrity across all custody events.
type LedgerVerification struct {
	Valid         bool   `json:"valid"`
	BlockCount    int    `json:"blockCount"`
	GenesisHash   string `json:"genesisHash"`
	HeadHash      string `json:"headHash"`
	FailedAtBlock int64  `json:"failedAtBlock,omitempty"`
	Reason        string `json:"reason,omitempty"`
}

// HealthSummary reports service readiness and current ledger metrics.
type HealthSummary struct {
	Status           string `json:"status"`
	Service          string `json:"service"`
	CertificateCount int    `json:"certificateCount"`
	ChainLength      int    `json:"chainLength"`
	HeadHash         string `json:"headHash"`
}
