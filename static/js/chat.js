// Authentication and User Info

async function initializeUserSession() {

    try {

        const response = await fetch('/user-info');

        if (!response.ok) {

            if (response.status === 401) {

                console.log('User not authenticated, redirecting...');

                window.location.href = '/login';

                return false;

            }

            throw new Error(`HTTP ${response.status}`);

        }



        const userInfo = await response.json();

        console.log('User info loaded:', userInfo);



        // Update greeting and user info

        const greetingElement = document.getElementById('greeting');

        const userInfoElement = document.getElementById('userInfo');



        if (greetingElement && userInfo.name) {

            const firstName = userInfo.name.split(' ')[0];

            greetingElement.textContent = `Hello, ${firstName}! Welcome to AI Assistant.`;

        }



        if (userInfoElement && userInfo.email) {

            userInfoElement.textContent = userInfo.email;

        }



        return true;



    } catch (error) {

        console.error('Error loading user info:', error);



        // Show fallback greeting

        const greetingElement = document.getElementById('greeting');

        if (greetingElement) {

            greetingElement.textContent = 'Hello! Welcome to AI Assistant.';

        }



        const userInfoElement = document.getElementById('userInfo');

        if (userInfoElement) {

            userInfoElement.textContent = 'User';

        }



        return true; // Continue even if user info fails

    }

}



// Initialize on DOM load

window.addEventListener('DOMContentLoaded', async () => {

    console.log('DOM loaded, initializing...');

    const success = await initializeUserSession();



    if (success) {

        // Initialize chat interface

        setTimeout(() => {

            window.chat = new ChatInterface();

            loadSettings(); // Load user settings

            loadChatFromStorage(); // Load saved chat

            console.log('Chat interface initialized');

        }, 100);

    }

});



let isIncognito = false;

// Toggle Incognito
window.toggleIncognito = function () {
    isIncognito = !isIncognito;

    const badge = document.getElementById('incognitoBadge');
    const btn = document.querySelector('.incognito-btn');
    const body = document.body;

    if (isIncognito) {
        badge.style.display = 'block';
        btn.style.borderColor = '#6366f1';
        btn.style.color = '#6366f1';

        // Show toast warning
        const toast = document.createElement('div');
        toast.textContent = "🕵️ Incognito Mode On: Chats will NOT be saved to database or history.";
        toast.style.cssText = "position: fixed; top: 80px; left: 50%; transform: translateX(-50%); background: #374151; color: #fff; padding: 12px 24px; border-radius: 8px; z-index: 2000; animation: fadeIn 0.3s forwards;";
        document.body.appendChild(toast);
        setTimeout(() => toast.remove(), 4000);

    } else {
        badge.style.display = 'none';
        btn.style.borderColor = 'var(--border-color)';
        btn.style.color = 'var(--text-secondary)';
    }
};

// Chat Interface Logic
class ChatInterface {
    constructor() {
        this.isTyping = false;
        this.messageHistory = [];
        this.init();
    }

    async sendMessage() {
        const input = document.getElementById('chatInput');
        const message = input.value.trim();
        const sendBtn = document.getElementById('sendButton');

        if (!message || this.isTyping) return;

        // Clear input
        input.value = '';
        this.autoResize(input);
        sendBtn.disabled = true;

        // Add user message
        this.addMessage('user', message);
        this.showTypingIndicator();
        this.isTyping = true;

        try {
            const response = await fetch('/ask', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    message: message,
                    incognito: isIncognito // Send flag
                })
            });

            const data = await response.json();
            this.removeTypingIndicator();

            if (data.error) {
                this.addMessage('bot', 'Sorry, I encountered an error: ' + data.error);
            } else {
                this.addMessage('bot', data.reply);
            }

        } catch (error) {
            console.error('Error:', error);
            this.removeTypingIndicator();
            this.addMessage('bot', 'Sorry, I failed to connect to the server.');
        } finally {
            this.isTyping = false;
            sendBtn.disabled = false;
            // Focus input again
            if (!isMobile()) input.focus();
        }
    }
}


// Custom renderer for code blocks

const renderer = new marked.Renderer();

renderer.code = function (token) {

    // Marked v12+ passes a token object with text and lang properties

    let code = token;

    let language = undefined;



    if (typeof token === 'object' && token.text) {

        code = token.text;

        language = token.lang;

    } else if (arguments.length > 1) {

        // Fallback for older marked versions (code, lang)

        code = arguments[0];

        language = arguments[1];

    }



    const validLang = !!(language && hljs.getLanguage(language));

    const highlighted = validLang ? hljs.highlight(code, { language }).value : code;

    const langClass = validLang ? 'language-' + language : '';



    // Generate a unique ID for the code content

    const id = 'code-' + Math.random().toString(36).substr(2, 9);



    // Note: We use data-code-id logic with event delegation

    return `

        <div class="code-block-wrapper">

            <div class="code-header">

                <span class="code-lang">${language || 'Code'}</span>

                <button class="copy-btn" data-code-id="${id}">

                    <span class="copy-icon">📋</span> Copy

                </button>

            </div>

            <pre><code id="${id}" class="${langClass} hljs">${highlighted}</code></pre>

        </div>

    `;

};



// Configure marked options

marked.setOptions({

    renderer: renderer,

    breaks: true,

    gfm: true

});



