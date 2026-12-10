# Training, evaluation and continuous improvement

## Knowledge (RAG)

`knowledge_bases/` holds project-authored documents and structured files (skill taxonomy of 117 skills, 12 career
paths with O*NET reference codes, 59-question interview bank, 69 official learning resources, 18 certifications with
official URLs, resume/interview/job-search/fair-hiring/salary guides). `python -m app.cli ingest` chunks them
(180 words, 30 overlap), embeds with MiniLM, stores in `knowledge_chunks` with document versions, licences and
`allowed_agents`. Retrieval (`app/ai/rag.py`) only returns current documents the calling agent may read and cites
each hit as evidence.

## ML model: resume section classifier (Agent 1)

- Dataset: `resume_sections_synthetic`, generated from templates (`app/training/synthetic.py`), no personal data,
  licence verified, privacy/quality checks recorded on each version.
- Pipeline (`app/training/pipeline.py`): validate → deduplicate → grouped 70/15/15 split by synthetic resume (no
  leakage) → TF-IDF word+char n-grams + logistic regression → test-set evaluation against a keyword baseline →
  registry entry with artifact SHA-256 → admin activation (only if evaluation passed) → rollback.
- Latest local run: test macro-F1 1.00 vs baseline 0.906 on 363 held-out blocks.

**Limit:** the data is template-generated, so the perfect score shows the pipeline works and the model beats the
baseline on that distribution. It does not measure accuracy on real resumes. A consented, annotated real-resume
dataset is needed for that.

## Benchmarks

`python -m app.cli benchmark` or Admin → Benchmarks. Latest local run (all passed):

| Agent | Metrics |
|---|---|
| 1 Resume | skill P/R/F1 1.00, section detection 1.00 (120 synthetic resumes) |
| 3 Matching | P@5 0.583, R@5 0.972, NDCG@5 0.980 (12 profiles × 36 jobs; P@5 is capped at 0.6 because each profile has 3 relevant jobs) |
| 4 Skill gap | macro F1 1.00 (200 cases) |
| 5 Career | top-1 0.917, top-3 1.00 |
| 7 Interview | rubric agreement 1.00, consistency 1.00 (25 questions) |
| 11–15 Validation | 1.00 on injected-error suites; fairness name/pronoun swap gap 0.53 points |
| 20 Chief | routing 1.00, completion 0.944 (36 real workflows), evidence traceability 1.00 |
| 21 Communication | from 1 real sent offer: authorised 1.00, duplicates 0, tracking 1.00 |

Most suites use generated cases built from the same taxonomy the rules use, so they check correctness and
regressions, not real-world accuracy. Suites 20 and 21 read real execution records.

## Feedback and drift

Users submit `agent_feedback`; it stays `unreviewed` until an admin accepts or rejects it; only accepted feedback can
be flagged `use_for_training`. `app/training/monitoring.py` computes PSI between the training label distribution and
sections found in recent resumes (needs ≥ 50 samples); PSI > 0.25 marks Agent 1 `retraining_required`.
