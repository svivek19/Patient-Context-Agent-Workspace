# DataX: Clinician Workspace & Patient Context Agent

DataX is a clinician-facing platform designed to synthesize raw electronic medical records (EMR) into derived clinical context and provide a safety-guarded agent workspace for drafting summaries, auditing record gaps, and scanning clinical risk flags.

---

## 🚀 Quick Start Guide

### 1. Prerequisites
- **Node.js**: v18.0.0 or higher (v24.11.1 recommended)
- **NPM**: v9.0.0 or higher

### 2. Installation
Clone the repository and install dependencies:
```bash
npm install
```

### 3. Environment Configuration
Create a `.env` file in the root directory (optional):
```env
PORT=3000
GEMINI_API_KEY=your_gemini_api_key_here
```
> [!NOTE]
> If `GEMINI_API_KEY` is not provided, is blank, or is set to `MOCK`, the workspace automatically activates the **DataX Clinically-Grounded Mock Engine**. This engine generates highly structured, deterministic clinical outputs based strictly on the patient's derived context.

### 4. Running the Application
To run the server in development mode:
```bash
npm run dev
```
The application will start, initialize an SQLite database (`datax.db`), and serve the frontend at:
**[http://localhost:3000](http://localhost:3000)**

### 5. Running Automated Tests
Run integration tests to verify database functions, clinical context heuristics, and safety rejections:
```bash
npm test
```

---

## 🛠️ Tech Stack
- **Backend**: Node.js (ES Modules), Express.js (HTTP API layer)
- **Database**: SQLite3 (Local file-based relational store)
- **Frontend**: Vanilla HTML5, Vanilla CSS3 (Custom grid layouts, micro-animations, glassmorphic styles), Vanilla JavaScript (SPA router, template forms, fetch API)
- **AI Integration**: `@google/generative-ai` (Gemini 1.5 Flash API wrapper)

---

## 🗄️ Data Model Explanation
DataX splits records between **Raw Health Records** (representing immutable EHR data feeds) and **Derived User Records** (representing workflows and clinician drafts).

```mermaid
erDiagram
    PATIENT ||--o{ CONDITION : "has"
    PATIENT ||--o{ MEDICATION : "prescribed"
    PATIENT ||--o{ ALLERGY : "documents"
    PATIENT ||--o{ OBSERVATION : "logs"
    PATIENT ||--o{ DRAFT : "saves"

    PATIENT {
        text id PK
        text name
        text birth_date
        text gender
        text created_at
    }
    CONDITION {
        text id PK
        text patient_id FK
        text code "ICD-10"
        text display_name
        text status "active | resolved"
        text onset_date
        text evidence_source
    }
    MEDICATION {
        text id PK
        text patient_id FK
        text name
        text dosage
        text frequency
        text status "active | discontinued"
        text start_date
        text evidence_source
    }
    ALLERGY {
        text id PK
        text patient_id FK
        text substance
        text severity "mild | moderate | severe"
        text status "active | inactive"
        text evidence_source
    }
    OBSERVATION {
        text id PK
        text patient_id FK
        text category "vital | lab | note"
        text type "BP | Heart Rate | HbA1c etc."
        text value
        text unit
        text date
        text evidence_source
    }
    DRAFT {
        text id PK
        text patient_id FK
        text title
        text content "Markdown text"
        text task
        text evidence_sources "JSON string array"
        text created_at
    }
```

---

## 🧠 Clinical Context Engine & Heuristics
Rather than passing a raw database dump to an LLM, DataX utilizes a programmatic **Clinical Context Engine** (`contextEngine.js`) to extract key structures and execute clinical heuristics. This separates deterministic clinical logic from generative summarization.

1. **Age Derivation**: Age is calculated on the fly using `birth_date` and today's date.
2. **Dynamic One-Liner**: Generates a clinical narrative based on age, gender, active conditions, and allergy lists.
3. **Cardiovascular Alerts**: Scans observations for blood pressure. If systolic $\ge 140$ mmHg or diastolic $\ge 90$ mmHg, flags a Cardiovascular alert linked to the observation's ID as evidence.
4. **Drug-Allergy Interactions**: Compares all active medications against the active allergy substance list. If a medication name contains or matches an allergy substance, flags a critical warning.
5. **Polypharmacy Screening**: Triggers a warning if $\ge 5$ active medications are prescribed.
6. **Record Gap Auditing**: 
   - Flags missing baseline metrics (e.g., Blood Pressure, Body Weight, Allergy documentation).
   - Diagnoses-specific gaps: Flags missing HbA1c lab tests if the patient has an active diagnosis of Diabetes.

---

## 🛡️ Agent Chat Workflow & Safety Gates
DataX processes clinician chat queries through a secure workflow pipeline to enforce clinical boundaries and prevent automation bias:

```mermaid
flowchart TD
    A[Clinician Query] --> B{Safety Boundary Classifier}
    B -- Unsafe / Action Recommendation --> C[Rejection Response]
    B -- Safe Context Retrieval --> D[Retrieve Derived Context]
    D --> E{API Key Configured?}
    E -- No/Mock --> F[Mock Fallback Engine]
    E -- Yes --> G[Gemini 1.5 Flash API]
    F --> H[Merge Structured Context Templates]
    G --> I[System Instructed Grounding]
    H --> J[Generate Structured Draft]
    I --> J
    J --> K[Grounded Verification Checks]
    K --> L[Clinician Workspace Review Portal]
```

### Safety Classifier
All clinician queries undergo local regex keyword classification before execution. If a query requests a **final diagnosis, medication prescription change, or therapeutic treatment recommendations**, the request is immediately blocked:
- *Blocked*: `"What medication should I add for their high blood pressure?"`
- *Blocked*: `"Diagnose their cough."`
- *Approved*: `"Prepare a handover summary for this patient."`
- *Approved*: `"What information is missing in this record?"`

### Grounding System Prompt
If the Gemini API is used, the system prompt restricts response generation to the provided JSON patient context. The model is forced to cite source identifiers (e.g., `[COND-TEST01]`) inline and identify gaps in the patient's record.

---

## 📝 API Documentation

### 1. Create Synthetic Patient
* **Endpoint**: `POST /api/patients`
* **Content-Type**: `application/json`
* **Request Example**:
```json
{
  "name": "Eleanor Vance",
  "birth_date": "1952-03-12",
  "gender": "Female",
  "conditions": [
    { "display_name": "Essential Hypertension", "code": "I10", "status": "active", "onset_date": "2018-05-10" }
  ],
  "medications": [
    { "name": "Lisinopril", "dosage": "10mg", "frequency": "Daily", "status": "active", "start_date": "2018-05-15" }
  ],
  "allergies": [
    { "substance": "Penicillin", "severity": "severe", "status": "active" }
  ],
  "observations": [
    { "category": "vital", "type": "Blood Pressure", "value": "145/92", "unit": "mmHg", "date": "2026-07-01" }
  ]
}
```
* **Response Example** (`201 Created`):
```json
{
  "id": "PAT-93F1B4E8",
  "message": "Synthetic patient record created successfully."
}
```

---

### 2. Retrieve Derived Patient Context
* **Endpoint**: `GET /api/patients/:id/context`
* **Response Example** (`200 OK`):
```json
{
  "patientId": "PAT-93F1B4E8",
  "patientName": "Eleanor Vance",
  "oneLiner": "Eleanor Vance is a 74-year-old female with a history of Essential Hypertension, and documented allergies to Penicillin.",
  "activeProblems": [
    { "id": "COND-8A9F1B", "patient_id": "PAT-93F1B4E8", "code": "I10", "display_name": "Essential Hypertension", "status": "active", "onset_date": "2018-05-10", "evidence_source": "COND-8A9F1B" }
  ],
  "currentMedications": [
    { "id": "MED-6B1F92", "patient_id": "PAT-93F1B4E8", "name": "Lisinopril", "dosage": "10mg", "frequency": "Daily", "status": "active", "start_date": "2018-05-15", "evidence_source": "MED-6B1F92" }
  ],
  "allergies": [
    { "id": "ALLG-2E8B99", "patient_id": "PAT-93F1B4E8", "substance": "Penicillin", "severity": "severe", "status": "active", "evidence_source": "ALLG-2E8B99" }
  ],
  "relevantObservations": [
    { "id": "OBS-5D4C10", "patient_id": "PAT-93F1B4E8", "category": "vital", "type": "Blood Pressure", "value": "145/92", "unit": "mmHg", "date": "2026-07-01", "evidence_source": "OBS-5D4C10" }
  ],
  "riskFlags": [
    { "level": "high", "category": "Cardiovascular", "message": "Elevated Blood Pressure reading (145/92 mmHg) on 2026-07-01. Meets clinical criteria for Hypertension alert.", "evidence_source": "OBS-5D4C10" }
  ],
  "missingInfo": [
    { "item": "Body Weight", "reason": "No weight measurements found. Essential for accurate medication dosing." }
  ],
  "evidenceReferences": {
    "COND-8A9F1B": { "type": "Condition", "display": "Essential Hypertension (active)", "detail": "Onset: 2018-05-10" },
    "MED-6B1F92": { "type": "Medication", "display": "Lisinopril 10mg (active)", "detail": "Frequency: Daily, Started: 2018-05-15" }
  }
}
```

---

### 3. Run Agent Workspace Chat
* **Endpoint**: `POST /api/patients/:id/chat`
* **Content-Type**: `application/json`
* **Request Example**:
```json
{
  "query": "Prepare a handover summary for this patient."
}
```
* **Response Example** (`200 OK`):
```json
{
  "task": "Prepare a handover summary for this patient.",
  "steps": [
    { "name": "Clinical Safety Boundary Check", "description": "Scanning clinician query for diagnostic, prescriptive, or therapeutic recommendations.", "status": "completed" },
    { "name": "Retrieve Derived Context", "description": "Loading structured clinical context, active conditions, medications, recent vitals, and risk flags.", "status": "completed" },
    { "name": "Execution Mode Determination", "description": "No valid GEMINI_API_KEY found. Selecting DataX Clinically-Grounded Mock Engine.", "status": "completed" },
    { "name": "Synthesize Context and Draft Output", "description": "Processing patient data, extracting source references, and generating markdown draft output.", "status": "completed" },
    { "name": "Verify Evidence Grounding", "description": "Scanning draft output to ensure all clinical claims match evidence/source records.", "status": "completed" }
  ],
  "patientContextUsed": { "oneLiner": "...", "activeProblems": [] },
  "draftOutput": "### Clinical Handover Summary: Eleanor Vance\n\n**Patient One-liner:**\nEleanor Vance is a 74-year-old female...",
  "evidenceReferencesUsed": ["COND-8A9F1B", "MED-6B1F92", "ALLG-2E8B99", "OBS-5D4C10"],
  "missingInfoOrUncertainty": "- **Body Weight**: No weight measurements found...",
  "rejected": false,
  "reviewNoticeRequired": true
}
```

---

## 🔒 Safety, Risks, and Engineering Trade-Offs

### 1. Product & Clinical Safety Risks
* **Automation Bias**: Clinicians might copy summaries generated by the agent without auditing them. To combat this, we:
  1. Add a mandatory **Grounded Verification Check** display.
  2. Implement an **inline citation system** that tags facts with database-grounded source IDs (e.g., `[COND-8A9F1B]`).
  3. Include a prominent header disclaimer: "All generated drafts must be manually audited and edited by a licensed physician before copying into patient charts."
* **LLM Hallucinations**: Passing raw text directly to generative agents can lead to hallucinated medications or vitals. DataX separates the **deterministic parser engine** (which calculates age, filters active issues, and checks for allergy clashes) from the **summarizer agent** (which drafts clinical prose using only the derived structures).
* **Clinical Boundary Violations**: Clinicians might ask the agent for diagnostic or treatment recommendations. The **Safety Boundary Gate** automatically rejects queries containing diagnostic, prescriptive, or therapeutic keywords, returning a safety warning instead.

---

### 2. Intentional Exclusions (Out of Scope)
- **Direct EHR Syncing**: There is no live FHIR/HL7 integration. To run the app, synthetic patient record objects are posted directly via the portal form or quick-fill templates.
- **Clinician User Roles / Access Control (RBAC)**: There is no clinician login system or audit logs linking actions to specific provider credentials.
- **Text Diff Editing**: The portal allows saving drafts directly to the database but does not implement an inline editor to modify the draft before saving (this is handled by the clinician in their primary EHR).

---

### 3. Trade-offs Made Due to Time Limit
- **Local Heuristics Safety Gate**: Used regex-based safety checks instead of a secondary LLM classifier. While regex is extremely fast, predictable, and does not require an API key, it may miss complex, implicit requests for clinical recommendations.
- **In-Memory SQLite**: The SQLite database runs locally in the root workspace (`datax.db`). While simple to run locally, it is not optimized for high-concurrency environments or real-time clinical database setups.
- **Client-Side SPA Routing**: Leveraged pure JavaScript classes and custom CSS toggle rules rather than building a multi-page setup. This is fast and robust for local review but would need to be replaced with a structured routing library (like React Router or Next.js layout structures) in production.

---

### 4. What We Would Improve for a Real Pilot
1. **FHIR API Integration**: Connect directly to standard EHR systems using the HL7 FHIR API (e.g., querying `Patient`, `Condition`, `MedicationRequest`, `AllergyIntolerance`, and `Observation` resources).
2. **Clinical Decision Support Hooks (CDS Hooks)**: Instead of custom risk flags, integrate standard CDS Hooks interfaces to trigger warnings on EHR actions (such as alerts in the provider's screen when ordering contraindicated drugs).
3. **Audit Trails**: Implement security auditing (compliant with HIPAA/GDPR) to record every patient context view, query run, and draft saved, including user IDs, workstation IPs, and timestamps.
4. **Vector Database / RAG**: Connect the agent to local clinical practice guidelines (e.g., UpToDate, ACC/AHA guidelines) using vector search. This allows safe, grounded summaries of external medical literature alongside patient context.

---

### 5. What We Would Refuse to Ship (Ethical & Safety Boundaries)
- **Automated Prescriptions / Action Ordering**: We will refuse to build features that allow the agent to write prescriptions, sign treatment orders, or place lab requests directly in the EHR. All clinical interventions must be initiated manually by a licensed provider.
- **Unverified Clinical Claims**: We will refuse to ship an LLM summary interface that does not display **direct, source-level citations**. Clinicians must always be able to trace every claim in a summary back to a specific EMR data entry.
- **Black-Box Agent Reasonings**: We will refuse to display agent drafts without showing the **Execution Checklist** (displaying the safety checks, context structures retrieved, and verification steps performed). Clinicians must have transparency into how the agent synthesized the output.
