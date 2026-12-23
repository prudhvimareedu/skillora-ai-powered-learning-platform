# Skillora – AI-Powered Learning and Career Development Platform

> **Learn. Improve. Achieve.**
>
> Skillora is a full-stack AI-powered learning and career development platform designed to help students and job seekers improve their skills, prepare for interviews, analyze resumes, and enhance productivity using Artificial Intelligence.

[![Live Demo](https://img.shields.io/badge/Live-Demo-success?style=for-the-badge)](https://skillora-frontend-pofi.onrender.com)
[![Backend API](https://img.shields.io/badge/Backend-FastAPI-009688?style=for-the-badge)](https://skillora-backend-ab7r.onrender.com)
[![Python](https://img.shields.io/badge/Python-3.11-blue?style=for-the-badge&logo=python)](https://www.python.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react)](https://react.dev/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688?style=for-the-badge&logo=fastapi)](https://fastapi.tiangolo.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Database-4169E1?style=for-the-badge&logo=postgresql)](https://www.postgresql.org/)
[![Gemini AI](https://img.shields.io/badge/Google-Gemini_AI-8E75B2?style=for-the-badge&logo=google)](https://ai.google.dev/)

---

## 🌐 Live Application

### Frontend

**Skillora – Live Website**

https://skillora-frontend-pofi.onrender.com

### Backend

**FastAPI Backend**

https://skillora-backend-ab7r.onrender.com

**API Health Check**

https://skillora-backend-ab7r.onrender.com/api/health

The application is deployed using Render, with a React frontend, FastAPI backend, and PostgreSQL production database.

> **Note:** Skillora provides separate user and administrator authentication. Visitors can register and access the available learning tools through their own accounts.

---

# 🚀 Project Overview

Students and job seekers frequently face challenges when preparing for their careers:

- Difficulty improving resumes for job applications.
- Limited access to personalized interview preparation.
- Time-consuming reading and summarization of learning materials.
- Difficulty getting immediate answers to learning-related questions.
- Lack of a centralized platform for career preparation.

Skillora addresses these challenges by bringing multiple AI-powered tools into a single platform.

The platform integrates Google's Gemini AI with a modern full-stack architecture to provide interactive, intelligent, and accessible learning experiences.

The goal is to make AI-powered career development tools easier to access through one unified application.

---

# ✨ Key Features

| Feature | Description |
|---|---|
| 🤖 AI Chat Assistant | Interactive AI-powered conversations and learning assistance |
| 📄 AI Resume Analyzer | Analyzes resumes and provides AI-generated improvement suggestions |
| 📝 AI Text Summarizer | Converts lengthy text into concise summaries |
| 🎯 AI Interview Preparation | Helps users prepare for interviews with AI assistance |
| 🔐 User Authentication | Secure registration, login, and logout |
| 🌐 Google OAuth | Google-based authentication integration |
| 👤 User Profile | Manage personal account information |
| 📊 Usage Tracking | Tracks usage of AI tools according to subscription limits |
| 💎 Subscription Management | Multiple subscription plans and usage limits |
| 🛠️ Admin Dashboard | Centralized administrator management interface |
| 👥 User Management | View and manage registered users |
| 📈 Admin Analytics | Monitor platform activity and usage |
| 💳 Transaction Management | View subscription transaction records |
| 📩 Contact Enquiries | Manage user enquiries and administrator replies |
| 🔒 Role-Based Access | Separate access permissions for users and administrators |
| 🌙 Theme Support | Dark and light interface themes |
| 📱 Responsive UI | Designed for desktop and mobile browsers |

---

# 🧩 System Architecture

Skillora follows a full-stack client-server architecture.

```text
                    USERS
                      │
                      ▼
           ┌─────────────────────┐
           │   React Frontend    │
           │                     │
           │  Authentication     │
           │  AI Tools           │
           │  User Dashboard     │
           │  Admin Dashboard    │
           └──────────┬──────────┘
                      │
                 REST APIs
                      │
                      ▼
           ┌─────────────────────┐
           │   FastAPI Backend   │
           │                     │
           │ Authentication      │
           │ Business Logic      │
           │ AI Integration      │
           │ Subscription Logic  │
           │ Admin Services      │
           └───────┬─────┬───────┘
                   │     │
          ┌────────┘     └──────────┐
          ▼                         ▼
  ┌───────────────┐        ┌────────────────┐
  │ Google Gemini │        │ PostgreSQL     │
  │ AI Services   │        │ Supabase       │
  └───────────────┘        └────────────────┘
                   │
                   ▼
          ┌──────────────────┐
          │ Render Deployment│
          │                  │
          │ Frontend         │
          │ Backend          │
          └──────────────────┘
```

---

# 🤖 AI-Powered Tools

## 1. AI Chat Assistant

An interactive AI assistant designed to help users with learning, technical questions, explanations, and general productivity.

### Capabilities

- AI-powered conversational responses.
- Interactive question-and-answer experience.
- Learning assistance.
- Technical concept explanations.
- Natural language interaction.

The assistant uses Google's Gemini AI through the backend integration.

## 2. AI Resume Analyzer

An AI-powered resume analysis tool designed to help students and job seekers improve their resumes.

### Capabilities

- Resume content analysis.
- Identification of strengths and weaknesses.
- AI-generated improvement recommendations.
- Suggestions for improving professional descriptions.
- Career-oriented feedback.

The objective is to help users present their qualifications more effectively.

> Resume analysis suggestions are AI-generated guidance and are not guaranteed ATS scores or hiring outcomes.

## 3. AI Text Summarizer

A productivity tool that transforms lengthy text into concise and understandable summaries.

### Capabilities

- Text summarization.
- Extraction of important information.
- Reduction of lengthy content.
- Improved readability.
- Support for learning and productivity workflows.

## 4. AI Interview Preparation

An AI-powered interview preparation tool designed to assist candidates in preparing for technical and professional interviews.

### Capabilities

- Interview preparation assistance.
- AI-generated interview questions.
- Interview answer evaluation.
- Feedback and improvement suggestions.
- Support for technical and career-related preparation.

---

# 🔐 Authentication and Security

Skillora implements an authentication system with separate user and administrator access.

### Authentication Features

- User registration.
- Email/password authentication.
- Administrator authentication.
- Google OAuth integration.
- Password hashing.
- JWT-based authentication.
- Access and refresh token handling.
- Password recovery functionality.
- Role-based authorization.

### Administrator Access

The application provides a separate administrator login interface.

Administrators can access authorized management features through the Admin Dashboard.

Security-sensitive operations are handled by the backend.

---

# 💎 Subscription Management

Skillora includes a subscription management system with multiple plans and usage limits.

### Subscription Plans

| Plan | Price |
|---|---:|
| Free | ₹0 |
| Starter | ₹9 |
| Pro | ₹19 |
| Premium | ₹39 |

### Subscription Features

- Multiple subscription tiers.
- Plan-based AI usage limits.
- Usage tracking.
- Subscription management.
- Transaction history.
- Administrator subscription monitoring.

> The currently implemented subscription workflow uses simulated payment records. Live payment gateway processing should be treated as a future integration until a real payment provider is configured and verified.

---

# 🛠️ Admin Dashboard

Skillora includes a dedicated administrative dashboard for managing the platform.

### Dashboard Sections

| Section | Description |
|---|---|
| Overview | Platform statistics and dashboard summaries |
| User Management | View and manage registered users |
| Subscriptions | Monitor available plans and subscribers |
| Transactions | View subscription transaction records |
| Analytics | Monitor application activity |
| Contact Enquiries | Review and manage user enquiries |
| Admin Replies | Respond to submitted enquiries |
| System Health | Monitor backend and database status |
| Settings | Manage available administrative settings |

The administrator interface uses role-based authorization to protect administrative functionality.

---

# 🗄️ Database Architecture

Skillora uses PostgreSQL for its production database.

### Database Responsibilities

- User account information.
- Authentication-related records.
- User profile information.
- Subscription information.
- Usage tracking.
- Transaction records.
- Contact enquiries.
- Administrative information.

### Production Database

**Supabase PostgreSQL**

The FastAPI backend communicates with the production database to manage application data.

Local development can use SQLite depending on the configured database environment.

---

# ⚙️ Backend

The backend is developed using FastAPI and Python.

### Backend Technologies

- Python 3.11
- FastAPI
- SQLAlchemy
- Pydantic
- PostgreSQL
- SQLite for local development
- JWT Authentication
- Google OAuth
- Gemini AI API
- RESTful APIs

### Backend Responsibilities

- Authentication and authorization.
- AI API integration.
- Resume analysis workflows.
- Text summarization.
- Interview preparation.
- Subscription and usage management.
- Administrative operations.
- Database interaction.
- API request validation.

---

# 🖥️ Frontend

The frontend is developed using React.

### Frontend Technologies

- React.js
- JavaScript
- HTML5
- CSS3
- React Hooks
- REST API integration

### Frontend Features

- Responsive application layout.
- Authentication pages.
- User dashboard.
- AI tool interfaces.
- Profile management.
- Subscription pages.
- Administrator dashboard.
- Dark and light themes.
- API-connected application workflows.

---

# 🔌 API Integration

The React frontend communicates with the FastAPI backend through REST APIs.

The backend also integrates with Google Gemini AI for AI-powered functionality.

### Main API Categories

| Category | Responsibility |
|---|---|
| Authentication | Registration, login, logout and token management |
| User | Profile and account management |
| AI Assistant | Conversational AI requests |
| Resume Analyzer | Resume analysis |
| Text Summarizer | Text summarization |
| Interview Preparation | Interview assistance and evaluation |
| Subscriptions | Plan and usage management |
| Transactions | Subscription transaction records |
| Admin | Administrative management |
| Enquiries | Contact messages and replies |
| System Health | Backend and database monitoring |

For the complete endpoint list, refer to the deployed backend and its available API documentation.

---

# 🗂️ Project Structure

```text
skillora-ai-powered-learning-platform/
│
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── config.py
│   │   ├── database.py
│   │   ├── models/
│   │   ├── routers/
│   │   ├── services/
│   │   └── ...
│   │
│   ├── scripts/
│   ├── requirements.txt
│   └── ...
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── services/
│   │   ├── assets/
│   │   └── ...
│   │
│   ├── package.json
│   └── ...
│
└── README.md
```

> The structure above is a high-level representation. Refer to the actual repository for the complete folder and file organization.

---

# 🚀 Local Installation and Setup

## Prerequisites

- Python 3.11+
- Node.js 18+
- npm
- Git
- Google Gemini API key

## 1. Clone the Repository

```bash
git clone https://github.com/prudhvimareedu/skillora-ai-powered-learning-platform.git

cd skillora-ai-powered-learning-platform
```

## 2. Configure the Backend

```bash
cd backend

python -m venv venv
```

Activate the virtual environment.

**Windows PowerShell:**

```powershell
.\venv\Scripts\Activate.ps1
```

Install dependencies:

```bash
pip install -r requirements.txt
```

Configure the backend environment variables using your local `.env` file.

Example configuration:

```env
DATABASE_URL=sqlite:///./skillora_dev.db
SECRET_KEY=your_local_secret_key
GEMINI_API_KEY=your_gemini_api_key
```

Use the actual environment variable names expected by the application configuration.

Never commit `.env` files or production secrets to GitHub.

Start the backend:

```bash
python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Backend:

```text
http://localhost:8000
```

## 3. Configure the Frontend

Open another terminal:

```bash
cd frontend

npm install
```

Configure the frontend environment according to the actual API configuration.

Example:

```env
VITE_API_URL=http://localhost:8000
```

Start the frontend:

```bash
npm run dev
```

Frontend:

```text
http://localhost:5173
```

---

# ☁️ Production Deployment

Skillora is deployed using Render.

### Frontend

```text
React Application
       │
       ▼
Render Static Site
```

Live URL:

https://skillora-frontend-pofi.onrender.com

### Backend

```text
FastAPI Application
       │
       ▼
Render Web Service
```

Live URL:

https://skillora-backend-ab7r.onrender.com

### Database

```text
FastAPI Backend
       │
       ▼
Supabase PostgreSQL
```

### AI Integration

```text
FastAPI Backend
       │
       ▼
Google Gemini API
```

Environment-specific configuration keeps local development and production deployment separate.

---

# 🧪 Application Testing

The application includes functionality that can be tested through its user and administrator interfaces.

### User Workflow

1. Open the Skillora website.
2. Register a new account.
3. Log in.
4. Access the user dashboard.
5. Explore the four AI tools.
6. Review profile and subscription information.
7. Test logout and subsequent login.

### Administrator Workflow

1. Open the administrator login page.
2. Authenticate using an authorized administrator account.
3. Access the admin dashboard.
4. Review user management.
5. Review subscription information and transactions.
6. Check analytics.
7. Manage contact enquiries.
8. Inspect system health.

---

# 🎯 Why Skillora?

Traditional learning and career preparation often require using several different applications for different tasks.

Skillora brings these workflows together in a single AI-powered platform.

Instead of switching between separate tools for conversational assistance, resume improvement, summarization, and interview preparation, users can access these capabilities through one application.

The project demonstrates the practical integration of:

- Full-stack web development.
- Generative AI.
- REST API development.
- Authentication and authorization.
- Relational database management.
- Subscription and usage management.
- Cloud deployment.
- Administrative application design.

---

# 🔬 Technical Highlights

Skillora combines multiple software engineering concepts:

| Area | Implementation |
|---|---|
| Full-Stack Development | React + FastAPI |
| Generative AI | Google Gemini API |
| Authentication | JWT and Google OAuth |
| Authorization | Role-based access |
| Database | PostgreSQL and SQLAlchemy |
| API Architecture | RESTful APIs |
| Subscription Management | Plan-based usage tracking |
| Deployment | Render |
| Production Database | Supabase PostgreSQL |
| Administration | Dedicated Admin Dashboard |

---

# 📈 Future Enhancements

Potential future improvements include:

- Real payment gateway integration.
- PDF and document-based learning workflows.
- Advanced resume scoring and job-description matching.
- Personalized learning recommendations.
- AI-powered learning roadmaps.
- Interview performance analytics.
- Saved AI conversation history.
- Subscription invoices and renewal management.
- Email notifications.
- Advanced platform analytics.
- Custom domain integration.
- Automated testing and CI/CD.
- Improved monitoring and observability.

---

# 👨‍💻 Author

**Prudhvi Raju Mareedu**

B.Tech – Information Technology  
Prasad V. Potluri Siddhartha Institute of Technology, Vijayawada.

### Developer Profiles

- **GitHub:** https://github.com/prudhvimareedu
- **LinkedIn:** https://linkedin.com/in/prudhvi-mareedu-a79173314/

---

# ⭐ Project Links

| Resource | Link |
|---|---|
| Live Application | https://skillora-frontend-pofi.onrender.com |
| Backend | https://skillora-backend-ab7r.onrender.com |
| GitHub Repository | https://github.com/prudhvimareedu/skillora-ai-powered-learning-platform |

---

## ⭐ Support the Project

If you find Skillora interesting, consider giving the repository a ⭐ on GitHub.

Feedback, suggestions, and contributions are welcome!

**Skillora – Learn. Improve. Achieve.**
