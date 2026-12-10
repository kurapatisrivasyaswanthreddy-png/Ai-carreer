# Agent 6: Learning Roadmap Agent

- **ID:** `agent_06_learning_roadmap`
- **Stage:** departmental
- **Requires trained ML model:** no

## Role

Builds weekly learning plans from prioritised gaps with resources, projects and progress tracking.

## Responsibilities

- Generate personalized learning plans
- Create weekly modules
- Recommend learning resources
- Suggest projects
- Track progress
- Adapt learning plans

## Task boundaries

- Use curated resources (official documentation and publisher courses) only.
- Respect the candidate's weekly study hours.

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
  },
  "weekly_hours": {
    "anyOf": [
      {
        "maximum": 60,
        "minimum": 2,
        "type": "integer"
      },
      {
        "type": "null"
      }
    ],
    "default": null,
    "title": "Weekly Hours"
  }
}
```

## Output requirements

Returned inside the standard envelope (`agent_id, agent_name, task_id, workflow_id, execution_status, input_reference, output_data, evidence_sources, confidence_score, warnings, processing_timestamp, execution_duration`).

```json
{
  "roadmap_id": {
    "format": "uuid",
    "title": "Roadmap Id",
    "type": "string"
  },
  "target_role": {
    "title": "Target Role",
    "type": "string"
  },
  "total_weeks": {
    "title": "Total Weeks",
    "type": "integer"
  },
  "weekly_hours": {
    "title": "Weekly Hours",
    "type": "integer"
  },
  "modules": {
    "items": {
      "additionalProperties": true,
      "type": "object"
    },
    "title": "Modules",
    "type": "array"
  }
}
```

## Tools

- `roadmap_planner`
- `resource_catalogue`

## Knowledge sources

- `knowledge_bases/learning`
- `knowledge_bases/skills`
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
    "candidate_id": "<uuid>",
    "career_path": "Cloud Engineer",
    "weekly_hours": 8
  },
  "output": {
    "total_weeks": 12
  }
}
```

## Error handling

- Raise a non-retryable AgentError with a user-safe message for missing or invalid input.
- Transient database or network errors are retryable; the runtime retries up to max_attempts.
- On partial data, return what is supported and add a warning instead of guessing.
- Timeout: 60s; max attempts: 2.

## Evaluation criteria

- Week ordering valid, weekly capacity respected and every gap covered (all = 1.0).
