const form = document.querySelector('#ask-form');
const input = document.querySelector('#question');
const send = document.querySelector('#send-btn');
const thread = document.querySelector('#thread');
const clear = document.querySelector('#clear-btn');
const heading = document.querySelector('#query-heading');
const suggestions = document.querySelector('#suggestions');
const about = document.querySelector('#about-dialog');
const themeToggle = document.querySelector('#theme-toggle');
const library = new Map(Array.from(document.querySelectorAll('[data-paper]'), link => [link.dataset.paper, link.href]));
let pending = false;

function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
}

function setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    const label = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
    themeToggle.setAttribute('aria-label', label);
    themeToggle.title = label;
}

try {
    setTheme(localStorage.getItem('paper-rag-theme') === 'dark' ? 'dark' : 'light');
} catch {
    setTheme('light');
}
themeToggle.addEventListener('click', () => {
    const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    setTheme(theme);
    try { localStorage.setItem('paper-rag-theme', theme); } catch { /* Theme applies for this visit. */ }
});
document.querySelector('#about-btn').addEventListener('click', () => about.showModal());
about.addEventListener('click', event => {
    if (event.target !== about) return;
    const box = about.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) {
        about.close();
    }
});

function updateComposer() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 160) + 'px';
    send.disabled = pending || !input.value.trim();
    clear.disabled = pending;
    document.querySelector('#send-label').textContent = pending ? 'Searching…' : 'Ask question';
}

function setThreadView(active) {
    document.body.classList.toggle('in-thread', active);
    clear.hidden = !active;
    suggestions.hidden = active;
    heading.textContent = active ? 'Research thread' : 'Ask a question';
    input.placeholder = active ? 'Ask another question about the papers…' : 'What would you like to know about these papers?';
}

function renderAnswer(raw) {
    const body = element('div', 'answer-body');
    if (!window.marked || !window.DOMPurify) {
        body.classList.add('plain-text');
        body.textContent = raw;
        return body;
    }

    // Keep math out of the Markdown parser and preserve literal formulas inside code.
    const math = [];
    let marker = 'FOLIOMATH';
    while (raw.includes(marker)) marker += 'X';
    const tokens = /```[\s\S]*?```|`[^`\n]*`|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^\s$](?:[^$\n]*?[^\s$])?)\$/g;
    const markdown = raw.replace(tokens, (literal, displayDollar, displayBracket, inlineBracket, inlineDollar) => {
        if (literal.startsWith('`') || !window.katex) return literal;
        math.push({ expression: displayDollar ?? displayBracket ?? inlineBracket ?? inlineDollar, displayMode: Boolean(displayDollar || displayBracket) });
        return marker + (math.length - 1) + 'END';
    });
    const html = marked.parse(markdown, { breaks: true, gfm: true });
    body.append(DOMPurify.sanitize(html, { RETURN_DOM_FRAGMENT: true, USE_PROFILES: { html: true } }));
    if (!math.length) return body;

    const pattern = new RegExp(marker + '(\\d+)END', 'g');
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    while (walker.nextNode()) {
        if (walker.currentNode.nodeValue.includes(marker)) textNodes.push(walker.currentNode);
    }
    for (const node of textNodes) {
        const parts = node.nodeValue.split(pattern);
        const fragment = document.createDocumentFragment();
        parts.forEach((part, index) => {
            if (index % 2 === 0) {
                fragment.append(part);
                return;
            }
            const { expression, displayMode } = math[Number(part)];
            const formula = element('span');
            katex.render(expression, formula, { displayMode, throwOnError: false, strict: false });
            fragment.append(formula);
        });
        node.replaceWith(fragment);
    }
    return body;
}

