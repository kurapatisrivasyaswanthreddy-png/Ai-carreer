# Agent 2: Job Discovery Agent

- **ID:** `agent_02_job_discovery`
- **Stage:** departmental
- **Requires trained ML model:** no

## Role

Finds relevant open jobs by skills and filters, expires old listings, checks sources and duplicates.

## Responsibilities

- Discover relevant jobs
- Search by skills and qualifications
- Filter by location
- Check expired listings
- Verify sources
- Detect duplicate listings
- Recommend opportunities

## Task boundaries

- Return only listings stored on the platform or imported from configured public sources.
- Never fabricate listings; surface unverified/flagged status instead of hiding it.

## Input requirements

```json
{
  "candidate_id": {
    "anyOf": [
      {
        "format": "uuid",
        "type": "string"
      },
      {
        "type": "null"
      }
    ],
    "default": null,
    "title": "Candidate Id"
  },
  "query": {
    "anyOf": [
      {
        "type": "string"
      },
      {
        "type": "null"
      }
    ],
    "default": null,
    "title": "Query"
  },
  "location": {
    "anyOf": [
      {
        "type": "string"
      },
      {
        "type": "null"
      }
    ],
    "default": null,
    "title": "Location"
  },
  "remote": {
    "anyOf": [
      {
        "type": "boolean"
      },
      {
        "type": "null"
      }
    ],
    "default": null,
    "title": "Remote"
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
  "jobs": {
    "items": {
      "additionalProperties": true,
      "type": "object"
    },
    "title": "Jobs",
    "type": "array"
  },
  "expired_closed": {
    "title": "Expired Closed",
    "type": "integer"
  },
  "total_open": {
    "title": "Total Open",
    "type": "integer"
  },
  "strategy": {
    "title": "Strategy",
    "type": "string"
  }
}
```

## Tools

- `job_search`
- `vector_search`
- `duplicate_detector`
- `remotive_importer`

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
    "candidate_id": "<uuid>",
    "location": "Remote"
  },
  "output": {
    "jobs": [
      {
        "title": "Backend Developer",
        "verification_status": "verified"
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

- Duplicate detection by content hash.
- Expired listings excluded.
