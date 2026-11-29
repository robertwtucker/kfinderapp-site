/**
 * SPDX-FileCopyrightText: (c) 2024 Robert Tucker
 * SPDX-License-Identifier: MIT
 */

interface ImportMetaEnv {
  readonly PUBLIC_TELEMETRY_DECK_APP_ID?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
