"""
LinkedIn Easy Apply Questionnaire Simulator
"""
from typing import Dict, Any, List
from services.bot_training.engine import BotTrainer

class LinkedInPlatformSimulator:
    def __init__(self, trainer: BotTrainer):
        self.trainer = trainer

    def simulate_easy_apply(self, questions: List[str]) -> List[Dict[str, Any]]:
        return [
            {"platform": "linkedin", "question": q, "answer": self.trainer.evaluate_question(q, category="linkedin_screening").predicted_answer}
            for q in questions
        ]
