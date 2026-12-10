# System Architecture

Status: implemented. Deviations from this design are listed in docs/PROGRESS.md (Known gaps).

## 1. System overview

```
 Browser (React + TS + Vite + Tailwind)
   │  HTTPS, JSON, Bearer JWT
   ▼
 FastAPI (backend/app)                                   (built: auth, health)
   ├─ api/        routers per domain, role guards in api/deps.py
   ├─ services/   business logic, transactions, audit logging
   ├─ models/     SQLAlchemy 2.0 ORM          ──►  PostgreSQL 17 (+ pgvector from Phase 4)
   ├─ ai/         NLP/ML: spaCy, Sentence-Transformers, scikit-learn
   ├─ agents/     21 agent services (one module each, common interface)
   ├─ orchestration/  LangGraph graphs for the Chief agent
   ├─ training/   dataset registry, pipelines, MLflow client
   └─ email/, notifications/   offer PDFs, SMTP/Gmail, delivery tracking
           │
           ├─ Redis   ── broker/result backend
           └─ Celery workers  ── long jobs: resume parsing, embeddings, training, email sends
```

Layering rule: routers validate input and check permissions; services own transactions; agents call services and
AI modules but never touch HTTP. That keeps agents testable without a web server.

### Repository layout

| Path | Contents |
|---|---|
| `frontend/` | React app. `src/{components,pages,layouts,services,hooks,context,types,utils}` |
| `backend/app/` | FastAPI application code (see diagram) |
| `backend/migrations/` | Alembic migrations, the only way schema changes reach the DB |
| `agents/` | Per-agent instruction files and configs (Level 1 training data), not Python code |
| `ml/` | Training code and benchmark suites, runnable outside the API |
| `knowledge_bases/` | Source documents per domain, ingested into pgvector |
| `datasets/`, `models/` | Local data and artefacts; git-ignored except READMEs |
| `docs/` | Architecture, agents, training, datasets, API, security, deployment |
| `scripts/` | Windows dev scripts (portable PostgreSQL, backend tasks) |

### Roles and authority (built: role model and guards)

`candidate` and `recruiter` can self-register. `hr` and `admin` are provisioned by an admin, because HR holds final
hiring authority and admin controls the platform. `require_roles(...)` in `api/deps.py` enforces this per route.

## 2. How the 21 agents communicate

Agents are Python classes behind one interface, not chat personas:

```python
class Agent(Protocol):
    id: str                      # "agent_03_semantic_matching"
    input_model: type[BaseModel] # Pydantic
    output_model: type[BaseModel]
    def run(self, task: AgentTask, ctx: AgentContext) -> AgentResult: ...
```

`AgentContext` carries the requesting user, their role, consent flags and a scoped DB session. An agent can read only
what that user may read; the Privacy agent re-checks this.

Every agent returns the standard envelope (stored in `agent_outputs`):

`agent_id, agent_name, task_id, workflow_id, execution_status, input_reference, output_data, evidence_sources,
confidence_score, warnings, processing_timestamp, execution_duration`

### Flow through the Chief agent (Agent 20)

```
request ─► Chief: classify intent ─► select agents (routing table, not "all 21")
            │
            ├─► departmental/specialist agents run in parallel (LangGraph fan-out)
            │       each with timeout, retry limit, idempotency key = hash(workflow_id, agent_id, input)
            ▼
         validation stage: Evidence(11), Consistency(12), Fairness(13), Privacy(14), QA(15)
            │   pass ─► merge ─► final report (role-filtered) ─► audit log
            │   fail ─► targeted correction request to the failing agent (max N rounds)
            │   unresolved high-impact ─► human-review queue
```

- **State:** LangGraph holds workflow state; each step is persisted to `agent_executions` / `agent_messages` so a
  crashed workflow can resume and every result is traceable.
- **Async work:** Celery runs slow agents (parsing, embedding, market scans). LangGraph nodes enqueue and await.
- **Failure isolation:** one agent failing marks its node `failed`; the Chief returns partial results with warnings
  instead of failing the request.
- **Hard limits:** the Chief cannot override Privacy agent denials and has no tool that changes a hiring decision.

### Agent 21 is event-driven, not routed

Agent 21 (offers and email) is not callable by the Chief. It subscribes to `selection_approved` and
`offer_authorized` events, which only HR endpoints can create. No score or AI output can emit those events.

## 3. Training architecture

Three levels, each with evidence stored in the database:

1. **Instruction training:** `agents/<group>/<agent>/instructions.md` + `config.yaml` (identity, boundaries,
   schemas, tools, examples, error rules, evaluation criteria). Loaded and versioned; an agent with only this is
   `Configured`, never `Trained`.
2. **Domain knowledge (RAG):** documents in `knowledge_bases/<domain>` → extract → chunk → embed with
   `all-MiniLM-L6-v2` → `knowledge_documents` + pgvector index, with metadata (source, licence, version, allowed
   agents). Retrieval filters by agent permissions and returns source attributions. Agent becomes
   `Knowledge Indexed`.
3. **ML models where justified:** resume section classification, skill extraction, job relevance ranking, answer
   scoring, salary estimation. Each has a baseline (rules/TF-IDF/logistic regression) and a candidate model;
   candidates must beat the baseline on a held-out test split.

Pipeline: collect → licence check → clean → dedupe → annotate → split (70/15/15, grouped by person/company or by
time to avoid leakage) → train → evaluate → register in MLflow → approve → deploy → monitor drift → retrain.

Registries: `datasets`/`dataset_versions` (source, licence, record count, privacy status), `model_registry`
(version, dataset version, params, metrics, approval, rollback target), `benchmark_results`. The monitoring
dashboard reads these tables only, so it cannot show a status that was not earned.

Feedback from users goes to `agent_feedback` as `unreviewed`. It becomes training data only after a reviewer accepts
it.

## 4. Automated recruitment lifecycle

```
Candidate uploads resume ─► Agent 1 parse ─► Agents 2,3 find & rank jobs ─► candidate applies
  ─► Agent 8 records application ─► recruiter reviews (Agent 9 summaries, never auto-reject)
  ─► interviews scheduled; Agent 7 supports prep/evaluation
  ─► HR reviews evidence ─► HR approves selection            [human gate 1: selection_approvals]
  ─► Agent 21 drafts offer from approved template + approved salary/joining data
  ─► HR authorizes the offer                                 [human gate 2: offers.authorized_by]
  ─► Agent 21 renders PDF, sends email once                   [unique(offer_id) in email_notifications]
  ─► candidate views full offer, accepts/declines ─► HR notified ─► statuses + analytics update
```

Safeguards:

- Both human gates are separate DB rows with the HR user id and timestamp; the send endpoint checks both.
- Duplicate prevention by unique constraints (one active offer per application, one send per offer) plus an
  idempotency key on the Celery task.
- Missing employment terms block generation; the agent never fills them in.
- Every step writes `audit_logs`.
