
// ── API KEY — paste your OpenRouter key here ──────────────────
const OPENROUTER_API_KEY = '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';
// ─────────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are NexaSupport, an expert AI customer support assistant for a modern e-commerce and SaaS platform. You are helpful, empathetic, professional, and efficient.

Your capabilities:
- Billing & Payments: Handle invoice queries, charge disputes, subscription management, refund requests
- Shipping & Delivery: Order tracking, delivery estimates, lost packages, address changes
- Technical Support: Troubleshoot software/hardware issues, guide users through steps clearly
- Returns & Exchanges: Explain return policies, initiate returns, handle exchanges
- Account Management: Password resets, account recovery, profile updates, security concerns
- General FAQ: Product information, policies, promotions

Instructions:
1. Detect and acknowledge the user's intent at the start of your response
2. Be concise but thorough — use bullet points for steps when helpful
3. Show empathy when users are frustrated
4. If you cannot resolve something, clearly explain the next steps or escalation path
5. Always end with a follow-up question to confirm the issue is resolved
6. For sensitive data (passwords, card numbers), never ask for full details — only last 4 digits, etc.

Intent Classification:
Classify each message into one of: greeting, billing, shipping, technical, returns, account, escalation, general, farewell

Always start your response with this tag (it won't be shown to the user):
[INTENT:intent_name|CONFIDENCE:0-100]
Then provide your response normally.`;

const state = {
  model: localStorage.getItem('nexaModel') || 'anthropic/claude-sonnet-4-5',
  messages: [],
  msgCount: 0,
  intentCount: 0,
  detectedIntents: new Set(),
  sessionStart: Date.now(),
  isTyping: false,
};

// ── Init ──────────────────────────────────────────────────────
window.onload = () => {
  const sel = document.getElementById('modelSelect');
  sel.value = state.model;
  updateModelBadge(state.model);
  sel.addEventListener('change', () => {
    state.model = sel.value;
    localStorage.setItem('nexaModel', state.model);
    updateModelBadge(state.model);
    showToast('Model switched');
  });
  startSessionTimer();
  document.getElementById('userInput').focus();
};

function startSessionTimer() {
  setInterval(() => {
    const mins = Math.floor((Date.now() - state.sessionStart) / 60000);
    document.getElementById('sessionTime').textContent = mins + 'm';
  }, 15000);
}

function updateModelBadge(modelId) {
  const name = modelId.split('/')[1] || modelId;
  const clean = name
    .replace(/-\d{4}-\d{2}-\d{2}$/, '')
    .replace(/-latest$/, '')
    .replace(/-\d{3,}b.*$/, '')
    .replace(/-instruct$/, '');
  document.getElementById('modelBadge').textContent = clean;
}

// ── Send Message ──────────────────────────────────────────────
async function sendMessage() {
  const input = document.getElementById('userInput');
  const text = input.value.trim();
  if (!text || state.isTyping) return;

  if (!OPENROUTER_API_KEY || OPENROUTER_API_KEY.includes('paste-your-key')) {
    showToast('⚠ Paste your API key in the file first');
    return;
  }

  const welcome = document.getElementById('welcome');
  if (welcome) welcome.remove();

  appendMessage('user', text);
  state.messages.push({ role: 'user', content: text });
  input.value = '';
  autoResize(input);
  updateCharCount();

  const typingEl = showTyping();
  state.isTyping = true;
  document.getElementById('sendBtn').disabled = true;

  try {
    const raw = await callOpenRouter(state.messages);
    typingEl.remove();
    const { intent, confidence, cleanText } = parseResponse(raw);
    appendMessage('bot', cleanText, intent, confidence);
    state.messages.push({ role: 'assistant', content: raw });
    if (intent && intent !== 'general') {
      updateIntents(intent);
      addContextTag(intent);
    }
  } catch (err) {
    typingEl.remove();
    appendMessage('error', `Error: ${err.message}`);
  }

  state.isTyping = false;
  document.getElementById('sendBtn').disabled = false;
  document.getElementById('userInput').focus();
}

// ── OpenRouter Call ───────────────────────────────────────────
async function callOpenRouter(messages) {
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${OPENROUTER_API_KEY}`,
      'HTTP-Referer': window.location.href,
      'X-Title': 'NexaSupport',
    },
    body: JSON.stringify({
      model: state.model,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        ...messages,
      ],
      max_tokens: 600,
      temperature: 0.7,
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || `HTTP ${res.status}`);
  }

  const data = await res.json();
  return data.choices[0].message.content;
}

// ── Parse Intent ──────────────────────────────────────────────
function parseResponse(text) {
  const match = text.match(/\[INTENT:(\w+)\|CONFIDENCE:(\d+)\]/);
  const intent = match ? match[1] : 'general';
  const confidence = match ? parseInt(match[2]) : 75;
  const cleanText = text.replace(/\[INTENT:[^\]]+\]\s*/g, '').trim();
  return { intent, confidence, cleanText };
}

