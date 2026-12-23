import asyncio
import base64
import json
import logging
import re
from typing import AsyncGenerator, Dict, List, Optional, Tuple

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"
TRANSIENT_STATUS_CODES = {500, 502, 503, 504}


def _candidate_models() -> List[str]:
    primary = settings.GEMINI_MODEL.strip() or "gemini-3.5-flash-lite"
    fallbacks = [m.strip() for m in settings.GEMINI_FALLBACK_MODELS.split(",") if m.strip()]
    ordered = [primary]
    for m in fallbacks:
        if m not in ordered:
            ordered.append(m)
    return ordered


class GeminiServiceError(Exception):
    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def is_gemini_configured() -> bool:
    return bool(settings.GEMINI_API_KEY and settings.GEMINI_API_KEY.strip())


def _require_key() -> str:
    if not is_gemini_configured():
        raise GeminiServiceError(
            "Gemini API key is not configured on the server. Set GEMINI_API_KEY in server environment variables (Render dashboard or backend/.env).",
            status_code=503,
        )
    return settings.GEMINI_API_KEY.strip()


def _extract_text_from_response(data: dict) -> str:
    candidates = data.get("candidates") or []
    if not candidates:
        block_reason = (data.get("promptFeedback") or {}).get("blockReason")
        if block_reason:
            raise GeminiServiceError(f"AI request was blocked by safety filters ({block_reason}).", 422)
        raise GeminiServiceError("AI provider returned an empty response.", 502)
    parts = (candidates[0].get("content") or {}).get("parts") or []
    texts = [p.get("text", "") for p in parts if isinstance(p, dict) and p.get("text")]
    return "".join(texts).strip()


def _extract_tokens(data: dict) -> int:
    usage = data.get("usageMetadata") or {}
    return int(usage.get("totalTokenCount") or 0)


def _extract_json_block(raw: str) -> dict:
    cleaned = raw.strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned)
    if fence:
        cleaned = fence.group(1).strip()
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start != -1 and end != -1 and end > start:
            return json.loads(cleaned[start : end + 1])
        raise GeminiServiceError("AI returned malformed structured JSON output. Please retry.", 502)


def build_part_for_attachment(content_bytes: bytes, mime_type: str, filename: str, extracted_text: Optional[str] = None) -> dict:
    if mime_type.startswith("image/") or mime_type == "application/pdf":
        return {
            "inlineData": {
                "mimeType": mime_type,
                "data": base64.b64encode(content_bytes).decode("ascii"),
            }
        }
    text_content = extracted_text or ""
    if not text_content:
        try:
            text_content = content_bytes.decode("utf-8", errors="ignore")
        except Exception:
            text_content = ""
    return {
        "text": f"[Attached file: {filename}]\n{text_content[:25000]}"
    }


