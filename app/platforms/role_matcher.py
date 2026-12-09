"""
Role, Resume & Filter Matcher
================================================================================
Ensures the auto-apply bot strictly matches jobs to:
1. The candidate's selected target roles / keywords
2. The candidate's uploaded resume skills & domain
3. The candidate's active filters (experience level, employment type, salary)

Prevents off-domain jobs (e.g., Sales / BPO / Telecaller for Software Engineers,
or Engineering for Sales candidates) from being applied to.
"""

from __future__ import annotations

import os
import re
from typing import Iterable, Optional

# Domain keyword clusters used to detect off-domain jobs unless requested by the user
DOMAIN_CLUSTERS: dict[str, tuple[str, ...]] = {
    "sales_bpo": (
        "sales", "business development", "bde", "bda", "telecaller", "telesales",
        "cold calling", "field sales", "inside sales", "outbound sales", "lead generation",
        "bpo", "voice process", "customer care", "customer support", "call center",
        "insurance advisor", "relationship manager", "direct sales", "channel sales",
        "account executive", "retail sales", "counter sales",
    ),
    "tech_engineering": (
        "developer", "engineer", "software", "frontend", "front-end", "backend",
        "back-end", "full stack", "fullstack", "react", "node", "python", "java",
        "devops", "cloud", "qa", "sdet", "data scientist", "machine learning", "ai ",
        "web developer", "mobile developer", "flutter", "android", "ios", "typescript",
        "javascript", "django", "fastapi", "angular", "vue", "sde", "programmer",
    ),
    "hr_recruiting": (
        "hr ", "human resource", "recruiter", "talent acquisition", "payroll",
    ),
    "finance_accounting": (
        "accountant", "chartered accountant", "tally", "gst", "bookkeeping", "audit",
    ),
    "marketing_content": (
        "digital marketing", "social media marketing", "content writer", "content writing",
        "copywriter", "seo ", "sem ", "performance marketing", "brand manager",
        "public relations", "telemarketing", "campus ambassador",
    ),
    "operations_backoffice": (
        "back office", "data entry", "tele-calling", "delivery executive",
        "warehouse", "store manager", "logistics", "collection executive",
    ),
}

SENIOR_TITLE_MARKERS = (
    "director", "vp ", "vice president", "head of", "principal", "chief ", "cto", "ceo",
    "10+ years", "12+ years", "15+ years",
)


def _normalize_list(items: Optional[Iterable[str] | str]) -> list[str]:
    if not items:
        return []
    if isinstance(items, str):
        return [p.strip().lower() for p in items.split(",") if p.strip()]
    out: list[str] = []
    for item in items:
        if isinstance(item, str):
            for part in item.split(","):
                p = part.strip().lower()
                if p and p not in out:
                    out.append(p)
    return out


def _detect_clusters(texts: list[str]) -> set[str]:
    joined = " ".join(texts).lower()
    active: set[str] = set()
    for cluster, markers in DOMAIN_CLUSTERS.items():
        if any(m in joined for m in markers):
            active.add(cluster)
    return active


def _tokenize(text: str) -> set[str]:
    stop = {
        "and", "or", "the", "for", "with", "in", "at", "of", "to", "a", "an",
        "job", "jobs", "role", "roles", "full", "part", "time", "work", "from",
        "home", "remote", "hybrid", "onsite", "intern", "internship", "fresher",
        "freshers", "associate", "executive", "junior", "senior", "lead", "trainee",
        "staff", "manager", "assistant", "specialist", "coordinator", "officer",
        "india", "pune", "bangalore", "bengaluru", "mumbai", "delhi", "hyderabad",
        "chennai", "noida", "gurgaon", "gurugram", "hiring", "urgent", "immediate",
    }
    tokens = set(re.findall(r"[a-z0-9\+\#\.]+", text.lower()))
    return {t for t in tokens if len(t) >= 2 and t not in stop}


