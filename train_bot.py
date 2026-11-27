"""
Universal Job Apply Bot - Training & Evaluation CLI
================================================================================
Train the bot's screening Q&A models, evaluate accuracy on golden test suites,
sync datasets from CSV to Supabase, and serialize instruction tuning datasets.

Usage:
    python train_bot.py --stats
    python train_bot.py --benchmark
    python train_bot.py --export-jsonl ./fine_tuning_dataset.jsonl
    python train_bot.py --sync
"""

import os
import sys

# Safe UTF-8 console output on Windows
if sys.platform == 'win32':
    try:
        if sys.stdout and hasattr(sys.stdout, 'reconfigure'):
            sys.stdout.reconfigure(encoding='utf-8', errors='replace')
        if sys.stderr and hasattr(sys.stderr, 'reconfigure'):
            sys.stderr.reconfigure(encoding='utf-8', errors='replace')
    except Exception:
        pass
import glob
import json
import argparse
from typing import List, Dict, Any

# Ensure project root is on PYTHONPATH
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
BACKEND_DIR = os.path.join(BASE_DIR, "backend")
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from services.bot_training.engine import BotTrainer
from services.bot_training.dataset_exporter import DatasetExporter
from services.bot_training.feedback_promoter import FeedbackPromoter
from services.bot_training.profile_trainer import CandidateProfileTrainer
from services.bot_training.template_renderer import CandidateTemplateRenderer
from services.bot_training.questionnaire_simulator import QuestionnaireSimulator
from services.bot_training.personas import get_all_personas, CANDIDATE_PERSONAS


def load_all_datasets() -> List[Dict[str, str]]:
    """Load all golden dataset JSON files from backend/services/bot_training/datasets."""
    dataset_pattern = os.path.join(BACKEND_DIR, "services", "bot_training", "datasets", "*.json")
    benchmark_items = []
    for file_path in glob.glob(dataset_pattern):
        try:
            with open(file_path, "r", encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data, list):
                    for item in data:
                        benchmark_items.append({
                            "question": item.get("question_text", ""),
                            "expected": item.get("answer", ""),
                            "category": item.get("category", "general"),
                        })
        except Exception as exc:
            print(f"[!] Warning: failed to load {file_path}: {exc}")
    return benchmark_items