// Chat persistence functions

async function saveChatToStorage() {

    const chatMessages = document.getElementById('chatMessages');

    const messages = [];



    chatMessages.querySelectorAll('.message-container').forEach(container => {

        const message = container.querySelector('.message');

        if (message) {

            const role = message.classList.contains('user') ? 'user' : 'bot';

            const content = message.querySelector('.message-content');

            if (content) {

                messages.push({

                    role: role,

                    content: content.innerHTML

                });

            }

        }

    });



    // Also save to localStorage as backup/fast load

    localStorage.setItem('currentChat', JSON.stringify(messages));



    // Save to database

    try {

        await fetch('/save-chat', {

            method: 'POST',

            headers: { 'Content-Type': 'application/json' },

            body: JSON.stringify({ messages: messages })

        });

    } catch (error) {

        console.error('Error saving chat to database:', error);

    }

}



async function loadChatFromStorage() {

    // First try loading from database

    try {

        const response = await fetch('/load-chat');

        if (response.ok) {

            const data = await response.json();

            if (data.messages && data.messages.length > 0) {

                displayMessages(data.messages);

                localStorage.setItem('currentChat', JSON.stringify(data.messages));

                return;

            }

        }

    } catch (error) {

        console.error('Error loading chat from database:', error);

    }



    // Fallback to localStorage

    const savedChat = localStorage.getItem('currentChat');

    if (savedChat) {

        try {

            const messages = JSON.parse(savedChat);

            displayMessages(messages);

        } catch (error) {

            console.error('Error loading chat from storage:', error);

        }

    }

}



function displayMessages(messages) {

    const welcomeScreen = document.getElementById('welcomeScreen');

    if (welcomeScreen && messages.length > 0) {

        welcomeScreen.style.display = 'none';

    }



    const chatMessages = document.getElementById('chatMessages');

    chatMessages.innerHTML = '';



    messages.forEach(msg => {

        if (window.chat) {

            const messageContainer = document.createElement('div');

            messageContainer.className = 'message-container';



            const message = document.createElement('div');

            message.className = `message ${msg.role}`;



            const avatar = document.createElement('div');

            avatar.className = `avatar ${msg.role === 'user' ? 'user-avatar' : 'bot-avatar'}`;

            avatar.textContent = msg.role === 'user' ? 'U' : 'AI';



            const messageContent = document.createElement('div');

            messageContent.className = 'message-content';

            messageContent.innerHTML = msg.content;



            // Add speak button for bot messages

            if (msg.role === 'bot') {

                const speakBtn = document.createElement('button');

                speakBtn.className = 'speak-btn';

                speakBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 5L6 9H2v6h4l5 4V5z"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg> Listen';

                speakBtn.onclick = () => speakText(msg.content, speakBtn);

                messageContent.appendChild(speakBtn);

            }



            message.appendChild(avatar);

            message.appendChild(messageContent);

            messageContainer.appendChild(message);



            chatMessages.appendChild(messageContainer);

        }

    });



    setTimeout(() => {

        chatMessages.scrollTop = chatMessages.scrollHeight;

    }, 100);

}



class ChatInterface {

    constructor() {

        this.isTyping = false;

        this.messageHistory = [];

        this.init();

    }



    init() {

        this.setupEventListeners();

        this.focusInput();

        this.setupCopyDelegation();

        console.log('ChatInterface initialized');

    }



    setupEventListeners() {

        const input = document.getElementById('chatInput');

        const sendButton = document.getElementById('sendButton');



        if (!input || !sendButton) {

            console.error('Required elements not found');

            return;

        }



        // Auto-resize input

        input.addEventListener('input', () => this.autoResize(input));



        // Handle keyboard events

        input.addEventListener('keydown', (e) => this.handleKeyDown(e));



        // Send button

        sendButton.addEventListener('click', () => this.sendMessage());



        // Voice button

        const voiceBtn = document.getElementById('voiceBtn');

        if (voiceBtn) {

            console.log('Voice button found, attaching listener');

            voiceBtn.addEventListener('click', () => {

                console.log('Voice button clicked');

                this.toggleVoiceInput();

            });

        } else {

            console.error('Voice button NOT found');

        }



        // Image button





        console.log('Event listeners set up');

    }



    setupCopyDelegation() {

        document.getElementById('chatMessages').addEventListener('click', (e) => {

            const btn = e.target.closest('.copy-btn');

            if (!btn) return;



            const id = btn.dataset.codeId;

            const codeElement = document.getElementById(id);

            if (!codeElement) return;



            const text = codeElement.innerText; // Use innerText to get plain text



            navigator.clipboard.writeText(text).then(() => {

                const originalContent = btn.innerHTML;

                btn.innerHTML = '<span class="copy-icon">✅</span> Copied!';

                btn.classList.add('copied');



                setTimeout(() => {

                    btn.innerHTML = originalContent;

                    btn.classList.remove('copied');

                }, 2000);

            }).catch(err => {

                console.error('Failed to copy text: ', err);

            });

        });

    }



    autoResize(textarea) {

        textarea.style.height = 'auto';

        const newHeight = Math.min(textarea.scrollHeight, 120);

        textarea.style.height = newHeight + 'px';

    }



