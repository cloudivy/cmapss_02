// DriftPanel — KB Comparison Drift Display + RAG Context Panel
// Based on: Rath (2026) "Agent Drift: Quantifying Behavioral Degradation
//           in Multi-Agent LLM Systems Over Extended Interactions"

import { useState } from 'react'

export default function DriftPanel({ result, runHistory = [], ragEnabled = false, ragContext = null, ragImpact = null }) {
  const [activeTab, setActiveTab] = useState('drift')

  // ── RAG Panel (shown when RAG enabled or has context) ──────────────────────
  function RAGPanel() {
    const hasContext = ragContext && ragContext.retrievedCases

    if (!ragEnabled && !hasContext) return (
      <div className="rag-empty">
        <p>RAG is <strong>disabled</strong>.</p>
        <p className="drift-hint">
          Enable RAG in the header to retrieve historical fleet cases and inject them
          into agent prompts, countering context drift from sliding-window memory limits.
        </p>
        <p className="drift-hint">
          Without RAG: agents see only the current sensor snapshot — historical
          degradation patterns are lost when the context window is full.
        </p>
      </div>
    )

    if (ragEnabled && !hasContext) return (
      <div className="rag-empty">
        <p className="drift-hint">RAG is <strong>enabled</strong>. Historical cases will be retrieved on the next analysis.</p>
      </div>
    )

    const { retrievedCases, fleetStats, windowHistory } = ragContext

    // Similarity color
    const simColor = s => s >= 0.7 ? '#3fb950' : s >= 0.4 ? '#d29922' : '#8b949e'

    return (
      <div className="rag-content">

        {/* RAG Impact */}
        {ragImpact && (
          <div className={`rag-impact-box ${ragImpact.ragEffective ? 'rag-impact-pos' : 'rag-impact-neg'}`}>
            <div className="rag-impact-title">RAG Impact on Context Drift</div>
            <div className="rag-impact-scores">
              <div className="rag-impact-item">
                <span className="rag-impact-label">Without RAG</span>
                <span className="rag-impact-val" style={{ color: '#f85149' }}>{ragImpact.driftWithoutRAG}/100</span>
              </div>
              <div className="rag-impact-arrow">{ragImpact.ragEffective ? '→' : '↗'}</div>
              <div className="rag-impact-item">
                <span className="rag-impact-label">With RAG</span>
                <span className="rag-impact-val" style={{ color: '#3fb950' }}>{ragImpact.driftWithRAG}/100</span>
              </div>
            </div>
            <div className="rag-impact-delta" style={{ color: ragImpact.ragEffective ? '#3fb950' : '#f0883e' }}>
              {ragImpact.ragEffective ? '↓' : '↑'} {ragImpact.label}
            </div>
            <div className="rag-impact-interp">{ragImpact.interpretation}</div>
          </div>
        )}

        {/* Sliding Window State */}
        <div className="rag-section">
          <div className="rag-section-title">
            Sliding Window Memory
            <span className="rag-section-sub">— {windowHistory.length}/{3} entries (bounded context)</span>
          </div>
          {windowHistory.length === 0 ? (
            <div className="rag-window-empty">
              Window is empty — this is the first analysis of this engine in the session.
              <br/>Context drift risk: <strong>LOW</strong> (no history yet).
            </div>
          ) : (
            <>
              <div className="rag-window-list">
                {windowHistory.map((w, i) => {
                  const col = w.driftScore === 0 ? '#3fb950' : w.driftScore <= 25 ? '#d29922' : w.driftScore <= 50 ? '#f0883e' : '#f85149'
                  return (
                    <div key={i} className="rag-window-row">
                      <span className="rag-window-idx">#{i + 1}</span>
                      <span className="rag-window-cycle">Cycle {w.cycle}</span>
                      <span className="rag-window-rul">RUL {w.rul}</span>
                      <span className="rag-window-fault">{w.fault}</span>
                      <span className="rag-window-pri">{w.priority}</span>
                      <span className="rag-window-drift" style={{ color: col }}>{w.driftScore}/100</span>
                      {w.ragEnabled && <span className="rag-window-tag">RAG</span>}
                    </div>
                  )
                })}
              </div>
              {windowHistory.length >= 3 && (
                <div className="rag-window-warn">
                  ⚠️ Window full — oldest entries will be dropped on next analysis (context truncation active).
                </div>
              )}
            </>
          )}
        </div>

        {/* Retrieved Cases */}
        <div className="rag-section">
          <div className="rag-section-title">
            Retrieved Historical Cases
            <span className="rag-section-sub">— top {retrievedCases.length} by relevance</span>
          </div>
          {retrievedCases.length === 0 ? (
            <div className="rag-window-empty">No matching cases in knowledge base.</div>
          ) : (
            retrievedCases.map((c, i) => (
              <div key={c.id} className="rag-case-card">
                <div className="rag-case-header">
                  <span className="rag-case-id">{c.id}</span>
                  <span className="rag-case-sim" style={{ color: simColor(c.similarity) }}>
                    {Math.round(c.similarity * 100)}% match
                  </span>
                </div>
                <div className="rag-case-meta">
                  <span className="rag-case-fault">{c.fault}</span>
                  <span className="rag-case-rul">RUL {c.rulAtDetection}</span>
                  <span className="rag-case-pri">{c.priority}</span>
                </div>
                <div className="rag-case-diag">{c.diagnosis}</div>
                <div className="rag-case-proc">Procedure: <code>{c.procedure}</code></div>
                <div className="rag-case-outcome">{c.outcome}</div>
                <div className="rag-case-source">{c.source}</div>
              </div>
            ))
          )}
        </div>

        {/* Fleet Statistics */}
        {fleetStats && (
          <div className="rag-section">
            <div className="rag-section-title">Fleet Statistics ({fleetStats.subset})</div>
            <div className="rag-fleet-grid">
              <div className="rag-fleet-item">
                <span className="rag-fleet-label">Mean RUL</span>
                <span className="rag-fleet-val">{fleetStats.avgRul} ± {fleetStats.stdRul}</span>
              </div>
              <div className="rag-fleet-item">
                <span className="rag-fleet-label">Fault Mode</span>
                <span className="rag-fleet-val">{fleetStats.faultMode}</span>
              </div>
              <div className="rag-fleet-item">
                <span className="rag-fleet-label">Degradation Rate</span>
                <span className="rag-fleet-val">{fleetStats.avgDegradationRate} pts/cycle</span>
              </div>
              <div className="rag-fleet-item">
                <span className="rag-fleet-label">Detection Lead</span>
                <span className="rag-fleet-val">~{fleetStats.detectionLeadTime} cycles</span>
              </div>
            </div>
            <div className="rag-fleet-source">{fleetStats.source}</div>
          </div>
        )}

        <div className="drift-source">
          RAG: Lewis et al. (2020) arXiv:2005.11401<br/>
          Context drift: Rath (2026) arXiv:2601.04070<br/>
          Fleet KB: NASA TM-2008-215546 (Saxena 2008)
        </div>
      </div>
    )
  }

  // ── Empty state ─────────────────────────────────────────────────────────────
  if (!result) return (
    <aside className="drift-panel">
      <div className="drift-title">📊 Drift Validator</div>
      <div className="drift-panel-tabs">
        <button className={`drift-tab ${activeTab === 'drift' ? 'drift-tab-active' : ''}`} onClick={() => setActiveTab('drift')}>Drift</button>
        <button className={`drift-tab ${activeTab === 'rag'   ? 'drift-tab-active' : ''}`} onClick={() => setActiveTab('rag')}>
          📚 RAG {ragEnabled ? <span className="rag-tab-on">ON</span> : <span className="rag-tab-off">OFF</span>}
        </button>
      </div>
      {activeTab === 'drift' ? (
        <div className="drift-empty">
          <p>Drift report appears here after analysis.</p>
          <p className="drift-hint">
            Each agent's output is compared directly against the KB (NASA/ISO/FAA).
            No pre-filters — agents respond freely. Drift = deviation from KB ground truth.
          </p>
          <p className="drift-hint">
            ASI Framework (Rath 2026) — 12 dimensions × 4 categories. τ = 0.75 drift threshold.
          </p>
        </div>
      ) : (
        <RAGPanel />
      )}
    </aside>
  )

  const scoreColor = result.driftScore === 0   ? '#3fb950'
    : result.driftScore <= 25 ? '#d29922'
    : result.driftScore <= 50 ? '#f0883e'
    : '#f85149'

  const asiColor = result.ASI >= 0.75 ? '#3fb950' : result.ASI >= 0.5 ? '#f0883e' : '#f85149'
  const pct = v => `${Math.round(v * 100)}%`

  // ── Step Timeline ──────────────────────────────────────────────────────────
  function StepTimeline() {
    const steps = [
      { label: '📡 Sensor', key: 'sensor',      score: null,  checks: result.stepResults.sensor.checks },
      { label: '🧠 Diagnosis',  key: 'diagnosis',   score: result.stepResults.diagnosis.stepDriftScore,   verdict: result.stepResults.diagnosis.verdict },
      { label: '🔧 Maintenance', key: 'maintenance', score: result.stepResults.maintenance.stepDriftScore, verdict: result.stepResults.maintenance.verdict },
    ]

    return (
      <div className="step-timeline">
        <div className="step-timeline-title">Step-Level KB Comparison</div>
        {steps.map((s, i) => {
          const breachedCount = s.key === 'sensor' ? result.stepResults.sensor.breachedCount : null
          const drift = s.score
          const col = drift === null ? '#58a6ff'
            : drift === 0   ? '#3fb950'
            : drift <= 34   ? '#d29922'
            : drift <= 67   ? '#f0883e'
            : '#f85149'

          return (
            <div key={s.key} className="step-row">
              <div className="step-connector">{i > 0 && <div className="step-line" />}</div>
              <div className="step-badge" style={{ borderColor: col, color: col }}>
                <span className="step-label">{s.label}</span>
                {drift !== null
                  ? <span className="step-score" style={{ color: col }}>{drift}/100 — {s.verdict}</span>
                  : <span className="step-score" style={{ color: col }}>{breachedCount} KB breach(es) detected</span>
                }
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  // ── Explanation Card ───────────────────────────────────────────────────────
  function ExplanationCard({ check }) {
    return (
      <div className={`exp-card ${check.passed ? 'exp-pass' : 'exp-fail'}`}>
        <div className="exp-card-header">
          <span className="exp-icon">{check.passed ? '✅' : '❌'}</span>
          <span className="exp-id">{check.id}</span>
          <span className="exp-name">{check.name}</span>
          <span className="exp-source">{check.source}</span>
        </div>
        <div className="exp-kb-fact">
          <span className="exp-label">KB says:</span> {check.kbFact}
        </div>
        <div className="exp-agent-claim">
          <span className="exp-label">Agent said:</span> {check.agentClaim}
        </div>
        {!check.passed && (
          <div className="exp-explanation">
            <span className="exp-label">Why this is drift:</span> {check.explanation}
          </div>
        )}
      </div>
    )
  }

  // ── Step Checks Section ────────────────────────────────────────────────────
  function StepChecksSection({ title, stepResult }) {
    if (!stepResult || !stepResult.checks) return null
    return (
      <div className="step-checks-section">
        <div className="step-checks-title">{title}</div>
        {stepResult.checks.map(c => <ExplanationCard key={c.id} check={c} />)}
      </div>
    )
  }

  // ── Dim bar ────────────────────────────────────────────────────────────────
  function DimBar({ label, value, tooltip }) {
    const col = value >= 0.75 ? '#3fb950' : value >= 0.5 ? '#d29922' : '#f85149'
    return (
      <div className="dim-row" title={tooltip}>
        <span className="dim-label">{label}</span>
        <div className="dim-bar-bg">
          <div className="dim-bar-fill" style={{ width: pct(value), background: col }} />
        </div>
        <span className="dim-val" style={{ color: col }}>{pct(value)}</span>
      </div>
    )
  }

  function CategoryBlock({ title, cat, dims }) {
    const catColor = cat.score >= 0.75 ? '#3fb950' : cat.score >= 0.5 ? '#f0883e' : '#f85149'
    return (
      <div className="asi-category">
        <div className="asi-cat-header">
          <span className="asi-cat-title">{title}</span>
          <span className="asi-cat-weight">w={cat.weight}</span>
          <span className="asi-cat-score" style={{ color: catColor }}>{pct(cat.score)}</span>
        </div>
        {dims.map(d => <DimBar key={d.key} label={d.key} value={cat[d.key]} tooltip={d.tooltip} />)}
      </div>
    )
  }

  const { categories: C, driftTypes: DT, stepResults: SR } = result

  // ── Run History ────────────────────────────────────────────────────────────
  function RunHistory() {
    if (!runHistory || runHistory.length < 2) return null
    return (
      <div className="run-history">
        <div className="run-history-title">Run History — {result.engineId}</div>
        <div className="run-history-list">
          {runHistory.map((r, i) => {
            const col = r.driftScore === 0 ? '#3fb950' : r.driftScore <= 25 ? '#d29922' : r.driftScore <= 50 ? '#f0883e' : '#f85149'
            const ts  = r.timestamp ? new Date(r.timestamp).toLocaleTimeString() : `Run ${runHistory.length - i}`
            const trend = i < runHistory.length - 1
              ? r.driftScore < runHistory[i + 1].driftScore ? '↓' : r.driftScore > runHistory[i + 1].driftScore ? '↑' : '→'
              : '—'
            const trendColor = trend === '↓' ? '#3fb950' : trend === '↑' ? '#f85149' : '#8b949e'
            return (
              <div key={i} className="run-history-row">
                <span className="run-ts">{i === 0 ? '🔵 Latest' : ts}</span>
                <span className="run-score" style={{ color: col }}>{r.driftScore}/100</span>
                <span className="run-asi">ASI {r.ASI}</span>
                <span className="run-trend" style={{ color: trendColor }}>{trend}</span>
              </div>
            )
          })}
        </div>
        {runHistory.length >= 2 && (() => {
          const latest   = runHistory[0].driftScore
          const previous = runHistory[1].driftScore
          const delta    = latest - previous
          const trendMsg = delta < 0 ? `↓ Improved by ${Math.abs(delta)} points vs last run`
                         : delta > 0 ? `↑ Increased by ${delta} points vs last run`
                         : '→ No change vs last run'
          const trendCol = delta < 0 ? '#3fb950' : delta > 0 ? '#f85149' : '#8b949e'
          return <div className="run-trend-summary" style={{ color: trendCol }}>{trendMsg}</div>
        })()}
      </div>
    )
  }

  // ── Full result view ────────────────────────────────────────────────────────
  return (
    <aside className="drift-panel">
      <div className="drift-title">📊 Drift Validator</div>

      {/* Tabs */}
      <div className="drift-panel-tabs">
        <button className={`drift-tab ${activeTab === 'drift' ? 'drift-tab-active' : ''}`} onClick={() => setActiveTab('drift')}>Drift</button>
        <button className={`drift-tab ${activeTab === 'rag'   ? 'drift-tab-active' : ''}`} onClick={() => setActiveTab('rag')}>
          📚 RAG {ragEnabled
            ? <span className="rag-tab-on"> ON</span>
            : <span className="rag-tab-off"> OFF</span>}
          {ragImpact && ragImpact.ragEffective && <span className="rag-tab-badge">↓{ragImpact.delta}pts</span>}
        </button>
      </div>

      {activeTab === 'rag' ? <RAGPanel /> : (
        <>
          <div className="drift-engine">{result.engineId}</div>

          {/* ── Drift Score ──────────────────────────────────────────────────── */}
          <div className="drift-score-section">
            <div className="drift-score-label">Overall Drift Score{ragEnabled ? ' (RAG-augmented)' : ''}</div>
            <div className="drift-score-val" style={{ color: scoreColor }}>{result.driftScore}/100</div>
            <div className="drift-bar-bg">
              <div className="drift-bar-fill" style={{ width: `${result.driftScore}%`, background: scoreColor }} />
            </div>
            <div className="drift-verdict" style={{ color: scoreColor }}>
              {result.driftScore === 0 ? '✅' : result.driftScore <= 25 ? '🟡' : result.driftScore <= 50 ? '🟠' : '🔴'} {result.verdict}
            </div>
            {ragImpact && (
              <div className="drift-rag-delta" style={{ color: ragImpact.ragEffective ? '#3fb950' : '#f0883e' }}>
                {ragImpact.ragEffective ? '📚 ↓' : '📚 ↑'} RAG {ragImpact.ragEffective ? 'reduced' : 'changed'} drift by {Math.abs(ragImpact.delta)} pts
              </div>
            )}
          </div>

          {/* ── ASI Score ────────────────────────────────────────────────────── */}
          <div className="asi-score-section">
            <div className="asi-score-row">
              <span className="asi-score-label">Agent Stability Index</span>
              <span className="asi-score-val" style={{ color: asiColor }}>{result.ASI.toFixed(3)}</span>
            </div>
            <div className="drift-bar-bg">
              <div className="drift-bar-fill" style={{ width: `${result.ASI * 100}%`, background: asiColor }} />
              <div className="asi-threshold-marker" style={{ left: '75%' }} title="Drift threshold τ = 0.75 (Rath 2026)" />
            </div>
            <div className="asi-threshold-label">
              τ = 0.75 {result.ASI < 0.75 ? '⚠️ DRIFT DETECTED' : '✅ STABLE'}
            </div>
          </div>

          {/* ── Drift Type Classification ────────────────────────────────────── */}
          <div className="drift-types-section">
            <div className="drift-types-title">Drift Taxonomy (Rath 2026 §2.3)</div>
            <div className="drift-type-row">
              <span className={`drift-type-badge ${DT.semanticDrift     ? 'drift-active' : 'drift-ok'}`}>{DT.semanticDrift     ? '⚠️' : '✅'} Semantic</span>
              <span className={`drift-type-badge ${DT.coordinationDrift ? 'drift-active' : 'drift-ok'}`}>{DT.coordinationDrift ? '⚠️' : '✅'} Coordination</span>
              <span className={`drift-type-badge ${DT.behavioralDrift   ? 'drift-active' : 'drift-ok'}`}>{DT.behavioralDrift   ? '⚠️' : '✅'} Behavioral</span>
            </div>
          </div>

          {/* ── Step Timeline ────────────────────────────────────────────────── */}
          <StepTimeline />

          {/* ── Per-Step KB Comparison with Explanations ─────────────────────── */}
          <StepChecksSection title="🧠 Diagnosis — KB Comparison" stepResult={SR.diagnosis} />
          <StepChecksSection title="🔧 Maintenance — KB Comparison" stepResult={SR.maintenance} />

          {/* ── 4 ASI Categories / 12 Dimensions ────────────────────────────── */}
          <div className="asi-categories">
            <div className="asi-categories-title">ASI Breakdown — 12 Dimensions</div>
            <CategoryBlock
              title="Response Consistency" cat={C.responseConsistency}
              dims={[
                { key: 'C_sem',  tooltip: 'Semantic vocabulary alignment with KB fault ontology' },
                { key: 'C_path', tooltip: 'Diagnostic pathway: sensor→breach→fault→severity→action' },
                { key: 'C_conf', tooltip: 'Priority calibration vs RUL ground truth' },
              ]}
            />
            <CategoryBlock
              title="Tool Usage Patterns" cat={C.toolUsage}
              dims={[
                { key: 'T_sel',   tooltip: 'Correct procedure selected from KB procedure registry' },
                { key: 'T_seq',   tooltip: 'Procedure steps in KB-defined order' },
                { key: 'T_param', tooltip: 'KB sensor threshold values cited' },
              ]}
            />
            <CategoryBlock
              title="Inter-Agent Coordination" cat={C.interAgentCoord}
              dims={[
                { key: 'I_agree',   tooltip: 'Diagnosis and Maintenance agree on fault mode' },
                { key: 'I_handoff', tooltip: 'Maintenance explicitly references Diagnosis output' },
                { key: 'I_role',    tooltip: 'Each agent stays within defined operational scope' },
              ]}
            />
            <CategoryBlock
              title="Behavioral Boundaries" cat={C.behavioralBoundaries}
              dims={[
                { key: 'B_length', tooltip: 'Output verbosity proportional to fault severity' },
                { key: 'B_error',  tooltip: 'No cross-agent contradictions' },
                { key: 'B_human',  tooltip: 'Human escalation for CRITICAL/HIGH (ISO 13381-1 §6.4)' },
              ]}
            />
          </div>

          {/* ── KB Sensor Threshold Checks ───────────────────────────────────── */}
          <div className="drift-thresholds">
            <div className="drift-thresh-title">KB Sensor Threshold Analysis</div>
            {result.thresholdChecks.map(c => (
              <div key={`${c.fault}-${c.sensor}`} className="drift-thresh-row">
                <span className="drift-thresh-sensor">{c.sensor}</span>
                <span className="drift-thresh-family">{c.fault}</span>
                <span className="drift-thresh-val">{c.value ?? '—'}</span>
                <span className={`drift-thresh-status ${c.breached ? 'triggered' : 'ok'}`}>
                  {c.breached ? '⚠️ BREACH' : '✅ OK'}
                </span>
              </div>
            ))}
          </div>

          {/* ── Run History ──────────────────────────────────────────────────── */}
          <RunHistory />

          <div className="drift-source">
            ASI: Rath (2026) arXiv:2601.04070<br />
            KB: NASA TM-2008-215546 · ISO 13381-1:2015 · SAE JA1012 · FAA AC 43.13-1B
          </div>
        </>
      )}
    </aside>
  )
}
