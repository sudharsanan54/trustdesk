package main

import (
	"context"
	"crypto/x509"
	"embed"
	"errors"
	"fmt"
	"net"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	appRole = "trustdesk_app"
	// Any fixed number works. It stops two copies migrating at once.
	migrationLock = 7419022
)

//go:embed migrations/*.sql
var migrationFiles embed.FS

// migrate runs as the database owner and returns the address of the restricted user.
func migrate(ctx context.Context, ownerURL, appPassword string) (string, error) {
	if len(appPassword) < 24 {
		return "", errors.New("DATABASE_APP_PASSWORD must have at least 24 characters")
	}
	address, err := appURL(ownerURL, appPassword)
	if err != nil {
		return "", err
	}
	config, err := connectionConfig(ownerURL)
	if err != nil {
		return "", err
	}
	conn, err := pgx.ConnectConfig(ctx, config)
	if err != nil {
		return "", fmt.Errorf("could not connect as the database owner: %s", kindOf(err))
	}
	defer conn.Close(context.WithoutCancel(ctx))

	// One transaction: either every new migration is applied, or none.
	err = pgx.BeginFunc(ctx, conn, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "select pg_advisory_xact_lock($1)", migrationLock); err != nil {
			return err
		}
		// Resetting a working password would make Supabase's pooler refuse the next sign-in.
		if trySignIn(ctx, address) != nil {
			if err := setAppRole(ctx, tx, appPassword); err != nil {
				return err
			}
		}
		return applyMigrations(ctx, tx)
	})
	if err != nil {
		return "", fmt.Errorf("migration: %w", err)
	}
	// The pooler can remember an old password for a moment.
	for range 10 {
		if err = trySignIn(ctx, address); err == nil {
			return address, nil
		}
		time.Sleep(time.Second)
	}
	return "", fmt.Errorf("the restricted user cannot sign in: %s", kindOf(err))
}

func trySignIn(ctx context.Context, address string) error {
	config, err := connectionConfig(address)
	if err != nil {
		return err
	}
	conn, err := pgx.ConnectConfig(ctx, config)
	if err != nil {
		return err
	}
	defer conn.Close(context.WithoutCancel(ctx))
	return conn.Ping(ctx) // The pooler only reaches the database on the first query.
}

func setAppRole(ctx context.Context, tx pgx.Tx, password string) error {
	var exists bool
	if err := tx.QueryRow(ctx, "select exists (select from pg_roles where rolname = $1)", appRole).Scan(&exists); err != nil {
		return err
	}
	verb := "create"
	if exists {
		verb = "alter"
	}
	// Role commands take no parameters, so Postgres quotes the password for us.
	var statement string
	err := tx.QueryRow(ctx, "select format('%s role %I login password %L', $1::text, $2::text, $3::text)", verb, appRole, password).Scan(&statement)
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, statement); err != nil {
		return fmt.Errorf("could not set up the restricted user: %s", kindOf(err)) // The original error may quote the password.
	}
	return nil
}

func applyMigrations(ctx context.Context, tx pgx.Tx) error {
	_, err := tx.Exec(ctx, `
		create schema if not exists migrations;
		create table if not exists migrations.applied (name text primary key, applied_at timestamptz not null default now())`)
	if err != nil {
		return err
	}
	entries, err := migrationFiles.ReadDir("migrations") // Sorted by name.
	if err != nil {
		return err
	}
	for _, entry := range entries {
		tag, err := tx.Exec(ctx, "insert into migrations.applied (name) values ($1) on conflict do nothing", entry.Name())
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			continue
		}
		sql, err := migrationFiles.ReadFile("migrations/" + entry.Name())
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, string(sql)); err != nil {
			return fmt.Errorf("%s: %w", entry.Name(), err)
		}
	}
	return nil
}

// appURL swaps the owner for the restricted user. Supabase's pooler expects "user.project".
func appURL(ownerURL, password string) (string, error) {
	u, err := url.Parse(ownerURL)
	if err != nil {
		return "", errors.New("the database address is not valid")
	}
	user := appRole
	if _, project, found := strings.Cut(u.User.Username(), "."); found {
		user += "." + project
	}
	u.User = url.UserPassword(user, password)
	return u.String(), nil
}

// connectionConfig insists that a remote database proves its identity.
func connectionConfig(address string) (*pgx.ConnConfig, error) {
	config, err := pgx.ParseConfig(address)
	if err != nil {
		return nil, errors.New("the database address is not valid") // The original error may contain the address.
	}
	if err := verifyRemote(config); err != nil {
		return nil, err
	}
	return config, nil
}

func verifyRemote(config *pgx.ConnConfig) error {
	config.ConnectTimeout = 10 * time.Second
	if isLocal(config.Host) {
		return nil
	}
	if config.TLSConfig == nil {
		return errors.New("a remote database needs an encrypted connection: add sslmode=require")
	}
	config.TLSConfig.InsecureSkipVerify = false
	config.TLSConfig.VerifyPeerCertificate = nil
	config.TLSConfig.VerifyConnection = nil
	config.TLSConfig.ServerName = config.Host
	config.Fallbacks = nil // Never fall back to an unencrypted connection.
	if pem := os.Getenv("DATABASE_CA_CERT"); pem != "" {
		roots := x509.NewCertPool()
		if !roots.AppendCertsFromPEM([]byte(pem)) {
			return errors.New("DATABASE_CA_CERT is not a certificate")
		}
		config.TLSConfig.RootCAs = roots
	}
	return nil
}

func isLocal(host string) bool {
	ip := net.ParseIP(host)
	return host == "localhost" || host == "db" || strings.HasPrefix(host, "/") || (ip != nil && ip.IsLoopback())
}

func openPool(ctx context.Context, address string) (*pgxpool.Pool, error) {
	config, err := pgxpool.ParseConfig(address)
	if err != nil {
		return nil, errors.New("the database address is not valid")
	}
	if err := verifyRemote(config.ConnConfig); err != nil {
		return nil, err
	}
	config.MaxConns = 5 // The free database allows few connections.
	return pgxpool.NewWithConfig(ctx, config)
}

// checkRole refuses to serve with a user that could get around the row rules.
func checkRole(ctx context.Context, pool *pgxpool.Pool) error {
	var name string
	var privileged bool
	err := pool.QueryRow(ctx, `
		select current_user, rolsuper or rolbypassrls or rolcreaterole or rolcreatedb
			or exists (select from pg_auth_members where member = r.oid)
			or exists (select from pg_class where relowner = r.oid)
		from pg_roles r where rolname = current_user`).Scan(&name, &privileged)
	if err != nil {
		return fmt.Errorf("could not check the database user: %s", kindOf(err))
	}
	if name != appRole || privileged {
		return errors.New("the API must use the restricted database user")
	}
	return nil
}
