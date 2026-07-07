// State variables
let currentPatientId = null;
let currentDraftData = null; // Store last agent run result

// DOM elements
const views = {
  registry: document.getElementById('registry-view'),
  create: document.getElementById('create-patient-view'),
  workspace: document.getElementById('workspace-view')
};

const navBtns = {
  registry: document.getElementById('nav-registry'),
  create: document.getElementById('nav-create')
};

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  setupNavigation();
  setupPatientForm();
  setupWorkspaceInteractions();
  loadPatientRegistry();
});

// 1. SPA NAVIGATION
function setupNavigation() {
  navBtns.registry.addEventListener('click', () => {
    switchView('registry');
  });

  navBtns.create.addEventListener('click', () => {
    // Clear form and set baseline sub-rows
    document.getElementById('patient-form').reset();
    document.getElementById('conditions-rows').innerHTML = '';
    document.getElementById('medications-rows').innerHTML = '';
    document.getElementById('allergies-rows').innerHTML = '';
    document.getElementById('observations-rows').innerHTML = '';
    switchView('create');
  });

  document.getElementById('registry-create-btn').addEventListener('click', () => {
    navBtns.create.click();
  });

  document.getElementById('form-cancel-btn').addEventListener('click', () => {
    switchView('registry');
  });

  document.getElementById('workspace-back-btn').addEventListener('click', () => {
    switchView('registry');
  });
}

function switchView(viewName) {
  // Hide all views
  Object.values(views).forEach(v => v.classList.add('hidden'));
  // Remove active class from nav buttons
  Object.values(navBtns).forEach(b => b.classList.remove('active'));

  // Show active view
  views[viewName].classList.remove('hidden');
  if (navBtns[viewName]) {
    navBtns[viewName].classList.add('active');
  }

  // Reload registry if switching to registry
  if (viewName === 'registry') {
    loadPatientRegistry();
  }
}

// 2. PATIENT CREATION & TEMPLATE HANDLERS
function setupPatientForm() {
  const form = document.getElementById('patient-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const patientData = {
      name: document.getElementById('p-name').value,
      birth_date: document.getElementById('p-dob').value,
      gender: document.getElementById('p-gender').value,
      conditions: getConditionData(),
      medications: getMedicationData(),
      allergies: getAllergyData(),
      observations: getObservationData()
    };

    try {
      const response = await fetch('/api/patients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patientData)
      });

      if (!response.ok) {
        throw new Error('Failed to create patient record.');
      }

      const result = await response.json();
      alert(`Synthetic Patient Created! ID: ${result.id}`);
      
      // Select the patient immediately in workspace
      selectPatient(result.id);
    } catch (err) {
      console.error(err);
      alert('Error: ' + err.message);
    }
  });
}

// Helper methods to add form sub-rows
function addConditionRow(data = {}) {
  const container = document.getElementById('conditions-rows');
  const div = document.createElement('div');
  div.className = 'sub-row';
  div.innerHTML = `
    <input type="text" placeholder="Diagnosis (e.g. Essential Hypertension)" class="cond-name" value="${data.display_name || ''}" required>
    <input type="text" placeholder="Code (e.g. ICD-10 I10)" class="cond-code" value="${data.code || ''}">
    <select class="cond-status">
      <option value="active" ${data.status === 'active' ? 'selected' : ''}>Active</option>
      <option value="resolved" ${data.status === 'resolved' ? 'selected' : ''}>Resolved</option>
    </select>
    <input type="date" class="cond-onset" value="${data.onset_date || ''}">
    <button type="button" class="row-delete-btn" onclick="this.parentElement.remove()">
      <span class="material-icons-round">delete</span>
    </button>
  `;
  container.appendChild(div);
}

