// js/ui.js - DOM rendering, accessible errors, and live previews
"use strict";

const BADGE_CLASS = {
    Available: "badge-ok",
    Returned: "badge-ok",
    "On Loan": "badge-warn",
    Active: "badge-warn",
    "Service Due": "badge-warn",
    Overdue: "badge-danger",
    "Under Maintenance": "badge-danger"
};

// --- Small DOM Helpers (reused across all sections) ---
const byId = (id) => document.getElementById(id);
const money = (n) => Number(n).toFixed(2);

function makeEl(tag, text = "", className = "") {
    const el = document.createElement(tag);
    if (text !== "") el.textContent = text;
    if (className) el.className = className;
    return el;
}

function makeBadge(label, variant = BADGE_CLASS[label] || "badge-neutral") {
    return makeEl("span", label, "badge " + variant);
}

function makeBtn(label, className, action, id) {
    const btn = makeEl("button", label, className);
    btn.type = "button";
    btn.dataset.action = action;
    btn.dataset.id = id;
    return btn;
}

function makeRow(cells) {
    const tr = document.createElement("tr");
    cells.forEach((cell) => {
        const td = document.createElement("td");
        if (cell instanceof Node) td.appendChild(cell);
        else td.textContent = String(cell);
        tr.appendChild(td);
    });
    return tr;
}

function fillTable(tbodyId, rows, colCount, emptyMsg) {
    const tbody = byId(tbodyId);
    tbody.textContent = "";
    if (rows.length === 0) {
        const empty = makeEl("td", emptyMsg, "empty-row");
        empty.colSpan = colCount;
        const tr = document.createElement("tr");
        tr.appendChild(empty);
        tbody.appendChild(tr);
        return;
    }
    rows.forEach((row) => tbody.appendChild(row));
}

function fillSelect(selectId, placeholder, items, toOption) {
    const select = byId(selectId);
    const previous = select.value;
    select.textContent = "";
    const first = makeEl("option", placeholder);
    first.value = "";
    select.appendChild(first);
    items.forEach((item) => {
        const { value, label } = toOption(item);
        const opt = makeEl("option", label);
        opt.value = value;
        select.appendChild(opt);
    });
    select.value = previous; // Keep current pick after background refreshes
}

// --- Status Banner (Timer API auto-hide) ---
let bannerTimerId = null;

function showBanner(message, type = "success", autoHideMs = 4500) {
    const banner = byId("status-banner");
    banner.textContent = message;
    banner.className = "banner " + type;
    banner.hidden = false;

    if (bannerTimerId !== null) clearTimeout(bannerTimerId);
    bannerTimerId = autoHideMs > 0
        ? setTimeout(() => { banner.hidden = true; bannerTimerId = null; }, autoHideMs)
        : null;
}

function updateLastChecked(date = new Date()) {
    byId("last-checked").textContent = "Last checked: " + date.toLocaleTimeString();
}

// --- Accessible Form Error Helpers (Week 10 pattern) ---
function showError(fieldId, message) {
    const field = byId(fieldId);
    const errEl = byId(fieldId + "-error");
    if (errEl) errEl.textContent = message;
    if (field) {
        field.setAttribute("aria-invalid", "true");
        field.classList.add("is-invalid");
    }
}

function clearAllErrors(form) {
    form.querySelectorAll(".error-msg").forEach((el) => { el.textContent = ""; });
    form.querySelectorAll("[aria-invalid]").forEach((el) => {
        el.removeAttribute("aria-invalid");
        el.classList.remove("is-invalid");
    });
}

function showErrors(errors) {
    let firstInvalid = null;
    for (const [id, msg] of Object.entries(errors)) {
        showError(id, msg);
        if (!firstInvalid) firstInvalid = byId(id);
    }
    if (firstInvalid) {
        // A <fieldset> is not focusable by default, so move focus to its first enabled control
        const target = firstInvalid.tagName === "FIELDSET"
            ? (firstInvalid.querySelector("input:not(:disabled), select:not(:disabled), textarea:not(:disabled)") || firstInvalid)
            : firstInvalid;
        target.focus();
    }
}