async def generate_content(
    contents: List[dict],
    system_instruction: Optional[str] = None,
    temperature: float = 0.6,
    max_output_tokens: int = 2048,
    response_mime_type: Optional[str] = None,
) -> Tuple[str, int]:
    api_key = _require_key()
    payload: Dict = {
        "contents": contents,
        "generationConfig": {
            "temperature": temperature,
            "maxOutputTokens": max_output_tokens,
        },
    }
    if response_mime_type:
        payload["generationConfig"]["responseMimeType"] = response_mime_type
    if system_instruction:
        payload["systemInstruction"] = {"parts": [{"text": system_instruction}]}

    last_error: Optional[GeminiServiceError] = None
    models = _candidate_models()

    async with httpx.AsyncClient(timeout=90.0) as client:
        for model_idx, model in enumerate(models):
            url = f"{GEMINI_API_BASE}/{model}:generateContent"
            attempts = 2 if model_idx == 0 else 1
            for attempt in range(attempts):
                try:
                    resp = await client.post(url, params={"key": api_key}, json=payload)
                except httpx.TimeoutException as exc:
                    last_error = GeminiServiceError("Gemini API timed out. Please try again.", 504)
                    if attempt + 1 < attempts:
                        await asyncio.sleep(0.8)
                        continue
                    break
                except httpx.RequestError as exc:
                    logger.error("Gemini network error on %s: %s", model, exc)
                    last_error = GeminiServiceError("Unable to reach the Gemini API service.", 502)
                    break

                if resp.status_code == 200:
                    data = resp.json()
                    return _extract_text_from_response(data), _extract_tokens(data)

                logger.warning("Gemini API %s on %s (attempt %d): %s", resp.status_code, model, attempt + 1, resp.text[:300])
                if resp.status_code in (401, 403):
                    raise GeminiServiceError("Gemini API authentication failed. Verify GEMINI_API_KEY.", 502)
                if resp.status_code == 429:
                    last_error = GeminiServiceError("AI provider rate limit reached. Please retry shortly.", 429)
                    break
                if resp.status_code in TRANSIENT_STATUS_CODES:
                    last_error = GeminiServiceError(
                        "Google Gemini is temporarily experiencing high demand (HTTP 503). Please try again in a few seconds.",
                        503,
                    )
                    if attempt + 1 < attempts:
                        await asyncio.sleep(0.8 * (attempt + 1))
                        continue
                    break
                if resp.status_code == 404:
                    last_error = GeminiServiceError(f"Gemini model '{model}' is unavailable.", 502)
                    break
                raise GeminiServiceError(f"Gemini API request failed (HTTP {resp.status_code}).", 502)

    raise last_error or GeminiServiceError("Gemini API is temporarily unavailable. Please retry.", 503)


async def stream_content(
    contents: List[dict],
    system_instruction: Optional[str] = None,
    temperature: float = 0.7,
    max_output_tokens: int = 2048,
) -> AsyncGenerator[Tuple[str, int], None]:
    """Yields (text_chunk, tokens_so_far) from Gemini's streamGenerateContent SSE endpoint.
    Automatically retries transient 503/500/502/504 errors before yielding any output.
    """
    api_key = _require_key()
    payload: Dict = {
        "contents": contents,
        "generationConfig": {
            "temperature": temperature,
            "maxOutputTokens": max_output_tokens,
        },
    }
    if system_instruction:
        payload["systemInstruction"] = {"parts": [{"text": system_instruction}]}

    last_error: Optional[GeminiServiceError] = None
    models = _candidate_models()

    async with httpx.AsyncClient(timeout=120.0) as client:
        for model_idx, model in enumerate(models):
            url = f"{GEMINI_API_BASE}/{model}:streamGenerateContent"
            attempts = 2 if model_idx == 0 else 1
            for attempt in range(attempts):
                yielded_any = False
                try:
                    async with client.stream(
                        "POST",
                        url,
                        params={"key": api_key, "alt": "sse"},
                        json=payload,
                    ) as resp:
                        if resp.status_code != 200:
                            body = await resp.aread()
                            logger.warning("Gemini stream %s on %s (attempt %d): %s", resp.status_code, model, attempt + 1, body[:300])
                            if resp.status_code in (401, 403):
                                raise GeminiServiceError("Gemini API authentication failed. Verify GEMINI_API_KEY.", 502)
                            if resp.status_code == 429:
                                last_error = GeminiServiceError("AI provider rate limit reached. Please retry shortly.", 429)
                                break
                            if resp.status_code in TRANSIENT_STATUS_CODES:
                                last_error = GeminiServiceError(
                                    "Google Gemini is temporarily experiencing high demand (HTTP 503). Please try again in a few seconds.",
                                    503,
                                )
                                if attempt + 1 < attempts:
                                    await asyncio.sleep(0.8 * (attempt + 1))
                                    continue
                                break
                            if resp.status_code == 404:
                                last_error = GeminiServiceError(f"Gemini model '{model}' is unavailable.", 502)
                                break
                            raise GeminiServiceError(f"Gemini streaming failed (HTTP {resp.status_code}).", 502)

                        async for line in resp.aiter_lines():
                            if not line or not line.startswith("data:"):
                                continue
                            data_str = line[5:].strip()
                            if not data_str or data_str == "[DONE]":
                                continue
                            try:
                                chunk = json.loads(data_str)
                            except json.JSONDecodeError:
                                continue
                            candidates = chunk.get("candidates") or []
                            text_piece = ""
                            if candidates:
                                parts = (candidates[0].get("content") or {}).get("parts") or []
                                text_piece = "".join(p.get("text", "") for p in parts if isinstance(p, dict))
                            tokens = _extract_tokens(chunk)
                            if text_piece or tokens:
                                yielded_any = True
                                yield text_piece, tokens
                        return
                except GeminiServiceError:
                    raise
                except httpx.TimeoutException:
                    if yielded_any:
                        raise GeminiServiceError("Gemini streaming response timed out.", 504)
                    last_error = GeminiServiceError("Gemini streaming response timed out.", 504)
                    if attempt + 1 < attempts:
                        await asyncio.sleep(0.8)
                        continue
                    break
                except httpx.RequestError as exc:
                    if yielded_any:
                        raise GeminiServiceError("Connection to Gemini API was interrupted.", 502) from exc
                    logger.error("Gemini stream network error on %s: %s", model, exc)
                    last_error = GeminiServiceError("Unable to reach the Gemini API service.", 502)
                    break

    raise last_error or GeminiServiceError("Google Gemini is temporarily unavailable. Please retry.", 503)


