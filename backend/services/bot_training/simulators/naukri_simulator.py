"""
Naukri Chatbot & Application Questionnaire Simulator
"""
from typing import Dict, Any, List
from services.bot_training.engine import BotTrainer

class NaukriPlatformSimulator:
    def __init__(self, trainer: BotTrainer):
        self.trainer = trainer

    def simulate_chatbot(self, questions: List[str]) -> List[Dict[str, Any]]:
        results = []
        for q in questions:
            res = self.trainer.evaluate_question(q, category="naukri_screening")
            results.append({"platform": "naukri", "question": q, "answer": res.predicted_answer, "confidence": res.confidence})
        return results
