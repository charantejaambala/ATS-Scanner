
/* ============================================================
   SMART ATS — Main Application Logic
   AI Resume Scanner & Applicant Tracking System
   ============================================================ */

// ========== GLOBAL STATE ==========
const STATE = {
    currentRole: null,
    pendingRole: null,
    loggedInUser: null,

    // Never store your Gemini API key in frontend JavaScript.
    resumeText: '',
    resumeFile: null,
    lastScore: null,
    lastAnalysis: null,

    applicants: loadStorage('ats_applicants', []),
    jobs: loadStorage('ats_jobs', []),

    currentApplicantId: null,
    bulkFiles: []
};

// ========== SAFE STORAGE ==========
function loadStorage(key, fallback) {
    try {
        const value = JSON.parse(localStorage.getItem(key));
        return value ?? fallback;
    } catch (error) {
        console.error(`Could not load ${key}:`, error);
        return fallback;
    }
}

function saveStorage(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
        console.error(`Could not save ${key}:`, error);
        showToast('Unable to save data in browser storage.', 'error');
    }
}

// ========== INITIALIZATION ==========
document.addEventListener('DOMContentLoaded', () => {
    renderPostedJobs();
    updateBulkJobSelect();

    const session = loadStorage('ats_session', null);

    if (session && session.username && session.role) {
        STATE.loggedInUser = session;
        STATE.currentRole = session.role;
        enterDashboard(session.role);
    }

    initializeUploadEvents();
    initializeModalEvents();
    initializeKeyboardEvents();
});

function initializeUploadEvents() {
    const uploadZone = document.getElementById('uploadZone');
    const fileInput = document.getElementById('resumeFileInput');

    if (uploadZone && fileInput) {
        uploadZone.addEventListener('click', () => fileInput.click());

        uploadZone.addEventListener('dragover', e => {
            e.preventDefault();
            uploadZone.classList.add('drag-over');
        });

        uploadZone.addEventListener('dragleave', () => {
            uploadZone.classList.remove('drag-over');
        });

        uploadZone.addEventListener('drop', e => {
            e.preventDefault();
            uploadZone.classList.remove('drag-over');

            if (e.dataTransfer.files.length) {
                handleFileSelect(e.dataTransfer.files[0]);
            }
        });

        fileInput.addEventListener('change', () => {
            if (fileInput.files.length) {
                handleFileSelect(fileInput.files[0]);
            }
        });
    }

    const bulkZone = document.getElementById('bulkUploadZone');
    const bulkInput = document.getElementById('bulkFileInput');

    if (bulkZone && bulkInput) {
        bulkZone.addEventListener('click', () => bulkInput.click());

        bulkZone.addEventListener('dragover', e => {
            e.preventDefault();
            bulkZone.classList.add('drag-over');
        });

        bulkZone.addEventListener('dragleave', () => {
            bulkZone.classList.remove('drag-over');
        });

        bulkZone.addEventListener('drop', e => {
            e.preventDefault();
            bulkZone.classList.remove('drag-over');
            handleBulkFiles(e.dataTransfer.files);
        });

        bulkInput.addEventListener('change', () => {
            handleBulkFiles(bulkInput.files);
        });
    }
}

function initializeModalEvents() {
    const modal = document.getElementById('applicantModal');

    if (modal) {
        modal.addEventListener('click', e => {
            if (e.target === modal) closeModal();
        });
    }
}

function initializeKeyboardEvents() {
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') closeModal();
    });
}

// ========== NAVIGATION ==========
function selectRole(role) {
    if (!['student', 'hr'].includes(role)) return;

    STATE.pendingRole = role;
    showAuthPage(role);
}

function showAuthPage(role) {
    const icon = document.getElementById('authRoleIcon');
    const title = document.getElementById('authTitle');
    const subtitle = document.getElementById('authSubtitle');

    if (icon) icon.textContent = role === 'student' ? '🎓' : '💼';

    if (title) {
        title.textContent = role === 'student'
            ? 'Student Login'
            : 'HR Login';
    }

    if (subtitle) {
        subtitle.textContent = role === 'student'
            ? 'Sign in to access your Resume Scanner'
            : 'Sign in to access the Applicant Tracking System';
    }

    document.getElementById('loginForm')?.reset();
    document.getElementById('signupForm')?.reset();

    switchAuthTab('login');

    setPageVisibility({
        'landing-page': false,
        'auth-page': true,
        'student-page': false,
        'hr-page': false
    });
}

function setPageVisibility(pages) {
    Object.entries(pages).forEach(([id, visible]) => {
        const element = document.getElementById(id);
        if (element) element.style.display = visible ? 'block' : 'none';
    });
}