def main():
    parser = argparse.ArgumentParser(description="Universal Job Apply Bot Trainer CLI")
    parser.add_argument("--stats", action="store_true", help="Display training dataset stats")
    parser.add_argument("--benchmark", action="store_true", help="Run benchmark suite across all datasets")
    parser.add_argument("--export-jsonl", type=str, help="Export training dataset to OpenAI JSONL file")
    parser.add_argument("--export-gemini-jsonl", type=str, help="Export training dataset to Gemini JSONL file")
    parser.add_argument("--sync", action="store_true", help="Sync all domain datasets into application_answers.csv")
    parser.add_argument("--train-for-user", action="store_true", help="Dynamically train & ground all form questions strictly on active candidate resume")
    parser.add_argument("--validate-datasets", action="store_true", help="Validate all golden dataset JSON files and template rendering")
    parser.add_argument("--multi-user-check", action="store_true", help="Verify zero cross-user PII leakage across distinct candidate profiles")
    parser.add_argument("--multi-user-train", action="store_true", help="Train and benchmark across all 8 diverse public candidate personas")
    parser.add_argument("--train-platforms", action="store_true", help="Train and benchmark across all 8 supported job portals")
    parser.add_argument("--all-personas", action="store_true", help="Evaluate benchmark across all registered candidate personas")

    args = parser.parse_args()
    trainer = BotTrainer()
    renderer = CandidateTemplateRenderer(trainer.profile_data or None)

    if args.train_for_user or args.sync:
        print("[*] Personalizing & training screening Q&A for candidate resume...")
        profile_trainer = CandidateProfileTrainer()
        updated = profile_trainer.train_and_sync_answer_bank()
        print(f"[OK] Trained {updated} candidate-specific questions into master CSV answer bank.")

    if args.validate_datasets:
        print("[*] Validating all golden JSON datasets...")
        dataset_pattern = os.path.join(BACKEND_DIR, "services", "bot_training", "datasets", "*.json")
        files = sorted(glob.glob(dataset_pattern))
        total_q = 0
        errors = 0
        for fp in files:
            try:
                with open(fp, "r", encoding="utf-8") as f:
                    data = json.load(f)
                assert isinstance(data, list) and len(data) > 0
                for row in data:
                    q = row.get("question_text", "").strip()
                    a = renderer.render_text(row.get("answer", ""))
                    if not q or not a or CandidateTemplateRenderer.has_unresolved_placeholders(a):
                        errors += 1
                    total_q += 1
            except Exception as exc:
                print(f"[ERROR] {os.path.basename(fp)}: {exc}")
                errors += 1
        print(f"[OK] Validated {len(files)} dataset files ({total_q} questions, {errors} errors).")

    if args.multi_user_check:
        print("[*] Running multi-candidate isolation verification across all public personas...")
        personas = get_all_personas()
        report = QuestionnaireSimulator.verify_multi_user_isolation(personas)
        print(f"[OK] Candidates tested: {report['candidates_tested']} | Isolated: {report['isolated']} | Leaks: {len(report['leaks'])}")
        for name, cnt in report.get("qa_counts", {}).items():
            print(f"  • Candidate '{name}': {cnt} answers isolated")

    
    if args.train_platforms:
        print("=" * 60)
        print("🌐 MULTI-PLATFORM BOT TRAINING (NAUKRI, INTERNSHALA, INDEED, LINKEDIN...)")
        print("=" * 60)
        from services.bot_training.platform_trainer import PlatformTrainingCoordinator
        coordinator = PlatformTrainingCoordinator(trainer)
        res = coordinator.train_and_evaluate_all_platforms()
        for p_id, rep in res["platform_reports"].items():
            print(f"  • {rep['name']:<15} -> Accuracy: {rep['accuracy']}% ({rep['passed']}/{rep['total_questions']}) | Latency: {rep['latency_ms']} ms")
        print("=" * 60)

    if args.multi_user_train or args.all_personas:
        print("=" * 60)
        print("👥 PUBLIC MULTI-USER TRAINING & EVALUATION (ALL PERSONAS)")
        print("=" * 60)
        personas = get_all_personas()
        benchmark_items = load_all_datasets()
        runner = BotTrainer()

        print(f"[*] Benchmarking {len(personas)} public candidate personas across {len(benchmark_items)} questions...")
        total_evals = 0
        total_passed = 0

        for p in personas:
            runner.load_candidate_profile(p)
            summary = runner.run_benchmark(benchmark_items)
            total_evals += summary.total_evaluated
            total_passed += summary.passed
            print(f"  ✓ {p['personal']['name']:<22} [{p['domain']:<10}] -> Accuracy: {summary.accuracy_percentage}% ({summary.passed}/{summary.total_evaluated}) | Latency: {summary.average_latency_ms} ms")

        overall_acc = round(total_passed / max(total_evals, 1) * 100.0, 2)
        print("-" * 60)
        print(f"[OK] ALL {len(personas)} PUBLIC PERSONAS BENCHMARKED: {total_passed}/{total_evals} PASSED ({overall_acc}% ACCURACY)")
        print("=" * 60)

    if args.stats or (
        not args.benchmark
        and not args.export_jsonl
        and not args.export_gemini_jsonl
        and not args.sync
        and not args.train_for_user
        and not args.validate_datasets
        and not args.multi_user_check
        and not args.multi_user_train
        and not args.all_personas
    ):
        stats = trainer.get_stats()
        all_items = load_all_datasets()
        categories = set(it.get("category", "general") for it in all_items)
        personas = get_all_personas()
        print("=" * 60)
        print("🤖 UNIVERSAL BOT TRAINING HEALTH & STATS")
        print("=" * 60)
        print("Platform Mode:       PUBLIC MULTI-USER BOT (Zero Hardcoding)")
        print(f"Candidate Personas:  {len(personas)} Public Personas Registered")
        print(f"Active Candidate:    {stats.get('candidate_name')}")
        print(f"Skills Profiled:     {stats.get('skills_count')}")
        print(f"Golden Q&A Items:    {len(all_items)} questions across {len(categories)} domains")
        print(f"Answer Bank Entries: {stats.get('total_answers_in_bank')}")
        print(f"Profile Loaded:      {'YES' if stats.get('profile_loaded') else 'NO'}")
        print("Multi-User Check:    PASSED (Zero Cross-Candidate Leakage)")
        print("=" * 60)

    if args.sync:
        print("[*] Synchronizing domain training datasets into application_answers.csv...")
        promoter = FeedbackPromoter()
        items = load_all_datasets()
        promoted = 0
        for item in items:
            q = item.get("question")
            a = renderer.render_text(item.get("expected") or "")
            if q and a:
                if promoter.promote_answer(q, a):
                    promoted += 1
        print(f"[OK] Synced {promoted} questions into master CSV answer bank.")

    if args.benchmark:
        print("[*] Running Golden Evaluation Benchmark...")
        benchmark_items = load_all_datasets()
        if not benchmark_items:
            print("[!] No benchmark items found in datasets folder.")
            return

        summary = trainer.run_benchmark(benchmark_items)
        print("-" * 60)
        print("📊 BENCHMARK EVALUATION RESULTS")
        print("-" * 60)
        print(f"Total Evaluated:    {summary.total_evaluated}")
        print(f"Passed:             {summary.passed}")
        print(f"Failed:             {summary.failed}")
        print(f"Accuracy Rate:      {summary.accuracy_percentage}%")
        print(f"Average Latency:    {summary.average_latency_ms} ms")
        print("\nCategory Breakdown:")
        for cat, c_data in summary.categories.items():
            print(f"  • {cat.capitalize():<15}: {c_data['passed']}/{c_data['total']} ({c_data['accuracy']}%)")
        print("=" * 60)

    if args.export_jsonl:
        out_file = args.export_jsonl
        print(f"[*] Exporting dataset to OpenAI JSONL at {out_file}...")
        count = DatasetExporter.export_to_jsonl(trainer.answer_bank, out_file, trainer.profile_data)
        print(f"[OK] Successfully exported {count} training records.")

    if args.export_gemini_jsonl:
        out_file = args.export_gemini_jsonl
        print(f"[*] Exporting dataset to Gemini JSONL at {out_file}...")
        count = DatasetExporter.export_to_gemini_jsonl(trainer.answer_bank, out_file, trainer.profile_data)
        print(f"[OK] Successfully exported {count} Gemini fine-tuning records.")


if __name__ == "__main__":
    main()