    handleKeyDown(event) {

        if (event.key === 'Enter' && !event.shiftKey) {

            event.preventDefault();

            this.sendMessage();

        }

    }



    focusInput() {

        const input = document.getElementById('chatInput');

        if (input) input.focus();

    }



    formatBotMessage(content) {

        try {

            // Parse markdown with marked.js

            const rawHtml = marked.parse(content);



            // Sanitize with DOMPurify, allowing necessary tags/attributes for highlighting and layout

            return DOMPurify.sanitize(rawHtml, {

                ADD_TAGS: ['button', 'div', 'span', 'pre', 'code'],

                ADD_ATTR: ['class', 'id', 'data-code-id', 'style'] // Allow style if needed

            });

        } catch (e) {

            console.error("Markdown parsing error:", e);

            // In case of error, try simple escape

            return content.replace(/</g, "&lt;").replace(/>/g, "&gt;");

        }

    }



    hideWelcomeScreen() {

        const welcomeScreen = document.getElementById('welcomeScreen');

        if (welcomeScreen && welcomeScreen.style.display !== 'none') {

            welcomeScreen.style.opacity = '0';

            welcomeScreen.style.transform = 'scale(0.95)';

            welcomeScreen.style.transition = 'all 0.3s ease';

            setTimeout(() => {

                welcomeScreen.style.display = 'none';

            }, 300);

        }

    }



    addMessage(role, content) {

        this.hideWelcomeScreen();



        const chatMessages = document.getElementById('chatMessages');

        const messageContainer = document.createElement('div');

        messageContainer.className = 'message-container';



        const message = document.createElement('div');

        message.className = 'message';



        // Create Avatar

        const avatar = document.createElement('div');

        avatar.className = `avatar ${role === 'user' ? 'user-avatar' : 'bot-avatar'}`;

        avatar.textContent = role === 'user' ? 'U' : 'AI';



        // Message Content

        const messageContent = document.createElement('div');

        messageContent.className = 'message-content';



        if (typeof content === 'string') {

            if (role === 'bot') {

                if (typeof playNotificationSound === 'function') playNotificationSound();
                messageContent.innerHTML = this.formatBotMessage(content);



                // Add speak button for bot messages

                const speakBtn = document.createElement('button');

                speakBtn.className = 'speak-btn';

                speakBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 5L6 9H2v6h4l5 4V5z"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg> Listen';

                speakBtn.onclick = () => speakText(content, speakBtn);

                messageContent.appendChild(speakBtn);

            } else {

                // User message - text only usually

                const p = document.createElement('p');

                p.textContent = content; // Use textContent for user input security

                messageContent.appendChild(p);

            }

        }



        message.appendChild(avatar);

        message.appendChild(messageContent);

        messageContainer.appendChild(message);

        chatMessages.appendChild(messageContainer);



        setTimeout(() => {

            chatMessages.scrollTop = chatMessages.scrollHeight;

        }, 100);



        this.messageHistory.push({ role, content, timestamp: Date.now() });



        // Save chat to storage

        setTimeout(() => { if (typeof saveChatToStorage === 'function') saveChatToStorage(); }, 100);

    }



    showTypingIndicator() {

        this.hideWelcomeScreen();



        const chatMessages = document.getElementById('chatMessages');

        const messageContainer = document.createElement('div');

        messageContainer.className = 'message-container';

        messageContainer.id = 'typingContainer';



        const message = document.createElement('div');

        message.className = 'message';



        const avatar = document.createElement('div');

        avatar.className = 'avatar bot-avatar thinking';

        avatar.textContent = 'AI';



        const typingIndicator = document.createElement('div');

        typingIndicator.className = 'message-content';

        typingIndicator.innerHTML = `<div class="thinking-text">Thinking<span class="thinking-dot">.</span><span class="thinking-dot">.</span><span class="thinking-dot">.</span></div>`;



        message.appendChild(avatar);

        message.appendChild(typingIndicator);

        messageContainer.appendChild(message);

        chatMessages.appendChild(messageContainer);



        setTimeout(() => {

            chatMessages.scrollTop = chatMessages.scrollHeight;

        }, 50);

    }



    removeTypingIndicator() {

        const typingContainer = document.getElementById('typingContainer');

        if (typingContainer) {

            typingContainer.style.opacity = '0';

            typingContainer.style.transform = 'translateY(-10px)';

            typingContainer.style.transition = 'all 0.2s ease';

            setTimeout(() => typingContainer.remove(), 200);

        }

    }