function addMedicationRow(data = {}) {
  const container = document.getElementById('medications-rows');
  const div = document.createElement('div');
  div.className = 'sub-row';
  div.innerHTML = `
    <input type="text" placeholder="Drug Name" class="med-name" value="${data.name || ''}" required>
    <input type="text" placeholder="Dosage" class="med-dose" value="${data.dosage || ''}" required>
    <input type="text" placeholder="Frequency" class="med-freq" value="${data.frequency || ''}" required>
    <select class="med-status">
      <option value="active" ${data.status === 'active' ? 'selected' : ''}>Active</option>
      <option value="discontinued" ${data.status === 'discontinued' ? 'selected' : ''}>Discontinued</option>
    </select>
    <input type="date" class="med-start" value="${data.start_date || ''}">
    <button type="button" class="row-delete-btn" onclick="this.parentElement.remove()">
      <span class="material-icons-round">delete</span>
    </button>
  `;
  container.appendChild(div);
}

function addAllergyRow(data = {}) {
  const container = document.getElementById('allergies-rows');
  const div = document.createElement('div');
  div.className = 'sub-row';
  div.innerHTML = `
    <input type="text" placeholder="Allergenic Substance" class="alg-substance" value="${data.substance || ''}" required>
    <select class="alg-severity">
      <option value="mild" ${data.severity === 'mild' ? 'selected' : ''}>Mild</option>
      <option value="moderate" ${data.severity === 'moderate' ? 'selected' : ''}>Moderate</option>
      <option value="severe" ${data.severity === 'severe' ? 'selected' : ''}>Severe</option>
    </select>
    <select class="alg-status">
      <option value="active" ${data.status === 'active' ? 'selected' : ''}>Active</option>
      <option value="inactive" ${data.status === 'inactive' ? 'selected' : ''}>Inactive</option>
    </select>
    <button type="button" class="row-delete-btn" onclick="this.parentElement.remove()">
      <span class="material-icons-round">delete</span>
    </button>
  `;
  container.appendChild(div);
}

function addObservationRow(data = {}) {
  const container = document.getElementById('observations-rows');
  const div = document.createElement('div');
  div.className = 'sub-row';
  div.innerHTML = `
    <select class="obs-category">
      <option value="vital" ${data.category === 'vital' ? 'selected' : ''}>Vital Sign</option>
      <option value="lab" ${data.category === 'lab' ? 'selected' : ''}>Lab Result</option>
      <option value="note" ${data.category === 'note' ? 'selected' : ''}>Clinical Note / Narrative</option>
    </select>
    <input type="text" placeholder="Observation Type (BP, Heart Rate, HbA1c)" class="obs-type" value="${data.type || ''}" required>
    <input type="text" placeholder="Value (e.g. 120/80)" class="obs-value" value="${data.value || ''}" required>
    <input type="text" placeholder="Unit (mmHg, bpm, %)" class="obs-unit" value="${data.unit || ''}">
    <input type="date" class="obs-date" value="${data.date || ''}">
    <button type="button" class="row-delete-btn" onclick="this.parentElement.remove()">
      <span class="material-icons-round">delete</span>
    </button>
  `;
  container.appendChild(div);
}

// Gather form values
function getConditionData() {
  return Array.from(document.querySelectorAll('#conditions-rows .sub-row')).map(row => ({
    display_name: row.querySelector('.cond-name').value,
    code: row.querySelector('.cond-code').value,
    status: row.querySelector('.cond-status').value,
    onset_date: row.querySelector('.cond-onset').value
  }));
}

function getMedicationData() {
  return Array.from(document.querySelectorAll('#medications-rows .sub-row')).map(row => ({
    name: row.querySelector('.med-name').value,
    dosage: row.querySelector('.med-dose').value,
    frequency: row.querySelector('.med-freq').value,
    status: row.querySelector('.med-status').value,
    start_date: row.querySelector('.med-start').value
  }));
}