function enterDashboard(role) {
    if (!['student', 'hr'].includes(role)) return;

    STATE.currentRole = role;

    setPageVisibility({
        'landing-page': false,
        'auth-page': false,
        'student-page': role === 'student',
        'hr-page': role === 'hr'
    });

    updateNavbarUser(role);

    if (role === 'student' && STATE.loggedInUser) {
        const name = document.getElementById('applicantName');
        const email = document.getElementById('applicantEmail');

        if (name && !name.value) {
            name.value = STATE.loggedInUser.fullname || '';
        }

        if (email && !email.value) {
            email.value = STATE.loggedInUser.email || '';
        }
    }

    if (role === 'hr') refreshHrDashboard();
}

function updateNavbarUser(role) {
    const page = role === 'student' ? 'student-page' : 'hr-page';
    const actions = document.querySelector(`#${page} .navbar-actions`);

    if (!actions) return;

    actions.querySelector('.user-display')?.remove();
    actions.querySelector('.logout-btn')?.remove();

    if (!STATE.loggedInUser) return;

    const fullname =
        STATE.loggedInUser.fullname ||
        STATE.loggedInUser.username;

    const initials = fullname
        .split(' ')
        .map(word => word[0] || '')
        .join('')
        .toUpperCase()
        .slice(0, 2);

    const userEl = document.createElement('div');
    userEl.className = 'user-display';

    const avatar = document.createElement('div');
    avatar.className = 'user-avatar';
    avatar.textContent = initials;

    const name = document.createElement('span');
    name.textContent = fullname;

    userEl.append(avatar, name);
    actions.insertBefore(userEl, actions.firstChild);

    const logoutBtn = document.createElement('button');
    logoutBtn.className = 'logout-btn';
    logoutBtn.title = 'Logout';
    logoutBtn.textContent = '🚪';
    logoutBtn.addEventListener('click', logout);

    actions.appendChild(logoutBtn);
}

function goHome() {
    setPageVisibility({
        'landing-page': true,
        'auth-page': false,
        'student-page': false,
        'hr-page': false
    });

    STATE.currentRole = null;
    STATE.pendingRole = null;
    STATE.loggedInUser = null;

    localStorage.removeItem('ats_session');
}

function logout() {
    STATE.loggedInUser = null;
    STATE.currentRole = null;

    localStorage.removeItem('ats_session');

    showToast('Logged out successfully.', 'info');
    goHome();
}

// ========== AUTHENTICATION ==========
function getUsers(role) {
    return loadStorage(`ats_users_${role}`, []);
}

function saveUsers(role, users) {
    saveStorage(`ats_users_${role}`, users);
}

function switchAuthTab(tab) {
    const loginTab = document.getElementById('authLoginTab');
    const signupTab = document.getElementById('authSignupTab');
    const loginForm = document.getElementById('loginForm');
    const signupForm = document.getElementById('signupForm');

    if (!loginTab || !signupTab || !loginForm || !signupForm) return;

    const isLogin = tab === 'login';

    loginTab.classList.toggle('active', isLogin);
    signupTab.classList.toggle('active', !isLogin);

    loginForm.style.display = isLogin ? 'block' : 'none';
    signupForm.style.display = isLogin ? 'none' : 'block';
}

function handleLogin(e) {
    e.preventDefault();

    const username =
        document.getElementById('loginUsername')?.value.trim();

    const password =
        document.getElementById('loginPassword')?.value;

    const role = STATE.pendingRole;

    if (!role || !username || !password) {
        showToast('Please fill in all fields.', 'error');
        return;
    }

    const users = getUsers(role);

    const user = users.find(u =>
        u.username.toLowerCase() === username.toLowerCase() &&
        u.password === password
    );

    if (!user) {
        showToast('Invalid username or password.', 'error');
        return;
    }

    STATE.loggedInUser = {
        username: user.username,
        fullname: user.fullname,
        email: user.email,
        role
    };

    STATE.currentRole = role;

    saveStorage('ats_session', STATE.loggedInUser);

    showToast(`Welcome back, ${user.fullname || user.username}!`, 'success');
    enterDashboard(role);
}

function handleSignup(e) {
    e.preventDefault();

    const fullname =
        document.getElementById('signupFullname')?.value.trim();

    const email =
        document.getElementById('signupEmail')?.value.trim();

    const username =
        document.getElementById('signupUsername')?.value.trim();

    const password =
        document.getElementById('signupPassword')?.value;

    const confirm =
        document.getElementById('signupConfirm')?.value;

    const role = STATE.pendingRole;

    if (!role || !fullname || !email || !username || !password || !confirm) {
        showToast('Please fill in all fields.', 'error');
        return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showToast('Please enter a valid email address.', 'error');
        return;
    }

    if (password !== confirm) {
        showToast('Passwords do not match.', 'error');
        return;
    }

    if (password.length < 6) {
        showToast('Password must be at least 6 characters.', 'error');
        return;
    }

    const users = getUsers(role);

    if (users.some(u =>
        u.username.toLowerCase() === username.toLowerCase()
    )) {
        showToast('Username already exists.', 'error');
        return;
    }

    if (users.some(u =>
        u.email.toLowerCase() === email.toLowerCase()
    )) {
        showToast('An account with this email already exists.', 'error');
        return;
    }

    // Demo only: plain-text passwords are not secure.
    const newUser = {
        username,
        fullname,
        email,
        password,
        createdAt: new Date().toISOString()
    };

    users.push(newUser);
    saveUsers(role, users);

    STATE.loggedInUser = { username, fullname, email, role };
    STATE.currentRole = role;

    saveStorage('ats_session', STATE.loggedInUser);

    showToast(`Account created! Welcome, ${fullname}!`, 'success');
    enterDashboard(role);
}

