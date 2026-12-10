"""Registry of all 21 agents. The Chief (agent 20) is defined in app/orchestration/chief.py."""

from __future__ import annotations

from functools import lru_cache

from app.agents.base import BaseAgent
from app.agents.communication import RecruitmentCommunicationAgent
from app.agents.departmental import DEPARTMENTAL_AGENTS
from app.agents.specialist import SPECIALIST_AGENTS
from app.agents.validation import VALIDATION_AGENTS


@lru_cache
def all_agents() -> dict[str, BaseAgent]:
    from app.orchestration.chief import ChiefOrchestratorAgent

    classes = [*DEPARTMENTAL_AGENTS, *VALIDATION_AGENTS, *SPECIALIST_AGENTS, ChiefOrchestratorAgent, RecruitmentCommunicationAgent]
    agents = {c.id: c() for c in classes}
    numbers = sorted(a.number for a in agents.values())
    assert numbers == list(range(1, 22)), f"agent numbering broken: {numbers}"
    return agents


def get_agent(agent_id: str) -> BaseAgent:
    try:
        return all_agents()[agent_id]
    except KeyError:
        raise LookupError(f"Unknown agent {agent_id}") from None