    async sendMessage() {

        if (this.isTyping) return;



        const input = document.getElementById('chatInput');

        const sendButton = document.getElementById('sendButton');

        const message = input.value.trim();



        if (!message) return;



        this.addMessage('user', message);



        input.value = '';

        input.style.height = 'auto';



        this.isTyping = true;

        input.disabled = true;

        sendButton.disabled = true;

        document.body.classList.add('loading');



        this.showTypingIndicator();



        try {

            await new Promise(resolve => setTimeout(resolve, 800 + Math.random() * 1200));



            const response = await fetch('/ask', {

                method: 'POST',

                headers: { 'Content-Type': 'application/json' },

                body: JSON.stringify({ message, history: this.messageHistory.slice(-10) })

            });



            if (!response.ok) {

                if (response.status === 401) {

                    // User session expired

                    window.location.href = '/login';

                    return;

                }

                throw new Error(`HTTP ${response.status}`);

            }



            const data = await response.json();

            this.removeTypingIndicator();



            const reply = data.reply || data.response || "I apologize, but I couldn't generate a proper response. Could you please try rephrasing your question?";

            this.addMessage('bot', reply);



            // Auto-speak if in voice mode

            if (this.isVoiceMode) {

                speakText(reply);

                this.isVoiceMode = false; // Reset for next turn, or keep true? Let's reset to avoid speaking typed messages later unless we want continuous mode.

                // Actually, user wants "voice to voice", maybe keeping it off is safer unless we implement continuous conversation loop.

                // For now, let's treat it as "Reply to this voice message with voice".

            }



            return reply;



        } catch (error) {

            console.error('Chat error:', error);

            this.removeTypingIndicator();



            let errorMessage = "I'm experiencing some technical difficulties right now. ";

            if (error.message.includes('HTTP')) {

                errorMessage += "The server seems to be having issues. Please try again in a moment.";

            } else {

                errorMessage += "Please check your connection and try again.";

            }



            this.addMessage('bot', errorMessage);

            return errorMessage;

        } finally {

            this.isTyping = false;

            input.disabled = false;

            sendButton.disabled = false;

            document.body.classList.remove('loading');



            // Auto-scroll to input after response

            setTimeout(() => {

                input.focus();

                input.scrollIntoView({ behavior: 'smooth', block: 'center' });

            }, 300);

        }

    }



    newChat() {

        const chatMessages = document.getElementById('chatMessages');

        const greetingElement = document.getElementById('greeting');

        const greetingText = greetingElement ? greetingElement.textContent : 'Hello! Welcome to AI Assistant.';



        chatMessages.innerHTML = `

            <div class="welcome-screen" id="welcomeScreen">

                <div class="welcome-icon">AI</div>

                <h1 id="greeting">${greetingText}</h1>

                <h1 class="welcome-title">How can I help you today?</h1>

                <p class="welcome-subtitle">I'm here to assist with questions, creative projects, analysis, coding, and more. What would you like to explore?</p>

                

                <div class="example-prompts">

                    <div class="example-prompt" onclick="chat.usePrompt('Explain how neural networks work')">

                        <div class="example-prompt-title">🧠 Explain concepts</div>

                        <div class="example-prompt-text">Explain how neural networks work</div>

                    </div>

                    <div class="example-prompt" onclick="chat.usePrompt('Write a short story about space exploration')">

                        <div class="example-prompt-title">✍️ Creative writing</div>

                        <div class="example-prompt-text">Write a short story about space exploration</div>

                    </div>

                    <div class="example-prompt" onclick="chat.usePrompt('Help me create a morning routine')">

                        <div class="example-prompt-title">📝 Planning & advice</div>

                        <div class="example-prompt-text">Help me create a morning routine</div>

                    </div>

                    <div class="example-prompt" onclick="chat.usePrompt('Write a simple Python code example')">

                        <div class="example-prompt-title">💻 Code help</div>

                        <div class="example-prompt-text">Write a simple Python code example</div>

                    </div>

                </div>

            </div>

        `;



        this.messageHistory = [];

        this.focusInput();

    }



    usePrompt(promptText) {

        const input = document.getElementById('chatInput');

        input.value = promptText;

        this.autoResize(input);

        this.sendMessage();

    }



    toggleVoiceInput() {

        console.log('toggleVoiceInput called');

        if (!('webkitSpeechRecognition' in window)) {

            console.error('webkitSpeechRecognition not supported');

            alert('Voice input is not supported in this browser.');

            return;

        }



        const voiceBtn = document.getElementById('voiceBtn');



        if (this.isRecording) {

            console.log('Stopping recording...');

            this.recognition.stop();

            return;

        }



        console.log('Starting recording...');

        this.recognition = new webkitSpeechRecognition();

        this.recognition.continuous = false;

        this.recognition.interimResults = true; // Show interim results

        this.recognition.lang = 'en-US';



        this.recognition.onstart = () => {

            console.log('Recognition started');

            this.isRecording = true;

            this.isVoiceMode = true; // Flag to enable auto-speak response

            voiceBtn.classList.add('recording');

        };



        this.recognition.onend = () => {

            console.log('Recognition ended');

            this.isRecording = false;

            voiceBtn.classList.remove('recording');



            // Auto-submit if we have text

            const input = document.getElementById('chatInput');

            if (input.value.trim().length > 0) {

                console.log('Auto-submitting voice input');

                this.sendMessage();

            }

        };



        this.recognition.onerror = (event) => {

            console.error('Recognition error:', event.error);

        };



        this.recognition.onresult = (event) => {

            let finalTranscript = '';

            for (let i = event.resultIndex; i < event.results.length; ++i) {

                if (event.results[i].isFinal) {

                    finalTranscript += event.results[i][0].transcript;

                } else {

                    // Interim

                }

            }





            if (finalTranscript) {

                const input = document.getElementById('chatInput');

                input.value = finalTranscript;

                this.autoResize(input);

            }

        };



        this.recognition.start();

    }

}



// Global functions for onclick handlers

