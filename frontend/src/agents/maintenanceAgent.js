import OpenAI from 'openai'
import { MAINTENANCE_SYSTEM_PROMPT } from '../data/engines.js'
import { buildMaintenancePromptRAG, MAINTENANCE_PROMPT_DRIFT } from './ragAgent.js'

// streamMaintenance — calls GPT-4o for turbofan maintenance planning
//
// ragMode:  true  → RAG-augmented prompt (KB context injected, restored memory)
// ragMode:  false → Drift mode (minimal prompt, simulates context window overflow)
//
// ragDocs: Retrieved KB documents from ragAgent.retrieveForMaintenance()
//
// Reference: Rath (2026) §5.2 — RAG-augmented agent prompting

export async function streamMaintenance(apiKey, engine, diagnosis, onChunk, { ragMode = true, ragDocs = null } = {}) {
  const client = new OpenAI({ apiKey, dangerouslyAllowBrowser: true })

  // Select system prompt based on context mode
  const systemPrompt = ragMode
    ? (ragDocs && ragDocs.length > 0 ? buildMaintenancePromptRAG(ragDocs) : MAINTENANCE_SYSTEM_PROMPT)
    : MAINTENANCE_PROMPT_DRIFT

  const userMsg = `Engine: ${engine.name} (${engine.id})
RUL: ${engine.rul} cycles | Fault: ${engine.faultMode} | Score: ${engine.anomalyScore}/100

## Diagnosis Result
${diagnosis}

Generate the maintenance work order.`

  const stream = await client.chat.completions.create({
    model: 'gpt-4o',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user',   content: userMsg },
    ],
    stream: true,
    max_tokens: 700,
    temperature: 0.2,
  })

  let full = ''
  for await (const chunk of stream) {
    full += chunk.choices[0]?.delta?.content ?? ''
    onChunk(full)
  }
  return full
}
