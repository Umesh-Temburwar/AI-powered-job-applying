import csv
import io
import math
import uuid
from datetime import datetime, timezone
from typing import List, Optional, Tuple, Dict, Any

from core.config import get_settings
from core.supabase import get_supabase_client, get_user_supabase_client
from schemas.application import (
    ApplicationCreateRequest,
    ApplicationResponse,
    ApplicationListResponse,
    PlatformBreakdownItem,
    ActivityItemResponse,
)

# In-memory store fallback for test mode when Supabase client is not connected
_MEMORY_APPLICATIONS: Dict[str, List[Dict[str, Any]]] = {}

PLATFORM_COLORS: Dict[str, str] = {
    "Naukri": "bg-emerald-500",
    "Internshala": "bg-sky-500",
    "Indeed": "bg-purple-500",
    "LinkedIn": "bg-amber-500",
    "Glassdoor": "bg-teal-500",
}


def _map_row_to_application(row: dict) -> ApplicationResponse:
    return ApplicationResponse(
        id=str(row["id"]),
        user_id=str(row["user_id"]),
        task_id=str(row["task_id"]) if row.get("task_id") else None,
        job_title=row.get("job_title", ""),
        company=row.get("company", ""),
        job_url=row.get("job_url", ""),
        platform=row.get("platform", "Unknown"),
        status=row.get("status", "applied"),
        location=row.get("location"),
        salary=row.get("salary"),
        notes=row.get("notes"),
        applied_at=row.get("applied_at") or row.get("created_at"),
        created_at=row.get("created_at", datetime.now(timezone.utc).isoformat()),
        updated_at=row.get("updated_at", datetime.now(timezone.utc).isoformat()),
    )


