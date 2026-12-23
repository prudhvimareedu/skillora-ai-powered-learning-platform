"""Create a single new Skillora administrator account in the configured DATABASE_URL.

Usage (from backend/ directory, e.g., in Render Shell):
    python scripts/create_admin.py --email admin@yourdomain.com --name "Skillora Admin"

Generates a cryptographically strong random temporary password, stores only its
bcrypt hash (using Skillora's existing hash_password helper), verifies login via
verify_password(), and prints the temporary credentials ONCE to stdout.
Never overwrites existing users or stores plaintext passwords anywhere.
"""

import argparse
import secrets
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
from app.core.security import hash_password, verify_password
from app.models.entities import Role, User, UserProfile, UserSettings


def main() -> int:
    parser = argparse.ArgumentParser(description="Create a new Skillora administrator account.")
    parser.add_argument("--email", required=True, help="Unique administrator email address.")
    parser.add_argument("--name", default="Skillora Administrator", help="Display name for the admin.")
    args = parser.parse_args()

    email = args.email.strip().lower()
    if "@" not in email or "." not in email.split("@")[-1]:
        print("ERROR: Please supply a valid email address.", file=sys.stderr)
        return 1

    db_url = settings.normalized_database_url
    engine_kind = "postgresql" if db_url.startswith("postgresql") else "sqlite"
    if engine_kind != "postgresql":
        print("WARNING: DATABASE_URL is NOT PostgreSQL (currently sqlite). Verify you are targeting production before proceeding!")

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        admin_role = db.query(Role).filter(Role.name == "admin").first()
        if not admin_role:
            admin_role = Role(name="admin", description="Authorized Skillora platform administrator")
            db.add(admin_role)
            db.flush()

        existing = db.query(User).filter(User.email == email).first()
        if existing:
            print(f"ERROR: An account with email '{email}' already exists (id={existing.id}, role_id={existing.role_id}). Refusing to overwrite.", file=sys.stderr)
            return 2

        temp_password = secrets.token_urlsafe(18)  # ~24 chars, high entropy, bcrypt-safe (<72 bytes)
        admin_user = User(
            public_id=f"ADM-{secrets.token_hex(4).upper()}",
            full_name=args.name.strip() or "Skillora Administrator",
            email=email,
            password_hash=hash_password(temp_password),
            role_id=admin_role.id,
            status="active",
            is_deleted=False,
        )
        db.add(admin_user)
        db.flush()
        db.add(UserProfile(user_id=admin_user.id, onboarding_completed=True, job_title="Platform Administrator"))
        db.add(UserSettings(user_id=admin_user.id, theme="light", language="en"))
        db.commit()
        db.refresh(admin_user)

        if not verify_password(temp_password, admin_user.password_hash or ""):
            print("ERROR: Password hash verification failed immediately after insert!", file=sys.stderr)
            return 3

        print("=== SKILLORA ADMIN ACCOUNT CREATED & VERIFIED ===")
        print(f"Database Engine : {engine_kind}")
        print(f"User ID         : {admin_user.id} ({admin_user.public_id})")
        print(f"Role            : admin")
        print(f"Login Email     : {email}")
        print(f"Temp Password   : {temp_password}")
        print("Login URL       : /login?role=admin")
        print("IMPORTANT: Save this password securely, log in, and change it in Admin Settings.")
        return 0
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