// --- Navigation & Theme ---
function renderActiveSection(sectionName) {
    document.querySelectorAll(".app-section").forEach((sec) => {
        sec.hidden = sec.id !== "section-" + sectionName;
    });
    document.querySelectorAll(".nav-btn").forEach((btn) => {
        const active = btn.dataset.section === sectionName;
        btn.classList.toggle("is-active", active);
        if (active) btn.setAttribute("aria-current", "page");
        else btn.removeAttribute("aria-current");
    });
}

function renderTheme(theme) {
    const isDark = theme === "dark";
    document.body.classList.toggle("dark", isDark);
    byId("theme-toggle").textContent = isDark ? "Light Mode" : "Dark Mode";
}

function syncFilterInputs(uiState) {
    byId("eq-search").value = uiState.search;
    byId("eq-filter-category").value = uiState.category;
    byId("eq-filter-status").value = uiState.status;
}

// Shared live totals helper for Dashboard and Reports (uses filter, find, reduce)
function computeLoanTotals(equipment, loans) {
    const L = CONFIG.loanStatuses;
    const returnedLoans = loans.filter((l) => l.status === L.RETURNED && l.charges);
    const openLoans = loans.filter((l) => l.status !== L.RETURNED);
    const overdueLoans = openLoans.filter((l) => l.status === L.OVERDUE);

    const usageFees = returnedLoans.reduce((sum, l) => sum + l.charges.usageFee, 0);
    const lateFeesReturned = returnedLoans.reduce((sum, l) => sum + l.charges.lateFee, 0);
    const damageFees = returnedLoans.reduce((sum, l) => sum + l.charges.damageCharge, 0);
    const totalFeesCollected = roundMoney(usageFees + lateFeesReturned + damageFees);
    const accruedLateFees = roundMoney(overdueLoans.reduce((sum, loan) => {
        const item = equipment.find((e) => e.assetTag === loan.assetTag);
        return sum + loan.getCurrentLateFee(item);
    }, 0));
    const depositsHeld = roundMoney(openLoans.reduce((sum, l) => sum + l.depositHeld, 0));

    return {
        returnedLoans,
        openLoans,
        overdueLoans,
        usageFees,
        lateFeesReturned,
        damageFees,
        totalFeesCollected,
        accruedLateFees,
        depositsHeld
    };
}

// --- Section 1: Dashboard ---
function renderDashboard(equipment, borrowers, loans) {
    const S = CONFIG.equipmentStatuses;
    const L = CONFIG.loanStatuses;
    const totals = computeLoanTotals(equipment, loans);
    const serviceItems = equipment.filter((i) => i.status === S.SERVICE_DUE || i.status === S.UNDER_MAINTENANCE);
    const openLoans = [...totals.openLoans].sort((a, b) => b.getDaysOverdue() - a.getDaysOverdue());

    byId("stat-total-eq").textContent = equipment.length;
    byId("stat-available").textContent = equipment.filter((i) => i.status === S.AVAILABLE).length;
    byId("stat-active-loans").textContent = openLoans.length;
    byId("stat-overdue-loans").textContent = totals.overdueLoans.length;
    byId("stat-service-needed").textContent = serviceItems.length;
    byId("stat-total-owed").textContent = money(borrowers.reduce((sum, b) => sum + b.unpaidBalance, 0));
    byId("stat-fees-collected").textContent = money(totals.totalFeesCollected);
    byId("stat-accrued-late").textContent = money(totals.accruedLateFees);

    fillTable("dashboard-loans-tbody", openLoans.map((loan) => {
        const item = equipment.find((e) => e.assetTag === loan.assetTag);
        const br = borrowers.find((b) => b.borrowerId === loan.borrowerId);
        const row = makeRow([
            loan.loanRef,
            item ? `${item.assetTag} — ${item.name}` : loan.assetTag,
            br ? br.fullName : loan.borrowerId,
            loan.dueDate,
            loan.getDaysOverdue(),
            money(loan.getCurrentLateFee(item)),
            makeBadge(loan.status)
        ]);
        if (loan.status === L.OVERDUE) row.classList.add("row-overdue");
        return row;
    }), 7, "No active or overdue loans right now.");

    fillTable("dashboard-service-tbody", serviceItems.map((i) =>
        makeRow([i.assetTag, i.name, i.category, i.condition, makeBadge(i.status)])
    ), 5, "No items need servicing right now.");
}

