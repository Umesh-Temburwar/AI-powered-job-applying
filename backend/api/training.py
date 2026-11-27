"""
Bot Training & AI Evaluation API Endpoints
================================================================================
Endpoints for evaluating screening questions, running benchmarks, syncing datasets,
and approving active learning submissions.
"""

from typing import List, Dict, Any, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from core.auth import get_current_user
from schemas.training import (
    TrainingStatsResponse,
    EvaluateQuestionRequest,
    EvaluateQuestionResponse,
    BenchmarkRunRequest,
    BenchmarkRunResponse,
    ApproveAnswerRequest,
    SyncTrainingResponse,
)
from services.training_service import training_service

router = APIRouter(prefix="/training", tags=["Bot Training & AI Evaluation"])


@router.get("/stats", response_model=TrainingStatsResponse)
async def get_training_stats():
    """Retrieve current bot training statistics, answer bank count, and model health."""
    return training_service.get_stats()


@router.post("/evaluate", response_model=EvaluateQuestionResponse)
async def evaluate_screening_question(req: EvaluateQuestionRequest):
    """Evaluate a screening question against the bot's matching engine and heuristics."""
    return training_service.evaluate_question(
        question=req.question,
        expected_answer=req.expected_answer,
        category=req.category,
        role_context=req.role_context,
    )


@router.post("/benchmark", response_model=BenchmarkRunResponse)
async def run_benchmark_evaluation(req: BenchmarkRunRequest = BenchmarkRunRequest()):
    """Execute evaluation benchmark across domain screening question datasets."""
    return training_service.run_benchmark(include_extended=req.include_extended_categories)


@router.post("/sync", response_model=SyncTrainingResponse)
@router.post("/sync-datasets", response_model=SyncTrainingResponse)
async def sync_all_datasets():
    """Synchronize domain datasets from JSON files into active answer bank."""
    return training_service.sync_all_datasets_to_bank()


@router.get("/unanswered")
async def get_unanswered_questions():
    """Retrieve list of unseen questions captured during automation runs."""
    return training_service.registry.get_pending_review()


@router.post("/approve")
async def approve_unanswered_question(req: ApproveAnswerRequest):
    """Approve a captured screening question and promote into training answer bank."""
    approved = training_service.registry.approve_and_learn(
        question_id=req.question_id,
        approved_answer=req.approved_answer,
        field_type=req.field_type,
    )
    if not approved:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Question ID {req.question_id} not found in learning registry",
        )
    # Promote into CSV
    training_service.promoter.promote_answer(
        question=approved["question"],
        answer=req.approved_answer,
        field_type=req.field_type,
    )
    return {"message": "Question approved and learned into bot memory", "entry": approved}


@router.post("/train-for-profile")
async def train_for_candidate_profile(profile_data: Optional[Dict[str, Any]] = None):
    """Train the bot's screening Q&A memory bank strictly using candidate's resume/profile."""
    return training_service.train_for_profile(profile_data)


@router.get("/datasets")
async def list_training_datasets():
    """Return catalog of all golden Q&A domain datasets and dynamic template coverage."""
    return training_service.get_dataset_catalog()


@router.get("/personas")
async def list_candidate_personas():
    """Return catalog of all public candidate personas used for universal bot training."""
    return training_service.get_personas_catalog()


@router.post("/train-all-personas")
async def train_and_benchmark_all_personas():
    """Train and evaluate the bot across all candidate personas, verifying multi-user accuracy and isolation."""
    return training_service.train_and_benchmark_all_personas()



@router.get("/platform-benchmarks")
async def get_platform_benchmarks():
    """Evaluate and report Q&A accuracy across all 8 supported job application platforms."""
    from services.bot_training.platform_trainer import PlatformTrainingCoordinator
    coordinator = PlatformTrainingCoordinator(training_service.trainer)
    return coordinator.train_and_evaluate_all_platforms()


@router.post("/train-platforms")
async def trigger_multi_platform_training():
    """Train screening answer banks across all supported job application platforms."""
    from services.bot_training.platform_trainer import PlatformTrainingCoordinator
    training_service.sync_all_datasets_to_bank()
    coordinator = PlatformTrainingCoordinator(training_service.trainer)
    return coordinator.train_and_evaluate_all_platforms()
