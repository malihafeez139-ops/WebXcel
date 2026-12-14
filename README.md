# WebXcel — spreadsheets, rebuilt for the browser

**Live demo:** https://webxcel.runasp.net/login.php

WebXcel is a complete Excel-style spreadsheet that runs in any web browser. It has a formula engine written from scratch (200+ functions), charts, PivotTables, real-time co-editing between devices, and a built-in **web scraper** that imports tables, links, headings, text, images and meta tags from public web pages straight into a sheet.

> Muhammad Ali · Roll No. 2024-BS-CS-118 · BS Computer Science, 5th semester · The University of Faisalabad
> Web Technologies semester project · Supervisor: Mr. Hassan Abbas

## Screenshots

| Sign in | Dashboard |
|---|---|
| ![Sign in](docs/screenshots/F01_login.jpg) | ![Dashboard](docs/screenshots/F03_dashboard.jpg) |
| **Formulas** | **Web scraper** |
| ![Formulas](docs/screenshots/F07_formula_result.jpg) | ![Scraper](docs/screenshots/F11_scraper_imported.jpg) |
| **Charts** | **Share & live co-editing** |
| ![Chart](docs/screenshots/F12_chart.jpg) | ![Share](docs/screenshots/F14_share.jpg) |

## Features

- **Spreadsheet editor:** ribbon (Home, Insert, Page Layout, Formulas, Data, Scrape, Review, View, Appearance), formula bar, multiple sheets, undo/redo, keyboard shortcuts.
- **Formula engine:** 200+ functions, Excel operator precedence, autocomplete and argument hints, circular-reference detection.
- **Formatting:** fonts, colours, borders, number formats, merge/wrap, conditional formatting, data validation, Format as Table.
- **Charts & analysis:** 8 chart types, sparklines, PivotTables, sort, filter, remove duplicates, Goal Seek.
- **Web scraper:** 8 modes (tables, CSS selector, links, headings, text, images, meta tags, JSON API), with SSRF protection, robots.txt support, rate limits and caching. Scraped image URLs are shown as real pictures with `=IMAGE()`.
- **Collaboration:** share with owner/editor/viewer roles, a read-only public link, real-time co-editing (changes appear on other devices in about a second), version history, activity feed.
- **Accounts:** sign up, sign in, guest mode, Free/Premium plans and an admin panel.
- **Import/export:** CSV, TSV, JSON, XLSX, HTML, Markdown, and print to PDF.
- **Design:** light and dark mode, 8 accent themes, a responsive mobile layout and 8 templates.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | HTML5, CSS3, vanilla JavaScript (ES2020), Canvas 2D |
| Backend | PHP 8.3 (PDO, cURL, DOM, mbstring) |
| Database | MySQL 8 / MariaDB (InnoDB, utf8mb4) |
| Hosting | MonsterASP.NET (IIS 10, HTTPS) |
| Libraries | SheetJS (xlsx import/export, from CDN), Inter font |

## Project structure

```
WebXcel/
├── index.php, login.php, dashboard.php, editor.php, admin.php   ← pages
├── assets/                  ← FRONTEND
│   ├── css/app.css
│   └── js/  engine.js · model.js · grid.js · charts.js · editor.js · live.js · …
├── api/                     ← BACKEND (JSON API)
│   ├── auth.php  book.php  scrape.php  admin.php
├── includes/                ← BACKEND helpers (DB, session, CSRF)
├── sql/schema.sql           ← DATABASE
├── config.php               ← reads settings from .env
├── .env.example             ← copy to .env
├── docs/screenshots/
├── robots.txt, sitemap.xml
└── LICENSE (MIT)
```

## Installation (XAMPP / WAMP / any PHP 8 + MySQL)

1. Copy the `WebXcel` folder into `htdocs` (for example `C:\xampp\htdocs\webxcel`).
2. Start **Apache** and **MySQL** in the XAMPP control panel.
3. Open phpMyAdmin and import `sql/schema.sql` (this creates the `excel118` database and its tables).
4. Copy `.env.example` to `.env` and fill in your database user and password and an admin password.
5. Open `http://localhost/webxcel/login.php` and create an account, or click **Continue as guest**.
6. The admin account from `.env` is created automatically on the first page load. Sign in with it to open `admin.php`.

No XAMPP? Run `php -S localhost:8000` inside the folder (needs the `pdo_mysql`, `curl`, `dom` and `mbstring` extensions).

**Scraper SSL error on Windows:** download `https://curl.se/ca/cacert.pem` and set `SCRAPE_CA_BUNDLE` in `.env` to its path.

## Security

Passwords are hashed with `password_hash`, and sessions are HttpOnly. Every API call needs a CSRF token, and all SQL uses prepared statements. Sharing roles and Premium limits are checked on the server. The scraper only connects to public IP addresses and obeys robots.txt.

## License

MIT — see [LICENSE](LICENSE).