// --- Section 2: Equipment ---
function renderEquipmentTable(equipment, uiState) {
    const S = CONFIG.equipmentStatuses;
    const q = uiState.search.trim().toLowerCase();
    const filtered = equipment.filter((i) =>
        (!q || i.name.toLowerCase().includes(q) || i.assetTag.toLowerCase().includes(q)) &&
        (uiState.category === "All" || i.category === uiState.category) &&
        (uiState.status === "All" || i.status === uiState.status)
    );

    const sortKey = uiState.sortKey || "";
    const sortDir = uiState.sortDir === "desc" ? "desc" : "asc";

    if (sortKey) {
        filtered.sort((a, b) => {
            const valA = a[sortKey];
            const valB = b[sortKey];
            let result = 0;

            if (typeof valA === "number" && typeof valB === "number") {
                result = valA - valB;
            } else {
                result = String(valA).localeCompare(String(valB), undefined, {
                    numeric: true,
                    sensitivity: "base"
                });
            }

            return sortDir === "desc" ? -result : result;
        });
    }

    const eqTable = byId("equipment-tbody").closest("table");
    if (eqTable) {
        eqTable.querySelectorAll("thead th[data-sort-col]").forEach((th) => {
            const indicator = th.querySelector(".sort-indicator");
            if (th.dataset.sortCol === sortKey) {
                th.setAttribute("aria-sort", sortDir === "desc" ? "descending" : "ascending");
                if (indicator) indicator.textContent = sortDir === "desc" ? " ▼" : " ▲";
            } else {
                th.setAttribute("aria-sort", "none");
                if (indicator) indicator.textContent = " ↕";
            }
        });
    }

    byId("eq-count").textContent = `Showing ${filtered.length} of ${equipment.length} items`;

    fillTable("equipment-tbody", filtered.map((i) => {
        const actions = makeEl("div", "", "actions-cell");
        if (i.status === S.SERVICE_DUE || i.status === S.UNDER_MAINTENANCE) {
            actions.appendChild(makeBtn("Mark Serviced", "btn btn-primary btn-small", "service", i.assetTag));
        }
        if (i.status !== S.ON_LOAN && i.status !== S.RETIRED) {
            actions.appendChild(makeBtn("Retire", "btn btn-danger btn-small", "retire", i.assetTag));
        }
        if (!actions.children.length) actions.textContent = "—";
        return makeRow([
            i.assetTag, i.name, i.category, money(i.replacementValue),
            i.condition, i.completedLoans, makeBadge(i.status), actions
        ]);
    }), 8, "No equipment matches the current filters.");
}

// --- Section 3: Borrowers ---
function renderBorrowersTable(borrowers, loans) {
    fillTable("borrowers-tbody", borrowers.map((b) => {
        const active = loans.filter((l) => l.borrowerId === b.borrowerId && l.status !== CONFIG.loanStatuses.RETURNED);
        const hasOverdue = active.some((l) => l.status === CONFIG.loanStatuses.OVERDUE || l.getDaysOverdue() > 0);
        const blocked = b.isBlocked(hasOverdue);

        const contact = makeEl("div");
        contact.append(makeEl("div", b.email), makeEl("div", b.mobile, "meta-text"));

        const badge = blocked
            ? makeBadge(hasOverdue ? "Blocked (Overdue)" : "Blocked (Balance)", "badge-danger")
            : makeBadge("Good Standing", "badge-ok");

        const actions = makeEl("div", "", "actions-cell");
        actions.appendChild(makeBtn("Edit", "btn btn-secondary btn-small", "edit", b.borrowerId));
        if (b.unpaidBalance > 0) {
            actions.appendChild(makeBtn("Record Payment", "btn btn-secondary btn-small", "pay", b.borrowerId));
        }
        actions.appendChild(makeBtn("Delete", "btn btn-danger btn-small", "delete", b.borrowerId));

        return makeRow([
            b.borrowerId, b.fullName, b.borrowerType, contact,
            `${active.length} / ${b.getMaxActiveLoans()}`, money(b.unpaidBalance), badge, actions
        ]);
    }), 8, "No borrowers registered yet.");
}