function getAllergyData() {
  return Array.from(document.querySelectorAll('#allergies-rows .sub-row')).map(row => ({
    substance: row.querySelector('.alg-substance').value,
    severity: row.querySelector('.alg-severity').value,
    status: row.querySelector('.alg-status').value
  }));
}

function getObservationData() {
  return Array.from(document.querySelectorAll('#observations-rows .sub-row')).map(row => ({
    category: row.querySelector('.obs-category').value,
    type: row.querySelector('.obs-type').value,
    value: row.querySelector('.obs-value').value,
    unit: row.querySelector('.obs-unit').value,
    date: row.querySelector('.obs-date').value
  }));
}

// Predefined Coherent Patient Templates
function loadTemplate(type) {
  // Clear lists
  document.getElementById('conditions-rows').innerHTML = '';
  document.getElementById('medications-rows').innerHTML = '';
  document.getElementById('allergies-rows').innerHTML = '';
  document.getElementById('observations-rows').innerHTML = '';

  const today = new Date().toISOString().split('T')[0];

  if (type === 'cardiac') {
    document.getElementById('p-name').value = 'Eleanor Vance';
    document.getElementById('p-dob').value = '1952-03-12';
    document.getElementById('p-gender').value = 'Female';

    addConditionRow({ display_name: 'Essential Hypertension', code: 'ICD-10 I10', status: 'active', onset_date: '2018-05-10' });
    addConditionRow({ display_name: 'Coronary Artery Disease', code: 'ICD-10 I25.10', status: 'active', onset_date: '2020-11-14' });
    addMedicationRow({ name: 'Lisinopril', dosage: '10mg', frequency: 'Daily', status: 'active', start_date: '2018-05-15' });
    addAllergyRow({ substance: 'Penicillin', severity: 'severe', status: 'active' });
    addObservationRow({ category: 'vital', type: 'Blood Pressure', value: '145/92', unit: 'mmHg', date: today });
    addObservationRow({ category: 'vital', type: 'Heart Rate', value: '78', unit: 'bpm', date: today });

  } else if (type === 'diabetic') {
    document.getElementById('p-name').value = 'Liam Patel';
    document.getElementById('p-dob').value = '1992-08-25';
    document.getElementById('p-gender').value = 'Male';

    addConditionRow({ display_name: 'Type 2 Diabetes Mellitus', code: 'ICD-10 E11.9', status: 'active', onset_date: '2024-02-18' });
    addMedicationRow({ name: 'Metformin', dosage: '500mg', frequency: 'Twice Daily', status: 'active', start_date: '2024-02-20' });
    addObservationRow({ category: 'vital', type: 'Blood Pressure', value: '122/78', unit: 'mmHg', date: today });
    addObservationRow({ category: 'vital', type: 'Heart Rate', value: '72', unit: 'bpm', date: today });
    // Note: weight and HbA1c are intentionally omitted to test record gap warnings.

  } else if (type === 'polypharmacy') {
    document.getElementById('p-name').value = 'Margaret Chen';
    document.getElementById('p-dob').value = '1958-01-19';
    document.getElementById('p-gender').value = 'Female';

    addConditionRow({ display_name: 'Bilateral Osteoarthritis of Knee', code: 'ICD-10 M17.0', status: 'active', onset_date: '2019-09-05' });
    addConditionRow({ display_name: 'Gastro-esophageal Reflux Disease (GERD)', code: 'ICD-10 K21.9', status: 'active', onset_date: '2021-04-12' });
    addConditionRow({ display_name: 'Unspecified Asthma', code: 'ICD-10 J45.909', status: 'active', onset_date: '2015-08-30' });
    addConditionRow({ display_name: 'Essential Hypertension', code: 'ICD-10 I10', status: 'active', onset_date: '2017-06-03' });
    addConditionRow({ display_name: 'Hypothyroidism', code: 'ICD-10 E03.9', status: 'active', onset_date: '2022-10-22' });

    addMedicationRow({ name: 'Omeprazole', dosage: '20mg', frequency: 'Daily', status: 'active', start_date: '2021-04-15' });
    addMedicationRow({ name: 'Albuterol HFA', dosage: '90mcg Inhaler', frequency: 'Every 4h PRN', status: 'active', start_date: '2015-09-01' });
    addMedicationRow({ name: 'Lisinopril', dosage: '20mg', frequency: 'Daily', status: 'active', start_date: '2017-06-10' });
    addMedicationRow({ name: 'Levothyroxine', dosage: '75mcg', frequency: 'Daily', status: 'active', start_date: '2022-10-25' });
    addMedicationRow({ name: 'Acetaminophen', dosage: '500mg', frequency: 'Every 6h PRN', status: 'active', start_date: '2019-09-10' });
    // Antibiotic Bactrim contains Sulfamethoxazole (Sulfa drug) which causes conflict with Sulfa allergy
    addMedicationRow({ name: 'Bactrim DS', dosage: '800-160mg', frequency: 'Twice Daily', status: 'active', start_date: today });

    addAllergyRow({ substance: 'Sulfa (Sulfonamides)', severity: 'severe', status: 'active' });

    addObservationRow({ category: 'vital', type: 'Blood Pressure', value: '135/82', unit: 'mmHg', date: today });
    addObservationRow({ category: 'vital', type: 'Respiratory Rate', value: '16', unit: 'bpm', date: today });
  }

  // Scroll form into view
  document.getElementById('patient-form').scrollIntoView({ behavior: 'smooth' });
}

