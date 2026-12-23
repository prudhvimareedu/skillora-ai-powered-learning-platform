import json
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.security import utc_now
from app.models.entities import (
    InterviewQA,
    InterviewReport,
    InterviewSession,
    ResumeAnalysis,
    TextSummaryRecord,
    UploadedFile,
    User,
)
from app.services.file_service import (
    ATTACHMENT_EXTENSIONS,
    RESUME_EXTENSIONS,
    delete_stored_file,
    extract_text_from_bytes,
    read_stored_file_bytes,
    save_uploaded_file,
)
from app.services.gemini_service import (
    GeminiServiceError,
    analyze_resume as gemini_analyze_resume,
    build_part_for_attachment,
    evaluate_interview_answer,
    generate_interview_question,
    generate_interview_report,
    summarize_text as gemini_summarize_text,
)
from app.services.subscription_service import enforce_ai_quota, record_ai_usage

resume_router = APIRouter(prefix="/api/ai/resume", tags=["AI Resume Analyzer"])
summarizer_router = APIRouter(prefix="/api/ai/summarizer", tags=["AI Text Summarizer"])
interview_router = APIRouter(prefix="/api/ai/interview", tags=["AI Interview Preparation"])


# ---------------------------------------------------------------------------
# TOOL 2: AI RESUME ANALYZER
# ---------------------------------------------------------------------------
@resume_router.post("/analyze")
async def analyze_resume_endpoint(
    file: UploadFile = File(...),
    job_description: str = Form(""),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sub, _used, _limit = enforce_ai_quota(db, user.id, "resume")
    uploaded, content = await save_uploaded_file(
        db=db,
        user_id=user.id,
        upload=file,
        purpose="resume",
        allowed_extensions=RESUME_EXTENSIONS,
    )
    try:
        resume_text = extract_text_from_bytes(content, uploaded.original_filename)
    except HTTPException:
        delete_stored_file(uploaded)
        raise
    if len(resume_text.strip()) < 40:
        delete_stored_file(uploaded)
        raise HTTPException(
            status_code=400,
            detail="Could not extract sufficient readable text from this resume. Please upload a text-based PDF or DOCX.",
        )

    detail_level = "advanced" if sub.plan_code_snapshot == "premium" else ("detailed" if sub.plan_code_snapshot == "pro" else "standard")
    try:
        report, tokens = await gemini_analyze_resume(resume_text, job_description, detail_level=detail_level)
    except GeminiServiceError as exc:
        record_ai_usage(db, user.id, "resume", sub.plan_code_snapshot, status="failed", tokens_used=0)
        raise HTTPException(status_code=exc.status_code, detail=exc.message)

    overall_score = max(0, min(100, int(report.get("overall_score") or 0)))
    ats_score = max(0, min(100, int(report.get("ats_score") or (report.get("ats_analysis") or {}).get("compatibility_score") or 0)))

    rec = ResumeAnalysis(
        user_id=user.id,
        file_id=uploaded.id,
        filename=uploaded.original_filename,
        file_size_bytes=uploaded.size_bytes,
        mime_type=uploaded.mime_type,
        job_description=job_description.strip() or None,
        overall_score=overall_score,
        ats_score=ats_score,
        report_json=json.dumps(report),
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    record_ai_usage(db, user.id, "resume", sub.plan_code_snapshot, status="success", tokens_used=tokens)

    return {
        "id": rec.id,
        "filename": rec.filename,
        "file_size_bytes": rec.file_size_bytes,
        "overall_score": rec.overall_score,
        "ats_score": rec.ats_score,
        "job_description": rec.job_description,
        "report": report,
        "created_at": rec.created_at.isoformat(),
    }


@resume_router.get("/history")
def list_resume_history(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    items = (
        db.query(ResumeAnalysis)
        .filter(ResumeAnalysis.user_id == user.id)
        .order_by(ResumeAnalysis.created_at.desc())
        .all()
    )
    return {
        "items": [
            {
                "id": r.id,
                "filename": r.filename,
                "file_size_bytes": r.file_size_bytes,
                "overall_score": r.overall_score,
                "ats_score": r.ats_score,
                "created_at": r.created_at.isoformat(),
            }
            for r in items
        ]
    }


@resume_router.get("/{analysis_id}")
def get_resume_analysis(analysis_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rec = (
        db.query(ResumeAnalysis)
        .filter(ResumeAnalysis.id == analysis_id, ResumeAnalysis.user_id == user.id)
        .first()
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Resume analysis not found.")
    return {
        "id": rec.id,
        "filename": rec.filename,
        "file_size_bytes": rec.file_size_bytes,
        "overall_score": rec.overall_score,
        "ats_score": rec.ats_score,
        "job_description": rec.job_description,
        "report": json.loads(rec.report_json),
        "created_at": rec.created_at.isoformat(),
    }


@resume_router.delete("/{analysis_id}")
def delete_resume_analysis(analysis_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rec = (
        db.query(ResumeAnalysis)
        .filter(ResumeAnalysis.id == analysis_id, ResumeAnalysis.user_id == user.id)
        .first()
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Resume analysis not found.")
    db.delete(rec)
    db.commit()
    return {"message": "Resume analysis deleted."}


# ---------------------------------------------------------------------------
# TOOL 3: AI TEXT SUMMARIZER
# ---------------------------------------------------------------------------
class SummarizeRequest(BaseModel):
    text: str = Field(..., min_length=20, max_length=60000)


@summarizer_router.post("/summarize")
async def summarize_endpoint(
    payload: SummarizeRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    raw_text = payload.text.strip()
    if len(raw_text) < 20:
        raise HTTPException(status_code=400, detail="Please enter at least 20 characters of text to summarize.")

    sub, _used, _limit = enforce_ai_quota(db, user.id, "summarizer")
    try:
        summary, tokens = await gemini_summarize_text(raw_text)
    except GeminiServiceError as exc:
        record_ai_usage(db, user.id, "summarizer", sub.plan_code_snapshot, status="failed", tokens_used=0)
        raise HTTPException(status_code=exc.status_code, detail=exc.message)

    in_words = len(raw_text.split())
    sum_words = len(summary.split())
    rec = TextSummaryRecord(
        user_id=user.id,
        input_preview=raw_text[:260] + ("..." if len(raw_text) > 260 else ""),
        input_word_count=in_words,
        input_char_count=len(raw_text),
        summary_text=summary,
        summary_word_count=sum_words,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    record_ai_usage(db, user.id, "summarizer", sub.plan_code_snapshot, status="success", tokens_used=tokens)

    return {
        "id": rec.id,
        "summary": summary,
        "input_word_count": in_words,
        "input_char_count": len(raw_text),
        "summary_word_count": sum_words,
        "created_at": rec.created_at.isoformat(),
    }


@summarizer_router.get("/history")
def list_summary_history(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    items = (
        db.query(TextSummaryRecord)
        .filter(TextSummaryRecord.user_id == user.id)
        .order_by(TextSummaryRecord.created_at.desc())
        .limit(30)
        .all()
    )
    return {
        "items": [
            {
                "id": r.id,
                "input_preview": r.input_preview,
                "input_word_count": r.input_word_count,
                "summary_text": r.summary_text,
                "summary_word_count": r.summary_word_count,
                "created_at": r.created_at.isoformat(),
            }
            for r in items
        ]
    }


@summarizer_router.delete("/{summary_id}")
def delete_summary(summary_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rec = (
        db.query(TextSummaryRecord)
        .filter(TextSummaryRecord.id == summary_id, TextSummaryRecord.user_id == user.id)
        .first()
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Summary record not found.")
    db.delete(rec)
    db.commit()
    return {"message": "Summary deleted."}


# ---------------------------------------------------------------------------
# TOOL 4: AI INTERVIEW PREPARATION
# ---------------------------------------------------------------------------
@interview_router.post("/sessions", status_code=201)
async def start_interview_session(
    job_role: str = Form(...),
    difficulty: str = Form("Medium"),
    total_questions: int = Form(5),
    attachment: Optional[UploadFile] = File(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    role_clean = job_role.strip()
    if len(role_clean) < 2:
        raise HTTPException(status_code=400, detail="Please specify a job role.")
    if difficulty not in ("Easy", "Medium", "Hard"):
        raise HTTPException(status_code=400, detail="Difficulty must be Easy, Medium, or Hard.")
    total_q = max(3, min(10, int(total_questions)))

    sub, _used, _limit = enforce_ai_quota(db, user.id, "interview")

    uploaded_rec = None
    context_text = ""
    attachment_part = None
    if attachment and attachment.filename:
        uploaded_rec, content = await save_uploaded_file(
            db=db,
            user_id=user.id,
            upload=attachment,
            purpose="interview",
            allowed_extensions=ATTACHMENT_EXTENSIONS,
        )
        if uploaded_rec.mime_type.startswith("image/"):
            attachment_part = build_part_for_attachment(content, uploaded_rec.mime_type, uploaded_rec.original_filename)
        else:
            context_text = extract_text_from_bytes(content, uploaded_rec.original_filename)

    try:
        q_text, tokens = await generate_interview_question(
            job_role=role_clean,
            difficulty=difficulty,
            question_index=0,
            total_questions=total_q,
            previous_questions=[],
            context_text=context_text,
            attachment_part=attachment_part,
        )
    except GeminiServiceError as exc:
        record_ai_usage(db, user.id, "interview", sub.plan_code_snapshot, status="failed", tokens_used=0)
        raise HTTPException(status_code=exc.status_code, detail=exc.message)

    session_rec = InterviewSession(
        user_id=user.id,
        job_role=role_clean,
        difficulty=difficulty,
        total_questions=total_q,
        current_question_index=0,
        status="in_progress",
        context_file_id=uploaded_rec.id if uploaded_rec else None,
        context_attachment_name=uploaded_rec.original_filename if uploaded_rec else None,
    )
    db.add(session_rec)
    db.flush()

    first_q = InterviewQA(
        session_id=session_rec.id,
        user_id=user.id,
        question_index=0,
        question_text=q_text,
    )
    db.add(first_q)
    db.commit()
    db.refresh(session_rec)
    db.refresh(first_q)

    # Interview quota counts ONCE per created session, never per question
    record_ai_usage(db, user.id, "interview", sub.plan_code_snapshot, status="success", tokens_used=tokens)

    return _serialize_interview_session(db, session_rec)


@interview_router.get("/sessions")
def list_interview_sessions(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    items = (
        db.query(InterviewSession)
        .filter(InterviewSession.user_id == user.id)
        .order_by(InterviewSession.created_at.desc())
        .all()
    )
    # Batch-load report scores in 1 query instead of N+1 per session
    score_map = {}
    if items:
        s_ids = [s.id for s in items]
        for rep in db.query(InterviewReport.session_id, InterviewReport.overall_score).filter(InterviewReport.session_id.in_(s_ids)).all():
            score_map[rep[0]] = rep[1]

    out = [
        {
            "id": s.id,
            "job_role": s.job_role,
            "difficulty": s.difficulty,
            "total_questions": s.total_questions,
            "current_question_index": s.current_question_index,
            "status": s.status,
            "overall_score": score_map.get(s.id),
            "context_attachment_name": s.context_attachment_name,
            "created_at": s.created_at.isoformat(),
            "completed_at": s.completed_at.isoformat() if s.completed_at else None,
        }
        for s in items
    ]
    return {"sessions": out}


def _serialize_interview_session(db: Session, s: InterviewSession) -> dict:
    qas = (
        db.query(InterviewQA)
        .filter(InterviewQA.session_id == s.id)
        .order_by(InterviewQA.question_index.asc())
        .all()
    )
    rep = db.query(InterviewReport).filter(InterviewReport.session_id == s.id).first()
    return {
        "id": s.id,
        "job_role": s.job_role,
        "difficulty": s.difficulty,
        "total_questions": s.total_questions,
        "current_question_index": s.current_question_index,
        "status": s.status,
        "context_attachment_name": s.context_attachment_name,
        "created_at": s.created_at.isoformat(),
        "completed_at": s.completed_at.isoformat() if s.completed_at else None,
        "questions": [
            {
                "id": q.id,
                "question_index": q.question_index,
                "question_text": q.question_text,
                "user_answer": q.user_answer,
                "attachment_name": q.attachment_name,
                "score": q.score,
                "feedback": json.loads(q.feedback_json) if q.feedback_json else None,
                "answered_at": q.answered_at.isoformat() if q.answered_at else None,
            }
            for q in qas
        ],
        "report": json.loads(rep.report_json) if rep else None,
    }


@interview_router.get("/sessions/{session_id}")
def get_interview_session(session_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    s = (
        db.query(InterviewSession)
        .filter(InterviewSession.id == session_id, InterviewSession.user_id == user.id)
        .first()
    )
    if not s:
        raise HTTPException(status_code=404, detail="Interview session not found.")
    return _serialize_interview_session(db, s)


@interview_router.post("/sessions/{session_id}/answer")
async def submit_interview_answer(
    session_id: int,
    answer: str = Form(...),
    attachment: Optional[UploadFile] = File(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    s = (
        db.query(InterviewSession)
        .filter(InterviewSession.id == session_id, InterviewSession.user_id == user.id)
        .first()
    )
    if not s:
        raise HTTPException(status_code=404, detail="Interview session not found.")
    if s.status == "completed":
        raise HTTPException(status_code=400, detail="This interview session is already completed.")

    answer_clean = (answer or "").strip()
    if len(answer_clean) < 2 and not attachment:
        raise HTTPException(status_code=400, detail="Please enter an answer or attach a supporting file.")

    current_q = (
        db.query(InterviewQA)
        .filter(InterviewQA.session_id == s.id, InterviewQA.user_answer.is_(None))
        .order_by(InterviewQA.question_index.asc())
        .first()
    )
    if not current_q:
        raise HTTPException(status_code=400, detail="No unanswered question remaining. Please complete the interview.")

    uploaded_rec = None
    attachment_part = None
    if attachment and attachment.filename:
        uploaded_rec, content = await save_uploaded_file(
            db=db,
            user_id=user.id,
            upload=attachment,
            purpose="interview",
            allowed_extensions=ATTACHMENT_EXTENSIONS,
        )
        extracted = extract_text_from_bytes(content, uploaded_rec.original_filename) if not uploaded_rec.mime_type.startswith("image/") else ""
        attachment_part = build_part_for_attachment(content, uploaded_rec.mime_type, uploaded_rec.original_filename, extracted)

    try:
        feedback, _tokens = await evaluate_interview_answer(
            job_role=s.job_role,
            difficulty=s.difficulty,
            question=current_q.question_text,
            answer=answer_clean or f"(See attached file: {uploaded_rec.original_filename})",
            attachment_part=attachment_part,
        )
    except GeminiServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)

    current_q.user_answer = answer_clean or f"[Attachment: {uploaded_rec.original_filename}]"
    current_q.attachment_file_id = uploaded_rec.id if uploaded_rec else None
    current_q.attachment_name = uploaded_rec.original_filename if uploaded_rec else None
    current_q.score = max(0, min(10, int(feedback.get("score") or 0)))
    current_q.feedback_json = json.dumps(feedback)
    current_q.answered_at = utc_now()

    next_question_error = None
    next_index = current_q.question_index + 1
    if next_index < s.total_questions:
        prev_questions = [
            q.question_text
            for q in db.query(InterviewQA).filter(InterviewQA.session_id == s.id).order_by(InterviewQA.question_index.asc()).all()
        ]
        context_text = ""
        if s.context_file_id:
            cf = db.query(UploadedFile).filter(UploadedFile.id == s.context_file_id).first()
            if cf and not cf.mime_type.startswith("image/"):
                try:
                    context_text = extract_text_from_bytes(read_stored_file_bytes(cf), cf.original_filename)
                except Exception:
                    context_text = ""
        try:
            next_q_text, _ = await generate_interview_question(
                job_role=s.job_role,
                difficulty=s.difficulty,
                question_index=next_index,
                total_questions=s.total_questions,
                previous_questions=prev_questions,
                context_text=context_text,
            )
            db.add(
                InterviewQA(
                    session_id=s.id,
                    user_id=user.id,
                    question_index=next_index,
                    question_text=next_q_text,
                )
            )
            s.current_question_index = next_index
        except GeminiServiceError as exc:
            # Evaluation already succeeded; surface error cleanly so user can finish or generate report
            next_question_error = f"Your answer was saved and evaluated, but generating the next question failed: {exc.message}"

    db.commit()
    result = _serialize_interview_session(db, s)
    if next_question_error:
        result["next_question_error"] = next_question_error
    return result


@interview_router.post("/sessions/{session_id}/complete")
async def complete_interview_session(
    session_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    s = (
        db.query(InterviewSession)
        .filter(InterviewSession.id == session_id, InterviewSession.user_id == user.id)
        .first()
    )
    if not s:
        raise HTTPException(status_code=404, detail="Interview session not found.")

    existing_report = db.query(InterviewReport).filter(InterviewReport.session_id == s.id).first()
    if existing_report:
        return _serialize_interview_session(db, s)

    qas = (
        db.query(InterviewQA)
        .filter(InterviewQA.session_id == s.id, InterviewQA.user_answer.is_not(None))
        .order_by(InterviewQA.question_index.asc())
        .all()
    )
    if not qas:
        raise HTTPException(status_code=400, detail="Please answer at least one question before generating a report.")

    qa_payload = [
        {
            "question_number": q.question_index + 1,
            "question": q.question_text,
            "answer": q.user_answer,
            "score_out_of_10": q.score,
            "evaluation": json.loads(q.feedback_json) if q.feedback_json else {},
        }
        for q in qas
    ]

    try:
        report_data, _tokens = await generate_interview_report(s.job_role, s.difficulty, qa_payload)
    except GeminiServiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)

    overall = max(0, min(100, int(report_data.get("overall_score") or 0)))
    rep = InterviewReport(
        session_id=s.id,
        user_id=user.id,
        overall_score=overall,
        report_json=json.dumps(report_data),
    )
    db.add(rep)
    s.status = "completed"
    s.completed_at = utc_now()
    db.commit()
    return _serialize_interview_session(db, s)


@interview_router.get("/sessions/{session_id}/report")
def get_interview_report(session_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    s = (
        db.query(InterviewSession)
        .filter(InterviewSession.id == session_id, InterviewSession.user_id == user.id)
        .first()
    )
    if not s:
        raise HTTPException(status_code=404, detail="Interview session not found.")
    rep = db.query(InterviewReport).filter(InterviewReport.session_id == s.id).first()
    if not rep:
        raise HTTPException(status_code=404, detail="Final report has not been generated yet.")
    return {
        "session_id": s.id,
        "job_role": s.job_role,
        "difficulty": s.difficulty,
        "overall_score": rep.overall_score,
        "report": json.loads(rep.report_json),
        "created_at": rep.created_at.isoformat(),
    }
