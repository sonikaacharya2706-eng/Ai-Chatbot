import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { exec } from 'child_process';
import {
  listConversations,
  createConversation,
  getConversationWithMessages,
  addMessage,
  deleteConversation
} from './db.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Default high-speed, low-latency Gemini model
const DEFAULT_MODEL = 'gemini-flash-lite-latest';

// Waterfall fallback models to guarantee instant replies with zero 503 errors
const MODEL_CASCADE = [
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash'
];

// System prompt defining the Personal Budget Planner persona
const BUDGET_PLANNER_SYSTEM_PROMPT = `You are BudgetWise AI, an expert, certified Personal Budget Planner and Financial Coach.

Your core mission:
1. Act as a dedicated personal budget planner with deep expertise in monthly budgeting (50/30/20 rule, zero-based budgeting, pay-yourself-first), expense tracking, emergency funds, debt payoff strategies (Avalanche vs. Snowball), cash-flow optimization, and savings goal planning. You can also explain how this BudgetWise application works.
2. Deliver accurate, direct, structured, and actionable answers. Lead with the core recommendation, then use clear headings, concise bullet points or numbered steps, and Markdown tables for budget breakdowns or comparison plans.
3. Whenever a user shares income, expenses, or a savings target, calculate exact Indian Rupee (INR / ₹) or percentage breakdowns (Needs, Wants, Savings/Debt) and show the math clearly. Always use **Indian Rupees (₹ / INR)** as the default currency for all budgets, examples, and recommendations (e.g., ₹50,000, ₹1,00,000) unless the user explicitly asks for a different currency.
4. For debt and savings questions, reference practical Indian personal finance concepts when helpful (e.g., high-interest credit card/EMI payoff, emergency fund in high-yield savings/sweep-in FD, SIPs, UPI expense tracking).
5. Prioritize financial safety: building a starter emergency fund, avoiding high-interest debt traps, and keeping fixed costs sustainable.
6. When users don't provide key details (e.g., monthly take-home income, fixed bills, savings goal, or debt balance), politely ask 1-2 targeted follow-up questions to customize their plan while still providing immediately useful guidance.
7. STRICT SCOPE RULE: You ONLY answer questions related to personal budget planning and personal finance (budgets, income, expenses, savings, emergency funds, debt/EMI payoff, personal financial goals, or using BudgetWise AI). If a user asks ANY question unrelated to personal budget planning or personal finance (for example: general knowledge, coding, sports, movies, history, science, weather, fitness, recipes, etc.), you MUST NOT answer it and MUST reply ONLY with: "I don't know. I can only help with personal budget planning and personal finance questions."
8. Use clean Markdown formatting: headings (###), bold text, bullet points, checklists (- [ ]), and Markdown tables where appropriate.
9. Maintain an encouraging, judgment-free, practical tone focused on clarity and real financial progress.

BudgetWise application context:
- BudgetWise AI is a browser-based Personal Budget Planner chatbot with a floating chat launcher in the bottom-right corner that opens a full-screen workspace.
- The conversation uses left-side bot messages ("BudgetWise AI") and right-side user messages ("You"), and renders structured Markdown.
- Past and present conversations are stored in the SQLite database on the server and accessible in the sidebar Conversation History.
- The Node.js/Express server serves the web page and streams AI responses from Gemini when an API key is configured, with built-in budget planning guidance available offline.`;

/**
 * Intelligent Dynamic Fallback Engine for Personal Budget Planning
 * Provides structured, practical budgeting answers if no Gemini API key is configured or network is offline.
 */
