/**
 * FitPulse AI - Elite Fitness Coach Client App
 */

// Auto-migrate away from deprecated or slow models
let currentStoredModel = localStorage.getItem('fitpulse_model');
if (!currentStoredModel || currentStoredModel.includes('2.5') || currentStoredModel.includes('2.0') || currentStoredModel.includes('1.5') || currentStoredModel.includes('3.8')) {
  currentStoredModel = 'gemini-flash-lite-latest';
  localStorage.setItem('fitpulse_model', 'gemini-flash-lite-latest');
}

// Application State
const state = {
  apiKey: localStorage.getItem('fitpulse_gemini_api_key') || '',
  selectedModel: currentStoredModel,
  hasServerKey: false,
  conversationId: localStorage.getItem('fitpulse_active_conversation_id') || generateConversationId(),
  conversations: [],
  messages: [],
  userProfile: (() => {
    const saved = JSON.parse(localStorage.getItem('budgetwise_profile') || 'null');
    if (saved && saved.income && !saved.income.includes('$')) {
      return saved;
    }
    const migrated = {
      goal: saved?.goal || 'Build Emergency Fund',
      income: '₹25,000 - ₹50,000 / mo',
      style: saved?.style || '50/30/20 Rule',
      expenses: saved?.expenses || 'Rent, groceries, utilities',
      debt: saved?.debt || 'None'
    };
    localStorage.setItem('budgetwise_profile', JSON.stringify(migrated));
    return migrated;
  })(),
  isStreaming: false,
};

