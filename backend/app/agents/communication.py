"""Stage 5: Agent 21, Recruitment Communication and Offer Management.

This agent is NOT routable by the Chief orchestrator. It is invoked only by HR endpoints for three event types:
`selection_approved` -> generate offer, `offer_authorized` -> send selection email, `offer_response` -> record and
notify. Each action re-verifies HR authorisation in app/services/recruitment.py, so no AI output can trigger it.
"""

from __future__ import annotations

import uuid
from datetime import date
from typing import Any, Literal

from pydantic import BaseModel

from app.agents.base import AgentError, AgentResult, BaseAgent
from app.models.user import User
from app.services import recruitment


class OfferTerms(BaseModel):
    designation: str
    salary_amount: float
    salary_currency: str
    salary_period: Literal["annual", "monthly"] = "annual"
    joining_date: date
    reporting_location: str
    response_deadline: date
    hr_contact_name: str
    hr_contact_email: str


class CommunicationInput(BaseModel):
    event: Literal["selection_approved", "offer_authorized"]
    hr_user_id: uuid.UUID
    application_id: uuid.UUID | None = None
    offer_id: uuid.UUID | None = None
    template_id: uuid.UUID | None = None
    terms: OfferTerms | None = None
    ip: str | None = None


class CommunicationOutput(BaseModel):
    event: str
    offer_id: uuid.UUID
    offer_status: str
    email_id: uuid.UUID | None = None
    email_status: str | None = None
    detail: dict[str, Any] = {}


class RecruitmentCommunicationAgent(BaseAgent):
    id, number, name, stage = "agent_21_recruitment_communication", 21, "Recruitment Communication and Offer Management Agent", "communication"
    description = "Generates offer letters and sends selection emails strictly after HR approval and authorisation events."
    responsibilities = ["Receive officially approved selection events", "Verify HR authorization", "Retrieve verified candidate information", "Generate personalized selection emails",
                        "Generate offer letters", "Use approved company templates", "Insert approved salary and joining information", "Generate PDF documents",
                        "Send emails using Gmail API or SMTP", "Track email delivery", "Track candidate responses", "Notify HR", "Update recruitment statuses",
                        "Maintain communication history", "Prevent duplicate emails", "Record audit logs"]
    input_model, output_model = CommunicationInput, CommunicationOutput
    knowledge_domains, tools = ["recruitment"], ["offer_template_renderer", "pdf_generator", "smtp_sender", "delivery_tracker"]
    timeout_seconds = 90
    max_attempts = 1  # never auto-retry a send; HR retries explicitly, guarded by the idempotency key
    required_output_fields = ["offer_status"]

    def execute(self, ctx, inp):
        hr = ctx.db.get(User, inp.hr_user_id)
        if hr is None or hr.role.value != "hr" or ctx.requester.user_id != hr.id:
            raise AgentError("Agent 21 acts only on events from an authorised HR user")
        if inp.event == "selection_approved":
            if not (inp.application_id and inp.template_id and inp.terms):
                raise AgentError("application_id, template_id and approved terms are required")
            offer = recruitment.generate_offer(ctx.db, hr, inp.application_id, inp.template_id, inp.terms.model_dump())
            ctx.db.commit()
            ctx.cite("db_record", f"selection_approvals:{offer.selection_approval_id}", "HR selection approval")
            ctx.cite("db_record", f"offer_templates:{offer.template_id}", "Approved company template")
            return AgentResult(CommunicationOutput(event=inp.event, offer_id=offer.id, offer_status=offer.status.value, detail={"pdf_sha256": offer.pdf_sha256}), 1.0)
        if not inp.offer_id:
            raise AgentError("offer_id is required")
        email = recruitment.send_offer(ctx.db, hr, inp.offer_id, inp.ip)
        ctx.db.commit()
        ctx.cite("db_record", f"offers:{inp.offer_id}", "HR-authorised offer")
        if email.status == "logged":
            ctx.warn("EMAIL_BACKEND is 'log': the email was recorded but not delivered to a mail server.")
        if email.status == "failed":
            ctx.warn("Email delivery failed; HR has been notified and may retry.")
        offer = recruitment.offer_for_hr(ctx.db, hr, inp.offer_id)[0]
        return AgentResult(CommunicationOutput(event=inp.event, offer_id=offer.id, offer_status=offer.status.value, email_id=email.id, email_status=email.status,
                                               detail={"provider": email.provider, "attempts": email.attempts}), 1.0 if email.status == "sent" else 0.7)
