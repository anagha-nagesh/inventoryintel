# Costume Inventory Intelligence Lab

**Live Demo:** [anagha-nagesh.github.io/inventoryintel](https://anagha-nagesh.github.io/inventoryintel/)

A browser-based inventory analytics and retrieval simulation tool built to turn existing apparel and costume catalogs into actionable insights. Designed to use standard Airtable CSV exports without modifying the source database, the app audits data quality, maps multi-level storage hierarchies, and models how cleaner inventory records reduce retrieval time.

![Costume Inventory Intelligence Lab Dashboard](preview.png)

---

## Key Features

### 1. Data Import & Schema Mapping
* **Custom CSV Parser:** Handles automatic delimiter detection (`,`, `;`, `\t`), quoted fields, blank-row skipping, and ragged-row reporting.
* **Smart Column Mapping:** Auto-matches exported columns to six core inventory fields (`Item ID`, `Category`, `Size`, `Color`, `Condition`, `Location`) or reconstructs multi-column locations (`Building → Room → Rack → Section`).
* **Hierarchy Detection:** Automatically identifies nested location delimiters (`>`, `→`, `/`, `|`, etc.) and flags incomplete or ambiguous location strings.

### 2. Item Retrieval Simulator
* **Step-by-Step Workflow Model:** Simulates a 5-stage retrieval process for any selected item using user-controlled time assumptions (database search, travel, incomplete location, ambiguous/duplicate ID, and incomplete description penalties).
* **Scenario A vs. Scenario B Comparison:** Models hypothetical data-cleanup initiatives (filling missing locations, standardizing conventions, resolving duplicate IDs, completing descriptions) at adjustable completion rates to quantify potential retrieval-time reductions.
* **Methodological Guardrails:** Clearly separates actual uploaded records, calculated metrics, and modeled estimates—refusing to invent retrieval times for items lacking usable location data.

### 3. Inventory Analytics Dashboard
* **Interactive Cross-Filtering:** Custom, zero-dependency SVG visualizations (horizontal/vertical bars, stacked completeness bars, grouped comparisons, histograms, and workflow diagrams) with click-to-filter interactivity.
* **Data-Quality Auditing:** Computes a customizable completeness score, flags placeholder entries (`N/A`, `TBD`, `unknown`), detects duplicate IDs, and surfaces capitalization/spelling variants with record-level inspection tables.
* **Exportable Reports:** Generates four downloadable CSV reports (filtered records, data-quality audit, analytics summary, and retrieval simulation results) plus a print-ready summary view.

### 4. Research & Methodology
* Grounds the analytical framework in warehouse operations and inventory accuracy literature (DeHoratius & Raman, de Koster et al., Gu et al., Boysen et al., and GS1 standards) and dynamically generates data-backed findings and operational recommendations from the active dataset.

---

## Privacy & Data Governance
* **100% Client-Side:** Imported CSV files are processed strictly in memory inside the user's browser tab. No data is transmitted to external servers, APIs, or databases.
* **Automated PII Exclusion:** Columns matching personal or sensitive patterns (e.g., performer, borrower, contact, email, phone, notes) are automatically excluded on import and never displayed or exported.
* **Safe Exports:** CSV exports neutralize leading spreadsheet formula characters (`=`, `+`, `@`, `-`) to prevent CSV injection.
* **Synthetic Demo Mode:** Loads a labeled 260-record synthetic demonstration dataset by default so visitors can explore all features immediately without uploading a file.

---

## Architecture & Tech Stack
Built with vanilla **HTML5**, **CSS3**, and **JavaScript (ES6+)** with no external runtime dependencies or build step:

| File | Responsibility |
| :--- | :--- |
| `index.html` | Application shell, semantic layout, and Open Graph metadata |
| `core.js` | Pure-function data engine (CSV parsing, schema mapping, hierarchy detection, stats, retrieval model, and synthetic data generator) |
| `charts.js` | Custom, accessible SVG charting library with keyboard and click-to-filter support |
| `app.js` | Hash-based routing, UI state management, interactive controls, and CSV export handlers |
| `research.js` | Dynamic research paper, literature synthesis, and evidence-linked recommendations |
| `style.css` | Editorial design system with responsive layout and print stylesheet |

---

## Running Locally
Because the project uses no build tools or external dependencies, you can run it directly:

1. Clone the repository:
   ```bash
   git clone [https://github.com/anagha-nagesh/inventoryintel.git](https://github.com/anagha-nagesh/inventoryintel.git)
