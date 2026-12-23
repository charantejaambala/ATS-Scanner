/* ============================================================
   SMART ATS — Main Application Logic
   Local Resume Scanner & Applicant Tracking System
   No Gemini API Required
   ============================================================ */


/* ============================================================
   1. SAFE LOCAL STORAGE
   ============================================================ */

function safeLoadArray(key) {
    try {
        const value = JSON.parse(localStorage.getItem(key) || '[]');
        return Array.isArray(value) ? value : [];
    } catch (error) {
        console.warn('Storage loading error:', key, error);
        return [];
    }
}

function safeLoadSession() {
    try {
        const value = JSON.parse(
            localStorage.getItem('ats_session') || 'null'
        );

        return value && typeof value === 'object' ? value : null;
    } catch (error) {
        return null;
    }
}


/* ============================================================
   2. GLOBAL STATE
   ============================================================ */

const STATE = {
    currentRole: null,
    pendingRole: null,
    loggedInUser: null,

    resumeText: '',
    resumeFile: null,

    lastScore: null,
    lastAnalysis: null,

    applicants: safeLoadArray('ats_applicants'),
    jobs: safeLoadArray('ats_jobs'),

    currentApplicantId: null,
    bulkFiles: []
};

let uploadZone = null;
let fileInput = null;
let bulkUploadZone = null;
let bulkFileInput = null;


/* ============================================================
   3. INITIALIZATION
   ============================================================ */

document.addEventListener('DOMContentLoaded', () => {
    uploadZone = document.getElementById('uploadZone');
    fileInput = document.getElementById('resumeFileInput');

    bulkUploadZone = document.getElementById('bulkUploadZone');
    bulkFileInput = document.getElementById('bulkFileInput');

    setupStudentUpload();
    setupBulkUpload();

    setupModalEvents();

    renderPostedJobs();
    updateBulkJobSelect();

    const session = safeLoadSession();

    if (session && session.role) {
        STATE.loggedInUser = session;
        STATE.currentRole = session.role;
        STATE.pendingRole = session.role;

        enterDashboard(session.role);
    }
});


/* ============================================================
   4. NAVIGATION
   ============================================================ */

function selectRole(role) {
    STATE.pendingRole = role;
    showAuthPage(role);
}

function showAuthPage(role) {
    const icon = document.getElementById('authRoleIcon');
    const title = document.getElementById('authTitle');
    const subtitle = document.getElementById('authSubtitle');

    if (icon) {
        icon.textContent = role === 'student' ? '🎓' : '💼';
    }

    if (title) {
        title.textContent =
            role === 'student' ? 'Student Login' : 'HR Login';
    }

    if (subtitle) {
        subtitle.textContent = role === 'student'
            ? 'Sign in to access your Resume Scanner'
            : 'Sign in to access the Applicant Tracking System';
    }

    const loginForm = document.getElementById('loginForm');
    const signupForm = document.getElementById('signupForm');

    if (loginForm) loginForm.reset();
    if (signupForm) signupForm.reset();

    switchAuthTab('login');

    setPageVisibility('auth');
}

function setPageVisibility(page) {
    const pages = {
        landing: document.getElementById('landing-page'),
        auth: document.getElementById('auth-page'),
        student: document.getElementById('student-page'),
        hr: document.getElementById('hr-page')
    };

    Object.entries(pages).forEach(([name, element]) => {
        if (!element) return;

        if (name === page) {
            element.style.display = name === 'landing' ? '' : 'block';
        } else {
            element.style.display = 'none';
        }
    });
}

function enterDashboard(role) {
    if (role !== 'student' && role !== 'hr') {
        showToast('Invalid account role.', 'error');
        return;
    }

    STATE.currentRole = role;

    if (role === 'student') {
        setPageVisibility('student');
        updateNavbarUser('student');

        if (STATE.loggedInUser) {
            const nameInput = document.getElementById('applicantName');
            const emailInput = document.getElementById('applicantEmail');

            if (nameInput && !nameInput.value) {
                nameInput.value = STATE.loggedInUser.fullname || '';
            }

            if (emailInput && !emailInput.value) {
                emailInput.value = STATE.loggedInUser.email || '';
            }
        }
    } else {
        setPageVisibility('hr');
        updateNavbarUser('hr');
        refreshHrDashboard();
    }
}

function updateNavbarUser(role) {
    const navbarId = role === 'student' ? 'student-page' : 'hr-page';

    const actionsEl = document.querySelector(
        `#${navbarId} .navbar-actions`
    );

    if (!actionsEl) return;

    const oldUser = actionsEl.querySelector('.user-display');
    const oldLogout = actionsEl.querySelector('.logout-btn');

    if (oldUser) oldUser.remove();
    if (oldLogout) oldLogout.remove();

    if (!STATE.loggedInUser) return;

    const displayName =
        STATE.loggedInUser.fullname ||
        STATE.loggedInUser.username ||
        'User';

    const initials = displayName
        .split(/\s+/)
        .filter(Boolean)
        .map(word => word[0])
        .join('')
        .toUpperCase()
        .slice(0, 2);

    const userEl = document.createElement('div');
    userEl.className = 'user-display';

    userEl.innerHTML = `
        <div class="user-avatar">${escapeHtml(initials)}</div>
        <span>${escapeHtml(displayName)}</span>
    `;

    actionsEl.insertBefore(userEl, actionsEl.firstChild);

    const logoutBtn = document.createElement('button');
    logoutBtn.className = 'logout-btn';
    logoutBtn.title = 'Logout';
    logoutBtn.textContent = '🚪';
    logoutBtn.onclick = logout;

    actionsEl.appendChild(logoutBtn);
}

function goHome() {
    setPageVisibility('landing');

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


/* ============================================================
   5. AUTHENTICATION
   ============================================================ */

function getUsers(role) {
    try {
        const users = JSON.parse(
            localStorage.getItem(`ats_users_${role}`) || '[]'
        );

        return Array.isArray(users) ? users : [];
    } catch (error) {
        console.error('Could not load users:', error);
        return [];
    }
}

function saveUsers(role, users) {
    localStorage.setItem(
        `ats_users_${role}`,
        JSON.stringify(users)
    );
}

function switchAuthTab(tab) {
    const loginTab = document.getElementById('authLoginTab');
    const signupTab = document.getElementById('authSignupTab');

    const loginForm = document.getElementById('loginForm');
    const signupForm = document.getElementById('signupForm');

    if (!loginTab || !signupTab || !loginForm || !signupForm) {
        return;
    }

    if (tab === 'login') {
        loginTab.classList.add('active');
        signupTab.classList.remove('active');

        loginForm.style.display = 'block';
        signupForm.style.display = 'none';
    } else {
        loginTab.classList.remove('active');
        signupTab.classList.add('active');

        loginForm.style.display = 'none';
        signupForm.style.display = 'block';
    }
}

function handleLogin(e) {
    if (e) e.preventDefault();

    const username =
        document.getElementById('loginUsername')?.value.trim() || '';

    const password =
        document.getElementById('loginPassword')?.value || '';

    const role = STATE.pendingRole;

    if (!role) {
        showToast('Please select Student or HR first.', 'error');
        return;
    }

    if (!username || !password) {
        showToast('Please fill in all fields.', 'error');
        return;
    }

    const users = getUsers(role);

    const user = users.find(u =>
        (u.username || '').toLowerCase() === username.toLowerCase() &&
        u.password === password
    );

    if (!user) {
        showToast('Invalid username or password.', 'error');
        return;
    }

    STATE.loggedInUser = {
        username: user.username,
        fullname: user.fullname || user.username,
        email: user.email || '',
        role
    };

    STATE.currentRole = role;

    localStorage.setItem(
        'ats_session',
        JSON.stringify(STATE.loggedInUser)
    );

    showToast(
        `Welcome back, ${user.fullname || user.username}!`,
        'success'
    );

    enterDashboard(role);
}

function handleSignup(e) {
    if (e) e.preventDefault();

    const fullname =
        document.getElementById('signupFullname')?.value.trim() || '';

    const email =
        document.getElementById('signupEmail')?.value.trim() || '';

    const username =
        document.getElementById('signupUsername')?.value.trim() || '';

    const password =
        document.getElementById('signupPassword')?.value || '';

    const confirm =
        document.getElementById('signupConfirm')?.value || '';

    const role = STATE.pendingRole;

    if (!role) {
        showToast('Please select Student or HR first.', 'error');
        return;
    }

    if (!fullname || !email || !username || !password || !confirm) {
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
        (u.username || '').toLowerCase() === username.toLowerCase()
    )) {
        showToast('Username already exists. Choose another.', 'error');
        return;
    }

    if (users.some(u =>
        (u.email || '').toLowerCase() === email.toLowerCase()
    )) {
        showToast('An account with this email already exists.', 'error');
        return;
    }

    const newUser = {
        username,
        fullname,
        email,
        password,
        createdAt: new Date().toISOString()
    };

    users.push(newUser);
    saveUsers(role, users);

    STATE.loggedInUser = {
        username,
        fullname,
        email,
        role
    };

    STATE.currentRole = role;

    localStorage.setItem(
        'ats_session',
        JSON.stringify(STATE.loggedInUser)
    );

    showToast(`Account created! Welcome, ${fullname}!`, 'success');

    enterDashboard(role);
}

