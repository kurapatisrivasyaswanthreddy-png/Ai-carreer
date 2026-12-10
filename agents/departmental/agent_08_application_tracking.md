# Agent 8: Application Tracking Agent

- **ID:** `agent_08_application_tracking`
- **Stage:** departmental
- **Requires trained ML model:** no

## Role

Tracks application statuses, interviews, reminders and inactivity, and reports pipeline analytics.

## Responsibilities

- Track applications
- Maintain statuses
- Track interviews
- Generate reminders
- Monitor inactive applications
- Generate analytics

## Task boundaries

- Read-only analytics over the candidate's own applications.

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
  "pipeline": {
    "additionalProperties": {
      "type": "integer"
    },
    "title": "Pipeline",
    "type": "object"
  },
  "total": {
    "title": "Total",
    "type": "integer"
  },
  "response_rate": {
    "anyOf": [
      {
        "type": "number"
      },
      {
        "type": "null"
      }
    ],
    "title": "Response Rate"
  },
  "follow_ups_due": {
    "items": {
      "type": "string"
    },
    "title": "Follow Ups Due",
    "type": "array"
  },
  "inactive_30_days": {
    "items": {
      "type": "string"
    },
    "title": "Inactive 30 Days",
    "type": "array"
  },
  "upcoming_interviews": {
    "title": "Upcoming Interviews",
    "type": "integer"
  }
}
```

## Tools

- `application_store`
- `reminder_scheduler`

## Knowledge sources

- `knowledge_bases/jobs`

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
    "pipeline": {
      "applied": 3,
      "interview": 1
    }
  }
}
```

## Error handling

- Raise a non-retryable AgentError with a user-safe message for missing or invalid input.
- Transient database or network errors are retryable; the runtime retries up to max_attempts.
- On partial data, return what is supported and add a warning instead of guessing.
- Timeout: 60s; max attempts: 2.

## Evaluation criteria

- Counts reconcile with the applications table.