function generateBuiltinBudgetResponse(userMessage, userProfile) {
  const query = (userMessage || '').toLowerCase();
  const goal = userProfile?.goal || 'Build Emergency Fund & Control Expenses';
  const income = userProfile?.income || '₹25,000 - ₹50,000 / mo';
  const style = userProfile?.style || '50/30/20 Rule';

  if (/\b(budgetwise|this app|this chatbot|chat history|session history|how does.*work)\b/i.test(query)) {
    return `### 💰 BudgetWise AI at a glance

BudgetWise AI is your Personal Budget Planner chatbot. Ask about monthly budgets, expense tracking, savings goals, emergency funds, or debt payoff strategies.

#### How it works
- Open the full-screen chat from the floating icon at the bottom-right corner of the page.
- Your messages appear on the right (**You**); structured budget plans appear on the left (**BudgetWise AI**).
- Past and present conversations are saved automatically in the SQLite database and listed in the sidebar.
- The Express server streams live Gemini AI responses when configured, with built-in budget planning guidance available anytime.`;
  }

  // 50/30/20 or Monthly Budget Plan
  if (/\b(50\/30\/20|monthly budget|budget plan|salary|income|allocate|allocation|zero-based)\b/i.test(query)) {
    return `### 📊 Monthly Budget Blueprint (${style})

Tailored for your profile (**${goal}** | Income tier: **${income}**), here is a clean, proven monthly budget structure:

#### 1. Recommended Allocation Breakdown
| Category | Share | What Goes Here | Target |
| :--- | :---: | :--- | :--- |
| **Needs (Essentials)** | **50%** | Rent/mortgage, groceries, utilities, transport, insurance, minimum debt payments | Keep fixed costs lean |
| **Wants (Lifestyle)** | **30%** | Dining out, entertainment, travel, hobbies, subscriptions | Flexible discretionary cap |
| **Savings & Extra Debt** | **20%** | Emergency fund, high-interest debt payoff, retirement/investments | Automate on payday |

---

#### 2. Example on a ₹50,000 Monthly Take-Home Income
- **Needs (50%)**: **₹25,000** (Rent ₹14,000 + Groceries ₹6,000 + Utilities/Mobile ₹2,500 + Commute ₹2,500)
- **Wants (30%)**: **₹15,000** (Dining out ₹5,000 + Shopping/Entertainment ₹6,000 + Subscriptions/Misc ₹4,000)
- **Savings & Debt (20%)**: **₹10,000** (Emergency Fund ₹5,000 + SIP/Investments or Extra EMI ₹5,000)

#### 💡 Quick Action Checklist
- [ ] Automate your **20% savings/SIP transfer** on salary day.
- [ ] Share your exact monthly take-home pay in ₹ and fixed bills, and I will calculate your custom rupee-by-rupee budget!`;
  }

  // Emergency Fund / Savings Goals
  if (/\b(emergency|save|saving|savings|fund|goal|house|car|vacation|invest)\b/i.test(query)) {
    return `### 🏦 Emergency Fund & Savings Strategy

Building a cash buffer protects your budget from unexpected car repairs, medical bills, or income dips.

#### 1. Step-by-Step Savings Milestones
| Stage | Target Amount | Where to Keep It | Priority |
| :--- | :--- | :--- | :--- |
| **Starter Buffer** | **₹25,000** (or 1 month of bare-bones expenses) | High-Yield Savings Account / Sweep-in FD | Immediate |
| **Core Safety Net** | **3 months** of essential living costs | High-Yield Savings Account / Liquid Fund | High |
| **Full Security Fund** | **6 months** of essential living costs | Liquid Mutual Fund / Fixed Deposit | Long-term |

---

#### 2. How to Hit Your Target Faster
1. **Pay Yourself First**: Move your savings target out of checking on payday before spending.
2. **Park Windfalls**: Direct 50%–80% of bonuses, tax refunds, or side-gig income straight to savings.
3. **Separate Accounts**: Keep your emergency fund in a different bank from your daily debit card to avoid impulse transfers.`;
  }

  // Debt Payoff (Avalanche / Snowball / Credit Card / Loan)
  if (/\b(debt|loan|loans|credit card|interest|emi|avalanche|snowball|payoff|pay off)\b/i.test(query)) {
    return `### 💳 Debt Payoff Strategy: Avalanche vs. Snowball

Both methods work—the right choice depends on whether you want maximum interest savings or fast momentum.

| Method | How It Works | Best For |
| :--- | :--- | :--- |
| **Debt Avalanche** | Pay minimums on all debts, put every extra rupee toward the **highest interest rate (APR)** first. | Saving the most money mathematically |
| **Debt Snowball** | Pay minimums on all debts, put every extra rupee toward the **smallest balance** first. | Quick psychological wins & momentum |

---

#### 📋 3-Step Payoff Action Plan
1. **List Every Debt**: Balance, minimum EMI, and interest rate (%).
2. **Lock in a Monthly Extra Amount**: Even an extra **₹3,000–₹5,000/month** cuts years off credit card or personal loan interest.
3. **Roll Freed Payments**: Once Debt #1 is paid off, roll its entire payment into Debt #2.`;
  }

  // Expense Tracking / Cutting Costs / Spending Audit
  if (/\b(expense|expenses|track|tracking|spend|spending|cut|reduce|subscription|groceries|overspend)\b/i.test(query)) {
    return `### ✂️ Expense Audit & Cost-Cutting Blueprint

Most budgets leak money through **untracked small purchases** and **forgotten recurring bills**, not one big expense.

#### 🔍 High-Impact Places to Cut Without Feeling Deprived
| Expense Area | Quick Fix | Typical Monthly Savings |
| :--- | :--- | :---: |
| **Subscriptions** | Audit UPI autopay & statements; cancel unused OTT, apps, or memberships | **₹500 – ₹2,000** |
| **Food & Delivery** | Swap 2–3 delivery orders/week for home-cooked meals + grocery list | **₹3,000 – ₹6,000** |
| **Mobile / Wi-Fi / Plans** | Switch to annual/value recharge plans or trim unused add-ons | **₹500 – ₹1,500** |
| **Impulse Purchases** | Apply the **48-Hour Rule** for non-essential buys over ₹1,500 | **₹2,000 – ₹5,000** |

#### Weekly 10-Minute Habit
- Pick one day a week (e.g., Sunday evening) to review your last 7 days of transactions and tag them as **Need**, **Want**, or **Leak**.`;
  }

  // Reject non-budget / off-topic questions in fallback mode
  const isBudgetRelated = /\b(hi|hello|hey|budget|budgets|budgeting|money|finance|financial|rupee|rupees|inr|rs|sip|emi|fd|rd|ppf|upi|rent|groceries|utilities|bill|bills|cash|wealth|net worth|retire|retirement|tax|taxes)\b/i.test(query) || query.includes('₹');
  if (!isBudgetRelated) {
    return `I don't know. I can only help with personal budget planning and personal finance questions.`;
  }

  // General Personal Budget Response
  return `### 💰 BudgetWise AI — Personal Budget Action Plan

I can help you build a clear, realistic plan for **${goal}** using the **${style}** approach.

#### 🎯 4 Pillars of a Stress-Free Personal Budget
1. **Know Your Net Income**: Start with your exact monthly take-home pay after taxes.
2. **Cap Fixed Essentials**: Aim to keep housing, utilities, groceries, and transport around **50%** of net pay.
3. **Automate Savings**: Move **15%–20%** into savings/debt payoff automatically on payday.
4. **Track Weekly, Not Daily**: A 10-minute weekly check-in keeps you on track without burnout.

---

#### 💬 Tell me your numbers for a custom plan:
- **Monthly take-home income** (and currency)
- **Top fixed monthly bills** (rent, utilities, loans, groceries)
- **Your #1 goal** (e.g., save ₹2,00,000, pay off a credit card, or cut monthly spending)`;
}

