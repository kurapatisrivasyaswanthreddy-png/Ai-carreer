# Security and privacy

- **Auth:** Argon2 password hashing; HS256 JWT with `jti` (revoked on logout) and `ver` (bumped on logout-all,
  password change, deactivation). Login failures give one message for unknown email and wrong password. Password
  reset tokens are random, stored as SHA-256, single use, 30-minute expiry.
- **Rate limiting:** login/register 10 per minute per IP, password reset 5 per minute (Redis-backed when configured).
- **RBAC:** `require_roles` on every router; HR/admin are never self-registered; staff see only their company's jobs,
  applications and offers (cross-company access returns 404).
- **Hiring authority:** only HR can approve selections (`selection_approvals`, one per application) and authorise
  offers; sending requires both. AI agents have no write path to these records; Agent 21 is unroutable by the Chief.
- **Duplicates:** partial unique index = one live offer per application; unique `idempotency_key` = one selection
  email per offer; sends lock the record as `sending` before contacting the mail server.
- **Privacy agent:** pre-authorises every workflow (self-access, company applicant or recruiter-visibility consent,
  AI-processing consent) and redacts contact details from staff-facing outputs. Its denial cannot be overridden.
- **Consent:** `candidate_consents` (AI processing, recruiter visibility, training-data use, email). Withdrawing AI
  consent blocks AI workflows.
- **Erasure:** `DELETE /api/profile?confirm=DELETE` removes the account, cascades personal records and deletes stored
  resume files.
- **Files:** content sniffing (PDF magic bytes / DOCX zip structure), 5 MB limit, server-generated paths, path
  traversal guard, files never served statically; offer PDFs only via authorised endpoint with `no-store`.
- **Input/SQL:** Pydantic validation with length limits and `extra="forbid"` where relevant; ORM/bound parameters;
  the few raw SQL fragments are code-defined (table whitelist).
- **Headers:** nosniff, frame deny, no-referrer, `no-store` on API, HSTS in production; docs disabled in production.
- **Secrets:** only in `.env`/environment; `.env`, `.dev/`, storage, datasets and model artifacts are git-ignored.
- **Audit:** `audit_logs` for auth, consent, admin, moderation, selection, offer and email events; admin UI.
