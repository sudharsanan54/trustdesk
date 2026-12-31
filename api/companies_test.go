package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	personA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
	personB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
)

type site struct {
	handler http.Handler
	signer  *signer
	app     *pgxpool.Pool
	owner   *pgxpool.Pool
}

func newSite(t *testing.T) *site {
	t.Helper()
	ownerURL := newDatabase(t)
	address, err := migrate(t.Context(), ownerURL, testPassword)
	if err != nil {
		t.Fatal(err)
	}
	s := &site{signer: newSigner(t), app: open(t, address), owner: open(t, ownerURL)}
	s.handler = newServer(s.app.Ping, func(mux *http.ServeMux) { companyRoutes(mux, s.app, requireUser(s.signer.URL)) })
	return s
}

func (s *site) call(t *testing.T, person, method, path, body, key string) (int, map[string]any) {
	t.Helper()
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	r.Header.Set("Authorization", "Bearer "+s.signer.token(t, person))
	r.Header.Set("Idempotency-Key", key)
	w := httptest.NewRecorder()
	s.handler.ServeHTTP(w, r)
	var answer map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &answer); err != nil {
		t.Fatalf("%s %s: %q", method, path, w.Body)
	}
	return w.Code, answer
}

func requestKey(n string) string { return "00000000-0000-4000-8000-00000000000" + n }

func (s *site) create(t *testing.T, person, name, key string) string {
	t.Helper()
	status, answer := s.call(t, person, "POST", "/api/v1/companies", `{"name":"`+name+`"}`, key)
	if status != http.StatusCreated || answer["role"] != "privacy_lead" || answer["name"] != name {
		t.Fatalf("got %d %v", status, answer)
	}
	return answer["id"].(string)
}

func TestCompaniesStayApart(t *testing.T) {
	s := newSite(t)
	a := s.create(t, personA, "Nilgiri Parcel Works", requestKey("1"))
	b := s.create(t, personB, "Tern Hosting", requestKey("1")) // The same key from another person is a different request.

	if status, _ := s.call(t, personB, "GET", "/api/v1/companies/"+b, "", ""); status != http.StatusOK {
		t.Fatalf("B can't open its own company: %d", status)
	}
	_, missing := s.call(t, personA, "GET", "/api/v1/companies/"+requestKey("9"), "", "")
	status, theirs := s.call(t, personA, "GET", "/api/v1/companies/"+b, "", "")
	if status != http.StatusNotFound || theirs["detail"] != missing["detail"] {
		t.Errorf("A asked for B's company: %d %v", status, theirs)
	}
	_, me := s.call(t, personA, "GET", "/api/v1/me", "", "")
	if list := me["companies"].([]any); len(list) != 1 || list[0].(map[string]any)["id"] != a {
		t.Errorf("A sees %v", list)
	}

	// The API's checks are gone here: this is the database alone, as the API's own user.
	inDatabase := func(person, sql string, args ...any) (rows int64, err error) {
		err = asUser(t.Context(), s.app, person, func(tx pgx.Tx) error {
			tag, err := tx.Exec(t.Context(), sql, args...)
			rows = tag.RowsAffected()
			return err
		})
		return rows, err
	}
	for _, sql := range []string{"select id from app.companies", "select user_id from app.memberships"} {
		if rows, err := inDatabase(personA, sql); err != nil || rows != 1 {
			t.Errorf("%s: %d rows, want 1: %v", sql, rows, err)
		}
	}
	if rows, err := inDatabase(personA, "select id from app.companies where id = $1", b); err != nil || rows != 0 {
		t.Errorf("the database showed B's company to A: %d %v", rows, err)
	}
	for name, sql := range map[string]string{
		"join":             "insert into app.memberships values ($1, '" + personA + "', 'privacy_lead', 'A', 'a@example.com')",
		"rename":           "update app.companies set name = 'Taken' where id = $1",
		"change role":      "update app.memberships set role = 'employee' where company_id = $1",
		"delete":           "delete from app.companies where id = $1",
		"see request keys": "select request_key from app.companies where id = $1",
	} {
		if _, err := inDatabase(personA, sql, b); err == nil {
			t.Errorf("the database let A %s", name)
		}
	}
}

