# Security

Report a problem privately through GitHub: **Security**, then **Report a vulnerability**. If that isn't available, contact the repository owner. Please don't open a public issue.

The threat list and protections are in [section 9 of the design](docs/design.md#9-security).

## In place now

- The API uses a database user that owns nothing and cannot bypass row rules. It refuses to start as any other user
- The API restarts itself after migrating, so the running program never holds the owner's database address
- Everyone signs in with Google and an authenticator code. The API checks the token's signature, project, audience, end time and that the code was entered in the last 12 hours
- The database decides which company's rows a person sees, even if the API has a bug. Tests prove it with the API's own checks removed
- The session is in a cookie that page scripts can't read. Changes sent from other sites are refused
- Requests are limited per network address at the Worker and per person at the API
- Remote database connections must be encrypted and prove their identity
- The Worker never forwards cookies, sends the API only a short-lived token, drops unknown headers, and refuses answers that aren't from it
- Pages allow only their own scripts, by fingerprint
- Secret, code and package scans on every pull request; GitHub actions pinned to exact versions

## Known gaps

- The API's own address is public. It answers only its status without a sign-in
- Signing out ends the session at Supabase, but a token already copied works until it expires, up to an hour
- Someone who loses their phone can't recover alone. The owner must remove the old authenticator in Supabase. Part 2B adds a second authenticator
- There is no backup yet. It comes in part 2B, before the first records
