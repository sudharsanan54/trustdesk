// The TrustDesk API. It migrates as the database owner, then restarts itself as the restricted user.
package main

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"slices"
	"strings"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
)

const (
	ownerURLKey    = "DATABASE_OWNER_URL"
	appPasswordKey = "DATABASE_APP_PASSWORD"
	appURLKey      = "DATABASE_APP_URL"
)

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))
	if err := run(); err != nil {
		slog.Error("stopped", "reason", err.Error())
		os.Exit(1)
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	if owner := os.Getenv(ownerURLKey); owner != "" {
		migrateCtx, cancel := context.WithTimeout(ctx, 2*time.Minute)
		defer cancel()
		address, err := migrate(migrateCtx, owner, os.Getenv(appPasswordKey))
		if err != nil {
			return err
		}
		return restartWithoutOwner(address)
	}

	pool, err := openPool(ctx, os.Getenv(appURLKey))
	if err != nil {
		return err
	}
	defer pool.Close()
	if err := checkRole(ctx, pool); err != nil {
		return err
	}
	issuer := cmp.Or(os.Getenv("AUTH_ISSUER"), defaultIssuer)
	return serve(ctx, newServer(pool.Ping, func(mux *http.ServeMux) {
		companyRoutes(mux, pool, requireUser(issuer))
	}))
}

// restartWithoutOwner replaces this process, so the owner's address is gone from its settings and memory.
func restartWithoutOwner(appAddress string) error {
	program, err := os.Executable()
	if err != nil {
		return err
	}
	// #nosec G204 -- this program restarts itself; nothing here comes from a request.
	return syscall.Exec(program, os.Args, appEnvironment(os.Environ(), appAddress)) // nosemgrep
}

func appEnvironment(current []string, appAddress string) []string {
	kept := slices.DeleteFunc(slices.Clone(current), func(entry string) bool {
		key, _, _ := strings.Cut(entry, "=")
		return key == ownerURLKey || key == appPasswordKey || key == appURLKey
	})
	return append(kept, appURLKey+"="+appAddress)
}

func serve(ctx context.Context, handler http.Handler) error {
	port := cmp.Or(os.Getenv("PORT"), "8080")
	server := &http.Server{
		Addr:              ":" + port,
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       2 * time.Minute,
		MaxHeaderBytes:    16 << 10,
	}
	stopped := make(chan error, 1)
	go func() { stopped <- server.ListenAndServe() }()
	slog.Info("listening", "port", port)

	select {
	case err := <-stopped:
		return err
	case <-ctx.Done():
	}
	closing, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	if err := server.Shutdown(closing); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

// kindOf describes an error for the log. Its text may hold personal data or an address, so that stays out.
func kindOf(value any) string {
	if err, ok := value.(error); ok {
		if refused, ok := errors.AsType[*pgconn.PgError](err); ok {
			return "Postgres error " + refused.Code
		}
	}
	return fmt.Sprintf("%T", value)
}
