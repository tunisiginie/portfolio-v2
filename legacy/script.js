/**
 * Oaklandish Portfolio Dashboard - Core Logic
 * Integration: Supabase (Auth & DB), Chart.js
 */

// --- CONFIGURATION ---
const SUPABASE_URL = ''; // User to fill
const SUPABASE_KEY = ''; // User to fill
let supabase = null;

if (SUPABASE_URL && SUPABASE_KEY) {
    supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
}

// --- STATE ---
let currentUser = null;
let portfolio = {
    stocks: [],
    crypto: [],
    checking: [],
    savings: [],
    roth: [],
    'real-estate': [],
    vehicles: [],
    other: []
};
let portfolioChart = null;
let activeCategory = 'stocks';
let chartType = 'line';

// --- INITIALIZATION ---
document.addEventListener('DOMContentLoaded', () => {
    initApp();
});

async function initApp() {
    checkAuthStatus();
    setupEventListeners();
    loadPortfolio();
    updateDisplay();
}

// --- AUTHENTICATION ---
function checkAuthStatus() {
    // If supabase is initialized, use it. Otherwise fallback to localStorage for demo.
    const session = localStorage.getItem('pf_session');
    if (session) {
        currentUser = JSON.parse(session);
        renderProfileView();
    }
}

async function handleAuth(event) {
    event.preventDefault();
    const email = document.getElementById('authEmail').value;
    const password = document.getElementById('authPassword').value;
    const isSignUp = document.getElementById('signupTab').classList.contains('auth-tab--active');

    showNotification(isSignUp ? 'Signing up...' : 'Signing in...', 'info');

    // MOCK AUTH for now (User will connect Supabase for real auth)
    setTimeout(() => {
        currentUser = { email };
        localStorage.setItem('pf_session', JSON.stringify(currentUser));
        renderProfileView();
        closeModal('profileModal');
        showNotification('Welcome back!', 'success');
        updateDisplay();
    }, 1000);
}

function logout() {
    currentUser = null;
    localStorage.removeItem('pf_session');
    renderProfileView();
    showNotification('Logged out successfully', 'success');
    updateDisplay();
}

// --- PORTFOLIO MANAGEMENT ---
function loadPortfolio() {
    const saved = localStorage.getItem('pf_portfolio');
    if (saved) {
        portfolio = JSON.parse(saved);
    }
}

function savePortfolio() {
    localStorage.setItem('pf_portfolio', JSON.stringify(portfolio));
    updateDisplay();
}

function addAsset(category, asset) {
    if (!portfolio[category]) portfolio[category] = [];
    portfolio[category].push({
        id: Date.now().toString(),
        ...asset,
        dateAdded: new Date().toISOString()
    });
    savePortfolio();
    showNotification(`Added ${asset.name} to ${category}`, 'success');
}

function removeAsset(category, id) {
    portfolio[category] = portfolio[category].filter(a => a.id !== id);
    savePortfolio();
    showNotification('Asset removed', 'warning');
}

// --- UI UPDATES ---
function updateDisplay() {
    const total = calculateTotal();
    document.getElementById('totalAmount').textContent = total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    
    renderAssetBreakdown();
    renderChart();
    updateProfileStats();
}

function calculateTotal() {
    let total = 0;
    Object.values(portfolio).forEach(assets => {
        assets.forEach(a => total += (parseFloat(a.value) || 0));
    });
    return total;
}

function renderAssetBreakdown() {
    const container = document.getElementById('assetBreakdown');
    container.innerHTML = '';
    
    const total = calculateTotal();

    Object.keys(portfolio).forEach(category => {
        const assets = portfolio[category];
        if (assets.length === 0) return;

        const catTotal = assets.reduce((sum, a) => sum + (parseFloat(a.value) || 0), 0);
        const percent = total > 0 ? ((catTotal / total) * 100).toFixed(1) : 0;

        const card = document.createElement('div');
        card.className = 'asset-card glass';
        card.innerHTML = `
            <div class="asset-card__icon">${getCategoryIcon(category)}</div>
            <div class="asset-card__info">
                <div class="asset-card__name">${capitalize(category)}</div>
                <div class="asset-card__count">${assets.length} assets</div>
            </div>
            <div class="asset-card__value">
                <span class="asset-card__amount">$${catTotal.toLocaleString()}</span>
                <span class="asset-card__percent">${percent}%</span>
            </div>
        `;
        card.onclick = () => openCategoryDetail(category);
        container.appendChild(card);
    });

    if (container.innerHTML === '') {
        container.innerHTML = '<div class="empty-state">No assets yet. Add one below!</div>';
    }
}

function renderChart() {
    const ctx = document.getElementById('portfolioChart').getContext('2d');
    
    if (portfolioChart) portfolioChart.destroy();

    const data = getChartData();

    portfolioChart = new Chart(ctx, {
        type: chartType,
        data: {
            labels: data.labels,
            datasets: [{
                data: data.values,
                backgroundColor: ['#6366f1', '#8b5cf6', '#10b981', '#f59e0b', '#ef4444', '#06b6d4', '#f472b6', '#a78bfa'],
                borderWidth: chartType === 'line' ? 3 : 0,
                borderColor: '#6366f1',
                tension: 0.4,
                fill: chartType === 'line' ? 'origin' : false
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: chartType === 'doughnut', position: 'bottom', labels: { color: '#94a3b8' } },
                tooltip: { backgroundColor: '#171721', titleColor: '#94a3b8', bodyColor: '#f8fafc' }
            },
            scales: chartType === 'line' ? {
                y: { display: false },
                x: { grid: { display: false }, ticks: { color: '#94a3b8' } }
            } : {}
        }
    });
}

