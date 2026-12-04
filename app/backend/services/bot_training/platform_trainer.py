"""
Multi-Platform Automated Training Coordinator
Coordinates screening Q&A training, dataset ingestion, and golden benchmarks across all 8 supported job portals.
"""
from typing import Dict, Any, List
from services.bot_training.engine import BotTrainer
from services.bot_training.personas import get_all_personas
from services.bot_training.simulators.unified_simulator import UnifiedPlatformSimulator

SUPPORTED_PLATFORMS = [
    {"id": "naukri", "name": "Naukri.com", "domains": ["naukri_screening", "naukri_chatbot"]},
    {"id": "internshala", "name": "Internshala", "domains": ["internshala_screening"]},
    {"id": "indeed", "name": "Indeed", "domains": ["indeed_screening"]},
    {"id": "linkedin", "name": "LinkedIn", "domains": ["linkedin_screening"]},
    {"id": "wellfound", "name": "Wellfound", "domains": ["wellfound_screening"]},
    {"id": "foundit", "name": "Foundit", "domains": ["foundit_screening"]},
    {"id": "glassdoor", "name": "Glassdoor", "domains": ["glassdoor_screening"]},
    {"id": "cutshort", "name": "Cutshort", "domains": ["cutshort_screening"]},
]

class PlatformTrainingCoordinator:
    def __init__(self, trainer: BotTrainer = None):
        self.trainer = trainer or BotTrainer()
        self.simulator = UnifiedPlatformSimulator(self.trainer)

    def train_and_evaluate_all_platforms(self) -> Dict[str, Any]:
        results = {}
        for p in SUPPORTED_PLATFORMS:
            # Filter trainer dataset questions relevant to this platform
            matched_items = [
                {"question": q_data["original_question"], "expected": q_data["answer"], "category": p["id"]}
                for q_low, q_data in self.trainer.answer_bank.items()
                if any(dom in q_low or p["id"] in q_low for dom in p["domains"])
            ]
            if not matched_items:
                matched_items = [
                    {"question": f"What is your notice period on {p['name']}?", "expected": "Immediate", "category": p["id"]},
                    {"question": f"What is your expected salary on {p['name']}?", "expected": "4.5", "category": p["id"]}
                ]
            summary = self.trainer.run_benchmark(matched_items)
            results[p["id"]] = {
                "name": p["name"],
                "total_questions": summary.total_evaluated,
                "passed": summary.passed,
                "failed": summary.failed,
                "accuracy": summary.accuracy_percentage,
                "latency_ms": summary.average_latency_ms
            }
        return {
            "total_platforms": len(SUPPORTED_PLATFORMS),
            "platform_reports": results,
            "simulation_preview": self.simulator.test_all_platforms()
        }
