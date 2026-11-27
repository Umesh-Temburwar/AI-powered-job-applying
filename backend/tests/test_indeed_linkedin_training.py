"""
Unit tests for Indeed and LinkedIn Screening Questionnaires
"""
import pytest
from services.bot_training.engine import BotTrainer
from services.bot_training.simulators.indeed_simulator import IndeedPlatformSimulator
from services.bot_training.simulators.linkedin_simulator import LinkedInPlatformSimulator

def test_indeed_screener_evaluation():
    trainer = BotTrainer()
    sim = IndeedPlatformSimulator(trainer)
    res = sim.simulate_screener(["Do you have experience working with REST APIs and JSON data exchange?"])
    assert len(res) == 1
    assert "Yes" in res[0]["answer"]

def test_linkedin_easy_apply_evaluation():
    trainer = BotTrainer()
    sim = LinkedInPlatformSimulator(trainer)
    res = sim.simulate_easy_apply(["Will you now or in the future require visa sponsorship for employment?"])
    assert len(res) == 1
    assert "No" in res[0]["answer"]