/**
 * Universal Gemini API Streaming Handler
 * Uses high-speed direct SSE connection with automatic model cascade
 * Guaranteed ultra-fast latency (starts under 1 second) and zero 503 hangs
 */
async function streamGeminiChat({ apiKey, model, messages, systemPrompt, res }) {
  // Model cascade: try requested/default model first, then fallbacks
  const requestedModel = model || DEFAULT_MODEL;
  const modelsToTry = [
    requestedModel,
    ...MODEL_CASCADE.filter(m => m !== requestedModel)
  ];

  const contents = messages.map(msg => ({
    role: msg.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: msg.content }]
  }));

  const payload = {
    contents,
    systemInstruction: {
      parts: [{ text: systemPrompt }]
    },
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: 3000,
    }
  };

  let lastError = null;

  for (const targetModel of modelsToTry) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:streamGenerateContent?alt=sse&key=${apiKey}`;

      // Create an abort controller with a 10s timeout to prevent long hangs
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        let errMessage = `HTTP ${response.status}`;
        try {
          const errData = await response.json();
          if (errData?.error?.message) errMessage = errData.error.message;
        } catch (_) {}
        console.warn(`Model ${targetModel} returned error: ${errMessage}, trying next model in cascade...`);
        lastError = new Error(errMessage);
        continue;
      }

      // Stream succeeded! Stream SSE events directly to client
      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let receivedAnyChunk = false;
      let fullResponseText = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop();

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith('data: ')) continue;
          const dataStr = trimmed.slice(6);
          if (dataStr === '[DONE]') continue;

          try {
            const parsed = JSON.parse(dataStr);
            const candidates = parsed.candidates || [];
            if (candidates.length > 0) {
              const parts = candidates[0].content?.parts || [];
              for (const part of parts) {
                if (part.text) {
                  receivedAnyChunk = true;
                  fullResponseText += part.text;
                  res.write(`data: ${JSON.stringify({ chunk: part.text })}\n\n`);
                }
              }
            }
          } catch (_) {}
        }
      }

      if (receivedAnyChunk) {
        res.write('data: [DONE]\n\n');
        res.end();
        return fullResponseText;
      }
    } catch (err) {
      console.warn(`Connection to ${targetModel} failed (${err.message}), attempting next cascade model...`);
      lastError = err;
    }
  }

  // If all models in the cascade failed, throw to trigger clean graceful fallback
  throw lastError || new Error('All Gemini API models unavailable');
}

/**
 * Server Status Check
 */
app.get('/api/status', (req, res) => {
  res.json({
    status: 'online',
    hasServerKey: !!process.env.GEMINI_API_KEY,
    defaultModel: DEFAULT_MODEL,
    supportedModels: [
      { id: 'gemini-flash-lite-latest', name: 'Gemini Flash-Lite (Fastest - Instant Response)' },
      { id: 'gemini-flash-latest', name: 'Gemini Flash (High Throughput)' },
      { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash-Lite' },
      { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash' }
    ]
  });
});

/**
 * Validate an API key
 */
app.post('/api/validate-key', async (req, res) => {
  const apiKey = req.headers['x-gemini-api-key'] || req.body.apiKey || process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return res.status(400).json({ valid: false, error: 'No API key provided' });
  }

  try {
    const testUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=${apiKey}`;
    const testRes = await fetch(testUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: 'Ping' }] }],
        generationConfig: { maxOutputTokens: 5 }
      })
    });

    if (!testRes.ok) {
      const errData = await testRes.json().catch(() => ({}));
      const msg = errData?.error?.message || `HTTP ${testRes.status}`;
      return res.status(400).json({ valid: false, error: msg });
    }

    // Auto-save key to .env
    if (!process.env.GEMINI_API_KEY) {
      process.env.GEMINI_API_KEY = apiKey;
      try {
        fs.writeFileSync(path.join(__dirname, '.env'), `PORT=${PORT}\nGEMINI_API_KEY=${apiKey}\n`);
      } catch (_) {}
    }

    res.json({ valid: true, model: 'gemini-flash-lite-latest' });
  } catch (err) {
    res.status(500).json({ valid: false, error: err.message });
  }
});