function togglePasswordVisibility(inputId, btn) {
    const input = document.getElementById(inputId);
    if (!input) return;

    const show = input.type === 'password';

    input.type = show ? 'text' : 'password';

    if (btn) btn.textContent = show ? '🙈' : '👁️';
}

// ========== TOAST NOTIFICATIONS ==========
function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');

    if (!container) {
        console.log(message);
        return;
    }

    const icons = {
        success: '✅',
        error: '❌',
        info: 'ℹ️'
    };

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;

    const icon = document.createElement('span');
    icon.className = 'toast-icon';
    icon.textContent = icons[type] || icons.info;

    const text = document.createElement('span');
    text.textContent = message;

    toast.append(icon, text);
    container.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(60px)';
        toast.style.transition = '0.3s ease';

        setTimeout(() => toast.remove(), 300);
    }, 4000);
}

// ========== LOADING ==========
function showLoading(text = 'Analyzing your resume…') {
    const loadingText = document.getElementById('loadingText');
    const overlay = document.getElementById('loadingOverlay');

    if (loadingText) loadingText.textContent = text;
    if (overlay) overlay.classList.add('active');
}

function hideLoading() {
    document.getElementById('loadingOverlay')?.classList.remove('active');
}

// ========== FILE UPLOAD ==========
function handleFileSelect(file) {
    if (!file) return;

    const allowedExtensions = /\.(pdf|docx?|txt)$/i;

    if (!allowedExtensions.test(file.name)) {
        showToast('Please upload a PDF, DOCX, DOC, or TXT file.', 'error');
        return;
    }

    if (file.size > 10 * 1024 * 1024) {
        showToast('File size must be less than 10 MB.', 'error');
        return;
    }

    STATE.resumeFile = file;

    const name = document.getElementById('fileName');
    const size = document.getElementById('fileSize');
    const preview = document.getElementById('filePreview');
    const zone = document.getElementById('uploadZone');

    if (name) name.textContent = file.name;
    if (size) size.textContent = formatFileSize(file.size);
    if (preview) preview.classList.remove('hidden');
    if (zone) zone.style.display = 'none';

    showToast(`File "${file.name}" loaded.`, 'success');
}

function removeFile() {
    STATE.resumeFile = null;
    STATE.resumeText = '';

    const input = document.getElementById('resumeFileInput');
    const preview = document.getElementById('filePreview');
    const zone = document.getElementById('uploadZone');

    if (input) input.value = '';
    if (preview) preview.classList.add('hidden');
    if (zone) zone.style.display = '';
}

function formatFileSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1048576).toFixed(1)} MB`;
}

// ========== FILE PARSING ==========
async function parseFile(file) {
    const ext = file.name.split('.').pop().toLowerCase();

    if (ext === 'txt') return await file.text();

    if (ext === 'pdf') return await parsePDF(file);

    if (ext === 'docx') return await parseDOCX(file);

    if (ext === 'doc') {
        throw new Error('Legacy .doc files are not supported. Please save as .docx or PDF.');
    }

    throw new Error('Unsupported file type.');
}

async function parsePDF(file) {
    if (typeof pdfjsLib === 'undefined') {
        throw new Error('PDF.js library is missing. Check your index.html script tags.');
    }

    const arrayBuffer = await file.arrayBuffer();

    pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;

    let text = '';

    for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();

        text += content.items.map(item => item.str).join(' ') + '\n';
    }

    return text.trim();
}

async function parseDOCX(file) {
    if (typeof mammoth === 'undefined') {
        throw new Error('Mammoth library is missing. Check your index.html script tags.');
    }

    const arrayBuffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer });

    return result.value.trim();
}

// ========== JOB ROLE HANDLING ==========
function handleJobRoleChange() {
    const select = document.getElementById('jobRoleSelect');
    const customGroup = document.getElementById('customRoleGroup');

    if (!select || !customGroup) return;

    if (select.value === 'custom') {
        customGroup.classList.remove('hidden');
        document.getElementById('customRoleInput')?.focus();
    } else {
        customGroup.classList.add('hidden');
    }
}

function getSelectedJobRole() {
    const select = document.getElementById('jobRoleSelect');

    if (!select) return '';

    if (select.value === 'custom') {
        return document.getElementById('customRoleInput')?.value.trim() || '';
    }

    return select.value;
}

// ========== GEMINI BACKEND INTEGRATION ==========
async function callGemini(prompt) {
    // The backend stores the Gemini API key securely.
    // Do not add the API key to this frontend file.

    const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({ prompt })
    });

    if (!response.ok) {
        const message = await response.text();
        throw new Error(`AI service error (${response.status}): ${message}`);
    }

    const result = await response.json();

    if (!result || typeof result !== 'object') {
        throw new Error('Invalid response from AI server.');
    }

    return result;
}

// ========== STUDENT: ANALYZE RESUME ==========
async function analyzeResume() {
    let resumeText =
        document.getElementById('resumeTextInput')?.value.trim() || '';

    if (STATE.resumeFile) {
        try {
            showLoading('Extracting text from your file…');
            resumeText = await parseFile(STATE.resumeFile);
        } catch (error) {
            hideLoading();
            showToast(`Failed to parse file: ${error.message}`, 'error');
            return;
        }
    }

    if (!resumeText) {
        showToast('Please upload a resume file or paste resume text.', 'error');
        return;
    }

    const jobRole = getSelectedJobRole();

    if (!jobRole) {
        showToast('Please select a job role.', 'error');
        return;
    }

    const jobDesc =
        document.getElementById('jobDescInput')?.value.trim() || '';

    STATE.resumeText = resumeText;

    try {
        showLoading('AI is analyzing your resume…');

        const prompt = buildAnalysisPrompt(resumeText, jobRole, jobDesc);
        const result = await callGemini(prompt);

        hideLoading();

        STATE.lastScore = Number(result.score) || 0;
        STATE.lastAnalysis = result;

        displayResults(result);

        showToast('Analysis complete!', 'success');
    } catch (error) {
        hideLoading();
        showToast(`AI Analysis failed: ${error.message}`, 'error');
        console.error(error);
    }
}

function buildAnalysisPrompt(resumeText, jobRole, jobDesc) {
    return `You are an expert ATS scanner and career coach.

Analyze the resume against the job role: "${jobRole}".

${jobDesc ? `Job Description:\n${jobDesc}\n` : ''}

Resume:
${resumeText}

Return ONLY valid JSON using this structure:

{
  "score": 0,
  "verdict": "Excellent Match",
  "summary": "Overall assessment",
  "matchedKeywords": [],
  "missingKeywords": [],
  "partialKeywords": [],
  "suggestions": [
    {
      "title": "Suggestion title",
      "description": "Actionable improvement",
      "priority": "high"
    }
  ],
  "skillGaps": [
    {
      "skill": "Skill name",
      "importance": "important",
      "resources": [
        {
          "title": "Resource title",
          "platform": "YouTube",
          "url": "https://www.youtube.com/",
          "type": "video"
        }
      ]
    }
  ],
  "formatIssues": [],
  "strengths": []
}