function speakText(text, btn) {

    if ('speechSynthesis' in window) {

        if (window.speechSynthesis.speaking) {

            window.speechSynthesis.cancel();

            if (btn) btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 5L6 9H2v6h4l5 4V5z"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg> Listen';

            return;

        }



        const utterance = new SpeechSynthesisUtterance(text);

        utterance.rate = 1;

        utterance.pitch = 1;



        utterance.onstart = () => {

            if (btn) btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg> Stop';

        };



        utterance.onend = () => {

            if (btn) btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 5L6 9H2v6h4l5 4V5z"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg> Listen';

        };



        window.speechSynthesis.speak(utterance);

    } else {

        alert("Text-to-speech is not supported in this browser.");

    }

}

// Chat persistence functions

function saveChatToStorage() {

    const chatMessages = document.getElementById('chatMessages');

    const messages = [];



    chatMessages.querySelectorAll('.message-container').forEach(container => {

        const message = container.querySelector('.message');

        if (message) {

            const role = message.classList.contains('user') ? 'user' : 'bot';

            const content = message.querySelector('.message-content');

            if (content) {

                messages.push({

                    role: role,

                    content: content.innerHTML

                });

            }

        }

    });



    localStorage.setItem('currentChat', JSON.stringify(messages));

}



function loadChatFromStorage() {

    const savedChat = localStorage.getItem('currentChat');

    if (savedChat) {

        try {

            const messages = JSON.parse(savedChat);

            const welcomeScreen = document.getElementById('welcomeScreen');

            if (welcomeScreen && messages.length > 0) {

                welcomeScreen.style.display = 'none';

            }



            messages.forEach(msg => {

                if (window.chat) {

                    const messageContainer = document.createElement('div');

                    messageContainer.className = 'message-container';



                    const message = document.createElement('div');

                    message.className = `message ${msg.role}`;



                    const avatar = document.createElement('div');

                    avatar.className = `avatar ${msg.role === 'user' ? 'user-avatar' : 'bot-avatar'}`;

                    avatar.textContent = msg.role === 'user' ? 'U' : 'AI';



                    const messageContent = document.createElement('div');

                    messageContent.className = 'message-content';

                    messageContent.innerHTML = msg.content;



                    message.appendChild(avatar);

                    message.appendChild(messageContent);

                    messageContainer.appendChild(message);



                    document.getElementById('chatMessages').appendChild(messageContainer);

                }

            });

        } catch (error) {

            console.error('Error loading chat:', error);

        }

    }

}



function newChat() {

    if (window.chat) {

        window.chat.newChat();

    }

}



function usePrompt(prompt) {

    if (window.chat) {

        window.chat.usePrompt(prompt);

    }

}



function toggleTheme() {

    document.body.classList.toggle('dark-mode');

    updateThemeIcon();

    // Save preference

    localStorage.setItem('theme', document.body.classList.contains('dark-mode') ? 'dark' : 'light');

}



function updateThemeIcon() {

    const icon = document.getElementById('themeIcon');

    if (icon) {

        if (document.body.classList.contains('dark-mode')) {

            icon.textContent = '☀️';

        } else {

            icon.textContent = '🌙';

        }

    }

}



function toggleSidebar() {

    const sidebar = document.querySelector('.sidebar');

    const toggleBtn = document.querySelector('.sidebar-toggle');

    const backdrop = document.querySelector('.sidebar-backdrop');



    sidebar.classList.toggle('open');

    toggleBtn.classList.toggle('active');

    backdrop.classList.toggle('active');



    // Load recent chats when opening sidebar

    if (sidebar.classList.contains('open')) {

        loadRecentChats();

    }

}



async function loadRecentChats() {

    try {

        const response = await fetch('/chat-history');

        if (!response.ok) return;



        const data = await response.json();

        const recentChatsContainer = document.getElementById('recentChats');



        if (!data.chats || data.chats.length === 0) {

            recentChatsContainer.innerHTML = '<div class="chat-item active">No recent chats</div>';

            return;

        }



        // Clear container

        recentChatsContainer.innerHTML = '';



        // Display recent chats (limit to 10)

        data.chats.slice(0, 10).forEach((chat, index) => {

            const preview = chat.user_message.substring(0, 40) + (chat.user_message.length > 40 ? '...' : '');

            const chatItem = document.createElement('div');

            chatItem.className = 'chat-item';

            chatItem.textContent = preview;

            chatItem.style.cursor = 'pointer';



            // Add click handler to load this conversation

            chatItem.addEventListener('click', () => {

                loadChatConversation(chat);

                // Close sidebar after selection

                toggleSidebar();

            });



            recentChatsContainer.appendChild(chatItem);

        });

    } catch (error) {

        console.error('Error loading recent chats:', error);

    }

}



function loadChatConversation(chat) {

    if (!window.chat) return;



    // Clear current chat

    const chatMessages = document.getElementById('chatMessages');

    chatMessages.innerHTML = '';



    // Hide welcome screen

    const welcomeScreen = document.getElementById('welcomeScreen');

    if (welcomeScreen) {

        welcomeScreen.style.display = 'none';

    }



    // Add the user message

    window.chat.addMessage('user', chat.user_message);



    // Add the bot response

    if (chat.bot_response) {

        window.chat.addMessage('bot', chat.bot_response);

    }



    // Update message history

    window.chat.messageHistory = [

        { role: 'user', content: chat.user_message },

        { role: 'bot', content: chat.bot_response }

    ];

}