// 3. REGISTRY LIST LOADING
async function loadPatientRegistry() {
  try {
    const response = await fetch('/api/patients');
    if (!response.ok) throw new Error('Could not fetch patients list.');
    const patients = await response.json();

    document.getElementById('stat-total-patients').textContent = patients.length;

    const listContainer = document.getElementById('registry-list');
    if (patients.length === 0) {
      listContainer.innerHTML = `
        <tr>
          <td colspan="6" class="table-empty">
            <span class="material-icons-round empty-icon">group_add</span>
            <p>No synthetic patients found. Click "Create Patient" or click a Coherent Template to generate one.</p>
          </td>
        </tr>
      `;
      return;
    }

    listContainer.innerHTML = patients.map(p => {
      const age = calculateAge(p.birth_date);
      const createdDate = new Date(p.created_at).toLocaleDateString(undefined, {
        year: 'numeric', month: 'short', day: 'numeric'
      });
      return `
        <tr>
          <td><span class="evidence-tag">${p.id}</span></td>
          <td>
            <a class="patient-link" onclick="selectPatient('${p.id}')">
              <span class="material-icons-round" style="font-size:1.1rem; color:var(--accent-color)">assignment_ind</span>
              ${p.name}
            </a>
          </td>
          <td>${p.birth_date} (${age}yo)</td>
          <td>${p.gender}</td>
          <td>${createdDate}</td>
          <td class="actions-col">
            <button class="btn-outline-sm" onclick="selectPatient('${p.id}')">
              <span class="material-icons-round">launch</span> Open Workspace
            </button>
          </td>
        </tr>
      `;
    }).join('');

  } catch (err) {
    console.error(err);
    document.getElementById('registry-list').innerHTML = `
      <tr>
        <td colspan="6" class="table-empty text-rose">
          <span class="material-icons-round empty-icon">report_problem</span>
          <p>Failed to load registry: ${err.message}</p>
        </td>
      </tr>
    `;
  }
}

// Helper to calculate age in UI
function calculateAge(birthDateString) {
  const birthDate = new Date(birthDateString);
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const m = today.getMonth() - birthDate.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }
  return age;
}

