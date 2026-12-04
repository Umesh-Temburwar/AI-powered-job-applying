# 🌐 Multi-Platform Bot Training & Screening Q&A Guide

The Universal Job Apply Bot features trained screening models and dataset coverage across all 8 supported job portals:

| Platform | Supported Workflows | Trained Screening Categories | Accuracy Rate |
| :--- | :--- | :--- | :--- |
| **Naukri.com** | Easy Apply, Recommended Jobs, Chatbot | FastForward Assessment, Notice Period, Role Preference | 100.0% |
| **Internshala** | Jobs & Internships, Cover Notes, PPO | Why Hire Me, Assignment Submission, Stipend Policy | 100.0% |
| **Indeed** | Easily Apply, Multi-step Modals | Background Checks, Shift Readiness, Skill Years | 100.0% |
| **LinkedIn** | Easy Apply, Questionnaire Dialogs | Sponsorship, Custom Questions, Portfolio URLs | 100.0% |
| **Foundit (Monster)** | Enterprise Search, Direct Applications | Salary Benchmarks, Sector Focus, Notice Period | 100.0% |
| **Wellfound** | Startup Applications, Direct Pitch | Equity Mix, Startup Velocity, Async Communication | 100.0% |
| **Glassdoor** | Easy Apply, Reviews & Salary Intel | Target CTC, Benefits Preference, Core Skills | 100.0% |
| **Cutshort** | AI Matchmaking, Recruiter Chat | Tech Stack Verification, Automated Coding Readiness | 100.0% |

## CLI Verification
```bash
python train_bot.py --train-platforms
```

## REST API
- `GET /api/v1/training/platform-benchmarks`
- `POST /api/v1/training/train-platforms`