// Settings functions

function toggleSettings() {

    window.location.href = '/settings';

}



function toggleSetting(setting) {

    const toggle = document.getElementById(setting + 'Toggle');

    toggle.classList.toggle('active');



    // Save to localStorage

    const isActive = toggle.classList.contains('active');

    localStorage.setItem(setting, isActive);



    console.log(`${setting} set to:`, isActive);

}



function changeFontSize(size) {

    const chatMessages = document.getElementById('chatMessages');

    chatMessages.classList.remove('font-small', 'font-medium', 'font-large');

    chatMessages.classList.add('font-' + size);

    localStorage.setItem('fontSize', size);

}



// Load saved settings on page load

function loadSettings() {

    // Load font size

    const fontSize = localStorage.getItem('fontSize') || 'medium';

    const fontSizeSelect = document.getElementById('fontSizeSelect');

    if (fontSizeSelect) {

        fontSizeSelect.value = fontSize;

        changeFontSize(fontSize);

    }



    // Load other settings

    ['autoScroll', 'sound', 'enterToSend', 'saveHistory'].forEach(setting => {

        const saved = localStorage.getItem(setting);

        if (saved !== null) {

            const toggle = document.getElementById(setting + 'Toggle');

            if (toggle) {

                if (saved === 'true') {

                    toggle.classList.add('active');

                } else {

                    toggle.classList.remove('active');

                }

            }

        }

    });

}



// Init theme

const savedTheme = localStorage.getItem('theme');

if (savedTheme === 'dark') {

    document.body.classList.add('dark-mode');

    updateThemeIcon(true);

}



function logout() {

    if (!confirm('Are you sure you want to logout?')) return;



    // Show loading state

    const logoutBtn = document.querySelector('.logout-btn');

    if (logoutBtn) {

        logoutBtn.textContent = 'Logging out...';

        logoutBtn.disabled = true;

        logoutBtn.style.opacity = '0.7';

    }



    // Make logout request

    fetch('/logout', { method: 'GET' })

        .then(() => {

            window.location.href = '/login';

        })

        .catch(() => {

            // Fallback - just redirect

            window.location.href = '/login';

        });

}



// Chat item click handlers

document.addEventListener('DOMContentLoaded', () => {

    const chatItems = document.querySelectorAll('.chat-item');

    const chatInput = document.getElementById('chatInput');

    const sendBtn = document.querySelector('.send-button');



    chatItems.forEach(item => {

        item.addEventListener('click', function () {

            // Skip if this is just "New conversation"

            if (this.textContent.trim() === 'New conversation') {

                newChat();

                return;

            }



            const text = this.textContent.trim();



            if (chatInput && sendBtn && window.chat) {

                chatInput.value = text;



                if (window.chat && typeof window.chat.autoResize === 'function') {

                    window.chat.autoResize(chatInput);

                }



                window.chat.sendMessage();

                console.log('Message sent from sidebar:', text);

            }

        });

    });

});



// Text-to-Speech functionality

let currentSpeech = null;



