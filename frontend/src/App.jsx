import { useState, useCallback } from 'react'
import { ENGINES } from './data/engines.js'
import { generateSensorReport } from './agents/sensorAgent.js'
import { streamDiagnosis } from './agents/diagnosisAgent.js'
import { streamMaintenance } from './agents/maintenanceAgent.js'
import { validateDrift, validateDiagnosisStep, saveRunToMemory, getEngineMemory } from './agents/driftAgent.js'
import { retrieveForDiagnosis, retrieveForMaintenance, simulateContextWindow } from './agents/ragAgent.js'
import Sidebar from './components/Sidebar.jsx'
import Chat from './components/Chat.jsx'
import DriftPanel from './components/DriftPanel.jsx'

let msgId = 0
const newId = () => ++msgId

export default function App() {
  const [apiKey, setApiKey]         = useState('')
  const [keyInput, setKeyInput]     = useState('')
  const [messages, setMessages]     = useState([{
    id: newId(), role: 'system',
    content: '👋 Welcome to the **NASA CMAPSS Predictive Maintenance AI**.\n\nSelect an engine from the sidebar and click **"Analyse"** to run the full multi-agent pipeline:\n1. 🔍 Sensor Monitor\n2. 📚 RAG Retrieval (external knowledge memory)\n3. 🧠 Diagnosis Agent (GPT-4o)\n4. 🔧 Maintenance Planner (GPT-4o)\n5. 📊 Drift Validator\n\nToggle **Context Mode** in the header to compare RAG-grounded vs context-drift behaviour.',
    streaming: false,
  }])
  const [driftResult, setDriftResult]   = useState(null)
  const [driftNoRag, setDriftNoRag]     = useState(null)   // last no-RAG drift for comparison
  const [ragResult, setRagResult]       = useState(null)    // last RAG retrieval metadata
  const [runHistory, setRunHistory]     = useState([])
  const [running, setRunning]           = useState(false)
  const [activeEngine, setActiveEngine] = useState(null)
  const [ragEnabled, setRagEnabled]     = useState(true)    // RAG toggle — core feature

  // ── Message helpers ────────────────────────────────────────────────────
  const addMsg = useCallback((role, content, label = '') => {
    const id = newId()
    setMessages(prev => [...prev, { id, role, content, label, streaming: false }])
    return id
  }, [])

  const addStreaming = useCallback((role, label = '') => {
    const id = newId()
    setMessages(prev => [...prev, { id, role, content: '', label, streaming: true }])
    return id
  }, [])

  const updateMsg = useCallback((id, content) => {
    setMessages(prev => prev.map(m => m.id === id ? { ...m, content } : m))
  }, [])

  const finishMsg = useCallback((id) => {
    setMessages(prev => prev.map(m => m.id === id ? { ...m, streaming: false } : m))
  }, [])

  // ── Run full pipeline for an engine ───────────────────────────────────
  const analyseEngine = useCallback(async (engine) => {
    if (running) return
    if (!apiKey) { addMsg('system', '⚠️ Please enter your OpenAI API key first.'); return }

    setRunning(true)
    setActiveEngine(engine.id)
    setDriftResult(null)
    setRagResult(null)
    setRunHistory(getEngineMemory(engine.id))

    const modeLabel = ragEnabled ? '📚 RAG Memory Mode' : '⚠️ Context Drift Mode'
    addMsg('user',
      `Analyse engine **${engine.name}** (${engine.id}) — RUL: ${engine.rul} cycles, Score: ${engine.anomalyScore}/100\n` +
      `Context Mode: **${modeLabel}**`
    )

    // ── Step 1 — Sensor Agent ─────────────────────────────────────────
    addMsg('agent', '⏳ Running Sensor Monitor Agent…', '📡 Sensor Monitor')
    const sensorReport = generateSensorReport(engine)
    setMessages(prev => {
      const last = [...prev]; last[last.length - 1] = { ...last[last.length - 1], content: sensorReport }; return last
    })

    // ── Step 2 — RAG Retrieval (or drift simulation) ───────────────────
    let diagDocs = null
    let maintDocs = null

    if (ragEnabled) {
      // Retrieve relevant KB documents for diagnosis
      diagDocs = retrieveForDiagnosis(engine, 4)

      const contextSim = simulateContextWindow(
        // Simulate conversation history: each prior run = 1 KB item drifting out
        Array.from({ length: getEngineMemory(engine.id).length + 3 }, (_, i) => `kb_item_${i}`),
        diagDocs
      )

      setRagResult({ diagDocs, contextSim })

      const ragSummary =
        `**RAG Retrieval — ${diagDocs.length} KB document(s) retrieved**\n\n` +
        diagDocs.map((d, i) =>
          `\`[KB-${i + 1}]\` **${d.title}** *(${d.source})*\n` +
          `Relevance score: ${d.relevanceScore.toFixed(1)} | Type: ${d.type}`
        ).join('\n') +
        `\n\n**Context Window Simulation:**\n` +
        `- Window size: ${contextSim.windowSize} turns (bounded memory)\n` +
        `- Items drifted out: ${contextSim.driftedOut}\n` +
        `- Items restored by RAG: ${contextSim.memoryGain}\n` +
        `- Context drift risk (without RAG): ${contextSim.driftRisk}%\n\n` +
        `*RAG injects retrieved context into agent prompts, restoring lost historical knowledge.*`

      addMsg('rag', ragSummary, '📚 RAG Retrieval Agent')
    } else {
      // Drift mode — show what context is missing
      const contextSim = simulateContextWindow(
        Array.from({ length: getEngineMemory(engine.id).length + 5 }, (_, i) => `kb_item_${i}`),
        null
      )

      addMsg('rag',
        `**⚠️ Context Drift Mode — No RAG Retrieval**\n\n` +
        `The agent is operating with a **bounded context window** (${contextSim.windowSize} turns).\n\n` +
        `**Simulated memory state:**\n` +
        `- KB items in active window: ${contextSim.inWindow}\n` +
        `- KB items drifted out of context: **${contextSim.driftedOut}** ← lost from memory\n` +
        `- Items restored by RAG: **0** ← no retrieval active\n` +
        `- Estimated context drift risk: **${contextSim.driftRisk}%**\n\n` +
        `The agent will use a minimal system prompt with no KB-specific thresholds,\n` +
        `procedures, or standards — simulating context window overflow.\n\n` +
        `*Enable RAG Memory Mode to compare grounded vs drifted behaviour.*`,
        '⚠️ Context Drift Simulator'
      )
    }

    // ── Step 3 — Diagnosis Agent ──────────────────────────────────────
    // Retrieve maintenance docs now (based on engine state)
    if (ragEnabled) {
      const kbFault = engine.faultMode === 'NOMINAL' ? 'NOMINAL'
        : engine.faultMode
      const kbPriority = engine.rul < 10 ? 'CRITICAL' : engine.rul < 30 ? 'HIGH' : engine.rul < 100 ? 'MEDIUM' : 'LOW'
      maintDocs = retrieveForMaintenance(engine, kbFault, kbPriority, 4)
    }

    const diagLabel = ragEnabled
      ? '🧠 Diagnosis Agent (GPT-4o · RAG-grounded)'
      : '🧠 Diagnosis Agent (GPT-4o · Context Drift)'
    const diagId = addStreaming('agent', diagLabel)
    let diagnosisText = ''
    try {
      diagnosisText = await streamDiagnosis(
        apiKey, engine, sensorReport,
        txt => updateMsg(diagId, txt),
        { ragMode: ragEnabled, ragDocs: diagDocs }
      )
      finishMsg(diagId)
    } catch (e) {
      updateMsg(diagId, `❌ API Error: ${e.message}`)
      finishMsg(diagId)
      setRunning(false)
      return
    }

    // ── Step 3b — Diagnosis Drift Check ───────────────────────────────
    const diagStep = validateDiagnosisStep(engine, diagnosisText)
    const diagIcon = diagStep.stepDriftScore === 0 ? '✅' : diagStep.stepDriftScore <= 34 ? '🟡' : diagStep.stepDriftScore <= 67 ? '🟠' : '🔴'
    addMsg('system',
      `${diagIcon} **Diagnosis Step Drift: ${diagStep.stepDriftScore}/100 — ${diagStep.verdict}**\n\n` +
      diagStep.checks.map(c =>
        `${c.passed ? '✅' : '❌'} **${c.name}**\n` +
        `  KB: ${c.kbFact}\n` +
        `  Agent: ${c.agentClaim}` +
        (c.passed ? '' : `\n  ⚠️ ${c.explanation}`)
      ).join('\n\n'),
      '📊 Diagnosis KB Check'
    )

    // ── Step 4 — Maintenance Agent ────────────────────────────────────
    const maintLabel = ragEnabled
      ? '🔧 Maintenance Planner (GPT-4o · RAG-grounded)'
      : '🔧 Maintenance Planner (GPT-4o · Context Drift)'
    const maintId = addStreaming('agent', maintLabel)
    let maintenanceText = ''
    try {
      maintenanceText = await streamMaintenance(
        apiKey, engine, diagnosisText,
        txt => updateMsg(maintId, txt),
        { ragMode: ragEnabled, ragDocs: maintDocs }
      )
      finishMsg(maintId)
    } catch (e) {
      updateMsg(maintId, `❌ API Error: ${e.message}`)
      finishMsg(maintId)
      setRunning(false)
      return
    }

    // ── Step 5 — Full Drift Validation ────────────────────────────────
    const drift = validateDrift(engine, diagnosisText, maintenanceText)
    drift.ragMode = ragEnabled
    drift.ragDocsCount = ragEnabled ? (diagDocs?.length || 0) : 0
    saveRunToMemory(drift)
    setRunHistory(getEngineMemory(engine.id))
    setDriftResult(drift)
    if (!ragEnabled) setDriftNoRag(drift)

    // ── Step 5b — Maintenance Drift Check ─────────────────────────────
    const maintStep = drift.stepResults.maintenance
    const maintIcon = maintStep.stepDriftScore === 0 ? '✅' : maintStep.stepDriftScore <= 34 ? '🟡' : maintStep.stepDriftScore <= 67 ? '🟠' : '🔴'
    addMsg('system',
      `${maintIcon} **Maintenance Step Drift: ${maintStep.stepDriftScore}/100 — ${maintStep.verdict}**\n\n` +
      maintStep.checks.map(c =>
        `${c.passed ? '✅' : '❌'} **${c.name}**\n` +
        `  KB: ${c.kbFact}\n` +
        `  Agent: ${c.agentClaim}` +
        (c.passed ? '' : `\n  ⚠️ ${c.explanation}`)
      ).join('\n\n'),
      '📊 Maintenance KB Check'
    )

    const driftColor = drift.driftScore === 0 ? '✅' : drift.driftScore <= 25 ? '🟡' : drift.driftScore <= 50 ? '🟠' : '🔴'
    const modeNote = ragEnabled
      ? `📚 RAG Memory active — ${diagDocs?.length || 0} KB documents retrieved and injected.`
      : `⚠️ Context Drift Mode — minimal prompt, no KB retrieval. Enable RAG to compare.`

    addMsg('system',
      `${driftColor} **Overall ASI Drift: ${drift.driftScore}/100 — ${drift.verdict}**\n` +
      `ASI = ${drift.ASI} ${drift.ASI >= 0.75 ? '✅ STABLE' : '⚠️ DRIFT DETECTED'} (τ = 0.75)\n\n` +
      `${modeNote}\n\n` +
      `See Drift Panel → for full 12-dimension breakdown, RAG comparison, and run history.`,
      '📊 Final Drift Score'
    )

    setRunning(false)
  }, [apiKey, ragEnabled, running, addMsg, addStreaming, updateMsg, finishMsg])

  // ── Handle free-text questions ────────────────────────────────────────
  const handleQuestion = useCallback(async (question) => {
    if (running || !question.trim()) return
    if (!apiKey) { addMsg('system', '⚠️ Please enter your OpenAI API key first.'); return }

    setRunning(true)
    addMsg('user', question)
    const replyId = addStreaming('agent', '🤖 Assistant')

    try {
      const { default: OpenAI } = await import('openai')
      const client = new OpenAI({ apiKey, dangerouslyAllowBrowser: true })
      const stream = await client.chat.completions.create({
        model: 'gpt-4o',
        messages: [
          { role: 'system', content: 'You are an expert on the NASA CMAPSS turbofan engine dataset and predictive maintenance. Answer concisely and technically.' },
          { role: 'user', content: question },
        ],
        stream: true, max_tokens: 400, temperature: 0.3,
      })
      let full = ''
      for await (const chunk of stream) { full += chunk.choices[0]?.delta?.content ?? ''; updateMsg(replyId, full) }
      finishMsg(replyId)
    } catch (e) {
      updateMsg(replyId, `❌ Error: ${e.message}`)
      finishMsg(replyId)
    }
    setRunning(false)
  }, [apiKey, running, addMsg, addStreaming, updateMsg, finishMsg])

  return (
    <div className="app">
      {/* Header */}
      <header className="header">
        <div className="header-left">
          <span className="header-icon">✈️</span>
          <div>
            <h1>NASA CMAPSS Predictive Maintenance</h1>
            <p>Multi-Agent AI Framework · GPT-4o · RAG Memory · Drift Validation</p>
          </div>
        </div>

        {/* Context Mode Toggle — core feature */}
        <div className="rag-toggle-box">
          <span className="rag-toggle-label">Context Mode:</span>
          <button
            className={`rag-toggle-btn ${ragEnabled ? 'rag-on' : 'rag-off'}`}
            onClick={() => setRagEnabled(v => !v)}
            title={ragEnabled
              ? 'RAG Memory active — KB documents retrieved and injected into agent prompts'
              : 'Context Drift Mode — minimal prompt, simulating context window overflow'}
          >
            {ragEnabled ? '📚 RAG Memory' : '⚠️ Context Drift'}
          </button>
          <span className="rag-toggle-hint">
            {ragEnabled
              ? 'KB retrieved → low drift'
              : 'No KB context → drift risk'}
          </span>
        </div>

        <div className="api-key-box">
          {apiKey ? (
            <div className="key-set">
              <span className="key-dot">🟢</span>
              <span>API Key set</span>
              <button onClick={() => setApiKey('')} className="btn-sm">Change</button>
            </div>
          ) : (
            <div className="key-input-row">
              <input
                type="password"
                placeholder="Enter OpenAI API key…"
                value={keyInput}
                onChange={e => setKeyInput(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && keyInput && setApiKey(keyInput)}
                className="key-input"
              />
              <button
                onClick={() => keyInput && setApiKey(keyInput)}
                className="btn-primary btn-sm"
              >Set Key</button>
            </div>
          )}
        </div>
      </header>

      <div className="main-layout">
        {/* Sidebar */}
        <Sidebar
          engines={ENGINES}
          activeEngine={activeEngine}
          onAnalyse={analyseEngine}
          running={running}
        />

        {/* Chat */}
        <div className="chat-area">
          <Chat
            messages={messages}
            onQuestion={handleQuestion}
            running={running}
          />
        </div>

        {/* Drift Panel */}
        <DriftPanel
          result={driftResult}
          driftNoRag={driftNoRag}
          ragResult={ragResult}
          ragEnabled={ragEnabled}
          runHistory={runHistory}
        />
      </div>
    </div>
  )
}
