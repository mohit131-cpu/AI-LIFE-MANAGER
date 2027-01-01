
# AI LIFE MANAGER

Your Personal AI Operating System.

## Vision
A smart personal assistant that manages daily tasks, projects, time, goals and productivity.

## Core Modules
- AI Voice Commands
- Smart Task Management
- Intelligent Daily Scheduling
- Project and Client Management
- Personal Goal Tracking
- Productivity Analytics
- Reminders and Notifications
- Offline Mode and Data Backup

## Technology
- React
- TypeScript
- Vite
- Local-first Storage
- Progressive Web App

## Goal
Build a private, intelligent and zero-cost personal life management application.


## Optional Gemini AI gateway
The browser calls a server-side Cloudflare Worker; never place a Gemini API key in the frontend. See `workers/gemini-gateway/README.md` for setup. AI requests require internet access and may consume paid Gemini quota.

## Optional cross-device sync
Local IndexedDB remains the primary device database. To sync between devices, deploy the Cloudflare Durable Object worker in `workers/sync-gateway`, set a long random `SYNC_ACCESS_TOKEN` secret, and enter the same Worker URL and token in Settings on each device. See that worker's README for security, deployment and conflict-resolution details. Sync uses revision checks and does not silently merge divergent snapshots. The token is a bearer credential stored in each browser; keep it private. Cloud snapshots are not end-to-end encrypted.

## Proactive automation
LifeOS can surface overdue tasks, stale in-progress work, approaching goal deadlines, a Sunday weekly review and a suggested next focus. These signals are deterministic and based on task and goal data already stored locally. Notifications require browser permission and the app to remain open.
