package main

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"log/slog"
	"net/http"
	"time"
)

type problem struct {
	Title     string `json:"title"`
	Status    int    `json:"status"`
	Detail    string `json:"detail"`
	Reference string `json:"reference"`
}

// newServer takes the database check as a function, so tests can make it fail.
func newServer(ping func(context.Context) error) http.Handler {
	mux := http.NewServeMux()

	// The host calls this often. It must not touch the database.
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, "application/json", map[string]string{"status": "ok"})
	})

	mux.HandleFunc("/api/v1/status", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			writeProblem(w, r, http.StatusMethodNotAllowed, "This address only accepts GET.", nil)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()
		if err := ping(ctx); err != nil {
			writeProblem(w, r, http.StatusServiceUnavailable, "The database is not answering. Try again in a minute.", err)
			return
		}
		writeJSON(w, http.StatusOK, "application/json", map[string]string{"status": "ready"})
	})

	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		writeProblem(w, r, http.StatusNotFound, "There is nothing at this address.", nil)
	})

	return protect(mux)
}

func protect(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Cache-Control", "no-store")
		// The Worker checks this, so it never passes on a stranger's answer.
		h.Set("X-TrustDesk-API", "1")
		defer func() {
			if reason := recover(); reason != nil {
				if reason == http.ErrAbortHandler {
					panic(reason)
				}
				// The reason may hold personal data, so only its kind is logged.
				slog.Error("panic", "kind", typeName(reason))
				writeProblem(w, r, http.StatusInternalServerError, "Something went wrong on our side. Try again.", nil)
			}
		}()
		r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
		next.ServeHTTP(w, r)
	})
}

func writeProblem(w http.ResponseWriter, r *http.Request, status int, detail string, cause error) {
	reference := rand.Text()[:10]
	if status >= 500 {
		slog.Error("request failed", "reference", reference, "method", r.Method, "status", status, "kind", typeName(cause))
	}
	writeJSON(w, status, "application/problem+json", problem{http.StatusText(status), status, detail, reference})
}

func writeJSON(w http.ResponseWriter, status int, contentType string, body any) {
	w.Header().Set("Content-Type", contentType)
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}
