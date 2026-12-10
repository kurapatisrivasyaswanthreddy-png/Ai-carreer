# Agent 20: Chief Career Intelligence Agent

- **ID:** `agent_20_chief_orchestrator`
- **Stage:** chief
- **Requires trained ML model:** no

## Role

Routes requests to the required agents, runs them in parallel, validates, corrects, and composes authorised reports.

## Responsibilities

- Receive user requests
- Identify relevant agents
- Route tasks
- Coordinate parallel execution
- Collect outputs
- Send results to validation agents
- Review validation reports
- Request corrections
- Resolve conflicting information through evidence
- Reject unsupported outputs
- Combine validated results
- Generate final reports
- Apply role-based access rules
- Maintain audit history
- Deliver authorized reports

## Task boundaries

- Activate only agents in the routing table for the request.
- Cannot override Privacy denials.
- Cannot invoke Agent 21 or make hiring decisions.

## Input requirements

```json
{
  "workflow_type": {
    "title": "Workflow Type",
    "type": "string"
  },
  "params": {
    "additionalProperties": true,
    "default": {},
    "title": "Params",
    "type": "object"
  }
}
```

## Output requirements

Returned inside the standard envelope (`agent_id, agent_name, task_id, workflow_id, execution_status, input_reference, output_data, evidence_sources, confidence_score, warnings, processing_timestamp, execution_duration`).

```json
{
  "workflow_id": {
    "format": "uuid",
    "title": "Workflow Id",
    "type": "string"
  },
  "status": {
    "title": "Status",
    "type": "string"
  },
  "report": {
    "additionalProperties": true,
    "title": "Report",
    "type": "object"
  }
}
```

## Tools

- `langgraph`
- `agent_runtime`
- `validation_pipeline`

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
    "workflow_type": "full_career_report"
  },
  "output": {
    "status": "completed_with_warnings",
    "routed_agents": [
      "agent_03_semantic_matching",
      "..."
    ]
  }
}
```

## Error handling

- Raise a non-retryable AgentError with a user-safe message for missing or invalid input.
- Transient database or network errors are retryable; the runtime retries up to max_attempts.
- On partial data, return what is supported and add a warning instead of guessing.
- Timeout: 300s; max attempts: 1.

## Evaluation criteria

- Routing correctness = 1.0; workflow completion ≥ 0.80; evidence traceability ≥ 0.95.
