from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.admin import admin_router
from app.api.ai_chat import router as ai_chat_router
from app.api.ai_tools import interview_router, resume_router, summarizer_router
from app.api.auth import router as auth_router
from app.api.dashboard import router as dashboard_router
from app.api.enquiries import admin_enquiry_router, public_enquiry_router
from app.api.profile import router as profile_router
from app.api.settings_support import (
    files_router,
    history_router,
    notifications_router,
    settings_router,
    support_router,
)
from app.api.subscriptions_payments import payments_router, subscriptions_router
from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
from app.core.seed import seed_database
from app.middleware.rate_limit import RateLimitMiddleware
from app.models import entities  # noqa: F401 - ensure all models registered


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="Skillora API",
    description="AI-Powered Learning and Career Development Platform Backend",
    version=settings.APP_VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(RateLimitMiddleware, max_requests_per_minute=settings.RATE_LIMIT_REQUESTS_PER_MINUTE)

# Register API routers
app.include_router(auth_router)
app.include_router(profile_router)
app.include_router(dashboard_router)
app.include_router(ai_chat_router)
app.include_router(resume_router)
app.include_router(summarizer_router)
app.include_router(interview_router)
app.include_router(subscriptions_router)
app.include_router(payments_router)
app.include_router(history_router)
app.include_router(settings_router)
app.include_router(notifications_router)
app.include_router(support_router)
app.include_router(public_enquiry_router)
app.include_router(files_router)
app.include_router(admin_router)
app.include_router(admin_enquiry_router)


@app.get("/")
def root():
    return {
        "name": settings.APP_NAME,
        "tagline": "Learn. Improve. Achieve.",
        "version": settings.APP_VERSION,
        "status": "running",
    }


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "service": "skillora-backend",
        "version": settings.APP_VERSION,
    }
