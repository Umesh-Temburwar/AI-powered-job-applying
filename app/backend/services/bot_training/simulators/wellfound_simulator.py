"""
Wellfound (AngelList) Startup Pitch & Culture Simulator
"""
from typing import Dict, Any
from services.bot_training.engine import BotTrainer

class WellfoundPlatformSimulator:
    def __init__(self, trainer: BotTrainer):
        self.trainer = trainer

    def simulate_startup_note(self, startup_name: str) -> Dict[str, str]:
        pitch = self.trainer.evaluate_question("Why do you want to join an early-stage startup on Wellfound?")
        equity = self.trainer.evaluate_question("Wellfound: Are you open to a salary plus equity compensation mix?")
        return {"platform": "wellfound", "startup": startup_name, "note": pitch.predicted_answer, "equity_preference": equity.predicted_answer}
