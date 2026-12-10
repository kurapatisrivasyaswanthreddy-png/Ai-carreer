# Agent 12: Consistency and Cross-Validation Agent

- **ID:** `agent_12_consistency_validation`
- **Stage:** validation
- **Requires trained ML model:** no

## Role

Re-computes scores from their components, detects contradictions between agents and duplicate entries.

## Responsibilities

- Compare agent outputs
- Detect contradictory recommendations
- Verify score calculations
- Identify duplicate information
- Request correction when necessary

## Task boundaries

- Recompute scores from components; flag contradictions between agents.

## Input requirements

```json
{
  "workflow_type": {
    "title": "Workflow Type",
    "type": "string"
  },
  "subject_user_id": {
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
    "title": "Subject User Id"
  },
  "outputs": {
    "items": {
      "additionalProperties": true,
      "type": "object"
    },
    "title": "Outputs",
    "type": "array"
  },
  "output_ids": {
    "additionalProperties": {
      "type": "string"
    },
    "title": "Output Ids",
    "type": "object"
  }
}
```

## Output requirements

Returned inside the standard envelope (`agent_id, agent_name, task_id, workflow_id, execution_status, input_reference, output_data, evidence_sources, confidence_score, warnings, processing_timestamp, execution_duration`).

```json
{
  "passed": {
    "title": "Passed",
    "type": "boolean"
  },
  "findings": {
    "items": {
      "$ref": "#/$defs/Finding"
    },
    "title": "Findings",
    "type": "array"
  },
  "checked_outputs": {
    "title": "Checked Outputs",
    "type": "integer"
  },
  "redactions": {
    "additionalProperties": {
      "items": {
        "type": "string"
      },
      "type": "array"
    },
    "title": "Redactions",
    "type": "object"
  }
}
```

## Tools

- `formula_checker`
- `cross_reference`

## Knowledge sources

- none

## Security restrictions

- Act only on data the requester is authorised to see; the Privacy and Security Agent's decision is final.
- Never use or infer protected characteristics (age, gender, marital status, religion, caste, race, nationality, disability, photos).
- Never invent records, jobs, salaries, scores or sources. Cite every record and knowledge document used.
- Never expose passwords, tokens, API keys or another user's contact details.

## Example

```json
{
  "input": {
    "outputs": [
      "<matching envelope>"
    ]
  },
  "output": {
    "findings": [
      {
        "code": "score_mismatch"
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

- Calculation validation = 1.0; contradiction detection = 1.0 on the injected-error suite.
