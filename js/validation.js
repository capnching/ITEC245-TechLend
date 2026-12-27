// js/validation.js - Pure validation rules and regex checks (uses config.js & models.js)
"use strict";

// Anchored regex patterns (^ start to $ end so extra characters cannot sneak in)
const PATTERNS = Object.freeze({
    studentId: /^\d{8}$/,
    staffId: /^STF-\d{4}$/,
    mobile: /^868-\d{3}-\d{4}$/,
    assetTag: Object.freeze({
        Laptop: /^LAP-\d{4}$/,
        Camera: /^CAM-\d{4}$/,
        Projector: /^PRJ-\d{4}$/
    })
});

// Function expression in a const (Module 2 — must be declared before calling it)
const isPositiveNumber = function (rawValue) {
    const text = String(rawValue).trim();
    const num = Number(text);
    return text !== "" && !Number.isNaN(num) && num > 0;
};

// --- Form 1: Register Borrower ---
function validateBorrowerForm(data, emailField, borrowers, editingBorrowerId = null) {
    const errors = {};
    const type = data.borrowerType;
    const id = data.borrowerId.trim();
    const name = data.fullName.trim();
    const email = data.email.trim();
    const mobile = data.mobile.trim();

    if (type !== CONFIG.borrowerTypes.STUDENT && type !== CONFIG.borrowerTypes.STAFF) {
        errors["borrower-type"] = "Select Student or Staff.";
    }

    if (!id) {
        errors["borrower-id"] = "Borrower ID is required.";
    } else if (type === CONFIG.borrowerTypes.STUDENT && !PATTERNS.studentId.test(id)) {
        errors["borrower-id"] = "Student ID must be exactly 8 digits (e.g. 00085828).";
    } else if (type === CONFIG.borrowerTypes.STAFF && !PATTERNS.staffId.test(id)) {
        errors["borrower-id"] = "Staff ID must be STF- followed by 4 digits (e.g. STF-0001).";
    } else if (borrowers.some((b) => b.borrowerId === id && b.borrowerId !== editingBorrowerId)) {
        errors["borrower-id"] = "A borrower with this ID is already registered.";
    }

    if (!name) {
        errors["borrower-name"] = "Full name is required.";
    } else if (name.length < 2) {
        errors["borrower-name"] = "Full name must be at least 2 characters.";
    }

    // Week 10: rely on the browser's built-in email check via checkValidity()
    if (!email) {
        errors["borrower-email"] = "Email address is required.";
    } else if (emailField && !emailField.checkValidity()) {
        errors["borrower-email"] = "Enter a valid email address (e.g. name@costaatt.edu.tt).";
    }

    if (!mobile) {
        errors["borrower-mobile"] = "Mobile number is required.";
    } else if (!PATTERNS.mobile.test(mobile)) {
        errors["borrower-mobile"] = "Mobile must match 868-XXX-XXXX (e.g. 868-555-0141).";
    }

    return errors;
}

// --- Form 2: Add Equipment ---
function validateEquipmentForm(data, equipmentList) {
    const errors = {};
    const category = data.category;
    const tag = data.assetTag.trim();
    const name = data.name.trim();

    if (!CONFIG.categories.includes(category)) {
        errors["eq-category"] = "Select a valid equipment category.";
    }

    if (!tag) {
        errors["eq-tag"] = "Asset tag is required.";
    } else if (CONFIG.categories.includes(category) && !PATTERNS.assetTag[category].test(tag)) {
        const prefix = CONFIG.assetTagPrefixes[category];
        errors["eq-tag"] = `${category} tag must be ${prefix} followed by 4 digits (e.g. ${prefix}1001).`;
    } else if (equipmentList.some((item) => item.assetTag === tag)) {
        errors["eq-tag"] = "An item with this asset tag already exists.";
    }

    if (!name) {
        errors["eq-name"] = "Equipment name is required.";
    } else if (name.length < 2) {
        errors["eq-name"] = "Equipment name must be at least 2 characters.";
    }

    if (!String(data.replacementValue).trim()) {
        errors["eq-value"] = "Replacement value is required.";
    } else if (!isPositiveNumber(data.replacementValue)) {
        errors["eq-value"] = "Replacement value must be greater than 0 TTD.";
    }

    return errors;
}

// --- Form 3: Issue Loan (BR2, BR3, BR4, BR5, BR6) ---
function validateLoanForm(data, borrowers, equipmentList, loans) {
    const errors = {};
    const borrower = borrowers.find((b) => b.borrowerId === data.borrowerId);
    const equipment = equipmentList.find((item) => item.assetTag === data.assetTag);

    if (!data.borrowerId) {
        errors["loan-borrower"] = "Select a borrower.";
    } else if (!borrower) {
        errors["loan-borrower"] = "Selected borrower was not found.";
    } else {
        const activeLoans = loans.filter(
            (l) => l.borrowerId === borrower.borrowerId && l.status !== CONFIG.loanStatuses.RETURNED
        );
        const hasOverdue = activeLoans.some(
            (l) => l.status === CONFIG.loanStatuses.OVERDUE || l.getDaysOverdue() > 0
        );

        if (borrower.isBlocked(hasOverdue)) {
            errors["loan-borrower"] = hasOverdue
                ? "Borrower is blocked: has an overdue loan (BR5)."
                : `Borrower is blocked: unpaid balance exceeds ${CONFIG.blockedBalanceThreshold.toFixed(2)} ${CONFIG.currency} (BR5).`;
        } else if (activeLoans.length >= borrower.getMaxActiveLoans()) {
            errors["loan-borrower"] = `${borrower.borrowerType}s can hold at most ${borrower.getMaxActiveLoans()} active loans (BR4).`;
        }
    }

    if (!data.assetTag) {
        errors["loan-equipment"] = "Select an equipment item.";
    } else if (!equipment) {
        errors["loan-equipment"] = "Selected equipment was not found.";
    } else if (!equipment.isAvailable()) {
        errors["loan-equipment"] = `Item is unavailable (status: ${equipment.status}) (BR6).`;
    } else if (borrower && !equipment.canBeBorrowedBy(borrower.borrowerType)) {
        errors["loan-equipment"] = `${equipment.category}s can only be borrowed by Staff (BR2).`;
    }

    if (!data.loanDate) {
        errors["loan-date"] = "Loan date is required.";
    } else if (daysBetween(todayString(), data.loanDate) > 0) {
        errors["loan-date"] = "Loan date cannot be in the future.";
    }

    if (!data.dueDate) {
        errors["loan-due"] = "Due date is required.";
    } else if (data.loanDate) {
        const lengthDays = daysBetween(data.loanDate, data.dueDate);
        if (lengthDays <= 0) {
            errors["loan-due"] = "Due date must be after the loan date (BR3).";
        } else if (borrower && lengthDays > borrower.getMaxLoanDays()) {
            errors["loan-due"] = `${borrower.borrowerType} loans cannot exceed ${borrower.getMaxLoanDays()} days (BR3).`;
        }
    }

    return errors;
}

// --- Payment Input (used when recording balance payments) ---
function validatePaymentAmount(rawAmount, maxBalance) {
    if (!String(rawAmount).trim()) {
        return "Enter a payment amount.";
    }
    if (!isPositiveNumber(rawAmount)) {
        return "Payment must be greater than 0 TTD.";
    }
    if (Number(rawAmount) > maxBalance) {
        return `Payment cannot exceed the balance owed (${maxBalance.toFixed(2)} ${CONFIG.currency}).`;
    }
    return null; // Valid
}