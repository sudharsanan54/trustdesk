package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"
)

func call(t *testing.T, handler http.Handler, method, path string) (*httptest.ResponseRecorder, map[string]any) {
	t.Helper()
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, httptest.NewRequest(method, path, nil))
	var body map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
		t.Fatalf("%s %s did not return JSON: %q", method, path, w.Body)
	}
	return w, body
}

func TestServer(t *testing.T) {
	up := newServer(func(context.Context) error { return nil })
	down := newServer(func(context.Context) error { return errors.New("dial postgres://owner:secret@db.internal failed") })
	broken := newServer(func(context.Context) error { panic("customer name") })

	for name, test := range map[string]struct {
		handler      http.Handler
		method, path string
		status       int
	}{
		"health without a database": {down, "GET", "/healthz", 200},
		"status ready":              {up, "GET", "/api/v1/status", 200},
		"status without a database": {down, "GET", "/api/v1/status", 503},
		"unknown address":           {up, "GET", "/api/v1/nothing", 404},
		"outside the API":           {up, "GET", "/", 404},
		"wrong method":              {up, "POST", "/api/v1/status", 405},
		"panic":                     {broken, "GET", "/api/v1/status", 500},
	} {
		t.Run(name, func(t *testing.T) {
			w, body := call(t, test.handler, test.method, test.path)
			if w.Code != test.status {
				t.Fatalf("got %d, want %d", w.Code, test.status)
			}
			for header, want := range map[string]string{"X-Content-Type-Options": "nosniff", "Cache-Control": "no-store", "X-TrustDesk-API": "1"} {
				if got := w.Header().Get(header); got != want {
					t.Errorf("%s is %q, want %q", header, got, want)
				}
			}
			if test.status < 400 {
				return
			}
			if got := w.Header().Get("Content-Type"); got != "application/problem+json" {
				t.Errorf("content type is %q", got)
			}
			if body["status"] != float64(test.status) || body["title"] == "" || body["detail"] == "" || len(body["reference"].(string)) != 10 {
				t.Errorf("incomplete problem: %v", body)
			}
			for _, private := range []string{"secret", "postgres", "customer"} {
				if strings.Contains(w.Body.String(), private) {
					t.Errorf("the answer shows %q", private)
				}
			}
		})
	}
}

func TestAppEnvironmentDropsTheOwner(t *testing.T) {
	got := strings.Join(appEnvironment([]string{"PORT=1", "DATABASE_OWNER_URL=owner", "DATABASE_APP_PASSWORD=p", "DATABASE_APP_URL=old"}, "new"), " ")
	if got != "PORT=1 DATABASE_APP_URL=new" {
		t.Errorf("got %q", got)
	}
}

func TestLogsNameTheDatabaseErrorButNotItsText(t *testing.T) {
	refused := &pgconn.PgError{Code: "28P01", Message: "password authentication failed for customer@example.com"}
	if got := kindOf(fmt.Errorf("outer: %w", refused)); got != "Postgres error 28P01" {
		t.Errorf("got %q", got)
	}
	if got := kindOf(errors.New("customer@example.com")); strings.Contains(got, "customer") {
		t.Errorf("the log would show %q", got)
	}
}