Score must be between 0 and 100.
Verdict must be Excellent Match, Good Match, Average Match, or Poor Match.
Provide specific and honest feedback.`;
}

// ========== DISPLAY RESULTS ==========
function displayResults(result) {
    const section = document.getElementById('resultsSection');

    if (!section) {
        showToast('Results section is missing from HTML.', 'error');
        return;
    }

    section.style.display = 'block';
    section.scrollIntoView({ behavior: 'smooth', block: 'start' });

    const score = Math.max(0, Math.min(100, Number(result.score) || 0));

    animateScore(score);

    const verdict = document.getElementById('scoreVerdict');

    if (verdict) {
        verdict.textContent = result.verdict || 'Analysis Complete';
        verdict.className = 'score-verdict';

        if (score >= 80) verdict.classList.add('score-excellent');
        else if (score >= 60) verdict.classList.add('score-good');
        else if (score >= 40) verdict.classList.add('score-average');
        else verdict.classList.add('score-poor');
    }

    renderKeywords('matchedKeywords', result.matchedKeywords || [], 'keyword-match');
    renderKeywords('missingKeywords', result.missingKeywords || [], 'keyword-miss');
    renderKeywords('partialKeywords', result.partialKeywords || [], 'keyword-partial');

    renderSuggestions(result.suggestions || []);
    renderLearning(result.skillGaps || []);
}

function animateScore(target) {
    const circle = document.getElementById('scoreFill');
    const numberEl = document.getElementById('scoreNumber');

    if (!circle || !numberEl) return;

    const circumference = 2 * Math.PI * 80;
    const offset = circumference - (target / 100) * circumference;

    setTimeout(() => {
        circle.style.strokeDashoffset = offset;
    }, 100);

    const startTime = performance.now();
    const duration = 1500;

    function step(now) {
        const progress = Math.min((now - startTime) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);

        numberEl.textContent = Math.round(eased * target);

        if (progress < 1) requestAnimationFrame(step);
    }

    requestAnimationFrame(step);
}

function renderKeywords(containerId, keywords, className) {
    const container = document.getElementById(containerId);
    if (!container) return;

    container.innerHTML = '';

    if (!keywords.length) {
        container.textContent = 'None detected';
        return;
    }

    keywords.forEach(keyword => {
        const tag = document.createElement('span');
        tag.className = `keyword-tag ${className}`;
        tag.textContent = keyword;
        container.appendChild(tag);
    });
}

function renderSuggestions(suggestions) {
    const list = document.getElementById('suggestionsList');
    if (!list) return;

    list.innerHTML = '';

    if (!suggestions.length) {
        list.textContent = 'No suggestions available.';
        return;
    }

    const icons = { high: '🔴', medium: '🟡', low: '🟢' };

    suggestions.forEach(suggestion => {
        const card = document.createElement('div');
        card.className = 'suggestion-card';

        const header = document.createElement('div');
        header.className = 'suggestion-header';

        const icon = document.createElement('span');
        icon.className = 'suggestion-icon';
        icon.textContent = icons[suggestion.priority] || '💡';

        const title = document.createElement('span');
        title.className = 'suggestion-title';
        title.textContent = suggestion.title || 'Improvement';

        header.append(icon, title);

        const description = document.createElement('p');
        description.className = 'suggestion-text';
        description.textContent = suggestion.description || '';

        card.append(header, description);
        list.appendChild(card);
    });
}

function renderLearning(skillGaps) {
    const list = document.getElementById('learningList');
    if (!list) return;

    list.innerHTML = '';

    if (!skillGaps.length) {
        list.textContent = 'No skill gaps identified.';
        return;
    }

    const icons = {
        Coursera: '🎓',
        YouTube: '🎬',
        Udemy: '📘',
        freeCodeCamp: '💻',
        'LinkedIn Learning': '💼'
    };

    skillGaps.forEach(gap => {
        const section = document.createElement('div');
        section.style.marginBottom = '18px';

        const heading = document.createElement('p');
        heading.style.fontWeight = '600';
        heading.style.marginBottom = '8px';

        const importance = gap.importance || 'important';

        heading.textContent =
            `${importance === 'critical' ? '🔴' : importance === 'important' ? '🟡' : '🟢'} ${gap.skill || 'Skill'} — ${importance}`;

        section.appendChild(heading);

        (gap.resources || []).forEach(resource => {
            let url;

            try {
                url = new URL(resource.url);
            } catch {
                return;
            }

            if (!['https:', 'http:'].includes(url.protocol)) return;

            const link = document.createElement('a');
            link.className = 'learning-card';
            link.href = url.href;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';

            const platform = document.createElement('div');
            platform.className = 'learning-platform';
            platform.textContent = icons[resource.platform] || '🔗';

            const info = document.createElement('div');
            info.className = 'learning-info';

            const title = document.createElement('div');
            title.className = 'learning-title';
            title.textContent = resource.title || 'Learning resource';

            const meta = document.createElement('div');
            meta.className = 'learning-meta';
            meta.textContent =
                `${resource.platform || 'Online'} • ${resource.type || 'Resource'}`;

            info.append(title, meta);

            const arrow = document.createElement('span');
            arrow.className = 'learning-arrow';
            arrow.textContent = '→';

            link.append(platform, info, arrow);
            section.appendChild(link);
        });

        list.appendChild(section);
    });
}

// ========== SUBMIT TO HR ==========
function submitToHR() {
    const name =
        document.getElementById('applicantName')?.value.trim();

    const email =
        document.getElementById('applicantEmail')?.value.trim();

    if (!name) {
        showToast('Please enter your name.', 'error');
        return;
    }

    if (!email) {
        showToast('Please enter your email.', 'error');
        return;
    }

    if (!STATE.lastAnalysis) {
        showToast('Please analyze your resume first.', 'error');
        return;
    }

    const applicant = {
        id: generateId(),
        name,
        email,
        resumeText: STATE.resumeText,
        score: STATE.lastScore || 0,
        analysis: STATE.lastAnalysis,
        jobRole: getSelectedJobRole(),
        status: 'new',
        submittedAt: new Date().toISOString()
    };

    STATE.applicants.push(applicant);
    saveApplicants();

    showToast('Application submitted successfully to HR!', 'success');

    document.getElementById('applicantName').value = '';
    document.getElementById('applicantEmail').value = '';
}

// ========== HR: JOB POSTING ==========
function postJob() {
    const getValue = id =>
        document.getElementById(id)?.value.trim() || '';

    const title = getValue('hrJobTitle');
    const department = getValue('hrDepartment');
    const experience = getValue('hrExperience');
    const location = getValue('hrLocation');
    const description = getValue('hrJobDesc');
    const mustSkills = getValue('hrMustSkills');
    const niceSkills = getValue('hrNiceSkills');

    if (!title || !description) {
        showToast('Job title and description are required.', 'error');
        return;
    }

    const job = {
        id: generateId(),
        title,
        department,
        experience,
        location,
        description,
        mustSkills: mustSkills.split(',').map(s => s.trim()).filter(Boolean),
        niceSkills: niceSkills.split(',').map(s => s.trim()).filter(Boolean),
        postedAt: new Date().toISOString()
    };

    STATE.jobs.push(job);
    saveJobs();

    showToast(`Job "${title}" posted successfully!`, 'success');

    [
        'hrJobTitle',
        'hrDepartment',
        'hrExperience',
        'hrLocation',
        'hrJobDesc',
        'hrMustSkills',
        'hrNiceSkills'
    ].forEach(id => {
        const element = document.getElementById(id);
        if (element) element.value = '';
    });

    renderPostedJobs();
    updateBulkJobSelect();
}

function renderPostedJobs() {
    const list = document.getElementById('postedJobsList');
    if (!list) return;

    list.innerHTML = '';

    if (!STATE.jobs.length) {
        list.innerHTML = `
            <div class="empty-state">
                <div class="empty-state-icon">📋</div>
                <p class="empty-state-title">No jobs posted yet</p>
                <p class="empty-state-text">Create your first job posting above.</p>
            </div>`;
        return;
    }

    STATE.jobs.forEach(job => {
        const card = document.createElement('div');
        card.className = 'card';
        card.style.marginBottom = '12px';

        const heading = document.createElement('h4');
        heading.textContent = job.title;

        const details = document.createElement('p');
        details.style.color = 'var(--text-muted)';
        details.textContent = [
            job.department,
            job.location,
            job.experience
        ].filter(Boolean).join(' • ');

        const remove = document.createElement('button');
        remove.className = 'btn btn-sm btn-secondary';
        remove.textContent = '🗑️ Remove';
        remove.addEventListener('click', () => deleteJob(job.id));

        card.append(heading, details, remove);

        [['Must-Have', job.mustSkills, 'keyword-match'],
         ['Nice-to-Have', job.niceSkills, 'keyword-partial']]
            .forEach(([label, skills, cssClass]) => {
                if (!skills || !skills.length) return;

                const heading = document.createElement('p');
                heading.textContent = label;
                heading.style.marginTop = '10px';

                const tags = document.createElement('div');
                tags.className = 'keyword-tags';

                skills.forEach(skill => {
                    const tag = document.createElement('span');
                    tag.className = `keyword-tag ${cssClass}`;
                    tag.textContent = skill;
                    tags.appendChild(tag);
                });

                card.append(heading, tags);
            });

        list.appendChild(card);
    });
}

function deleteJob(id) {
    STATE.jobs = STATE.jobs.filter(job => job.id !== id);

    saveJobs();
    renderPostedJobs();
    updateBulkJobSelect();

    showToast('Job removed.', 'info');
}

// ========== HR: APPLICANT DASHBOARD ==========
function refreshHrDashboard() {
    updateHrStats();
    renderApplicants();
    renderPipeline();
    updateBulkJobSelect();
    renderPostedJobs();
}

function updateHrStats() {
    const applicants = STATE.applicants;

    const setText = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    };

    setText('statTotalApplicants', applicants.length);

    setText(
        'statShortlisted',
        applicants.filter(a => a.status === 'shortlisted').length
    );

    setText(
        'statReviewed',
        applicants.filter(a => a.status === 'reviewed').length
    );

    const average = applicants.length
        ? Math.round(
            applicants.reduce((sum, a) => sum + (a.score || 0), 0) /
            applicants.length
        )
        : 0;

    setText('statAvgScore', average);
}

function renderApplicants() {
    const search =
        (document.getElementById('applicantSearch')?.value || '').toLowerCase();

    const status =
        document.getElementById('statusFilter')?.value || 'all';

    const sort =
        document.getElementById('sortFilter')?.value || 'score-desc';

    let filtered = [...STATE.applicants];

    if (search) {
        filtered = filtered.filter(a =>
            (a.name || '').toLowerCase().includes(search) ||
            (a.email || '').toLowerCase().includes(search) ||
            (a.jobRole || '').toLowerCase().includes(search)
        );
    }

    if (status !== 'all') {
        filtered = filtered.filter(a => a.status === status);
    }

    switch (sort) {
        case 'score-desc':
            filtered.sort((a, b) => (b.score || 0) - (a.score || 0));
            break;

        case 'score-asc':
            filtered.sort((a, b) => (a.score || 0) - (b.score || 0));
            break;

        case 'name-asc':
            filtered.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
            break;

        case 'date-desc':
            filtered.sort((a, b) =>
                new Date(b.submittedAt) - new Date(a.submittedAt)
            );
            break;
    }

    const list = document.getElementById('applicantList');
    if (!list) return;

    list.innerHTML = '';

    if (!filtered.length) {
        list.appendChild(createEmptyState());
        return;
    }

    filtered.forEach((applicant, index) => {
        const card = document.createElement('div');
        card.className = 'applicant-card';
        card.addEventListener('click', () => openApplicantModal(applicant.id));

        const rank = document.createElement('div');
        rank.className = 'applicant-rank ' +
            (index === 0 ? 'rank-gold' :
                index === 1 ? 'rank-silver' :
                    index === 2 ? 'rank-bronze' : 'rank-normal');
        rank.textContent = `#${index + 1}`;

        const info = document.createElement('div');
        info.className = 'applicant-info';

        const name = document.createElement('div');
        name.className = 'applicant-name';
        name.textContent = applicant.name || 'Unknown';

        const detail = document.createElement('div');
        detail.className = 'applicant-detail';
        detail.textContent =
            `${applicant.email || ''} • ${applicant.jobRole || 'N/A'}`;

        info.append(name, detail);

        const score = document.createElement('div');
        score.className = 'applicant-score-mini';

        const value = document.createElement('div');
        value.className = 'score-val';
        value.textContent = applicant.score || 0;

        const max = document.createElement('div');
        max.className = 'score-max';
        max.textContent = '/ 100';

        score.append(value, max);

        const statusEl = document.createElement('div');
        statusEl.className = 'applicant-status';

        const badge = document.createElement('span');
        badge.className = `status-badge status-${applicant.status}`;
        badge.textContent = applicant.status;

        statusEl.appendChild(badge);

        card.append(rank, info, score, statusEl);
        list.appendChild(card);
    });
}