def is_role_and_filter_match(
    job_title: str,
    target_keywords: Optional[Iterable[str] | str] = None,
    resume_skills: Optional[Iterable[str] | str] = None,
    experience_level: Optional[str] = None,
    employment_types: Optional[Iterable[str] | str] = None,
    job_description: str = "",
) -> tuple[bool, str]:
    """
    Validate whether a discovered job matches the user's target roles,
    uploaded resume skills, and active filters.

    Returns:
        (is_match: bool, reason: str)
    """
    title_clean = (job_title or "").strip()
    if not title_clean:
        return False, "Empty job title"

    title_lower = title_clean.lower()
    desc_lower = (job_description or "").lower()

    kw_list = _normalize_list(target_keywords or os.getenv("KEYWORDS", ""))
    skill_list = _normalize_list(resume_skills or os.getenv("USER_SKILLS", ""))
    exp_lvl = (experience_level or os.getenv("EXPERIENCE_LEVEL", "")).strip().lower()
    emp_list = _normalize_list(employment_types or os.getenv("EMPLOYMENT_TYPES", ""))

    # If user has neither keywords nor skills configured, allow conservative match
    if not kw_list and not skill_list:
        return True, "No role filters configured"

    user_clusters = _detect_clusters(kw_list + skill_list)
    title_clusters = _detect_clusters([title_lower])

    # 1. Hard domain guard: block Sales/BPO/Telecaller when user wants Tech/other roles (and vice versa)
    if "sales_bpo" in title_clusters and "sales_bpo" not in user_clusters:
        return False, f"Off-domain Sales/BPO role '{title_clean}' excluded for target roles {kw_list[:3]}"

    if "hr_recruiting" in title_clusters and "hr_recruiting" not in user_clusters and user_clusters:
        return False, f"Off-domain HR role '{title_clean}' excluded"

    if "finance_accounting" in title_clusters and "finance_accounting" not in user_clusters and user_clusters:
        return False, f"Off-domain Finance/Accounting role '{title_clean}' excluded"

    if "marketing_content" in title_clusters and "marketing_content" not in user_clusters and user_clusters:
        return False, f"Off-domain Marketing/Content role '{title_clean}' excluded"

    if "operations_backoffice" in title_clusters and "operations_backoffice" not in user_clusters and user_clusters:
        return False, f"Off-domain Operations/Back-Office role '{title_clean}' excluded"

    if "tech_engineering" in title_clusters and "tech_engineering" not in user_clusters and "sales_bpo" in user_clusters:
        return False, f"Off-domain Engineering role '{title_clean}' excluded for Sales/Business targets"

    # 2. Experience level filter
    if exp_lvl in ("fresher", "entry_level", "intern", "0-1"):
        if any(m in title_lower for m in SENIOR_TITLE_MARKERS):
            return False, f"Seniority mismatch for {exp_lvl}: '{title_clean}'"

    # 3. Employment type filter (if user strictly requested internship only)
    if emp_list == ["internship"] and "intern" not in title_lower and "intern" not in desc_lower:
        return False, f"Employment filter requires internship, got '{title_clean}'"

    # 4. Exact / token relevance check against target keywords + resume skills
    for kw in kw_list:
        if kw in title_lower:
            return True, f"Exact keyword match: '{kw}'"

    title_tokens = _tokenize(title_lower)
    target_tokens = set()
    for item in kw_list + skill_list:
        target_tokens |= _tokenize(item)

    overlap = title_tokens & target_tokens
    if overlap:
        return True, f"Role/resume token match: {sorted(overlap)[:3]}"

    # Check if description matches at least 2 resume skills when title is generic (e.g., "Associate")
    if desc_lower and skill_list:
        skill_hits = [s for s in skill_list if len(s) >= 2 and s in desc_lower]
        if len(skill_hits) >= 2:
            return True, f"Resume skill match in description: {skill_hits[:3]}"

    # Generic tech fallback only if user IS targeting tech_engineering and title is generic tech
    if "tech_engineering" in user_clusters and "tech_engineering" in title_clusters:
        return True, "Tech engineering domain match"

    return False, f"Title '{title_clean}' does not match target roles {kw_list[:3]} or resume skills"
