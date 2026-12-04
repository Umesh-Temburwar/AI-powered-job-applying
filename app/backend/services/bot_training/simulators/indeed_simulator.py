"""
Indeed Multi-Step Modal Form Simulator
"""
from typing import Dict, Any, List
from services.bot_training.engine import BotTrainer

class IndeedPlatformSimulator:
    def __init__(self, trainer: BotTrainer):
        self.trainer = trainer

    def simulate_screener(self, questions: List[str]) -> List[Dict[str, Any]]:
        return [
            {"platform": "indeed", "question": q, "answer": self.trainer.evaluate_question(q, category="indeed_screening").predicted_answer}
            for q in questions
        ]
