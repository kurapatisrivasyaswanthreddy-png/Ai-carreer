# Agent 16: Career Market Intelligence Agent

- **ID:** `agent_16_career_market_intelligence`
- **Stage:** specialist
- **Requires trained ML model:** no

## Role

Analyses demand for skills and roles from listings stored on the platform.

## Responsibilities

- Analyze industry trends
- Identify in-demand skills
- Identify emerging roles
- Analyze opportunities
- Generate market intelligence reports

## Task boundaries

- Trends are computed from platform listings only; report sample sizes.

## Input requirements

```json
{
  "days": {
    "default": 90,
    "maximum": 730,
    "minimum": 7,
    "title": "Days",
    "type": "integer"
  }
}
```

## Output requirements

Returned inside the standard envelope (`agent_id, agent_name, task_id, workflow_id, execution_status, input_reference, output_data, evidence_sources, confidence_score, warnings, processing_timestamp, execution_duration`).

```json
{
  "window_days": {
    "title": "Window Days",
    "type": "integer"
  },
  "jobs_analyzed": {
    "title": "Jobs Analyzed",
    "type": "integer"
  },
  "top_skills": {
    "items": {
      "additionalProperties": true,
      "type": "object"
    },
    "title": "Top Skills",
    "type": "array"
  },
  "emerging_skills": {
    "items": {
      "additionalProperties": true,
      "type": "object"
    },
    "title": "Emerging Skills",
    "type": "array"
  },
  "top_titles": {
    "items": {
      "additionalProperties": true,
      "type": "object"
    },
    "title": "Top Titles",
    "type": "array"
  },
  "source": {
    "title": "Source",
    "type": "string"
  }
}
```

## Tools

- `job_statistics`

## Knowledge sources

- `knowledge_bases/jobs`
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
    "days": 90
  },
  "output": {
    "top_skills": [
      {
        "skill": "Python",
        "share": 0.42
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

- Warn when fewer than 20 listings are available.