// 4. WORKSPACE DATA LOADING & RENDERING
async function selectPatient(patientId) {
  currentPatientId = patientId;
  switchView('workspace');
  
  // Set Active Patient Header Indicators
  const indicator = document.getElementById('active-patient-indicator');
  const nameLabel = document.getElementById('active-patient-name');
  indicator.classList.remove('hidden');

  // Reset agent workspace UI elements
  document.getElementById('chat-query-input').value = '';
  document.getElementById('agent-steps-panel').classList.add('hidden');
  document.getElementById('save-draft-panel').classList.add('hidden');
  document.getElementById('agent-draft-container').innerHTML = `
    <div class="draft-placeholder">
      <span class="material-icons-round">description</span>
      <p>Enter a clinical query or select a template above to generate a structured clinical draft.</p>
    </div>
  `;
  currentDraftData = null;

  // Toggle active tab back to chat
  setAgentTab('chat');

  try {
    // Parallel fetches for performance
    const [rawRes, contextRes, draftsRes] = await Promise.all([
      fetch(`/api/patients/${patientId}`),
      fetch(`/api/patients/${patientId}/context`),
      fetch(`/api/patients/${patientId}/drafts`)
    ]);

    if (!rawRes.ok || !contextRes.ok || !draftsRes.ok) {
      throw new Error('Failed to load patient records from server.');
    }

    const rawData = await rawRes.json();
    const contextData = await contextRes.json();
    const draftsData = await draftsRes.json();

    nameLabel.textContent = rawData.patient.name;

    // Render Raw Patient Record
    renderRawRecord(rawData);

    // Render Derived Patient Context
    renderDerivedContext(contextData);

    // Render Saved Drafts
    renderSavedDrafts(draftsData);

  } catch (err) {
    console.error(err);
    alert('Failed to load clinical workspace data: ' + err.message);
  }
}

function renderRawRecord({ patient, conditions, medications, allergies, observations }) {
  const age = calculateAge(patient.birth_date);
  
  // 1. Title bar metadata
  document.getElementById('ws-patient-name').textContent = patient.name;
  document.getElementById('ws-patient-meta').textContent = `DOB: ${patient.birth_date} (${age}yo) | ${patient.gender} | ID: ${patient.id}`;

  // 2. Demographics card
  document.getElementById('raw-demographics').innerHTML = `
    <div class="raw-item"><div><strong>Patient Name:</strong> ${patient.name}</div><span class="evidence-tag">${patient.id}</span></div>
    <div class="raw-item"><div><strong>Date of Birth:</strong> ${patient.birth_date}</div></div>
    <div class="raw-item"><div><strong>Biological Sex:</strong> ${patient.gender}</div></div>
    <div class="raw-item"><div><strong>Created:</strong> ${new Date(patient.created_at).toLocaleString()}</div></div>
  `;

  // 3. Conditions Card
  const condContainer = document.getElementById('raw-conditions');
  if (conditions.length === 0) {
    condContainer.innerHTML = '<div class="no-alerts-placeholder">No documented conditions.</div>';
  } else {
    condContainer.innerHTML = conditions.map(c => `
      <div class="raw-item">
        <div class="raw-item-text">
          <strong>${c.display_name}</strong><br>
          <span style="font-size:0.75rem; color:var(--text-muted)">ICD Code: ${c.code} | Status: ${c.status} | Onset: ${c.onset_date}</span>
        </div>
        <span class="evidence-tag">${c.evidence_source}</span>
      </div>
    `).join('');
  }

  // 4. Medications Card
  const medContainer = document.getElementById('raw-medications');
  if (medications.length === 0) {
    medContainer.innerHTML = '<div class="no-alerts-placeholder">No active medications.</div>';
  } else {
    medContainer.innerHTML = medications.map(m => `
      <div class="raw-item">
        <div class="raw-item-text">
          <strong>${m.name}</strong> ${m.dosage}<br>
          <span style="font-size:0.75rem; color:var(--text-muted)">Freq: ${m.frequency} | Status: ${m.status} | Prescribed: ${m.start_date}</span>
        </div>
        <span class="evidence-tag">${m.evidence_source}</span>
      </div>
    `).join('');
  }

  // 5. Allergies Card
  const algContainer = document.getElementById('raw-allergies');
  if (allergies.length === 0) {
    algContainer.innerHTML = '<div class="no-alerts-placeholder">No known allergies.</div>';
  } else {
    algContainer.innerHTML = allergies.map(a => `
      <div class="raw-item">
        <div class="raw-item-text">
          <strong>Allergic to: ${a.substance}</strong><br>
          <span style="font-size:0.75rem; color:var(--text-muted)">Severity: ${a.severity} | Status: ${a.status}</span>
        </div>
        <span class="evidence-tag">${a.evidence_source}</span>
      </div>
    `).join('');
  }

  // 6. Observations Card
  const obsContainer = document.getElementById('raw-observations');
  if (observations.length === 0) {
    obsContainer.innerHTML = '<div class="no-alerts-placeholder">No vital signs or notes.</div>';
  } else {
    obsContainer.innerHTML = observations.map(o => `
      <div class="raw-item">
        <div class="raw-item-text">
          <strong>${o.type}:</strong> ${o.value} ${o.unit || ''}<br>
          <span style="font-size:0.75rem; color:var(--text-muted)">Cat: ${o.category} | Date: ${o.date}</span>
        </div>
        <span class="evidence-tag">${o.evidence_source}</span>
      </div>
    `).join('');
  }
}

