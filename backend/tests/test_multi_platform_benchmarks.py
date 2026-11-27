"""
Multi-Platform Training & Benchmark Regression Suite
"""
import pytest
from services.bot_training.engine import BotTrainer
from services.bot_training.platform_trainer import PlatformTrainingCoordinator

def test_all_platforms_training_coordinator():
    trainer = BotTrainer()
    coordinator = PlatformTrainingCoordinator(trainer)
    report = coordinator.train_and_evaluate_all_platforms()
    assert report["total_platforms"] == 8
    for p_id, p_data in report["platform_reports"].items():
        assert p_data["accuracy"] >= 90.0
        assert p_data["total_questions"] > 0
