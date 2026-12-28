// js/app.js - App state, event listeners, cookie theme, and live overdue timer
"use strict";

const state = { equipment: [], borrowers: [], loans: [], uiState: null };
let nextLoanRef = null;
let loanStatusFilter = "All";
let activeBorrowerId = null;
let editingBorrowerId = null;
let activeLoanRef = null;
let themeManager = null;
let overdueTimerId = null;
let lastCheckedDay = null;
let storageBlocked = false;

// --- Small Helpers ---
function persist() {
    if (storageBlocked) {
        // Delayed so a handler's success banner cannot cover this warning
        setTimeout(() => showBanner("Not saved: stored data could not be read. Click Reset Sample Data.", "error", 0), 0);
    } else if (!saveAppData(state.equipment, state.borrowers, state.loans)) {
        showBanner("Could not save changes to browser storage.", "error", 0);
    }
}

function refreshUI() {
    renderAll(state, loanStatusFilter);
}

function setDefaultLoanDates() {
    byId("loan-date").value = todayString();
    byId("loan-due").value = dateOffset(PARAMS.studentMaxLoanDays);
}

function closeOpenPanels() {
    activeBorrowerId = null;
    activeLoanRef = null;
    hidePaymentPanel();
    hideReturnPanel();
    if (editingBorrowerId !== null) {
        editingBorrowerId = null;
        resetBorrowerFormMode();
    }
}

// --- Timer API: Live Overdue Status Check ---
function checkOverdueLoans() {
    const today = todayString();
    const dayChanged = today !== lastCheckedDay;
    let changed = false;
    for (const loan of state.loans) {
        const before = loan.status;
        if (loan.refreshOverdueStatus(today) !== before) changed = true;
    }
    lastCheckedDay = today;
    updateLastChecked();
    if (changed) persist();
    if (changed || dayChanged) refreshUI();
}

// --- Event Handlers ---
function handleNavClick(e) {
    const btn = e.target.closest(".nav-btn");
    if (!btn) return;
    state.uiState.activeSection = btn.dataset.section;
    saveUIState(state.uiState);
    closeOpenPanels();
    renderActiveSection(state.uiState.activeSection);
}

class ThemeManager {
    constructor(cookieName, expiryDays = 30) {
        this.cookieName = cookieName;
        this.expiryDays = expiryDays;
        this.currentTheme = getCookie(cookieName) || "light";
    }

    apply() {
        renderTheme(this.currentTheme);
    }

    toggle() {
        this.currentTheme = this.currentTheme === "dark" ? "light" : "dark";
        setCookie(this.cookieName, this.currentTheme, this.expiryDays);
        this.apply();
    }
}

function handleResetData() {
    if (!confirm("Reset all data back to the sample dataset? Any changes you saved will be cleared.")) {
        return;
    }

    try { localStorage.clear(); } catch (err) { console.error(err); }

    const loaded = loadAppData();
    storageBlocked = Boolean(loaded.warning);
    state.equipment = loaded.equipment;
    state.borrowers = loaded.borrowers;
    state.loans = loaded.loans;
    state.uiState = loadUIState();

    loanStatusFilter = "All";
    state.uiState.loanStatus = "All";
    byId("loan-filter-status").value = "All";
    nextLoanRef = createLoanRefGenerator(getHighestLoanNumber(state.loans));

    closeOpenPanels();
    ["equipment-form", "borrower-form", "loan-form"].forEach((formId) => {
        const form = byId(formId);
        form.reset();
        clearAllErrors(form);
    });
    setDefaultLoanDates();
    persist();
    saveUIState(state.uiState);
    refreshUI();
    updateLastChecked();

    if (loaded.warning) {
        showBanner(loaded.warning, "warning", 0);
    } else {
        showBanner("Sample data has been restored.");
    }
}

function handleFilterChange() {
    state.uiState.search = byId("eq-search").value;
    state.uiState.category = byId("eq-filter-category").value;
    state.uiState.status = byId("eq-filter-status").value;
    saveUIState(state.uiState);
    renderEquipmentTable(state.equipment, state.uiState);
}

function handleClearFilters() {
    state.uiState.search = "";
    state.uiState.category = "All";
    state.uiState.status = "All";
    saveUIState(state.uiState);
    syncFilterInputs(state.uiState);
    renderEquipmentTable(state.equipment, state.uiState);
}