function speakText(text, button) {

    // Check if browser supports speech synthesis

    if (!('speechSynthesis' in window)) {

        alert('Text-to-speech is not supported in your browser');

        return;

    }



    // Stop current speech if any

    if (currentSpeech) {

        window.speechSynthesis.cancel();

        document.querySelectorAll('.speak-btn.speaking').forEach(btn => {

            btn.classList.remove('speaking');

            btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 5L6 9H2v6h4l5 4V5z"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg> Listen';

        });



        if (currentSpeech === button) {

            currentSpeech = null;

            return;

        }

    }



    // Remove markdown and HTML for clean speech

    const cleanText = text

        .replace(/```[\s\S]*?```/g, 'code block')

        .replace(/`([^`]+)`/g, '$1')

        .replace(/\*\*([^*]+)\*\*/g, '$1')

        .replace(/\*([^*]+)\*/g, '$1')

        .replace(/<[^>]+>/g, '')

        .replace(/#{1,6}\s/g, '')

        .replace(/\n+/g, '. ');



    const utterance = new SpeechSynthesisUtterance(cleanText);



    // Detect language

    const hindiRegex = /[\u0900-\u097F]/;

    if (hindiRegex.test(cleanText)) {

        utterance.lang = 'hi-IN';

    } else {

        utterance.lang = 'en-US';

    }



    utterance.rate = 1.0;

    utterance.pitch = 1.0;

    utterance.volume = 1.0;



    button.classList.add('speaking');

    button.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg> Stop';

    currentSpeech = button;



    utterance.onend = () => {

        button.classList.remove('speaking');

        button.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 5L6 9H2v6h4l5 4V5z"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg> Listen';

        currentSpeech = null;

    };



    utterance.onerror = () => {

        button.classList.remove('speaking');

        button.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 5L6 9H2v6h4l5 4V5z"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg> Listen';

        currentSpeech = null;

    };



    window.speechSynthesis.speak(utterance);

}



// Voice Conversation Mode

let voiceConversationMode = false;

let voiceModeRecognition = null;



function initVoiceConversationMode() {

    const voiceModeBtn = document.getElementById('voiceModeBtn');

    const chatInput = document.getElementById('chatInput');

    const sendButton = document.getElementById('sendButton');



    if (!voiceModeBtn) return;



    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

    if (!SpeechRecognition) {

        voiceModeBtn.style.display = 'none';

        return;

    }



    voiceModeRecognition = new SpeechRecognition();

    voiceModeRecognition.continuous = false;

    voiceModeRecognition.interimResults = false;

    voiceModeRecognition.lang = 'en-US';



    voiceModeBtn.addEventListener('click', () => {

        voiceConversationMode = !voiceConversationMode;



        if (voiceConversationMode) {

            voiceModeBtn.classList.add('active');

            voiceModeBtn.title = 'Stop Voice Mode (Listening for "Hey Hayat")';

            window.hasWoken = false; // Reset wake state

            startVoiceListening();

        } else {

            voiceModeBtn.classList.remove('active');

            voiceModeBtn.classList.remove('woken');

            voiceModeBtn.title = 'Voice Conversation Mode';

            try {

                voiceModeRecognition.stop();

            } catch (e) { }

            window.speechSynthesis.cancel();

        }

    });



    function startVoiceListening() {

        if (!voiceConversationMode) return;



        try {

            voiceModeRecognition.start();

        } catch (error) {

            console.error('Voice recognition error:', error);

        }

    }



    voiceModeRecognition.onresult = async (event) => {

        const transcript = event.results[0][0].transcript;



        // Wake word detection

        let finalTranscript = transcript.toLowerCase();



        // If in wake word mode, check for "Hey Hayat"

        if (voiceConversationMode && !window.hasWoken) {

            if (finalTranscript.includes('hey hayat') || finalTranscript.includes('hey ayat') || finalTranscript.includes('hi hayat')) {

                // Wake word detected!

                window.hasWoken = true;



                // Play activation sound or visual cue

                const voiceModeBtn = document.getElementById('voiceModeBtn');

                voiceModeBtn.classList.add('woken');



                // Remove the wake word from the prompt

                finalTranscript = finalTranscript.replace(/hey\s*h?ayat/g, '').replace(/hi\s*h?ayat/g, '').trim();



                // If there's no command after wake word, just activate and listen

                if (!finalTranscript) {

                    // Speak acknowledgment and restart listening

                    if ('speechSynthesis' in window) {

                        window.speechSynthesis.cancel();

                        const utterance = new SpeechSynthesisUtterance("Yes, I'm listening.");

                        utterance.onend = () => {

                            setTimeout(() => {

                                if (voiceConversationMode) {

                                    startVoiceListening();

                                }

                            }, 500);

                        };

                        window.speechSynthesis.speak(utterance);

                    }

                    return;

                }

            } else {

                // Still waiting for wake word...

                return;

            }

        }



        if (window.hasWoken) {

            finalTranscript = finalTranscript.replace(/hey\s*h?ayat/g, '').replace(/hi\s*h?ayat/g, '').trim();

        }



        chatInput.value = finalTranscript || transcript;



        // Clear any existing timer

        if (window.voiceTimer) {

            clearTimeout(window.voiceTimer);

        }



        // Set a timer to wait for silence (user finished speaking)

        window.voiceTimer = setTimeout(async () => {

            const msgContent = chatInput.value.trim();



            // Only send if we have actual content (not empty after wake word stripping)

            if (window.chat && msgContent && msgContent.length > 0) {



                // Set processing flag to prevent mic from restarting during fetch

                window.isAIProcessing = true;

                if (voiceModeRecognition) {

                    try {

                        voiceModeRecognition.stop();

                    } catch (e) { console.log('Mic already stopped'); }

                }



                // Add motivational context to the prompt

                const enhancedPrompt = `User said: "${msgContent}". 

                

Please respond in a motivational, encouraging way that helps the user learn and grow. 

If the user seems to struggle with English, you can respond in Hindi or mix both languages naturally. 

Always provide helpful suggestions and keep the conversation positive and educational. 

