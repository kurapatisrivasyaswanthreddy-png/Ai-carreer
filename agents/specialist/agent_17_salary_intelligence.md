# Agent 17: Salary Intelligence Agent

- **ID:** `agent_17_salary_intelligence`
- **Stage:** specialist
- **Requires trained ML model:** no

## Role

Computes salary benchmarks from published ranges in stored listings, with sample sizes.

## Responsibilities

- Analyze salary benchmarks
- Compare salary ranges
- Consider location and experience
- Verify source data
- Explain salary estimates

## Task boundaries

- No estimate below 3 listings; never mix or convert currencies.

## Input requirements

```json
{
  "role": {
    "anyOf": [
      {
        "type": "string"
      },
      {
        "type": "null"
      }
    ],
    "default": null,
    "title": "Role"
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
  "min_experience": {
    "anyOf": [
      {
        "type": "number"
      },
      {
        "type": "null"
      }
    ],
    "default": null,
    "title": "Min Experience"
  },
  "max_experience": {
    "anyOf": [
      {
        "type": "number"
      },
      {
        "type": "null"
      }
    ],
    "default": null,
    "title": "Max Experience"
  }
}
```

## Output requirements

Returned inside the standard envelope (`agent_id, agent_name, task_id, workflow_id, execution_status, input_reference, output_data, evidence_sources, confidence_score, warnings, processing_timestamp, execution_duration`).

```json
{
  "filters": {
    "additionalProperties": true,
    "title": "Filters",
    "type": "object"
  },
  "results": {
    "items": {
      "additionalProperties": true,
      "type": "object"
    },
    "title": "Results",
    "type": "array"
  },
  "method": {
    "title": "Method",
    "type": "string"
  },
  "disclaimer": {
    "title": "Disclaimer",
    "type": "string"
  }
}
```

## Tools

- `salary_statistics`

## Knowledge sources

- `knowledge_bases/salary`

## Security restrictions

- Act only on data the requester is authorised to see; the Privacy and Security Agent's decision is final.
- Never use or infer protected characteristics (age, gender, marital status, religion, caste, race, nationality, disability, photos).
- Never invent records, jobs, salaries, scores or sources. Cite every record and knowledge document used.
- Never expose passwords, tokens, API keys or another user's contact details.

## Example

```json
{
  "input": {
    "role": "Data Analyst"
  },
  "output": {
    "results": [
      {
        "currency": "INR",
        "sample_size": 12,
        "median": 900000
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

- Minimum-sample rule enforced.