function handleEquipmentSort(e) {
    const btn = e.target.closest("button[data-sort]");
    if (!btn) return;

    const key = btn.dataset.sort;
    if (state.uiState.sortKey === key) {
        state.uiState.sortDir = state.uiState.sortDir === "asc" ? "desc" : "asc";
    } else {
        state.uiState.sortKey = key;
        state.uiState.sortDir = "asc";
    }

    saveUIState(state.uiState);
    renderEquipmentTable(state.equipment, state.uiState);
}

function handleEquipmentSubmit(e) {
    e.preventDefault();
    const form = e.target;
    clearAllErrors(form);

    const data = {
        category: byId("eq-category").value,
        assetTag: byId("eq-tag").value,
        name: byId("eq-name").value,
        replacementValue: byId("eq-value").value
    };

    const errors = validateEquipmentForm(data, state.equipment);
    if (Object.keys(errors).length > 0) {
        showErrors(errors);
        return;
    }

    try {
        const item = rehydrateEquipment({
            category: data.category,
            assetTag: data.assetTag.trim(),
            name: data.name.trim(),
            replacementValue: Number(data.replacementValue)
        });
        state.equipment.push(item);
        persist();
        form.reset();
        refreshUI();
        showBanner(`Added ${item.assetTag} (${item.name}).`);
    } catch (err) {
        showBanner(err.message, "error");
    }
}

function handleEquipmentAction(e) {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;

    const item = state.equipment.find((i) => i.assetTag === btn.dataset.id);
    if (!item) return;

    try {
        if (btn.dataset.action === "service") {
            item.markServiced();
            showBanner(`${item.assetTag} marked as serviced and is now Available.`);
        } else if (btn.dataset.action === "retire") {
            if (!confirm(`Retire ${item.assetTag}? It will no longer be available for loan.`)) return;
            item.retire();
            showBanner(`${item.assetTag} has been retired.`);
        }
        persist();
        refreshUI();
    } catch (err) {
        showBanner(err.message, "error");
    }
}

function handleBorrowerSubmit(e) {
    e.preventDefault();
    const form = e.target;
    clearAllErrors(form);

    const existing = editingBorrowerId
        ? state.borrowers.find((b) => b.borrowerId === editingBorrowerId)
        : null;
    const emailField = byId("borrower-email");
    const selectedType = form.querySelector("input[name='borrowerType']:checked");
    const data = {
        borrowerType: existing ? existing.borrowerType : (selectedType ? selectedType.value : ""),
        borrowerId: existing ? existing.borrowerId : byId("borrower-id").value,
        fullName: byId("borrower-name").value,
        email: emailField.value,
        mobile: byId("borrower-mobile").value
    };

    const errors = validateBorrowerForm(data, emailField, state.borrowers, editingBorrowerId);
    if (Object.keys(errors).length > 0) {
        showErrors(errors);
        return;
    }

    if (existing) {
        existing.fullName = data.fullName.trim();
        existing.email = data.email.trim();
        existing.mobile = data.mobile.trim();
        persist();
        closeOpenPanels();
        refreshUI();
        showBanner(`Updated ${existing.fullName} (${existing.borrowerId}).`);
        return;
    }

    const borrower = new Borrower(
        data.borrowerId.trim(),
        data.fullName.trim(),
        data.borrowerType,
        data.email.trim(),
        data.mobile.trim()
    );
    state.borrowers.push(borrower);
    persist();
    form.reset();
    refreshUI();
    showBanner(`Registered ${borrower.fullName} (${borrower.borrowerId}).`);
}

