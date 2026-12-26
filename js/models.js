// js/models.js - Classes and loan-ref closure (uses config.js)
"use strict";

function roundMoney(amount) {
    return Math.round(amount * 100) / 100;
}

// Whole calendar days between two "YYYY-MM-DD" strings
function daysBetween(startStr, endStr) {
    const start = new Date(startStr + "T00:00:00");
    const end = new Date(endStr + "T00:00:00");
    return Math.round((end - start) / CONFIG.msPerDay);
}

function todayString() {
    const d = new Date();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${d.getFullYear()}-${m}-${day}`;
}

// --- Base Class: Equipment ---
class Equipment {
    #status;
    #completedLoans;

    constructor(
        assetTag,
        name,
        category,
        replacementValue,
        condition = "Good",
        status = CONFIG.equipmentStatuses.AVAILABLE,
        completedLoans = 0
    ) {
        if (Number(replacementValue) <= 0) {
            throw new Error("Replacement value must be greater than 0.");
        }
        this.assetTag = assetTag;
        this.name = name;
        this.category = category;
        this.replacementValue = roundMoney(Number(replacementValue));
        this.condition = condition;
        this.#status = status;
        this.#completedLoans = completedLoans;
    }

    get status() { return this.#status; }
    get completedLoans() { return this.#completedLoans; }

    isAvailable() {
        return this.#status === CONFIG.equipmentStatuses.AVAILABLE;
    }

    markOnLoan() {
        if (!this.isAvailable()) {
            throw new Error(`${this.assetTag} is not available.`);
        }
        this.#status = CONFIG.equipmentStatuses.ON_LOAN;
    }

    // BR10 & BR12: Damaged goes to maintenance even on a service-interval loan
    recordReturn(condition) {
        this.condition = condition;
        this.#completedLoans += 1;
        if (condition === "Damaged") {
            this.#status = CONFIG.equipmentStatuses.UNDER_MAINTENANCE;
        } else if (this.#completedLoans % PARAMS.serviceIntervalLoans === 0) {
            this.#status = CONFIG.equipmentStatuses.SERVICE_DUE;
        } else {
            this.#status = CONFIG.equipmentStatuses.AVAILABLE;
        }
    }

    markServiced() {
        if (
            this.#status !== CONFIG.equipmentStatuses.UNDER_MAINTENANCE &&
            this.#status !== CONFIG.equipmentStatuses.SERVICE_DUE
        ) {
            throw new Error(`${this.assetTag} does not need servicing.`);
        }
        this.#status = CONFIG.equipmentStatuses.AVAILABLE;
        if (this.condition === "Damaged") this.condition = "Good";
    }

    retire() {
        if (this.#status === CONFIG.equipmentStatuses.ON_LOAN) {
            throw new Error("Cannot retire an item that is on loan.");
        }
        this.#status = CONFIG.equipmentStatuses.RETIRED;
    }

    // Defaults (subclasses override only what changes)
    getDailyUsageFee(borrowerType) { return 0; }
    getDepositRate() { return 0; }
    getDepositAmount() { return roundMoney(this.replacementValue * this.getDepositRate()); }
    canBeBorrowedBy(borrowerType) { return true; }

    // JSON.stringify skips #private fields, so toJSON keeps them when saving
    toJSON() {
        return {
            assetTag: this.assetTag,
            name: this.name,
            category: this.category,
            replacementValue: this.replacementValue,
            condition: this.condition,
            status: this.#status,
            completedLoans: this.#completedLoans
        };
    }
}

// --- Subclasses (BR2, BR7, BR8) ---
class Laptop extends Equipment {
    constructor(assetTag, name, replacementValue, condition, status, completedLoans) {
        super(assetTag, name, "Laptop", replacementValue, condition, status, completedLoans);
    }
    getDailyUsageFee(borrowerType) { return 0; }
    getDepositRate() { return 0; }
}

class Camera extends Equipment {
    constructor(assetTag, name, replacementValue, condition, status, completedLoans) {
        super(assetTag, name, "Camera", replacementValue, condition, status, completedLoans);
    }
    getDailyUsageFee(borrowerType) {
        return borrowerType === CONFIG.borrowerTypes.STAFF ? 0 : CONFIG.dailyUsageFees.Camera;
    }
    getDepositRate() { return CONFIG.depositRates.Camera; }
}

class Projector extends Equipment {
    constructor(assetTag, name, replacementValue, condition, status, completedLoans) {
        super(assetTag, name, "Projector", replacementValue, condition, status, completedLoans);
    }
    getDailyUsageFee(borrowerType) {
        return borrowerType === CONFIG.borrowerTypes.STAFF ? 0 : CONFIG.dailyUsageFees.Projector;
    }
    getDepositRate() { return CONFIG.depositRates.Projector; }
    canBeBorrowedBy(borrowerType) {
        return borrowerType === CONFIG.borrowerTypes.STAFF;
    }
}

// Rebuilds plain localStorage objects back into real class instances
function rehydrateEquipment(raw) {
    switch (raw.category) {
        case "Laptop":
            return new Laptop(raw.assetTag, raw.name, raw.replacementValue, raw.condition, raw.status, raw.completedLoans);
        case "Camera":
            return new Camera(raw.assetTag, raw.name, raw.replacementValue, raw.condition, raw.status, raw.completedLoans);
        case "Projector":
            return new Projector(raw.assetTag, raw.name, raw.replacementValue, raw.condition, raw.status, raw.completedLoans);
        default:
            throw new Error("Unknown category: " + raw.category);
    }
}

// --- Borrower (BR3, BR4, BR5) ---
class Borrower {
    #unpaidBalance;

    constructor(borrowerId, fullName, borrowerType, email, mobile, unpaidBalance = 0) {
        this.borrowerId = borrowerId;
        this.fullName = fullName;
        this.borrowerType = borrowerType;
        this.email = email;
        this.mobile = mobile;
        this.#unpaidBalance = roundMoney(Number(unpaidBalance));
    }

    get unpaidBalance() { return this.#unpaidBalance; }

    addCharge(amount) {
        const val = Number(amount);
        if (val <= 0 || Number.isNaN(val)) throw new Error("Charge must be positive.");
        this.#unpaidBalance = roundMoney(this.#unpaidBalance + val);
    }

    recordPayment(amount) {
        const val = Number(amount);
        if (val <= 0 || Number.isNaN(val) || val > this.#unpaidBalance) {
            throw new Error("Enter a valid payment up to the balance owed.");
        }
        this.#unpaidBalance = roundMoney(this.#unpaidBalance - val);
    }

    // Strictly > 100.00 (BR5)
    isBlocked(hasOverdueLoan = false) {
        return hasOverdueLoan || this.#unpaidBalance > CONFIG.blockedBalanceThreshold;
    }

    getMaxActiveLoans() { return CONFIG.maxActiveLoans[this.borrowerType]; }

    getMaxLoanDays() {
        return this.borrowerType === CONFIG.borrowerTypes.STAFF
            ? CONFIG.staffMaxLoanDays
            : PARAMS.studentMaxLoanDays;
    }

    toJSON() {
        return {
            borrowerId: this.borrowerId,
            fullName: this.fullName,
            borrowerType: this.borrowerType,
            email: this.email,
            mobile: this.mobile,
            unpaidBalance: this.#unpaidBalance
        };
    }
}

// --- Loan (BR7–BR11) ---
class Loan {
    #status;

    constructor(
        loanRef,
        assetTag,
        borrowerId,
        loanDate,
        dueDate,
        depositHeld = 0,
        returnDate = null,
        charges = null,
        status = CONFIG.loanStatuses.ACTIVE
    ) {
        this.loanRef = loanRef;
        this.assetTag = assetTag;
        this.borrowerId = borrowerId;
        this.loanDate = loanDate;
        this.dueDate = dueDate;
        this.depositHeld = roundMoney(Number(depositHeld));
        this.returnDate = returnDate;
        this.charges = charges;
        this.#status = status;
    }

    get status() { return this.#status; }

    getDaysOverdue(asOfDate = todayString()) {
        const end = this.#status === CONFIG.loanStatuses.RETURNED ? this.returnDate : asOfDate;
        return Math.max(0, daysBetween(this.dueDate, end));
    }

    // BR9: Late fee as of a given date (or return date once returned), capped at 50% of value
    getCurrentLateFee(equipment, asOfDate = todayString()) {
        if (!equipment) return 0;
        const daysOverdue = this.getDaysOverdue(asOfDate);
        const maxLate = equipment.replacementValue * CONFIG.lateFeeCapRate;
        return roundMoney(Math.min(daysOverdue * PARAMS.lateFeePerDay, maxLate));
    }

    calculateSettlement(equipment, borrower, condition, returnDate = todayString()) {
        const billableDays = Math.max(CONFIG.minBillableDays, daysBetween(this.loanDate, returnDate));
        const daysOverdue = Math.max(0, daysBetween(this.dueDate, returnDate));

        const usageFee = roundMoney(billableDays * equipment.getDailyUsageFee(borrower.borrowerType));
        const maxLate = equipment.replacementValue * CONFIG.lateFeeCapRate;
        const lateFee = roundMoney(Math.min(daysOverdue * PARAMS.lateFeePerDay, maxLate));
        const damageCharge = condition === "Damaged"
            ? roundMoney(equipment.replacementValue * CONFIG.damageChargeRate)
            : 0;
        const settlement = roundMoney(usageFee + lateFee + damageCharge - this.depositHeld);

        return { billableDays, daysOverdue, usageFee, lateFee, damageCharge, depositHeld: this.depositHeld, settlement };
    }

    completeReturn(equipment, borrower, condition, returnDate = todayString()) {
        if (this.#status === CONFIG.loanStatuses.RETURNED) {
            throw new Error("This loan is already returned.");
        }
        const bill = this.calculateSettlement(equipment, borrower, condition, returnDate);
        this.returnDate = returnDate;
        this.charges = bill;
        this.#status = CONFIG.loanStatuses.RETURNED;
        equipment.recordReturn(condition);
        if (bill.settlement > 0) borrower.addCharge(bill.settlement);
        return bill;
    }

    refreshOverdueStatus(asOfDate = todayString()) {
        if (this.#status === CONFIG.loanStatuses.RETURNED) return this.#status;
        this.#status = this.getDaysOverdue(asOfDate) > 0
            ? CONFIG.loanStatuses.OVERDUE
            : CONFIG.loanStatuses.ACTIVE;
        return this.#status;
    }

    toJSON() {
        return {
            loanRef: this.loanRef,
            assetTag: this.assetTag,
            borrowerId: this.borrowerId,
            loanDate: this.loanDate,
            dueDate: this.dueDate,
            depositHeld: this.depositHeld,
            returnDate: this.returnDate,
            charges: this.charges,
            status: this.#status
        };
    }
}

// --- Closure (matches makeCounter from class notes) ---
function createLoanRefGenerator(startAt = 0) {
    let count = startAt;
    return function () {
        count += 1;
        return "LN-" + String(count).padStart(4, "0");
    };
}