function renderDerivedContext(context) {
  // 1. One liner
  document.getElementById('derived-one-liner').textContent = context.oneLiner;

  // 2. Risk Flags
  const riskContainer = document.getElementById('derived-risk-flags');
  if (context.riskFlags.length === 0) {
    riskContainer.innerHTML = `
      <div class="no-alerts-placeholder flex-between text-emerald" style="padding:0">
        <span>No clinical warnings triggered</span>
        <span class="material-icons-round">check_circle</span>
      </div>
    `;
  } else {
    riskContainer.innerHTML = context.riskFlags.map(r => `
      <div class="risk-alert-item level-${r.level}">
        <div class="risk-title">
          <span>${r.category}</span>
          <span class="evidence-tag" style="background:transparent; color:#fff; border-color:#fff">${r.level}</span>
        </div>
        <div class="risk-desc">${r.message}</div>
        <div style="font-size:0.7rem; color:var(--text-muted); margin-top:4px">Source: ${r.evidence_source}</div>
      </div>
    `).join('');
  }

  // 3. Missing Clinical Info
  const missingContainer = document.getElementById('derived-missing-info');
  if (context.missingInfo.length === 0) {
    missingContainer.innerHTML = `
      <div class="no-alerts-placeholder flex-between text-emerald" style="padding:0">
        <span>Record is clinically complete</span>
        <span class="material-icons-round">check_circle</span>
      </div>
    `;
  } else {
    missingContainer.innerHTML = `
      <ul class="missing-list">
        ${context.missingInfo.map(m => `
          <li class="missing-item">
            <span class="material-icons-round missing-bullet">warning_amber</span>
            <div class="missing-details">
              <strong>${m.item}</strong>
              <span>${m.reason}</span>
            </div>
          </li>
        `).join('')}
      </ul>
    `;
  }

  // 4. Limitations list
  document.getElementById('derived-limitations').innerHTML = context.limitations.map(l => `
    <li>• ${l}</li>
  `).join('');
}

