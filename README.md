# Motion Clicks Project Manager

A minimal, local-first task planner and time tracker for Motion Clicks.

## What it does
- Plan editing, shooting and other tasks by date and optional time.
- Add a project/client name and optional notes.
- Start and finish a task to record exact timestamps and elapsed duration.
- Optionally log breaks or unplanned time to separate it from focused work.
- Review completed task and time records by month. Past records remain saved locally.
- Responsive installable PWA with offline application shell.

## Data
Task records are stored in the browser's IndexedDB on the current device. Export/backup and cross-device sync are not currently provided. Clearing browser site data can remove local records; do not clear site data if you need the history. Use the same device/browser profile to see the same records.

## Development
- `npm install`
- `npm run dev`
- `npm test`
- `npm run build`
