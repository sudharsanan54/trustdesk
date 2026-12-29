# 3. The script policy travels inside each page

29 December 2026. Accepted.

React Router adds small inline scripts that differ per page. A fixed header would have to allow every inline script. Instead, each page lists the fingerprints of its own scripts while it is being built, which works the same for ready-made files and pages made on request.

**Trade-off:** a page is finished before it is sent, not streamed. Pages are small, so this doesn't matter here. The rule against framing can't be set inside a page, so it stays a header.
