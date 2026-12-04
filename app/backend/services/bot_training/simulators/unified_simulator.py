"""
Unified Cross-Platform Questionnaire Simulator
"""
from typing import Dict, Any, List
from services.bot_training.engine import BotTrainer
from .naukri_simulator import NaukriPlatformSimulator
from .internshala_simulator import InternshalaPlatformSimulator
from .indeed_simulator import IndeedPlatformSimulator
from .linkedin_simulator import LinkedInPlatformSimulator
from .wellfound_simulator import WellfoundPlatformSimulator
from .foundit_simulator import FounditPlatformSimulator

class UnifiedPlatformSimulator:
    def __init__(self, trainer: BotTrainer):
        self.trainer = trainer
        self.naukri = NaukriPlatformSimulator(trainer)
        self.internshala = InternshalaPlatformSimulator(trainer)
        self.indeed = IndeedPlatformSimulator(trainer)
        self.linkedin = LinkedInPlatformSimulator(trainer)
        self.wellfound = WellfoundPlatformSimulator(trainer)
        self.foundit = FounditPlatformSimulator(trainer)

    def test_all_platforms(self) -> Dict[str, Any]:
        return {
            "naukri": self.naukri.simulate_chatbot(["What is your official notice period in days on Naukri?"]),
            "internshala": self.internshala.simulate_pitch("Frontend Developer"),
            "indeed": self.indeed.simulate_screener(["How many years of experience do you have with modern web development?"]),
            "linkedin": self.linkedin.simulate_easy_apply(["LinkedIn Easy Apply: How many years of professional experience do you have?"]),
            "wellfound": self.wellfound.simulate_startup_note("TechCo AI"),
            "foundit": self.foundit.simulate_screener(["Foundit: What is your expected annual CTC package?"]),
        }