function generateConversationId() {
  return `conv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

// DOM Elements
const chatMessagesEl = document.getElementById('chatMessages');
const welcomeHeroEl = document.getElementById('welcomeHero');
const chatForm = document.getElementById('chatForm');
const messageInput = document.getElementById('messageInput');
const sendBtn = document.getElementById('sendBtn');
const clearChatBtn = document.getElementById('clearChatBtn');
const clearChatHeaderBtn = document.getElementById('clearChatHeaderBtn');
const newChatBtn = document.getElementById('newChatBtn');
const conversationListEl = document.getElementById('conversationList');
const chatLauncher = document.getElementById('chatLauncher');
const openChatBtn = document.getElementById('openChatBtn');
const closeChatBtn = document.getElementById('closeChatBtn');
const openProfileHeaderBtn = document.getElementById('openProfileHeaderBtn');
const historyStatus = document.getElementById('historyStatus');

// Navigation & Modals
const sidebar = document.getElementById('sidebar');
const openSidebarBtn = document.getElementById('openSidebarBtn');
const closeSidebarBtn = document.getElementById('closeSidebarBtn');
const currentModelBadge = document.getElementById('currentModelBadge');
const navKeyBtn = document.getElementById('navKeyBtn');
const keyIndicator = document.getElementById('keyIndicator');
const keyStatusText = document.getElementById('keyStatusText');

// Settings Modal
const settingsModal = document.getElementById('settingsModal');
const openSettingsBtn = document.getElementById('openSettingsBtn');
const closeSettingsBtn = document.getElementById('closeSettingsBtn');
const apiKeyInput = document.getElementById('apiKeyInput');
const toggleKeyVisBtn = document.getElementById('toggleKeyVisBtn');
const modelSelect = document.getElementById('modelSelect');
const testKeyBtn = document.getElementById('testKeyBtn');
const saveSettingsBtn = document.getElementById('saveSettingsBtn');
const connStatusIcon = document.getElementById('connStatusIcon');
const connStatusText = document.getElementById('connStatusText');
const connStatusBox = document.getElementById('connectionStatusBox');

// Profile Modal
const profileModal = document.getElementById('profileModal');
const editProfileBtn = document.getElementById('editProfileBtn');
const closeProfileBtn = document.getElementById('closeProfileBtn');
const profileGoal = document.getElementById('profileGoal');
const profileLevel = document.getElementById('profileLevel');
const profileEquipment = document.getElementById('profileEquipment');
const profileDiet = document.getElementById('profileDiet');
const profileInjuries = document.getElementById('profileInjuries');
const saveProfileBtn = document.getElementById('saveProfileBtn');
const tagGoal = document.getElementById('tagGoal');
const tagLevel = document.getElementById('tagLevel');
const tagEquip = document.getElementById('tagEquip');

if (window.marked) {
  marked.setOptions({
    gfm: true,
    breaks: true,
  });
}

function renderMarkdown(content) {
  if (!window.marked || !window.DOMPurify) return content;
  const rawHtml = marked.parse(content);
  return DOMPurify.sanitize(rawHtml);
}

async function fetchConversations() {
  try {
    const res = await fetch('/api/conversations');
    const data = await res.json();
    state.conversations = Array.isArray(data.conversations) ? data.conversations : [];
    renderConversationList();
    historyStatus.textContent = '';
  } catch (err) {
    console.warn('Could not load conversations from database:', err);
  }
}

function renderConversationList() {
  if (!conversationListEl) return;
  conversationListEl.innerHTML = '';

  if (state.conversations.length === 0) {
    const empty = document.createElement('div');
    empty.style.cssText = 'font-size: 0.78rem; color: var(--text-muted); padding: 6px 4px;';
    empty.textContent = 'No past conversations yet.';
    conversationListEl.appendChild(empty);
    return;
  }

  for (const conv of state.conversations) {
    const item = document.createElement('div');
    item.className = `conversation-item ${conv.id === state.conversationId ? 'active' : ''}`;
    item.onclick = () => {
      if (window.innerWidth <= 768) {
        sidebar.classList.remove('open');
      }
      loadConversation(conv.id);
    };

    const title = document.createElement('span');
    title.className = 'conversation-title';
    title.textContent = conv.title || 'New Conversation';
    title.title = conv.title || 'New Conversation';

    const delBtn = document.createElement('button');
    delBtn.className = 'conversation-delete-btn';
    delBtn.type = 'button';
    delBtn.title = 'Delete conversation';
    delBtn.textContent = '✕';
    delBtn.onclick = (e) => {
      e.stopPropagation();
      deleteConversationById(conv.id);
    };

    item.appendChild(title);
    item.appendChild(delBtn);
    conversationListEl.appendChild(item);
  }
}

async function loadConversation(id) {
  try {
    const res = await fetch(`/api/conversations/${encodeURIComponent(id)}`);
    if (!res.ok) return false;
    const data = await res.json();

    state.conversationId = data.conversation.id;
    localStorage.setItem('fitpulse_active_conversation_id', state.conversationId);
    state.messages = (data.messages || []).map(m => ({ role: m.role, content: m.content }));

    chatMessagesEl.innerHTML = '';
    if (state.messages.length === 0 && welcomeHeroEl) {
      chatMessagesEl.appendChild(welcomeHeroEl);
    } else {
      for (const message of state.messages) {
        const messageEl = createMessageElement(message.role);
        if (message.role === 'user') {
          messageEl.bubble.textContent = message.content;
        } else {
          messageEl.bubble.innerHTML = renderMarkdown(message.content);
          addMessageActions(messageEl.row.querySelector('.msg-body'), message.content);
        }
      }
    }
    renderConversationList();
    return true;
  } catch (err) {
    console.error('Could not load conversation:', err);
    return false;
  }
}

async function startNewConversation() {
  const newId = generateConversationId();
  state.conversationId = newId;
  state.messages = [];
  localStorage.setItem('fitpulse_active_conversation_id', newId);

  chatMessagesEl.innerHTML = '';
  if (welcomeHeroEl) {
    chatMessagesEl.appendChild(welcomeHeroEl);
  }

  try {
    await fetch('/api/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: newId, title: 'New Conversation' })
    });
    await fetchConversations();
  } catch (err) {
    console.warn('Could not create conversation in DB:', err);
  }
}

async function deleteConversationById(id) {
  try {
    await fetch(`/api/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (id === state.conversationId) {
      await fetchConversations();
      if (state.conversations.length > 0) {
        await loadConversation(state.conversations[0].id);
      } else {
        await startNewConversation();
      }
    } else {
      await fetchConversations();
    }
  } catch (err) {
    console.error('Could not delete conversation:', err);
  }
}

