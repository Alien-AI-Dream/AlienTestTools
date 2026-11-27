# Source Code Layout

`src` is the main functional source directory for the app.

## Why this layout works

- `main/` holds Electron app lifecycle and process wiring.
- `renderer/` holds browser UI code.
- `shared/` holds code shared by more than one runtime boundary.
- `renderer/tools/*` organizes each user-facing feature as its own module.

## Tool modules

- `code-compare`
- `fiddler`
- `json-compare`
- `json-formatter`
- `record-test`
- `request`
- `settings`
- `string-compare`

This keeps feature responsibilities clear while preserving the project’s existing runtime architecture.