function togglePasswordVisibility(inputId, btn) {
    const input = document.getElementById(inputId);

    if (!input) return;

    if (input.type === 'password') {
        input.type = 'text';

        if (btn) btn.textContent = '🙈';
    } else {
        input.type = 'password';

        if (btn) btn.textContent = '👁️';
    }
}


/* ============================================================
   6. TOAST NOTIFICATIONS
   ============================================================ */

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

    const messageEl = document.createElement('span');
    messageEl.textContent = message;

    toast.append(icon, messageEl);
    container.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(60px)';
        toast.style.transition = '0.3s ease';

        setTimeout(() => toast.remove(), 300);
    }, 4000);
}


/* ============================================================
   7. LOADING OVERLAY
   ============================================================ */

function showLoading(text = 'Analyzing your resume…') {
    const textEl = document.getElementById('loadingText');
    const overlay = document.getElementById('loadingOverlay');

    if (textEl) textEl.textContent = text;
    if (overlay) overlay.classList.add('active');
}

function hideLoading() {
    const overlay = document.getElementById('loadingOverlay');

    if (overlay) overlay.classList.remove('active');
}


/* ============================================================
   8. STUDENT FILE UPLOAD
   ============================================================ */

function setupStudentUpload() {
    if (!uploadZone || !fileInput) return;

    uploadZone.addEventListener('click', () => {
        fileInput.click();
    });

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

    const textInput = document.getElementById('resumeTextInput');

    if (textInput) {
        textInput.addEventListener('input', () => {
            STATE.lastAnalysis = null;
            STATE.lastScore = null;
        });
    }
}

function handleFileSelect(file) {
    if (!file) return;

    if (!/\.(pdf|docx|txt)$/i.test(file.name)) {
        showToast('Please upload a PDF, DOCX, or TXT file.', 'error');
        return;
    }

    if (file.size > 10 * 1024 * 1024) {
        showToast('File size must be less than 10 MB.', 'error');
        return;
    }

    STATE.resumeFile = file;
    STATE.resumeText = '';
    STATE.lastAnalysis = null;
    STATE.lastScore = null;

    const textInput = document.getElementById('resumeTextInput');
    if (textInput) textInput.value = '';

    const fileName = document.getElementById('fileName');
    const fileSize = document.getElementById('fileSize');
    const preview = document.getElementById('filePreview');

    if (fileName) fileName.textContent = file.name;
    if (fileSize) fileSize.textContent = formatFileSize(file.size);
    if (preview) preview.classList.remove('hidden');

    if (uploadZone) uploadZone.style.display = 'none';

    const results = document.getElementById('resultsSection');
    if (results) results.style.display = 'none';

    showToast('Resume uploaded successfully!', 'success');
}

function removeFile() {
    STATE.resumeFile = null;
    STATE.resumeText = '';
    STATE.lastAnalysis = null;
    STATE.lastScore = null;

    if (fileInput) fileInput.value = '';

    const preview = document.getElementById('filePreview');
    if (preview) preview.classList.add('hidden');

    if (uploadZone) uploadZone.style.display = '';

    const textInput = document.getElementById('resumeTextInput');
    if (textInput) textInput.value = '';

    const results = document.getElementById('resultsSection');
    if (results) results.style.display = 'none';

    showToast('Resume removed.', 'info');
}

function formatFileSize(bytes) {
    if (bytes < 1024) return bytes + ' B';

    if (bytes < 1048576) {
        return (bytes / 1024).toFixed(1) + ' KB';
    }

    return (bytes / 1048576).toFixed(1) + ' MB';
}


/* ============================================================
   9. RESUME FILE PARSING
   ============================================================ */

async function parseFile(file) {
    if (!file) {
        throw new Error('No file selected.');
    }

    const ext = file.name.split('.').pop().toLowerCase();

    if (ext === 'txt') {
        return await file.text();
    }

    if (ext === 'pdf') {
        return await parsePDF(file);
    }

    if (ext === 'docx') {
        return await parseDOCX(file);
    }

    if (ext === 'doc') {
        throw new Error(
            'Older DOC files are not supported. Save your resume as DOCX or PDF.'
        );
    }

    throw new Error('Unsupported file type.');
}

async function parsePDF(file) {
    if (typeof pdfjsLib === 'undefined') {
        throw new Error(
            'PDF.js is missing. Check your internet connection and HTML library script.'
        );
    }

    const arrayBuffer = await file.arrayBuffer();

    pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

    const pdf = await pdfjsLib.getDocument({
        data: arrayBuffer
    }).promise;

    let text = '';

    for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();

        text += content.items
            .map(item => item.str)
            .join(' ') + '\n';
    }

    if (!text.trim()) {
        throw new Error(
            'No readable text found in this PDF. It may be a scanned image.'
        );
    }

    return text.trim();
}

async function parseDOCX(file) {
    if (typeof mammoth === 'undefined') {
        throw new Error(
            'Mammoth is missing. Check your internet connection and HTML library script.'
        );
    }

    const arrayBuffer = await file.arrayBuffer();

    const result = await mammoth.extractRawText({
        arrayBuffer
    });

    if (!result.value.trim()) {
        throw new Error('No readable text found in this DOCX file.');
    }

    return result.value.trim();
}


/* ============================================================
   10. JOB ROLE HANDLING
   ============================================================ */

