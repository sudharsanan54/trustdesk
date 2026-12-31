# TrustDesk: design

29 December 2026. Status: **approved by the owner on 29 December 2026**, with one change: notices marked "Now" always lead the breach headline.

Look and feel: open `preview/trustdesk-preview.html`. Companies and people are invented. Five screens work: Front desk, Breach, Consent, Activity log, Public page. Its clock is set to 14 June 2027, after the main data protection duties are due to start.

## 1. Purpose

**For:** small and mid-sized Indian companies with a privacy lead and a security lead, often the same person on a busy day.

**Job:** answer three questions quickly. What must we do, and by when? Who has it? Can we prove what happened?

**Success:** when a laptop goes missing, the team sees the first deadline within a minute and never has to work it out by hand.

**Not in version 1:** legal advice, sending reports to government sites, scanning systems for personal data, cookie banners, registered Consent Manager services, certificates of compliance, a mobile app.

**Would be a failure even if it worked:** showing a wrong deadline with confidence, implying a company is certified, or keeping more personal data than the companies it helps.

## 2. Look and feel

The idea is the **front desk**: a board of key tags, a signing-out register, and numbered seals.

- **The key board** is the signature. Every open job is a tag on a hook, most urgent first. Taking it moves the job to the register beside your name, so nothing is ownerless
- **Numbered seals** mark anything that cannot quietly change: a sent notice, a consent record, a log entry
- **Colour** is bottle green with fibre-tag colours for the five kinds of job. Every tag also names its kind in words
- **Motion:** a tag swings when touched and a seal snaps on when work is recorded. Both are still when the device asks for reduced motion
- **Type:** Radio Canada Big. It has no Tamil or Hindi letters, so those languages use Noto Sans
- **Language:** English first. Notices to people can be written in any language from day one

## 3. Screens

| Screen | What it does |
| --- | --- |
| **Front desk** | Open jobs, who has each, what is due next |
| **Breaches** | When it was noticed, each notice with its own clock, affected people count, timeline, report drafts |
| **Consent** | Purposes, notice versions, receipts, withdrawals, connected apps |
| **Requests** | See, correct, erase, stop, nominate, complain; identity check; reply |
| **Suppliers** | Questionnaire, evidence, score, approval with an end date |
| **AI tools** | What each tool is for, data it sees, owner, decision, review date |
| **Risks** | Open risks by level, request response times, supplier scores |
| **Activity log** | Sealed entries, check button, export |
| **People and access** | Roles, two-step status, auditor access with an end time |
| **Settings** | Company details, retention periods, connected projects, export, closure |
| **Public** | Trust page per company, request form, privacy guides, home |

Every screen has loading, empty, error and "server is waking up" states.

## 4. Roles

| Action | Privacy lead | Security lead | Employee | External auditor |
| --- | --- | --- | --- | --- |
| See the front desk | All | All | Own jobs | No |
| Report a suspected breach | Yes | Yes | Yes | No |
| Manage a breach | Yes | Yes | No | View if in scope |
| Change the noticed time | Yes, with a reason | Yes, with a reason | No | No |
| Manage purposes, notices, consent | Yes | View | No | View if in scope |
| Answer data requests | Yes | Assigned | Assigned | Counts only |
| Approve suppliers and AI tools | Privacy part | Security part | Ask only | View if in scope |
| Publish the trust page | Yes | No | No | No |
| See the activity log | Yes | Yes | Own actions | In scope |
| Invite people, set access | Yes | No | No | No |

The person who creates the company becomes its first privacy lead, and there is always at least one. Everyone needs two-step verification, including auditors.

**Auditor access** has a start, an end (90 days at most) and a list of areas. The database checks the end time on every read, so access stops on the second even if the auditor is still signed in. Auditors cannot change anything, names of affected people are hidden, and every view is logged.

## 5. Business rules

**Deadlines**
- The clock starts when the team first noticed, not when the form was filled in
- Hours are real hours: nights, weekends and holidays count
- Times are stored in UTC and always shown in India time
- "Without delay" is shown as **now**, with the time already passed. We never invent a number of hours for it
- Changing the noticed time recalculates everything, needs a reason and is sealed in the log
- Each rule has a version, a source and a start date. A duty not yet in force shows "practice until" its start date
- **What is due now comes first.** While any "Now" or overdue notice is unsent, the breach headline counts those notices, and the job on the front desk says "Due now". A longer clock never takes their place
- Alerts at half the time, at a quarter left, and when overdue, on screen and by email where email works
- Marking a notice "sent" records your statement that you sent it. TrustDesk does not send it to any authority

