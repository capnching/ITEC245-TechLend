# TechLend: Campus Equipment Loan and Maintenance System

ITEC 245 Final Integrated Project, COSTAATT
**Student:** Matthew Chin Ching (00085828)
**Lecturer:** Stacy Kim Williams

TechLend is a browser app for the campus Equipment Desk Officer to lend laptops, cameras and projectors, settle fees, monitor overdue loans and track maintenance. It uses HTML5, CSS3 and JavaScript (ES6+), with no frameworks, libraries or server-side database.

**Git repository:** [ITEC245-TechLend GitHub Repository](https://github.com/capnching/ITEC245-TechLend)

## How to run

1. Unzip the project folder.
2. Open `index.html` in a current version of Chrome, Edge or Firefox. A local server such as VS Code Live Server also works.

Sample data (12 equipment items, 6 borrowers, 4 loans) loads on first run. **Reset Sample Data** restores it and clears saved changes. Data saved when opening the file directly is kept separately from data saved through a local server.

## Personalised parameters

Last digit of Student ID: **8**

| Parameter | Meaning | Value |
|---|---|---|
| P1 | Maximum student loan length | 6 days |
| P2 | Late fee per day | 10.00 TTD |
| P3 | Service interval | 5 completed loans |
| P4 | Camera fee per day (students) | 20.00 TTD |

These are set in `js/config.js`.

## Features

- Register, edit and delete borrowers, and record payments
- Add and retire equipment
- Issue loans with eligibility checks, and return them with a settlement breakdown
- Search, filter and sort equipment
- Overdue monitoring, re-checked every minute (Timer API)
- Maintenance and service workflow
- Dashboard and reports
- Light and dark theme

## Project structure

```
index.html
README.md
css/styles.css
js/config.js       Parameters and shared rules
js/models.js       Classes and loan reference closure
js/storage.js      Sample data, localStorage, sessionStorage, cookie
js/validation.js   Form validation and regular expressions
js/ui.js           Rendering and accessible feedback
js/app.js          State, events and overdue timer
docs/              Report and presentation (PDF)
```

## Known issues and limitations

- Data is stored in one browser on one computer, with no sync or backup.
- The email check accepts addresses without a dot in the domain, such as `name@localhost`.
- A damaged return on a service-interval loan goes to Under Maintenance instead of Service Due. The next service is then due 5 loans later.
- An earlier success message can stay on screen for a few seconds after a form is rejected.
- Receipts and reminders (optional F9) are not included.

## Acknowledgements

| Source | What I used it for |
|---|---|
| ITEC 245 class notes and demos | Closure, cookie helpers, form error handling |
| [Bro Code (YouTube)](https://www.youtube.com/watch?v=lfmg-EJ8gm4) |