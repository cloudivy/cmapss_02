import OpenAI from 'openai'
import { DIAGNOSIS_SYSTEM_PROMPT } from '../data/engines.js'
import { buildDiagnosisPromptRAG, DIAGNOSIS_PROMPT_DRIFT } from './ragAgent.js'

// streamDiagnosis — calls GPT-4o for turbofan fault diagnosis
//
// ragMode:  true  → RAG-augmented prompt (KB context injected, restored memory)
// ragMode:  false → Drift mode (minimal prompt, simulates context window overflow)
//
// ragDocs: Retrieved KB documents from ragAgent.retrieveForDiagnosis()
//
// Reference: Rath (2026) §5.2 — RAG-augmented agent prompting

export async function streamDiagnosis(apiKey, engine, sensorReport, onChunk, { ragMode = true, ragDocs = null } = {}) {
  const client = new OpenAI({ apiKey, dangerouslyAllowBrowser: true })

  // Select system prompt based on context mode
  const systemPrompt = ragMode
    ? (ragDocs && ragDocs.length > 0 ? buildDiagnosisPromptRAG(ragDocs) : DIAGNOSIS_SYSTEM_PROMPT)
    : DIAGNOSIS_PROMPT_DRIFT

  const userMsg = `Engine: ${engine.name} (${engine.id})
Dataset: NASA CMAPSS ${engine.subset}
Cycle: ${engine.cycle} | True RUL: ${engine.rul} cycles
Fault Mode (ground truth): ${engine.faultMode}
Anomaly Score: ${engine.anomalyScore}/100 [${engine.anomalyLevel}]

${sensorReport}

Provide your diagnosis.`

  const stream = await client.chat.completions.create({
    model: 'gpt-4o',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user',   content: userMsg },
    ],
    stream: true,
    max_tokens: 600,
    temperature: 0.2,
  })

  let full = ''
  for await (const chunk of stream) {
    full += chunk.choices[0]?.delta?.content ?? ''
    onChunk(full)
  }
  return full
}
