// All settings come from environment variables (see .env.example). No secrets in code.
const num = (v, d) => (v !== undefined && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : d);

export const ENGINES = ['chatgpt', 'gemini', 'perplexity', 'aio'];
export const ENGINE_LABEL = { chatgpt: 'ChatGPT', gemini: 'Gemini', perplexity: 'Perplexity', aio: 'Google AI Overviews' };

export const config = {
  model: process.env.GEMINI_MODEL || 'gemini-3.5-flash',
  fallbackModels: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
  monthlyCapUsd: num(process.env.MONTHLY_CAP_USD, 25),
  cost: {
    chatgpt: num(process.env.COST_CHATGPT, 0.002),
    gemini: num(process.env.COST_GEMINI, 0.0024),
    perplexity: num(process.env.COST_PERPLEXITY, 0.00586),
    aio: num(process.env.COST_AIO, 0.002),
  },
  // Perplexity answers barely change between repeats, so it gets one sample whatever the audit asks for.
  samplesFor: (engine, samples) => (engine === 'perplexity' ? 1 : samples),
  maxAttempts: 3,
};

export function missingSettings() {
  return ['DATABASE_URL', 'APP_PASSWORD', 'WORKER_SECRET', 'TREG_TOKEN', 'GEMINI_API_KEY'].filter((k) => !process.env[k]);
}
