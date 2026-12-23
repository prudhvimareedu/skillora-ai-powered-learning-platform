import io
import os
import tempfile
from datetime import timedelta
from unittest.mock import AsyncMock, patch

import pytest
from docx import Document
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# Configure test env BEFORE importing app
os.environ["APP_ENV"] = "test"
os.environ["DATABASE_URL"] = "sqlite:///./test_skillora.db"
os.environ["JWT_SECRET_KEY"] = "test-secret-key-for-skillora-pytest-suite-123456"
os.environ["ADMIN_BOOTSTRAP_EMAIL"] = "admin@skilloratest.com"
os.environ["ADMIN_BOOTSTRAP_PASSWORD"] = "AdminPass123!"
os.environ["GEMINI_API_KEY"] = "fake-test-key"
os.environ["UPLOAD_DIR"] = tempfile.mkdtemp(prefix="skillora_test_uploads_")

from app.core.database import Base, get_db  # noqa: E402
from app.core.security import utc_now  # noqa: E402
from app.core.seed import seed_database  # noqa: E402
from app.main import app  # noqa: E402
from app.models.entities import (  # noqa: E402
    AIUsageRecord,
    ChatConversation,
    ChatMessage,
    User,
    UserSubscription,
)

TEST_DB_URL = "sqlite:///./test_skillora.db"
test_engine = create_engine(TEST_DB_URL, connect_args={"check_same_thread": False})
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)


def override_get_db():
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()


app.dependency_overrides[get_db] = override_get_db


@pytest.fixture(autouse=True)
def reset_db():
    Base.metadata.drop_all(bind=test_engine)
    Base.metadata.create_all(bind=test_engine)
    db = TestingSessionLocal()
    seed_database(db)
    db.close()
    yield
    Base.metadata.drop_all(bind=test_engine)


@pytest.fixture
def client():
    return TestClient(app)


def _register_and_login(client: TestClient, email="learner@test.com", password="password123", name="Test Learner"):
    res = client.post("/api/auth/register", json={"full_name": name, "email": email, "password": password})
    assert res.status_code == 201, res.text
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}, res.json()


def _login_admin(client: TestClient):
    res = client.post(
        "/api/auth/admin/login",
        json={"email": "admin@skilloratest.com", "password": "AdminPass123!"},
    )
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_health_and_plans(client):
    h = client.get("/api/health")
    assert h.status_code == 200
    assert h.json()["status"] == "ok"

    plans = client.get("/api/subscriptions/plans")
    assert plans.status_code == 200
    codes = [p["code"] for p in plans.json()["plans"]]
    assert codes == ["free", "starter", "pro", "premium"]


def test_register_duplicate_login_logout_and_me(client):
    headers, reg_data = _register_and_login(client)
    assert reg_data["user"]["subscription"]["plan_code"] == "free"

    # Duplicate email blocked
    dup = client.post(
        "/api/auth/register",
        json={"full_name": "Again", "email": "learner@test.com", "password": "password123"},
    )
    assert dup.status_code == 409

    # Wrong password rejected
    bad = client.post("/api/auth/login", json={"email": "learner@test.com", "password": "wrong"})
    assert bad.status_code == 401

    # Valid login succeeds
    ok = client.post("/api/auth/login", json={"email": "learner@test.com", "password": "password123", "remember_me": True})
    assert ok.status_code == 200
    assert client.get("/api/auth/me", headers=headers).status_code == 200

    # Logout revokes session
    lo = client.post("/api/auth/logout", headers=headers)
    assert lo.status_code == 200
    assert client.get("/api/auth/me", headers=headers).status_code == 401


def test_admin_rbac_and_privacy_isolation(client):
    user_headers, reg = _register_and_login(client)
    user_id = reg["user"]["id"]

    # Normal user cannot access admin endpoints
    assert client.get("/api/admin/overview", headers=user_headers).status_code == 403
    assert client.get("/api/admin/users", headers=user_headers).status_code == 403

    # Seed a private chat message for the user
    db = TestingSessionLocal()
    conv = ChatConversation(user_id=user_id, title="Secret Topic")
    db.add(conv)
    db.flush()
    db.add(ChatMessage(conversation_id=conv.id, user_id=user_id, role="user", content="VERY_PRIVATE_SECRET_CONTENT"))
    db.commit()
    db.close()

    # Admin logs in via dedicated endpoint and views user details
    admin_headers = _login_admin(client)
    detail = client.get(f"/api/admin/users/{user_id}", headers=admin_headers)
    assert detail.status_code == 200
    assert "VERY_PRIVATE_SECRET_CONTENT" not in detail.text
    assert "privacy_notice" in detail.json()


def test_forgot_password_no_enumeration(client):
    from app.services.email_service import SANDBOX_RESTRICTION_MESSAGE

    _register_and_login(client)
    # Custom-domain mode: identical 200 message for registered vs unregistered accounts
    with (
        patch("app.api.auth.is_email_configured", return_value=True),
        patch("app.api.auth.is_resend_sandbox_mode", return_value=False),
        patch("app.api.auth.send_password_reset_email_with_result", return_value=(True, 200, "ok")),
    ):
        r1 = client.post("/api/auth/forgot-password", json={"email": "learner@test.com"})
        r2 = client.post("/api/auth/forgot-password", json={"email": "nobody@test.com"})
    assert r1.status_code == 200
    assert r2.status_code == 200
    assert r1.json()["message"] == r2.json()["message"]

    # Sandbox mode (onboarding@resend.dev): identical 503 sandbox message for registered vs unregistered external emails
    with (
        patch("app.api.auth.is_email_configured", return_value=True),
        patch("app.api.auth.is_resend_sandbox_mode", return_value=True),
        patch("app.api.auth.send_password_reset_email_with_result", return_value=(False, 403, SANDBOX_RESTRICTION_MESSAGE)),
    ):
        s1 = client.post("/api/auth/forgot-password", json={"email": "learner@test.com"})
        s2 = client.post("/api/auth/forgot-password", json={"email": "nobody@test.com"})
    assert s1.status_code == 503
    assert s2.status_code == 503
    assert s1.json()["detail"] == SANDBOX_RESTRICTION_MESSAGE
    assert s1.json()["detail"] == s2.json()["detail"]


