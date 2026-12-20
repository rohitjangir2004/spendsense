# SpendSense — Expense Tracker

A responsive expense tracker with budgets, charts, recurring transactions and smart insights. Installable as an app and usable offline.

**Live demo:** https://rohitjangir2004.github.io/spendsense/

![SpendSense screenshot](screenshot.png)

## Features

- Dashboard with total balance, monthly income, expenses and savings rate
- Category breakdown chart and 6-month income vs expense chart
- Add, edit and delete transactions, with Undo
- Search, filter by type or category, and sort
- Monthly budgets with progress bars and warnings
- Recurring transactions (rent, subscriptions, salary) added automatically each month
- Smart insights: top category, biggest expense, daily average, month-end estimate
- Export to CSV, JSON backup and import
- Installable PWA that works offline

## Tech stack

- HTML, CSS, JavaScript (no frameworks)
- Canvas API for charts
- localStorage for data
- Service Worker and Web App Manifest (PWA)

## How it works

All data stays in your browser. Inputs are validated before they are saved, and imported files are checked before use. Text is added to the page with `textContent` (never `innerHTML`), and CSV exports are protected against spreadsheet formula injection.

## Run locally

1. Download or clone this repository.
2. Open the folder in VS Code and start it with the Live Server extension (or open `index.html`).

## Roadmap

- Login and a Node.js + SQL backend to sync data across devices
- Android app

## About

I built this while learning web development, with AI tools guiding me. The real learning came from debugging each problem and understanding why the fixes work.

**Rohit Kumar Jangir** — BCA student  
[GitHub](https://github.com/rohitjangir2004) · [LinkedIn](https://www.linkedin.com/in/rohit-kumar-jangir-383549395/)
