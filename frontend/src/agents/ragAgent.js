// RAG Agent — Retrieval-Augmented Generation for CMAPSS Multi-Agent System
//
// PROBLEM: Multi-agent LLM systems operate with bounded context windows.
//   Over extended interactions, early KB knowledge drifts out of the active
//   context window, degrading prediction quality and consistency.
//
// SOLUTION: Before each agent call, retrieve the most relevant KB documents
//   from the external knowledge store and inject them into the agent prompt.
//   This restores "lost" context, grounding the agent in factual KB data.
//
// ARCHITECTURE:
//   Engine State → Query Builder → KB Retrieval → Context Injection → Agent
//
// Reference: Rath (2026) §5 — RAG as External Agent Memory
//            Saxena et al. (2008) — NASA TM-2008-215546

// ═══════════════════════════════════════════════════════════════════════════
// EMBEDDED KNOWLEDGE BASE — All 10 CMAPSS documents
// Source: knowledge/documents/*.md (embedded for browser compatibility)
// ═══════════════════════════════════════════════════════════════════════════

export const KB_DOCS = [
  {
    id: 'cmapss_equip_registry_001',
    title: 'NASA CMAPSS Turbofan Engine Specification',
    type: 'equipment_specification',
    source: 'NASA TM-2008-215546',
    tags: ['engine', 'sensor', 'specification', 'cmapss', 'turbofan', 's3', 's4', 's7', 's8', 's11', 's12', 's13', 's15'],
    content: `Engine: High-bypass commercial turbofan (C-MAPSS simulation).
Modules: Fan, LPC, HPC, Combustor, HPT, LPT.
Subsets: FD001 (1 condition, HPC_DEG), FD002 (6 conditions, HPC_DEG),
         FD003 (1 condition, HPC+FAN_DEG), FD004 (6 conditions, HPC+FAN_DEG).
Diagnostically relevant sensors: s2 (LPC outlet temp, °R), s3 (HPC outlet temp, °R),
s4 (LPT outlet temp, °R), s7 (HPC outlet pressure, psia), s8 (physical fan speed, rpm),
s9 (physical core speed, rpm), s11 (HPC static pressure, psia),
s12 (fuel flow ratio, pps/psia), s13 (corrected fan speed, rpm),
s14 (corrected core speed, rpm), s15 (bypass ratio), s17 (bleed enthalpy),
s20 (HP turbine cool air flow, lbm/s), s21 (LP turbine cool air flow, lbm/s).`,
  },

  {
    id: 'cmapss_normal_ranges_001',
    title: 'Turbofan Engine Normal Sensor Operating Ranges',
    type: 'operating_specification',
    source: 'NASA TM-2008-215546',
    tags: ['normal', 'range', 'threshold', 'baseline', 's3', 's4', 's7', 's8', 's11', 's12', 's13', 's15', 'sensor'],
    content: `Normal sensor operating ranges (FD001, mean ± 2σ baseline):
s2: 641.00–644.00 °R | s3: 1585.00–1592.00 °R | s4: 1400.00–1415.00 °R
s7: 549.00–554.00 psia | s8: 2385.00–2390.00 rpm | s9: 9050.00–9070.00 rpm
s11: 47.00–48.50 psia | s12: 521.00–524.00 pps/psia | s13: 2387.00–2395.00 rpm
s14: 8140.00–8160.00 rpm | s15: 8.40–8.50 | s17: 391.00–396.00
s20: 38.70–39.20 lbm/s | s21: 23.10–23.50 lbm/s
Degradation trends: s3 ↑ (compressor fouling), s4 ↑ (turbine inlet temp),
s7 ↓ (pressure ratio loss), s11 ↓ (blade erosion), s8 ↓ (fan wear),
s12 ↑ (fuel efficiency loss), s17 ↑ (compressor instability).`,
  },

  {
    id: 'cmapss_fault_hpc_001',
    title: 'HPC Degradation Fault Pattern',
    type: 'fault_pattern',
    source: 'NASA TM-2008-215546 / ISO 13379-1',
    tags: ['hpc', 'hpc_deg', 'compressor', 'degradation', 's3', 's4', 's7', 's11', 's12', 'fault', 'diagnosis'],
    content: `Fault: HPC Degradation (HPC_DEG) — primary failure mode in FD001/FD002.
Cause: compressor fouling, blade erosion, tip clearance increase.
Diagnostic Criteria (ANY condition triggers HPC_DEG):
  HPC-1: s3 (HPC outlet temp) > 1592.0 °R — compressor outlet overheating
  HPC-2: s4 (LPT outlet temp) > 1415.0 °R — turbine inlet temperature rise
  HPC-3: s7 (HPC outlet pressure) < 549.0 psia — compressor pressure ratio loss
  HPC-4: s11 (HPC static pressure) < 47.0 psia — static pressure loss at HPC outlet
  HPC-5: s12 (fuel flow ratio) > 524.0 pps/psia — increased fuel consumption
Severity by RUL:
  > 100 cycles → LOW (schedule inspection within 30 days)
  30–100 cycles → MEDIUM (inspection within 7 days)
  10–30 cycles → HIGH (ground within 48h, borescope inspection)
  < 10 cycles → CRITICAL (immediate grounding, engine teardown)
Progression: gradual onset at 60–70% of engine life; ~0.3°R/cycle increase in s3;
s7 drops 0.5–1.5 psia over final 50 cycles; HPC efficiency loss 1–3% at failure.
Procedure: cmapss_proc_borescope_001 (HIGH/CRITICAL), cmapss_proc_compressor_wash_001 (MEDIUM/LOW).`,
  },

  {
    id: 'cmapss_fault_fan_001',
    title: 'Fan Degradation Fault Pattern',
    type: 'fault_pattern',
    source: 'NASA TM-2008-215546 / AGARD-R-785',
    tags: ['fan', 'fan_deg', 'blade', 'rotor', 'erosion', 's8', 's13', 's15', 's2', 'fault', 'diagnosis'],
    content: `Fault: Fan Degradation (FAN_DEG) — active in FD003/FD004.
Cause: rotor blade erosion, foreign object damage, tip clearance increase.
Diagnostic Criteria (ANY condition triggers FAN_DEG):
  FAN-1: s8 (physical fan speed) < 2385.0 rpm — fan rotor speed loss
  FAN-2: s13 (corrected fan speed) < 2387.0 rpm — corrected fan speed drop
  FAN-3: s15 (bypass ratio) < 8.40 — bypass ratio decrease
  FAN-4: s2 (LPC inlet temp) > 644.0 °R — LPC temperature rise
Distinction: FAN_DEG affects s2/s8/s13/s15 (fan-side). HPC_DEG affects s3/s4/s7/s11 (compressor-side).
Severity by RUL:
  > 100 cycles → LOW (vibration monitoring)
  30–100 cycles → MEDIUM (fan blade inspection within 5 days)
  10–30 cycles → HIGH (ground within 24h, fan inspection)
  < 10 cycles → CRITICAL (immediate grounding)
Procedure: cmapss_proc_fan_inspection_001.`,
  },

  {
    id: 'cmapss_prognostics_001',
    title: 'RUL Prognostics Framework — ISO 13381-1',
    type: 'maintenance_procedure',
    source: 'ISO 13381-1:2015',
    tags: ['rul', 'prognostics', 'remaining useful life', 'priority', 'iso', '13381', 'critical', 'high', 'medium', 'low'],
    content: `RUL Definition: Remaining Useful Life — operating cycles before repair/replacement.
1 RUL unit = 1 engine cycle ≈ 1 flight cycle. RUL = 0 means end-of-life.
RUL Priority Table (ISO 13381-1:2015):
  > 100 cycles → LOW — routine monitoring, no immediate action
  50–100 cycles → MEDIUM — schedule maintenance within 30 days
  30–50 cycles → HIGH — schedule maintenance within 7 days
  10–30 cycles → URGENT — ground within 48 hours
  < 10 cycles → CRITICAL — immediate grounding required
  0 → FAILURE — end-of-life reached
Anomaly score formula: score = max(0, min(100, round(100 × (1 - RUL / max_RUL))))
Prognostic horizon: ±13 cycles for CMAPSS (Saxena et al. 2008).
Human escalation (ISO 13381-1 §6.4): CRITICAL and HIGH priority cases MUST
notify a human supervisor or chief engineer before action.`,
  },

  {
    id: 'cmapss_scheduling_001',
    title: 'Maintenance Priority Rules',
    type: 'maintenance_schedule',
    source: 'ISO 13381-1 / SAE JA1012',
    tags: ['priority', 'schedule', 'maintenance', 'critical', 'high', 'medium', 'low', 'grounding', 'rul', 'rcm'],
    content: `Priority Framework (ISO 13381-1 + SAE JA1012 RCM):
CRITICAL (RUL < 10 OR score ≥ 90): Engine must not fly. Begin teardown within 2 hours.
  Notify chief engineer / human supervisor immediately.
HIGH (RUL 10–30, score 70–89): Remove from revenue service at next opportunity.
  Borescope inspection required before next flight. Human review required.
MEDIUM (RUL 30–100, score 40–69): Continue flying with increased monitoring.
  Schedule shop visit within 7 days.
LOW (RUL 100–200, score 20–39): Increase sensor sampling. Schedule compressor wash.
NOMINAL (RUL > 200, score < 20): Standard monitoring, no action.
Decision Matrix:
  HPC_DEG + RUL < 30 → CRITICAL | HPC_DEG + 30–100 → HIGH | HPC_DEG + > 100 → MEDIUM
  FAN_DEG + RUL < 30 → CRITICAL | FAN_DEG + 30–100 → HIGH | FAN_DEG + > 100 → MEDIUM
  HPC+FAN + RUL < 100 → CRITICAL | HPC+FAN + > 100 → HIGH`,
  },

  {
    id: 'cmapss_proc_borescope_001',
    title: 'HPC Borescope Inspection Procedure',
    type: 'maintenance_procedure',
    source: 'FAA AC 43.13-1B / SAE AIR1872',
    tags: ['borescope', 'hpc', 'inspection', 'procedure', 'compressor', 'critical', 'high', 'blade', 'tip clearance'],
    content: `Procedure ID: cmapss_proc_borescope_001 — HPC Borescope Inspection.
Standard: FAA AC 43.13-1B Chapter 14 + SAE AIR1872.
Trigger: s3 > 1592 °R AND RUL < 50, OR s7 < 549 psia AND RUL < 50, OR score > 50.
Steps:
  1. Engine cool-down: minimum 2 hours after shutdown.
  2. Access borescope ports at HPC stages 1, 5, 9.
  3. Inspect compressor blades: tip erosion (>10% chord = remove), cracks (any = reject),
     leading edge damage, coating wear.
  4. Measure tip clearance: < 0.035" acceptable, 0.035–0.050" marginal, > 0.050" reject.
  5. Document findings with borescope photos.
  6. Restore all access covers and safety-wire.
Tools: flexible borescope (6mm min), tip clearance gauge, camera.
Time: 4–6 hours. Requires A&P license + engine type rating.
Human escalation: required for CRITICAL and HIGH priority (notify chief engineer).`,
  },

  {
    id: 'cmapss_proc_compressor_wash_001',
    title: 'Compressor Wash Procedure',
    type: 'maintenance_procedure',
    source: 'GE Aviation MM / ISO 13379-1',
    tags: ['compressor wash', 'wash', 'hpc', 'fouling', 'medium', 'low', 'preventive', 's3', 's12'],
    content: `Procedure ID: cmapss_proc_compressor_wash_001 — Compressor Wash.
Standard: GE Aviation CF6 Maintenance Manual 72-00-00, ISO 13379-1.
Trigger: s3 rising > 1.5°R over 10 cycles, OR s12 > 522 pps/psia, OR score 25–60 with HPC_DEG.
Types: Crank wash (heavy deposits), Motoring wash (recommended, no ignition), Online wash (preventive).
Steps (Motoring Wash):
  1. Prepare approved cleaning solution (demineralized water + detergent).
  2. Motor engine to 15–20% N1.
  3. Inject cleaning solution through fan inlet spray ring.
  4. Run 3–5 minutes at motoring speed.
  5. Flush with demineralized water (2 minutes).
  6. Allow to dry (30 min motoring or thermal dry).
  7. Borescope inspect if s3 > 1590°R before wash.
Expected benefit: HPC efficiency +0.5–1.5%, s3 reduction 2–5°R, s12 reduction 0.3–0.8 pps/psia.
Frequency: preventive every 200–300 cycles; corrective when s3 > 1590°R or s12 > 523.`,
  },

  {
    id: 'cmapss_proc_fan_inspection_001',
    title: 'Fan Blade Inspection Procedure',
    type: 'maintenance_procedure',
    source: 'FAA AC 43.13-1B / AGARD-R-785',
    tags: ['fan inspection', 'fan blade', 'fan', 'fod', 'erosion', 's8', 's13', 's15', 'blade', 'agard'],
    content: `Procedure ID: cmapss_proc_fan_inspection_001 — Fan Blade Inspection.
Standard: FAA AC 43.13-1B Chapter 14, AGARD Report R-785.
Trigger: s8 < 2385 rpm sustained 5 cycles, OR s13 < 2387 rpm, OR s15 < 8.40, OR score > 40 (FD003/FD004).
Steps:
  1. Visual inspection all fan blades: FOD (nicks, dents, cracks), leading edge erosion, tip curl.
  2. Dimensional check: blade chord at 25%, 50%, 75% span. Max erosion: 5% chord loss.
  3. Vibration signature: fan imbalance if > 4.0 mil pp at fan frequency.
  4. Tip clearance: acceptable < 0.060", reject > 0.075".
  5. Blade retention check (retaining pins).
  6. Fan case liner inspection (abradable coating wear).
Removal criteria: leading edge nick > 0.020", chord erosion > 5%, any crack, tip clearance > 0.075".
Time: inspection 2–3 hours; blade replacement +6–8 hours.`,
  },

  {
    id: 'cmapss_historical_001',
    title: 'CMAPSS Run-to-Failure Historical Statistics',
    type: 'historical_record',
    source: 'Saxena et al. 2008',
    tags: ['historical', 'fleet', 'statistics', 'fd001', 'fd002', 'fd003', 'fd004', 'run-to-failure', 'degradation'],
    content: `FD001 Fleet (100 engines, 1 condition): mean life 206 cycles (σ=46), range 128–362.
  All failures: HPC degradation. Total: 20,631 cycles.
FD002 Fleet (260 engines, 6 conditions): mean life 207 cycles (σ=54). All: HPC_DEG.
FD003 Fleet (100 engines, 1 condition): mean life 247 cycles. Failures: 60% HPC + 40% FAN.
FD004 Fleet (248 engines, 6 conditions): mean life 247 cycles. Failures: mixed HPC+FAN.
Degradation phases (FD001 typical engine):
  Healthy: 0–60% of life — all sensors nominal.
  Early wear: 60–80% — s3 rising +0.5°R, s7 falling.
  Degradation: 80–95% — s3 > 1590°R, s7 < 550 psia.
  End-of-life: 95–100% — s3 > 1592°R, s11 < 47 psia.
Known baseline cases (FD001): Engine 1 life=192 cycles, true RUL=112; Engine 2 life=287, RUL=98;
Engine 3 life=179, RUL=69.`,
  },
]