def test_subscription_simulated_payment_and_expiry(client):
    headers, reg = _register_and_login(client)
    user_id = reg["user"]["id"]

    # Simulated failure must NOT activate plan
    init_fail = client.post("/api/payments/initiate", json={"plan_code": "pro", "payment_method": "upi"}, headers=headers)
    assert init_fail.status_code == 200
    tx_fail = init_fail.json()["transaction_uid"]
    comp_fail = client.post("/api/payments/complete", json={"transaction_uid": tx_fail, "outcome": "failed"}, headers=headers)
    assert comp_fail.status_code == 200
    assert comp_fail.json()["status"] == "failed"
    assert client.get("/api/subscriptions/current", headers=headers).json()["plan_code"] == "free"

    # Simulated success activates Pro for 30 days
    init_ok = client.post("/api/payments/initiate", json={"plan_code": "pro", "payment_method": "card"}, headers=headers)
    tx_ok = init_ok.json()["transaction_uid"]
    comp_ok = client.post("/api/payments/complete", json={"transaction_uid": tx_ok, "outcome": "success"}, headers=headers)
    assert comp_ok.status_code == 200
    assert comp_ok.json()["status"] == "success"
    assert comp_ok.json()["receipt_number"].startswith("INV-")

    # Second purchase while active is blocked
    dup_buy = client.post("/api/payments/initiate", json={"plan_code": "premium", "payment_method": "upi"}, headers=headers)
    assert dup_buy.status_code == 409

    # Receipt download works
    dl = client.get(f"/api/payments/receipts/{tx_ok}/download", headers=headers)
    assert dl.status_code == 200
    assert "SIMULATED PAYMENT RECEIPT" in dl.text

    # Force expiry in DB and confirm auto-return to Free while preserving payment history
    db = TestingSessionLocal()
    sub = db.query(UserSubscription).filter(UserSubscription.user_id == user_id).first()
    sub.expires_at = utc_now() - timedelta(minutes=5)
    db.commit()
    db.close()

    cur = client.get("/api/subscriptions/current", headers=headers)
    assert cur.json()["plan_code"] == "free"
    hist = client.get("/api/payments/history", headers=headers)
    assert len(hist.json()["transactions"]) == 2


def test_ai_summarizer_quota_enforcement(client):
    headers, _ = _register_and_login(client)
    sample_text = "Skillora is an AI-powered learning and career platform designed to help students and professionals grow faster."

    with patch("app.api.ai_tools.gemini_summarize_text", new=AsyncMock(return_value=("Concise summary.", 42))):
        # Free plan allows 3 summaries/day
        for _ in range(3):
            res = client.post("/api/ai/summarizer/summarize", json={"text": sample_text}, headers=headers)
            assert res.status_code == 200
        # 4th request must be blocked with 429
        blocked = client.post("/api/ai/summarizer/summarize", json={"text": sample_text}, headers=headers)
        assert blocked.status_code == 429