function sourceReferences(sources) {
    const list = element('div', 'reference-list');
    list.append(element('h4', 'eyebrow', 'Source passages'));
    for (const source of sources) {
        const paper = source.paper || 'Research paper';
        const page = source.page || 'Page unavailable';
        const detail = element('details', 'reference');
        detail.append(element('summary', '', paper + ' · ' + page));
        const url = library.get(paper);
        if (source.snippet) detail.append(element('p', 'excerpt', source.snippet));
        if (url) {
            const pageNumber = /^Page (\d+)$/i.exec(page);
            const link = element('a', 'page-link', pageNumber ? 'Open page ' + pageNumber[1] + ' in PDF ↗' : 'Open PDF ↗');
            link.href = url + (pageNumber ? '#page=' + pageNumber[1] : '');
            link.target = '_blank';
            link.rel = 'noopener';
            detail.append(link);
        } else if (!source.snippet) {
            const followUp = element('button', 'quiet-button', 'Ask about this page');
            followUp.type = 'button';
            followUp.addEventListener('click', () => {
                input.value = 'Explain the passage from ' + paper + ' (' + page + ').';
                updateComposer();
                input.focus();
            });
            detail.append(followUp);
        }
        list.append(detail);
    }
    return list;
}

function showAnswer(panel, answer, sources, seconds) {
    const header = element('div', 'response-header');
    header.append(element('h4', 'eyebrow', 'Answer'), element('span', 'response-time', seconds + 's'));
    panel.replaceChildren(header, renderAnswer(answer));
    if (sources.length) panel.append(sourceReferences(sources));
    const copy = element('button', 'quiet-button answer-copy', 'Copy Markdown');
    copy.type = 'button';
    copy.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(answer);
            copy.textContent = 'Copied';
        } catch {
            copy.textContent = 'Copy unavailable';
        }
        setTimeout(() => { copy.textContent = 'Copy Markdown'; }, 1800);
    });
    panel.append(copy);
}

async function ask(question, panel) {
    if (pending) return;
    pending = true;
    updateComposer();
    panel.replaceChildren(element('p', 'status working', 'Finding passages and preparing an answer…'));
    panel.setAttribute('aria-busy', 'true');
    const start = performance.now();
    try {
        const response = await fetch(form.action, { method: 'POST', body: new URLSearchParams({ question }) });
        const data = await response.json().catch(() => null);
        if (!response.ok) throw new Error(data?.error || 'The server could not complete this question.');
        if (typeof data?.response !== 'string' || !data.response.trim()) throw new Error('The search returned an empty answer.');
        showAnswer(panel, data.response, Array.isArray(data.sources) ? data.sources : [], ((performance.now() - start) / 1000).toFixed(1));
    } catch (error) {
        const message = error instanceof TypeError ? 'Could not reach the server. Check your connection and try again.' : error.message;
        const retry = element('button', 'quiet-button retry', 'Try again');
        retry.type = 'button';
        retry.addEventListener('click', () => ask(question, panel));
        panel.replaceChildren(element('p', 'status', message), retry);
    } finally {
        panel.setAttribute('aria-busy', 'false');
        pending = false;
        updateComposer();
    }
}

function startQuestion(question) {
    if (pending || !question) return;
    setThreadView(true);
    const turn = element('article', 'turn');
    const title = element('h3', 'turn-question', question);
    title.tabIndex = -1;
    const panel = element('div', 'response');
    panel.setAttribute('aria-live', 'polite');
    turn.append(title, panel);
    thread.append(turn);
    title.focus({ preventScroll: true });
    if (turn.getBoundingClientRect().top < 0 || turn.getBoundingClientRect().top > window.innerHeight * .5) {
        turn.scrollIntoView({ block: 'start' });
    }
    ask(question, panel);
}

form.addEventListener('submit', event => {
    event.preventDefault();
    const question = input.value.trim();
    if (pending || !question) return;
    input.value = '';
    startQuestion(question);
});
input.addEventListener('input', updateComposer);
input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        if (!send.disabled) form.requestSubmit();
    }
});
for (const button of suggestions.querySelectorAll('button')) {
    button.addEventListener('click', () => startQuestion(button.textContent.trim()));
}
clear.addEventListener('click', () => {
    if (pending) return;
    thread.replaceChildren();
    setThreadView(false);
    input.focus({ preventScroll: true });
    window.scrollTo(0, 0);
});
updateComposer();
