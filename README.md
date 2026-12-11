# 💰 BudgetWise AI — Personal Budget Planner Bot

BudgetWise AI is a modern, responsive, full-stack **Personal Budget Planner Chatbot** powered by the **Google Gemini API** and **SQLite**. It provides structured, actionable personal finance coaching—monthly budgets (50/30/20 rule, zero-based budgeting), expense audits, emergency fund milestones, and debt payoff strategies.

---

## 🌟 Key Features

- **💰 Personal Budget Planner Persona**:
  - Custom monthly budget breakdowns (Needs / Wants / Savings & Debt).
  - Emergency fund planning, expense tracking habits, and cost-cutting audits.
  - Debt Avalanche vs. Debt Snowball payoff strategies.
  - Customizable **Financial Profile** (primary goal, monthly income tier, budgeting style, top expenses, debts/targets).
- **📱 WhatsApp-Style Full-Screen Chat**:
  - Clean landing page with a floating chat launcher icon at the bottom-right corner.
  - Clicking the icon opens the full-screen chatbot workspace with user queries on the right (**You**) and structured bot replies on the left (**BudgetWise AI**).
- **🗄️ SQLite Database for Past & Present Conversations**:
  - Automatically stores all conversations and messages in `data/budgetwise.db` via Node's built-in `node:sqlite`.
  - Switch between past conversations, start new ones, or delete old chats from the sidebar.
- **♾️ Unlimited Queries via Gemini API Key**:
  - Uses `gemini-flash-lite-latest` with an automatic multi-model cascade and built-in offline budget planning fallback.

---

## 🚀 Quick Start

```bash
npm install
npm start
```

The server launches at `http://localhost:3000` and automatically opens your browser.
