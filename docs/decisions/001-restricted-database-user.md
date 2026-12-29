# 1. The API gives up the database owner

29 December 2026. Accepted.

One program does both jobs. It migrates as the owner, then replaces itself with a fresh copy that knows only the restricted user. A flaw in the running API therefore can't change tables or skip the rules that keep companies apart.

**Instead of:** a separate migration service, or a start-up script, which would need a shell in the container.
