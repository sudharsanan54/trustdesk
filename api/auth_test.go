package main

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/lestrrat-go/jwx/v3/jwa"
	"github.com/lestrrat-go/jwx/v3/jwk"
	"github.com/lestrrat-go/jwx/v3/jwt"
)

const testUser = "11111111-1111-4111-8111-111111111111"

// signer stands in for Supabase.
type signer struct {
	*httptest.Server
	key   jwk.Key
	calls atomic.Int32
	down  atomic.Bool
}

func newKey(t *testing.T, id string) jwk.Key {
	t.Helper()
	raw, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	key, err := jwk.Import(raw)
	if err != nil {
		t.Fatal(err)
	}
	_ = key.Set("kid", id)
	_ = key.Set("alg", jwa.ES256())
	return key
}

func newSigner(t *testing.T) *signer {
	s := &signer{key: newKey(t, "key-1")}
	s.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		s.calls.Add(1)
		if s.down.Load() || r.URL.Path != "/.well-known/jwks.json" {
			http.Error(w, "down", http.StatusBadGateway)
			return
		}
		public, _ := s.key.PublicKey()
		_ = json.NewEncoder(w).Encode(map[string]any{"keys": []any{public}})
	}))
	t.Cleanup(s.Close)
	return s
}

func (s *signer) claims(id string) map[string]any {
	now := time.Now().Unix()
	return map[string]any{
		"iss": s.URL, "aud": "authenticated", "sub": id, "exp": now + 3600, "iat": now, "role": "authenticated",
		"email": id[:4] + "@example.com", "aal": "aal2",
		"amr":           []any{map[string]any{"method": "oauth", "timestamp": now}, map[string]any{"method": "totp", "timestamp": now}},
		"user_metadata": map[string]any{"full_name": "Person " + id[:4]},
	}
}

func sign(t *testing.T, claims map[string]any, method jwa.SignatureAlgorithm, key any) string {
	t.Helper()
	token := jwt.New()
	for name, value := range claims {
		if err := token.Set(name, value); err != nil {
			t.Fatal(err)
		}
	}
	signed, err := jwt.Sign(token, jwt.WithKey(method, key))
	if err != nil {
		t.Fatal(err)
	}
	return string(signed)
}

func (s *signer) token(t *testing.T, id string) string {
	return sign(t, s.claims(id), jwa.ES256(), s.key)
}

func ask(handler http.Handler, token string) *httptest.ResponseRecorder {
	r := httptest.NewRequest("GET", "/", nil)
	if token != "" {
		r.Header.Set("Authorization", "Bearer "+token)
	}
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, r)
	return w
}

func TestTokenCheck(t *testing.T) {
	s := newSigner(t)
	reached := false
	handler := requireUser(s.URL)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		reached = true
		if got := currentUser(r); got != (user{testUser, "1111@example.com", "Person 1111"}) {
			t.Errorf("got %+v", got)
		}
	}))
	if w := ask(handler, s.token(t, testUser)); w.Code != http.StatusOK || !reached {
		t.Fatalf("a good token was refused: %d %s", w.Code, w.Body)
	}

	change := func(edit func(map[string]any)) string {
		claims := s.claims(testUser)
		edit(claims)
		return sign(t, claims, jwa.ES256(), s.key)
	}
	public, _ := s.key.PublicKey()
	publicJSON, _ := json.Marshal(public)
	shared, _ := jwk.Import(publicJSON)
	_ = shared.Set("kid", "key-1")
	stranger := newKey(t, "key-1")
	good := s.token(t, testUser)
	parts := strings.Split(good, ".")
	encode := base64.RawURLEncoding.EncodeToString
	old := time.Now().Add(-13 * time.Hour).Unix()

	for name, token := range map[string]string{
		"no token":         "",
		"not a token":      "abc",
		"another key":      sign(t, s.claims(testUser), jwa.ES256(), stranger),
		"a shared secret":  sign(t, s.claims(testUser), jwa.HS256(), shared),
		"unsigned":         encode([]byte(`{"alg":"none","kid":"key-1"}`)) + "." + parts[1] + ".",
		"changed after":    parts[0] + "." + encode([]byte(strings.Replace(mustDecode(t, parts[1]), testUser, "22222222-2222-4222-8222-222222222222", 1))) + "." + parts[2],
		"another project":  change(func(c map[string]any) { c["iss"] = "https://other.supabase.co/auth/v1" }),
		"another audience": change(func(c map[string]any) { c["aud"] = "anon" }),
		"expired":          change(func(c map[string]any) { c["exp"] = time.Now().Unix() - 60 }),
		"no end time":      change(func(c map[string]any) { delete(c, "exp") }),
		"one step only":    change(func(c map[string]any) { c["aal"] = "aal1" }),
		"no level":         change(func(c map[string]any) { delete(c, "aal") }),
		"old two-step":     change(func(c map[string]any) { c["amr"] = []any{map[string]any{"method": "totp", "timestamp": old}} }),
		"no two-step method": change(func(c map[string]any) {
			c["amr"] = []any{map[string]any{"method": "oauth", "timestamp": time.Now().Unix()}}
		}),
		"no person":           change(func(c map[string]any) { delete(c, "sub") }),
		"person not a number": change(func(c map[string]any) { c["sub"] = "' or 1=1 --" }),
		"no email":            change(func(c map[string]any) { delete(c, "email") }),
	} {
		reached = false
		if w := ask(handler, token); w.Code != http.StatusUnauthorized || reached {
			t.Errorf("%s: got %d, reached the page: %v", name, w.Code, reached)
		}
	}
}

