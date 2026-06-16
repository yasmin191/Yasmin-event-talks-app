// Global App State
let allNotes = [];
let selectedNode = null;
let currentCategoryFilter = "ALL";
let searchQuery = "";
let lastFetchedTime = null;

// Emojis for Twitter/X shares
const categoryEmojis = {
    "Feature": "🚀 New #BigQuery Feature",
    "Issue": "⚠️ #BigQuery Issue",
    "Changed": "🔄 #BigQuery Change",
    "Deprecation": "🛑 #BigQuery Deprecation",
    "General": "📢 #BigQuery Update"
};

// DOM Elements
const timelineContainer = document.getElementById("timeline-container");
const refreshButton = document.getElementById("refresh-button");
const lastUpdatedText = document.getElementById("last-updated-text");
const searchInput = document.getElementById("search-input");
const clearSearchBtn = document.getElementById("clear-search-btn");
const categoryFilters = document.getElementById("category-filters");
const tweetEmptyState = document.getElementById("tweet-empty-state");
const tweetActiveState = document.getElementById("tweet-active-state");
const tweetTextarea = document.getElementById("tweet-textarea");
const charCountText = document.getElementById("char-count-text");
const charProgressBar = document.getElementById("char-progress-bar");
const copyTweetBtn = document.getElementById("copy-tweet-btn");
const copyBtnText = document.getElementById("copy-btn-text");
const shareTweetBtn = document.getElementById("share-tweet-btn");
const deselectCardBtn = document.getElementById("deselect-card-btn");
const toastNotification = document.getElementById("toast-notification");
const toastMessage = document.getElementById("toast-message");

// Initialize application
document.addEventListener("DOMContentLoaded", () => {
    fetchReleaseNotes();
    setupEventListeners();
});

// Setup Event Listeners
function setupEventListeners() {
    // Refresh button
    refreshButton.addEventListener("click", () => {
        fetchReleaseNotes(true);
    });

    // Search bar input
    searchInput.addEventListener("input", (e) => {
        searchQuery = e.target.value.toLowerCase();
        if (searchQuery.trim().length > 0) {
            clearSearchBtn.style.display = "flex";
        } else {
            clearSearchBtn.style.display = "none";
        }
        renderTimeline();
    });

    // Clear search button
    clearSearchBtn.addEventListener("click", () => {
        searchInput.value = "";
        searchQuery = "";
        clearSearchBtn.style.display = "none";
        renderTimeline();
    });

    // Category filter tags
    categoryFilters.addEventListener("click", (e) => {
        const target = e.target.closest(".filter-tag");
        if (!target) return;

        // Update active class
        document.querySelectorAll(".filter-tag").forEach(tag => tag.classList.remove("active"));
        target.classList.add("active");

        // Set filter
        currentCategoryFilter = target.getAttribute("data-category");
        renderTimeline();
    });

    // Character counter / progress ring for Tweet Editor
    tweetTextarea.addEventListener("input", () => {
        updateCharCount();
    });

    // Copy to clipboard
    copyTweetBtn.addEventListener("click", copyTweetToClipboard);

    // Share on Twitter Web Intent
    shareTweetBtn.addEventListener("click", shareOnTwitter);

    // Deselect card / clear tweet builder
    deselectCardBtn.addEventListener("click", clearSelection);
}

// Fetch Release Notes from API
async function fetchReleaseNotes(forceRefresh = false) {
    showLoading();
    clearSelection();
    
    let url = "/api/release-notes";
    if (forceRefresh) {
        url += "?refresh=true";
    }

    try {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        
        if (data.error) {
            throw new Error(data.error);
        }

        allNotes = data.notes;
        lastFetchedTime = new Date(data.last_fetched * 1000);
        updateLastFetchedText();

        if (data.warning) {
            showToast(data.warning, "error");
        } else if (forceRefresh) {
            showToast("Release notes refreshed successfully!", "success");
        }

        renderTimeline();
    } catch (error) {
        console.error("Fetch error:", error);
        showToast(`Error: ${error.message}. Please try again later.`, "error");
        renderErrorState(error.message);
    } finally {
        hideLoading();
    }
}

// Show/Hide Loading Spinner & Skeleton
function showLoading() {
    refreshButton.classList.add("loading");
    refreshButton.disabled = true;
    timelineContainer.innerHTML = `
        <div class="skeleton-loader">
            <div class="skeleton-date-block"></div>
            <div class="skeleton-card"></div>
            <div class="skeleton-card"></div>
            <div class="skeleton-date-block"></div>
            <div class="skeleton-card"></div>
        </div>
    `;
}

function hideLoading() {
    refreshButton.classList.remove("loading");
    refreshButton.disabled = false;
}

