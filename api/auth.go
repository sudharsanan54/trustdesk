package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/lestrrat-go/jwx/v3/jwk"
	"github.com/lestrrat-go/jwx/v3/jws"
	"github.com/lestrrat-go/jwx/v3/jwt"
)

const (
	defaultIssuer  = "https://ksrklmsrkbuitvharsfz.supabase.co/auth/v1"
	twoStepLasts   = 12 * time.Hour
	keysFreshFor   = 10 * time.Minute // Supabase asks for no longer.
	keysUsableFor  = time.Hour        // While Supabase can't be reached.
	callsPerMinute = 120
)

var (
	errNoKeys   = errors.New("the signing keys could not be fetched")
	uuidPattern = regexp.MustCompile(`^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$`)
)

type user struct{ ID, Email, Name string }

type userKey struct{}

func currentUser(r *http.Request) user { return r.Context().Value(userKey{}).(user) }

// signingKeys holds Supabase's public keys.
type signingKeys struct {
	url string

	downloading sync.Mutex // One download at a time. Also guards tried.
	tried       time.Time

	mu      sync.Mutex
	set     jwk.Set
	fetched time.Time
}

func (k *signingKeys) saved() (jwk.Set, time.Duration) {
	k.mu.Lock()
	defer k.mu.Unlock()
	return k.set, time.Since(k.fetched)
}

// get only makes a visitor wait when there is no key for their token yet.
func (k *signingKeys) get(keyID string) (jwk.Set, error) {
	set, age := k.saved()
	if set != nil && age < keysUsableFor {
		if _, known := set.LookupKeyID(keyID); known {
			if age > keysFreshFor {
				go k.download()
			}
			return set, nil
		}
	}
	k.download()
	if set, age = k.saved(); set == nil || age > keysUsableFor {
		return nil, errNoKeys
	}
	return set, nil
}

// download is not tied to one visitor: others may be waiting for it when that visitor leaves.
func (k *signingKeys) download() {
	k.downloading.Lock()
	defer k.downloading.Unlock()
	// Someone else just did it. Made-up key names must not make us call Supabase every time.
	if time.Since(k.tried) < 10*time.Second {
		return
	}
	k.tried = time.Now()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	set, err := jwk.Fetch(ctx, k.url)
	if err != nil || set.Len() == 0 {
		slog.Error("signing keys not fetched", "kind", kindOf(err))
		return
	}
	k.mu.Lock()
	defer k.mu.Unlock()
	k.set, k.fetched = set, time.Now()
}

// requireUser lets a request through only with a token from our own Supabase project, after two-step verification.
func requireUser(issuer string) func(http.Handler) http.Handler {
	keys := &signingKeys{url: issuer + "/.well-known/jwks.json"}
	limit := &limiter{}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			raw, found := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
			if !found {
				writeProblem(w, r, http.StatusUnauthorized, "Sign in to continue.", nil)
				return
			}
			person, err := checkToken(keys, issuer, raw)
			if errors.Is(err, errNoKeys) {
				writeProblem(w, r, http.StatusServiceUnavailable, "We can't check sign-ins right now. Try again in a minute.", err)
				return
			}
			if err != nil {
				writeProblem(w, r, http.StatusUnauthorized, "Your sign-in has ended. Sign in again.", nil)
				return
			}
			if !limit.allow(person.ID) {
				w.Header().Set("Retry-After", "60")
				writeProblem(w, r, http.StatusTooManyRequests, "Too many requests. Wait a minute, then try again.", nil)
				return
			}
			next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), userKey{}, person)))
		})
	}
}

// keyID reads which key a token says it used. Nothing is trusted yet: the signature is checked afterwards.
func keyID(raw string) string {
	message, err := jws.Parse([]byte(raw))
	if err != nil || len(message.Signatures()) != 1 {
		return ""
	}
	id, _ := message.Signatures()[0].ProtectedHeaders().KeyID()
	return id
}

func checkToken(keys *signingKeys, issuer, raw string) (user, error) {
	set, err := keys.get(keyID(raw))
	if err != nil {
		return user{}, err
	}
	token, err := jwt.Parse([]byte(raw),
		jwt.WithKeySet(set), // Each key names its own method, so a token can't choose a weaker one.
		jwt.WithIssuer(issuer),
		jwt.WithAudience("authenticated"),
		jwt.WithRequiredClaim("exp"),
		jwt.WithRequiredClaim("sub"),
		jwt.WithAcceptableSkew(30*time.Second),
	)
	if err != nil {
		return user{}, err
	}
	var person user
	var level string
	person.ID, _ = token.Subject()
	_ = token.Get("email", &person.Email)
	_ = token.Get("aal", &level)
	if !uuidPattern.MatchString(person.ID) || person.Email == "" || level != "aal2" || !recentTwoStep(token) {
		return user{}, errors.New("the sign-in is not complete")
	}
	person.Name = displayName(token, person.Email)
	return person, nil
}

// recentTwoStep reads when the authenticator code was entered. Refreshing a token does not change it.
func recentTwoStep(token jwt.Token) bool {
	var methods []any
	if token.Get("amr", &methods) != nil {
		return false
	}
	for _, entry := range methods {
		method, _ := entry.(map[string]any)
		at, _ := method["timestamp"].(float64)
		if method["method"] == "totp" && time.Since(time.Unix(int64(at), 0)) < twoStepLasts {
			return true
		}
	}
	return false
}

// displayName is only for showing. People can change it at Google, so nothing may depend on it.
func displayName(token jwt.Token, fallback string) string {
	var profile map[string]any
	_ = token.Get("user_metadata", &profile)
	name, _ := profile["full_name"].(string)
	name = strings.TrimSpace(name)
	if name == "" {
		return fallback
	}
	if letters := []rune(name); len(letters) > 200 {
		name = string(letters[:200])
	}
	return name
}

// limiter counts calls per person per minute.
// shortcut: counts live in this one process, move them to the database if the API ever runs as several copies.
type limiter struct {
	mu     sync.Mutex
	minute int64
	calls  map[string]int
}

func (l *limiter) allow(id string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if now := time.Now().Unix() / 60; now != l.minute {
		l.minute, l.calls = now, map[string]int{}
	}
	l.calls[id]++
	return l.calls[id] <= callsPerMinute
}
