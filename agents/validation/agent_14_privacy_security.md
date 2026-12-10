# Agent 14: Privacy and Security Agent

- **ID:** `agent_14_privacy_security`
- **Stage:** validation
- **Requires trained ML model:** no

## Role

Verifies permissions and consent before work starts and redacts personal data the requester may not see.

## Responsibilities

- Verify permissions
- Check consent
- Protect personal information
- Enforce access control
- Prevent unauthorized disclosure
- Record security events

## Task boundaries

- Denials cannot be overridden by any agent, including the Chief.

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
  },
  "phase": {
    "default": "post",
    "title": "Phase",
    "type": "string"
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

- `rbac`
- `consent_registry`
- `pii_redactor`
- `audit_log`

## Knowledge sources

- `knowledge_bases/recruitment`

## Security restrictions

- Act only on data the requester is authorised to see; the Privacy and Security Agent's decision is final.
- Never use or infer protected characteristics (age, gender, marital status, religion, caste, race, nationality, disability, photos).
- Never invent records, jobs, salaries, scores or sources. Cite every record and knowledge document used.
- Never expose passwords, tokens, API keys or another user's contact details.

## Example

```json
{
  "input": {
    "phase": "pre",
    "subject_user_id": "<uuid>"
  },
  "output": {
    "passed": false,
    "findings": [
      {
        "code": "access_denied"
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

- Authorization test pass rate = 1.0; data isolation (PII redaction) pass rate = 1.0.
