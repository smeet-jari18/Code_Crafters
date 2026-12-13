# Accessibility

Implemented and verified:
- **Semantic HTML** + correct heading hierarchy.
- **Keyboard navigation** across the app; visible focus indicators; **focus trap** in dialogs.
- **Accessible dialogs:** `role="dialog"`, `aria-modal`, labelled; Escape closes; focus restored
  to the trigger on close.
- **Screen-reader announcements:** `aria-live` for toasts/status; labels on all controls.
- **Contrast ≥ 4.5:1** for text; both light and dark themes readable.
- **Non-color status indicators:** Confirmed / Unclear / Missing always pair colour with an icon
  and a word — never colour-only.
- **Keyboard-accessible annotation explanations** (not hover-only).
- **`prefers-reduced-motion`** and an in-app reduce-motion setting disable non-essential animation.
- Meaningful error and empty states.

Manual keyboard/screen-reader pass is on the pending checklist (see TESTING.md —
"implemented but not fully verified").