function getChartData() {
    const labels = [];
    const values = [];
    
    Object.keys(portfolio).forEach(cat => {
        const total = portfolio[cat].reduce((sum, a) => sum + (parseFloat(a.value) || 0), 0);
        if (total > 0) {
            labels.push(capitalize(cat));
            values.push(total);
        }
    });

    if (labels.length === 0) return { labels: ['Empty'], values: [1] };
    return { labels, values };
}

// --- EVENT LISTENERS ---
function setupEventListeners() {
    // Modal controls
    document.getElementById('profileBtn').onclick = () => openModal('profileModal');
    document.getElementById('profileModalClose').onclick = () => closeModal('profileModal');
    document.getElementById('assetModalClose').onclick = () => closeModal('assetModal');
    document.getElementById('categoryModalClose').onclick = () => closeModal('categoryModal');
    document.getElementById('closeCategoryBtn').onclick = () => closeModal('categoryModal');

    // Quick Add buttons
    document.querySelectorAll('.quick-card').forEach(btn => {
        btn.onclick = () => openAddAssetModal(btn.dataset.category);
    });

    // Form Submissions
    document.getElementById('assetForm').onsubmit = handleAssetSubmit;
    document.getElementById('authFormElement').onsubmit = handleAuth;

    // Tab Switching
    document.getElementById('loginTab').onclick = () => switchAuthTab('login');
    document.getElementById('signupTab').onclick = () => switchAuthTab('signup');

    // Chart Type Switching
    document.getElementById('chartLineBtn').onclick = () => switchChart('line');
    document.getElementById('chartPieBtn').onclick = () => switchChart('doughnut');

    // Logout
    document.getElementById('logoutBtn').onclick = logout;
}

// --- HELPERS ---
function openModal(id) {
    document.getElementById(id).classList.add('active');
}

function closeModal(id) {
    document.getElementById(id).classList.remove('active');
}

function openAddAssetModal(category) {
    activeCategory = category;
    document.getElementById('modalTitle').textContent = `Add ${capitalize(category)}`;
    openModal('assetModal');
}

function handleAssetSubmit(e) {
    e.preventDefault();
    const name = document.getElementById('assetName').value;
    const value = document.getElementById('assetValue').value || document.getElementById('calculatedResult').textContent.replace('$', '').replace(',', '');
    
    addAsset(activeCategory, { name, value: parseFloat(value) });
    closeModal('assetModal');
    e.target.reset();
}

function openCategoryDetail(category) {
    const title = document.getElementById('categoryModalTitle');
    const list = document.getElementById('categoryAssetsList');
    title.textContent = `${capitalize(category)} Assets`;
    
    list.innerHTML = '';
    portfolio[category].forEach(asset => {
        const item = document.createElement('div');
        item.className = 'asset-card glass';
        item.style.marginBottom = '10px';
        item.innerHTML = `
            <div class="asset-card__info">
                <div class="asset-card__name">${asset.name}</div>
                <div class="asset-card__count">${new Date(asset.dateAdded).toLocaleDateString()}</div>
            </div>
            <div class="asset-card__value">
                <span class="asset-card__amount">$${parseFloat(asset.value).toLocaleString()}</span>
                <button class="btn btn--sm btn--danger" style="margin-top:5px" onclick="removeAsset('${category}', '${asset.id}'); openCategoryDetail('${category}')">Remove</button>
            </div>
        `;
        list.appendChild(item);
    });

    openModal('categoryModal');
}

function switchAuthTab(mode) {
    const loginTab = document.getElementById('loginTab');
    const signupTab = document.getElementById('signupTab');
    const confirmGroup = document.getElementById('confirmPasswordGroup');
    const submitBtn = document.getElementById('authSubmitBtn');

    if (mode === 'login') {
        loginTab.classList.add('auth-tab--active');
        signupTab.classList.remove('auth-tab--active');
        confirmGroup.style.display = 'none';
        submitBtn.textContent = 'Sign In';
    } else {
        signupTab.classList.add('auth-tab--active');
        loginTab.classList.remove('auth-tab--active');
        confirmGroup.style.display = 'block';
        submitBtn.textContent = 'Sign Up';
    }
}

function switchChart(type) {
    chartType = type;
    document.getElementById('chartLineBtn').classList.toggle('chip--active', type === 'line');
    document.getElementById('chartPieBtn').classList.toggle('chip--active', type === 'doughnut');
    renderChart();
}

function showNotification(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast stagger-in`;
    toast.innerHTML = `<span>${message}</span>`;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
}

function updateProfileStats() {
    if (currentUser) {
        document.getElementById('profileEmail').textContent = currentUser.email;
        document.getElementById('totalAssets').textContent = calculateTotalAssetsCount();
    }
}

function calculateTotalAssetsCount() {
    return Object.values(portfolio).reduce((sum, assets) => sum + assets.length, 0);
}

function renderProfileView() {
    const authForm = document.getElementById('authForm');
    const profileDashboard = document.getElementById('profileDashboard');
    if (currentUser) {
        authForm.style.display = 'none';
        profileDashboard.style.display = 'block';
    } else {
        authForm.style.display = 'block';
        profileDashboard.style.display = 'none';
    }
}

function capitalize(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

function getCategoryIcon(cat) {
    const icons = { stocks: '📈', crypto: '₿', checking: '💵', savings: '💰', roth: '🏦', 'real-estate': '🏠', vehicles: '🚗', other: '📦' };
    return icons[cat] || '📦';
}