function setChatOpen(isOpen) {
  document.querySelector('.app-layout').classList.toggle('open', isOpen);
  chatLauncher.setAttribute('aria-expanded', String(isOpen));
  if (isOpen) {
    messageInput.focus();
  } else {
    chatLauncher.focus();
  }
}

/**
 * Initialize Application
 */
async function init() {
  updateKeyIndicator();
  updateProfileTags();
  currentModelBadge.textContent = getModelDisplayName(state.selectedModel);
  modelSelect.value = state.selectedModel;
  apiKeyInput.value = state.apiKey;
  localStorage.setItem('fitpulse_active_conversation_id', state.conversationId);

  try {
    const res = await fetch('/api/status');
    const data = await res.json();
    state.hasServerKey = data.hasServerKey;
    updateKeyIndicator();
  } catch (err) {
    console.warn('Could not contact server status endpoint:', err);
  }

  setupEventListeners();
  await fetchConversations();

  const loaded = await loadConversation(state.conversationId);
  if (!loaded && state.conversations.length > 0) {
    await loadConversation(state.conversations[0].id);
  }

  autoResizeInput();
}

/**
 * Update Key Indicator Status
 */
function updateKeyIndicator() {
  if (state.apiKey) {
    keyIndicator.className = 'key-indicator configured';
    keyStatusText.textContent = 'Gemini AI Active';
  } else if (state.hasServerKey) {
    keyIndicator.className = 'key-indicator configured';
    keyStatusText.textContent = 'Server Key Active';
  } else {
    keyIndicator.className = 'key-indicator';
    keyStatusText.textContent = 'Add Gemini Key';
  }
}

/**
 * Update Profile tags preview in sidebar
 */
function updateProfileTags() {
  tagGoal.textContent = `Goal: ${state.userProfile.goal}`;
  tagLevel.textContent = `Income: ${state.userProfile.income}`;
  tagEquip.textContent = `Style: ${state.userProfile.style}`;
}

function getModelDisplayName(modelId) {
  const map = {
    'gemini-flash-lite-latest': 'Gemini Flash-Lite (Fastest)',
    'gemini-flash-latest': 'Gemini Flash',
    'gemini-3.5-flash-lite': 'Gemini 3.5 Flash-Lite',
    'gemini-3.8-flash': 'Gemini 3.8 Flash'
  };
  return map[modelId] || modelId;
}

/**
 * Auto-resize textarea
 */
function autoResizeInput() {
  messageInput.style.height = 'auto';
  messageInput.style.height = Math.min(messageInput.scrollHeight, 160) + 'px';
}

function scrollToBottom() {
  chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
}

/**
 * Append user or bot message row to chat
 */
function createMessageElement(role) {
  const row = document.createElement('div');
  row.className = `message-row ${role === 'user' ? 'user-row' : 'bot-row'}`;

  const avatar = document.createElement('div');
  avatar.className = `msg-avatar ${role === 'user' ? 'user-avatar' : 'bot-avatar'}`;
  avatar.textContent = role === 'user' ? '👤' : '💰';

  const body = document.createElement('div');
  body.className = 'msg-body';

  const header = document.createElement('div');
  header.className = 'msg-header';
  const name = document.createElement('span');
  name.className = 'sender-name';
  name.textContent = role === 'user' ? 'You' : 'BudgetWise AI';
  header.appendChild(name);

  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble';

  body.appendChild(header);
  body.appendChild(bubble);

  row.appendChild(avatar);
  row.appendChild(body);

  if (welcomeHeroEl && welcomeHeroEl.parentNode) {
    welcomeHeroEl.remove();
  }

  chatMessagesEl.appendChild(row);
  scrollToBottom();

  return { row, bubble };
}

/**
 * Add copy button to message
 */