function renderBorrowerFormEdit(borrower) {
    const form = byId("borrower-form");
    clearAllErrors(form);
    byId("borrower-form-title").textContent = `Edit Borrower — ${borrower.fullName}`;
    byId("borrower-submit-btn").textContent = "Save Changes";
    byId("borrower-cancel-edit").hidden = false;

    const radio = form.querySelector(`input[name='borrowerType'][value='${borrower.borrowerType}']`);
    if (radio) radio.checked = true;
    form.querySelectorAll("input[name='borrowerType']").forEach((r) => { r.disabled = true; });

    const idField = byId("borrower-id");
    idField.value = borrower.borrowerId;
    idField.disabled = true;

    byId("borrower-name").value = borrower.fullName;
    byId("borrower-email").value = borrower.email;
    byId("borrower-mobile").value = borrower.mobile;

    byId("borrower-name").focus();
    form.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function resetBorrowerFormMode() {
    const form = byId("borrower-form");
    form.reset();
    clearAllErrors(form);
    byId("borrower-form-title").textContent = "Register Borrower";
    byId("borrower-submit-btn").textContent = "Register Borrower";
    byId("borrower-cancel-edit").hidden = true;
    byId("borrower-id").disabled = false;
    form.querySelectorAll("input[name='borrowerType']").forEach((r) => { r.disabled = false; });
}

function renderPaymentPanel(borrower) {
    byId("payment-summary").textContent =
        `${borrower.fullName} (${borrower.borrowerId}) — Current balance: ${money(borrower.unpaidBalance)} ${CONFIG.currency}`;
    byId("payment-amount").value = "";
    clearAllErrors(byId("payment-form"));
    byId("payment-panel").hidden = false;
    byId("payment-amount").focus();
}

const hidePaymentPanel = () => { byId("payment-panel").hidden = true; };

// --- Section 4: Loans & Returns ---
function renderLoanDropdowns(borrowers, equipment) {
    fillSelect("loan-borrower", "— Select borrower —", borrowers, (b) => ({
        value: b.borrowerId,
        label: `${b.fullName} (${b.borrowerId} · ${b.borrowerType})`
    }));
    fillSelect("loan-equipment", "— Select equipment —", equipment, (i) => ({
        value: i.assetTag,
        label: `${i.assetTag} — ${i.name} (${i.status})`
    }));
}

function renderLoanPreview(borrowers, equipment) {
    const borrower = borrowers.find((b) => b.borrowerId === byId("loan-borrower").value);
    const item = equipment.find((e) => e.assetTag === byId("loan-equipment").value);
    const preview = byId("loan-preview");

    if (!borrower && !item) {
        preview.textContent = "Select a borrower and item to preview rules and deposit.";
        return;
    }

    const notes = [];
    if (borrower) notes.push(`${borrower.borrowerType} limit: ${borrower.getMaxActiveLoans()} active loans, max ${borrower.getMaxLoanDays()} days.`);
    if (item) {
        const fee = item.getDailyUsageFee(borrower ? borrower.borrowerType : "Student");
        notes.push(`Deposit: ${money(item.getDepositAmount())} ${CONFIG.currency} · Daily fee: ${money(fee)} ${CONFIG.currency}/day.`);
    }
    if (borrower && item && !item.canBeBorrowedBy(borrower.borrowerType)) notes.push(`Rule BR2: ${item.category}s can only be borrowed by Staff.`);
    if (item && !item.isAvailable()) notes.push(`Rule BR6: Currently ${item.status} (unavailable).`);
    preview.textContent = notes.join(" ");
}

function formatSettlement(loan) {
    if (!loan.charges) return "—";
    const amt = loan.charges.settlement;
    if (amt < 0) return `${money(Math.abs(amt))} (Refund)`;
    if (amt > 0) return `${money(amt)} (Owed)`;
    return "0.00 (Settled)";
}

function renderLoansTable(loans, equipment, borrowers, statusFilter) {
    const filtered = loans.filter((l) => statusFilter === "All" || l.status === statusFilter);
    fillTable("loans-tbody", filtered.map((loan) => {
        const item = equipment.find((e) => e.assetTag === loan.assetTag);
        const br = borrowers.find((b) => b.borrowerId === loan.borrowerId);
        const action = loan.status !== CONFIG.loanStatuses.RETURNED
            ? makeBtn("Return", "btn btn-primary btn-small", "return", loan.loanRef)
            : (loan.returnDate ? `Returned ${loan.returnDate}` : "Done");

        const row = makeRow([
            loan.loanRef,
            item ? `${item.assetTag} — ${item.name}` : loan.assetTag,
            br ? br.fullName : loan.borrowerId,
            loan.loanDate,
            loan.dueDate,
            money(loan.depositHeld),
            formatSettlement(loan),
            makeBadge(loan.status),
            action
        ]);
        if (loan.status === CONFIG.loanStatuses.OVERDUE) {
            row.classList.add("row-overdue");
        }
        return row;
    }), 9, "No loans match the selected status.");
}

function renderReturnBreakdown(loan, item, borrower, returnDate, condition) {
    const box = byId("return-breakdown");
    box.textContent = "";
    if (!returnDate) { box.textContent = "Select a return date to preview the settlement."; return; }
    if (daysBetween(loan.loanDate, returnDate) < 0) { box.textContent = "Return date cannot be before the loan date."; return; }
    if (daysBetween(todayString(), returnDate) > 0) { box.textContent = "Return date cannot be in the future."; return; }

    const bill = loan.calculateSettlement(item, borrower, condition, returnDate);
    const summary = bill.settlement < 0
        ? `Refund to borrower: ${money(Math.abs(bill.settlement))} ${CONFIG.currency}`
        : `Amount owed (added to balance): ${money(bill.settlement)} ${CONFIG.currency}`;

    [
        `Billable days: ${bill.billableDays} · Days overdue: ${bill.daysOverdue}`,
        `Usage fee: ${money(bill.usageFee)} ${CONFIG.currency} · Late fee: ${money(bill.lateFee)} ${CONFIG.currency} · Damage charge: ${money(bill.damageCharge)} ${CONFIG.currency}`,
        `Deposit held: -${money(bill.depositHeld)} ${CONFIG.currency}`,
        summary
    ].forEach((line) => box.appendChild(makeEl("div", line)));
}

function renderReturnPanel(loan, item, borrower) {
    const today = todayString();
    byId("return-summary").textContent = `${loan.loanRef} · ${item.assetTag} (${item.name}) borrowed by ${borrower.fullName}`;
    byId("return-date").value = today;
    byId("return-condition").value = "Good";
    clearAllErrors(byId("return-form"));
    renderReturnBreakdown(loan, item, borrower, today, "Good");
    byId("return-panel").hidden = false;
    byId("return-condition").focus();
}

const hideReturnPanel = () => { byId("return-panel").hidden = true; };

// --- Section 5: Reports ---
function renderReports(equipment, borrowers, loans) {
    const S = CONFIG.equipmentStatuses;
    const L = CONFIG.loanStatuses;
    const totals = computeLoanTotals(equipment, loans);

    // 1. Equipment counts & replacement values for all 5 statuses (bracket notation + reduce)
    const statusOrder = [S.AVAILABLE, S.ON_LOAN, S.UNDER_MAINTENANCE, S.SERVICE_DUE, S.RETIRED];
    const statusSummary = statusOrder.reduce((acc, status) => {
        acc[status] = { count: 0, value: 0 };
        return acc;
    }, {});

    equipment.forEach((item) => {
        if (!statusSummary[item.status]) {
            statusSummary[item.status] = { count: 0, value: 0 };
        }
        statusSummary[item.status].count += 1;
        statusSummary[item.status].value = roundMoney(statusSummary[item.status].value + item.replacementValue);
    });

    const statusRows = statusOrder.map((status) =>
        makeRow([makeBadge(status), statusSummary[status].count, money(statusSummary[status].value)])
    );
    const totalValue = equipment.reduce((sum, item) => sum + item.replacementValue, 0);
    const totalRow = makeRow([
        makeEl("strong", "Total"),
        makeEl("strong", String(equipment.length)),
        makeEl("strong", money(totalValue))
    ]);
    totalRow.classList.add("row-total");
    statusRows.push(totalRow);
    fillTable("report-status-tbody", statusRows, 3, "No equipment in inventory.");

    // 2. Financial summary cards
    const totalUnpaid = borrowers.reduce((sum, b) => sum + b.unpaidBalance, 0);
    byId("rep-total-fees").textContent = money(totals.totalFeesCollected);
    byId("rep-usage-fees").textContent = money(totals.usageFees);
    byId("rep-late-fees").textContent = money(totals.lateFeesReturned);
    byId("rep-damage-fees").textContent = money(totals.damageFees);
    byId("rep-accrued-late").textContent = money(totals.accruedLateFees);
    byId("rep-unpaid-balances").textContent = money(totalUnpaid);
    byId("rep-deposits-held").textContent = money(totals.depositsHeld);
    byId("rep-returned-count").textContent = totals.returnedLoans.length;

    // 3. Overdue loans & current accrued late fees (sorted most overdue first)
    const overdueSorted = [...totals.overdueLoans].sort((a, b) => b.getDaysOverdue() - a.getDaysOverdue());
    fillTable("report-overdue-tbody", overdueSorted.map((loan) => {
        const item = equipment.find((e) => e.assetTag === loan.assetTag);
        const br = borrowers.find((b) => b.borrowerId === loan.borrowerId);
        const row = makeRow([
            loan.loanRef,
            item ? `${item.assetTag} — ${item.name}` : loan.assetTag,
            br ? br.fullName : loan.borrowerId,
            loan.dueDate,
            loan.getDaysOverdue(),
            money(loan.getCurrentLateFee(item))
        ]);
        row.classList.add("row-overdue");
        return row;
    }), 6, "No overdue loans — everything is on time.");

    // 4. Borrowers with unpaid balances (sorted highest balance first)
    const owingBorrowers = borrowers
        .filter((b) => b.unpaidBalance > 0)
        .sort((a, b) => b.unpaidBalance - a.unpaidBalance);

    fillTable("report-balances-tbody", owingBorrowers.map((b) => {
        const hasOverdue = totals.openLoans.some((l) => l.borrowerId === b.borrowerId && l.status === L.OVERDUE);
        const blocked = b.isBlocked(hasOverdue);
        const standing = blocked
            ? makeBadge(hasOverdue ? "Blocked (Overdue)" : "Blocked (Balance)", "badge-danger")
            : makeBadge("Good Standing", "badge-ok");
        return makeRow([b.borrowerId, b.fullName, b.borrowerType, money(b.unpaidBalance), standing]);
    }), 5, "No unpaid borrower balances right now.");
}

function renderAll(state, loanStatusFilter = "All") {
    renderActiveSection(state.uiState.activeSection);
    syncFilterInputs(state.uiState);
    renderDashboard(state.equipment, state.borrowers, state.loans);
    renderEquipmentTable(state.equipment, state.uiState);
    renderBorrowersTable(state.borrowers, state.loans);
    renderLoanDropdowns(state.borrowers, state.equipment);
    renderLoanPreview(state.borrowers, state.equipment);
    renderLoansTable(state.loans, state.equipment, state.borrowers, loanStatusFilter);
    renderReports(state.equipment, state.borrowers, state.loans);
}