function createEmptyState() {
    const div = document.createElement('div');
    div.className = 'empty-state';

    div.innerHTML = `
        <div class="empty-state-icon">📭</div>
        <p class="empty-state-title">No applicants found</p>
        <p class="empty-state-text">
            Adjust your filters or wait for applicants to submit.
        </p>`;

    return div;
}

// ========== HR: APPLICANT MODAL ==========
function openApplicantModal(id) {
    const applicant = STATE.applicants.find(a => a.id === id);
    if (!applicant) return;

    STATE.currentApplicantId = id;

    const setText = (elementId, value) => {
        const element = document.getElementById(elementId);
        if (element) element.textContent = value;
    };

    setText('modalApplicantName', applicant.name || 'Unknown');
    setText('modalScore', applicant.score || 0);
    setText('modalStatus', (applicant.status || 'new').toUpperCase());
    setText('modalRole', applicant.jobRole || 'N/A');
    setText('modalResumeText', applicant.resumeText || 'No resume text available.');

    const keywords = document.getElementById('modalKeywords');

    if (keywords) {
        keywords.innerHTML = '';

        const analysis = applicant.analysis || {};

        [
            [analysis.matchedKeywords || [], 'keyword-match'],
            [analysis.missingKeywords || [], 'keyword-miss']
        ].forEach(([items, className]) => {
            items.forEach(item => {
                const tag = document.createElement('span');
                tag.className = `keyword-tag ${className}`;
                tag.textContent = item;
                keywords.appendChild(tag);
            });
        });

        if (!keywords.children.length) {
            keywords.textContent = 'N/A';
        }
    }

    document.getElementById('applicantModal')?.classList.add('active');
}

