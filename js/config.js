/*
* Course: ITEC 245 - TechLend Equipment Loan System
* Student Name: Matthew Chin Ching
* Student ID: 00085828
* Personalised Parameters:
* P1 (Student max loan days): 6
* P2 (Late fee per day, TTD): 10.00
* P3 (Service interval, loans): 5
* P4 (Camera fee per day, TTD): 20.00 
*/

"use strict";

// Personalised parameters tied to the last digit of Student ID (8).
const PARAMS = Object.freeze({
    studentMaxLoanDays: 6,     // P1 (BR3)
    lateFeePerDay: 10.00,      // P2 (BR9) - TTD per late day
    serviceIntervalLoans: 5,   // P3 (BR12) - completed loans before service
    cameraFeePerDay: 20.00     // P4 (BR7) - TTD per day for students
});

// Shared rules, labels, and storage keys used across models, validation, storage, and UI.
const CONFIG = Object.freeze({
    currency: "TTD",
    msPerDay: 1000 * 60 * 60 * 24,

    // BR3 & BR4: Loan duration and active-loan limits
    staffMaxLoanDays: 14,
    maxActiveLoans: Object.freeze({
        Student: 2,
        Staff: 4
    }),

    // BR5: Borrowers are blocked strictly ABOVE this unpaid balance (not equal to it)
    blockedBalanceThreshold: 100.00,

    // BR7: Usage fees (any part of a day counts as 1 full day; staff pay no usage fee)
    minBillableDays: 1,
    staffPaysUsageFee: false,
    dailyUsageFees: Object.freeze({
        Laptop: 0.00,
        Camera: PARAMS.cameraFeePerDay, // Referenced from PARAMS so P4 lives in one place
        Projector: 40.00
    }),

    // BR8, BR9 & BR10: Percentage rates applied to replacement value
    depositRates: Object.freeze({
        Laptop: 0.00,
        Camera: 0.10,
        Projector: 0.10
    }),
    lateFeeCapRate: 0.50,
    damageChargeRate: 0.20,

    // BR1: Valid categories and matching asset-tag prefixes
    categories: Object.freeze(["Laptop", "Camera", "Projector"]),
    assetTagPrefixes: Object.freeze({
        Laptop: "LAP-",
        Camera: "CAM-",
        Projector: "PRJ-"
    }),

    // Core statuses and options (Retired supports Feature F2)
    equipmentStatuses: Object.freeze({
        AVAILABLE: "Available",
        ON_LOAN: "On Loan",
        UNDER_MAINTENANCE: "Under Maintenance",
        SERVICE_DUE: "Service Due",
        RETIRED: "Retired"
    }),
    returnConditions: Object.freeze(["Good", "Fair", "Damaged"]),
    borrowerTypes: Object.freeze({
        STUDENT: "Student",
        STAFF: "Staff"
    }),
    loanStatuses: Object.freeze({
        ACTIVE: "Active",
        RETURNED: "Returned",
        OVERDUE: "Overdue"
    }),

    // Centralised keys for localStorage, sessionStorage, and cookie (Module 6)
    storageKeys: Object.freeze({
        equipment: "techlend_equipment",
        borrowers: "techlend_borrowers",
        loans: "techlend_loans",
        uiState: "techlend_ui_state",
        themeCookie: "techlend_theme"
    })
});