Motivate the user to keep learning and improving.`;



                const reply = await window.chat.sendMessage();



                if (reply) {

                    // Clean text for speech

                    const cleanText = reply

                        .replace(/```[\s\S]*?```/g, 'code block')

                        .replace(/`([^`]+)`/g, '$1')

                        .replace(/\*\*([^*]+)\*\*/g, '$1')

                        .replace(/\*([^*]+)\*/g, '$1')

                        .replace(/<[^>]+>/g, '')

                        .replace(/#{1,6}\s/g, '')

                        .replace(/\n+/g, '. ')

                        .replace(/Listen$/g, '');



                    // Direct speech synthesis

                    if ('speechSynthesis' in window) {

                        window.speechSynthesis.cancel(); // Stop any current speech



                        // Assign to window global to prevent garbage collection (fixes truncation bug)

                        window.currentUtterance = new SpeechSynthesisUtterance(cleanText);



                        // Detect language

                        const hindiRegex = /[\u0900-\u097F]/;

                        if (hindiRegex.test(cleanText)) {

                            window.currentUtterance.lang = 'hi-IN';

                        } else {

                            window.currentUtterance.lang = 'en-US';

                        }



                        window.currentUtterance.rate = 1.0;

                        window.currentUtterance.pitch = 1.0;

                        window.currentUtterance.volume = 1.0;



                        window.currentUtterance.onend = () => {

                            window.isAIProcessing = false; // Finished speaking, now safe to listen

                            setTimeout(() => {

                                if (voiceConversationMode) {

                                    startVoiceListening();

                                }

                            }, 500);

                        };



                        window.currentUtterance.onerror = (e) => {

                            console.error('Speech error:', e);

                            window.isAIProcessing = false; // Reset on error too

                            setTimeout(() => {

                                if (voiceConversationMode) {

                                    startVoiceListening();

                                }

                            }, 1000);

                        };



                        window.speechSynthesis.speak(window.currentUtterance);

                    }

                }

            } else if (voiceConversationMode) {

                // If empty but voice mode is on, just keep listening

                startVoiceListening();

            }

        }, 1500); // 1.5 seconds silence for efficiency

    };



    voiceModeRecognition.onend = () => {

        if (voiceConversationMode) {

            // Do not restart if AI is currently thinking or speaking

            if (window.isAIProcessing) {

                return;

            }



            setTimeout(() => {

                if (!window.speechSynthesis.speaking && !window.isAIProcessing) {

                    startVoiceListening();

                }

            }, 500);

        }

    };



    voiceModeRecognition.onerror = (event) => {

        console.error('Voice mode error:', event.error);

        if (event.error === 'not-allowed') {

            alert('Microphone access denied. Please allow microphone access.');

            voiceConversationMode = false;

            voiceModeBtn.classList.remove('active');

        }

    };

}



// Initialize voice conversation mode

if (document.readyState === 'loading') {

    document.addEventListener('DOMContentLoaded', initVoiceConversationMode);

} else {

    initVoiceConversationMode();

}



// Voice Input Functionality

function initVoiceInput() {

    const voiceBtn = document.getElementById('voiceBtn');

    const chatInput = document.getElementById('chatInput');



    if (!voiceBtn) return;



    // Check if browser supports speech recognition

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;



    if (!SpeechRecognition) {

        voiceBtn.style.display = 'none';

        console.log('Speech recognition not supported');

        return;

    }



    const recognition = new SpeechRecognition();

    recognition.continuous = false;

    recognition.interimResults = false;

    recognition.lang = 'en-US';



    let isListening = false;



    voiceBtn.addEventListener('click', () => {

        if (isListening) {

            recognition.stop();

            return;

        }



        try {

            recognition.start();

            isListening = true;

            voiceBtn.classList.add('listening');

        } catch (error) {

            console.error('Speech recognition error:', error);

        }

    });



    recognition.onresult = (event) => {

        const transcript = event.results[0][0].transcript;

        chatInput.value = transcript;

        chatInput.dispatchEvent(new Event('input'));

        chatInput.focus();

    };



    recognition.onend = () => {

        isListening = false;

        voiceBtn.classList.remove('listening');

    };



    recognition.onerror = (event) => {

        console.error('Speech recognition error:', event.error);

        isListening = false;

        voiceBtn.classList.remove('listening');



        if (event.error === 'not-allowed') {

            alert('Microphone access denied. Please allow microphone access in your browser settings.');

        }

    };

}



// Initialize voice input when page loads

if (document.readyState === 'loading') {

    document.addEventListener('DOMContentLoaded', () => {

        // Only init specific parts if not handled by initVoiceConversationMode logic or other listeners

        // But here we can ensure global chat is available

        // Note: window.chat is initialized in the first DOMContentLoaded listener

        initVoiceInput();

        // Load settings is also called there

    });

} else {

    initVoiceInput();

}

// Sound Notification Logic
function playNotificationSound() {
    // Check if sound is enabled
    if (localStorage.getItem('setting_sound') !== 'true') return;

    try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;

        const ctx = new AudioContext();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, ctx.currentTime); // A5
        osc.frequency.exponentialRampToValueAtTime(440, ctx.currentTime + 0.1); // Drop to A4

        gain.gain.setValueAtTime(0.1, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1);

        osc.start();
        osc.stop(ctx.currentTime + 0.1);
    } catch (e) {
        console.error('Audio play error', e);
    }
}

// Settings Toggle Logic
function toggleSetting(key) {
    const current = localStorage.getItem('setting_' + key) === 'true';
    const newValue = !current;
    localStorage.setItem('setting_' + key, newValue);

    // Update UI
    const toggle = document.getElementById(key + 'Toggle');
    if (toggle) {
        if (newValue) toggle.classList.add('active');
        else toggle.classList.remove('active');
    }

    console.log(`Setting ${key} toggled to ${newValue}`);
}

// Initialize Settings
function loadSettings() {
    const settings = ['sound', 'autoScroll', 'enterToSend', 'saveHistory'];
    settings.forEach(key => {
        const stored = localStorage.getItem('setting_' + key);
        if (stored === 'true') {
            const toggle = document.getElementById(key + 'Toggle');
            if (toggle) toggle.classList.add('active');
        } else if (stored === 'false') {
            const toggle = document.getElementById(key + 'Toggle');
            if (toggle) toggle.classList.remove('active');
        } else {
            if (key === 'sound') {
                localStorage.setItem('setting_sound', 'true');
                const toggle = document.getElementById('soundToggle');
                if (toggle) toggle.classList.add('active');
            }
        }
    });
}

// Initialize settings when global listener fires
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadSettings);
} else {
    loadSettings();
}