def test_ai_resume_analyzer_docx_mocked(client):
    headers, _ = _register_and_login(client)
    doc = Document()
    doc.add_paragraph("Prudhvi Mareedu - Software Developer with Python, FastAPI, React, SQL, and Cloud experience.")
    buf = io.BytesIO()
    doc.save(buf)
    buf.seek(0)

    mock_report = {
        "overall_score": 84,
        "ats_score": 80,
        "summary": "Solid technical resume.",
        "feedback": {"strengths": ["Clear stack"], "weaknesses": [], "missing_information": [], "grammar_mistakes": [], "formatting_suggestions": [], "recommendations": []},
        "improvements": {"sentence_rewrites": [], "suggested_summary": "Skilled developer.", "experience_tips": [], "project_tips": [], "recommended_skills": ["Docker"]},
        "ats_analysis": {"compatibility_score": 80, "keywords_found": ["Python", "React"], "missing_keywords": ["Docker"], "formatting_compatibility": "Good", "recommendations": []},
        "disclaimer": "Advisory only.",
    }

    with patch("app.api.ai_tools.gemini_analyze_resume", new=AsyncMock(return_value=(mock_report, 120))):
        res = client.post(
            "/api/ai/resume/analyze",
            files={"file": ("resume.docx", buf.getvalue(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
            data={"job_description": "Python FastAPI Developer"},
            headers=headers,
        )
        assert res.status_code == 200, res.text
        assert res.json()["overall_score"] == 84

        # Second resume in same month on Free plan blocked (limit = 1/month)
        res2 = client.post(
            "/api/ai/resume/analyze",
            files={"file": ("resume2.docx", buf.getvalue(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
            headers=headers,
        )
        assert res2.status_code == 429


def test_ai_interview_flow_and_single_session_quota(client):
    headers, _ = _register_and_login(client)

    with (
        patch("app.api.ai_tools.generate_interview_question", new=AsyncMock(return_value=("Explain REST vs GraphQL.", 30))),
        patch("app.api.ai_tools.evaluate_interview_answer", new=AsyncMock(return_value=({"score": 8, "summary": "Good clarity.", "strengths": ["Clear"], "weaknesses": [], "improvement_suggestions": [], "ideal_answer_outline": "Compare over-fetching."}, 50))),
        patch("app.api.ai_tools.generate_interview_report", new=AsyncMock(return_value=({"overall_score": 82, "verdict": "Strong Foundation", "strengths": ["Clear"], "weaknesses": [], "technical_evaluation": "Solid", "communication_feedback": "Clear", "improvement_suggestions": [], "recommended_topics": ["Caching"], "individual_summary": []}, 80))),
    ):
        start = client.post("/api/ai/interview/sessions", data={"job_role": "Web Developer", "difficulty": "Medium", "total_questions": "3"}, headers=headers)
        assert start.status_code == 201
        sid = start.json()["id"]

        ans = client.post(f"/api/ai/interview/sessions/{sid}/answer", data={"answer": "REST uses fixed endpoints while GraphQL uses flexible queries."}, headers=headers)
        assert ans.status_code == 200

        comp = client.post(f"/api/ai/interview/sessions/{sid}/complete", headers=headers)
        assert comp.status_code == 200
        assert comp.json()["status"] == "completed"
        assert comp.json()["report"]["overall_score"] == 82

        # Starting a second interview session same day on Free plan is blocked (1/day)
        blocked = client.post("/api/ai/interview/sessions", data={"job_role": "Python Developer", "difficulty": "Easy", "total_questions": "3"}, headers=headers)
        assert blocked.status_code == 429


def test_admin_manual_assignment_does_not_inflate_revenue(client):
    user_headers, reg = _register_and_login(client)
    admin_headers = _login_admin(client)
    uid = reg["user"]["id"]

    assign = client.post(
        "/api/admin/subscriptions/assign",
        json={"user_id": uid, "plan_code": "premium", "event_type": "admin_assigned", "notes": "Scholarship grant"},
        headers=admin_headers,
    )
    assert assign.status_code == 200
    assert client.get("/api/subscriptions/current", headers=user_headers).json()["plan_code"] == "premium"

    overview = client.get("/api/admin/overview", headers=admin_headers).json()
    assert overview["cards"]["total_simulated_revenue"] == 0.0

    # CSV exports succeed
    assert client.get("/api/admin/users/export/csv", headers=admin_headers).status_code == 200
    assert client.get("/api/admin/transactions/export/csv", headers=admin_headers).status_code == 200
    assert client.get("/api/admin/analytics?range=30d", headers=admin_headers).status_code == 200


def test_contact_enquiry_full_lifecycle_and_security(client):
    # 1. Visitor submits enquiry without login
    res = client.post(
        "/api/enquiries",
        json={
            "full_name": "Demo Visitor",
            "email": "visitor@example.com",
            "subject": "Question about Resume Analyzer",
            "category": "AI Tools Support",
            "message": "Does the Resume Analyzer accept DOCX files up to 10 MB?",
        },
    )
    assert res.status_code == 201, res.text
    enq_id = res.json()["id"]
    enq_uid = res.json()["enquiry_uid"]
    assert enq_uid.startswith("ENQ-")

    # 2. Duplicate rapid submission is blocked
    dup = client.post(
        "/api/enquiries",
        json={
            "full_name": "Demo Visitor",
            "email": "visitor@example.com",
            "subject": "Question about Resume Analyzer",
            "category": "AI Tools Support",
            "message": "Duplicate click test message body.",
        },
    )
    assert dup.status_code == 429

    # 3. Anonymous & normal users cannot access admin enquiry APIs
    assert client.get("/api/admin/enquiries").status_code == 401
    user_headers, reg = _register_and_login(client)
    assert client.get("/api/admin/enquiries", headers=user_headers).status_code == 403
    assert client.get(f"/api/admin/enquiries/{enq_id}", headers=user_headers).status_code == 403

    # 4. Authenticated user enquiry automatically links user_id
    res_u = client.post(
        "/api/enquiries",
        json={
            "full_name": "Registered Learner",
            "email": "learner@test.com",
            "subject": "Billing question",
            "category": "Subscription and Billing",
            "message": "I want to verify how simulated 30-day billing expiry works.",
        },
        headers=user_headers,
    )
    assert res_u.status_code == 201
    u_enq_id = res_u.json()["id"]

    # 5. Admin inspects summary, list, and detail
    admin_headers = _login_admin(client)
    summary = client.get("/api/admin/enquiries/summary", headers=admin_headers).json()
    assert summary["total"] == 2
    assert summary["new"] == 2
    assert summary["unread"] == 2

    listed = client.get("/api/admin/enquiries?search=Resume", headers=admin_headers).json()
    assert listed["total"] == 1
    assert listed["enquiries"][0]["enquiry_uid"] == enq_uid

    u_detail = client.get(f"/api/admin/enquiries/{u_enq_id}", headers=admin_headers).json()
    assert u_detail["linked_user"]["id"] == reg["user"]["id"]

    # 6. Admin updates status, priority, reviewed, and private admin notes
    upd = client.patch(
        f"/api/admin/enquiries/{enq_id}",
        json={"status": "Resolved", "priority": "High", "is_reviewed": True, "admin_notes": "Internal note: answered via email."},
        headers=admin_headers,
    )
    assert upd.status_code == 200
    assert upd.json()["status"] == "Resolved"
    assert upd.json()["priority"] == "High"
    assert upd.json()["is_reviewed"] is True
    assert "Internal note" in upd.json()["admin_notes"]

    # 7. Admin reply tracks real Resend API outcome and keeps reply saved on HTTP 403 sandbox restriction
    from app.services.email_service import SANDBOX_RESTRICTION_MESSAGE

    with (
        patch("app.api.enquiries.is_email_configured", return_value=True),
        patch("app.api.enquiries.send_enquiry_reply_email_with_result", return_value=(True, 200, "ok")),
    ):
        rep_ok = client.post(
            f"/api/admin/enquiries/{u_enq_id}/reply",
            json={"reply_message": "Simulated plans last 30 days and revert to Free automatically.", "send_email": True},
            headers=admin_headers,
        )
        assert rep_ok.status_code == 201
        assert rep_ok.json()["email_status"] == "sent"
        assert rep_ok.json()["sandbox_restricted"] is False
        assert rep_ok.json()["enquiry"]["status"] == "In Progress"

    with (
        patch("app.api.enquiries.is_email_configured", return_value=True),
        patch("app.api.enquiries.send_enquiry_reply_email_with_result", return_value=(False, 403, SANDBOX_RESTRICTION_MESSAGE)),
    ):
        rep_fail = client.post(
            f"/api/admin/enquiries/{u_enq_id}/reply",
            json={"reply_message": "Follow-up saved even under Resend sandbox HTTP 403.", "send_email": True},
            headers=admin_headers,
        )
        assert rep_fail.status_code == 201
        assert rep_fail.json()["email_status"] == "failed"
        assert rep_fail.json()["sandbox_restricted"] is True
        assert rep_fail.json()["email_error"] == SANDBOX_RESTRICTION_MESSAGE
        assert len(rep_fail.json()["enquiry"]["replies"]) == 2

    # Admin overview reflects remaining unread count (0 after both reviewed/replied)
    ov = client.get("/api/admin/overview", headers=admin_headers).json()
    assert ov["cards"]["new_enquiries"] == 0

    # 8. Legacy Help->Contact endpoint also mirrors straight into Admin Enquiries
    sup = client.post(
        "/api/support/contact",
        json={
            "name": "Help Form Sender",
            "email": "help.sender@example.com",
            "subject": "Question from Help tab",
            "category": "contact",
            "message": "Ensuring the dashboard Help Contact form reaches Admin Enquiries.",
        },
    )
    assert sup.status_code == 200
    assert sup.json()["enquiry_uid"].startswith("ENQ-")
    sum_after = client.get("/api/admin/enquiries/summary", headers=admin_headers).json()
    assert sum_after["total"] == 3
    assert sum_after["unread"] == 1


def test_cross_device_frontend_url_resolution():
    from app.core.config import Settings

    # 1. Local dev where FRONTEND_URL is mistakenly loopback but CORS includes LAN IP -> picks LAN IP
    s_lan = Settings(
        APP_ENV="development",
        FRONTEND_URL="http://127.0.0.1:5173",
        CORS_ORIGINS="http://localhost:5173,http://127.0.0.1:5173,http://192.168.29.147:5173",
    )
    assert s_lan.resolve_frontend_url("http://localhost:5173") == "http://192.168.29.147:5173"
    assert s_lan.resolve_frontend_url(None) == "http://192.168.29.147:5173"

    # 2. Explicit LAN FRONTEND_URL stays LAN even when requested from laptop localhost
    s_lan_explicit = Settings(
        APP_ENV="development",
        FRONTEND_URL="http://192.168.29.147:5173",
        CORS_ORIGINS="http://localhost:5173,http://127.0.0.1:5173,http://192.168.29.147:5173",
    )
    assert s_lan_explicit.resolve_frontend_url("http://127.0.0.1:5173") == "http://192.168.29.147:5173"
    assert s_lan_explicit.resolve_frontend_url("https://evil.example") == "http://192.168.29.147:5173"

    # 3. Production HTTPS: trusts allowlisted HTTPS alias, blocks untrusted Origin, falls back to FRONTEND_URL
    s_prod = Settings(
        APP_ENV="production",
        FRONTEND_URL="https://skillora.vercel.app",
        CORS_ORIGINS="https://skillora.vercel.app,https://www.skillora.com",
    )
    assert s_prod.resolve_frontend_url(None) == "https://skillora.vercel.app"
    assert s_prod.resolve_frontend_url("https://www.skillora.com") == "https://www.skillora.com"
    assert s_prod.resolve_frontend_url("https://attacker.example") == "https://skillora.vercel.app"
    assert s_prod.resolve_frontend_url("http://localhost:5173") == "https://skillora.vercel.app"

    # 4. build_frontend_url encodes query token cleanly
    built = s_prod.build_frontend_url("/reset-password", {"token": "abc_123-XYZ"})
    assert built == "https://skillora.vercel.app/reset-password?token=abc_123-XYZ"


def test_password_reset_full_cross_device_lifecycle(client, monkeypatch):
    from urllib.parse import parse_qs, urlparse
    from app.core.config import settings
    from app.core.security import utc_now
    from app.models.entities import LoginAttempt, PasswordResetToken
    from datetime import timedelta

    monkeypatch.setattr(settings, "FRONTEND_URL", "https://skillora.example.com")
    monkeypatch.setattr(
        settings,
        "CORS_ORIGINS",
        "http://localhost:5173,https://skillora.example.com,https://app.skillora.example.com",
    )

    _register_and_login(client, email="resetuser@test.com", password="OldPassword1!")

    # Trigger lockout first so we verify password reset clears failed login attempts
    for _ in range(5):
        client.post("/api/auth/login", json={"email": "resetuser@test.com", "password": "wrongpassword"})

    captured = {}

    def fake_send_reset(to_email, name, reset_link):
        captured["to"] = to_email
        captured["link"] = reset_link
        return True, 200, "ok"

    with (
        patch("app.api.auth.is_email_configured", return_value=True),
        patch("app.api.auth.send_password_reset_email_with_result", side_effect=fake_send_reset),
        patch("app.api.auth.send_password_changed_email", return_value=True),
    ):
        # Request from laptop localhost + also test spoofed Origin does NOT poison link
        r = client.post(
            "/api/auth/forgot-password",
            json={"email": "resetuser@test.com"},
            headers={"Origin": "https://evil-phish.example"},
        )
        assert r.status_code == 200
        link = captured["link"]
        assert link.startswith("https://skillora.example.com/reset-password?token=")
        assert "127.0.0.1" not in link
        assert "localhost" not in link
        assert "evil-phish" not in link

        token = parse_qs(urlparse(link).query)["token"][0]

        # Validate missing/garbage token
        assert client.get("/api/auth/reset-password/validate", params={"token": ""}).json()["valid"] is False
        assert client.get("/api/auth/reset-password/validate", params={"token": "garbage-token-12345"}).json()["valid"] is False

        # Validate real token (even with whitespace from mobile copy/paste)
        val_ok = client.get("/api/auth/reset-password/validate", params={"token": f"  {token}  "})
        assert val_ok.status_code == 200
        assert val_ok.json()["valid"] is True

        # Reset password (with trailing whitespace)
        res = client.post(
            "/api/auth/reset-password",
            json={
                "token": f" {token}\n",
                "new_password": "NewPassword9!",
                "confirm_password": "NewPassword9!",
            },
        )
        assert res.status_code == 200

        # Re-validating or reusing consumed token fails cleanly
        assert client.get("/api/auth/reset-password/validate", params={"token": token}).json()["valid"] is False
        reuse = client.post(
            "/api/auth/reset-password",
            json={"token": token, "new_password": "AnotherPassword1!", "confirm_password": "AnotherPassword1!"},
        )
        assert reuse.status_code == 400

    # Lockout cleared & login works immediately with new password; old password rejected
    old_login = client.post("/api/auth/login", json={"email": "resetuser@test.com", "password": "OldPassword1!"})
    assert old_login.status_code == 401
    new_login = client.post("/api/auth/login", json={"email": "resetuser@test.com", "password": "NewPassword9!"})
    assert new_login.status_code == 200

    # Verify LoginAttempt cleared
    db = TestingSessionLocal()
    assert db.query(LoginAttempt).filter(LoginAttempt.identifier == "resetuser@test.com").count() == 0

    # Verify expired token is rejected by validate endpoint
    from app.core.security import generate_secure_token, hash_token
    from app.models.entities import User

    u = db.query(User).filter(User.email == "resetuser@test.com").first()
    expired_raw = generate_secure_token(32)
    db.add(
        PasswordResetToken(
            user_id=u.id,
            token_hash=hash_token(expired_raw),
            expires_at=utc_now() - timedelta(minutes=1),
        )
    )
    db.commit()
    db.close()
    assert client.get("/api/auth/reset-password/validate", params={"token": expired_raw}).json()["valid"] is False


def test_password_reset_email_html_is_escaped_and_mobile_ready():
    from app.services import email_service

    sent_payload = {}

    def fake_send_email(to_email, subject, html_body, text_body=""):
        sent_payload["html"] = html_body
        sent_payload["text"] = text_body
        return True

    with patch.object(email_service, "send_email", side_effect=fake_send_email):
        ok = email_service.send_password_reset_email(
            "user@test.com",
            "Jane <script>alert(1)</script>",
            "https://skillora.example.com/reset-password?token=safe_tok-1&x=\"1\"",
        )
    assert ok is True
    assert "<script>" not in sent_payload["html"]
    assert "&lt;script&gt;" in sent_payload["html"]
    assert 'name="viewport"' in sent_payload["html"]
    assert "https://skillora.example.com/reset-password?token=safe_tok-1" in sent_payload["text"]


def test_production_hardening_oauth_cors_and_proxy_ratelimit(client, monkeypatch):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from app.core.config import settings
    from app.middleware.rate_limit import RateLimitMiddleware

    # 1. Google OAuth rejects untrusted redirect_uri
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-client-id")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "test-client-secret")
    monkeypatch.setattr(settings, "GOOGLE_REDIRECT_URI", "https://skillora.example.com/auth/google/callback")
    monkeypatch.setattr(settings, "CORS_ORIGINS", "https://skillora.example.com")
    bad_oauth = client.post(
        "/api/auth/google/callback",
        json={"code": "fake-code", "redirect_uri": "https://evil.example/auth/google/callback"},
    )
    assert bad_oauth.status_code == 400
    assert "redirect URI" in bad_oauth.json()["detail"]

    # 2. CORS exposes Content-Disposition header for cross-origin receipt/CSV downloads
    from app.main import app as main_app
    cors_mw = [m for m in main_app.user_middleware if "CORSMiddleware" in str(m.cls)]
    assert cors_mw and "Content-Disposition" in cors_mw[0].kwargs.get("expose_headers", [])
    allowed_origin = settings.cors_origins_list[0] if settings.cors_origins_list else "http://localhost:5173"
    # Restore original CORS_ORIGINS for preflight check matching startup middleware
    monkeypatch.undo()
    monkeypatch.setattr(settings, "APP_ENV", "test")
    allowed_origin = settings.cors_origins_list[0] if settings.cors_origins_list else "http://localhost:5173"
    preflight = client.options(
        "/api/payments/receipts/SKL-1/download",
        headers={
            "Origin": allowed_origin,
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization",
        },
    )
    assert preflight.status_code == 200
    assert preflight.headers.get("access-control-allow-origin") == allowed_origin

    # 3. Duplicate guard on legacy /api/support/contact endpoint
    dup_payload = {
        "name": "Duplicate Guard",
        "email": "dupguard@example.com",
        "subject": "Repeated click test",
        "category": "contact",
        "message": "Ensuring repeated submits do not double-create enquiries.",
    }
    assert client.post("/api/support/contact", json=dup_payload).status_code == 200
    assert client.post("/api/support/contact", json=dup_payload).status_code == 429

    # 4. Proxy-aware RateLimitMiddleware isolates clients via X-Forwarded-For and skips OPTIONS
    monkeypatch.setattr(settings, "APP_ENV", "production")
    mini = FastAPI()
    mini.add_middleware(RateLimitMiddleware, max_requests_per_minute=2)

    @mini.get("/ping")
    def ping():
        return {"ok": True}

    tc = TestClient(mini)
    assert tc.get("/ping", headers={"X-Forwarded-For": "203.0.113.10"}).status_code == 200
    assert tc.get("/ping", headers={"X-Forwarded-For": "203.0.113.10"}).status_code == 200
    assert tc.get("/ping", headers={"X-Forwarded-For": "203.0.113.10"}).status_code == 429
    # Different real client IP behind same proxy is NOT blocked
    assert tc.get("/ping", headers={"X-Forwarded-For": "203.0.113.11"}).status_code == 200
    # OPTIONS preflight is never rate-limited
    assert tc.options("/ping", headers={"X-Forwarded-For": "203.0.113.10"}).status_code != 429


def test_interview_next_question_failure_surfaces_error(client):
    from app.services.gemini_service import GeminiServiceError

    headers, _ = _register_and_login(client, email="ivfail@test.com")
    with patch("app.api.ai_tools.generate_interview_question", return_value=("First question?", 10)):
        start = client.post(
            "/api/ai/interview/sessions",
            data={"job_role": "Backend Engineer", "difficulty": "Medium", "total_questions": "3"},
            headers=headers,
        )
    assert start.status_code == 201
    sid = start.json()["id"]

    with (
        patch(
            "app.api.ai_tools.evaluate_interview_answer",
            return_value=({"score": 7, "summary": "Good", "strengths": [], "weaknesses": [], "improvement_suggestions": [], "ideal_answer_outline": ""}, 10),
        ),
        patch(
            "app.api.ai_tools.generate_interview_question",
            side_effect=GeminiServiceError("Temporary 503 overload", 503),
        ),
    ):
        ans = client.post(
            f"/api/ai/interview/sessions/{sid}/answer",
            data={"answer": "I design resilient microservices with retries."},
            headers=headers,
        )
    assert ans.status_code == 200
    body = ans.json()
    assert body["questions"][0]["score"] == 7
    assert "next_question_error" in body
    assert "Temporary 503 overload" in body["next_question_error"]


def test_batched_dashboard_and_admin_endpoints_match_expected_shapes(client):
    user_headers, _ = _register_and_login(client, email="perfuser@test.com")
    admin_headers = _login_admin(client)

    dash = client.get("/api/dashboard/summary", headers=user_headers)
    assert dash.status_code == 200
    d = dash.json()
    assert len(d["charts"]["daily_activity"]) == 7
    assert len(d["charts"]["weekly_activity"]) == 4
    assert len(d["charts"]["tool_usage"]) == 4
    assert set(d["usage"].keys()) == {"chat", "resume", "summarizer", "interview"}

    ov = client.get("/api/admin/overview", headers=admin_headers)
    assert ov.status_code == 200
    o = ov.json()
    assert len(o["charts"]["registration_growth"]) == 14
    assert len(o["charts"]["revenue_growth"]) == 14

    an = client.get("/api/admin/analytics?range=30d", headers=admin_headers)
    assert an.status_code == 200
    assert an.json()["users"]["total"] >= 1

    plans = client.get("/api/admin/subscriptions/plans", headers=admin_headers)
    assert plans.status_code == 200
    assert len(plans.json()["plans"]) >= 4

    enq_sum = client.get("/api/admin/enquiries/summary", headers=admin_headers)
    assert enq_sum.status_code == 200
    assert set(enq_sum.json().keys()) >= {"total", "new", "in_progress", "resolved", "closed", "unread"}

    enq_list = client.get("/api/admin/enquiries", headers=admin_headers)
    assert enq_list.status_code == 200
    assert "enquiries" in enq_list.json()

    users_list = client.get("/api/admin/users", headers=admin_headers)
    assert users_list.status_code == 200
    assert users_list.json()["total"] >= 1

    pay_hist = client.get("/api/payments/history", headers=user_headers)
    assert pay_hist.status_code == 200
    assert "transactions" in pay_hist.json()


def test_google_oauth_config_diagnostics_and_callback_flows(client, monkeypatch):
    from unittest.mock import AsyncMock, MagicMock
    from app.core.config import settings
    from app.models.entities import User

    # 1. Partial config (Client ID set, Secret missing) MUST report configured=False + exact missing list
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-id.apps.googleusercontent.com")
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "")
    monkeypatch.setattr(settings, "GOOGLE_REDIRECT_URI", "https://skillora.example.com/auth/google/callback")
    r_partial = client.get("/api/auth/google/url")
    assert r_partial.status_code == 200
    assert r_partial.json()["configured"] is False
    assert "GOOGLE_CLIENT_SECRET" in r_partial.json()["missing"]

    # 2. Full config returns OAuth URL with state and exact redirect URI
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "test-secret")
    monkeypatch.setattr(settings, "CORS_ORIGINS", "https://skillora.example.com")
    monkeypatch.setattr(settings, "FRONTEND_URL", "https://skillora.example.com")
    r_ok = client.get("/api/auth/google/url")
    assert r_ok.status_code == 200
    assert r_ok.json()["configured"] is True
    assert r_ok.json()["state"]
    assert "state=" in r_ok.json()["url"]
    assert "redirect_uri=https%3A%2F%2Fskillora.example.com%2Fauth%2Fgoogle%2Fcallback" in r_ok.json()["url"]

    # 3. Admin system-health warns if GOOGLE_REDIRECT_URI points to localhost in production
    admin_headers = _login_admin(client)
    monkeypatch.setattr(settings, "APP_ENV", "production")
    monkeypatch.setattr(settings, "GOOGLE_REDIRECT_URI", "http://localhost:5173/auth/google/callback")
    h = client.get("/api/admin/settings/system-health", headers=admin_headers)
    assert h.status_code == 200
    assert h.json()["google_oauth_redirect_warning"]
    chk = client.post("/api/admin/settings/test-google-oauth", headers=admin_headers)
    assert chk.status_code == 200
    assert chk.json()["ok"] is False
    assert "localhost" in chk.json()["message"].lower()

    # 4. Callback links existing verified user (no duplicate created) & blocks invalid issuer & blocks admin login
    monkeypatch.setattr(settings, "APP_ENV", "test")
    monkeypatch.setattr(settings, "GOOGLE_REDIRECT_URI", "https://skillora.example.com/auth/google/callback")
    _register_and_login(client, email="oauthmatch@test.com", password="Password123!")

    def make_mock_client(tokeninfo_payload):
        token_resp = MagicMock(status_code=200)
        token_resp.json.return_value = {"id_token": "fake-id-token"}
        info_resp = MagicMock(status_code=200)
        info_resp.json.return_value = tokeninfo_payload
        inst = AsyncMock()
        inst.post = AsyncMock(return_value=token_resp)
        inst.get = AsyncMock(return_value=info_resp)
        cm = AsyncMock()
        cm.__aenter__ = AsyncMock(return_value=inst)
        cm.__aexit__ = AsyncMock(return_value=None)
        return cm

    # Invalid issuer rejected
    with patch("app.api.auth.httpx.AsyncClient", return_value=make_mock_client({
        "aud": "test-id.apps.googleusercontent.com",
        "iss": "https://evil.example",
        "email_verified": "true",
        "email": "oauthmatch@test.com",
        "sub": "google-sub-1",
    })):
        bad_iss = client.post("/api/auth/google/callback", json={"code": "c1", "redirect_uri": "https://skillora.example.com/auth/google/callback"})
        assert bad_iss.status_code == 400

    # Valid verified email links existing user without duplicate row
    with patch("app.api.auth.httpx.AsyncClient", return_value=make_mock_client({
        "aud": "test-id.apps.googleusercontent.com",
        "iss": "https://accounts.google.com",
        "email_verified": "true",
        "email": "oauthmatch@test.com",
        "sub": "google-sub-1",
        "name": "OAuth User",
    })):
        linked = client.post("/api/auth/google/callback", json={"code": "c2", "redirect_uri": "https://skillora.example.com/auth/google/callback"})
        assert linked.status_code == 200
        assert linked.json()["user"]["email"] == "oauthmatch@test.com"
        db = TestingSessionLocal()
        assert db.query(User).filter(User.email == "oauthmatch@test.com").count() == 1
        db.close()

    # Password login STILL works after Google linking
    pw_ok = client.post("/api/auth/login", json={"email": "oauthmatch@test.com", "password": "Password123!"})
    assert pw_ok.status_code == 200

    # Admin account blocked from Google OAuth login
    with patch("app.api.auth.httpx.AsyncClient", return_value=make_mock_client({
        "aud": "test-id.apps.googleusercontent.com",
        "iss": "https://accounts.google.com",
        "email_verified": "true",
        "email": "admin@skilloratest.com",
        "sub": "google-admin-sub",
    })):
        adm_blk = client.post("/api/auth/google/callback", json={"code": "c3", "redirect_uri": "https://skillora.example.com/auth/google/callback"})
        assert adm_blk.status_code == 403


def test_public_caches_invalidate_on_admin_updates(client):
    from app.api.settings_support import invalidate_public_config_cache
    from app.api.subscriptions_payments import invalidate_public_plans_cache

    invalidate_public_config_cache()
    invalidate_public_plans_cache()
    admin_headers = _login_admin(client)

    c1 = client.get("/api/support/public-config").json()
    orig_tagline = c1["tagline"]
    assert client.put("/api/admin/settings", json={"tagline": "Updated Tagline Test"}, headers=admin_headers).status_code == 200
    c2 = client.get("/api/support/public-config").json()
    assert c2["tagline"] == "Updated Tagline Test"
    # Restore tagline
    client.put("/api/admin/settings", json={"tagline": orig_tagline}, headers=admin_headers)

    p1 = client.get("/api/subscriptions/plans").json()["plans"]
    starter = next(p for p in p1 if p["code"] == "starter")
    orig_name = starter["name"]
    payload = {**starter, "name": "Starter Plus"}
    assert client.put(f"/api/admin/subscriptions/plans/{starter['id']}", json=payload, headers=admin_headers).status_code == 200
    p2 = client.get("/api/subscriptions/plans").json()["plans"]
    assert any(p["name"] == "Starter Plus" for p in p2)
    # Restore plan name
    client.put(f"/api/admin/subscriptions/plans/{starter['id']}", json={**starter, "name": orig_name}, headers=admin_headers)


def test_resend_only_email_service_and_sandbox_messages(monkeypatch):
    from unittest.mock import MagicMock
    import httpx
    from app.core.config import settings
    from app.services import email_service

    # 1. SMTP is completely absent from configuration and email service
    assert not hasattr(settings, "SMTP_HOST")
    assert not hasattr(settings, "SMTP_APP_PASSWORD")
    assert not hasattr(settings, "EMAIL_PROVIDER")
    assert not hasattr(email_service, "is_smtp_configured")
    assert not hasattr(email_service, "_send_via_smtp")
    assert not hasattr(email_service, "smtplib")

    # 2. Resend-only configuration & sandbox detection
    monkeypatch.setattr(settings, "RESEND_API_KEY", "")
    monkeypatch.setattr(settings, "RESEND_FROM_EMAIL", "onboarding@resend.dev")
    monkeypatch.setattr(settings, "RESEND_TEST_EMAIL", "prudhvimareedu89@gmail.com")
    assert email_service.get_active_email_provider() == "none"
    assert email_service.is_email_configured() is False
    assert email_service.is_resend_sandbox_mode() is True
    assert email_service.get_email_config_status()["missing"] == ["RESEND_API_KEY"]

    monkeypatch.setattr(settings, "RESEND_API_KEY", "re_fake_test_key_000")
    assert email_service.get_active_email_provider() == "resend"
    assert email_service.is_email_configured() is True
    sandbox_status = email_service.get_email_config_status()
    assert sandbox_status["transport"] == "HTTPS (port 443)"
    assert sandbox_status["sender_email"] == "onboarding@resend.dev"
    assert sandbox_status["sandbox_mode"] is True
    assert sandbox_status["sandbox_recipient"] == "prudhvimareedu89@gmail.com"
    assert any("onboarding@resend.dev" in w for w in sandbox_status["warnings"])

    # 3. Resend HTTPS payload & exact success/403/401/error handling
    monkeypatch.setattr(settings, "EMAIL_REPLY_TO", "support@skillora.example")
    captured = {}

    def make_client_cm(post_resp=None, get_resp=None, post_exc=None):
        inst = MagicMock()
        if post_exc is not None:
            inst.post.side_effect = post_exc
        else:
            def _post(url, headers=None, json=None):
                captured["url"] = url
                captured["headers"] = headers
                captured["json"] = json
                return post_resp
            inst.post.side_effect = _post
        if get_resp is not None:
            inst.get.return_value = get_resp
        cm = MagicMock()
        cm.__enter__.return_value = inst
        cm.__exit__.return_value = False
        return cm

    ok_resp = MagicMock(status_code=200)
    ok_resp.json.return_value = {"id": "msg_123"}
    with patch("app.services.email_service.httpx.Client", return_value=make_client_cm(post_resp=ok_resp)):
        ok, code, recipient, msg = email_service.send_test_email("Skillora Admin")
    assert ok is True
    assert code == 200
    assert recipient == "prudhvimareedu89@gmail.com"
    assert msg == email_service.RESEND_TEST_SUCCESS_MESSAGE
    assert captured["url"] == email_service.RESEND_API_URL
    assert captured["headers"]["Authorization"] == "Bearer re_fake_test_key_000"
    assert captured["json"]["to"] == ["prudhvimareedu89@gmail.com"]
    assert captured["json"]["reply_to"] == "support@skillora.example"
    assert "onboarding@resend.dev" in captured["json"]["from"]

    err_403 = MagicMock(status_code=403, text="sandbox restricted")
    err_403.json.return_value = {"message": "You can only send testing emails to your own email address."}
    with patch("app.services.email_service.httpx.Client", return_value=make_client_cm(post_resp=err_403)):
        ok, code, _rec, msg = email_service.send_test_email("Skillora Admin")
    assert ok is False
    assert code == 403
    assert msg == email_service.SANDBOX_RESTRICTION_MESSAGE

    err_422_sandbox = MagicMock(status_code=422, text="testing only")
    err_422_sandbox.json.return_value = {"message": "You can only send testing emails to your own email address."}
    with patch("app.services.email_service.httpx.Client", return_value=make_client_cm(post_resp=err_422_sandbox)):
        ok, code, msg = email_service._send_via_resend("other@example.com", "Test", "<p>Hi</p>", "Hi")
    assert ok is False
    assert code == 403
    assert msg == email_service.SANDBOX_RESTRICTION_MESSAGE

    err_401 = MagicMock(status_code=401, text="invalid key")
    err_401.json.return_value = {"message": "API key is invalid"}
    with patch("app.services.email_service.httpx.Client", return_value=make_client_cm(post_resp=err_401)):
        ok, code, _rec, msg = email_service.send_test_email("Skillora Admin")
    assert ok is False
    assert code == 401
    assert msg == email_service.RESEND_AUTH_ERROR_MESSAGE

    with patch(
        "app.services.email_service.httpx.Client",
        return_value=make_client_cm(post_exc=httpx.TimeoutException("timeout")),
    ):
        ok, code, _rec, msg = email_service.send_test_email("Skillora Admin")
    assert ok is False
    assert code is None
    assert msg == email_service.RESEND_TEST_GENERIC_ERROR_MESSAGE

    # 4. verify_email_provider_connection covers verified domain, sandbox, restricted key, invalid key
    dom_ok = MagicMock(status_code=200)
    dom_ok.json.return_value = {"data": [{"name": "skillora.example", "status": "verified"}]}
    with patch("app.services.email_service.httpx.Client", return_value=make_client_cm(get_resp=dom_ok)):
        res = email_service.verify_email_provider_connection()
    assert res["ok"] is True
    assert "1 verified domain" in res["message"]

    dom_empty = MagicMock(status_code=200)
    dom_empty.json.return_value = {"data": []}
    with patch("app.services.email_service.httpx.Client", return_value=make_client_cm(get_resp=dom_empty)):
        res = email_service.verify_email_provider_connection()
    assert res["ok"] is True
    assert "onboarding@resend.dev" in res["message"]
    assert "prudhvimareedu89@gmail.com" in res["message"]

    dom_restricted = MagicMock(status_code=401, text="restricted")
    dom_restricted.json.return_value = {"name": "restricted_api_key", "message": "This API key is restricted to only send emails"}
    with patch("app.services.email_service.httpx.Client", return_value=make_client_cm(get_resp=dom_restricted)):
        res = email_service.verify_email_provider_connection()
    assert res["ok"] is True
    assert "sending-only" in res["message"].lower()

    dom_bad = MagicMock(status_code=401, text="invalid")
    dom_bad.json.return_value = {"name": "validation_error", "message": "API key is invalid"}
    with patch("app.services.email_service.httpx.Client", return_value=make_client_cm(get_resp=dom_bad)):
        res = email_service.verify_email_provider_connection()
    assert res["ok"] is False
    assert res["message"] == email_service.RESEND_AUTH_ERROR_MESSAGE


def test_forgot_password_honest_errors_and_no_secret_logging(client, monkeypatch, caplog):
    from unittest.mock import MagicMock
    import logging
    from app.core.config import settings
    from app.models.entities import PasswordResetToken
    from app.services import email_service

    _register_and_login(client, email="honestreset@test.com")

    # 1. Unconfigured Resend API returns 503 and creates NO token rows
    with patch("app.api.auth.is_email_configured", return_value=False):
        r_exist = client.post("/api/auth/forgot-password", json={"email": "honestreset@test.com"})
        r_miss = client.post("/api/auth/forgot-password", json={"email": "nobody@test.com"})
    assert r_exist.status_code == 503
    assert r_miss.status_code == 503
    db = TestingSessionLocal()
    assert db.query(PasswordResetToken).count() == 0
    db.close()

    # 2. HTTP 403 sandbox restriction returns 503 with exact message & deletes undelivered token
    with (
        patch("app.api.auth.is_email_configured", return_value=True),
        patch("app.api.auth.is_resend_sandbox_mode", return_value=True),
        patch(
            "app.api.auth.send_password_reset_email_with_result",
            return_value=(False, 403, email_service.SANDBOX_RESTRICTION_MESSAGE),
        ),
    ):
        r_403 = client.post("/api/auth/forgot-password", json={"email": "honestreset@test.com"})
    assert r_403.status_code == 503
    assert r_403.json()["detail"] == email_service.SANDBOX_RESTRICTION_MESSAGE
    assert "token" not in r_403.text.lower()
    db = TestingSessionLocal()
    assert db.query(PasswordResetToken).count() == 0
    db.close()

    # 3. Other delivery failures return 502 and delete undelivered token
    with (
        patch("app.api.auth.is_email_configured", return_value=True),
        patch("app.api.auth.is_resend_sandbox_mode", return_value=False),
        patch("app.api.auth.send_password_reset_email_with_result", return_value=(False, 500, "API error")),
    ):
        r_fail = client.post("/api/auth/forgot-password", json={"email": "honestreset@test.com"})
    assert r_fail.status_code == 502
    db = TestingSessionLocal()
    assert db.query(PasswordResetToken).count() == 0
    db.close()

    # 4. Logs never contain raw reset token, full reset link, API key, or unmasked email
    fake_api_key = "re_super_secret_do_not_log_999"
    fake_token = "tok_super_secret_reset_value_xyz"
    fake_link = f"https://skillora.example.com/reset-password?token={fake_token}"
    monkeypatch.setattr(settings, "RESEND_API_KEY", fake_api_key)
    ok_resp = MagicMock(status_code=201)
    ok_resp.json.return_value = {"id": "msg_safe"}
    inst = MagicMock()
    inst.post.return_value = ok_resp
    cm = MagicMock()
    cm.__enter__.return_value = inst
    cm.__exit__.return_value = False

    with caplog.at_level(logging.INFO):
        with patch("app.services.email_service.httpx.Client", return_value=cm):
            sent = email_service.send_password_reset_email("honestreset@test.com", "Safe User", fake_link)
    assert sent is True
    combined_logs = "\n".join(rec.getMessage() for rec in caplog.records)
    assert fake_token not in combined_logs
    assert fake_link not in combined_logs
    assert fake_api_key not in combined_logs
    assert "honestreset@test.com" not in combined_logs


def test_admin_email_diagnostics_and_send_reset(client, monkeypatch):
    from app.core.config import settings
    from app.models.entities import PasswordResetToken
    from app.services.email_service import (
        RESEND_AUTH_ERROR_MESSAGE,
        RESEND_TEST_SUCCESS_MESSAGE,
        SANDBOX_RESTRICTION_MESSAGE,
    )

    _headers, reg = _register_and_login(client, email="admreset@test.com")
    user_id = reg["user"]["id"]
    admin_headers = _login_admin(client)

    monkeypatch.setattr(settings, "RESEND_API_KEY", "re_diag_test_000")
    monkeypatch.setattr(settings, "RESEND_FROM_EMAIL", "onboarding@resend.dev")
    monkeypatch.setattr(settings, "RESEND_TEST_EMAIL", "prudhvimareedu89@gmail.com")

    # 1. System health exposes Resend HTTPS sandbox metadata with NO SMTP fields
    health = client.get("/api/admin/settings/system-health", headers=admin_headers)
    assert health.status_code == 200
    body = health.json()
    assert body["email_configured"] is True
    assert body["email_provider"] == "resend"
    assert body["email_transport"] == "HTTPS (port 443)"
    assert body["email_sender"] == "onboarding@resend.dev"
    assert body["email_sandbox_mode"] is True
    assert body["email_sandbox_recipient"] == "prudhvimareedu89@gmail.com"
    assert body["resend_configured"] is True
    assert "smtp_configured" not in body
    assert "smtp_sender_email" not in body

    # 2. SMTP test endpoint is completely removed
    ts = client.post("/api/admin/settings/test-smtp", headers=admin_headers)
    assert ts.status_code in (404, 405)

    # 3. test-email delegates to Resend HTTPS check
    with patch("app.api.admin.verify_email_provider_connection", return_value={"ok": True, "provider": "resend", "message": "Verified"}):
        te = client.post("/api/admin/settings/test-email", headers=admin_headers)
    assert te.status_code == 200
    assert te.json()["ok"] is True
    assert te.json()["provider"] == "resend"

    # 4. send-test-email targets prudhvimareedu89@gmail.com and reports exact messages
    with patch(
        "app.api.admin.send_test_email",
        return_value=(True, 200, "prudhvimareedu89@gmail.com", RESEND_TEST_SUCCESS_MESSAGE),
    ):
        ste_ok = client.post("/api/admin/settings/send-test-email", headers=admin_headers)
    assert ste_ok.status_code == 200
    assert ste_ok.json()["ok"] is True
    assert ste_ok.json()["recipient"] == "prudhvimareedu89@gmail.com"
    assert ste_ok.json()["message"] == RESEND_TEST_SUCCESS_MESSAGE

    with patch(
        "app.api.admin.send_test_email",
        return_value=(False, 403, "prudhvimareedu89@gmail.com", SANDBOX_RESTRICTION_MESSAGE),
    ):
        ste_403 = client.post("/api/admin/settings/send-test-email", headers=admin_headers)
    assert ste_403.status_code == 200
    assert ste_403.json()["ok"] is False
    assert ste_403.json()["status_code"] == 403
    assert ste_403.json()["message"] == SANDBOX_RESTRICTION_MESSAGE

    with patch(
        "app.api.admin.send_test_email",
        return_value=(False, 401, "prudhvimareedu89@gmail.com", RESEND_AUTH_ERROR_MESSAGE),
    ):
        ste_401 = client.post("/api/admin/settings/send-test-email", headers=admin_headers)
    assert ste_401.status_code == 200
    assert ste_401.json()["ok"] is False
    assert ste_401.json()["message"] == RESEND_AUTH_ERROR_MESSAGE

    # 5. admin send-reset: 503 unconfigured, 503 sandbox 403 + token cleanup, 502 error + cleanup, 200 success
    with patch("app.api.admin.is_email_configured", return_value=False):
        r503 = client.post(f"/api/admin/users/{user_id}/send-reset", headers=admin_headers)
    assert r503.status_code == 503

    with (
        patch("app.api.admin.is_email_configured", return_value=True),
        patch("app.api.admin.send_password_reset_email_with_result", return_value=(False, 403, SANDBOX_RESTRICTION_MESSAGE)),
    ):
        r403 = client.post(f"/api/admin/users/{user_id}/send-reset", headers=admin_headers)
    assert r403.status_code == 503
    assert r403.json()["detail"] == SANDBOX_RESTRICTION_MESSAGE
    db = TestingSessionLocal()
    assert db.query(PasswordResetToken).filter(PasswordResetToken.user_id == user_id).count() == 0
    db.close()

    with (
        patch("app.api.admin.is_email_configured", return_value=True),
        patch("app.api.admin.send_password_reset_email_with_result", return_value=(False, 500, "Resend error")),
    ):
        r502 = client.post(f"/api/admin/users/{user_id}/send-reset", headers=admin_headers)
    assert r502.status_code == 502
    db = TestingSessionLocal()
    assert db.query(PasswordResetToken).filter(PasswordResetToken.user_id == user_id).count() == 0
    db.close()

    with (
        patch("app.api.admin.is_email_configured", return_value=True),
        patch("app.api.admin.send_password_reset_email_with_result", return_value=(True, 200, "ok")),
    ):
        r200 = client.post(f"/api/admin/users/{user_id}/send-reset", headers=admin_headers)
    assert r200.status_code == 200
    assert r200.json()["email_sent"] is True
    assert r200.json()["provider"] == "resend"

