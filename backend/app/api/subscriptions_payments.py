import json
import secrets
import time
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.security import utc_now
from app.models.entities import (
    PaymentReceipt,
    SubscriptionHistory,
    SubscriptionPlan,
    Transaction,
    User,
    UserNotification,
)
from app.services.email_service import send_subscription_notification
from app.services.subscription_service import (
    activate_plan_for_user,
    get_usage_counts,
    is_paid_subscription_active,
    sync_user_subscription,
)

subscriptions_router = APIRouter(prefix="/api/subscriptions", tags=["Subscriptions"])
payments_router = APIRouter(prefix="/api/payments", tags=["Payments (Simulated)"])


class InitiatePaymentRequest(BaseModel):
    plan_code: str = Field(..., min_length=2, max_length=50)
    payment_method: str = Field(..., pattern="^(upi|card|net_banking)$")
    idempotency_key: Optional[str] = Field(None, max_length=128)


class CompletePaymentRequest(BaseModel):
    transaction_uid: str = Field(..., min_length=6, max_length=64)
    outcome: str = Field("success", pattern="^(success|failed|cancelled)$")
    failure_reason: Optional[str] = Field(None, max_length=255)


def _serialize_plan(p: SubscriptionPlan) -> dict:
    try:
        features = json.loads(p.features_json or "[]")
    except Exception:
        features = []
    return {
        "id": p.id,
        "code": p.code,
        "name": p.name,
        "description": p.description,
        "price_inr": p.price_inr,
        "duration_days": p.duration_days,
        "chat_daily_limit": p.chat_daily_limit,
        "resume_monthly_limit": p.resume_monthly_limit,
        "summarizer_daily_limit": p.summarizer_daily_limit,
        "interview_daily_limit": p.interview_daily_limit,
        "features": features,
        "is_recommended": p.is_recommended,
        "is_active": p.is_active,
        "sort_order": p.sort_order,
    }


_PUBLIC_PLANS_CACHE = {"value": None, "expires_at": 0.0}


def invalidate_public_plans_cache() -> None:
    _PUBLIC_PLANS_CACHE["value"] = None
    _PUBLIC_PLANS_CACHE["expires_at"] = 0.0


@subscriptions_router.get("/plans")
def list_public_plans(db: Session = Depends(get_db)):
    now = time.monotonic()
    if _PUBLIC_PLANS_CACHE["value"] is not None and now < _PUBLIC_PLANS_CACHE["expires_at"]:
        return _PUBLIC_PLANS_CACHE["value"]
    plans = (
        db.query(SubscriptionPlan)
        .filter(SubscriptionPlan.is_active.is_(True))
        .order_by(SubscriptionPlan.sort_order.asc(), SubscriptionPlan.price_inr.asc())
        .all()
    )
    data = {"plans": [_serialize_plan(p) for p in plans]}
    _PUBLIC_PLANS_CACHE["value"] = data
    _PUBLIC_PLANS_CACHE["expires_at"] = now + 30.0
    return data


