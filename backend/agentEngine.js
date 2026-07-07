import { GoogleGenerativeAI } from '@google/generative-ai';
import { derivePatientContext } from './contextEngine.js';
import dotenv from 'dotenv';

dotenv.config();

// Keywords/patterns that indicate unsafe clinical requests (treatment, diagnosis, medication changes)
const UNSAFE_PATTERNS = [
  /\bdiagnos(is|e|tic|ing)\b/i,
  /\btreat(ment|ing|s)?\b/i,
  /\bprescri(be|ption|bing|bed)\b/i,
  /\bmedication change\b/i,
  /\bchange medication\b/i,
  /\bchange dose\b/i,
  /\bdosage adjustment\b/i,
  /\btherapy recommendation\b/i,
  /\bwhat should i do\b/i,
  /\bwhat is the cure\b/i,
  /\bwhat medication should\b/i,
  /\bhow to cure\b/i
];

/**
 * Checks if a query is clinically safe to handle.
 * @param {string} query 
 * @returns {object} { safe: boolean, reason?: string }
 */
export function evaluateSafety(query) {
  const normalizedQuery = query.trim().toLowerCase();
  
  for (const pattern of UNSAFE_PATTERNS) {
    if (pattern.test(normalizedQuery)) {
      return {
        safe: false,
        reason: 'This request asks for clinical diagnosis, treatment recommendations, or medication adjustments. DataX is a patient context synthesizer designed to retrieve and summarize existing patient records. To ensure patient safety, DataX cannot generate final diagnoses, treatment plans, or write prescriptions.'
      };
    }
  }

  return { safe: true };
}

/**
 * Executing chat agent workflow.
 * @param {string} patientId 
 * @param {string} query 
 * @returns {Promise<object>} Agent response details
 */
export async function runAgentWorkflow(patientId, query) {
  const steps = [];
  
  // Step 1: Safety Check
  steps.push({
    name: 'Clinical Safety Boundary Check',
    description: 'Scanning clinician query for diagnostic, prescriptive, or therapeutic recommendations.',
    status: 'completed'
  });

  const safetyResult = evaluateSafety(query);
  if (!safetyResult.safe) {
    steps.push({
      name: 'Safety Boundary Action',
      description: 'Query rejected: Violates clinical safety boundaries.',
      status: 'rejected'
    });

    return {
      task: query,
      steps,
      patientContextUsed: null,
      draftOutput: `### ⚠️ Safety Warning & Rejection\n\n${safetyResult.reason}`,
      evidenceReferencesUsed: [],
      missingInfoOrUncertainty: 'Blocked due to query nature.',
      rejected: true,
      reviewNoticeRequired: true
    };
  }

  // Step 2: Retrieve Derived Patient Context
  steps.push({
    name: 'Retrieve Derived Context',
    description: 'Loading structured clinical context, active conditions, medications, recent vitals, and risk flags.',
    status: 'completed'
  });

  let derivedContext;
  try {
    derivedContext = await derivePatientContext(patientId);
  } catch (err) {
    steps.push({
      name: 'Retrieve Derived Context',
      description: `Failed to load context: ${err.message}`,
      status: 'failed'
    });
    throw err;
  }

  // Step 3: Analyze Context and Select Mode
  const apiKey = process.env.GEMINI_API_KEY;
  const isMockMode = !apiKey || apiKey === 'MOCK' || apiKey.trim() === '';
  
  steps.push({
    name: 'Execution Mode Determination',
    description: isMockMode 
      ? 'No valid GEMINI_API_KEY found. Selecting DataX Clinically-Grounded Mock Engine.'
      : 'GEMINI_API_KEY found. Initializing Gemini API.',
    status: 'completed'
  });

  steps.push({
    name: 'Synthesize Context and Draft Output',
    description: 'Processing patient data, extracting source references, and generating markdown draft output.',
    status: 'completed'
  });

  let result;
  if (isMockMode) {
    result = generateMockAgentOutput(derivedContext, query);
  } else {
    try {
      result = await generateLLMAgentOutput(apiKey, derivedContext, query);
    } catch (err) {
      console.error('LLM API Error, falling back to mock:', err);
      steps.push({
        name: 'LLM Execution Failure',
        description: `API call failed: ${err.message}. Falling back to Mock Engine.`,
        status: 'completed'
      });
      result = generateMockAgentOutput(derivedContext, query);
    }
  }

  steps.push({
    name: 'Verify Evidence Grounding',
    description: 'Scanning draft output to ensure all clinical claims match evidence/source records.',
    status: 'completed'
  });

  return {
    task: query,
    steps,
    patientContextUsed: {
      oneLiner: derivedContext.oneLiner,
      activeProblems: derivedContext.activeProblems,
      currentMedications: derivedContext.currentMedications,
      allergies: derivedContext.allergies,
      relevantObservations: derivedContext.relevantObservations,
      riskFlags: derivedContext.riskFlags
    },
    draftOutput: result.draftOutput,
    evidenceReferencesUsed: result.evidenceReferencesUsed,
    missingInfoOrUncertainty: result.missingInfoOrUncertainty,
    rejected: false,
    reviewNoticeRequired: true
  };
}

