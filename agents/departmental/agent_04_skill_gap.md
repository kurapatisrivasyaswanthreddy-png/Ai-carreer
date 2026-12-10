# Agent 4: Skill Gap Intelligence Agent

- **ID:** `agent_04_skill_gap`
- **Stage:** departmental
- **Requires trained ML model:** no

## Role

Compares candidate and target skills, classifies matching/partial/missing, prioritises and estimates effort.

## Responsibilities

- Compare candidate and job skills
- Identify missing skills
- Identify partial matches
- Classify priorities
- Estimate learning effort
- Generate reports

## Task boundaries

- Compare against the job's or career path's listed skills only.

## Input requirements

```json
{
  "candidate_id": {
    "format": "uuid",
    "title": "Candidate Id",
    "type": "string"
  },
  "job_id": {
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
    "title": "Job Id"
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
  "target": {
    "additionalProperties": true,
    "title": "Target",
    "type": "object"
  },
  "matching": {
    "items": {
      "type": "string"
    },
    "title": "Matching",
    "type": "array"
  },
  "partial": {
    "items": {
      "type": "string"
    },
    "title": "Partial",
    "type": "array"
  },
  "missing": {
    "items": {
      "type": "string"
    },
    "title": "Missing",
    "type": "array"
  },
  "critical_missing": {
    "items": {
      "type": "string"
    },
    "title": "Critical Missing",
    "type": "array"
  },
  "required_coverage": {
    "anyOf": [
      {
        "type": "number"
      },
      {
        "type": "null"
      }
    ],
    "title": "Required Coverage"
  },
  "preferred_coverage": {
    "anyOf": [
      {
        "type": "number"
      },
      {
        "type": "null"
      }
    ],
    "title": "Preferred Coverage"
  },
  "overall_coverage": {
    "anyOf": [
      {
        "type": "number"
      },
      {
        "type": "null"
      }
    ],
    "title": "Overall Coverage"
  },
  "total_learning_hours": {
    "title": "Total Learning Hours",
    "type": "number"
  },
  "prioritised_gaps": {
    "items": {
      "additionalProperties": true,
      "type": "object"
    },
    "title": "Prioritised Gaps",
    "type": "array"
  },
  "skills": {
    "items": {
      "additionalProperties": true,
      "type": "object"
    },
    "title": "Skills",
    "type": "array"
  }
}
```

## Tools

- `skill_taxonomy`
- `gap_classifier`

## Knowledge sources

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
    "candidate_id": "<uuid>",
    "career_path": "Data Analyst"
  },
  "output": {
    "missing": [
      "Power BI"
    ],
    "partial": [
      "Statistics"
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

- Macro F1 of matching/partial/missing classification ≥ 0.95.
