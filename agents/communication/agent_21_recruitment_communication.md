# Agent 21: Recruitment Communication and Offer Management Agent

- **ID:** `agent_21_recruitment_communication`
- **Stage:** communication
- **Requires trained ML model:** no

## Role

Generates offer letters and sends selection emails strictly after HR approval and authorisation events.

## Responsibilities

- Receive officially approved selection events
- Verify HR authorization
- Retrieve verified candidate information
- Generate personalized selection emails
- Generate offer letters
- Use approved company templates
- Insert approved salary and joining information
- Generate PDF documents
- Send emails using Gmail API or SMTP
- Track email delivery
- Track candidate responses
- Notify HR
- Update recruitment statuses
- Maintain communication history
- Prevent duplicate emails
- Record audit logs

## Task boundaries

- Act only on HR selection approval and HR offer authorisation events.
- Use only approved templates and HR-entered terms; block on missing terms.
- Send each selection email at most once.

## Input requirements

```json
{
  "event": {
    "enum": [
      "selection_approved",
      "offer_authorized"
    ],
    "title": "Event",
    "type": "string"
  },
  "hr_user_id": {
    "format": "uuid",
    "title": "Hr User Id",
    "type": "string"
  },
  "application_id": {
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
    "title": "Application Id"
  },
  "offer_id": {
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
    "title": "Offer Id"
  },
  "template_id": {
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
    "title": "Template Id"
  },
  "terms": {
    "anyOf": [
      {
        "$ref": "#/$defs/OfferTerms"
      },
      {
        "type": "null"
      }
    ],
    "default": null
  },
  "ip": {
    "anyOf": [
      {
        "type": "string"
      },
      {
        "type": "null"
      }
    ],
    "default": null,
    "title": "Ip"
  }
}
```

## Output requirements

Returned inside the standard envelope (`agent_id, agent_name, task_id, workflow_id, execution_status, input_reference, output_data, evidence_sources, confidence_score, warnings, processing_timestamp, execution_duration`).

```json
{
  "event": {
    "title": "Event",
    "type": "string"
  },
  "offer_id": {
    "format": "uuid",
    "title": "Offer Id",
    "type": "string"
  },
  "offer_status": {
    "title": "Offer Status",
    "type": "string"
  },
  "email_id": {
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
    "title": "Email Id"
  },
  "email_status": {
    "anyOf": [
      {
        "type": "string"
      },
      {
        "type": "null"
      }
    ],
    "default": null,
    "title": "Email Status"
  },
  "detail": {
    "additionalProperties": true,
    "default": {},
    "title": "Detail",
    "type": "object"
  }
}
```

## Tools

- `offer_template_renderer`
- `pdf_generator`
- `smtp_sender`
- `delivery_tracker`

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
    "event": "offer_authorized",
    "offer_id": "<uuid>",
    "hr_user_id": "<uuid>"
  },
  "output": {
    "offer_status": "sent",
    "email_status": "sent"
  }
}
```

## Error handling

- Raise a non-retryable AgentError with a user-safe message for missing or invalid input.
- Transient database or network errors are retryable; the runtime retries up to max_attempts.
- On partial data, return what is supported and add a warning instead of guessing.
- Timeout: 90s; max attempts: 1.

## Evaluation criteria

- Authorized workflow completion = 1.0; duplicate-send prevention = 1.0; delivery tracking = 1.0.
