package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/natalia-79/silver-cloud-jewelry/services/provenance-ledger/internal/httpapi"
	"github.com/natalia-79/silver-cloud-jewelry/services/provenance-ledger/internal/ledger"
)

func main() {
	verifyOnly := flag.Bool("verify-chain", false, "Audit the provenance hash chain and exit")
	flag.Parse()

	signingKey := os.Getenv("PROVENANCE_SIGNING_KEY")
	store := ledger.NewStore(signingKey)

	if *verifyOnly {
		audit := store.VerifyLedger()
		out, _ := json.MarshalIndent(audit, "", "  ")
		fmt.Println(string(out))
		if !audit.Valid {
			os.Exit(1)
		}
		return
	}

	host := os.Getenv("HOST")
	if host == "" {
		host = "0.0.0.0"
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "8092"
	}
	addr := fmt.Sprintf("%s:%s", host, port)

	srv := &http.Server{
		Addr:              addr,
		Handler:           httpapi.NewServer(store),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      15 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	errCh := make(chan error, 1)
	go func() {
		log.Printf("Silver Cloud Provenance & Assay Ledger listening on http://%s", addr)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
	}()

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)

	select {
	case err := <-errCh:
		log.Fatalf("server failed: %v", err)
	case sig := <-sigCh:
		log.Printf("received %s, shutting down gracefully", sig)
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := srv.Shutdown(ctx); err != nil {
			log.Printf("graceful shutdown error: %v", err)
		}
	}
}
