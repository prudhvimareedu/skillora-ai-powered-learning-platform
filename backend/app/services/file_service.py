import io
import os
import secrets
from pathlib import Path
from typing import Set, Tuple

from docx import Document
from fastapi import HTTPException, UploadFile
from pypdf import PdfReader
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.entities import UploadedFile

RESUME_EXTENSIONS: Set[str] = {".pdf", ".docx"}
ATTACHMENT_EXTENSIONS: Set[str] = {".pdf", ".docx", ".txt", ".md", ".png", ".jpg", ".jpeg", ".webp"}

MIME_BY_EXT = {
    ".pdf": "application/pdf",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".txt": "text/plain",
    ".md": "text/markdown",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
}


def _upload_root() -> Path:
    root = Path(settings.UPLOAD_DIR).resolve()
    root.mkdir(parents=True, exist_ok=True)
    return root


def _sanitize_filename(name: str) -> str:
    base = os.path.basename(name or "file")
    return "".join(ch for ch in base if ch.isalnum() or ch in ("-", "_", ".", " ")).strip()[:180] or "upload"


async def save_uploaded_file(
    db: Session,
    user_id: int,
    upload: UploadFile,
    purpose: str,
    allowed_extensions: Set[str] = ATTACHMENT_EXTENSIONS,
) -> Tuple[UploadedFile, bytes]:
    filename = _sanitize_filename(upload.filename or "file")
    ext = Path(filename).suffix.lower()
    if ext not in allowed_extensions:
        allowed_str = ", ".join(sorted(allowed_extensions))
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format '{ext or 'unknown'}'. Allowed formats: {allowed_str}.",
        )

    content = await upload.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(content) > settings.max_upload_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds the maximum allowed size of {settings.MAX_UPLOAD_SIZE_MB} MB.",
        )

    # Light magic-byte validation for key binary formats
    if ext == ".pdf" and not content.startswith(b"%PDF"):
        raise HTTPException(status_code=400, detail="Invalid PDF file content.")
    if ext == ".png" and not content.startswith(b"\x89PNG"):
        raise HTTPException(status_code=400, detail="Invalid PNG image file.")
    if ext in (".jpg", ".jpeg") and not content.startswith(b"\xff\xd8\xff"):
        raise HTTPException(status_code=400, detail="Invalid JPEG image file.")

    file_uid = f"f_{secrets.token_hex(12)}"
    stored_filename = f"{file_uid}{ext}"
    dest = _upload_root() / stored_filename
    dest.write_bytes(content)

    mime_type = MIME_BY_EXT.get(ext, upload.content_type or "application/octet-stream")
    record = UploadedFile(
        file_uid=file_uid,
        user_id=user_id,
        original_filename=filename,
        stored_filename=stored_filename,
        mime_type=mime_type,
        size_bytes=len(content),
        purpose=purpose,
    )
    db.add(record)
    db.flush()
    return record, content


def read_stored_file_bytes(record: UploadedFile) -> bytes:
    root = _upload_root()
    path = (root / os.path.basename(record.stored_filename)).resolve()
    try:
        path.relative_to(root)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid file path.") from exc
    if not path.exists():
        raise HTTPException(status_code=404, detail="Stored file not found.")
    return path.read_bytes()


def delete_stored_file(record: UploadedFile) -> None:
    try:
        root = _upload_root()
        path = (root / os.path.basename(record.stored_filename)).resolve()
        path.relative_to(root)
        if path.exists():
            path.unlink()
    except Exception:
        pass


def extract_text_from_bytes(content: bytes, filename: str) -> str:
    ext = Path(filename).suffix.lower()
    if ext == ".pdf":
        try:
            reader = PdfReader(io.BytesIO(content))
            pages = [page.extract_text() or "" for page in reader.pages]
            return "\n".join(pages).strip()
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Could not extract text from PDF: {exc}") from exc

    if ext == ".docx":
        try:
            doc = Document(io.BytesIO(content))
            lines = [p.text for p in doc.paragraphs if p.text.strip()]
            for table in doc.tables:
                for row in table.rows:
                    row_txt = " | ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
                    if row_txt:
                        lines.append(row_txt)
            return "\n".join(lines).strip()
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Could not extract text from DOCX: {exc}") from exc

    if ext in (".txt", ".md"):
        return content.decode("utf-8", errors="ignore").strip()

    return ""
