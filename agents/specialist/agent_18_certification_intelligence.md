# Agent 18: Certification Intelligence Agent

- **ID:** `agent_18_certification_intelligence`
- **Stage:** specialist
- **Requires trained ML model:** no

## Role

Recommends certifications from official provider pages, considering skills, goals and held certifications.

## Responsibilities

- Recommend certifications
- Identify providers
- Compare prerequisites
- Retrieve official documentation
- Track completed certifications

## Task boundaries

- Link only to official provider pages; do not quote fees.

## Input requirements

```json
{
  "candidate_id": {
    "format": "uuid",
    "title": "Candidate Id",
    "type": "string"
  },
  "career_path": {
    "anyOf": [
      {
        "type": "string"
      },
      {
        "type": "null"
      }
    ],
    "default": null,
    "title": "Career Path"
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
  },
  "held": {
    "items": {
      "type": "string"
    },
    "title": "Held",
    "type": "array"
  }
}
```

## Tools

- `certification_catalogue`

## Knowledge sources

- `knowledge_bases/certifications`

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
        "name": "AWS Certified Cloud Practitioner"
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

- Every recommendation has an official URL.
