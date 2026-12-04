"""
Unit tests for Naukri Platform Screening & Assessment Q&A
"""
import pytest
from services.bot_training.engine import BotTrainer
from services.bot_training.simulators.naukri_simulator import NaukriPlatformSimulator

def test_naukri_candidate_assessment():
    trainer = BotTrainer()
    res = trainer.evaluate_question("What is your official notice period in days on Naukri?")
    assert res.is_correct is True

def test_naukri_simulator_execution():
    trainer = BotTrainer()
    sim = NaukriPlatformSimulator(trainer)
    results = sim.simulate_chatbot(["What is your primary functional area or tech specialization on Naukri?"])
    assert len(results) == 1
    assert results[0]["platform"] == "naukri"
