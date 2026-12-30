package main

import (
	"context"
	"crypto/rand"
	"net/url"
	"os"
	"strings"
	"sync"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const testPassword = "test-only-password-for-app'\\user"

// newDatabase makes an empty database whose owner is not a superuser, as on Supabase.
func newDatabase(t *testing.T) string {
	t.Helper()
	admin := os.Getenv("TEST_DATABASE_URL")
	if admin == "" {
		if os.Getenv("CI") != "" {
			t.Fatal("TEST_DATABASE_URL is not set")
		}
		t.Skip("TEST_DATABASE_URL is not set")
	}
	ctx := t.Context()
	conn, err := pgx.Connect(ctx, admin)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close(ctx)
	name := "test_" + strings.ToLower(rand.Text()[:12])
	for _, sql := range []string{
		// The restricted user is shared by the whole server, so its creator must be too.
		`do $$ begin create role test_owner login createrole password 'owner'; exception when duplicate_object or unique_violation then null; end $$`,
		"create database " + name + " owner test_owner",
	} {
		if _, err := conn.Exec(ctx, sql); err != nil {
			t.Fatal(err)
		}
	}
	t.Cleanup(func() {
		ctx := context.Background()
		conn, err := pgx.Connect(ctx, admin)
		if err != nil {
			t.Error(err)
			return
		}
		defer conn.Close(ctx)
		if _, err := conn.Exec(ctx, "drop database "+name+" with (force)"); err != nil {
			t.Error(err)
		}
	})
	u, err := url.Parse(admin)
	if err != nil {
		t.Fatal(err)
	}
	u.Path, u.User = "/"+name, url.UserPassword("test_owner", "owner")
	return u.String()
}

func open(t *testing.T, address string) *pgxpool.Pool {
	t.Helper()
	pool, err := openPool(t.Context(), address)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return pool
}

func TestRestrictedUser(t *testing.T) {
	owner := newDatabase(t)
	address, err := migrate(t.Context(), owner, testPassword)
	if err != nil {
		t.Fatal(err)
	}
	app := open(t, address)
	if err := checkRole(t.Context(), app); err != nil {
		t.Fatal(err)
	}

	// A table with a row rule that lets nobody in, readable only through that rule.
	if _, err := open(t, owner).Exec(t.Context(), `
		create table app.probe (id int);
		insert into app.probe values (1);
		alter table app.probe enable row level security;
		grant select on app.probe to trustdesk_app`); err != nil {
		t.Fatal(err)
	}
	var rows int
	if err := app.QueryRow(t.Context(), "select count(*) from app.probe").Scan(&rows); err != nil || rows != 0 {
		t.Errorf("row rules did not apply: %d rows, %v", rows, err)
	}

	for name, sql := range map[string]string{
		"create a table":         "create table app.mine (id int)",
		"create a public table":  "create table public.mine (id int)",
		"create a schema":        "create schema mine",
		"change data":            "insert into app.probe values (2)",
		"switch off row rules":   "alter table app.probe disable row level security",
		"read migration history": "select * from migrations.applied",
		"become the owner":       "set role test_owner",
	} {
		if _, err := app.Exec(t.Context(), sql); err == nil {
			t.Errorf("the restricted user could %s", name)
		}
	}
}

func TestMigrateTwiceAtOnceAndAgain(t *testing.T) {
	owner := newDatabase(t)
	var wait sync.WaitGroup
	for range 4 {
		wait.Go(func() {
			if _, err := migrate(t.Context(), owner, testPassword); err != nil {
				t.Error(err)
			}
		})
	}
	wait.Wait()

	files, err := migrationFiles.ReadDir("migrations")
	if err != nil {
		t.Fatal(err)
	}
	var applied int
	if err := open(t, owner).QueryRow(t.Context(), "select count(*) from migrations.applied").Scan(&applied); err != nil || applied != len(files) {
		t.Errorf("%d migrations applied, want %d: %v", applied, len(files), err)
	}
}

func TestPasswordIsOnlyResetWhenItChanges(t *testing.T) {
	owner := newDatabase(t)
	admin := open(t, os.Getenv("TEST_DATABASE_URL"))
	stored := func(password string) (secret string) {
		t.Helper()
		if _, err := migrate(t.Context(), owner, password); err != nil {
			t.Fatal(err)
		}
		if err := admin.QueryRow(t.Context(), "select rolpassword from pg_authid where rolname = $1", appRole).Scan(&secret); err != nil {
			t.Fatal(err)
		}
		return secret
	}
	first := stored(testPassword)
	if stored(testPassword) != first {
		t.Error("an unchanged password was reset, which makes the pooler refuse the next sign-in")
	}
	if stored(testPassword+"-new") == first {
		t.Error("a new password was not applied")
	}
}

func TestStartRefusesThePrivilegedUser(t *testing.T) {
	if err := checkRole(t.Context(), open(t, newDatabase(t))); err == nil {
		t.Error("the owner was accepted")
	}
}

func TestShortPasswordIsRefused(t *testing.T) {
	if _, err := migrate(t.Context(), "postgres://localhost/none", "short"); err == nil {
		t.Error("a short password was accepted")
	}
}

func TestAppURLKeepsThePoolerProject(t *testing.T) {
	got, err := appURL("postgres://postgres.abc123:old@pooler.example.com:5432/postgres?sslmode=require", "a/b@c")
	if err != nil || got != "postgres://trustdesk_app.abc123:a%2Fb%40c@pooler.example.com:5432/postgres?sslmode=require" {
		t.Errorf("got %q, %v", got, err)
	}
}

func TestRemoteDatabaseMustProveItself(t *testing.T) {
	if _, err := connectionConfig("postgres://u:hidden@db.example.com/x?sslmode=disable"); err == nil || strings.Contains(err.Error(), "hidden") {
		t.Errorf("unencrypted address: %v", err)
	}
	for _, mode := range []string{"prefer", "require", "verify-full"} {
		config, err := connectionConfig("postgres://u:p@db.example.com/x?sslmode=" + mode)
		if err != nil {
			t.Fatal(err)
		}
		if config.TLSConfig.InsecureSkipVerify || config.TLSConfig.ServerName != "db.example.com" || len(config.Fallbacks) != 0 {
			t.Errorf("sslmode=%s does not check the server", mode)
		}
	}
	t.Setenv("DATABASE_CA_CERT", "not a certificate")
	if _, err := connectionConfig("postgres://u:p@db.example.com/x?sslmode=require"); err == nil {
		t.Error("a broken certificate was accepted")
	}
}
