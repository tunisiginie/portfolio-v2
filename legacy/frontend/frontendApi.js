/**
 * Frontend API Integration for Portfolio Dashboard
 * 
 * This file provides functions to interact with the backend API.
 * Integrate these functions into your existing frontend code.
 */

const API_BASE_URL = 'http://localhost:3001/api';

// Token management
const getToken = () => localStorage.getItem('portfolio_token');
const setToken = (token) => localStorage.setItem('portfolio_token', token);
const removeToken = () => localStorage.removeItem('portfolio_token');

// Helper function for API calls
async function apiCall(endpoint, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token && { 'Authorization': `Bearer ${token}` }),
    ...options.headers
  };

  try {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || `HTTP error! status: ${response.status}`);
    }

    return data;
  } catch (error) {
    console.error('API call failed:', error);
    throw error;
  }
}

// ============================================
// AUTHENTICATION FUNCTIONS
// ============================================

/**
 * Sign up a new user
 * @param {string} email - User email
 * @param {string} password - User password
 * @returns {Promise<{token: string, user: object}>}
 */
async function signup(email, password) {
  try {
    const response = await apiCall('/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });

    setToken(response.token);
    return response;
  } catch (error) {
    throw new Error(error.message || 'Signup failed');
  }
}

/**
 * Log in an existing user
 * @param {string} email - User email
 * @param {string} password - User password
 * @returns {Promise<{token: string, user: object}>}
 */
async function login(email, password) {
  try {
    const response = await apiCall('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });

    setToken(response.token);
    
    // Load user's assets after login
    await loadAssets();
    
    return response;
  } catch (error) {
    throw new Error(error.message || 'Login failed');
  }
}

/**
 * Log out the current user
 */
function logout() {
  removeToken();
  // Clear assets array if it exists
  if (typeof portfolio !== 'undefined') {
    portfolio = {
      stocks: [],
      crypto: [],
      checking: [],
      savings: [],
      roth: [],
      'real-estate': [],
      vehicles: [],
      other: []
    };
  }
  // Update display
  if (typeof updateDisplay !== 'undefined') {
    updateDisplay();
  }
}

/**
 * Check if user is authenticated
 * @returns {boolean}
 */
function isAuthenticated() {
  return !!getToken();
}

// ============================================
// ASSET MANAGEMENT FUNCTIONS
// ============================================

/**
 * Transform backend asset format to frontend portfolio format
 */
function transformAssetToFrontend(asset) {
  return {
    id: asset.id,
    name: asset.name,
    value: asset.pricingMode === 'TICKER' 
      ? (asset.quantity * (asset.manualValue || 0)) 
      : (asset.manualValue || 0),
    type: asset.pricingMode === 'TICKER' ? 'ticker' : 'static',
    category: asset.category,
    dateAdded: asset.createdAt,
    ticker: asset.ticker || null,
    shares: asset.quantity || null,
    currentPrice: asset.pricingMode === 'TICKER' ? (asset.manualValue || 0) : null,
    mode: asset.pricingMode === 'TICKER' ? 'shares' : 'static'
  };
}

/**
 * Transform frontend asset format to backend format
 */
function transformAssetToBackend(asset, category) {
  const isTickerMode = asset.type === 'ticker' || asset.mode === 'shares';
  
  return {
    category: category || asset.category,
    name: asset.name,
    ticker: asset.ticker || null,
    quantity: isTickerMode ? (asset.shares || asset.quantity || null) : null,
    manualValue: isTickerMode ? (asset.currentPrice || null) : (asset.value || null),
    pricingMode: isTickerMode ? 'TICKER' : 'MANUAL',
    currency: 'USD'
  };
}

/**
 * Load assets from the server and update the UI
 * This should be called after login or on page load if user is authenticated
 */
async function loadAssets() {
  if (!isAuthenticated()) {
    console.warn('Cannot load assets: user not authenticated');
    return;
  }

  try {
    const serverAssets = await apiCall('/me/assets');
    
    // Transform server assets to match your frontend format
    if (typeof portfolio !== 'undefined') {
      // Reset portfolio
      portfolio = {
        stocks: [],
        crypto: [],
        checking: [],
        savings: [],
        roth: [],
        'real-estate': [],
        vehicles: [],
        other: []
      };
      
      // Group assets by category
      serverAssets.forEach(asset => {
        const frontendAsset = transformAssetToFrontend(asset);
        const category = asset.category;
        
        if (portfolio[category]) {
          portfolio[category].push(frontendAsset);
        }
      });
    } else {
      console.warn('Global portfolio object not found. Make sure it exists in your script.js');
    }

    // Update the display
    if (typeof updateDisplay !== 'undefined') {
      updateDisplay();
    }
  } catch (error) {
    console.error('Failed to load assets:', error);
    throw error;
  }
}

/**
 * Add a new asset
 * @param {object} assetData - Asset data in frontend format
 * @param {string} category - Asset category
 * @returns {Promise<object>} Created asset
 */
async function addAssetToBackend(assetData, category) {
  if (!isAuthenticated()) {
    throw new Error('User must be authenticated to add assets');
  }

  try {
    const backendAsset = transformAssetToBackend(assetData, category);
    const newAsset = await apiCall('/me/assets', {
      method: 'POST',
      body: JSON.stringify(backendAsset)
    });

    // Add to local portfolio
    if (typeof portfolio !== 'undefined' && portfolio[category]) {
      portfolio[category].push(transformAssetToFrontend(newAsset));
    }

    // Update display
    if (typeof updateDisplay !== 'undefined') {
      updateDisplay();
    }

    return newAsset;
  } catch (error) {
    console.error('Failed to add asset:', error);
    throw error;
  }
}

/**
 * Update an existing asset
 * @param {string} assetId - Asset ID
 * @param {object} updates - Fields to update
 * @returns {Promise<object>} Updated asset
 */
async function updateAssetInBackend(assetId, updates) {
  if (!isAuthenticated()) {
    throw new Error('User must be authenticated to update assets');
  }

  try {
    const updatedAsset = await apiCall(`/me/assets/${assetId}`, {
      method: 'PATCH',
      body: JSON.stringify(updates)
    });

    // Update local portfolio
    if (typeof portfolio !== 'undefined') {
      Object.keys(portfolio).forEach(category => {
        const index = portfolio[category].findIndex(a => a.id === assetId);
        if (index !== -1) {
          portfolio[category][index] = transformAssetToFrontend(updatedAsset);
        }
      });
    }

    // Update display
    if (typeof updateDisplay !== 'undefined') {
      updateDisplay();
    }

    return updatedAsset;
  } catch (error) {
    console.error('Failed to update asset:', error);
    throw error;
  }
}

/**
 * Delete an asset
 * @param {string} assetId - Asset ID
 */
async function deleteAssetFromBackend(assetId) {
  if (!isAuthenticated()) {
    throw new Error('User must be authenticated to delete assets');
  }

  try {
    await apiCall(`/me/assets/${assetId}`, {
      method: 'DELETE'
    });

    // Remove from local portfolio
    if (typeof portfolio !== 'undefined') {
      Object.keys(portfolio).forEach(category => {
        const index = portfolio[category].findIndex(a => a.id === assetId);
        if (index !== -1) {
          portfolio[category].splice(index, 1);
        }
      });
    }

    // Update display
    if (typeof updateDisplay !== 'undefined') {
      updateDisplay();
    }
  } catch (error) {
    console.error('Failed to delete asset:', error);
    throw error;
  }
}

/**
 * Sync portfolio - replace all assets with current local assets
 * This is the "Sync Portfolio" function
 */
async function syncPortfolio() {
  if (!isAuthenticated()) {
    throw new Error('User must be authenticated to sync portfolio');
  }

  if (typeof portfolio === 'undefined' || !portfolio) {
    throw new Error('Portfolio object not found');
  }

  try {
    // Transform local portfolio to flat array of backend assets
    const assetsToSync = [];
    
    Object.keys(portfolio).forEach(category => {
      portfolio[category].forEach(asset => {
        assetsToSync.push(transformAssetToBackend(asset, category));
      });
    });

    const syncedAssets = await apiCall('/me/assets/bulk-replace', {
      method: 'POST',
      body: JSON.stringify({ assets: assetsToSync })
    });

    // Update local portfolio with server response (includes IDs)
    portfolio = {
      stocks: [],
      crypto: [],
      checking: [],
      savings: [],
      roth: [],
      'real-estate': [],
      vehicles: [],
      other: []
    };
    
    syncedAssets.forEach(asset => {
      const frontendAsset = transformAssetToFrontend(asset);
      const category = asset.category;
      if (portfolio[category]) {
        portfolio[category].push(frontendAsset);
      }
    });

    // Update display
    if (typeof updateDisplay !== 'undefined') {
      updateDisplay();
    }

    return syncedAssets;
  } catch (error) {
    console.error('Failed to sync portfolio:', error);
    throw error;
  }
}

// ============================================
// INITIALIZATION
// ============================================

/**
 * Initialize: Load assets if user is authenticated
 * Call this on page load
 */
async function initPortfolio() {
  if (isAuthenticated()) {
    try {
      await loadAssets();
    } catch (error) {
      console.error('Failed to load assets on init:', error);
      // If token is invalid, clear it
      if (error.message.includes('token') || error.message.includes('401')) {
        removeToken();
      }
    }
  }
}

// Export functions for use in other scripts
if (typeof window !== 'undefined') {
  window.frontendApi = {
    signup,
    login,
    logout,
    isAuthenticated,
    loadAssets,
    addAssetToBackend,
    updateAssetInBackend,
    deleteAssetFromBackend,
    syncPortfolio,
    initPortfolio
  };
}