| Clock | Length used | Starts |
| --- | --- | --- |
| Report to CERT-In | 6 hours | Noticed, or told about it |
| Tell affected people | Now | Noticed |
| First notice to the Data Protection Board | Now | Noticed |
| Full report to the Board | 72 hours, or the extension you enter | Noticed |
| Answer a complaint | 90 days at most | Received |
| Answer other data requests | 30 days, a company setting | Received |

The 30 days is **my product default**, not a legal number.

**Consent**
- A record holds: app, purpose, notice version and language, what was agreed, time, and a reference to the person chosen by the app. No name, email or phone number is accepted
- Records are added, never edited. A withdrawal is a new record
- Changing the meaning of a purpose creates a new version and needs fresh consent
- Withdrawing takes no more steps than agreeing did
- For anyone under 18 the app must say how a parent was verified. Otherwise the record is refused

**Erasure**
- A request pauses if another law requires the data to be kept, and says which law was given as the reason
- Identity proof is deleted as soon as the check is done
- Logs hold record numbers, not personal details, so erasing a person does not break the seals

**Suppliers and AI tools**
- Approval always ends on a date. An expired approval becomes "review due", never "approved"
- A score is shown with its unanswered questions. It is the company's own view, not a rating by us
- AI tools need both leads to approve if they touch personal data

### Legal facts behind these rules

"Confirmed" means several published sources agree. None has been checked line by line against the Gazette, which is needed before launch.

