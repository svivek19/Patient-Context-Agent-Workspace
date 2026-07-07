import express from 'express';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import * as db from './db.js';
import { derivePatientContext } from './contextEngine.js';
import { runAgentWorkflow } from './agentEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

// Body parser middleware
app.use(express.json());

// Serve static frontend assets from public directory
app.use(express.static(path.join(__dirname, '../public')));

// Initialize database then start server
db.initDb()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`DataX Server is running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to initialize database. Server cannot start.', err);
    process.exit(1);
  });

// --- API ROUTES ---

/**
 * POST /api/patients
 * Creates a synthetic patient record, along with conditions, medications, allergies, and observations.
 */
app.post('/api/patients', async (req, res) => {
  const { name, birth_date, gender, conditions, medications, allergies, observations } = req.body;
  
  if (!name || !birth_date || !gender) {
    return res.status(400).json({ error: 'Patient name, birth_date, and gender are required.' });
  }

  const patientId = 'PAT-' + crypto.randomUUID().substring(0, 8).toUpperCase();
  const createdAt = new Date().toISOString();

  try {
    await db.transaction(async () => {
      // 1. Create Patient row
      await db.run(
        'INSERT INTO patients (id, name, birth_date, gender, created_at) VALUES (?, ?, ?, ?, ?)',
        [patientId, name, birth_date, gender, createdAt]
      );

      // 2. Create Conditions
      if (Array.isArray(conditions)) {
        for (const cond of conditions) {
          const condId = 'COND-' + crypto.randomUUID().substring(0, 6).toUpperCase();
          await db.run(
            'INSERT INTO conditions (id, patient_id, code, display_name, status, onset_date, evidence_source) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [condId, patientId, cond.code || 'UNKNOWN', cond.display_name, cond.status || 'active', cond.onset_date || createdAt, condId]
          );
        }
      }

      // 3. Create Medications
      if (Array.isArray(medications)) {
        for (const med of medications) {
          const medId = 'MED-' + crypto.randomUUID().substring(0, 6).toUpperCase();
          await db.run(
            'INSERT INTO medications (id, patient_id, name, dosage, frequency, status, start_date, evidence_source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [medId, patientId, med.name, med.dosage, med.frequency, med.status || 'active', med.start_date || createdAt, medId]
          );
        }
      }

      // 4. Create Allergies
      if (Array.isArray(allergies)) {
        for (const alg of allergies) {
          const algId = 'ALLG-' + crypto.randomUUID().substring(0, 6).toUpperCase();
          await db.run(
            'INSERT INTO allergies (id, patient_id, substance, severity, status, evidence_source) VALUES (?, ?, ?, ?, ?, ?)',
            [algId, patientId, alg.substance, alg.severity || 'moderate', alg.status || 'active', algId]
          );
        }
      }

      // 5. Create Observations / Vitals
      if (Array.isArray(observations)) {
        for (const obs of observations) {
          const obsId = 'OBS-' + crypto.randomUUID().substring(0, 6).toUpperCase();
          await db.run(
            'INSERT INTO observations (id, patient_id, category, type, value, unit, date, evidence_source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [obsId, patientId, obs.category || 'vital', obs.type, obs.value, obs.unit || null, obs.date || createdAt, obsId]
          );
        }
      }
    });

    res.status(201).json({ id: patientId, message: 'Synthetic patient record created successfully.' });
  } catch (err) {
    console.error('Error creating patient:', err);
    res.status(500).json({ error: 'Failed to create synthetic patient: ' + err.message });
  }
});

/**
 * GET /api/patients
 * Returns a list of all synthetic patients in the database.
 */
app.get('/api/patients', async (req, res) => {
  try {
    const patients = await db.query('SELECT * FROM patients ORDER BY created_at DESC');
    res.json(patients);
  } catch (err) {
    console.error('Error fetching patients:', err);
    res.status(500).json({ error: 'Failed to fetch patients list.' });
  }
});

/**
 * GET /api/patients/:id
 * Returns the raw patient file including demography and all sub-tables.
 */
app.get('/api/patients/:id', async (req, res) => {
  const patientId = req.params.id;
  try {
    const patient = await db.get('SELECT * FROM patients WHERE id = ?', [patientId]);
    if (!patient) {
      return res.status(404).json({ error: `Patient with ID ${patientId} not found.` });
    }

    const conditions = await db.query('SELECT * FROM conditions WHERE patient_id = ?', [patientId]);
    const medications = await db.query('SELECT * FROM medications WHERE patient_id = ?', [patientId]);
    const allergies = await db.query('SELECT * FROM allergies WHERE patient_id = ?', [patientId]);
    const observations = await db.query('SELECT * FROM observations WHERE patient_id = ?', [patientId]);

    res.json({
      patient,
      conditions,
      medications,
      allergies,
      observations
    });
  } catch (err) {
    console.error(`Error fetching patient ${patientId}:`, err);
    res.status(500).json({ error: 'Failed to fetch raw patient record.' });
  }
});

/**
 * GET /api/patients/:id/context
 * Returns the derived, purpose-specific clinical context object for a patient.
 */
app.get('/api/patients/:id/context', async (req, res) => {
  const patientId = req.params.id;
  try {
    const context = await derivePatientContext(patientId);
    res.json(context);
  } catch (err) {
    console.error(`Error deriving context for ${patientId}:`, err);
    res.status(500).json({ error: err.message || 'Failed to derive patient context.' });
  }
});

/**
 * POST /api/patients/:id/chat
 * Accepts a query from the clinician, executes safety evaluation, and runs the clinical agent workflow.
 */
app.post('/api/patients/:id/chat', async (req, res) => {
  const patientId = req.params.id;
  const { query } = req.body;

  if (!query || query.trim() === '') {
    return res.status(400).json({ error: 'Query string is required.' });
  }

  try {
    const response = await runAgentWorkflow(patientId, query);
    res.json(response);
  } catch (err) {
    console.error(`Error running agent for patient ${patientId}:`, err);
    res.status(500).json({ error: 'Clinical agent workflow encountered an error: ' + err.message });
  }
});

/**
 * POST /api/patients/:id/drafts
 * Saves a clinical draft generated by the agent.
 */
app.post('/api/patients/:id/drafts', async (req, res) => {
  const patientId = req.params.id;
  const { title, content, task, evidence_sources } = req.body;

  if (!title || !content || !task) {
    return res.status(400).json({ error: 'Title, content, and task details are required.' });
  }

  const draftId = 'DRFT-' + crypto.randomUUID().substring(0, 6).toUpperCase();
  const createdAt = new Date().toISOString();
  const sourcesStr = Array.isArray(evidence_sources) ? JSON.stringify(evidence_sources) : '[]';

  try {
    await db.run(
      'INSERT INTO drafts (id, patient_id, title, content, task, evidence_sources, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [draftId, patientId, title, content, task, sourcesStr, createdAt]
    );

    res.status(201).json({ id: draftId, message: 'Draft saved successfully.' });
  } catch (err) {
    console.error(`Error saving draft for ${patientId}:`, err);
    res.status(500).json({ error: 'Failed to save clinical draft.' });
  }
});

/**
 * GET /api/patients/:id/drafts
 * Fetches all saved clinical drafts for a patient.
 */
app.get('/api/patients/:id/drafts', async (req, res) => {
  const patientId = req.params.id;
  try {
    const drafts = await db.query('SELECT * FROM drafts WHERE patient_id = ? ORDER BY created_at DESC', [patientId]);
    const parsedDrafts = drafts.map(d => ({
      ...d,
      evidence_sources: JSON.parse(d.evidence_sources || '[]')
    }));
    res.json(parsedDrafts);
  } catch (err) {
    console.error(`Error fetching drafts for ${patientId}:`, err);
    res.status(500).json({ error: 'Failed to fetch saved drafts list.' });
  }
});