function handleBorrowerAction(e) {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const borrower = state.borrowers.find((b) => b.borrowerId === btn.dataset.id);
    if (!borrower) return;

    const action = btn.dataset.action;

    if (action === "pay") {
        closeOpenPanels();
        activeBorrowerId = borrower.borrowerId;
        renderPaymentPanel(borrower);
        return;
    }

    if (action === "edit") {
        closeOpenPanels();
        editingBorrowerId = borrower.borrowerId;
        renderBorrowerFormEdit(borrower);
        return;
    }

    if (action === "delete") {
        const activeLoans = state.loans.filter(
            (l) => l.borrowerId === borrower.borrowerId && l.status !== CONFIG.loanStatuses.RETURNED
        );
        if (activeLoans.length > 0) {
            showBanner(
                `Cannot delete ${borrower.fullName}: has ${activeLoans.length} active or overdue loan(s).`,
                "error"
            );
            return;
        }

        const balanceNote = borrower.unpaidBalance > 0
            ? ` Note: they have an unpaid balance of ${money(borrower.unpaidBalance)} ${CONFIG.currency}.`
            : "";
        if (!confirm(`Delete ${borrower.fullName} (${borrower.borrowerId})?${balanceNote}`)) return;

        state.borrowers = state.borrowers.filter((b) => b.borrowerId !== borrower.borrowerId);
        if (activeBorrowerId === borrower.borrowerId || editingBorrowerId === borrower.borrowerId) {
            closeOpenPanels();
        }
        persist();
        refreshUI();
        showBanner(`Deleted ${borrower.fullName} (${borrower.borrowerId}).`);
    }
}

function handlePaymentSubmit(e) {
    e.preventDefault();
    clearAllErrors(e.target);

    const borrower = state.borrowers.find((b) => b.borrowerId === activeBorrowerId);
    if (!borrower) return;

    const rawAmount = byId("payment-amount").value;
    const errorMsg = validatePaymentAmount(rawAmount, borrower.unpaidBalance);
    if (errorMsg) {
        showErrors({ "payment-amount": errorMsg });
        return;
    }

    try {
        borrower.recordPayment(Number(rawAmount));
        persist();
        closeOpenPanels();
        refreshUI();
        showBanner(`Payment saved. New balance for ${borrower.fullName}: ${money(borrower.unpaidBalance)} ${CONFIG.currency}.`);
    } catch (err) {
        showBanner(err.message, "error");
    }
}

function handleLoanSubmit(e) {
    e.preventDefault();
    const form = e.target;
    clearAllErrors(form);

    const data = {
        borrowerId: byId("loan-borrower").value,
        assetTag: byId("loan-equipment").value,
        loanDate: byId("loan-date").value,
        dueDate: byId("loan-due").value
    };

    const errors = validateLoanForm(data, state.borrowers, state.equipment, state.loans);
    if (Object.keys(errors).length > 0) {
        showErrors(errors);
        return;
    }

    const borrower = state.borrowers.find((b) => b.borrowerId === data.borrowerId);
    const item = state.equipment.find((i) => i.assetTag === data.assetTag);

    try {
        item.markOnLoan();
        const deposit = item.getDepositAmount();
        const loan = new Loan(nextLoanRef(), item.assetTag, borrower.borrowerId, data.loanDate, data.dueDate, deposit);
        loan.refreshOverdueStatus();
        state.loans.unshift(loan);
        persist();
        form.reset();
        setDefaultLoanDates();
        refreshUI();
        showBanner(`Issued ${loan.loanRef} to ${borrower.fullName}. Deposit held: ${money(deposit)} ${CONFIG.currency}.`);
    } catch (err) {
        showBanner(err.message, "error");
    }
}

function handleLoanAction(e) {
    const btn = e.target.closest("button[data-action='return']");
    if (!btn) return;
    const loan = state.loans.find((l) => l.loanRef === btn.dataset.id);
    if (!loan) return;
    const item = state.equipment.find((i) => i.assetTag === loan.assetTag);
    const borrower = state.borrowers.find((b) => b.borrowerId === loan.borrowerId);
    if (!item || !borrower) return;

    activeLoanRef = loan.loanRef;
    renderReturnPanel(loan, item, borrower);
}

function handleLoanSelectionChange() {
    renderLoanPreview(state.borrowers, state.equipment);
}

function updateReturnPreview() {
    const loan = state.loans.find((l) => l.loanRef === activeLoanRef);
    if (!loan) return;
    const item = state.equipment.find((i) => i.assetTag === loan.assetTag);
    const borrower = state.borrowers.find((b) => b.borrowerId === loan.borrowerId);
    if (!item || !borrower) return;
    renderReturnBreakdown(loan, item, borrower, byId("return-date").value, byId("return-condition").value);
}