func TestTheUserIsForgottenAfterEachRequest(t *testing.T) {
	s := newSite(t)
	s.create(t, personA, "Nilgiri Parcel Works", requestKey("1"))
	conn, err := s.app.Acquire(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Release()
	count := func() (rows int) {
		t.Helper()
		if err := conn.QueryRow(t.Context(), "select count(*) from app.companies").Scan(&rows); err != nil {
			t.Fatal(err)
		}
		return rows
	}
	if got := count(); got != 0 {
		t.Errorf("with no user set: %d rows", got)
	}
	err = pgx.BeginFunc(t.Context(), conn, func(tx pgx.Tx) error {
		_, err := tx.Exec(t.Context(), "select set_config('app.user_id', $1, true)", personA)
		if got := count(); got != 1 {
			t.Errorf("with A set: %d rows", got)
		}
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	if got := count(); got != 0 {
		t.Errorf("A was still set on the shared connection: %d rows", got)
	}
}

func TestPressingCreateTwiceMakesOneCompany(t *testing.T) {
	s := newSite(t)
	var wait sync.WaitGroup
	ids := make([]string, 6)
	for i := range ids {
		wait.Go(func() {
			_, answer := s.call(t, personA, "POST", "/api/v1/companies", `{"name":"Coir & Lane"}`, requestKey("1"))
			ids[i], _ = answer["id"].(string)
		})
	}
	wait.Wait()
	for _, id := range ids {
		if id == "" || id != ids[0] {
			t.Fatalf("different answers: %v", ids)
		}
	}
	s.create(t, personA, "Second", requestKey("2"))
	s.create(t, personA, "Third", requestKey("3"))
	if status, _ := s.call(t, personA, "POST", "/api/v1/companies", `{"name":"Fourth"}`, requestKey("4")); status != http.StatusConflict {
		t.Errorf("a fourth company: got %d, want 409", status)
	}
	var total int
	if err := s.owner.QueryRow(context.Background(), "select count(*) from app.companies").Scan(&total); err != nil || total != 3 {
		t.Errorf("%d companies stored, want 3: %v", total, err)
	}
}

func TestCompanyNames(t *testing.T) {
	s := newSite(t)
	for body, want := range map[string]int{
		`{"name":"  "}`: 422, `{"name":"A"}`: 422, `{}`: 422, `{"name":"a\u0000b"}`: 422,
		`{"name":"` + strings.Repeat("அ", 101) + `"}`: 422, `not json`: 400,
	} {
		status, answer := s.call(t, personA, "POST", "/api/v1/companies", body, requestKey("1"))
		if status != want || (want == 422 && answer["fields"].(map[string]any)["name"] == "") {
			t.Errorf("%.30s: got %d %v", body, status, answer)
		}
	}
	if status, _ := s.call(t, personA, "POST", "/api/v1/companies", `{"name":"Fine"}`, ""); status != 400 {
		t.Errorf("without a request key: got %d", status)
	}
	s.create(t, personA, strings.Repeat("அ", 100), requestKey("1"))
}

func TestCompanyAddressesNeedSignIn(t *testing.T) {
	s := newSite(t)
	for _, address := range []string{"GET /api/v1/me", "POST /api/v1/companies", "GET /api/v1/companies/" + requestKey("1")} {
		method, path, _ := strings.Cut(address, " ")
		w := httptest.NewRecorder()
		s.handler.ServeHTTP(w, httptest.NewRequest(method, path, nil))
		if w.Code != http.StatusUnauthorized {
			t.Errorf("%s without a sign-in: got %d", address, w.Code)
		}
	}
}