async def analyze_resume(resume_text: str, job_description: str = "", detail_level: str = "standard") -> Tuple[dict, int]:
    jd_section = f"\nTARGET JOB DESCRIPTION:\n{job_description[:8000]}\n" if job_description.strip() else "\nNo specific job description was provided.\n"
    prompt = f"""Analyze the following resume carefully and return ONLY valid JSON matching this exact schema:
{{
  "overall_score": <integer 0-100>,
  "ats_score": <integer 0-100>,
  "summary": "<2-3 sentence honest overview; never guarantee employment or ATS selection>",
  "feedback": {{
    "strengths": ["..."],
    "weaknesses": ["..."],
    "missing_information": ["..."],
    "grammar_mistakes": ["..."],
    "formatting_suggestions": ["..."],
    "recommendations": ["..."]
  }},
  "improvements": {{
    "sentence_rewrites": [{{"original": "...", "improved": "...", "reason": "..."}}],
    "suggested_summary": "...",
    "experience_tips": ["..."],
    "project_tips": ["..."],
    "recommended_skills": ["..."]
  }},
  "ats_analysis": {{
    "compatibility_score": <integer 0-100>,
    "keywords_found": ["..."],
    "missing_keywords": ["..."],
    "formatting_compatibility": "...",
    "recommendations": ["..."]
  }},
  "disclaimer": "This AI-generated score is advisory feedback only and does not guarantee employment or ATS selection."
}}

Detail level requested: {detail_level}.
{jd_section}
RESUME TEXT:
{resume_text[:30000]}
"""
    raw, tokens = await generate_content(
        contents=[{"role": "user", "parts": [{"text": prompt}]}],
        system_instruction="You are an expert technical recruiter, career coach, and ATS reviewer. Base every observation strictly on the provided resume text. Return strict JSON only.",
        temperature=0.3,
        max_output_tokens=3072,
        response_mime_type="application/json",
    )
    return _extract_json_block(raw), tokens