function handleReturnSubmit(e) {
    e.preventDefault();
    clearAllErrors(e.target);

    const loan = state.loans.find((l) => l.loanRef === activeLoanRef);
    if (!loan) return;
    const item = state.equipment.find((i) => i.assetTag === loan.assetTag);
    const borrower = state.borrowers.find((b) => b.borrowerId === loan.borrowerId);
    const returnDate = byId("return-date").value;
    const condition = byId("return-condition").value;

    if (!returnDate) {
        showErrors({ "return-date": "Return date is required." });
        return;
    }
    if (daysBetween(loan.loanDate, returnDate) < 0) {
        showErrors({ "return-date": "Return date cannot be before the loan date." });
        return;
    }
    if (daysBetween(todayString(), returnDate) > 0) {
        showErrors({ "return-date": "Return date cannot be in the future." });
        return;
    }
    if (!CONFIG.returnConditions.includes(condition)) {
        showErrors({ "return-condition": "Select a valid condition." });
        return;
    }

    try {
        const bill = loan.completeReturn(item, borrower, condition, returnDate);
        persist();
        closeOpenPanels();
        refreshUI();
        const balanceNote = bill.settlement < 0
            ? `Refund: ${money(Math.abs(bill.settlement))} ${CONFIG.currency}.`
            : `Added to balance: ${money(bill.settlement)} ${CONFIG.currency}.`;
        showBanner(`Returned ${loan.loanRef} (${item.status}). ${balanceNote}`);
    } catch (err) {
        showBanner(err.message, "error");
    }
}

// --- Startup ---
function wireEvents() {
    byId("main-nav").addEventListener("click", handleNavClick);
    byId("theme-toggle").addEventListener("click", themeManager.toggle.bind(themeManager));
    byId("reset-data-btn").addEventListener("click", handleResetData);

    byId("equipment-form").addEventListener("submit", handleEquipmentSubmit);
    byId("eq-search").addEventListener("input", handleFilterChange);
    byId("eq-filter-category").addEventListener("change", handleFilterChange);
    byId("eq-filter-status").addEventListener("change", handleFilterChange);
    byId("eq-clear-filters").addEventListener("click", handleClearFilters);
    byId("equipment-tbody").addEventListener("click", handleEquipmentAction);
    const eqThead = byId("equipment-tbody").closest("table")?.querySelector("thead");
    if (eqThead) eqThead.addEventListener("click", handleEquipmentSort);

    byId("borrower-form").addEventListener("submit", handleBorrowerSubmit);
    byId("borrower-cancel-edit").addEventListener("click", closeOpenPanels);
    byId("borrowers-tbody").addEventListener("click", handleBorrowerAction);
    byId("payment-form").addEventListener("submit", handlePaymentSubmit);
    byId("payment-cancel").addEventListener("click", closeOpenPanels);

    byId("loan-form").addEventListener("submit", handleLoanSubmit);
    // Dropdown changes refresh the loan preview
    byId("loan-borrower").addEventListener("change", handleLoanSelectionChange);
    byId("loan-equipment").addEventListener("change", handleLoanSelectionChange);
    byId("loan-filter-status").addEventListener("change", (e) => {
        loanStatusFilter = e.target.value;
        state.uiState.loanStatus = loanStatusFilter;
        saveUIState(state.uiState);
        renderLoansTable(state.loans, state.equipment, state.borrowers, loanStatusFilter);
    });
    byId("loans-tbody").addEventListener("click", handleLoanAction);
    byId("return-date").addEventListener("change", updateReturnPreview);
    byId("return-condition").addEventListener("change", updateReturnPreview);
    byId("return-form").addEventListener("submit", handleReturnSubmit);
    byId("return-cancel").addEventListener("click", closeOpenPanels);
}

function init() {
    const loaded = loadAppData();
    state.equipment = loaded.equipment;
    state.borrowers = loaded.borrowers;
    state.loans = loaded.loans;
    state.uiState = loadUIState();
    loanStatusFilter = state.uiState.loanStatus || "All";
    byId("loan-filter-status").value = loanStatusFilter;

    nextLoanRef = createLoanRefGenerator(getHighestLoanNumber(state.loans));

    themeManager = new ThemeManager(CONFIG.storageKeys.themeCookie);
    themeManager.apply();

    setDefaultLoanDates();
    wireEvents();
    refreshUI();
    updateLastChecked();

    if (loaded.warning) {
        storageBlocked = true;
        showBanner(loaded.warning, "error", 0);
    }

    // Timer API: re-check overdue status every 60 seconds
    lastCheckedDay = todayString();
    overdueTimerId = setInterval(checkOverdueLoans, 60000);
}

document.addEventListener("DOMContentLoaded", init);