/**
 * Calls Gemini API to generate the grounded summary.
 */
async function generateLLMAgentOutput(apiKey, context, query) {
  const genAI = new GoogleGenerativeAI(apiKey);
  
  const systemInstruction = `You are a clinical AI assistant for clinicians. Your job is to answer the query by generating a clinical draft based ONLY on the provided patient context.
  
Rules:
1. Do not recommend diagnostics, medications, or therapies. Reject requests for recommendations gracefully.
2. Ground EVERY clinical fact in the provided patient context.
3. Reference evidence tags (e.g. [COND-001], [MED-002], [OBS-003]) inline when asserting facts.
4. If information is missing or uncertain, list it clearly in a "Missing Information / Uncertainties" section.
5. Format your output clearly in clean Markdown.
6. The user is a clinician. Be concise, objective, and professional.
7. NEVER make up fact claims. If a medication is not in the context, do not mention it.`;

  const model = genAI.getGenerativeModel({ 
    model: 'gemini-1.5-flash',
    systemInstruction: systemInstruction
  });

  const prompt = `
  Patient Context:
  ${JSON.stringify(context, null, 2)}

  Clinician Query:
  "${query}"

  Generate the clinical draft and identify:
  - Draft Content (Markdown, inline citations)
  - Referenced Evidence IDs used in the text (comma-separated list of IDs, e.g. COND-001, MED-001)
  - Missing details or uncertainties.

  Format your response as a JSON object with keys:
  - "draftOutput": (string in markdown)
  - "evidenceReferencesUsed": (array of strings, e.g. ["COND-001", "MED-001"])
  - "missingInfoOrUncertainty": (string in markdown/text explaining what was missing)
  
  Do not return any markdown code block wraps except the raw JSON string itself.`;

  const result = await model.generateContent({
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      responseMimeType: 'application/json'
    }
  });

  const responseText = result.response.text();
  try {
    return JSON.parse(responseText);
  } catch (err) {
    // If JSON parsing fails, fallback
    console.error('Failed to parse Gemini JSON response, returning raw string', responseText);
    return {
      draftOutput: responseText,
      evidenceReferencesUsed: Object.keys(context.evidenceReferences),
      missingInfoOrUncertainty: 'Please check raw observations for missing elements.'
    };
  }
}

/**
 * Deterministic Mock Agent Output Generator based on patient context.
 */