function closeModal() {
    document.getElementById('applicantModal')?.classList.remove('active');
    STATE.currentApplicantId = null;
}

function updateApplicantStatus(status) {
    const allowed = ['new', 'reviewed', 'shortlisted', 'rejected'];

    if (!allowed.includes(status)) return;
    if (!STATE.currentApplicantId) return;

    const applicant = STATE.applicants.find(
        a => a.id === STATE.currentApplicantId
    );

    if (!applicant) return;

    applicant.status = status;

    saveApplicants();

    const modalStatus = document.getElementById('modalStatus');
    if (modalStatus) modalStatus.textContent = status.toUpperCase();

    showToast(`Applicant marked as ${status}.`, 'success');
    refreshHrDashboard();
}

// ========== HR: PIPELINE ==========
function renderPipeline() {
    const statuses = ['new', 'reviewed', 'shortlisted', 'rejected'];

    statuses.forEach(status => {
        const items = STATE.applicants
            .filter(a => a.status === status)
            .sort((a, b) => (b.score || 0) - (a.score || 0));

        const count = document.getElementById(`pipe${capitalize(status)}`);
        if (count) count.textContent = items.length;

        const container =
            document.getElementById(`pipe${capitalize(status)}Items`);

        if (!container) return;

        container.innerHTML = '';

        items.forEach(applicant => {
            const card = document.createElement('div');
            card.className = 'pipeline-card';
            card.addEventListener('click', () =>
                openApplicantModal(applicant.id)
            );

            const name = document.createElement('div');
            name.className = 'pipeline-card-name';
            name.textContent = applicant.name || 'Unknown';

            const detail = document.createElement('div');
            detail.className = 'pipeline-card-score';
            detail.textContent =
                `Score: ${applicant.score || 0} / 100 • ${applicant.jobRole || 'N/A'}`;

            card.append(name, detail);
            container.appendChild(card);
        });
    });
}

