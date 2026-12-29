# Security

Report a problem privately through GitHub: **Security**, then **Report a vulnerability**. If that isn't available, contact the repository owner. Please don't open a public issue.

The threat list and protections are in [section 9 of the design](docs/design.md#9-security).

## In place now

- The API uses a database user that owns nothing and cannot bypass row rules. It refuses to start as any other user
- The API restarts itself after migrating, so the running program never holds the owner's database address
- Remote database connections must be encrypted and prove their identity
- The Worker drops cookies and unknown headers before calling the API, and refuses answers that aren't from it
- Pages allow only their own scripts, by fingerprint
- Secret, code and package scans on every pull request; GitHub actions pinned to exact versions

## Known gaps

- The API's own address is public, and it has no rate limit. It serves no data yet. Both need closing in slice 2, before accounts exist
- There is no backup. Needed before the first real record in slice 2
