package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

type company struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Role string `json:"role"`
}

type companyDetail struct {
	company
	CreatedAt time.Time `json:"createdAt"`
}

// asUser runs work in one transaction that Postgres knows belongs to this person.
func asUser(ctx context.Context, pool *pgxpool.Pool, id string, work func(pgx.Tx) error) error {
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "select set_config('app.user_id', $1, true)", id); err != nil {
			return err
		}
		return work(tx)
	})
}

func companyRoutes(mux *http.ServeMux, pool *pgxpool.Pool, signedIn func(http.Handler) http.Handler) {
	handle := func(pattern string, work func(http.ResponseWriter, *http.Request) error) {
		mux.Handle(pattern, signedIn(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if err := work(w, r); err != nil {
				writeProblem(w, r, http.StatusInternalServerError, "Something went wrong on our side. Try again.", err)
			}
		})))
	}

	handle("GET /api/v1/me", func(w http.ResponseWriter, r *http.Request) error {
		person := currentUser(r)
		companies := []company{}
		err := asUser(r.Context(), pool, person.ID, func(tx pgx.Tx) error {
			rows, err := tx.Query(r.Context(), `
				select c.id::text, c.name, m.role from app.companies c
				join app.memberships m on m.company_id = c.id and m.user_id = $1
				order by c.name, c.id`, person.ID)
			if err != nil {
				return err
			}
			companies, err = pgx.AppendRows(companies, rows, pgx.RowToStructByPos[company])
			return err
		})
		if err != nil {
			return err
		}
		writeJSON(w, http.StatusOK, "application/json", map[string]any{"name": person.Name, "email": person.Email, "companies": companies})
		return nil
	})

	handle("GET /api/v1/companies/{id}", func(w http.ResponseWriter, r *http.Request) error {
		found, err := findCompany(r.Context(), pool, currentUser(r).ID, r.PathValue("id"))
		if errors.Is(err, pgx.ErrNoRows) {
			// The same answer whether it belongs to someone else or doesn't exist.
			writeProblem(w, r, http.StatusNotFound, "We can't find that company in your account.", nil)
			return nil
		}
		if err != nil {
			return err
		}
		writeJSON(w, http.StatusOK, "application/json", found)
		return nil
	})

	handle("POST /api/v1/companies", func(w http.ResponseWriter, r *http.Request) error {
		key := strings.ToLower(r.Header.Get("Idempotency-Key"))
		var input struct {
			Name string `json:"name"`
		}
		if !uuidPattern.MatchString(key) || json.NewDecoder(r.Body).Decode(&input) != nil {
			writeProblem(w, r, http.StatusBadRequest, "The request is not complete. Reload the page and try again.", nil)
			return nil
		}
		name := strings.TrimSpace(input.Name)
		if message := checkName(name); message != "" {
			writeFieldProblem(w, r, "name", message)
			return nil
		}
		person := currentUser(r)
		var id string
		err := asUser(r.Context(), pool, person.ID, func(tx pgx.Tx) error {
			return tx.QueryRow(r.Context(), "select app.create_company($1, $2, $3, $4)::text", name, key, person.Name, person.Email).Scan(&id)
		})
		if refused, ok := errors.AsType[*pgconn.PgError](err); ok && refused.Code == "TD001" {
			writeProblem(w, r, http.StatusConflict, "You can create up to three companies.", nil)
			return nil
		}
		if err != nil {
			return err
		}
		created, err := findCompany(r.Context(), pool, person.ID, id)
		if err != nil {
			return err
		}
		writeJSON(w, http.StatusCreated, "application/json", created)
		return nil
	})
}

func findCompany(ctx context.Context, pool *pgxpool.Pool, person, id string) (companyDetail, error) {
	var found companyDetail
	if !uuidPattern.MatchString(id) {
		return found, pgx.ErrNoRows
	}
	err := asUser(ctx, pool, person, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `
			select c.id::text, c.name, m.role, c.created_at from app.companies c
			join app.memberships m on m.company_id = c.id and m.user_id = $1
			where c.id = $2`, person, id).Scan(&found.ID, &found.Name, &found.Role, &found.CreatedAt)
	})
	return found, err
}

func checkName(name string) string {
	switch length := utf8.RuneCountInString(name); {
	case length < 2:
		return "Enter the company's name."
	case length > 100:
		return "Use 100 characters or fewer."
	case !utf8.ValidString(name) || strings.ContainsFunc(name, unicode.IsControl):
		return "Remove the characters that can't be shown."
	}
	return ""
}