// Update "Last updated" meta display
function updateLastFetchedText() {
    if (!lastFetchedTime) return;
    
    const formatTime = () => {
        const hours = String(lastFetchedTime.getHours()).padStart(2, '0');
        const minutes = String(lastFetchedTime.getMinutes()).padStart(2, '0');
        const seconds = String(lastFetchedTime.getSeconds()).padStart(2, '0');
        return `${hours}:${minutes}:${seconds}`;
    };

    lastUpdatedText.textContent = `Feed checked at ${formatTime()}`;
}

// Error state display inside timeline
function renderErrorState(message) {
    timelineContainer.innerHTML = `
        <div class="no-results">
            <svg viewBox="0 0 24 24" width="48" height="48" fill="#ef4444" style="margin-bottom: 16px;">
                <path d="M13 14H11V9H13M13 18H11V16H13M1 21H23L12 2L1 21Z"/>
            </svg>
            <h3>Unable to load release notes</h3>
            <p>${message}</p>
            <button class="btn btn-secondary" style="margin-top: 16px;" onclick="fetchReleaseNotes(true)">Try Again</button>
        </div>
    `;
}

// Render Timeline based on Filters & Search
function renderTimeline() {
    if (allNotes.length === 0) {
        timelineContainer.innerHTML = `
            <div class="no-results">
                <h3>No release notes found</h3>
                <p>The feed might be empty or unavailable.</p>
            </div>
        `;
        return;
    }

    let html = "";
    let matchesCount = 0;

    allNotes.forEach(entry => {
        // Filter the sub-items for this specific entry
        const filteredItems = entry.items.filter(item => {
            // Category check
            const categoryMatch = currentCategoryFilter === "ALL" || item.category === currentCategoryFilter;
            
            // Search query check
            const queryMatch = searchQuery === "" || 
                               item.text.toLowerCase().includes(searchQuery) || 
                               item.category.toLowerCase().includes(searchQuery) ||
                               entry.date.toLowerCase().includes(searchQuery);
                               
            return categoryMatch && queryMatch;
        });

        // Only show the date block if it contains at least one matching update
        if (filteredItems.length > 0) {
            matchesCount += filteredItems.length;

            html += `
                <div class="timeline-group">
                    <div class="timeline-date-header">
                        <div class="timeline-dot"></div>
                        <h2 class="timeline-date">${entry.date}</h2>
                    </div>
                    <div class="timeline-cards">
            `;

            filteredItems.forEach(item => {
                const isSelected = selectedNode && selectedNode.id === item.id;
                const cardClass = `update-card cat-${item.category.toLowerCase()} ${isSelected ? 'selected' : ''}`;
                
                html += `
                    <div class="${cardClass}" 
                         data-id="${item.id}" 
                         data-date="${entry.date}"
                         data-link="${entry.link}"
                         data-category="${item.category}"
                         id="card-${item.id}">
                        <div class="card-header">
                            <span class="badge badge-${item.category.toLowerCase()}">${item.category}</span>
                            <span class="card-date-meta">${entry.date}</span>
                        </div>
                        <div class="card-content">
                            ${item.html}
                        </div>
                    </div>
                `;
            });

            html += `
                    </div>
                </div>
            `;
        }
    });

    if (matchesCount === 0) {
        timelineContainer.innerHTML = `
            <div class="no-results">
                <svg viewBox="0 0 24 24" width="48" height="48" fill="var(--text-muted)" style="margin-bottom: 16px; opacity: 0.5;">
                    <path d="M9.5,3A6.5,6.5 0 0,1 16,9.5C16,11.11 15.41,12.59 14.44,13.73L14.71,14H15.5L20.5,19L19,20.5L14,15.5V14.71L13.73,14.44C12.59,15.41 11.11,16 9.5,16A6.5,6.5 0 0,1 3,9.5A6.5,6.5 0 0,1 9.5,3M9.5,5C7,5 5,7 5,9.5C5,12 7,14 9.5,14C12,14 14,12 14,9.5C14,7 12,5 9.5,5Z"/>
                </svg>
                <h3>No matching updates found</h3>
                <p>Try refining your search keyword or switching the category filter.</p>
            </div>
        `;
        return;
    }

    timelineContainer.innerHTML = html;

    // Attach click handlers to the newly rendered cards
    document.querySelectorAll(".update-card").forEach(card => {
        card.addEventListener("click", () => {
            selectCard(card);
        });
    });
}

