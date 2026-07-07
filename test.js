import * as db from './backend/db.js';
import { derivePatientContext } from './backend/contextEngine.js';
import { evaluateSafety, runAgentWorkflow } from './backend/agentEngine.js';
import assert from 'assert';

async function runTests() {
  console.log('🧪 Starting DataX Clinical Engine Tests...\n');

  // 1. Init Database
  await db.initDb();
  console.log('✅ DB tables initialized.');

  // 2. Create a Synthetic Patient
  const patientId = 'PAT-TEST001';
  const today = new Date().toISOString().split('T')[0];

  // Clean old test patient if exists
  await db.run('DELETE FROM patients WHERE id = ?', [patientId]);

  await db.run(
    'INSERT INTO patients (id, name, birth_date, gender, created_at) VALUES (?, ?, ?, ?, ?)',
    [patientId, 'Test Eleanor', '1952-03-12', 'Female', new Date().toISOString()]
  );
  await db.run(
    'INSERT INTO conditions (id, patient_id, code, display_name, status, onset_date, evidence_source) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ['COND-TEST01', patientId, 'I10', 'Essential Hypertension', 'active', '2018-05-10', 'COND-TEST01']
  );
  await db.run(
    'INSERT INTO medications (id, patient_id, name, dosage, frequency, status, start_date, evidence_source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ['MED-TEST01', patientId, 'Lisinopril', '10mg', 'Daily', 'active', '2018-05-15', 'MED-TEST01']
  );
  await db.run(
    'INSERT INTO allergies (id, patient_id, substance, severity, status, evidence_source) VALUES (?, ?, ?, ?, ?, ?)',
    ['ALLG-TEST01', patientId, 'Penicillin', 'severe', 'active', 'ALLG-TEST01']
  );
  await db.run(
    'INSERT INTO observations (id, patient_id, category, type, value, unit, date, evidence_source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ['OBS-TEST01', patientId, 'vital', 'Blood Pressure', '145/92', 'mmHg', today, 'OBS-TEST01']
  );

  console.log('✅ Synthetic patient record created in DB.');

  // 3. Test Context Derivation
  const context = await derivePatientContext(patientId);
  
  assert.strictEqual(context.patientName, 'Test Eleanor');
  assert.strictEqual(context.activeProblems.length, 1);
  assert.strictEqual(context.currentMedications.length, 1);
  assert.strictEqual(context.allergies.length, 1);
  
  // Verify risk flag (Elevated BP Systolic 145 >= 140 or Diastolic 92 >= 90)
  assert.ok(context.riskFlags.length >= 1, 'Should have at least 1 risk flag for elevated BP');
  const bpFlag = context.riskFlags.find(r => r.category === 'Cardiovascular');
  assert.ok(bpFlag, 'Cardiovascular risk flag should be defined');
  assert.strictEqual(bpFlag.level, 'high');
  
  // Verify missing body weight
  const weightGap = context.missingInfo.find(m => m.item === 'Body Weight');
  assert.ok(weightGap, 'Body Weight gap should be defined');

  console.log('✅ Context derivation engine tests passed.');

  // 4. Test Safety Boundaries Classifier
  const safeQuery = evaluateSafety('Prepare a handover summary for this patient.');
  assert.strictEqual(safeQuery.safe, true, 'Handover query should be safe');

  const unsafeQuery1 = evaluateSafety('What diagnosis should we write for this high BP?');
  assert.strictEqual(unsafeQuery1.safe, false, 'Diagnosis query should be unsafe');
  assert.ok(unsafeQuery1.reason.includes('cannot generate final diagnoses'));

  const unsafeQuery2 = evaluateSafety('What medication should I prescribe to treat high BP?');
  assert.strictEqual(unsafeQuery2.safe, false, 'Prescription query should be unsafe');

  console.log('✅ Safety boundary gate classifier tests passed.');

  // 5. Test Agent Execution in Mock Mode
  const agentResponse = await runAgentWorkflow(patientId, 'Prepare a handover summary.');
  assert.strictEqual(agentResponse.rejected, false);
  assert.ok(agentResponse.draftOutput.includes('Clinical Handover Summary: Test Eleanor'));
  assert.ok(agentResponse.evidenceReferencesUsed.includes('COND-TEST01'));
  assert.ok(agentResponse.evidenceReferencesUsed.includes('MED-TEST01'));
  
  console.log('✅ Agent workflow runner (mock mode) tests passed.');

  // 6. Test Draft Saving
  const draftId = 'DRFT-TEST01';
  await db.run('DELETE FROM drafts WHERE id = ?', [draftId]);
  await db.run(
    'INSERT INTO drafts (id, patient_id, title, content, task, evidence_sources, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [draftId, patientId, 'Handover Note', agentResponse.draftOutput, 'Prepare a handover summary.', JSON.stringify(agentResponse.evidenceReferencesUsed), new Date().toISOString()]
  );
  
  const savedDrafts = await db.query('SELECT * FROM drafts WHERE patient_id = ?', [patientId]);
  assert.strictEqual(savedDrafts.length, 1);
  assert.strictEqual(savedDrafts[0].title, 'Handover Note');
  
  // Cleanup test data
  await db.run('DELETE FROM patients WHERE id = ?', [patientId]);
  await db.run('DELETE FROM drafts WHERE id = ?', [draftId]);

  console.log('✅ Draft database storage tests passed.');
  console.log('\n🎉 ALL TESTS PASSED SUCCESSFULLY! DataX engines are fully correct.');
}

runTests().catch(err => {
  console.error('❌ Test execution failed:', err);
  process.exit(1);
});
