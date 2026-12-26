package httpapi

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"

	"github.com/natalia-79/silver-cloud-jewelry/services/provenance-ledger/internal/ledger"
)

const maxRequestBodyBytes = 1 << 20 // 1 MiB

// Server exposes the Provenance & Assay Ledger over HTTP/JSON.
type Server struct {
	store *ledger.Store
	mux   *http.ServeMux
}

// NewServer constructs an HTTP handler backed by the given ledger Store.
func NewServer(store *ledger.Store) *Server {
	s := &Server{
		store: store,
		mux:   http.NewServeMux(),
	}
	s.routes()
	return s
}

func (s *Server) routes() {
	s.mux.HandleFunc("GET /healthz", s.handleHealth)
	s.mux.HandleFunc("GET /api/v1/certificates", s.handleListCertificates)
	s.mux.HandleFunc("POST /api/v1/certificates", s.handleIssueCertificate)
	s.mux.HandleFunc("GET /api/v1/certificates/{serial}", s.handleGetCertificate)
	s.mux.HandleFunc("POST /api/v1/certificates/{serial}/transfer", s.handleTransferCustody)
	s.mux.HandleFunc("GET /api/v1/certificates/{serial}/verify", s.handleVerifyCertificate)
	s.mux.HandleFunc("GET /api/v1/ledger/verify", s.handleVerifyLedger)
}

// ServeHTTP satisfies http.Handler and attaches standard security headers.
func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("X-Frame-Options", "DENY")
	s.mux.ServeHTTP(w, r)
}

func (s *Server) handleHealth(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, s.store.Health())
}

func (s *Server) handleListCertificates(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	certs := s.store.ListCertificates(ledger.CertificateFilter{
		MetalID:    q.Get("metal"),
		GemstoneID: q.Get("gemstone"),
		Origin:     q.Get("origin"),
		Stage:      q.Get("stage"),
	})
	writeJSON(w, http.StatusOK, map[string]any{
		"count":        len(certs),
		"certificates": certs,
	})
}

func (s *Server) handleGetCertificate(w http.ResponseWriter, r *http.Request) {
	serial := r.PathValue("serial")
	cert, err := s.store.GetCertificate(serial)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, cert)
}

func (s *Server) handleIssueCertificate(w http.ResponseWriter, r *http.Request) {
	var req ledger.IssueRequest
	if err := decodeJSON(w, r, &req); err != nil {
		writeJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	cert, err := s.store.IssueCertificate(req)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, cert)
}

func (s *Server) handleTransferCustody(w http.ResponseWriter, r *http.Request) {
	serial := r.PathValue("serial")
	var req ledger.CustodyTransferRequest
	if err := decodeJSON(w, r, &req); err != nil {
		writeJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	cert, err := s.store.RecordCustodyEvent(serial, req)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, cert)
}

func (s *Server) handleVerifyCertificate(w http.ResponseWriter, r *http.Request) {
	serial := r.PathValue("serial")
	verification, err := s.store.VerifyCertificate(serial)
	if err != nil {
		writeError(w, err)
		return
	}
	status := http.StatusOK
	if !verification.Valid {
		status = http.StatusConflict
	}
	writeJSON(w, status, verification)
}

func (s *Server) handleVerifyLedger(w http.ResponseWriter, _ *http.Request) {
	audit := s.store.VerifyLedger()
	status := http.StatusOK
	if !audit.Valid {
		status = http.StatusConflict
	}
	writeJSON(w, status, audit)
}

func decodeJSON(w http.ResponseWriter, r *http.Request, dst any) error {
	r.Body = http.MaxBytesReader(w, r.Body, maxRequestBodyBytes)
	dec := json.NewDecoder(r.Body)
	dec.DisallowUnknownFields()
	if err := dec.Decode(dst); err != nil {
		return errors.New("invalid JSON payload: " + err.Error())
	}
	if err := dec.Decode(&struct{}{}); err != io.EOF {
		return errors.New("request body must contain a single JSON object")
	}
	return nil
}

func writeError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ledger.ErrNotFound):
		writeJSONError(w, http.StatusNotFound, err.Error())
	case errors.Is(err, ledger.ErrValidation):
		writeJSONError(w, http.StatusBadRequest, strings.TrimPrefix(err.Error(), ledger.ErrValidation.Error()+": "))
	default:
		writeJSONError(w, http.StatusInternalServerError, "internal server error")
	}
}

func writeJSONError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}