function capitalize(str) {
    return str.charAt(0).toUpperCase() + str.slice(1);
}

// ========== HR: TABS ==========
function switchHrTab(tabId) {
    document.querySelectorAll('.hr-tabs .tab-btn').forEach(button => {
        button.classList.toggle('active', button.dataset.tab === tabId);
    });

    document.querySelectorAll('#hr-page .tab-content').forEach(content => {
        content.classList.toggle('active', content.id === tabId);
    });

    if (tabId === 'hr-dashboard') refreshHrDashboard();
    if (tabId === 'hr-pipeline') renderPipeline();
    if (tabId === 'hr-postjob') renderPostedJobs();
    if (tabId === 'hr-bulkscan') updateBulkJobSelect();
}

// ========== HR: BULK SCAN ==========
function handleBulkFiles(files) {
    STATE.bulkFiles = Array.from(files || []).filter(file =>
        /\.(pdf|docx?|txt)$/i.test(file.name) &&
        file.size <= 10 * 1024 * 1024
    );

    const list = document.getElementById('bulkFileList');
    if (!list) return;

    list.innerHTML = '';

    STATE.bulkFiles.forEach(file => {
        const row = document.createElement('div');
        row.className = 'file-preview';

        const name = document.createElement('span');
        name.className = 'file-name';
        name.textContent = file.name;

        const size = document.createElement('span');
        size.className = 'file-size';
        size.textContent = formatFileSize(file.size);

        row.append('📄 ', name, size);
        list.appendChild(row);
    });

    showToast(
        `${STATE.bulkFiles.length} file(s) loaded for bulk scan.`,
        'info'
    );
}

async function bulkScan() {
    if (!STATE.bulkFiles.length) {
        showToast('Please upload at least one resume file.', 'error');
        return;
    }

    const jobId = document.getElementById('bulkJobSelect')?.value;
    const job = STATE.jobs.find(j => j.id === jobId);

    if (!job) {
        showToast('Please select a job posting first.', 'error');
        return;
    }

    showLoading('Scanning resumes…');

    let successCount = 0;

    for (let index = 0; index < STATE.bulkFiles.length; index++) {
        const file = STATE.bulkFiles[index];

        try {
            const loadingText = document.getElementById('loadingText');

            if (loadingText) {
                loadingText.textContent =
                    `Analyzing ${file.name}… (${index + 1}/${STATE.bulkFiles.length})`;
            }

            const text = await parseFile(file);
            const prompt = buildBulkScanPrompt(text, job);
            const result = await callGemini(prompt);

            STATE.applicants.push({
                id: generateId(),
                name: result.candidateName ||
                    file.name.replace(/\.[^.]+$/, ''),
                email: result.candidateEmail || 'Not provided',
                resumeText: text,
                score: Number(result.score) || 0,
                analysis: result,
                jobRole: job.title,
                status: 'new',
                submittedAt: new Date().toISOString()
            });

            successCount++;
        } catch (error) {
            console.error(`Failed to scan ${file.name}:`, error);
        }
    }

    saveApplicants();
    hideLoading();

    showToast(
        `Bulk scan complete! ${successCount}/${STATE.bulkFiles.length} resumes processed.`,
        successCount ? 'success' : 'error'
    );

    STATE.bulkFiles = [];

    const list = document.getElementById('bulkFileList');
    if (list) list.innerHTML = '';

    const input = document.getElementById('bulkFileInput');
    if (input) input.value = '';

    switchHrTab('hr-dashboard');
}

function buildBulkScanPrompt(resumeText, job) {
    return `You are an expert ATS scanner.

Analyze this resume against the job posting.

Job: ${job.title}
Description: ${job.description}
Must-Have Skills: ${(job.mustSkills || []).join(', ')}
Nice-to-Have Skills: ${(job.niceSkills || []).join(', ')}

Resume:
${resumeText}

Return ONLY valid JSON:

{
  "candidateName": "Candidate name",
  "candidateEmail": "Candidate email",
  "score": 0,
  "verdict": "Good Match",
  "matchedKeywords": [],
  "missingKeywords": [],
  "summary": "Assessment"
}

Score must be between 0 and 100.
Extract the actual name and email if available.`;
}

// ========== UTILITIES ==========
function generateId() {
    return 'id_' +
        Date.now().toString(36) + '_' +
        Math.random().toString(36).slice(2, 8);
}

function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = String(str ?? '');
    return div.innerHTML;
}

function saveApplicants() {
    saveStorage('ats_applicants', STATE.applicants);
}

function saveJobs() {
    saveStorage('ats_jobs', STATE.jobs);
}