function handleJobRoleChange() {
    const select = document.getElementById('jobRoleSelect');
    const customGroup = document.getElementById('customRoleGroup');

    if (!select || !customGroup) return;

    if (select.value === 'custom') {
        customGroup.classList.remove('hidden');

        const customInput = document.getElementById('customRoleInput');
        if (customInput) customInput.focus();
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


/* ============================================================
   11. LOCAL ATS SKILL DATABASE
   ============================================================ */

const ROLE_SKILLS = {
    'frontend developer': [
        'HTML', 'CSS', 'JavaScript', 'React', 'Angular',
        'Vue', 'TypeScript', 'Responsive Design', 'REST API',
        'Git', 'Accessibility', 'Bootstrap'
    ],

    'backend developer': [
        'Node.js', 'Express', 'Python', 'Java', 'SQL',
        'MongoDB', 'REST API', 'Authentication', 'Git',
        'Docker', 'Caching', 'Testing'
    ],

    'full stack developer': [
        'HTML', 'CSS', 'JavaScript', 'React', 'Node.js',
        'Express', 'SQL', 'MongoDB', 'REST API', 'Git',
        'Authentication', 'Docker'
    ],

    'software developer': [
        'Data Structures', 'Algorithms', 'Java', 'Python',
        'JavaScript', 'OOP', 'SQL', 'Git', 'Testing', 'REST API'
    ],

    'python developer': [
        'Python', 'Django', 'Flask', 'FastAPI', 'SQL',
        'Pandas', 'NumPy', 'REST API', 'Git', 'Testing'
    ],

    'java developer': [
        'Java', 'Spring Boot', 'OOP', 'Collections',
        'SQL', 'REST API', 'Hibernate', 'Maven', 'Git', 'JUnit'
    ],

    'data analyst': [
        'SQL', 'Python', 'Excel', 'Power BI', 'Tableau',
        'Statistics', 'Data Visualization', 'Pandas',
        'Data Cleaning', 'Reporting'
    ],

    'data scientist': [
        'Python', 'SQL', 'Machine Learning', 'Statistics',
        'Pandas', 'NumPy', 'Scikit-learn',
        'Data Visualization', 'Deep Learning', 'Model Evaluation'
    ],

    'machine learning engineer': [
        'Python', 'Machine Learning', 'Deep Learning',
        'TensorFlow', 'PyTorch', 'Scikit-learn',
        'Statistics', 'Data Processing', 'Model Evaluation', 'SQL'
    ],

    'devops engineer': [
        'Linux', 'Git', 'Docker', 'Kubernetes', 'Jenkins',
        'CI/CD', 'AWS', 'Azure', 'Terraform', 'Monitoring'
    ],

    'cloud engineer': [
        'AWS', 'Azure', 'Google Cloud', 'Linux', 'Docker',
        'Kubernetes', 'Networking', 'Terraform', 'Security', 'CI/CD'
    ],

    'cybersecurity analyst': [
        'Cybersecurity', 'Networking', 'Linux', 'Firewalls',
        'SIEM', 'Vulnerability Assessment', 'Incident Response',
        'Encryption', 'Risk Management', 'Security Auditing'
    ],

    'ui/ux designer': [
        'Figma', 'Wireframing', 'Prototyping',
        'User Research', 'Usability', 'Visual Design',
        'Interaction Design', 'Design Systems', 'Accessibility'
    ],

    'product manager': [
        'Product Strategy', 'Product Roadmap', 'Agile',
        'Market Research', 'User Research', 'Communication',
        'Project Management', 'Analytics', 'Stakeholder Management'
    ],

    'project manager': [
        'Project Management', 'Agile', 'Scrum', 'Kanban',
        'Communication', 'Leadership', 'Risk Management',
        'Planning', 'Teamwork', 'Documentation'
    ],

    'business analyst': [
        'Business Analysis', 'SQL', 'Excel', 'Power BI',
        'Data Analysis', 'Requirements Gathering',
        'Documentation', 'Communication', 'Problem Solving'
    ],

    'digital marketing': [
        'SEO', 'SEM', 'Google Analytics', 'Social Media',
        'Content Marketing', 'Email Marketing', 'Advertising',
        'Keyword Research', 'Campaign Management'
    ],

    'content writer': [
        'Content Writing', 'Copywriting', 'Editing',
        'Proofreading', 'SEO', 'Research',
        'Communication', 'Grammar', 'Storytelling'
    ],

    'graphic designer': [
        'Photoshop', 'Illustrator', 'Figma',
        'Graphic Design', 'Typography', 'Branding',
        'Visual Design', 'Creativity', 'Layout Design'
    ],

    'mobile app developer': [
        'Android', 'Kotlin', 'Java', 'Flutter',
        'Dart', 'React Native', 'API Integration',
        'Mobile UI', 'Git', 'Testing'
    ],

    'qa test engineer': [
        'Manual Testing', 'Automation Testing', 'Selenium',
        'Java', 'Python', 'API Testing', 'Test Cases',
        'Bug Tracking', 'JIRA', 'Regression Testing'
    ],

    'database administrator': [
        'SQL', 'MySQL', 'PostgreSQL', 'Oracle',
        'Database Design', 'Backup', 'Recovery',
        'Performance Tuning', 'Security'
    ],

    'system administrator': [
        'Linux', 'Windows Server', 'Networking',
        'Active Directory', 'System Administration',
        'Cloud', 'Security', 'Troubleshooting', 'Backup'
    ],

    'network engineer': [
        'Networking', 'TCP/IP', 'DNS', 'DHCP',
        'Routing', 'Switching', 'Firewalls',
        'Network Security', 'Cisco', 'Troubleshooting'
    ],

    'ai engineer': [
        'Python', 'Artificial Intelligence', 'Machine Learning',
        'Deep Learning', 'NLP', 'TensorFlow', 'PyTorch',
        'Data Processing', 'Model Evaluation'
    ],

    'blockchain developer': [
        'Blockchain', 'Solidity', 'Smart Contracts',
        'Ethereum', 'Web3', 'JavaScript', 'Cryptography',
        'Node.js', 'Git', 'Testing'
    ]
};


/* ============================================================
   12. LEARNING RESOURCES
   ============================================================ */

const SKILL_RESOURCES = {
    'HTML': [
        'HTML Tutorial',
        'freeCodeCamp',
        'https://www.freecodecamp.org/learn/2022/responsive-web-design/'
    ],

    'CSS': [
        'CSS Tutorial',
        'MDN',
        'https://developer.mozilla.org/en-US/docs/Learn/CSS'
    ],

    'JavaScript': [
        'JavaScript Guide',
        'MDN',
        'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide'
    ],

    'React': [
        'React Learn',
        'React',
        'https://react.dev/learn'
    ],

    'Python': [
        'Python Tutorial',
        'Python.org',
        'https://docs.python.org/3/tutorial/'
    ],

    'SQL': [
        'SQL Tutorial',
        'W3Schools',
        'https://www.w3schools.com/sql/'
    ],

    'Git': [
        'Git Handbook',
        'GitHub',
        'https://docs.github.com/en/get-started/using-git/about-git'
    ],

    'Node.js': [
        'Node.js Learn',
        'Node.js',
        'https://nodejs.org/en/learn'
    ],

    'Java': [
        'Java Tutorials',
        'dev.java',
        'https://dev.java/learn/'
    ],

    'Machine Learning': [
        'Machine Learning Crash Course',
        'Google',
        'https://developers.google.com/machine-learning/crash-course'
    ],

    'Docker': [
        'Docker Get Started',
        'Docker',
        'https://docs.docker.com/get-started/'
    ],

    'Excel': [
        'Excel Training',
        'Microsoft',
        'https://support.microsoft.com/excel'
    ],

    'Power BI': [
        'Power BI Learning',
        'Microsoft',
        'https://learn.microsoft.com/en-us/training/powerplatform/power-bi/'
    ],

    'Tableau': [
        'Tableau Training',
        'Tableau',
        'https://www.tableau.com/learn/training'
    ],

    'Figma': [
        'Figma Learn',
        'Figma',
        'https://help.figma.com/hc/en-us/categories/360002051613-Learn-design'
    ]
};


/* ============================================================
   13. TEXT NORMALIZATION
   ============================================================ */

function normalizeForMatch(value) {
    return String(value || '')
        .toLowerCase()
        .replace(/[^a-z0-9+#.]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}


/* ============================================================
   14. GET SKILLS FOR SELECTED ROLE
   ============================================================ */

function getRoleSkills(jobRole) {
    const role = normalizeForMatch(jobRole);

    const aliases = {
        'software engineer': 'software developer',
        'software engineering': 'software developer',
        'frontend engineer': 'frontend developer',
        'backend engineer': 'backend developer',
        'qa test engineer': 'qa test engineer',
        'quality assurance engineer': 'qa test engineer'
    };

    const searchRole = aliases[role] || role;

    const key = Object.keys(ROLE_SKILLS).find(k =>
        searchRole === normalizeForMatch(k) ||
        searchRole.includes(normalizeForMatch(k))
    );

    if (key) {
        return [...ROLE_SKILLS[key]];
    }

    return [
        'Communication',
        'Problem Solving',
        'Teamwork',
        'Project Management',
        'JavaScript',
        'Python',
        'SQL',
        'Git',
        'Testing',
        'Documentation'
    ];
}


/* ============================================================
   15. EXTRACT JOB KEYWORDS
   ============================================================ */

function extractJobKeywords(jobRole, jobDesc = '') {
    const base = getRoleSkills(jobRole);

    const known = [
        ...new Set(Object.values(ROLE_SKILLS).flat())
    ];

    const desc = normalizeForMatch(jobDesc);

    const fromDescription = known.filter(skill => {
        const normalized = normalizeForMatch(skill);

        return normalized &&
            (` ${desc} `).includes(` ${normalized} `);
    });

    // Also support comma-separated skills entered by HR.
    const explicitSkills = String(jobDesc)
        .split(/[,;\n]/)
        .map(skill => skill.trim())
        .filter(skill => skill.length > 1 && skill.length < 40);

    return [
        ...new Set([
            ...base,
            ...fromDescription,
            ...explicitSkills
        ])
    ];
}


/* ============================================================
   16. EXTRACT CANDIDATE NAME
   ============================================================ */

function findCandidateName(resumeText, fileName = '') {
    const lines = String(resumeText || '')
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean);

    for (const line of lines.slice(0, 8)) {
        if (
            line.length > 2 &&
            line.length < 60 &&
            /^[A-Z][A-Za-z.' -]+(?:\s+[A-Z][A-Za-z.' -]+){0,3}$/.test(line) &&
            !/resume|curriculum|vitae|profile|developer|engineer/i.test(line)
        ) {
            return line;
        }
    }

    return fileName
        .replace(/\.[^.]+$/, '')
        .replace(/[_-]+/g, ' ')
        .trim() || 'Candidate';
}


/* ============================================================
   17. LOCAL RESUME ANALYSIS
   ============================================================ */

function analyzeResumeLocally(
    resumeText,
    jobRole,
    jobDesc = '',
    fileName = ''
) {
    const raw = String(resumeText || '');
    const normalized = normalizeForMatch(raw);

    const keywords = extractJobKeywords(jobRole, jobDesc);

    const matchedKeywords = keywords.filter(skill => {
        const term = normalizeForMatch(skill);

        return term &&
            (` ${normalized} `).includes(` ${term} `);
    });

    const missingKeywords = keywords.filter(
        skill => !matchedKeywords.includes(skill)
    );

    const partialKeywords = [];

    const generalTerms = [
        'Leadership',
        'Communication',
        'Problem Solving',
        'Teamwork',
        'Agile',
        'Research',
        'Testing',
        'Documentation'
    ];

    generalTerms.forEach(term => {
        const found = normalized.includes(normalizeForMatch(term));

        if (
            found &&
            !matchedKeywords.some(
                skill => skill.toLowerCase() === term.toLowerCase()
            )
        ) {
            matchedKeywords.push(term);
        }
    });

    const sectionNames = [
        'education',
        'experience',
        'projects',
        'skills'
    ];

    const foundSections = sectionNames.filter(section =>
        new RegExp(`\\b${section}\\b`, 'i').test(raw)
    );

    const coverage = keywords.length
        ? keywords.filter(skill =>
            matchedKeywords.includes(skill)
        ).length / keywords.length
        : 0;

    const lengthBonus =
        raw.trim().length >= 500 ? 8 :
        raw.trim().length >= 250 ? 5 : 0;

    const sectionBonus = foundSections.length * 2;

    const score = Math.max(
        0,
        Math.min(
            100,
            Math.round(coverage * 75 + lengthBonus + sectionBonus)
        )
    );

    const verdict =
        score >= 80 ? 'Excellent Match' :
        score >= 60 ? 'Good Match' :
        score >= 40 ? 'Average Match' :
        'Poor Match';


    /* Suggestions */

    const suggestions = [];

    if (missingKeywords.length) {
        suggestions.push({
            title: 'Add relevant job skills',
            description:
                `If you genuinely have experience with ${missingKeywords.slice(0, 4).join(', ')}, include them naturally in your skills, project, or experience sections with evidence.`,
            priority: 'high'
        });
    }

    if (!/experience|internship|work history/i.test(raw)) {
        suggestions.push({
            title: 'Add experience details',
            description:
                'Include internships, volunteering, freelance work, or practical experience. Mention your role, tools used, and measurable outcomes.',
            priority: 'high'
        });
    }

    if (!/project/i.test(raw)) {
        suggestions.push({
            title: 'Include practical projects',
            description:
                'Add two or three relevant projects. Explain the problem, your contribution, technologies used, and the result.',
            priority: 'high'
        });
    }

    if (!/education|qualification|b\.?tech|degree/i.test(raw)) {
        suggestions.push({
            title: 'Add education information',
            description:
                'Include your degree, institution, graduation year, and relevant coursework or academic achievements.',
            priority: 'medium'
        });
    }

    if (!/\b(github|portfolio|linkedin)\b/i.test(raw)) {
        suggestions.push({
            title: 'Add a professional profile link',
            description:
                'Include a working LinkedIn, GitHub, or portfolio URL so recruiters can review your work.',
            priority: 'medium'
        });
    }

    if (!/\b\d+%|\b\d+\s*(users|customers|projects|months|years)\b/i.test(raw)) {
        suggestions.push({
            title: 'Use measurable achievements',
            description:
                'Where possible, quantify results such as performance improvements, project size, time saved, or users supported.',
            priority: 'medium'
        });
    }

    if (suggestions.length < 4) {
        suggestions.push({
            title: 'Tailor your resume to the role',
            description:
                `Place your most relevant skills and projects for ${jobRole} near the top, and use clear headings and concise bullet points.`,
            priority: 'low'
        });
    }


    /* Skill gaps */

    const skillGaps = missingKeywords.slice(0, 5).map(
        (skill, index) => {
            const resource = SKILL_RESOURCES[skill];

            return {
                skill,

                importance:
                    index < 2 ? 'critical' :
                    index < 4 ? 'important' :
                    'nice-to-have',

                resources: resource
                    ? [{
                        title: resource[0],
                        platform: resource[1],
                        url: resource[2],
                        type: 'tutorial'
                    }]
                    : [{
                        title: `${skill} learning resources`,
                        platform: 'YouTube',
                        url:
                            `https://www.youtube.com/results?search_query=${encodeURIComponent(skill + ' tutorial')}`,
                        type: 'video'
                    }]
            };
        }
    );


    /* Format checks */

    const formatIssues = [];

    if (raw.length < 250) {
        formatIssues.push(
            'Resume text is very short; add sufficient detail about education, skills, projects, and experience.'
        );
    }

    if (foundSections.length < 3) {
        formatIssues.push(
            'Use clear standard headings such as Education, Skills, Projects, and Experience.'
        );
    }

    if (!/\S+@\S+\.\S+/.test(raw)) {
        formatIssues.push(
            'No email address was detected in the extracted resume text.'
        );
    }

    if (!/(https?:\/\/|www\.)/i.test(raw)) {
        formatIssues.push(
            'No clickable professional profile or portfolio URL was detected.'
        );
    }


    /* Strengths */

    const strengths = [];

    if (matchedKeywords.length) {
        strengths.push(
            `Relevant skills detected: ${matchedKeywords.slice(0, 6).join(', ')}.`
        );
    }

    if (/project/i.test(raw)) {
        strengths.push('The resume includes project-related content.');
    }

    if (/internship|experience|employment/i.test(raw)) {
        strengths.push(
            'The resume includes experience or internship-related content.'
        );
    }

    if (/github|portfolio|linkedin/i.test(raw)) {
        strengths.push(
            'A professional profile or portfolio reference is included.'
        );
    }

    if (!strengths.length) {
        strengths.push(
            'Resume text was extracted and checked against the selected job role.'
        );
    }

    const emailMatch = raw.match(
        /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i
    );

    return {
        candidateName: findCandidateName(raw, fileName),
        candidateEmail: emailMatch ? emailMatch[0] : '',

        score,
        verdict,

        summary:
            `This resume has a ${verdict.toLowerCase()} based on local keyword matching for ${jobRole}. It contains ${matchedKeywords.length} matching terms out of ${keywords.length} role-related terms checked. This is a heuristic estimate, not a decision made by an employer or an AI model.`,

        matchedKeywords,
        missingKeywords,
        partialKeywords,

        suggestions: suggestions.slice(0, 6),
        skillGaps,
        formatIssues,
        strengths
    };
}


/* ============================================================
   18. STUDENT: ANALYZE RESUME
   ============================================================ */

async function analyzeResume() {
    const textInput = document.getElementById('resumeTextInput');

    let resumeText = textInput?.value.trim() || '';

    if (STATE.resumeFile) {
        try {
            showLoading('Extracting text from your file…');

            resumeText = await parseFile(STATE.resumeFile);
        } catch (error) {
            hideLoading();

            showToast(
                'Failed to parse file: ' + error.message,
                'error'
            );

            return;
        }
    }

    if (!resumeText) {
        showToast(
            'Please upload a resume file or paste resume text.',
            'error'
        );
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
        showLoading('Analyzing resume locally…');

        await new Promise(resolve => setTimeout(resolve, 100));

        const result = analyzeResumeLocally(
            resumeText,
            jobRole,
            jobDesc,
            STATE.resumeFile?.name || ''
        );

        STATE.lastScore = result.score;
        STATE.lastAnalysis = result;

        displayResults(result);

        hideLoading();

        showToast(
            'Local resume analysis complete!',
            'success'
        );

    } catch (error) {
        hideLoading();

        showToast(
            'Resume analysis failed: ' + error.message,
            'error'
        );

        console.error(error);
    }
}


/* ============================================================
   19. DISPLAY RESULTS
   ============================================================ */

function displayResults(result) {
    const section = document.getElementById('resultsSection');

    if (!section) return;

    section.style.display = 'block';

    section.scrollIntoView({
        behavior: 'smooth',
        block: 'start'
    });

    animateScore(result.score || 0);

    const verdict = document.getElementById('scoreVerdict');

    if (verdict) {
        verdict.textContent = result.verdict || 'Analysis Complete';
        verdict.className = 'score-verdict';

        const score = result.score || 0;

        if (score >= 80) {
            verdict.classList.add('score-excellent');
        } else if (score >= 60) {
            verdict.classList.add('score-good');
        } else if (score >= 40) {
            verdict.classList.add('score-average');
        } else {
            verdict.classList.add('score-poor');
        }
    }

    renderKeywords(
        'matchedKeywords',
        result.matchedKeywords || [],
        'keyword-match'
    );

    renderKeywords(
        'missingKeywords',
        result.missingKeywords || [],
        'keyword-miss'
    );

    renderKeywords(
        'partialKeywords',
        result.partialKeywords || [],
        'keyword-partial'
    );

    renderSuggestions(result.suggestions || []);
    renderLearning(result.skillGaps || []);
}


/* ============================================================
   20. SCORE ANIMATION
   ============================================================ */

function animateScore(target) {
    const circle = document.getElementById('scoreFill');
    const numberEl = document.getElementById('scoreNumber');

    if (!circle || !numberEl) return;

    target = Math.max(0, Math.min(100, Number(target) || 0));

    const circumference = 2 * Math.PI * 80;
    const offset = circumference - (target / 100) * circumference;

    setTimeout(() => {
        circle.style.strokeDashoffset = offset;
    }, 100);

    const duration = 1200;
    const startTime = performance.now();

    function step(now) {
        const elapsed = now - startTime;
        const progress = Math.min(elapsed / duration, 1);

        const eased = 1 - Math.pow(1 - progress, 3);

        numberEl.textContent = Math.round(eased * target);

        if (progress < 1) {
            requestAnimationFrame(step);
        }
    }

    requestAnimationFrame(step);
}


/* ============================================================
   21. RENDER KEYWORDS
   ============================================================ */

function renderKeywords(containerId, keywords, className) {
    const container = document.getElementById(containerId);

    if (!container) return;

    if (!keywords.length) {
        container.innerHTML = `
            <span style="color:var(--text-muted);font-size:0.85rem;">
                None detected
            </span>
        `;
        return;
    }

    container.innerHTML = keywords.map(keyword => `
        <span class="keyword-tag ${className}">
            ${escapeHtml(keyword)}
        </span>
    `).join('');
}


/* ============================================================
   22. RENDER SUGGESTIONS
   ============================================================ */

function renderSuggestions(suggestions) {
    const list = document.getElementById('suggestionsList');

    if (!list) return;

    if (!suggestions.length) {
        list.innerHTML = `
            <p style="color:var(--text-muted);">
                No suggestions available.
            </p>
        `;
        return;
    }

    const priorityIcons = {
        high: '🔴',
        medium: '🟡',
        low: '🟢'
    };

    list.innerHTML = suggestions.map(s => `
        <div class="suggestion-card">
            <div class="suggestion-header">
                <span class="suggestion-icon">
                    ${priorityIcons[s.priority] || '💡'}
                </span>

                <span class="suggestion-title">
                    ${escapeHtml(s.title)}
                </span>
            </div>

            <p class="suggestion-text">
                ${escapeHtml(s.description)}
            </p>
        </div>
    `).join('');
}


/* ============================================================
   23. RENDER LEARNING RESOURCES
   ============================================================ */

function renderLearning(skillGaps) {
    const list = document.getElementById('learningList');

    if (!list) return;

    if (!skillGaps.length) {
        list.innerHTML = `
            <p style="color:var(--text-muted);">
                No skill gaps identified.
            </p>
        `;
        return;
    }

    const platformIcons = {
        Coursera: '🎓',
        YouTube: '🎬',
        Udemy: '📘',
        freeCodeCamp: '💻',
        'LinkedIn Learning': '💼',
        default: '🔗'
    };

    const platformClasses = {
        Coursera: 'platform-coursera',
        YouTube: 'platform-youtube',
        Udemy: 'platform-udemy',
        freeCodeCamp: 'platform-freecode',
        'LinkedIn Learning': 'platform-coursera',
        default: 'platform-coursera'
    };

    let html = '';

    skillGaps.forEach(gap => {
        html += `
            <div style="margin-bottom:18px;">
                <p style="
                    font-weight:600;
                    margin-bottom:8px;
                    font-size:0.95rem;
                ">
                    ${
                        gap.importance === 'critical' ? '🔴' :
                        gap.importance === 'important' ? '🟡' : '🟢'
                    }

                    ${escapeHtml(gap.skill)}

                    <span style="
                        font-size:0.75rem;
                        color:var(--text-muted);
                        font-weight:400;
                        margin-left:6px;
                    ">
                        ${escapeHtml(gap.importance)}
                    </span>
                </p>
        `;

        (gap.resources || []).forEach(resource => {
            const icon =
                platformIcons[resource.platform] ||
                platformIcons.default;

            const pClass =
                platformClasses[resource.platform] ||
                platformClasses.default;

            html += `
                <a
                    class="learning-card"
                    href="${escapeHtml(resource.url)}"
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    <div class="learning-platform ${pClass}">
                        ${icon}
                    </div>

                    <div class="learning-info">
                        <div class="learning-title">
                            ${escapeHtml(resource.title)}
                        </div>

                        <div class="learning-meta">
                            ${escapeHtml(resource.platform)}
                            •
                            ${escapeHtml(resource.type || 'Resource')}
                        </div>
                    </div>

                    <span class="learning-arrow">→</span>
                </a>
            `;
        });

        html += '</div>';
    });

    list.innerHTML = html;
}


/* ============================================================
   24. STUDENT: SUBMIT APPLICATION TO HR
   ============================================================ */

function submitToHR() {
    const name =
        document.getElementById('applicantName')?.value.trim() || '';

    const email =
        document.getElementById('applicantEmail')?.value.trim() || '';

    if (!name) {
        showToast('Please enter your name.', 'error');
        return;
    }

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        showToast('Please enter a valid email address.', 'error');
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

    if (!saveApplicants()) return;

    showToast(
        'Application submitted successfully to HR!',
        'success'
    );

    const nameInput = document.getElementById('applicantName');
    const emailInput = document.getElementById('applicantEmail');

    if (nameInput) nameInput.value = '';
    if (emailInput) emailInput.value = '';
}


/* ============================================================
   25. HR: JOB POSTING
   ============================================================ */

function postJob() {
    const title =
        document.getElementById('hrJobTitle')?.value.trim() || '';

    const department =
        document.getElementById('hrDepartment')?.value.trim() || '';

    const experience =
        document.getElementById('hrExperience')?.value.trim() || '';

    const location =
        document.getElementById('hrLocation')?.value.trim() || '';

    const description =
        document.getElementById('hrJobDesc')?.value.trim() || '';

    const mustSkills =
        document.getElementById('hrMustSkills')?.value.trim() || '';

    const niceSkills =
        document.getElementById('hrNiceSkills')?.value.trim() || '';

    if (!title || !description) {
        showToast(
            'Job title and description are required.',
            'error'
        );
        return;
    }

    const job = {
        id: generateId(),
        title,
        department,
        experience,
        location,
        description,

        mustSkills: mustSkills
            .split(',')
            .map(skill => skill.trim())
            .filter(Boolean),

        niceSkills: niceSkills
            .split(',')
            .map(skill => skill.trim())
            .filter(Boolean),

        postedAt: new Date().toISOString()
    };

    STATE.jobs.push(job);

    if (!saveJobs()) return;

    showToast(
        `Job "${title}" posted successfully!`,
        'success'
    );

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


/* ============================================================
   26. RENDER POSTED JOBS
   ============================================================ */

function renderPostedJobs() {
    const list = document.getElementById('postedJobsList');

    if (!list) return;

    if (STATE.jobs.length === 0) {
        list.innerHTML = `
            <div class="empty-state">
                <div class="empty-state-icon">📋</div>

                <p class="empty-state-title">
                    No jobs posted yet
                </p>

                <p class="empty-state-text">
                    Create your first job posting above.
                </p>
            </div>
        `;
        return;
    }

    list.innerHTML = STATE.jobs.map(job => {
        const mustSkills = Array.isArray(job.mustSkills)
            ? job.mustSkills
            : [];

        const niceSkills = Array.isArray(job.niceSkills)
            ? job.niceSkills
            : [];

        return `
            <div class="card" style="margin-bottom:12px;">
                <div style="
                    display:flex;
                    justify-content:space-between;
                    align-items:start;
                    flex-wrap:wrap;
                    gap:8px;
                ">
                    <div>
                        <h4 style="
                            font-size:1.1rem;
                            font-weight:700;
                        ">
                            ${escapeHtml(job.title || 'Untitled Job')}
                        </h4>

                        <p style="
                            font-size:0.85rem;
                            color:var(--text-muted);
                            margin-top:4px;
                        ">
                            ${job.department ? escapeHtml(job.department) + ' • ' : ''}
                            ${job.location ? escapeHtml(job.location) + ' • ' : ''}
                            ${job.experience ? escapeHtml(job.experience) : ''}
                        </p>
                    </div>

                    <button
                        class="btn btn-sm btn-secondary"
                        onclick="deleteJob('${escapeHtml(job.id)}')"
                    >
                        🗑️ Remove
                    </button>
                </div>

                ${mustSkills.length ? `
                    <div style="margin-top:10px;">
                        <span style="
                            font-size:0.75rem;
                            color:var(--text-muted);
                            text-transform:uppercase;
                            letter-spacing:0.06em;
                        ">
                            Must-Have:
                        </span>

                        <div class="keyword-tags" style="margin-top:4px;">
                            ${mustSkills.map(skill => `
                                <span class="keyword-tag keyword-match">
                                    ${escapeHtml(skill)}
                                </span>
                            `).join('')}
                        </div>
                    </div>
                ` : ''}

                ${niceSkills.length ? `
                    <div style="margin-top:8px;">
                        <span style="
                            font-size:0.75rem;
                            color:var(--text-muted);
                            text-transform:uppercase;
                            letter-spacing:0.06em;
                        ">
                            Nice-to-Have:
                        </span>

                        <div class="keyword-tags" style="margin-top:4px;">
                            ${niceSkills.map(skill => `
                                <span class="keyword-tag keyword-partial">
                                    ${escapeHtml(skill)}
                                </span>
                            `).join('')}
                        </div>
                    </div>
                ` : ''}
            </div>
        `;
    }).join('');
}

function deleteJob(id) {
    STATE.jobs = STATE.jobs.filter(job => job.id !== id);

    if (!saveJobs()) return;

    renderPostedJobs();
    updateBulkJobSelect();

    showToast('Job removed.', 'info');
}


/* ============================================================
   27. HR: DASHBOARD
   ============================================================ */

function refreshHrDashboard() {
    updateHrStats();
    renderApplicants();
    renderPipeline();
    updateBulkJobSelect();
    renderPostedJobs();
}


/* ============================================================
   28. HR: STATISTICS
   ============================================================ */

function updateHrStats() {
    const applicants = STATE.applicants;

    const total = document.getElementById('statTotalApplicants');
    const shortlisted = document.getElementById('statShortlisted');
    const reviewed = document.getElementById('statReviewed');
    const average = document.getElementById('statAvgScore');

    if (total) total.textContent = applicants.length;

    if (shortlisted) {
        shortlisted.textContent =
            applicants.filter(a => a.status === 'shortlisted').length;
    }

    if (reviewed) {
        reviewed.textContent =
            applicants.filter(a => a.status === 'reviewed').length;
    }

    const avg = applicants.length
        ? Math.round(
            applicants.reduce(
                (sum, a) => sum + (Number(a.score) || 0),
                0
            ) / applicants.length
        )
        : 0;

    if (average) average.textContent = avg;
}


/* ============================================================
   29. HR: RENDER APPLICANTS
   ============================================================ */

function renderApplicants() {
    const search = (
        document.getElementById('applicantSearch')?.value || ''
    ).toLowerCase();

    const statusFilter =
        document.getElementById('statusFilter')?.value || 'all';

    const sortFilter =
        document.getElementById('sortFilter')?.value || 'score-desc';

    let filtered = [...STATE.applicants];

    if (search) {
        filtered = filtered.filter(a =>
            (a.name || '').toLowerCase().includes(search) ||
            (a.email || '').toLowerCase().includes(search) ||
            (a.jobRole || '').toLowerCase().includes(search)
        );
    }

    if (statusFilter !== 'all') {
        filtered = filtered.filter(
            a => a.status === statusFilter
        );
    }

    switch (sortFilter) {
        case 'score-desc':
            filtered.sort((a, b) =>
                (Number(b.score) || 0) - (Number(a.score) || 0)
            );
            break;

        case 'score-asc':
            filtered.sort((a, b) =>
                (Number(a.score) || 0) - (Number(b.score) || 0)
            );
            break;

        case 'name-asc':
            filtered.sort((a, b) =>
                (a.name || '').localeCompare(b.name || '')
            );
            break;

        case 'date-desc':
            filtered.sort((a, b) =>
                new Date(b.submittedAt || 0) -
                new Date(a.submittedAt || 0)
            );
            break;
    }

    const list = document.getElementById('applicantList');

    if (!list) return;

    if (!filtered.length) {
        list.innerHTML = '';
        list.appendChild(createEmptyState());
        return;
    }

    list.innerHTML = filtered.map((a, idx) => {
        const rankClass =
            idx === 0 ? 'rank-gold' :
            idx === 1 ? 'rank-silver' :
            idx === 2 ? 'rank-bronze' :
            'rank-normal';

        const score = Number(a.score) || 0;

        const scoreColor =
            score >= 80 ? 'var(--accent-green)' :
            score >= 60 ? 'var(--accent-cyan)' :
            score >= 40 ? 'var(--accent-amber)' :
            'var(--accent-red)';

        return `
            <div
                class="applicant-card"
                onclick="openApplicantModal('${escapeHtml(a.id)}')"
            >
                <div class="applicant-rank ${rankClass}">
                    #${idx + 1}
                </div>

                <div class="applicant-info">
                    <div class="applicant-name">
                        ${escapeHtml(a.name || 'Unknown Candidate')}
                    </div>

                    <div class="applicant-detail">
                        ${escapeHtml(a.email || 'No email')}
                        •
                        ${escapeHtml(a.jobRole || 'N/A')}
                    </div>
                </div>

                <div class="applicant-score-mini">
                    <div
                        class="score-val"
                        style="color:${scoreColor}"
                    >
                        ${score}
                    </div>

                    <div class="score-max">/ 100</div>
                </div>

                <div class="applicant-status">
                    <span class="status-badge status-${escapeHtml(a.status || 'new')}">
                        ${escapeHtml(a.status || 'new')}
                    </span>
                </div>
            </div>
        `;
    }).join('');
}


/* ============================================================
   30. EMPTY APPLICANT STATE
   ============================================================ */

function createEmptyState() {
    const div = document.createElement('div');

    div.className = 'empty-state';

    div.innerHTML = `
        <div class="empty-state-icon">📭</div>

        <p class="empty-state-title">
            No applicants found
        </p>

        <p class="empty-state-text">
            Adjust your filters or wait for applicants to submit.
        </p>
    `;

    return div;
}


/* ============================================================
   31. HR: APPLICANT DETAILS MODAL
   ============================================================ */

function openApplicantModal(id) {
    const applicant = STATE.applicants.find(
        a => String(a.id) === String(id)
    );

    if (!applicant) return;

    STATE.currentApplicantId = id;

    const name = document.getElementById('modalApplicantName');
    const score = document.getElementById('modalScore');
    const status = document.getElementById('modalStatus');
    const role = document.getElementById('modalRole');
    const resume = document.getElementById('modalResumeText');

    if (name) name.textContent = applicant.name || 'Unknown Candidate';
    if (score) score.textContent = Number(applicant.score) || 0;

    if (status) {
        status.textContent = (applicant.status || 'new').toUpperCase();
    }

    if (role) role.textContent = applicant.jobRole || 'N/A';

    if (resume) {
        resume.textContent =
            applicant.resumeText || 'No resume text available.';
    }

    const keywordsContainer =
        document.getElementById('modalKeywords');

    if (keywordsContainer) {
        const analysis = applicant.analysis || {};

        let html = '';

        (analysis.matchedKeywords || []).forEach(keyword => {
            html += `
                <span class="keyword-tag keyword-match">
                    ${escapeHtml(keyword)}
                </span>
            `;
        });

        (analysis.missingKeywords || []).forEach(keyword => {
            html += `
                <span class="keyword-tag keyword-miss">
                    ${escapeHtml(keyword)}
                </span>
            `;
        });

        keywordsContainer.innerHTML = html ||
            '<span style="color:var(--text-muted)">N/A</span>';
    }

    const modal = document.getElementById('applicantModal');

    if (modal) modal.classList.add('active');
}

function closeModal() {
    const modal = document.getElementById('applicantModal');

    if (modal) {
        modal.classList.remove('active');
    }

    STATE.currentApplicantId = null;
}

function setupModalEvents() {
    const modal = document.getElementById('applicantModal');

    if (!modal) return;

    modal.addEventListener('click', e => {
        if (e.target.id === 'applicantModal') {
            closeModal();
        }
    });
}


/* ============================================================
   32. HR: UPDATE APPLICANT STATUS
   ============================================================ */

function updateApplicantStatus(status) {
    const allowedStatuses = [
        'new',
        'reviewed',
        'shortlisted',
        'rejected'
    ];

    if (!allowedStatuses.includes(status)) {
        showToast('Invalid applicant status.', 'error');
        return;
    }

    if (!STATE.currentApplicantId) return;

    const applicant = STATE.applicants.find(
        a => String(a.id) === String(STATE.currentApplicantId)
    );

    if (!applicant) return;

    applicant.status = status;

    if (!saveApplicants()) return;

    const modalStatus = document.getElementById('modalStatus');

    if (modalStatus) {
        modalStatus.textContent = status.toUpperCase();
    }

    showToast(
        `Applicant marked as ${status}.`,
        'success'
    );

    refreshHrDashboard();
}


/* ============================================================
   33. HR: APPLICANT PIPELINE
   ============================================================ */

function renderPipeline() {
    const statuses = [
        'new',
        'reviewed',
        'shortlisted',
        'rejected'
    ];

    statuses.forEach(status => {
        const items = STATE.applicants
            .filter(a => (a.status || 'new') === status)
            .sort((a, b) =>
                (Number(b.score) || 0) - (Number(a.score) || 0)
            );

        const countElement = document.getElementById(
            `pipe${capitalize(status)}`
        );

        const container = document.getElementById(
            `pipe${capitalize(status)}Items`
        );

        if (countElement) {
            countElement.textContent = items.length;
        }

        if (!container) return;

        container.innerHTML = items.map(a => `
            <div
                class="pipeline-card"
                onclick="openApplicantModal('${escapeHtml(a.id)}')"
            >
                <div class="pipeline-card-name">
                    ${escapeHtml(a.name || 'Unknown Candidate')}
                </div>

                <div class="pipeline-card-score">
                    Score: ${Number(a.score) || 0} / 100
                    •
                    ${escapeHtml(a.jobRole || 'N/A')}
                </div>
            </div>
        `).join('');
    });
}

function capitalize(str) {
    return str.charAt(0).toUpperCase() + str.slice(1);
}


/* ============================================================
   34. HR: TABS
   ============================================================ */

function switchHrTab(tabId) {
    document.querySelectorAll('.hr-tabs .tab-btn')
        .forEach(btn => {
            btn.classList.toggle(
                'active',
                btn.dataset.tab === tabId
            );
        });

    document.querySelectorAll('#hr-page .tab-content')
        .forEach(content => {
            content.classList.toggle(
                'active',
                content.id === tabId
            );
        });

    if (tabId === 'hr-dashboard') {
        refreshHrDashboard();
    }

    if (tabId === 'hr-pipeline') {
        renderPipeline();
    }

    if (tabId === 'hr-postjob') {
        renderPostedJobs();
    }

    if (tabId === 'hr-bulkscan') {
        updateBulkJobSelect();
    }
}


/* ============================================================
   35. HR: BULK JOB SELECT
   ============================================================ */

function updateBulkJobSelect() {
    const select = document.getElementById('bulkJobSelect');

    if (!select) return;

    const previousValue = select.value;

    select.innerHTML =
        '<option value="">— Select a posted job —</option>';

    STATE.jobs.forEach(job => {
        const option = document.createElement('option');

        option.value = job.id;
        option.textContent = job.title || 'Untitled Job';

        select.appendChild(option);
    });

    if (STATE.jobs.some(job => job.id === previousValue)) {
        select.value = previousValue;
    }
}


/* ============================================================
   36. HR: BULK UPLOAD
   ============================================================ */

function setupBulkUpload() {
    if (!bulkUploadZone || !bulkFileInput) return;

    bulkUploadZone.addEventListener('click', () => {
        bulkFileInput.click();
    });

    bulkUploadZone.addEventListener('dragover', e => {
        e.preventDefault();
        bulkUploadZone.classList.add('drag-over');
    });

    bulkUploadZone.addEventListener('dragleave', () => {
        bulkUploadZone.classList.remove('drag-over');
    });

    bulkUploadZone.addEventListener('drop', e => {
        e.preventDefault();

        bulkUploadZone.classList.remove('drag-over');

        handleBulkFiles(e.dataTransfer.files);
    });

    bulkFileInput.addEventListener('change', () => {
        handleBulkFiles(bulkFileInput.files);
    });
}

function handleBulkFiles(files) {
    const selectedFiles = Array.from(files || []);

    const validFiles = selectedFiles.filter(file => {
        if (!/\.(pdf|docx|txt)$/i.test(file.name)) {
            showToast(`${file.name}: Unsupported file type.`, 'error');
            return false;
        }

        if (file.size > 10 * 1024 * 1024) {
            showToast(`${file.name}: File exceeds 10 MB.`, 'error');
            return false;
        }

        return true;
    });

    if (validFiles.length > 20) {
        showToast('You can upload a maximum of 20 resumes.', 'error');

        STATE.bulkFiles = validFiles.slice(0, 20);
    } else {
        STATE.bulkFiles = validFiles;
    }

    const listEl = document.getElementById('bulkFileList');

    if (!listEl) return;

    listEl.innerHTML = STATE.bulkFiles.map(file => `
        <div class="file-preview">
            <span>📄</span>

            <span class="file-name">
                ${escapeHtml(file.name)}
            </span>

            <span class="file-size">
                ${formatFileSize(file.size)}
            </span>
        </div>
    `).join('');

    showToast(
        `${STATE.bulkFiles.length} valid file(s) ready for scanning.`,
        'success'
    );
}


/* ============================================================
   37. HR: LOCAL BULK RESUME SCANNING
   ============================================================ */

async function bulkScan() {
    if (STATE.bulkFiles.length === 0) {
        showToast(
            'Please upload at least one resume file.',
            'error'
        );
        return;
    }

    const jobId =
        document.getElementById('bulkJobSelect')?.value || '';

    const job = STATE.jobs.find(
        item => String(item.id) === String(jobId)
    );

    if (!job) {
        showToast('Please select a job posting first.', 'error');
        return;
    }

    showLoading('Scanning resumes locally…');

    let successCount = 0;
    let failedCount = 0;

    const totalFiles = STATE.bulkFiles.length;

    for (let index = 0; index < totalFiles; index++) {
        const file = STATE.bulkFiles[index];

        const loadingText = document.getElementById('loadingText');

        if (loadingText) {
            loadingText.textContent =
                `Analyzing ${file.name}… (${index + 1}/${totalFiles})`;
        }

        try {
            const text = await parseFile(file);

            const jobDescription = [
                job.description || '',
                ...(Array.isArray(job.mustSkills) ? job.mustSkills : []),
                ...(Array.isArray(job.niceSkills) ? job.niceSkills : [])
            ].join(' ');

            const result = analyzeResumeLocally(
                text,
                job.title,
                jobDescription,
                file.name
            );

            const applicant = {
                id: generateId(),

                name: result.candidateName ||
                    file.name.replace(/\.[^.]+$/, ''),

                email: result.candidateEmail || 'Not found',

                resumeText: text,

                score: result.score || 0,
                analysis: result,

                jobRole: job.title,

                status: 'new',

                submittedAt: new Date().toISOString()
            };

            STATE.applicants.push(applicant);

            successCount++;

        } catch (error) {
            failedCount++;

            console.error(
                `Failed to scan ${file.name}:`,
                error
            );
        }
    }

    saveApplicants();

    hideLoading();

    showToast(
        `Bulk scan complete! ${successCount} processed, ${failedCount} failed.`,
        successCount > 0 ? 'success' : 'error'
    );

    STATE.bulkFiles = [];

    const listEl = document.getElementById('bulkFileList');

    if (listEl) listEl.innerHTML = '';

    if (bulkFileInput) bulkFileInput.value = '';

    switchHrTab('hr-dashboard');
}


/* ============================================================
   38. UTILITIES
   ============================================================ */

function generateId() {
    return 'id_' +
        Date.now().toString(36) +
        '_' +
        Math.random().toString(36).slice(2, 8);
}

function escapeHtml(value) {
    if (value === null || value === undefined) return '';

    return String(value).replace(/[&<>"']/g, character => {
        const entities = {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        };

        return entities[character];
    });
}


/* ============================================================
   39. SAVE APPLICANTS
   ============================================================ */

function saveApplicants() {
    try {
        localStorage.setItem(
            'ats_applicants',
            JSON.stringify(STATE.applicants)
        );

        return true;
    } catch (error) {
        console.error('Could not save applicants:', error);

        showToast(
            'Could not save applicants. Browser storage may be full.',
            'error'
        );

        return false;
    }
}


/* ============================================================
   40. SAVE JOBS
   ============================================================ */

function saveJobs() {
    try {
        localStorage.setItem(
            'ats_jobs',
            JSON.stringify(STATE.jobs)
        );

        return true;
    } catch (error) {
        console.error('Could not save jobs:', error);

        showToast(
            'Could not save jobs. Browser storage may be full.',
            'error'
        );

        return false;
    }
}


/* ============================================================
   41. KEYBOARD SHORTCUTS
   ============================================================ */

document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
        closeModal();
    }
});


/* ============================================================
   END OF SMART ATS JAVASCRIPT
   ============================================================ */