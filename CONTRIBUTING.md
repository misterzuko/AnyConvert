# Contributing to AnyConvert

Thank you for your interest in contributing to **AnyConvert**! Whether you are reporting a bug, suggesting a new converter, improving documentation, or submitting code, your help is always appreciated.

This guide follows standard open-source practices to keep contributing simple and straightforward.

---

## Code of Conduct

Please treat everyone in the community with respect and kindness. Keep discussions constructive, welcoming, and focused on the project.

---

## Ways to Contribute

### Reporting Bugs

If you encounter a bug, please open an **Issue** on GitHub:

1. **Search existing issues** first to make sure the problem has not already been reported.
2. **Provide helpful details**:
   - A clear title and description of the issue.
   - Steps to reproduce the bug.
   - Expected behavior vs. actual behavior.
   - File format/size involved (if applicable) and your browser/OS version.
   - Screenshots or console errors, if any.

### Suggesting Features or New Converters

Have an idea for a new file format, conversion pair, or UI improvement? Open an **Issue** describing:

- What you would like to add or improve.
- Why it would be useful for users.
- Any relevant browser-side libraries or Web APIs, if known (remember: all conversions must run 100% locally in the browser).

### Contributing Code or Documentation

Want to fix a bug, add a converter, or improve the docs? Follow the setup and Pull Request workflow below.

---

## Local Development Setup

### Prerequisites

- **Node.js** (LTS recommended) and **npm**
- **Git**

### Setup Steps

1. **Fork** the repository on GitHub and **clone** your fork:

   ```bash
   git clone https://github.com/misterzuko/AnyConvert.git
   cd AnyConvert
   ```

2. **Install dependencies**:

   ```bash
   npm install
   ```

3. **Start the development server**:

   ```bash
   npm run dev
   ```

### Useful Commands

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the Vite development server |
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm test` | Run unit and integration tests with Vitest |
| `npm run build` | Type-check and build the production bundle into `dist/` |
| `npm run preview` | Preview the production build locally |

---

## Pull Request Workflow

1. **Create a new branch** from `main`:

   ```bash
   git checkout main
   git pull origin main
   git checkout -b feat/your-feature-name
   ```

   Common branch prefixes: `feat/`, `fix/`, `docs/`, `refactor/`, `test/`.

2. **Keep your changes focused**: One bug fix or feature per Pull Request makes review much faster and easier.

3. **Write or update tests**: Place test files next to the source files (`*.test.ts` or `*.test.tsx`).

4. **Verify everything passes** before pushing:

   ```bash
   npm run typecheck
   npm test
   npm run build
   ```

5. **Commit and push** your branch with clear, concise commit messages:

   ```bash
   git push origin feat/your-feature-name
   ```

6. **Open a Pull Request** targeting `main`:
   - Briefly explain **what** changed and **why**.
   - Reference any related issue (e.g., `Closes #12`).
   - Include screenshots for UI changes.

---

## Project Guidelines

To keep AnyConvert aligned with its core goals, please follow these basic rules:

- **100% Client-Side & Privacy-First**: All file processing must happen locally in the browser. Do not add file uploads, telemetry/analytics, or external runtime requests (e.g., external fonts, CDN icons, or third-party scripts).
- **Multi-Language Support**: Any new "User Interface" text must be added to all supported dictionaries in `src/i18n/` (`en`, `id`, `ru`, `hi`, `fil`, `zh`, `ja`, `de`).
- **Modular Structure**: New converters should follow the existing registry and module pattern (`src/data/converters.ts` and `src/module/`).
- **Final Change Check & Update Summary**:
  - For **every change** made to this application, you **must ask** whether the change is a **final change** (ready to release / ship to users).
  - If **yes**, automatically generate a **short, direct, no-fluff list of what was updated**, written in **all supported languages** (`en`, `id`, `ru`, `hi`, `fil`, `zh`, `ja`, `de`):
    - Update `highlights` for every supported locale (plus `version` and `releaseDate`) in `src/data/releaseNotes.json`.
    - Keep `version` in `package.json` aligned when releasing a new version.
    - Match the number of items to the actual scope of the change: **1 main change = 1 item**. Never pad with generic filler.
    - Each item must state the core context directly (e.g., `"Fixed PDF export bug"` / `"Perbaikan bug ekspor PDF"`).

---

## License

By contributing to AnyConvert, you agree that your contributions will be licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)**. See [LICENSE](./LICENSE) for details.
