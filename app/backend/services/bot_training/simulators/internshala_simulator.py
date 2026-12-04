"""
Internshala Application & Pitch Submission Simulator
"""
from typing import Dict, Any, List
from services.bot_training.engine import BotTrainer

class InternshalaPlatformSimulator:
    def __init__(self, trainer: BotTrainer):
        self.trainer = trainer

    def simulate_pitch(self, role_title: str) -> Dict[str, str]:
        hire_reason = self.trainer.evaluate_question("Why should you be hired for this internship on Internshala?")
        availability = self.trainer.evaluate_question("Are you available for a full-time in-office or remote internship?")
        return {
            "platform": "internshala",
            "role": role_title,
            "why_hire_me": hire_reason.predicted_answer,
            "availability": availability.predicted_answer,
        }
