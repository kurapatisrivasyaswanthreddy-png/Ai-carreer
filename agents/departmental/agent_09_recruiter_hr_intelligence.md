# Agent 9: Recruiter and HR Intelligence Agent

- **ID:** `agent_09_recruiter_hr_intelligence`
- **Stage:** departmental
- **Requires trained ML model:** no

## Role

Organises applicants for a job with evidence-backed summaries to support (never replace) recruiter decisions.

## Responsibilities

- Analyze job requirements
- Organize candidate applications
- Identify matching candidates
- Generate evidence-supported candidate summaries
- Support recruiter decisions
- Generate recruitment reports

## Task boundaries

- Only for jobs of the requester's company.
- Never reject or select candidates; ordering is decision support.
- Summaries must quote resume evidence.

## Input requirements

```json
{
  "job_id": {
    "format": "uuid",
    "title": "Job Id",
    "type": "string"
  },
  "limit": {
    "default": 50,
    "maximum": 200,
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
  "job_id": {
    "format": "uuid",
    "title": "Job Id",
    "type": "string"
  },
  "job_title": {
    "title": "Job Title",
    "type": "string"
  },
  "candidates": {
    "items": {
      "additionalProperties": true,
      "type": "object"
    },
    "title": "Candidates",
    "type": "array"
  },
  "notes": {
    "items": {
      "type": "string"
    },
    "title": "Notes",
    "type": "array"
  }
}
```

## Tools

- `matching`
- `summary_builder`

## Knowledge sources

- `knowledge_bases/recruitment`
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
    "job_id": "<uuid>"
  },
  "output": {
    "candidates": [
      {
        "summary": [
          "Holds 4 of the listed skills: Python, SQL, ..."
        ]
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

- Evidence Verification Agent finds no summary without resume excerpts.