function renderSavedDrafts(drafts) {
  document.getElementById('saved-draft-count').textContent = drafts.length;

  const container = document.getElementById('saved-drafts-list');
  if (drafts.length === 0) {
    container.innerHTML = `
      <div class="empty-drafts">
        <span class="material-icons-round">bookmark_border</span>
        <p>No saved drafts found for this patient.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = drafts.map(d => {
    const createdDate = new Date(d.created_at).toLocaleString();
    const sourceChips = d.evidence_sources.map(s => `
      <span class="evidence-tag">${s}</span>
    `).join('');

    return `
      <div class="saved-draft-card card-shadow">
        <div class="saved-draft-meta">
          <span>Saved: ${createdDate}</span>
          <span>Draft ID: ${d.id}</span>
        </div>
        <div class="saved-draft-title">${d.title}</div>
        <div class="saved-draft-task">Task: "${d.task}"</div>
        <div class="saved-draft-content">${d.content}</div>
        <div class="saved-draft-sources">
          <span class="sources-label">Evidence Citations:</span>
          ${sourceChips || '<span style="font-size:0.75rem; color:var(--text-muted)">None</span>'}
        </div>
      </div>
    `;
  }).join('');
}

// 5. WORKSPACE WORKFLOWS (CHAT, SAVING DRAFTS, TABS)
function setupWorkspaceInteractions() {
  // Chat SEND action
  document.getElementById('chat-send-btn').addEventListener('click', runAgentChat);
  document.getElementById('chat-query-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      runAgentChat();
    }
  });

  // Save DRAFT action
  document.getElementById('save-draft-btn').addEventListener('click', saveGeneratedDraft);

  // Tabs Switching
  document.getElementById('tab-agent-chat').addEventListener('click', () => setAgentTab('chat'));
  document.getElementById('tab-saved-notes').addEventListener('click', () => setAgentTab('notes'));
}

function setAgentTab(tab) {
  const chatTab = document.getElementById('tab-agent-chat');
  const notesTab = document.getElementById('tab-saved-notes');
  const chatContent = document.getElementById('tab-content-chat');
  const notesContent = document.getElementById('tab-content-notes');

  if (tab === 'chat') {
    chatTab.classList.add('active');
    notesTab.classList.remove('active');
    chatContent.classList.add('active');
    chatContent.classList.remove('hidden');
    notesContent.classList.remove('active');
    notesContent.classList.add('hidden');
  } else {
    notesTab.classList.add('active');
    chatTab.classList.remove('active');
    notesContent.classList.add('active');
    notesContent.classList.remove('hidden');
    chatContent.classList.remove('active');
    chatContent.classList.add('hidden');
  }
}

// Set Query in text area via template buttons
window.setQuery = function(text) {
  document.getElementById('chat-query-input').value = text;
  document.getElementById('chat-query-input').focus();
};

async function runAgentChat() {
  const queryInput = document.getElementById('chat-query-input');
  const query = queryInput.value.trim();
  if (!query) return;

  const stepsPanel = document.getElementById('agent-steps-panel');
  const stepsList = document.getElementById('agent-steps-list');
  const draftContainer = document.getElementById('agent-draft-container');
  const savePanel = document.getElementById('save-draft-panel');

  stepsPanel.classList.remove('hidden');
  savePanel.classList.add('hidden');
  
  // Show initial loading steps
  stepsList.innerHTML = `
    <li class="step-item"><span class="material-icons-round step-icon spin text-teal">cached</span> Evaluating safety barriers...</li>
  `;
  draftContainer.innerHTML = `
    <div class="draft-placeholder">
      <span class="material-icons-round spin" style="font-size:2rem; color:var(--accent-color)">cached</span>
      <p>Agent workflow is running. Analysing record context...</p>
    </div>
  `;

  try {
    const response = await fetch(`/api/patients/${currentPatientId}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query })
    });

    if (!response.ok) throw new Error('API server returned an error during agent execution.');
    const result = await response.json();

    // Store draft globally for saving
    currentDraftData = result;

    // Render Steps
    stepsList.innerHTML = result.steps.map(s => {
      let icon = 'pending';
      let iconClass = 'text-muted';
      if (s.status === 'completed') {
        icon = 'check_circle';
        iconClass = 'text-emerald';
      } else if (s.status === 'rejected') {
        icon = 'cancel';
        iconClass = 'text-rose';
      } else if (s.status === 'failed') {
        icon = 'error';
        iconClass = 'text-rose';
      }
      return `
        <li class="step-item ${s.status}">
          <span class="material-icons-round step-icon ${iconClass}">${icon}</span>
          <div>
            <strong>${s.name}:</strong> 
            <span style="font-size:0.75rem; color:var(--text-secondary)">${s.description}</span>
          </div>
        </li>
      `;
    }).join('');

    // Render draft content
    draftContainer.innerHTML = parseMarkdownToHTML(result.draftOutput);

    // If query is rejected, we don't allow saving draft
    if (result.rejected) {
      savePanel.classList.add('hidden');
    } else {
      // Auto-populate draft title based on prompt keywords
      let title = 'Clinical Synthesized Summary';
      if (query.toLowerCase().includes('handover')) title = 'Clinical Handover Note';
      else if (query.toLowerCase().includes('risk') || query.toLowerCase().includes('warning')) title = 'Clinical Risks Report';
      else if (query.toLowerCase().includes('missing') || query.toLowerCase().includes('gap')) title = 'Record Audit Audit Log';

      const dateStr = new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
      document.getElementById('draft-title-input').value = `${title} (${dateStr})`;
      savePanel.classList.remove('hidden');
    }

  } catch (err) {
    console.error(err);
    stepsList.innerHTML = `<li class="step-item text-rose"><span class="material-icons-round step-icon">error</span> Workflow broke: ${err.message}</li>`;
    draftContainer.innerHTML = `<div class="draft-placeholder text-rose"><span class="material-icons-round">report</span><p>Failed to execute query: ${err.message}</p></div>`;
  }
}