| Fact | State | Source |
| --- | --- | --- |
| Main duties start 13 May 2027. A 2026 proposal to bring this forward had not been notified as of October 2026 | Confirmed to October; **check again** | [India Briefing](https://www.india-briefing.com/news/india-dpdp-compliance-gdpr-comparison-45702.html), [MirvoLegal](https://www.mirvolegal.com/insights/dpdp-rules-2025-compliance-timeline/), [timeline tracker](https://dpdprules.org/timeline) |
| Breach: tell people and the Board without delay, full details to the Board within 72 hours unless extended | Confirmed, but one source describes the rule differently | [Rule guide](https://dpdpactindia.in/dpdp-rules/), [differing summary](https://www.digio.in/co-trust/dpdp-hub/the-dpdp-rules-2025-explained-rule-by-rule/) |
| Complaints answered within 90 days | Confirmed | [Rule guide](https://dpdpactindia.in/dpdp-rules/) |
| Logs and related data kept for at least one year | Confirmed; exact scope **to confirm** | [Rules text](https://www.dpdpa.com/dpdparules.html) |
| 48-hour warning before erasure applies to very large platforms only | Confirmed | [Rules text](https://www.dpdpa.com/dpdparules.html) |
| Under 18 needs verifiable parental consent, with listed exceptions | Confirmed; exceptions **to confirm** | [Taxmann](https://www.taxmann.com/post/blog/childrens-data-verifiable-parental-consent-dpdp), [Rule 10](https://dpdpa.com/dpdparules/rule10.html) |
| Exact notice contents, and withdrawal being as easy as agreeing | **To confirm.** My search did not return the text | [Rules text](https://www.dpdpa.com/dpdparules.html) |
| Time limit for access, correction and erasure requests | **To confirm.** I found only the 90-day complaint limit | |
| CERT-In: report within 6 hours, keep logs 180 days in India | Confirmed for 2022; still in force in 2026 **to confirm** | [Linklaters](https://www.linklaters.com/en/insights/blogs/digilinks/2022/may/india-new-and-onerous-cyber-security-framework-and-breach-reporting-obligations), [Khaitan](https://khaitanco.com/sites/default/files/2022-04/Ergo_30042022.pdf) |
| Which incidents, such as a lost laptop, count for CERT-In | **To confirm** | |

### Why this is not a Consent Manager

A registered Consent Manager works for the individual across many companies. It must be an Indian company with a net worth of at least ₹2 crore, register with the Board, and keep records for seven years ([eGov](https://egov.eletsonline.com/2026/11/india-s-dpdp-rules-set-registration-regime-for-consent-managers/), [Taxmann](https://www.taxmann.com/post/blog/consent-manager-dpdp-registration-obligations)). TrustDesk works for one company at a time and keeps that company's own records. The site says so on the consent screen, public page and terms, and never uses the title.

## 6. Approaches

| | A. All data goes through the Go API | B. Browser talks to Supabase directly | C. Everything on Cloudflare |
| --- | --- | --- | --- |
| **For** | One place for rules, sealing and deadlines. The database still checks every row | Least code, no sleeping server | Always awake |
| **Against** | The API sleeps on the free plan | Sealing and deadline rules spread across database code | Drops Go and Supabase, and 10 ms of processing per request is tight |

**Chosen: A.** It keeps the approved stack, and the sleeping server is handled in section 8. 

## 7. How it is built

```text
Browser
  |
Cloudflare: React Router 8 site and a thin Worker
  |-- app pages and guides: pre-built files
  |-- /t/company: last published trust page, from Cloudflare's store
  '-- /api: forwards to the API, so the browser sees one address
         |
Render, Singapore: Go 1.27 API in Docker
  |-- Supabase Postgres (new project, Singapore) and Supabase Auth
  |-- Sentry (errors), Resend (email)
  '-- signed messages from the other projects

GitHub Actions: checks, deployment, daily deadline run, daily seal copy
```

- **Sign-in:** Google, through Supabase Auth, then a code from an authenticator app, which is [free on every plan](https://supabase.com/docs/guides/auth/auth-mfa/totp). The Worker keeps the session in secure cookies, so scripts on the page cannot read it
- **The API checks** the token's signature, issuer, audience, expiry and that two-step verification was used
- **Trust pages** stay up while the API sleeps because publishing saves a finished copy to Cloudflare
- **The request form** is stored by the Worker if the API is asleep. The received time is when the person pressed Send
- **Region:** Singapore. CERT-In's requirement to keep logs in India affects real customers, so the terms and guides must say so. The hosted version is for sample data only

### Free limits

| Limit | Effect |
| --- | --- |
| Supabase: [2 active projects](https://supabase.com/pricing), 500 MB each | The owner's account has one place left, so TrustDesk takes **the last free place**. Other projects are not touched |
| Supabase pauses unused free projects after about a week | The daily run uses the database. If it is paused anyway, the site says so and the runbook explains how to restore it |
| Supabase direct connections are [IPv6 only](https://supabase.com/docs/guides/database/connecting-to-postgres) on Free | Use the session pooler from Render |
| Render: 750 hours a month shared by all free services | The API sleeps when idle. Uptime checks watch the site, not the API |
| Cloudflare: 10 ms of processing per request | The Worker only forwards, stores and reads |

### Keeping companies apart, through Go

1. The API signs in to Postgres as its own limited role. It does not own the tables and cannot bypass row rules
2. Each request runs in one transaction. The API first sets the user id for that transaction only, so it cannot leak to the next request on a shared connection
3. Row rules look up that user's membership in the database. The company named in the address is never trusted by itself
4. Auditor rules also check start, end and area against the database clock
5. Links between tables include the company id, so a record can never point into another company
6. Supabase's automatic data API is switched off for these tables, and its public keys get no access

An automated test signs in as company A and tries every endpoint and table of company B. A second test removes the API's own check and proves the database still refuses.

### The sealed activity log

- Each entry has the next number for its company, and a SHA-256 fingerprint of its content plus the previous fingerprint
- Entries for one company are written one at a time, in the same transaction as the change they describe. No log entry means no change
- The API role can add and read entries, and has no permission to edit or delete
- Each day the latest number and fingerprint are signed and copied outside the database, to the repository's build records and the privacy lead's email where email works
- Anyone with an export can check it with a small open tool

**Honest limit:** this shows tampering; it does not prevent it. Someone with full database control could rebuild the chain, but it would no longer match the daily copies. Changes made and hidden within the same day are the gap. The preview runs the real check.

### Main tables

| Table | Notes |
| --- | --- |
| `companies`, `memberships`, `auditor_grants` | Role on the membership; grants have areas and times |
| `purposes`, `notice_versions`, `consent_events` | Events are only added |
| `connected_apps`, `inbox`, `outbox` | One key pair per app; duplicate protection |
| `data_requests`, `request_steps` | Received time, limit used, outcome |
| `suppliers`, `questionnaires`, `answers`, `approvals` | Approval has an end date |
| `breaches`, `breach_notices`, `noticed_changes` | One row per notice, with the rule version used |
| `deadline_rules` | Length, start date, source, version |
| `ai_tools`, `risks`, `jobs` | |
| `trust_pages` | Draft and published copies |
| `activity_log`, `seal_copies` | Add-only |

### API conventions

- Addresses start with `/api/v1`. Long lists are returned in pages
- Errors use the standard Problem Details format, with field errors and a reference number
- Every create request carries a unique key, so a retry never makes a second record
- Editing an old copy is refused with "someone else changed this"

## 8. The service other projects call

| From | Call | Reply |
| --- | --- | --- |
| Dues, Export Passport, BatchWatch, ClaimReady | Consent given or withdrawn | Seal number |
| Same | Which notice version is current | Text and version, safe to store |
| Export Passport | Is this supplier approved | Approved, review due, not approved or unknown, with a valid-until time |
| BatchWatch | Serious incident | Breach record number |

Messages are signed with the app's own key, expire after five minutes per attempt, and carry an event id that is accepted once.

**When TrustDesk is asleep**

1. The person's choice is saved **in the app first** and takes effect there at once. A withdrawal never waits for TrustDesk
2. The app gives its own receipt number immediately
3. The same transaction adds a message to the app's outbox. The app retries with growing gaps for up to 7 days, signing each attempt afresh, then alerts its owner
4. TrustDesk uses the app's original time, records its own arrival time beside it, and returns the seal
5. If messages arrive out of order, the app's own counter decides which is latest. When unclear, "withdrawn" wins
6. A daily comparison finds anything missed on either side

**Supplier answers** may be stored until their valid-until time, 24 hours at most. After that, Export Passport shows "not checked since" with the date. It never treats silence as approval.

**Incidents** are not held up either: BatchWatch shows its own warning and keeps the original noticed time, so sleeping never moves a deadline.

## 9. Security

| Threat | Protection |
| --- | --- |
| Reading another company's data | Section 7, with tests on every endpoint and table |
| Stolen password | Two-step verification for everyone, rate limits, sign-in list |
| Auditor access left open | End time checked by the database on every read |
| History quietly rewritten | Sealed log and daily outside copies |
| Someone requests another person's data | Email confirmation, then an identity check that suits the risk. Replies never reveal whether a person is known |
| Fake or repeated app messages | Signature, expiry, event id, one key per app, quick key removal |
| Harmful evidence files | PDF, JPG and PNG up to 2 MB, private storage, short-lived links, always downloaded |
| Trust page used to mislead | Plain text only, "not checked or certified by TrustDesk", report link |
| A breach record exposing the breach | No lists of victims stored, only counts and a reference to the company's own file |
| Personal data in logs | Names, emails and free text removed before logging |

The public demo resets daily and cannot send email.

## 10. Quality

- **Deadlines:** a table of worked examples checked by a second, separate calculation, including month ends, leap years and changed noticed times
- **Access:** every role, every endpoint, every table, plus auditor access one second before and after it ends
- **Log:** generated random edits, deletions and reorderings must all be caught
- **Consent:** duplicate, late, out-of-order and forged messages, with TrustDesk switched off halfway
- **Journeys:** browser tests for breach, request, supplier approval and auditor visit, on desktop and phone
- **Accessibility:** automated WCAG 2.2 AA checks plus a keyboard and screen-reader pass. Countdowns are not read aloud every second
- **Speed target:** public pages show main content within 2.5 seconds on a mid-range phone
- **Search:** guides and home are indexed. A trust page is indexed only if its company chooses

**Every pull request:** format, build, tests against real Postgres, access tests, dependency scan, secret scan, code scan, preview check. **Release:** backup, migration, deploy, health check, previous version ready to restore.

## 11. Build order

| Slice | Result you can see |
| --- | --- |
| 1. Foundation | Site on Cloudflare, API on Render, one address and database role proven |
| 2. Accounts | Sign-up, two-step verification, roles, company separation tests |
| 3. Sealed log | Log, check button, daily copies |
| 4. Breaches | Clocks, notices, front desk board |
| 5. Consent service | Purposes, notices, receipts, signed messages, sleep handling. Dues connects first |
| 6. Data requests | Public form, identity step, replies |
| 7. Suppliers | Questionnaires, scores, status for Export Passport |
| 8. AI tools and risks | Register, approvals, charts |
| 9. Auditors and trust pages | Timed access, published pages, guides |
| 10. Review and launch | Code review, security review, fixes, monitoring, README |

The log comes early because everything after it writes to it.

## 12. Known limits

- After 15 quiet minutes the API sleeps and takes about a minute to wake. Trust pages and guides are not affected, but a team opening a breach would wait. The preloaded page shows the 6-hour and 72-hour rules at once
- Deadline emails depend on having a sending domain, and the daily run is too slow for a 6-hour clock. **On the free plan, treat on-screen clocks as the only reliable alert**
- Fine for a portfolio and demo. Real companies would need an always-on server, paid backups, hosting in India and a legal review

## 13. Calls made in the design

Changed on 31 December 2026: people sign in with Google instead of a password. Without a domain, Supabase only emails members of the owner's own Supabase team, so nobody else could confirm an address.

All approved on 29 December 2026.

1. The front desk look, key tags and seals
2. Two-step verification for everyone, not only leads
3. Auditor access ends after 90 days at most
4. A 30-day target for data requests
5. Consent records refuse names and contact details, so each app keeps the link to the person
6. TrustDesk takes the last free Supabase project. The owner is asked again just before it is created