func mustDecode(t *testing.T, part string) string {
	t.Helper()
	decoded, err := base64.RawURLEncoding.DecodeString(part)
	if err != nil {
		t.Fatal(err)
	}
	return string(decoded)
}

func TestSigningKeys(t *testing.T) {
	s := newSigner(t)
	ok := http.HandlerFunc(func(http.ResponseWriter, *http.Request) {})

	s.down.Store(true)
	handler := requireUser(s.URL)(ok)
	if w := ask(handler, s.token(t, testUser)); w.Code != http.StatusServiceUnavailable {
		t.Errorf("without keys: got %d, want 503", w.Code)
	}

	s.down.Store(false)
	handler = requireUser(s.URL)(ok)
	s.calls.Store(0)
	for range 5 {
		if w := ask(handler, s.token(t, testUser)); w.Code != http.StatusOK {
			t.Fatalf("got %d", w.Code)
		}
	}
	for range 5 {
		ask(handler, sign(t, s.claims(testUser), jwa.ES256(), newKey(t, "made-up")))
	}
	if got := s.calls.Load(); got != 1 {
		t.Errorf("asked for the keys %d times, want 1", got)
	}
	s.down.Store(true)
	if w := ask(handler, s.token(t, testUser)); w.Code != http.StatusOK {
		t.Errorf("known keys stopped working when Supabase was away: %d", w.Code)
	}
}

func TestLimitIsPerPerson(t *testing.T) {
	limit := &limiter{}
	for range callsPerMinute {
		limit.allow("a")
	}
	if limit.allow("a") {
		t.Error("the limit was not applied")
	}
	if !limit.allow("b") {
		t.Error("one person used up another's limit")
	}
}

func TestAVisitorWhoLeavesDoesNotBlockTheNext(t *testing.T) {
	s := newSigner(t)
	handler := requireUser(s.URL)(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	left, leave := context.WithCancel(t.Context())
	leave()
	r := httptest.NewRequest("GET", "/", nil).WithContext(left)
	r.Header.Set("Authorization", "Bearer "+s.token(t, testUser))
	handler.ServeHTTP(httptest.NewRecorder(), r)
	if w := ask(handler, s.token(t, testUser)); w.Code != http.StatusOK {
		t.Errorf("the next visitor got %d", w.Code)
	}
}

func TestSlowSupabaseDoesNotDelayKnownKeys(t *testing.T) {
	s := newSigner(t)
	keys := &signingKeys{url: s.URL + "/.well-known/jwks.json"}
	if _, err := keys.get("key-1"); err != nil {
		t.Fatal(err)
	}
	release, asked := make(chan struct{}), make(chan struct{}, 1)
	slow := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		asked <- struct{}{}
		<-release
	}))
	defer slow.Close()
	defer close(release)
	keys.url, keys.tried, keys.fetched = slow.URL, time.Time{}, time.Now().Add(-keysFreshFor-time.Minute)

	answered := make(chan error, 2)
	go func() {
		for range 2 {
			_, err := keys.get("key-1")
			answered <- err
		}
	}()
	<-asked // The refresh is running, and stuck.
	for range 2 {
		select {
		case err := <-answered:
			if err != nil {
				t.Error(err)
			}
		case <-time.After(2 * time.Second):
			t.Fatal("a visitor had to wait for Supabase")
		}
	}
}