// Markdown parser
function parseMarkdownToHTML(md) {
  if (!md) return '';
  
  let html = md;
  // Headers
  html = html.replace(/### (.*)/g, '<h3>$1</h3>');
  html = html.replace(/#### (.*)/g, '<h4>$1</h4>');
  
  // Bold
  html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  
  // Bullets
  // First match list entries and replace them with li
  html = html.replace(/^\-\s(.*)/gm, '<li>$1</li>');
  // Then wrap continuous li blocks in ul (simple approximation)
  html = html.replace(/(<li>.*<\/li>)/gs, '<ul>$1</ul>');

  // Newlines to spaces/paragraphs
  html = html.replace(/\n\n/g, '<p></p>');
  html = html.replace(/\n/g, '<br>');

  // Format evidence citations as nice tags
  html = html.replace(/\[(COND-[A-Z0-9]{6}|MED-[A-Z0-9]{6}|ALLG-[A-Z0-9]{6}|OBS-[A-Z0-9]{6})\]/g, '<span class="evidence-tag">$1</span>');

  return html;
}

async function saveGeneratedDraft() {
  if (!currentDraftData || !currentPatientId) return;

  const titleInput = document.getElementById('draft-title-input');
  const title = titleInput.value.trim();
  if (!title) {
    alert('Please enter a title for the saved clinical draft.');
    return;
  }

  const payload = {
    title,
    content: currentDraftData.draftOutput,
    task: currentDraftData.task,
    evidence_sources: currentDraftData.evidenceReferencesUsed
  };

  try {
    const response = await fetch(`/api/patients/${currentPatientId}/drafts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!response.ok) throw new Error('Failed to save draft on server.');
    
    // Refresh drafts list
    const draftsRes = await fetch(`/api/patients/${currentPatientId}/drafts`);
    const draftsData = await draftsRes.json();
    renderSavedDrafts(draftsData);

    // Alert & switch tab to Saved Notes
    alert('Draft Note successfully saved to Patient File!');
    document.getElementById('save-draft-panel').classList.add('hidden');
    setAgentTab('notes');

  } catch (err) {
    console.error(err);
    alert('Error saving draft: ' + err.message);
  }
}
