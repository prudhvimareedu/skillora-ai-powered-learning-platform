import json
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import SessionLocal, get_db
from app.core.security import utc_now
from app.models.entities import ChatConversation, ChatMessage, UploadedFile, User
from app.services.file_service import (
    ATTACHMENT_EXTENSIONS,
    extract_text_from_bytes,
    read_stored_file_bytes,
    save_uploaded_file,
)
from app.services.gemini_service import (
    GeminiServiceError,
    build_part_for_attachment,
    stream_content,
)
from app.services.subscription_service import enforce_ai_quota, record_ai_usage

router = APIRouter(prefix="/api/ai/chat", tags=["AI Chat Assistant"])

SYSTEM_PROMPT = (
    "You are Skillora AI Chat Assistant, a knowledgeable, encouraging, and precise learning & career tutor. "
    "Help students, developers, and job seekers understand concepts clearly, write better code and prose, "
    "and prepare effectively for their careers. Use clean markdown formatting when helpful."
)


class CreateConversationRequest(BaseModel):
    title: str = Field("New Conversation", min_length=1, max_length=200)


class RenameConversationRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)


@router.get("/conversations")
def list_conversations(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    items = (
        db.query(ChatConversation)
        .filter(ChatConversation.user_id == user.id)
        .order_by(ChatConversation.updated_at.desc())
        .all()
    )
    return {
        "conversations": [
            {
                "id": c.id,
                "title": c.title,
                "created_at": c.created_at.isoformat(),
                "updated_at": c.updated_at.isoformat(),
            }
            for c in items
        ]
    }


@router.post("/conversations", status_code=201)
def create_conversation(
    payload: CreateConversationRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = ChatConversation(user_id=user.id, title=payload.title.strip() or "New Conversation")
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return {
        "id": conv.id,
        "title": conv.title,
        "created_at": conv.created_at.isoformat(),
        "updated_at": conv.updated_at.isoformat(),
        "messages": [],
    }


@router.get("/conversations/{conversation_id}")
def get_conversation(
    conversation_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = (
        db.query(ChatConversation)
        .filter(ChatConversation.id == conversation_id, ChatConversation.user_id == user.id)
        .first()
    )
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    msgs = (
        db.query(ChatMessage)
        .filter(ChatMessage.conversation_id == conv.id, ChatMessage.user_id == user.id)
        .order_by(ChatMessage.id.asc())
        .all()
    )
    return {
        "id": conv.id,
        "title": conv.title,
        "created_at": conv.created_at.isoformat(),
        "updated_at": conv.updated_at.isoformat(),
        "messages": [
            {
                "id": m.id,
                "role": m.role,
                "content": m.content,
                "attachment_file_id": m.attachment_file_id,
                "attachment_name": m.attachment_name,
                "attachment_mime": m.attachment_mime,
                "created_at": m.created_at.isoformat(),
            }
            for m in msgs
        ],
    }


@router.patch("/conversations/{conversation_id}")
def rename_conversation(
    conversation_id: int,
    payload: RenameConversationRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = (
        db.query(ChatConversation)
        .filter(ChatConversation.id == conversation_id, ChatConversation.user_id == user.id)
        .first()
    )
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    conv.title = payload.title.strip()
    conv.updated_at = utc_now()
    db.commit()
    return {"id": conv.id, "title": conv.title}


@router.delete("/conversations/{conversation_id}")
def delete_conversation(
    conversation_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = (
        db.query(ChatConversation)
        .filter(ChatConversation.id == conversation_id, ChatConversation.user_id == user.id)
        .first()
    )
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found.")
    db.delete(conv)
    db.commit()
    return {"message": "Conversation deleted."}


def _build_gemini_history(db: Session, conversation_id: int) -> List[dict]:
    msgs = (
        db.query(ChatMessage)
        .filter(ChatMessage.conversation_id == conversation_id)
        .order_by(ChatMessage.id.asc())
        .all()
    )
    # Keep last 20 turns for context efficiency
    recent = msgs[-20:]
    contents = []
    for m in recent:
        role = "user" if m.role == "user" else "model"
        parts = [{"text": m.content}]
        if m.attachment_file_id:
            uf = db.query(UploadedFile).filter(UploadedFile.id == m.attachment_file_id).first()
            if uf:
                try:
                    raw = read_stored_file_bytes(uf)
                    extracted = extract_text_from_bytes(raw, uf.original_filename) if uf.mime_type.endswith(("wordprocessingml.document", "plain", "markdown")) else ""
                    parts.append(build_part_for_attachment(raw, uf.mime_type, uf.original_filename, extracted))
                except Exception:
                    pass
        contents.append({"role": role, "parts": parts})
    return contents


def _sse_event(data: dict) -> str:
    return f"data: {json.dumps(data, ensure_ascii=False)}\n\n"


@router.post("/conversations/{conversation_id}/messages")
async def send_chat_message(
    conversation_id: int,
    message: str = Form(...),
    attachment: Optional[UploadFile] = File(None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    prompt_text = (message or "").strip()
    if not prompt_text and not attachment:
        raise HTTPException(status_code=400, detail="Please enter a message or attach a file.")

    conv = (
        db.query(ChatConversation)
        .filter(ChatConversation.id == conversation_id, ChatConversation.user_id == user.id)
        .first()
    )
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found.")

    sub, _used, _limit = enforce_ai_quota(db, user.id, "chat")
    plan_code = sub.plan_code_snapshot

    uploaded_rec = None
    if attachment and attachment.filename:
        uploaded_rec, _ = await save_uploaded_file(
            db=db,
            user_id=user.id,
            upload=attachment,
            purpose="chat",
            allowed_extensions=ATTACHMENT_EXTENSIONS,
        )

    user_msg = ChatMessage(
        conversation_id=conv.id,
        user_id=user.id,
        role="user",
        content=prompt_text or f"Please analyze the attached file: {uploaded_rec.original_filename}",
        attachment_file_id=uploaded_rec.id if uploaded_rec else None,
        attachment_name=uploaded_rec.original_filename if uploaded_rec else None,
        attachment_mime=uploaded_rec.mime_type if uploaded_rec else None,
    )
    db.add(user_msg)
    if conv.title == "New Conversation" and prompt_text:
        conv.title = (prompt_text[:52] + "...") if len(prompt_text) > 55 else prompt_text
    conv.updated_at = utc_now()
    db.commit()
    db.refresh(user_msg)

    contents = _build_gemini_history(db, conv.id)
    conv_id_val = conv.id
    user_id_val = user.id
    user_msg_id = user_msg.id
    conv_title = conv.title

    async def event_stream():
        stream_db = SessionLocal()
        full_reply = []
        total_tokens = 0
        try:
            yield _sse_event({"type": "meta", "user_message_id": user_msg_id, "conversation_title": conv_title})
            async for chunk_text, tokens in stream_content(contents=contents, system_instruction=SYSTEM_PROMPT):
                if tokens:
                    total_tokens = tokens
                if chunk_text:
                    full_reply.append(chunk_text)
                    yield _sse_event({"type": "delta", "text": chunk_text})

            final_text = "".join(full_reply).strip()
            if not final_text:
                raise GeminiServiceError("AI returned an empty response.", 502)

            assistant_msg = ChatMessage(
                conversation_id=conv_id_val,
                user_id=user_id_val,
                role="assistant",
                content=final_text,
            )
            stream_db.add(assistant_msg)
            c_obj = stream_db.query(ChatConversation).filter(ChatConversation.id == conv_id_val).first()
            if c_obj:
                c_obj.updated_at = utc_now()
            stream_db.commit()
            stream_db.refresh(assistant_msg)

            record_ai_usage(stream_db, user_id_val, "chat", plan_code, status="success", tokens_used=total_tokens)
            yield _sse_event({"type": "done", "assistant_message_id": assistant_msg.id, "content": final_text})
        except GeminiServiceError as exc:
            stream_db.rollback()
            # Never charge quota on provider failure
            record_ai_usage(stream_db, user_id_val, "chat", plan_code, status="failed", tokens_used=0)
            yield _sse_event({"type": "error", "message": exc.message, "status_code": exc.status_code})
        except Exception as exc:
            stream_db.rollback()
            record_ai_usage(stream_db, user_id_val, "chat", plan_code, status="failed", tokens_used=0)
            yield _sse_event({"type": "error", "message": f"Unexpected error: {exc}", "status_code": 500})
        finally:
            stream_db.close()

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/conversations/{conversation_id}/regenerate")
async def regenerate_last_response(
    conversation_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = (
        db.query(ChatConversation)
        .filter(ChatConversation.id == conversation_id, ChatConversation.user_id == user.id)
        .first()
    )
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found.")

    sub, _used, _limit = enforce_ai_quota(db, user.id, "chat")
    plan_code = sub.plan_code_snapshot

    last_msg = (
        db.query(ChatMessage)
        .filter(ChatMessage.conversation_id == conv.id)
        .order_by(ChatMessage.id.desc())
        .first()
    )
    if last_msg and last_msg.role == "assistant":
        db.delete(last_msg)
        db.commit()

    contents = _build_gemini_history(db, conv.id)
    if not contents:
        raise HTTPException(status_code=400, detail="No user message available to regenerate a response for.")

    conv_id_val = conv.id
    user_id_val = user.id

    async def event_stream():
        stream_db = SessionLocal()
        full_reply = []
        total_tokens = 0
        try:
            async for chunk_text, tokens in stream_content(contents=contents, system_instruction=SYSTEM_PROMPT):
                if tokens:
                    total_tokens = tokens
                if chunk_text:
                    full_reply.append(chunk_text)
                    yield _sse_event({"type": "delta", "text": chunk_text})

            final_text = "".join(full_reply).strip()
            if not final_text:
                raise GeminiServiceError("AI returned an empty response.", 502)

            assistant_msg = ChatMessage(
                conversation_id=conv_id_val,
                user_id=user_id_val,
                role="assistant",
                content=final_text,
            )
            stream_db.add(assistant_msg)
            c_obj = stream_db.query(ChatConversation).filter(ChatConversation.id == conv_id_val).first()
            if c_obj:
                c_obj.updated_at = utc_now()
            stream_db.commit()
            stream_db.refresh(assistant_msg)
            record_ai_usage(stream_db, user_id_val, "chat", plan_code, status="success", tokens_used=total_tokens)
            yield _sse_event({"type": "done", "assistant_message_id": assistant_msg.id, "content": final_text})
        except GeminiServiceError as exc:
            stream_db.rollback()
            record_ai_usage(stream_db, user_id_val, "chat", plan_code, status="failed", tokens_used=0)
            yield _sse_event({"type": "error", "message": exc.message, "status_code": exc.status_code})
        except Exception as exc:
            stream_db.rollback()
            record_ai_usage(stream_db, user_id_val, "chat", plan_code, status="failed", tokens_used=0)
            yield _sse_event({"type": "error", "message": f"Unexpected error: {exc}", "status_code": 500})
        finally:
            stream_db.close()

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