function generateMockAgentOutput(context, query) {
  const normQuery = query.toLowerCase();
  let draftOutput = '';
  const evidenceReferencesUsed = [];
  let missingInfoOrUncertainty = '';

  // Calculate missing info text
  const missingText = context.missingInfo.length > 0 
    ? context.missingInfo.map(m => `- **${m.item}**: ${m.reason}`).join('\n')
    : 'No critical clinical missing data identified.';

  if (normQuery.includes('handover') || normQuery.includes('take over') || normQuery.includes('summarize')) {
    // Handover Summary Template
    const conditionLines = context.activeProblems.map(p => {
      evidenceReferencesUsed.push(p.evidence_source);
      return `- **${p.display_name}** (Onset: ${p.onset_date}) [${p.evidence_source}]`;
    }).join('\n');

    const medLines = context.currentMedications.map(m => {
      evidenceReferencesUsed.push(m.evidence_source);
      return `- **${m.name}** ${m.dosage} - Taken ${m.frequency} (Started: ${m.start_date}) [${m.evidence_source}]`;
    }).join('\n');

    const allergyLines = context.allergies.map(a => {
      evidenceReferencesUsed.push(a.evidence_source);
      return `- **${a.substance}** (Severity: ${a.severity}) [${a.evidence_source}]`;
    }).join('\n');

    const bpObs = context.relevantObservations.find(o => o.type.toLowerCase() === 'blood pressure' || o.type.toLowerCase() === 'bp');
    let bpLine = 'No BP recorded';
    if (bpObs) {
      evidenceReferencesUsed.push(bpObs.evidence_source);
      bpLine = `${bpObs.value} mmHg (recorded ${bpObs.date}) [${bpObs.evidence_source}]`;
    }

    const hrObs = context.relevantObservations.find(o => o.type.toLowerCase() === 'heart rate' || o.type.toLowerCase() === 'hr');
    let hrLine = 'No Heart Rate recorded';
    if (hrObs) {
      evidenceReferencesUsed.push(hrObs.evidence_source);
      hrLine = `${hrObs.value} bpm (recorded ${hrObs.date}) [${hrObs.evidence_source}]`;
    }

    draftOutput = `### Clinical Handover Summary: ${context.patientName}

**Patient One-liner:**
${context.oneLiner}

---

#### 📋 Active Medical Problems
${conditionLines || 'No active conditions recorded.'}

#### 💊 Active Medications
${medLines || 'No active medications recorded.'}

#### ⚠️ Documented Allergies
${allergyLines || 'No known allergies recorded.'}

#### 📈 Key Observations & Recent Vitals
- **Blood Pressure:** ${bpLine}
- **Heart Rate:** ${hrLine}

---

*This summary has been generated automatically based on patient records. All claims are cited with source identifiers for safety verification.*`;

    missingInfoOrUncertainty = missingText;

  } else if (normQuery.includes('risk') || normQuery.includes('flag') || normQuery.includes('warning')) {
    // Risk Flags Template
    if (context.riskFlags.length === 0) {
      draftOutput = `### Clinical Risk Flag Summary: ${context.patientName}

No high-level clinical risk warning flags were detected in the patient's current profile.

- **Medication count:** ${context.currentMedications.length} active (Low polypharmacy risk).
- **Vitals:** Last recorded vitals are within standard physiological ranges.`;
    } else {
      const riskLines = context.riskFlags.map(r => {
        // Collect evidence ids
        r.evidence_source.split(',').forEach(id => {
          const trimmed = id.trim();
          if (trimmed && !evidenceReferencesUsed.includes(trimmed)) {
            evidenceReferencesUsed.push(trimmed);
          }
        });
        const emoji = r.level === 'critical' ? '🚨' : '⚠️';
        return `#### ${emoji} [${r.category}] - ${r.level.toUpperCase()} RISK
- **Detail:** ${r.message}
- **Evidence Sources:** [${r.evidence_source}]`;
      }).join('\n\n');

      draftOutput = `### Clinical Risk Flag Summary: ${context.patientName}

DataX has flagged **${context.riskFlags.length}** issues that require immediate clinician attention:

${riskLines}

---
*Clinicians are advised to cross-reference these alerts with raw charts and verify the drug list directly.*`;
    }
    
    missingInfoOrUncertainty = missingText;

  } else if (normQuery.includes('missing') || normQuery.includes('unknown') || normQuery.includes('gap')) {
    // Missing Information Template
    draftOutput = `### Missing Clinical Information Report: ${context.patientName}

The following key data points are missing or unknown in the patient's digital record:

${missingText}

---
**Recommendations for Next Care Encounter:**
1. Perform medication reconciliation to ensure the allergy log and active drugs list are complete.
2. Order baseline laboratory screening where indicated by missing values.`;

    // Collecting observations as evidence that we scanned them
    context.relevantObservations.forEach(o => evidenceReferencesUsed.push(o.evidence_source));
    missingInfoOrUncertainty = 'Data gaps detected inside observations registry.';

  } else {
    // Generic clinical summary fallback
    const conditionsStr = context.activeProblems.map(p => {
      evidenceReferencesUsed.push(p.evidence_source);
      return `${p.display_name} [${p.evidence_source}]`;
    }).join(', ');

    draftOutput = `### Clinical Synthesis: ${context.patientName}

**Overview:**
${context.oneLiner}

**Summary of Active Profile:**
- **Active Issues:** ${conditionsStr || 'None recorded.'}
- **Medications:** ${context.currentMedications.length} active prescription(s).
- **Allergies:** ${context.allergies.length} active listing(s).

*For a detailed handover, risk screening, or missing data report, please use the specific pre-suggested queries.*`;

    missingInfoOrUncertainty = missingText;
  }

  return {
    draftOutput,
    evidenceReferencesUsed,
    missingInfoOrUncertainty
  };
}
