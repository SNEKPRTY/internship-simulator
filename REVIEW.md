# Independent review

Read the requested outcome and inspect the current diff independently of the implementation summary.

## Evidence

- Checks show which commands passed for this revision.
- Review judges whether the change solves the problem and what could break.
- Trace the affected paths and reproduce the behavior on the current preview.
- State what you could not verify and why.

## Decisions

- Block incorrect behavior, security or privacy failures, data loss, broken accessibility and missing coverage for material risks.
- Record optional polish and unrelated cleanup as follow-ups.
- Report each finding in this format.

`file:line | blocking or follow-up | evidence | expected behavior | fix`

## Experience

- Apply the “drunk grandma” test. Can a first-time user tell what happens next from the plain words on screen?
- Compare the preview with approved mockups on real devices and record screen sizes and screenshots.

- Play the opening minute cold and assess onboarding, control feel and feedback.
- For input or menu changes, complete separate keyboard-only and gamepad-only walks.
- Mute audio and verify that cues, visual hierarchy and HUD text remain readable.
- Accept golden diffs only for approved visual changes. Label real-device and emulation evidence separately.

## Re-check

Have an independent reviewer reproduce each blocker on the original revision and repeat the same steps on the fix. Check for regressions and identify the reviewed commit before clearing it.
