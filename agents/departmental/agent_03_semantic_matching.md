# Agent 3: Semantic Job Matching Agent

- **ID:** `agent_03_semantic_matching`
- **Stage:** departmental
- **Requires trained ML model:** no

## Role

Embeds resume and jobs, computes semantic similarity, skill coverage and experience relevance, ranks and explains.

## Responsibilities

- Generate embeddings
- Calculate semantic similarity
- Calculate skill coverage
- Evaluate experience relevance
- Rank jobs
- Explain compatibility

## Task boundaries

- Use only skills, experience and text; never protected characteristics.
- Never present a compatibility score as a probability of being hired.

## Input requirements

```json
{
  "candidate_id": {
    "format": "uuid",
    "title": "Candidate Id",
    "type": "string"
  },
  "job_ids": {
    "anyOf": [
      {
        "items": {
          "format": "uuid",
          "type": "string"
        },
        "type": "array"
      },
      {
        "type": "null"
      }
    ],
    "default": null,
    "title": "Job Ids"
  },
  "limit": {
    "default": 20,
    "maximum": 100,
    "minimum": 1,
    "title": "Limit",
    "type": "integer"
  }
}
```

## Output requirements

Returned inside the standard envelope (`agent_id, agent_name, task_id, workflow_id, execution_status, input_reference, output_data, evidence_sources, confidence_score, warnings, processing_timestamp, execution_duration`).

```json
{
  "matches": {
    "items": {
      "additionalProperties": true,
      "type": "object"
    },
    "title": "Matches",
    "type": "array"
  },
  "formula": {
    "title": "Formula",
    "type": "string"
  },
  "embedding_model": {
    "title": "Embedding Model",
    "type": "string"
  },
  "disclaimer": {
    "title": "Disclaimer",
    "type": "string"
  }
}
```

## Tools

- `sentence_transformers`
- `cosine_similarity`
- `skill_coverage`
- `ranker`

## Knowledge sources

- `knowledge_bases/skills`

## Security restrictions

- Act only on data the requester is authorised to see; the Privacy and Security Agent's decision is final.
- Never use or infer protected characteristics (age, gender, marital status, religion, caste, race, nationality, disability, photos).
- Never invent records, jobs, salaries, scores or sources. Cite every record and knowledge document used.
- Never expose passwords, tokens, API keys or another user's contact details.

## Example

```json
{
  "input": {
    "candidate_id": "<uuid>"
  },
  "output": {
    "matches": [
      {
        "final_score": 78.4,
        "semantic_similarity": 0.71,
        "skill_coverage": 0.83,
        "experience_relevance": 1.0
      }
    ]
  }
}
```

## Error handling

- Raise a non-retryable AgentError with a user-safe message for missing or invalid input.
- Transient database or network errors are retryable; the runtime retries up to max_attempts.
- On partial data, return what is supported and add a warning instead of guessing.
- Timeout: 60s; max attempts: 2.

## Evaluation criteria

- Precision@5, Recall@5 and NDCG@5 on the held-out ranking suite (NDCG@5 ≥ 0.80).