// Select a Release Card & Load Tweet Builder
function selectCard(cardElement) {
    const cardId = cardElement.getAttribute("data-id");
    const category = cardElement.getAttribute("data-category");
    const date = cardElement.getAttribute("data-date");
    const link = cardElement.getAttribute("data-link");
    
    // Find the original content item for text details
    let selectedItem = null;
    for (const entry of allNotes) {
        selectedItem = entry.items.find(item => item.id === cardId);
        if (selectedItem) break;
    }

    if (!selectedItem) return;

    // Toggle selection if already selected
    if (selectedNode && selectedNode.id === cardId) {
        clearSelection();
        return;
    }

    // Set active selection
    selectedNode = {
        id: cardId,
        category: category,
        date: date,
        link: link,
        text: selectedItem.text
    };

    // UI Class updates
    document.querySelectorAll(".update-card").forEach(c => c.classList.remove("selected"));
    cardElement.classList.add("selected");

    // Compose Tweet Draft
    const tweetText = composeDefaultTweetText(selectedNode);
    tweetTextarea.value = tweetText;

    // Toggle Panels
    tweetEmptyState.style.display = "none";
    tweetActiveState.style.display = "flex";

    // Update Counter
    updateCharCount();
    
    // Smooth scroll tweet customizer into view on mobile
    if (window.innerWidth <= 1024) {
        tweetActiveState.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}

// Clear currently selected card & show empty Tweet panel
function clearSelection() {
    selectedNode = null;
    document.querySelectorAll(".update-card").forEach(c => c.classList.remove("selected"));
    
    tweetActiveState.style.display = "none";
    tweetEmptyState.style.display = "flex";
}

// Compose standard post text template
function composeDefaultTweetText(node) {
    const emoji = categoryEmojis[node.category] || "📢 #BigQuery Update";
    const date = node.date;
    const link = node.link || "https://cloud.google.com/bigquery";
    
    // Extract base description text
    let description = node.text;
    
    // Structure template
    const prefix = `${emoji} (${date}):\n\n`;
    const suffix = `\n\nRead more: ${link}`;
    
    // Safe standard tweet length is 280 characters.
    // Calculate space left for description
    const maxDescLength = 280 - prefix.length - suffix.length;
    
    if (description.length > maxDescLength) {
        // Truncate description text cleanly at word boundaries if possible
        let truncated = description.substring(0, maxDescLength - 3);
        const lastSpace = truncated.lastIndexOf(" ");
        if (lastSpace > (maxDescLength * 0.8)) {
            truncated = truncated.substring(0, lastSpace);
        }
        description = truncated + "...";
    }
    
    return `${prefix}${description}${suffix}`;
}

// Update Character Count progress bar and styling
function updateCharCount() {
    const length = tweetTextarea.value.length;
    charCountText.textContent = `${length} / 280`;

    // SVG Progress ring computation
    // Circumference = 2 * PI * r = 2 * 3.14159 * 12 = 75.398
    const r = 12;
    const circumference = 2 * Math.PI * r;
    
    // Percentage cap at 1.0 (100%)
    const pct = Math.min(length / 280, 1.0);
    const offset = circumference * (1 - pct);
    
    charProgressBar.style.strokeDashoffset = offset;

    // Styling updates based on limits
    if (length > 280) {
        charProgressBar.style.stroke = "#ef4444"; // Danger red
        charCountText.className = "char-counter danger";
    } else if (length > 250) {
        charProgressBar.style.stroke = "#f59e0b"; // Warning amber
        charCountText.className = "char-counter warning";
    } else {
        charProgressBar.style.stroke = "#1d9bf0"; // Standard Twitter blue
        charCountText.className = "char-counter";
    }
}

// Copy Tweet text to Clipboard
async function copyTweetToClipboard() {
    const text = tweetTextarea.value;
    if (!text) return;

    try {
        await navigator.clipboard.writeText(text);
        
        // Show success visual feedback
        copyBtnText.textContent = "Copied!";
        copyTweetBtn.style.borderColor = "var(--feature-color)";
        copyTweetBtn.style.color = "var(--feature-color)";
        
        showToast("Post text copied to clipboard!", "success");

        // Reset state after delay
        setTimeout(() => {
            copyBtnText.textContent = "Copy Post";
            copyTweetBtn.style.borderColor = "";
            copyTweetBtn.style.color = "";
        }, 2000);
    } catch (err) {
        console.error("Clipboard copy failed:", err);
        showToast("Failed to copy text. Please select and copy manually.", "error");
    }
}

// Post Tweet via Web Intent in a new tab
function shareOnTwitter() {
    const text = tweetTextarea.value;
    if (!text) return;

    const intentUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
    window.open(intentUrl, "_blank", "noopener,noreferrer");
}

// Show Custom Toast Banner
function showToast(message, type = "success") {
    toastMessage.textContent = message;
    
    // Apply styling type
    toastNotification.className = "toast";
    if (type === "error") {
        toastNotification.classList.add("toast-error");
    } else {
        toastNotification.classList.add("toast-success");
    }
    
    // Trigger animation
    toastNotification.classList.add("show");
    
    // Auto-remove after 4 seconds
    setTimeout(() => {
        toastNotification.classList.remove("show");
    }, 4000);
}