function addMessageActions(bodyEl, text) {
  const actions = document.createElement('div');
  actions.className = 'msg-actions';

  const copyBtn = document.createElement('button');
  copyBtn.className = 'action-icon-btn';
  copyBtn.innerHTML = '📋 Copy';
  copyBtn.onclick = () => {
    navigator.clipboard.writeText(text);
    copyBtn.innerHTML = '✅ Copied!';
    setTimeout(() => { copyBtn.innerHTML = '📋 Copy'; }, 2000);
  };

  actions.appendChild(copyBtn);
  bodyEl.appendChild(actions);
}

/**
 * Send Message & Stream Response
 */
async function sendMessage(promptText) {
  const text = (promptText || messageInput.value).trim();
  if (!text || state.isStreaming) return;

  // Clear input
  messageInput.value = '';
  autoResizeInput();

  // 1. Add User Message
  state.messages.push({ role: 'user', content: text });
  const userEl = createMessageElement('user');
  userEl.bubble.textContent = text;

  // 2. Prepare Assistant Bubble
  state.isStreaming = true;
  sendBtn.disabled = true;
  const botEl = createMessageElement('assistant');
  const cursor = document.createElement('span');
  cursor.className = 'streaming-cursor';
  botEl.bubble.appendChild(cursor);

  let fullResponseText = '';

  try {
    const headers = { 'Content-Type': 'application/json' };
    if (state.apiKey) {
      headers['x-gemini-api-key'] = state.apiKey;
    }

    const response = await fetch('/api/chat/stream', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        conversationId: state.conversationId,
        messages: state.messages,
        model: state.selectedModel,
        userProfile: state.userProfile
      })
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error || `Server responded with ${response.status}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop();

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data: ')) continue;
        const jsonStr = trimmed.slice(6);
        if (jsonStr === '[DONE]') continue;

        try {
          const payload = JSON.parse(jsonStr);
          if (payload.chunk) {
            fullResponseText += payload.chunk;
            botEl.bubble.innerHTML = renderMarkdown(fullResponseText);
            botEl.bubble.appendChild(cursor);
            scrollToBottom();
          } else if (payload.error) {
            throw new Error(payload.error);
          }
        } catch (e) {
          if (e.message && e.message !== 'Unexpected end of JSON input') {
            console.error('Stream line parsing error:', e);
          }
        }
      }
    }

    // Finished streaming
    cursor.remove();
    botEl.bubble.innerHTML = renderMarkdown(fullResponseText);
    state.messages.push({ role: 'assistant', content: fullResponseText });
    addMessageActions(botEl.row.querySelector('.msg-body'), fullResponseText);
    fetchConversations();

  } catch (err) {
    cursor.remove();
    botEl.bubble.innerHTML = `<span style="color: #f87171;">⚠️ <strong>Error:</strong> ${err.message || 'Unable to connect to Coach Titan.'}</span>`;
  } finally {
    state.isStreaming = false;
    sendBtn.disabled = false;
    messageInput.focus();
    scrollToBottom();
  }
}

/**
 * Setup Event Listeners
 */
function setupEventListeners() {
  chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    sendMessage();
  });

  messageInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  messageInput.addEventListener('input', autoResizeInput);

  const clearConversation = async () => {
    if (confirm('Delete this conversation and start a fresh one with BudgetWise AI?')) {
      await deleteConversationById(state.conversationId);
    }
  };
  clearChatBtn.addEventListener('click', clearConversation);
  clearChatHeaderBtn.addEventListener('click', clearConversation);
  if (newChatBtn) {
    newChatBtn.addEventListener('click', () => {
      if (window.innerWidth <= 768) {
        sidebar.classList.remove('open');
      }
      startNewConversation();
    });
  }

  chatLauncher.addEventListener('click', () => setChatOpen(true));
  openChatBtn.addEventListener('click', () => setChatOpen(true));
  closeChatBtn.addEventListener('click', () => setChatOpen(false));
  openProfileHeaderBtn.addEventListener('click', openProfileModal);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.querySelector('.app-layout').classList.contains('open')) {
      setChatOpen(false);
    }
  });

  document.addEventListener('click', (e) => {
    const chip = e.target.closest('.prompt-chip') || e.target.closest('.hero-chip');
    if (chip && chip.dataset.prompt) {
      if (window.innerWidth <= 768) {
        sidebar.classList.remove('open');
      }
      sendMessage(chip.dataset.prompt);
    }
  });

  openSidebarBtn.addEventListener('click', () => sidebar.classList.add('open'));
  closeSidebarBtn.addEventListener('click', () => sidebar.classList.remove('open'));

  navKeyBtn.addEventListener('click', openSettingsModal);
  openSettingsBtn.addEventListener('click', openSettingsModal);
  closeSettingsBtn.addEventListener('click', () => settingsModal.classList.remove('active'));

  toggleKeyVisBtn.addEventListener('click', () => {
    if (apiKeyInput.type === 'password') {
      apiKeyInput.type = 'text';
      toggleKeyVisBtn.textContent = '🔒';
    } else {
      apiKeyInput.type = 'password';
      toggleKeyVisBtn.textContent = '👁️';
    }
  });

  testKeyBtn.addEventListener('click', async () => {
    const key = apiKeyInput.value.trim();
    if (!key) {
      setConnectionStatus(false, 'Please paste your Gemini API key first.');
      return;
    }
    setConnectionStatus('testing', 'Testing connection to Gemini API...');
    try {
      const res = await fetch('/api/validate-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: key, model: modelSelect.value })
      });
      const data = await res.json();
      if (data.valid) {
        setConnectionStatus(true, `Successfully connected to ${getModelDisplayName(modelSelect.value)}!`);
      } else {
        setConnectionStatus(false, `Validation failed: ${data.error || 'Invalid API key'}`);
      }
    } catch (err) {
      setConnectionStatus(false, `Connection error: ${err.message}`);
    }
  });

  saveSettingsBtn.addEventListener('click', () => {
    state.apiKey = apiKeyInput.value.trim();
    state.selectedModel = modelSelect.value;
    localStorage.setItem('fitpulse_gemini_api_key', state.apiKey);
    localStorage.setItem('fitpulse_model', state.selectedModel);
    currentModelBadge.textContent = getModelDisplayName(state.selectedModel);
    updateKeyIndicator();
    settingsModal.classList.remove('active');
  });

  editProfileBtn.addEventListener('click', openProfileModal);
  closeProfileBtn.addEventListener('click', () => profileModal.classList.remove('active'));

  saveProfileBtn.addEventListener('click', () => {
    state.userProfile = {
      goal: profileGoal.value,
      income: profileLevel.value,
      style: profileEquipment.value,
      expenses: profileDiet.value || 'Not specified',
      debt: profileInjuries.value || 'None'
    };
    localStorage.setItem('budgetwise_profile', JSON.stringify(state.userProfile));
    updateProfileTags();
    profileModal.classList.remove('active');
  });
}

function openSettingsModal() {
  apiKeyInput.value = state.apiKey;
  modelSelect.value = state.selectedModel;
  settingsModal.classList.add('active');
}

function openProfileModal() {
  profileGoal.value = state.userProfile.goal;
  profileLevel.value = state.userProfile.income;
  profileEquipment.value = state.userProfile.style;
  profileDiet.value = state.userProfile.expenses !== 'Not specified' ? state.userProfile.expenses : '';
  profileInjuries.value = state.userProfile.debt !== 'None' ? state.userProfile.debt : '';
  profileModal.classList.add('active');
}

function setConnectionStatus(status, text) {
  if (status === 'testing') {
    connStatusIcon.textContent = '⏳';
    connStatusText.textContent = text;
    if (connStatusBox) connStatusBox.style.borderColor = '#06b6d4';
  } else if (status === true) {
    connStatusIcon.textContent = '✅';
    connStatusText.textContent = text;
    if (connStatusBox) connStatusBox.style.borderColor = '#10b981';
  } else {
    connStatusIcon.textContent = '❌';
    connStatusText.textContent = text;
    if (connStatusBox) connStatusBox.style.borderColor = '#ef4444';
  }
}

window.addEventListener('DOMContentLoaded', init);
