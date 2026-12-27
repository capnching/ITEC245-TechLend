// js/storage.js - Sample data, localStorage, sessionStorage, and cookies
"use strict";

// Helper so sample loan dates stay realistic relative to today
function dateOffset(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${m}-${day}`;
}

// --- Sample Data (12 equipment, 6 borrowers, 4 loans) ---
function createSampleData() {
    const S = CONFIG.equipmentStatuses;
    const L = CONFIG.loanStatuses;

    const equipment = [
        new Laptop("LAP-1001", "Dell Latitude 5440", 8500, "Good", S.AVAILABLE, 2),
        new Laptop("LAP-1002", "HP ProBook 450", 7200, "Good", S.ON_LOAN, 1),
        new Laptop("LAP-1003", "Lenovo ThinkPad E14", 7800, "Fair", S.SERVICE_DUE, 5), // Hits P3 = 5
        new Laptop("LAP-1004", "MacBook Air M2", 12500, "Good", S.AVAILABLE, 4),     // Next return hits P3
        new Laptop("LAP-1005", "Acer Aspire 5", 4900, "Fair", S.RETIRED, 8),         // Retired (F2)
        new Camera("CAM-1001", "Canon EOS R50", 6000, "Good", S.AVAILABLE, 3),
        new Camera("CAM-1002", "Sony Alpha a6400", 8200, "Good", S.ON_LOAN, 2),
        new Camera("CAM-1003", "Nikon Z30", 5500, "Damaged", S.UNDER_MAINTENANCE, 1),
        new Camera("CAM-1004", "Canon PowerShot G7X", 5200, "Good", S.AVAILABLE, 0),
        new Projector("PRJ-1001", "Epson PowerLite E20", 4500, "Good", S.AVAILABLE, 2),
        new Projector("PRJ-1002", "BenQ MH550", 5800, "Good", S.ON_LOAN, 1),
        new Projector("PRJ-1003", "ViewSonic PA503S", 3900, "Fair", S.AVAILABLE, 4)
    ];

    const borrowers = [
        new Borrower("10023451", "Asha Ramnarine", "Student", "asha.ramnarine@costaatt.edu.tt", "868-555-0141", 0),
        new Borrower("10023452", "Devon Mohammed", "Student", "devon.mohammed@costaatt.edu.tt", "868-555-0142", 40),
        new Borrower("10023453", "Keisha Baptiste", "Student", "keisha.baptiste@costaatt.edu.tt", "868-555-0143", 100), // BR5 limit: allowed
        new Borrower("10023454", "Josiah Pierre", "Student", "josiah.pierre@costaatt.edu.tt", "868-555-0144", 125),    // BR5 > 100: blocked
        new Borrower("STF-0001", "Dr. Nadia Persad", "Staff", "n.persad@costaatt.edu.tt", "868-555-0191", 0),
        new Borrower("STF-0002", "Marlon Lewis", "Staff", "m.lewis@costaatt.edu.tt", "868-555-0192", 0)
    ];

    const loans = [
        // Active student laptop loan (6-day limit = P1)
        new Loan("LN-0001", "LAP-1002", "10023451", dateOffset(-2), dateOffset(4), 0, null, null, L.ACTIVE),
        // Overdue student camera loan (10% deposit = 820)
        new Loan("LN-0002", "CAM-1002", "10023452", dateOffset(-9), dateOffset(-3), 820, null, null, L.OVERDUE),
        // Active staff projector loan (14-day limit, 10% deposit = 580)
        new Loan("LN-0003", "PRJ-1002", "STF-0001", dateOffset(-3), dateOffset(11), 580, null, null, L.ACTIVE),
        // Returned camera loan: 5 days * 20 (P4) = 100 usage - 600 deposit = -500 refund
        new Loan(
            "LN-0004",
            "CAM-1001",
            "10023451",
            dateOffset(-12),
            dateOffset(-7),
            600,
            dateOffset(-7),
            { billableDays: 5, daysOverdue: 0, usageFee: 100, lateFee: 0, damageCharge: 0, depositHeld: 600, settlement: -500 },
            L.RETURNED
        )
    ];

    return { equipment, borrowers, loans };
}

// --- localStorage: Save & Load Domain Data ---
function saveAppData(equipment, borrowers, loans) {
    try {
        localStorage.setItem(CONFIG.storageKeys.equipment, JSON.stringify(equipment));
        localStorage.setItem(CONFIG.storageKeys.borrowers, JSON.stringify(borrowers));
        localStorage.setItem(CONFIG.storageKeys.loans, JSON.stringify(loans));
        return true;
    } catch (err) {
        return false;
    }
}

function loadAppData() {
    try {
        const rawEq = localStorage.getItem(CONFIG.storageKeys.equipment);
        const rawBr = localStorage.getItem(CONFIG.storageKeys.borrowers);
        const rawLn = localStorage.getItem(CONFIG.storageKeys.loans);

        // First visit: seed sample data only when all three keys are empty
        if (rawEq === null && rawBr === null && rawLn === null) {
            const sample = createSampleData();
            saveAppData(sample.equipment, sample.borrowers, sample.loans);
            return { ...sample, warning: null };
        }

        // If only some keys exist, throw without overwriting the remaining keys
        if (rawEq === null || rawBr === null || rawLn === null) {
            throw new Error("One or more stored keys are missing.");
        }

        const parsedEq = JSON.parse(rawEq);
        const parsedBr = JSON.parse(rawBr);
        const parsedLn = JSON.parse(rawLn);

        if (!Array.isArray(parsedEq) || !Array.isArray(parsedBr) || !Array.isArray(parsedLn)) {
            throw new Error("Stored data is incomplete.");
        }

        // Rebuild plain JSON objects back into real class instances
        const equipment = parsedEq.map(rehydrateEquipment);
        const borrowers = parsedBr.map(
            (b) => new Borrower(b.borrowerId, b.fullName, b.borrowerType, b.email, b.mobile, b.unpaidBalance)
        );
        const loans = parsedLn.map((l) => {
            const loan = new Loan(
                l.loanRef, l.assetTag, l.borrowerId, l.loanDate, l.dueDate,
                l.depositHeld, l.returnDate, l.charges, l.status
            );
            loan.refreshOverdueStatus();
            return loan;
        });

        return { equipment, borrowers, loans, warning: null };
    } catch (err) {
        const sample = createSampleData();
        return {
            ...sample,
            warning: "Saved data could not be read, so sample data was loaded. Check browser storage before saving."
        };
    }
}

// Finds the highest existing LN-XXXX number to seed the closure counter
function getHighestLoanNumber(loans) {
    let max = 0;
    for (let i = 0; i < loans.length; i += 1) {
        const num = Number(loans[i].loanRef.replace("LN-", ""));
        if (num > max) max = num;
    }
    return max;
}

// --- sessionStorage: Temporary UI State (clears when tab closes) ---
function saveUIState(uiState) {
    try {
        sessionStorage.setItem(CONFIG.storageKeys.uiState, JSON.stringify(uiState));
    } catch (err) {
        // Ignore storage errors if blocked
    }
}

function loadUIState() {
    const fallback = { activeSection: "dashboard", search: "", category: "All", status: "All", loanStatus: "All" };
    try {
        const raw = sessionStorage.getItem(CONFIG.storageKeys.uiState);
        return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
    } catch (err) {
        return fallback;
    }
}

// --- Cookie Helpers (matches Demo 4 in class notes) ---
function setCookie(name, value, days) {
    const expires = new Date();
    expires.setDate(expires.getDate() + days);
    document.cookie =
        encodeURIComponent(name) + "=" +
        encodeURIComponent(value) +
        "; expires=" + expires.toUTCString() +
        "; path=/; SameSite=Lax";
}

function getCookie(name) {
    const encoded = encodeURIComponent(name) + "=";
    for (const part of document.cookie.split(";")) {
        const trimmed = part.trim();
        if (trimmed.startsWith(encoded)) {
            return decodeURIComponent(trimmed.substring(encoded.length));
        }
    }
    return null;
}