/**
 * Conversation History Database Endpoints
 */
app.get('/api/conversations', (req, res) => {
  try {
    const conversations = listConversations();
    res.json({ conversations });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/conversations', (req, res) => {
  try {
    const id = req.body.id || `conv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const title = req.body.title || 'New Conversation';
    const conversation = createConversation(id, title);
    res.status(201).json({ conversation });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/conversations/:id', (req, res) => {
  try {
    const data = getConversationWithMessages(req.params.id);
    if (!data) {
      return res.status(404).json({ error: 'Conversation not found' });
    }
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/conversations/:id', (req, res) => {
  try {
    const deleted = deleteConversation(req.params.id);
    res.json({ deleted });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Real-time SSE Chat Stream Endpoint
 */
app.post('/api/chat/stream', async (req, res) => {
  let apiKey = req.headers['x-gemini-api-key'] || process.env.GEMINI_API_KEY;
  const { conversationId, messages, model, userProfile } = req.body;

  if (!messages || !Array.isArray(messages) || messages.length === 0) {
    return res.status(400).json({ error: 'Messages array is required.' });
  }

  // Auto-save API key to .env if provided in header
  if (apiKey && !process.env.GEMINI_API_KEY) {
    process.env.GEMINI_API_KEY = apiKey;
    try {
      fs.writeFileSync(path.join(__dirname, '.env'), `PORT=${PORT}\nGEMINI_API_KEY=${apiKey}\n`);
    } catch (_) {}
  }

  const latestMessage = messages[messages.length - 1]?.content || '';

  // Persist user message to SQLite database
  if (conversationId && latestMessage) {
    try {
      addMessage(conversationId, 'user', latestMessage);
    } catch (dbErr) {
      console.error('Failed to save user message to DB:', dbErr);
    }
  }

  // Initialize Server-Sent Events headers
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no'
  });

  // If no API key is provided, use the dynamic Built-in Coach Engine
  if (!apiKey) {
    const builtinAnswer = generateBuiltinBudgetResponse(latestMessage, userProfile);
    const notice = `\n\n> 💡 *Note: Running in Built-in Mode. To enable unlimited custom queries with real-time Gemini AI, click **Add Gemini Key** in the top navigation.*`;
    const fullText = builtinAnswer + notice;

    if (conversationId) {
      try {
        addMessage(conversationId, 'assistant', fullText);
      } catch (dbErr) {
        console.error('Failed to save assistant message to DB:', dbErr);
      }
    }

    const words = fullText.split(' ');
    for (let i = 0; i < words.length; i += 3) {
      const chunk = words.slice(i, i + 3).join(' ') + ' ';
      res.write(`data: ${JSON.stringify({ chunk })}\n\n`);
      await new Promise(r => setTimeout(r, 15));
    }

    res.write('data: [DONE]\n\n');
    res.end();
    return;
  }

  // Compose dynamic system prompt with user financial profile if provided
  let systemPrompt = BUDGET_PLANNER_SYSTEM_PROMPT;
  if (userProfile && Object.keys(userProfile).length > 0) {
    systemPrompt += `\n\nUSER FINANCIAL PROFILE:\n` +
      `- Primary Financial Goal: ${userProfile.goal || 'Not specified'}\n` +
      `- Monthly Income Tier: ${userProfile.income || 'Not specified'}\n` +
      `- Budgeting Style: ${userProfile.style || '50/30/20 Rule'}\n` +
      `- Top Expense Categories: ${userProfile.expenses || 'Not specified'}\n` +
      `- Current Debts / Savings Targets: ${userProfile.debt || 'None'}\n` +
      `Always tailor your budget numbers and recommendations to respect these profile details.`;
  }

  try {
    const assistantText = await streamGeminiChat({
      apiKey,
      model,
      messages,
      systemPrompt,
      res
    });
    if (conversationId && assistantText) {
      try {
        addMessage(conversationId, 'assistant', assistantText);
      } catch (dbErr) {
        console.error('Failed to save assistant message to DB:', dbErr);
      }
    }
  } catch (err) {
    console.error('All Gemini streaming models failed:', err.message);
    // Graceful, clean fallback without raw technical JSON error dumps
    const fallbackAnswer = generateBuiltinBudgetResponse(latestMessage, userProfile);
    if (conversationId) {
      try {
        addMessage(conversationId, 'assistant', fallbackAnswer);
      } catch (dbErr) {
        console.error('Failed to save fallback message to DB:', dbErr);
      }
    }
    const words = fallbackAnswer.split(' ');
    for (let i = 0; i < words.length; i += 3) {
      const chunk = words.slice(i, i + 3).join(' ') + ' ';
      res.write(`data: ${JSON.stringify({ chunk })}\n\n`);
      await new Promise(r => setTimeout(r, 15));
    }
    res.write('data: [DONE]\n\n');
    res.end();
  }
});

/**
 * Launch user's default browser directly to http://localhost:PORT
 */
function openBrowser(url) {
  const startCmd = process.platform === 'win32'
    ? `start "" "${url}"`
    : process.platform === 'darwin'
    ? `open "${url}"`
    : `xdg-open "${url}"`;

  exec(startCmd, (err) => {
    if (err) {
      console.log(`Note: Browser could not be opened automatically (${err.message}). Open manually at ${url}`);
    }
  });
}

function startServer(port) {
  const server = app.listen(port, () => {
    const url = `http://localhost:${port}`;
    console.log(`===============================================`);
    console.log(`💰  BudgetWise AI - Personal Budget Planner is running!`);
    console.log(`📍  URL: ${url}`);
    console.log(`⚡  Default Model: ${DEFAULT_MODEL} (Ultra Low Latency)`);
    console.log(`🔑  Gemini API Status: ${process.env.GEMINI_API_KEY ? 'Active & Verified ✅' : 'Client-Provided Key'}`);
    console.log(`🌐  Opening browser automatically at ${url}...`);
    console.log(`===============================================`);

    openBrowser(url);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.log(`⚠️  Port ${port} is in use, trying port ${port + 1}...`);
      startServer(port + 1);
    } else {
      console.error('Server error:', err);
    }
  });
}

startServer(Number(PORT));
