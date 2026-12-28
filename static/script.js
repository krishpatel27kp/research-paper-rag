document.addEventListener('DOMContentLoaded', () => {
    const askForm = document.getElementById('ask-form');
    const questionInput = document.getElementById('question');
    const sendBtn = document.getElementById('send-btn');
    const chatStream = document.getElementById('chat-messages');
    const welcomeView = document.getElementById('welcome-view');
    const clearBtn = document.getElementById('clear-btn');
    const themeToggle = document.getElementById('theme-toggle');
    const exampleItems = document.querySelectorAll('.example-item');

    const sidebar = document.getElementById('sidebar');
    const sidebarBackdrop = document.getElementById('sidebar-backdrop');
    const openSidebarBtn = document.getElementById('open-sidebar-btn');
    const closeSidebarBtn = document.getElementById('close-sidebar-btn');

    let isLoading = false;

    // Theme handling
    function applyTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme);
        localStorage.setItem('paper-rag-theme', theme);
        themeToggle.textContent = theme === 'dark' ? 'Light theme' : 'Dark theme';
    }

    applyTheme(localStorage.getItem('paper-rag-theme') || 'light');

    themeToggle.addEventListener('click', () => {
        const current = document.documentElement.getAttribute('data-theme');
        applyTheme(current === 'dark' ? 'light' : 'dark');
    });

    // Mobile rail toggle
    function setSidebarOpen(open) {
        sidebar.classList.toggle('open', open);
        sidebarBackdrop.classList.toggle('open', open);
    }

    openSidebarBtn.addEventListener('click', () => setSidebarOpen(true));
    closeSidebarBtn.addEventListener('click', () => setSidebarOpen(false));
    sidebarBackdrop.addEventListener('click', () => setSidebarOpen(false));

    // Composer state & auto-height
    function syncSubmitState() {
        const hasText = questionInput.value.trim().length > 0;
        sendBtn.disabled = isLoading || !hasText;
    }

    function resizeInput() {
        questionInput.style.height = 'auto';
        questionInput.style.height = `${Math.min(questionInput.scrollHeight, 150)}px`;
        syncSubmitState();
    }

    questionInput.addEventListener('input', resizeInput);
    questionInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            if (!sendBtn.disabled) {
                askForm.requestSubmit();
            }
        }
    });

    // Markdown + LaTeX safe renderer
    function escapeHtml(str) {
        return str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    function renderMarkdownAndMath(rawText) {
        const codeBlocks = [];
        let text = rawText.replace(/```[\s\S]*?```|`[^`\n]+`/g, (match) => {
            const idx = codeBlocks.push(match) - 1;
            return `@@CODEBLOCK${idx}@@`;
        });

        const mathBlocks = [];
        const storeMath = (expr, displayMode) => {
            const idx = mathBlocks.push({ expr: expr.trim(), displayMode }) - 1;
            return `@@MATHBLOCK${idx}@@`;
        };

        text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr) => storeMath(expr, true));
        text = text.replace(/\\\[([\s\S]+?)\\\]/g, (_, expr) => storeMath(expr, true));
        text = text.replace(/\\\(([\s\S]+?)\\\)/g, (_, expr) => storeMath(expr, false));
        text = text.replace(/\$([^\s$](?:[^$\n]*?[^\s$])?)\$/g, (_, expr) => storeMath(expr, false));

        text = text.replace(/@@CODEBLOCK(\d+)@@/g, (_, idx) => codeBlocks[Number(idx)]);

        let html = typeof marked !== 'undefined'
            ? marked.parse(text, { breaks: true, gfm: true })
            : escapeHtml(text).replace(/\n/g, '<br>');

        if (typeof DOMPurify !== 'undefined') {
            html = DOMPurify.sanitize(html);
        }

        html = html.replace(/@@MATHBLOCK(\d+)@@/g, (_, idx) => {
            const { expr, displayMode } = mathBlocks[Number(idx)];
            if (typeof katex !== 'undefined') {
                try {
                    return katex.renderToString(expr, {
                        displayMode,
                        throwOnError: false,
                        strict: false
                    });
                } catch {
                    return escapeHtml(expr);
                }
            }
            return escapeHtml(expr);
        });

        return html;
    }

    function scrollToBottom() {
        chatStream.scrollTop = chatStream.scrollHeight;
    }

    function setLoading(loading) {
        isLoading = loading;
        questionInput.disabled = loading;
        sendBtn.textContent = loading ? 'Working…' : 'Ask';
        syncSubmitState();
    }

    function appendUserQuery(question) {
        welcomeView.classList.add('hidden');
        clearBtn.disabled = false;

        const block = document.createElement('section');
        block.className = 'entry entry-user';

        const label = document.createElement('div');
        label.className = 'entry-label';
        label.textContent = 'Query';

        const text = document.createElement('div');
        text.className = 'user-query-text';
        text.textContent = question;

        block.appendChild(label);
        block.appendChild(text);
        chatStream.appendChild(block);
        scrollToBottom();
    }

    function appendSkeletonBlock() {
        const block = document.createElement('section');
        block.className = 'entry entry-bot';

        const label = document.createElement('div');
        label.className = 'entry-label';
        label.textContent = 'Response';

        const wrap = document.createElement('div');
        wrap.className = 'skeleton-wrap';

        const caption = document.createElement('div');
        caption.className = 'skeleton-caption';
        caption.textContent = 'Retrieving relevant passages and generating response…';

        const line1 = document.createElement('div');
        line1.className = 'skeleton-line w-full';
        const line2 = document.createElement('div');
        line2.className = 'skeleton-line w-88';
        const line3 = document.createElement('div');
        line3.className = 'skeleton-line w-64';

        wrap.append(caption, line1, line2, line3);
        block.append(label, wrap);
        chatStream.appendChild(block);
        scrollToBottom();

        return block;
    }

    function buildSourcesFootnote(sources) {
        const block = document.createElement('div');
        block.className = 'sources-block';

        const heading = document.createElement('div');
        heading.className = 'sources-heading';
        heading.textContent = `Retrieved Sources (${sources.length})`;

        const list = document.createElement('div');
        list.className = 'source-list';

        const drawer = document.createElement('div');
        drawer.className = 'excerpt-drawer hidden';

        const head = document.createElement('div');
        head.className = 'excerpt-head';

        const titleSpan = document.createElement('span');
        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'text-btn';
        closeBtn.textContent = 'Close';
        head.append(titleSpan, closeBtn);

        const body = document.createElement('div');
        body.className = 'excerpt-body';

        drawer.append(head, body);

        let activeBtn = null;

        closeBtn.addEventListener('click', () => {
            drawer.classList.add('hidden');
            if (activeBtn) {
                activeBtn.classList.remove('active');
                activeBtn = null;
            }
        });

        sources.forEach((src) => {
            const paper = src.paper || 'Research Paper';
            const page = src.page || 'Page N/A';

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'source-ref';
            btn.textContent = `${paper}, ${page}`;
            btn.title = src.snippet
                ? 'Inspect retrieved excerpt'
                : 'Draft a follow-up for this page';

            btn.addEventListener('click', () => {
                if (src.snippet) {
                    if (activeBtn === btn) {
                        drawer.classList.add('hidden');
                        btn.classList.remove('active');
                        activeBtn = null;
                        return;
                    }
                    if (activeBtn) {
                        activeBtn.classList.remove('active');
                    }
                    activeBtn = btn;
                    btn.classList.add('active');
                    titleSpan.textContent = `${paper} — ${page}`;
                    body.textContent = src.snippet;
                    drawer.classList.remove('hidden');
                    scrollToBottom();
                } else {
                    questionInput.value = `Explain more details from ${paper} (${page}).`;
                    resizeInput();
                    questionInput.focus();
                }
            });

            list.appendChild(btn);
        });

        block.append(heading, list, drawer);
        return block;
    }

    function appendAnswerBlock(answer, sources, elapsedSec) {
        const block = document.createElement('section');
        block.className = 'entry entry-bot';

        const label = document.createElement('div');
        label.className = 'entry-label';

        const labelText = document.createElement('span');
        labelText.textContent = 'Response';

        const timeSpan = document.createElement('span');
        timeSpan.className = 'entry-time';
        timeSpan.textContent = `${elapsedSec.toFixed(1)}s`;

        label.append(labelText, timeSpan);

        const body = document.createElement('div');
        body.className = 'answer-body';
        body.innerHTML = renderMarkdownAndMath(answer);

        block.append(label, body);

        if (Array.isArray(sources) && sources.length > 0) {
            block.appendChild(buildSourcesFootnote(sources));
        }

        const tools = document.createElement('div');
        tools.className = 'answer-tools';

        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'text-btn';
        copyBtn.textContent = 'Copy markdown';
        copyBtn.addEventListener('click', async () => {
            try {
                await navigator.clipboard.writeText(answer);
                copyBtn.textContent = 'Copied';
                setTimeout(() => {
                    copyBtn.textContent = 'Copy markdown';
                }, 1500);
            } catch {
                copyBtn.textContent = 'Copy failed';
            }
        });

        tools.appendChild(copyBtn);
        block.appendChild(tools);
        chatStream.appendChild(block);
        scrollToBottom();
    }

    function appendErrorBlock(message, failedQuestion) {
        const block = document.createElement('section');
        block.className = 'entry entry-bot';

        const label = document.createElement('div');
        label.className = 'entry-label';
        label.textContent = 'Error';

        const panel = document.createElement('div');
        panel.className = 'error-panel';

        const msgSpan = document.createElement('span');
        msgSpan.textContent = message;

        const retryBtn = document.createElement('button');
        retryBtn.type = 'button';
        retryBtn.className = 'retry-btn';
        retryBtn.textContent = 'Retry';
        retryBtn.addEventListener('click', () => {
            if (isLoading) return;
            block.remove();
            executeQuery(failedQuestion, false);
        });

        panel.append(msgSpan, retryBtn);
        block.append(label, panel);
        chatStream.appendChild(block);
        scrollToBottom();
    }

    async function executeQuery(question, renderUserBlock = true) {
        if (renderUserBlock) {
            appendUserQuery(question);
        }

        setLoading(true);
        const skeletonBlock = appendSkeletonBlock();
        const startTime = performance.now();

        try {
            const response = await fetch('/ask', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                },
                body: new URLSearchParams({ question })
            });

            let data = null;
            try {
                data = await response.json();
            } catch {
                data = null;
            }

            if (!response.ok) {
                const serverMsg = data && data.error
                    ? data.error
                    : `Server returned HTTP ${response.status}.`;
                throw new Error(serverMsg);
            }

            const answer =
                data && typeof data.response === 'string' && data.response.trim()
                    ? data.response
                    : 'No answer was returned by the RAG pipeline.';

            const sources = data && Array.isArray(data.sources) ? data.sources : [];
            const elapsedSec = (performance.now() - startTime) / 1000;

            skeletonBlock.remove();
            appendAnswerBlock(answer, sources, elapsedSec);
        } catch (error) {
            console.error('RAG query error:', error);
            skeletonBlock.remove();
            appendErrorBlock(
                error.message || 'Could not reach the backend server. Check that Flask is running.',
                question
            );
        } finally {
            setLoading(false);
            questionInput.focus();
        }
    }

    askForm.addEventListener('submit', (event) => {
        event.preventDefault();
        const question = questionInput.value.trim();
        if (!question || isLoading) return;

        questionInput.value = '';
        resizeInput();
        executeQuery(question, true);
    });

    exampleItems.forEach((btn) => {
        btn.addEventListener('click', () => {
            if (isLoading) return;
            executeQuery(btn.dataset.prompt, true);
        });
    });

    clearBtn.addEventListener('click', () => {
        if (isLoading) return;
        chatStream.querySelectorAll('.entry').forEach((el) => el.remove());
        welcomeView.classList.remove('hidden');
        clearBtn.disabled = true;
        questionInput.focus();
    });

    syncSubmitState();
});