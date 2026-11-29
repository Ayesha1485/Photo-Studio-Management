# Photography Studio Booking and Management System

CS 341 Database Systems, Fall 2026
Team: Ayesha Mansoor, Hiba Sohail, Tanisha

Built with **Node.js + Express** (server), **plain HTML/CSS/JavaScript** (pages) and **PostgreSQL** (database).


## 2. What each file does

```
Photography_Studio_Management/
├── server.js              starts the app, lists all API routes
├── db.js                  connects to PostgreSQL (reads .env)
├── .env                   DB password
├── routes/
│   └── customers.js       SQL queries for the Customers screen
├── public/                the pages the user sees
│   ├── common.js          top menu + helper functions used on every page
│   ├── style.css          shared look for every page
│   ├── index.html         Dashboard
│   └── customers.html     Customers screen
└── database/
    └── photography_studio_management.sql    full database script
```

How a screen works:
**HTML page** → calls `api('/api/customers')` → **routes file** runs the SQL → sends rows back → page draws the table.