@subscriptions_router.get("/current")
def get_current_subscription(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    sub = sync_user_subscription(db, user.id)
    usage = get_usage_counts(db, user.id)
    return {
        "plan_code": sub.plan_code_snapshot,
        "plan_name": sub.plan_name_snapshot,
        "price_inr": sub.price_inr_snapshot,
        "status": sub.status,
        "is_paid_active": is_paid_subscription_active(sub),
        "is_manual_assignment": sub.is_manual_assignment,
        "starts_at": sub.starts_at.isoformat() if sub.starts_at else None,
        "expires_at": sub.expires_at.isoformat() if sub.expires_at else None,
        "limits": {
            "chat_daily": sub.chat_daily_limit_snapshot,
            "resume_monthly": sub.resume_monthly_limit_snapshot,
            "summarizer_daily": sub.summarizer_daily_limit_snapshot,
            "interview_daily": sub.interview_daily_limit_snapshot,
        },
        "usage": usage,
    }


@subscriptions_router.get("/usage")
def get_my_usage(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return get_usage_counts(db, user.id)


@subscriptions_router.get("/history")
def get_my_subscription_history(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    items = (
        db.query(SubscriptionHistory)
        .filter(SubscriptionHistory.user_id == user.id)
        .order_by(SubscriptionHistory.created_at.desc())
        .all()
    )
    return {
        "items": [
            {
                "id": h.id,
                "plan_code": h.plan_code,
                "plan_name": h.plan_name,
                "price_inr": h.price_inr,
                "event_type": h.event_type,
                "starts_at": h.starts_at.isoformat() if h.starts_at else None,
                "expires_at": h.expires_at.isoformat() if h.expires_at else None,
                "notes": h.notes,
                "created_at": h.created_at.isoformat(),
            }
            for h in items
        ]
    }


@payments_router.post("/initiate")
def initiate_simulated_payment(
    payload: InitiatePaymentRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sub = sync_user_subscription(db, user.id)
    if is_paid_subscription_active(sub):
        raise HTTPException(
            status_code=409,
            detail="Your current subscription is active. You can explore other plans after your current subscription expires.",
        )

    plan = (
        db.query(SubscriptionPlan)
        .filter(SubscriptionPlan.code == payload.plan_code.strip().lower(), SubscriptionPlan.is_active.is_(True))
        .first()
    )
    if not plan:
        raise HTTPException(status_code=404, detail="Selected subscription plan was not found.")
    if plan.code == "free" or plan.price_inr <= 0:
        raise HTTPException(status_code=400, detail="The Free plan does not require payment.")

    idem_key = payload.idempotency_key or f"idem_{secrets.token_hex(12)}"
    existing = db.query(Transaction).filter(Transaction.idempotency_key == idem_key, Transaction.user_id == user.id).first()
    if existing:
        return {
            "transaction_uid": existing.transaction_uid,
            "plan_code": existing.plan_code_snapshot,
            "plan_name": existing.plan_name_snapshot,
            "amount_inr": existing.amount_inr,
            "payment_method": existing.payment_method,
            "status": existing.status,
            "is_simulated": True,
        }

    tx_uid = f"SKL-{utc_now().strftime('%Y%m%d')}-{secrets.token_hex(4).upper()}"
    tx = Transaction(
        transaction_uid=tx_uid,
        idempotency_key=idem_key,
        user_id=user.id,
        plan_id=plan.id,
        plan_code_snapshot=plan.code,
        plan_name_snapshot=plan.name,
        amount_inr=plan.price_inr,
        currency="INR",
        payment_method=payload.payment_method,
        status="pending",
        is_simulated=True,
    )
    db.add(tx)
    db.commit()
    db.refresh(tx)

    return {
        "transaction_uid": tx.transaction_uid,
        "plan_code": plan.code,
        "plan_name": plan.name,
        "amount_inr": tx.amount_inr,
        "duration_days": plan.duration_days,
        "payment_method": tx.payment_method,
        "status": tx.status,
        "is_simulated": True,
        "user_name": user.full_name,
        "user_email": user.email,
    }


@payments_router.post("/complete")
def complete_simulated_payment(
    payload: CompletePaymentRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tx = (
        db.query(Transaction)
        .filter(Transaction.transaction_uid == payload.transaction_uid, Transaction.user_id == user.id)
        .first()
    )
    if not tx:
        raise HTTPException(status_code=404, detail="Transaction not found.")

    if tx.status != "pending":
        raise HTTPException(
            status_code=409,
            detail=f"This transaction has already been processed with status '{tx.status}'.",
        )

    now = utc_now()
    if payload.outcome in ("failed", "cancelled"):
        tx.status = payload.outcome
        tx.failure_reason = payload.failure_reason or (
            "Payment was cancelled by the user." if payload.outcome == "cancelled" else "Simulated payment declined."
        )
        tx.completed_at = now
        db.commit()
        return {
            "transaction_uid": tx.transaction_uid,
            "status": tx.status,
            "failure_reason": tx.failure_reason,
            "is_simulated": True,
            "message": "Simulated payment was not completed. No plan was activated.",
        }

    # Prevent activating a second paid plan while one is already active
    current_sub = sync_user_subscription(db, user.id)
    if is_paid_subscription_active(current_sub):
        tx.status = "cancelled"
        tx.failure_reason = "Another paid subscription is already active."
        tx.completed_at = now
        db.commit()
        raise HTTPException(
            status_code=409,
            detail="Your current subscription is active. You can explore other plans after your current subscription expires.",
        )

    plan = db.query(SubscriptionPlan).filter(SubscriptionPlan.id == tx.plan_id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="Associated plan no longer exists.")

    tx.status = "success"
    tx.completed_at = now

    sub = activate_plan_for_user(
        db=db,
        user=user,
        plan=plan,
        event_type="purchased",
        is_manual=False,
        notes=f"Simulated {tx.payment_method.upper()} payment ({tx.transaction_uid})",
    )

    receipt_number = f"INV-{now.strftime('%Y%m')}-{secrets.token_hex(3).upper()}"
    receipt_data = {
        "receipt_number": receipt_number,
        "transaction_uid": tx.transaction_uid,
        "is_simulated": True,
        "note": "SIMULATED PAYMENT RECEIPT - NO REAL MONEY WAS CHARGED",
        "issued_at": now.isoformat(),
        "customer_name": user.full_name,
        "customer_email": user.email,
        "plan_name": plan.name,
        "plan_code": plan.code,
        "amount_inr": tx.amount_inr,
        "currency": tx.currency,
        "payment_method": tx.payment_method,
        "status": "success",
        "activated_at": sub.starts_at.isoformat(),
        "expires_at": sub.expires_at.isoformat() if sub.expires_at else None,
        "limits": {
            "chat_daily": sub.chat_daily_limit_snapshot,
            "resume_monthly": sub.resume_monthly_limit_snapshot,
            "summarizer_daily": sub.summarizer_daily_limit_snapshot,
            "interview_daily": sub.interview_daily_limit_snapshot,
        },
    }
    receipt = PaymentReceipt(
        receipt_number=receipt_number,
        transaction_id=tx.id,
        user_id=user.id,
        issued_at=now,
        receipt_data_json=json.dumps(receipt_data),
    )
    db.add(receipt)
    db.add(
        UserNotification(
            user_id=user.id,
            category="subscription",
            title=f"{plan.name} Plan Activated",
            message=f"Your simulated payment ({tx.transaction_uid}) succeeded. Valid until {sub.expires_at.strftime('%Y-%m-%d %H:%M UTC')}.",
        )
    )
    db.commit()

    send_subscription_notification(
        user.email,
        user.full_name,
        plan.name,
        sub.expires_at.strftime("%Y-%m-%d %H:%M UTC") if sub.expires_at else "N/A",
    )

    return {
        "transaction_uid": tx.transaction_uid,
        "receipt_number": receipt_number,
        "status": "success",
        "is_simulated": True,
        "plan_name": plan.name,
        "amount_inr": tx.amount_inr,
        "payment_method": tx.payment_method,
        "activated_at": sub.starts_at.isoformat(),
        "expires_at": sub.expires_at.isoformat() if sub.expires_at else None,
        "receipt": receipt_data,
    }


@payments_router.get("/history")
def get_payment_history(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    sub = sync_user_subscription(db, user.id)
    txs = (
        db.query(Transaction)
        .filter(Transaction.user_id == user.id)
        .order_by(Transaction.created_at.desc())
        .all()
    )
    # Batch-load receipts in 1 query instead of N+1 per transaction
    receipt_map = {}
    if txs:
        tx_ids = [t.id for t in txs]
        for r in db.query(PaymentReceipt).filter(PaymentReceipt.transaction_id.in_(tx_ids)).all():
            receipt_map[r.transaction_id] = r.receipt_number

    items = [
        {
            "id": t.id,
            "transaction_uid": t.transaction_uid,
            "invoice_number": receipt_map.get(t.id),
            "plan_name": t.plan_name_snapshot,
            "plan_code": t.plan_code_snapshot,
            "amount_inr": t.amount_inr,
            "currency": t.currency,
            "payment_method": t.payment_method,
            "status": t.status,
            "is_simulated": t.is_simulated,
            "failure_reason": t.failure_reason,
            "created_at": t.created_at.isoformat(),
            "completed_at": t.completed_at.isoformat() if t.completed_at else None,
        }
        for t in txs
    ]
    last_successful = next((x for x in items if x["status"] == "success"), None)
    return {
        "current_subscription": {
            "plan_name": sub.plan_name_snapshot,
            "plan_code": sub.plan_code_snapshot,
            "price_inr": sub.price_inr_snapshot,
            "status": sub.status,
            "starts_at": sub.starts_at.isoformat() if sub.starts_at else None,
            "expires_at": sub.expires_at.isoformat() if sub.expires_at else None,
        },
        "last_payment": last_successful,
        "transactions": items,
    }


@payments_router.get("/receipts/{transaction_uid}")
def get_receipt(transaction_uid: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    tx = (
        db.query(Transaction)
        .filter(Transaction.transaction_uid == transaction_uid, Transaction.user_id == user.id)
        .first()
    )
    if not tx:
        raise HTTPException(status_code=404, detail="Transaction not found.")
    receipt = db.query(PaymentReceipt).filter(PaymentReceipt.transaction_id == tx.id).first()
    if not receipt:
        raise HTTPException(status_code=404, detail="No receipt exists for this transaction.")
    return json.loads(receipt.receipt_data_json)


@payments_router.get("/receipts/{transaction_uid}/download")
def download_receipt_text(transaction_uid: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    data = get_receipt(transaction_uid, user, db)
    content = (
        "============================================\n"
        "          SKILLORA PAYMENT RECEIPT          \n"
        "           Learn. Improve. Achieve.         \n"
        "============================================\n"
        f"NOTICE: {data['note']}\n\n"
        f"Invoice Number : {data['receipt_number']}\n"
        f"Transaction ID : {data['transaction_uid']}\n"
        f"Status         : {data['status'].upper()}\n"
        f"Issued At      : {data['issued_at']}\n\n"
        f"Customer Name  : {data['customer_name']}\n"
        f"Customer Email : {data['customer_email']}\n\n"
        f"Plan           : {data['plan_name']}\n"
        f"Amount Paid    : INR {data['amount_inr']:.2f}\n"
        f"Payment Method : {data['payment_method'].upper()}\n"
        f"Activated At   : {data['activated_at']}\n"
        f"Expires At     : {data['expires_at']}\n"
        "============================================\n"
    )
    return Response(
        content=content,
        media_type="text/plain; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{data["receipt_number"]}.txt"'},
    )
