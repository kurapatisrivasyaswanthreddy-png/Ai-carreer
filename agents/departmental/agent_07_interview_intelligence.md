# Agent 7: Interview Intelligence Agent

- **ID:** `agent_07_interview_intelligence`
- **Stage:** departmental
- **Requires trained ML model:** yes

## Role

Generates technical, HR, resume-based, coding and scenario questions and evaluates answers with a rubric.

## Responsibilities

- Generate technical and HR questions
- Generate resume-specific questions
- Evaluate candidate answers
- Identify knowledge gaps
- Provide improvement feedback

## Task boundaries

- Questions come from the curated bank or the candidate's own resume.
- Feedback must name covered and missed rubric points.

## Input requirements

```json
{
  "candidate_id": {
    "format": "uuid",
    "title": "Candidate Id",
    "type": "string"
  },
  "target_role": {
    "default": "Software Developer",
    "title": "Target Role",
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
  "count": {
    "default": 8,
    "maximum": 15,
    "minimum": 3,
    "title": "Count",
    "type": "integer"
  }
}
```

## Output requirements

Returned inside the standard envelope (`agent_id, agent_name, task_id, workflow_id, execution_status, input_reference, output_data, evidence_sources, confidence_score, warnings, processing_timestamp, execution_duration`).

```json
{
  "session_id": {
    "format": "uuid",
    "title": "Session Id",
    "type": "string"
  },
  "questions": {
    "items": {
      "additionalProperties": true,
      "type": "object"
    },
    "title": "Questions",
    "type": "array"
  },
  "preparation_tips": {
    "items": {
      "additionalProperties": true,
      "type": "object"
    },
    "title": "Preparation Tips",
    "type": "array"
  }
}
```

## Tools

- `question_bank`
- `rubric_evaluator`
- `embeddings`

## Knowledge sources

- `knowledge_bases/interviews`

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
    "target_role": "Python Developer"
  },
  "output": {
    "questions": [
      {
        "category": "technical",
        "question": "Explain Python generators."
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

- Rubric agreement (good > partial > off-topic) ≥ 0.80.
- Evaluation consistency = 1.0 (same answer, same score).
