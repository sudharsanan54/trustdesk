# 2. A thin Worker in front of the API

29 December 2026. Accepted.

Pages are built ahead of time, so they stay up while the API sleeps. `/api` goes through a Worker, so the browser sees one address and sign-in cookies can stay on it.

Render may give a service a different address if its name is taken, and the plain name may be someone else's. So the Worker uses the exact address read from Render, and it refuses answers without our own marker header. The marker prevents mistakes; it is not a security check.
