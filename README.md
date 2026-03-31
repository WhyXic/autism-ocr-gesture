# Assistive Gesture Communication Prototype

This project is a basic working React + Vite prototype for a gesture-to-communication system designed for specially abled users.

## What it does

- Shows a live camera preview using the browser camera when permission is granted
- Translates common need-based gesture cards into spoken phrases
- Tracks recent communication history for caregivers
- Provides lightweight AI-style feedback based on urgency and repeated requests
- Lets caregivers add custom phrases for user-specific needs

## Run locally

```bash
npm install
npm run dev
```

## Notes

- The current version uses a gesture board to simulate recognition in a reliable way.
- The camera area is ready for future integration with hand-tracking or computer vision models.
- Voice output uses the browser Speech Synthesis API when available.
