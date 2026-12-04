"""
Unit tests for Internshala Application Pitch & Questionnaires
"""
import pytest
from services.bot_training.engine import BotTrainer
from services.bot_training.simulators.internshala_simulator import InternshalaPlatformSimulator

def test_internshala_why_hire_me():
    trainer = BotTrainer()
    res = trainer.evaluate_question("Why should you be hired for this internship on Internshala?")
    assert res.is_correct is True

def test_internshala_pitch_simulator():
    trainer = BotTrainer()
    sim = InternshalaPlatformSimulator(trainer)
    pitch = sim.simulate_pitch("Full Stack Developer")
    assert pitch["platform"] == "internshala"
    assert len(pitch["why_hire_me"]) > 10