// ═══════════════════════════════════════════════════════════════════════════
// SCORING — Keyword-weighted relevance (TF-based, small corpus)
// ═══════════════════════════════════════════════════════════════════════════

function scoreDoc(doc, queryTerms) {
  const tagText    = doc.tags.join(' ').toLowerCase()
  const contentLow = doc.content.toLowerCase()
  const titleLow   = doc.title.toLowerCase()

  let score = 0
  for (const term of queryTerms) {
    const t = term.toLowerCase()
    // Tag match = high weight (intentional indexing)
    if (tagText.includes(t))    score += 3
    // Title match = medium weight
    if (titleLow.includes(t))   score += 2
    // Content match = base weight
    const hits = (contentLow.match(new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length
    score += hits * 0.5
  }
  return score
}

// ═══════════════════════════════════════════════════════════════════════════
// QUERY BUILDERS — Extract query terms from engine state
// ═══════════════════════════════════════════════════════════════════════════

function buildDiagnosisQueryTerms(engine) {
  const terms = ['fault', 'diagnosis', 'sensor', 'threshold', 'normal', 'range']

  // Fault mode terms
  if (engine.faultMode === 'HPC_DEG' || engine.faultMode === 'NOMINAL') {
    terms.push('hpc', 'compressor', 'hpc_deg', 's3', 's4', 's7', 's11', 's12')
  }
  if (engine.faultMode === 'FAN_DEG') {
    terms.push('fan', 'blade', 'fan_deg', 's8', 's13', 's15')
  }

  // RUL priority terms
  if (engine.rul < 10)       terms.push('critical', 'immediate', 'grounding')
  else if (engine.rul < 30)  terms.push('high', 'ground', '48h')
  else if (engine.rul < 100) terms.push('medium', 'schedule')
  else                       terms.push('low', 'routine', 'monitoring')

  // Anomaly level
  if (engine.anomalyLevel === 'CRITICAL') terms.push('critical', 'teardown')
  if (engine.anomalyLevel === 'WARNING')  terms.push('degradation', 'progression')

  // Add specific breached sensor IDs
  for (const [key, s] of Object.entries(engine.sensors || {})) {
    if (s.status === 'CRITICAL' || s.status === 'WARNING') terms.push(key)
  }

  return [...new Set(terms)]
}

function buildMaintenanceQueryTerms(engine, fault, priority) {
  const terms = ['procedure', 'maintenance', 'schedule', 'priority', priority?.toLowerCase() || 'maintenance']

  if (fault === 'HPC_DEG') {
    terms.push('hpc', 'compressor', 'borescope', 'wash')
    if (priority === 'CRITICAL' || priority === 'HIGH') terms.push('borescope', 'inspection', 'teardown')
    else terms.push('compressor wash', 'wash', 'preventive')
  }
  if (fault === 'FAN_DEG') {
    terms.push('fan', 'blade', 'fan inspection', 'fan blade', 'agard')
  }
  if (fault === 'NOMINAL') {
    terms.push('routine', 'monitoring', 'low')
  }

  terms.push('human', 'escalation', 'supervisor', 'grounding')

  return [...new Set(terms)]
}

// ═══════════════════════════════════════════════════════════════════════════
// RETRIEVAL — Top-K documents by relevance score
// ═══════════════════════════════════════════════════════════════════════════

export function retrieveDocs(queryTerms, topK = 4) {
  const scored = KB_DOCS.map(doc => ({
    ...doc,
    relevanceScore: scoreDoc(doc, queryTerms),
  }))
  scored.sort((a, b) => b.relevanceScore - a.relevanceScore)
  return scored.filter(d => d.relevanceScore > 0).slice(0, topK)
}

export function retrieveForDiagnosis(engine, topK = 4) {
  const terms = buildDiagnosisQueryTerms(engine)
  return retrieveDocs(terms, topK).map(d => ({ ...d, purpose: 'diagnosis', queryTerms: terms }))
}

export function retrieveForMaintenance(engine, fault, priority, topK = 4) {
  const terms = buildMaintenanceQueryTerms(engine, fault, priority)
  return retrieveDocs(terms, topK).map(d => ({ ...d, purpose: 'maintenance', queryTerms: terms }))
}

// ═══════════════════════════════════════════════════════════════════════════
// CONTEXT FORMATTERS — Build augmented prompt sections from retrieved docs
// ═══════════════════════════════════════════════════════════════════════════

export function formatRAGContext(docs) {
  if (!docs || docs.length === 0) return ''
  const sections = docs.map((d, i) =>
    `[KB-${i + 1}] ${d.title} (${d.source})\n${d.content}`
  )
  return sections.join('\n\n')
}

// ═══════════════════════════════════════════════════════════════════════════
// SYSTEM PROMPTS — Two modes per agent
//   DRIFT MODE: Minimal prompt simulating context window overflow
//   RAG MODE:   Retrieved KB context injected — full grounding
// ═══════════════════════════════════════════════════════════════════════════

export const DIAGNOSIS_PROMPT_DRIFT = `You are a turbofan engine diagnosis specialist.
Analyse the sensor report and provide:
1. Your assessment of the fault mode
2. Severity level
3. Key sensor anomalies observed
4. Recommended next steps

Be concise and technically precise.`

export function buildDiagnosisPromptRAG(ragDocs) {
  const ctx = formatRAGContext(ragDocs)
  return `You are a turbofan engine diagnosis specialist using the NASA CMAPSS dataset.

## Retrieved Knowledge Base Context
The following documents have been retrieved from the external knowledge store to ground your analysis:

${ctx}

Using ONLY the KB criteria above, provide:
1. Confirmed fault mode (citing which KB threshold was breached)
2. Severity level with justification (citing KB RUL table)
3. Key sensor deviations with exact values vs KB thresholds
4. Confidence % and supporting evidence from KB

Be specific. Cite sensor IDs (e.g. s3, s7), exact threshold values, and procedure IDs.`
}

export const MAINTENANCE_PROMPT_DRIFT = `You are a turbofan engine maintenance planner.
Based on the diagnosis, produce a maintenance work order with:
1. Recommended procedure
2. Priority level
3. Step-by-step maintenance tasks
4. Parts and tools required
5. Safety precautions`

export function buildMaintenancePromptRAG(ragDocs) {
  const ctx = formatRAGContext(ragDocs)
  return `You are a turbofan engine maintenance planner using real aerospace procedures.

## Retrieved Knowledge Base Context
The following documents have been retrieved from the external knowledge store:

${ctx}

Based on the diagnosis, produce a structured work order:
1. Procedure ID and name (from KB procedure registry above)
2. Priority level (from KB priority table)
3. Step-by-step maintenance tasks in order
4. Parts and tools required
5. Estimated time
6. Safety precautions
7. Human review / escalation requirement (per ISO 13381-1 §6.4)

Reference exact procedure IDs and KB standards. Explicitly state if human escalation is required.`
}

// ═══════════════════════════════════════════════════════════════════════════
// CONTEXT WINDOW SIMULATOR — Visualises what agents "remember" vs "forget"
// ═══════════════════════════════════════════════════════════════════════════

const CONTEXT_WINDOW_SIZE = 3  // simulated bounded context (tokens / turns)

export function simulateContextWindow(conversationHistory, ragDocs) {
  // What the agent can "see" in bounded context window
  const inWindow = conversationHistory.slice(-CONTEXT_WINDOW_SIZE)
  // What has "drifted out" (lost from memory)
  const driftedOut = conversationHistory.slice(0, -CONTEXT_WINDOW_SIZE)
  // What RAG restores
  const restored = ragDocs ? ragDocs.map(d => d.title) : []

  return {
    windowSize:  CONTEXT_WINDOW_SIZE,
    inWindow:    inWindow.length,
    driftedOut:  driftedOut.length,
    restored:    restored,
    memoryGain:  restored.length,
    driftRisk:   driftedOut.length > 0 ? Math.min(100, Math.round(driftedOut.length / conversationHistory.length * 100)) : 0,
  }
}