class ApplicationService:
    def __init__(self):
        self.supabase = get_supabase_client()

    def _client(self, access_token: Optional[str] = None):
        return get_user_supabase_client(access_token) if access_token else self.supabase

    def get_applications(
        self,
        user_id: str,
        status: Optional[str] = None,
        platform: Optional[str] = None,
        query: Optional[str] = None,
        page: int = 1,
        page_size: int = 10,
        access_token: Optional[str] = None,
    ) -> ApplicationListResponse:
        page = max(1, page)
        page_size = max(1, min(5000, page_size))
        sb_client = self._client(access_token)

        if sb_client:
            try:
                sb_query = (
                    sb_client.table("applications")
                    .select("*", count="exact")
                    .eq("user_id", user_id)
                )

                if status and status.lower() != "all":
                    sb_query = sb_query.ilike("status", status)

                if platform and platform.lower() != "all":
                    sb_query = sb_query.ilike("platform", f"%{platform}%")

                if query:
                    # search job_title or company
                    sb_query = sb_query.or_(
                        f"job_title.ilike.%{query}%,company.ilike.%{query}%"
                    )

                offset = (page - 1) * page_size
                res = (
                    sb_query.order("applied_at", desc=True, nullsfirst=False)
                    .range(offset, offset + page_size - 1)
                    .execute()
                )

                items = [_map_row_to_application(r) for r in (res.data or [])]
                total = res.count or len(items)
                if total > 0:
                    total_pages = math.ceil(total / page_size)
                    return ApplicationListResponse(
                        items=items,
                        total=total,
                        page=page,
                        page_size=page_size,
                        total_pages=total_pages,
                    )
            except Exception:
                pass

        # Fallback to isolated user memory store (+ local SQLite tracker in non-test local mode)
        user_apps = list(_MEMORY_APPLICATIONS.get(user_id, []))
        if not user_apps and get_settings().ENVIRONMENT != "test" and not str(user_id).startswith("usr_"):
            try:
                from platforms.tracker_db import get_recent_applications
                local_rows = get_recent_applications(limit=200)
                for r in local_rows:
                    raw_status = str(r.get("status") or "applied").lower()
                    norm_status = "saved" if "dry" in raw_status else (
                        raw_status if raw_status in ("applied", "review_needed", "interview", "rejected", "saved", "failed", "under_review") else "applied"
                    )
                    user_apps.append({
                        "id": f"local-{r.get('id')}",
                        "user_id": user_id,
                        "task_id": None,
                        "job_title": r.get("job_title") or "Job Application",
                        "company": r.get("company") or "Employer",
                        "job_url": r.get("url") or "",
                        "platform": r.get("platform") or "Naukri",
                        "status": norm_status,
                        "location": r.get("location"),
                        "salary": r.get("salary"),
                        "notes": None,
                        "applied_at": r.get("applied_date"),
                        "created_at": r.get("applied_date") or datetime.now(timezone.utc).isoformat(),
                        "updated_at": r.get("applied_date") or datetime.now(timezone.utc).isoformat(),
                    })
            except Exception:
                pass
        filtered = user_apps
        if status and status.lower() != "all":
            filtered = [a for a in filtered if a.get("status") == status]
        if platform and platform.lower() != "all":
            filtered = [
                a
                for a in filtered
                if platform.lower() in (a.get("platform") or "").lower()
            ]
        if query:
            q = query.lower()
            filtered = [
                a
                for a in filtered
                if q in (a.get("job_title") or "").lower()
                or q in (a.get("company") or "").lower()
            ]

        total = len(filtered)
        total_pages = math.ceil(total / page_size) if total > 0 else 0
        offset = (page - 1) * page_size
        slice_items = filtered[offset : offset + page_size]

        return ApplicationListResponse(
            items=[_map_row_to_application(r) for r in slice_items],
            total=total,
            page=page,
            page_size=page_size,
            total_pages=total_pages,
        )

    list_applications = get_applications

    def get_applied_job_urls(self, user_id: str, limit: int = 500) -> set[str]:
        """Lightweight query returning set of recently applied job URLs to prevent duplicates without loading full model payloads."""
        if self.supabase:
            try:
                res = (
                    self.supabase.table("applications")
                    .select("job_url")
                    .eq("user_id", user_id)
                    .order("applied_at", desc=True, nullsfirst=False)
                    .limit(limit)
                    .execute()
                )
                return {r["job_url"] for r in (res.data or []) if r.get("job_url")}
            except Exception:
                pass
        user_apps = _MEMORY_APPLICATIONS.get(user_id, [])
        return {a.get("job_url") for a in user_apps[:limit] if a.get("job_url")}

    def create_application(
        self, user_id: str, req: ApplicationCreateRequest, access_token: Optional[str] = None
    ) -> ApplicationResponse:
        now_iso = datetime.now(timezone.utc).isoformat()
        app_id = str(uuid.uuid4())

        row = {
            "id": app_id,
            "user_id": user_id,
            "task_id": req.task_id,
            "job_title": req.job_title,
            "company": req.company,
            "job_url": req.job_url,
            "platform": req.platform,
            "status": req.status,
            "location": req.location,
            "salary": req.salary,
            "notes": req.notes,
            "applied_at": now_iso,
            "created_at": now_iso,
            "updated_at": now_iso,
        }

        sb_client = self._client(access_token)
        if sb_client:
            try:
                res = sb_client.table("applications").upsert(row, on_conflict="user_id,job_url").execute()
                if res.data and len(res.data) > 0:
                    return _map_row_to_application(res.data[0])
            except Exception:
                try:
                    res = sb_client.table("applications").insert(row).execute()
                    if res.data and len(res.data) > 0:
                        return _map_row_to_application(res.data[0])
                except Exception:
                    pass

        # Fallback memory
        if user_id not in _MEMORY_APPLICATIONS:
            _MEMORY_APPLICATIONS[user_id] = []
        _MEMORY_APPLICATIONS[user_id].insert(0, row)
        return _map_row_to_application(row)

    def delete_application(
        self, user_id: str, application_id: str, access_token: Optional[str] = None
    ) -> bool:
        sb_client = self._client(access_token)
        if sb_client:
            try:
                res = (
                    sb_client.table("applications")
                    .delete()
                    .eq("id", application_id)
                    .eq("user_id", user_id)
                    .execute()
                )
                if res.data and len(res.data) > 0:
                    return True
            except Exception:
                pass

        if user_id in _MEMORY_APPLICATIONS:
            before_len = len(_MEMORY_APPLICATIONS[user_id])
            _MEMORY_APPLICATIONS[user_id] = [
                a for a in _MEMORY_APPLICATIONS[user_id] if a["id"] != application_id
            ]
            return len(_MEMORY_APPLICATIONS[user_id]) < before_len

        return False

    def get_platform_breakdown(self, user_id: str) -> List[PlatformBreakdownItem]:
        counts: Dict[str, int] = {}
        total = 0

        if self.supabase:
            try:
                res = (
                    self.supabase.table("applications")
                    .select("platform")
                    .eq("user_id", user_id)
                    .limit(5000)
                    .execute()
                )
                platforms = [r.get("platform") for r in (res.data or []) if r.get("platform")]
                for raw_p in platforms:
                    p = raw_p.strip()
                    if p.lower() == "linkedin":
                        plat = "LinkedIn"
                    elif p.lower() == "naukri":
                        plat = "Naukri"
                    elif p.lower() == "internshala":
                        plat = "Internshala"
                    elif p.lower() == "indeed":
                        plat = "Indeed"
                    else:
                        plat = p.title()
                    counts[plat] = counts.get(plat, 0) + 1
                total = len(platforms)
            except Exception:
                pass

        if total == 0:
            apps = _MEMORY_APPLICATIONS.get(user_id, [])
            for a in apps:
                raw_p = a.get("platform") or "Other"
                if raw_p.lower() == "linkedin":
                    plat = "LinkedIn"
                elif raw_p.lower() == "naukri":
                    plat = "Naukri"
                elif raw_p.lower() == "internshala":
                    plat = "Internshala"
                elif raw_p.lower() == "indeed":
                    plat = "Indeed"
                else:
                    plat = raw_p.title()
                counts[plat] = counts.get(plat, 0) + 1
            total = len(apps)

        if total == 0:
            return []

        breakdown: List[PlatformBreakdownItem] = []
        for plat, count in sorted(counts.items(), key=lambda x: x[1], reverse=True):
            pct = round((count / total) * 100) if total > 0 else 0
            color = PLATFORM_COLORS.get(plat, "bg-indigo-500")
            breakdown.append(
                PlatformBreakdownItem(
                    platform=plat, applied=count, percentage=pct, color=color
                )
            )

        return breakdown

    def get_recent_activities(self, user_id: str) -> List[ActivityItemResponse]:
        activities: List[Tuple[datetime, ActivityItemResponse]] = []

        # 1. Applications
        apps_resp = self.get_applications(user_id=user_id, page=1, page_size=5)
        for app in apps_resp.items:
            try:
                dt = datetime.fromisoformat(app.created_at.replace("Z", "+00:00"))
            except Exception:
                dt = datetime.now(timezone.utc)
            activities.append(
                (
                    dt,
                    ActivityItemResponse(
                        id=f"act_app_{app.id}",
                        title="Application Recorded",
                        description=f"Applied to {app.job_title} at {app.company} via {app.platform}",
                        timestamp=app.created_at,
                        type="application",
                        status_badge=app.status,
                    ),
                )
            )

        # 2. Automation Tasks
        if self.supabase:
            try:
                task_res = (
                    self.supabase.table("automation_tasks")
                    .select("id, status, task_type, created_at, message")
                    .eq("user_id", user_id)
                    .order("created_at", desc=True)
                    .limit(5)
                    .execute()
                )
                for t in task_res.data or []:
                    try:
                        dt = datetime.fromisoformat(
                            t.get("created_at", "").replace("Z", "+00:00")
                        )
                    except Exception:
                        dt = datetime.now(timezone.utc)
                    status = t.get("status", "queued")
                    activities.append(
                        (
                            dt,
                            ActivityItemResponse(
                                id=f"act_task_{t['id']}",
                                title=f"Task {status.capitalize()}",
                                description=t.get("message")
                                or f"Simulation {t.get('task_type')} {status}",
                                timestamp=t.get("created_at", ""),
                                type="task",
                                status_badge=status,
                            ),
                        )
                    )
            except Exception:
                pass

        # 3. Resumes
        if self.supabase:
            try:
                res_res = (
                    self.supabase.table("resumes")
                    .select("id, file_name, created_at")
                    .eq("user_id", user_id)
                    .order("created_at", desc=True)
                    .limit(3)
                    .execute()
                )
                for r in res_res.data or []:
                    try:
                        dt = datetime.fromisoformat(
                            r.get("created_at", "").replace("Z", "+00:00")
                        )
                    except Exception:
                        dt = datetime.now(timezone.utc)
                    activities.append(
                        (
                            dt,
                            ActivityItemResponse(
                                id=f"act_res_{r['id']}",
                                title="Resume Uploaded",
                                description=f"Uploaded and parsed {r.get('file_name', 'resume')}",
                                timestamp=r.get("created_at", ""),
                                type="resume",
                            ),
                        )
                    )
            except Exception:
                pass

        # Sort combined activities descending by timestamp
        activities.sort(key=lambda x: x[0], reverse=True)
        return [item for _, item in activities[:8]]

    def export_csv(self, user_id: str) -> str:
        apps = self.get_applications(user_id=user_id, page=1, page_size=5000).items
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(
            [
                "Job Title",
                "Company",
                "Platform",
                "Status",
                "Location",
                "Salary",
                "Applied Date",
                "Job URL",
                "Notes",
            ]
        )
        for a in apps:
            writer.writerow(
                [
                    a.job_title,
                    a.company,
                    a.platform,
                    a.status,
                    a.location or "",
                    a.salary or "",
                    a.applied_at or a.created_at,
                    a.job_url,
                    a.notes or "",
                ]
            )
        return output.getvalue()


application_service = ApplicationService()
