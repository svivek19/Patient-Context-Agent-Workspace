import * as db from './db.js';

// Helper to calculate age from date of birth
function calculateAge(birthDateString) {
  try {
    const birthDate = new Date(birthDateString);
    if (isNaN(birthDate.getTime())) return 'unknown age';
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const m = today.getMonth() - birthDate.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }
    return age;
  } catch (e) {
    return 'unknown age';
  }
}

/**
 * Derives clinical context for a patient based on raw database entries.
 * @param {string} patientId 
 * @returns {Promise<object>} Derived clinical context
 */
export async function derivePatientContext(patientId) {
  // 1. Fetch raw data from database
  const patient = await db.get('SELECT * FROM patients WHERE id = ?', [patientId]);
  if (!patient) {
    throw new Error(`Patient with ID ${patientId} not found.`);
  }

  const conditions = await db.query('SELECT * FROM conditions WHERE patient_id = ?', [patientId]);
  const medications = await db.query('SELECT * FROM medications WHERE patient_id = ?', [patientId]);
  const allergies = await db.query('SELECT * FROM allergies WHERE patient_id = ?', [patientId]);
  const observations = await db.query('SELECT * FROM observations WHERE patient_id = ?', [patientId]);

  // 2. Filter active entries
  const activeProblems = conditions.filter(c => c.status === 'active');
  const activeMeds = medications.filter(m => m.status === 'active');
  const activeAllergies = allergies.filter(a => a.status === 'active');

  // Group observations by type and get the most recent one for each type
  const latestObservations = [];
  const obsGroups = {};
  for (const obs of observations) {
    if (!obsGroups[obs.type] || new Date(obs.date) > new Date(obsGroups[obs.type].date)) {
      obsGroups[obs.type] = obs;
    }
  }
  for (const key in obsGroups) {
    latestObservations.push(obsGroups[key]);
  }

  // 3. Derive age and one-liner
  const age = calculateAge(patient.birth_date);
  const ageText = typeof age === 'number' ? `${age}-year-old` : 'age unknown';
  const problemListText = activeProblems.length > 0 
    ? activeProblems.map(p => p.display_name).join(', ')
    : 'no active conditions';
  const allergyText = activeAllergies.length > 0
    ? `documented allergies to ${activeAllergies.map(a => a.substance).join(', ')}`
    : 'no documented allergies';
  
  const oneLiner = `${patient.name} is a ${ageText} ${patient.gender.toLowerCase()} with a history of ${problemListText}, and ${allergyText}.`;

  // 4. Run programmatic Risk Flag heuristics
  const riskFlags = [];

  // BP Check: Alert if systolic >= 140 or diastolic >= 90
  const bpObs = latestObservations.find(o => o.type.toLowerCase() === 'blood pressure' || o.type.toLowerCase() === 'bp');
  if (bpObs) {
    const match = bpObs.value.match(/(\d+)\/(\d+)/);
    if (match) {
      const systolic = parseInt(match[1], 10);
      const diastolic = parseInt(match[2], 10);
      if (systolic >= 140 || diastolic >= 90) {
        riskFlags.push({
          level: 'high',
          category: 'Cardiovascular',
          message: `Elevated Blood Pressure reading (${bpObs.value} mmHg) on ${bpObs.date}. Meets clinical criteria for Hypertension alert.`,
          evidence_source: bpObs.evidence_source
        });
      }
    }
  }

  // Drug-Allergy interaction check
  for (const med of activeMeds) {
    for (const allergy of activeAllergies) {
      const substance = allergy.substance.toLowerCase();
      const medName = med.name.toLowerCase();
      // Check if med name matches or contains substance (e.g. penicillin allergy vs penicillin medication)
      if (medName.includes(substance) || substance.includes(medName)) {
        riskFlags.push({
          level: 'critical',
          category: 'Drug-Allergy Conflict',
          message: `Active medication safety warning: Patient is prescribed '${med.name}' but has a documented allergy to '${allergy.substance}' (Severity: ${allergy.severity}).`,
          evidence_source: `${med.evidence_source}, ${allergy.evidence_source}`
        });
      }
    }
  }

  // Polypharmacy: 5 or more active meds
  if (activeMeds.length >= 5) {
    riskFlags.push({
      level: 'moderate',
      category: 'Polypharmacy',
      message: `Patient is prescribed ${activeMeds.length} active medications, increasing risk of drug-drug interactions and side effects.`,
      evidence_source: activeMeds.map(m => m.evidence_source).join(', ')
    });
  }

  // 5. Detect Missing/Unknown Information
  const missingInfo = [];
  if (!bpObs) {
    missingInfo.push({
      item: 'Blood Pressure',
      reason: 'No documented blood pressure recordings. Vital checks are recommended at next visit.'
    });
  }
  
  const weightObs = latestObservations.find(o => o.type.toLowerCase() === 'weight' || o.type.toLowerCase() === 'body weight');
  if (!weightObs) {
    missingInfo.push({
      item: 'Body Weight',
      reason: 'No weight measurements found. Essential for accurate medication dosing.'
    });
  }

  if (allergies.length === 0) {
    missingInfo.push({
      item: 'Allergy Verification',
      reason: 'No allergy records exist. Confirm if patient has No Known Drug Allergies (NKDA).'
    });
  }

  // Check if diabetic but missing recent HbA1c
  const hasDiabetes = activeProblems.some(p => 
    p.display_name.toLowerCase().includes('diabetes') || 
    p.code.toLowerCase().includes('e11') || 
    p.code.toLowerCase().includes('e10')
  );
  const hba1cObs = latestObservations.find(o => 
    o.type.toLowerCase().includes('hba1c') || 
    o.type.toLowerCase().includes('hemoglobin a1c')
  );
  if (hasDiabetes && !hba1cObs) {
    missingInfo.push({
      item: 'HbA1c Lab Test',
      reason: 'Patient has diabetes but no Hemoglobin HbA1c lab records exist. A glycemic review is recommended.'
    });
  }

  // 6. Build Evidence Reference Map
  const evidenceReferences = {};
  
  conditions.forEach(c => {
    evidenceReferences[c.evidence_source] = {
      type: 'Condition',
      display: `${c.display_name} (${c.status})`,
      detail: `Onset: ${c.onset_date}`
    };
  });

  medications.forEach(m => {
    evidenceReferences[m.evidence_source] = {
      type: 'Medication',
      display: `${m.name} ${m.dosage} (${m.status})`,
      detail: `Frequency: ${m.frequency}, Started: ${m.start_date}`
    };
  });

  allergies.forEach(a => {
    evidenceReferences[a.evidence_source] = {
      type: 'Allergy',
      display: `Allergic to ${a.substance} (${a.status})`,
      detail: `Severity: ${a.severity}`
    };
  });

  observations.forEach(o => {
    evidenceReferences[o.evidence_source] = {
      type: 'Observation',
      display: `${o.type}: ${o.value} ${o.unit || ''}`,
      detail: `Recorded: ${o.date}`
    };
  });

  // 7. Clinical Limitations
  const limitations = [
    'Derived context is based solely on synthetic records uploaded to this local instance.',
    'Risk flags are advisory heuristics and do not replace professional clinical decision support tools or diagnostic checks.',
    'Medication reconciliation must be completed in-person with the patient.'
  ];

  return {
    patientId,
    patientName: patient.name,
    patientBirthDate: patient.birth_date,
    patientGender: patient.gender,
    oneLiner,
    activeProblems,
    currentMedications: activeMeds,
    allergies: activeAllergies,
    relevantObservations: latestObservations,
    riskFlags,
    missingInfo,
    evidenceReferences,
    limitations
  };
}
