import sys
import os

_APP_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if _APP_DIR not in sys.path:
    sys.path.insert(0, _APP_DIR)

from platforms.role_matcher import is_role_and_filter_match


def test_blocks_sales_roles_for_tech_candidate():
    ok, reason = is_role_and_filter_match(
        job_title="Inside Sales Executive / Telecaller",
        target_keywords=["Full Stack Developer", "React Developer"],
        resume_skills=["React", "Node.js", "Python", "PostgreSQL"],
    )
    assert ok is False
    assert "Sales/BPO" in reason


def test_allows_tech_roles_matching_keywords_and_resume():
    ok, _ = is_role_and_filter_match(
        job_title="Senior Full Stack React & Node.js Developer",
        target_keywords=["Full Stack Developer", "React Developer"],
        resume_skills=["React", "Node.js", "Python", "PostgreSQL"],
    )
    assert ok is True


def test_allows_sales_roles_when_user_targets_sales():
    ok, _ = is_role_and_filter_match(
        job_title="Business Development Executive - B2B Sales",
        target_keywords=["Sales Executive", "Business Development"],
        resume_skills=["B2B Sales", "CRM", "Lead Generation"],
    )
    assert ok is True


def test_blocks_senior_director_roles_for_fresher_filter():
    ok, reason = is_role_and_filter_match(
        job_title="Director of Software Engineering (12+ years)",
        target_keywords=["Software Engineer", "Python Developer"],
        resume_skills=["Python", "FastAPI"],
        experience_level="fresher",
    )
    assert ok is False
    assert "Seniority" in reason


def test_blocks_non_internship_when_internship_filter_active():
    ok, reason = is_role_and_filter_match(
        job_title="Full Stack Developer",
        target_keywords=["Full Stack Developer"],
        resume_skills=["React", "Node.js"],
        employment_types=["internship"],
    )
    assert ok is False
    assert "internship" in reason.lower()


def test_blocks_full_time_marketing_and_backoffice_for_developer():
    ok_mkt, _ = is_role_and_filter_match(
        job_title="Full Time Social Media Marketing Executive",
        target_keywords=["Full Stack Developer", "Web Developer"],
        resume_skills=["React", "JavaScript", "Python"],
    )
    assert ok_mkt is False

    ok_ops, _ = is_role_and_filter_match(
        job_title="Back Office & Data Entry Associate",
        target_keywords=["Full Stack Developer", "Web Developer"],
        resume_skills=["React", "JavaScript", "Python"],
    )
    assert ok_ops is False


def test_internshala_urls_respect_employment_types():
    from platforms.internshala_platform import build_search_urls

    jobs_only = build_search_urls(["Full Stack Developer"], "Pune", employment_types="full_time")
    assert jobs_only
    assert all("/internships/" not in u for u in jobs_only)

    intern_only = build_search_urls(["Full Stack Developer"], "Pune", employment_types="internship")
    assert intern_only
    assert all("/jobs/" not in u for u in intern_only)
