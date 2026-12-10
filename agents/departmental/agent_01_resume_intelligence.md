# Agent 1: Resume Intelligence Agent

- **ID:** `agent_01_resume_intelligence`
- **Stage:** departmental
- **Requires trained ML model:** yes

## Role

Parses resumes, extracts skills/qualifications/experience, scores completeness and recommends improvements.

## Responsibilities

- Parse resumes
- Extract skills and qualifications
- Identify experience
- Detect missing sections
- Evaluate completeness
- Generate improvement recommendations
- Return structured analysis

## Task boundaries

- Analyse only the given resume version.
- Do not judge the candidate's suitability for hiring.
- The score is an internal guidance metric, never an official ATS score.

## Input requirements

```json
{
  "resume_version_id": {
    "format": "uuid",
    "title": "Resume Version Id",
    "type": "string"
  }
}
```

## Output requirements

Returned inside the standard envelope (`agent_id, agent_name, task_id, workflow_id, execution_status, input_reference, output_data, evidence_sources, confidence_score, warnings, processing_timestamp, execution_duration`).

```json
{
  "resume_version_id": {
    "format": "uuid",
    "title": "Resume Version Id",
    "type": "string"
  },
  "parsed": {
    "additionalProperties": true,
    "title": "Parsed",
    "type": "object"
  },
  "score": {
    "title": "Score",
    "type": "number"
  },
  "completeness": {
    "title": "Completeness",
    "type": "number"
  },
  "components": {
    "items": {
      "additionalProperties": true,
      "type": "object"
    },
    "title": "Components",
    "type": "array"
  },
  "missing_sections": {
    "items": {
      "type": "string"
    },
    "title": "Missing Sections",
    "type": "array"
  },
  "recommendations": {
    "items": {
      "type": "string"
    },
    "title": "Recommendations",
    "type": "array"
  },
  "guidance": {
    "default": [],
    "items": {
      "additionalProperties": true,
      "type": "object"
    },
    "title": "Guidance",
    "type": "array"
  },
  "disclaimer": {
    "title": "Disclaimer",
    "type": "string"
  }
}
```

## Tools

- `document_text_extraction`
- `resume_parser`
- `skill_matcher`
- `section_classifier`
- `resume_scorer`
- `embeddings`

## Knowledge sources

- `knowledge_bases/resume`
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
    "resume_version_id": "<uuid>"
  },
  "output": {
    "score": 72.5,
    "missing_sections": [
      "projects"
    ],
    "recommendations": [
      "Quantify more achievements"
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

- Skill extraction precision, recall and F1 on the held-out annotated suite (F1 ≥ 0.90).
- Section detection rate ≥ 0.95.
- Section classifier macro-F1 ≥ 0.85 and above the keyword baseline.