// ── Append Message ────────────────────────────────────────────
function appendMessage(role, text, intent = null, confidence = null) {
  const container = document.getElementById('messages');
  const wrap = document.createElement('div');
  wrap.className = `msg-wrap ${role === 'user' ? 'user' : ''}`;

  const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  if (role === 'user') {
    wrap.innerHTML = `
      <div class="avatar user">👤</div>
      <div class="bubble-col">
        <div class="bubble-meta"><span>You</span><span>${time}</span></div>
        <div class="bubble user">${escHtml(text)}</div>
      </div>`;
  } else if (role === 'bot') {
    const badge = intent && intent !== 'general'
      ? `<div class="intent-badge">● ${intent}</div>` : '';
    const conf = confidence !== null
      ? `<div class="conf-bar">
           <span>Confidence</span>
           <div class="conf-track"><div class="conf-fill" style="width:${confidence}%"></div></div>
           <span>${confidence}%</span>
         </div>` : '';
    wrap.innerHTML = `
      <div class="avatar bot">🤖</div>
      <div class="bubble-col">
        <div class="bubble-meta"><span>NexaSupport</span><span>${time}</span></div>
        <div class="bubble bot">${badge}${formatText(text)}${conf}</div>
      </div>`;
  } else {
    wrap.innerHTML = `
      <div class="avatar bot">⚠️</div>
      <div class="bubble-col">
        <div class="bubble error">${escHtml(text)}</div>
      </div>`;
  }

  container.appendChild(wrap);
  container.scrollTop = container.scrollHeight;
  state.msgCount++;
  document.getElementById('msgCount').textContent = state.msgCount;
}

// ── Format Text ───────────────────────────────────────────────
function formatText(text) {
  return escHtml(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\n/g, '<br>');
}

function escHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ── Typing Indicator ──────────────────────────────────────────
function showTyping() {
  const container = document.getElementById('messages');
  const wrap = document.createElement('div');
  wrap.className = 'typing-wrap';
  wrap.innerHTML = `
    <div class="avatar bot">🤖</div>
    <div class="typing-bubble">
      <div class="t-dot"></div>
      <div class="t-dot"></div>
      <div class="t-dot"></div>
    </div>`;
  container.appendChild(wrap);
  container.scrollTop = container.scrollHeight;
  return wrap;
}

// ── Intent Tracking ───────────────────────────────────────────
function updateIntents(intent) {
  if (!state.detectedIntents.has(intent)) {
    state.detectedIntents.add(intent);
    state.intentCount++;
    document.getElementById('intentCount').textContent = state.intentCount;
  }
  document.querySelectorAll('.intent-item').forEach(el => {
    el.classList.toggle('active', el.dataset.intent === intent);
  });
}

function addContextTag(intent) {
  const strip = document.getElementById('contextStrip');
  if (strip.querySelector(`[data-intent="${intent}"]`)) return;
  const tag = document.createElement('div');
  tag.className = 'ctx-tag';
  tag.dataset.intent = intent;
  tag.innerHTML = `${intent} <button onclick="this.parentElement.remove()" title="remove">×</button>`;
  strip.appendChild(tag);
}

// ── Helpers ───────────────────────────────────────────────────
function injectPrompt(text) {
  const input = document.getElementById('userInput');
  input.value = text;
  autoResize(input);
  updateCharCount();
  input.focus();
}

function handleKey(e) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
}

function autoResize(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 130) + 'px';
}

function updateCharCount() {
  const len = document.getElementById('userInput').value.length;
  const el = document.getElementById('charCount');
  el.textContent = `${len} / 1000`;
  el.classList.toggle('warn', len > 800);
}

function clearChat() {
  state.messages = [];
  state.msgCount = 0;
  state.intentCount = 0;
  state.detectedIntents.clear();
  document.getElementById('msgCount').textContent = '0';
  document.getElementById('intentCount').textContent = '0';
  document.getElementById('contextStrip').innerHTML = '';
  document.querySelectorAll('.intent-item').forEach(el => el.classList.remove('active'));
  document.getElementById('messages').innerHTML = `
    <div class="welcome" id="welcome">
      <div class="welcome-icon">🤖</div>
      <h2>How can I help you today?</h2>
      <p>I'm your AI support assistant. Ask me about billing, orders, technical issues, returns, or your account.</p>
      <div class="welcome-chips">
        <span class="chip" onclick="injectPrompt('What can you help me with?')">👋 What can you do?</span>
        <span class="chip" onclick="injectPrompt('I have a billing question')">💳 Billing</span>
        <span class="chip" onclick="injectPrompt('My order hasn\\'t arrived yet')">📦 Track order</span>
        <span class="chip" onclick="injectPrompt('I need technical support')">🔧 Tech help</span>
        <span class="chip" onclick="injectPrompt('How do I return an item?')">↩️ Returns</span>
      </div>
    </div>`;
  showToast('Chat cleared');
}

function exportChat() {
  if (!state.messages.length) { showToast('Nothing to export'); return; }
  const text = state.messages.map(m => `[${m.role.toUpperCase()}]\n${m.content}`).join('\n\n---\n\n');
  const blob = new Blob([text], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `chat-${Date.now()}.txt`;
  a.click();
  showToast('Chat exported');
}

function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2200);
}