async def summarize_text(text: str) -> Tuple[str, int]:
    prompt = f"""Summarize the following text clearly and concisely.
Rules:
- Preserve all key facts, numbers, and conclusions.
- Do NOT introduce any facts, claims, or assumptions that are not present in the original text.
- Organize with a brief headline sentence followed by concise bullet points when appropriate.

ORIGINAL TEXT:
{text[:50000]}
"""
    return await generate_content(
        contents=[{"role": "user", "parts": [{"text": prompt}]}],
        system_instruction="You are a precise summarization assistant. Never hallucinate information outside the source text.",
        temperature=0.2,
        max_output_tokens=1536,
    )


async def generate_interview_question(
    job_role: str,
    difficulty: str,
    question_index: int,
    total_questions: int,
    previous_questions: List[str],
    context_text: str = "",
    attachment_part: Optional[dict] = None,
) -> Tuple[str, int]:
    prev = "\n".join(f"- {q}" for q in previous_questions) or "None yet."
    ctx = f"\nCandidate context:\n{context_text[:8000]}\n" if context_text else ""
    prompt = (
        f"You are conducting a realistic {difficulty} mock interview for the role: {job_role}.\n"
        f"Generate question #{question_index + 1} of {total_questions}.\n"
        f"Already asked questions (do not repeat):\n{prev}\n{ctx}\n"
        "Return ONLY the single interview question text (clear, specific, natural tone). Do not include the answer or commentary."
    )
    parts: List[dict] = [{"text": prompt}]
    if attachment_part:
        parts.append(attachment_part)
    return await generate_content(
        contents=[{"role": "user", "parts": parts}],
        system_instruction="You are a senior hiring manager conducting a structured technical and behavioral interview.",
        temperature=0.7,
        max_output_tokens=400,
    )


async def evaluate_interview_answer(
    job_role: str,
    difficulty: str,
    question: str,
    answer: str,
    attachment_part: Optional[dict] = None,
) -> Tuple[dict, int]:
    prompt = f"""Evaluate the candidate's answer for a {difficulty} {job_role} interview.
Question: {question}
Candidate Answer: {answer}

Return ONLY valid JSON with this exact schema:
{{
  "score": <integer 0-10>,
  "summary": "<concise evaluation>",
  "strengths": ["..."],
  "weaknesses": ["..."],
  "improvement_suggestions": ["..."],
  "ideal_answer_outline": "<brief guide of what a strong answer includes>"
}}
"""
    parts: List[dict] = [{"text": prompt}]
    if attachment_part:
        parts.append(attachment_part)
    raw, tokens = await generate_content(
        contents=[{"role": "user", "parts": parts}],
        system_instruction="You are a fair, constructive technical interviewer. Return strict JSON only.",
        temperature=0.3,
        max_output_tokens=1024,
        response_mime_type="application/json",
    )
    return _extract_json_block(raw), tokens


async def generate_interview_report(job_role: str, difficulty: str, qa_records: List[dict]) -> Tuple[dict, int]:
    transcript = json.dumps(qa_records, ensure_ascii=False)[:25000]
    prompt = f"""Generate a comprehensive final interview report for a {difficulty} {job_role} mock interview.
Here is the full Q&A transcript with per-question scores and evaluations:
{transcript}

Return ONLY valid JSON matching this schema:
{{
  "overall_score": <integer 0-100>,
  "verdict": "<e.g., Strong Foundation / Ready for Practice Rounds / Needs Focused Study>",
  "strengths": ["..."],
  "weaknesses": ["..."],
  "technical_evaluation": "<paragraph>",
  "communication_feedback": "<paragraph>",
  "improvement_suggestions": ["..."],
  "recommended_topics": ["..."],
  "individual_summary": [{{"question_index": 1, "score": <0-10>, "note": "..."}}]
}}
"""
    raw, tokens = await generate_content(
        contents=[{"role": "user", "parts": [{"text": prompt}]}],
        system_instruction="You are a senior career mentor producing an honest, actionable interview assessment. Return strict JSON only.",
        temperature=0.3,
        max_output_tokens=2048,
        response_mime_type="application/json",
    )
    return _extract_json_block(raw), tokens
