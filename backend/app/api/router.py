from fastapi import APIRouter

from app.api.routes import admin, agents, applications, auth, career, health, hr, jobs, profile, recruiter, resumes, training

api_router = APIRouter()
for module in (health, auth, profile, resumes, jobs, career, applications, recruiter, hr, agents, training, admin):
    api_router.include_router(module.router)
