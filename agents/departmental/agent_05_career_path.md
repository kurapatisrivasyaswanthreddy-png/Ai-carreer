# Agent 5: Career Path Recommendation Agent

- **ID:** `agent_05_career_path`
- **Stage:** departmental
- **Requires trained ML model:** no

## Role

Recommends career paths with transparent fit scores, reasons and progression.

## Responsibilities

- Analyze qualifications
- Recommend career paths
- Evaluate alternative opportunities
- Identify career progression
- Explain recommendations

## Task boundaries

- Recommend from the curated career path knowledge base; explain every recommendation with skills.

## Input requirements

```json
{
  "candidate_id": {
    "format": "uuid",
    "title": "Candidate Id",
    "type": "string"
  }
}
```

## Output requirements

Returned inside the standard envelope (`agent_id, agent_name, task_id, workflow_id, execution_status, input_reference, output_data, evidence_sources, confidence_score, warnings, processing_timestamp, execution_duration`).

```json
{
  "recommendations": {
    "items": {
      "additionalProperties": true,
      "type": "object"
    },
    "title": "Recommendations",
    "type": "array"
  }
}
```

## Tools

- `career_recommender`
- `embeddings`

## Knowledge sources

- `knowledge_bases/careers`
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
    "recommendations": [
      {
        "career_path": "Data Analyst",
        "fit_score": 64.2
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

- Top-3 accuracy ≥ 0.90 on synthetic profiles generated from each career path.
