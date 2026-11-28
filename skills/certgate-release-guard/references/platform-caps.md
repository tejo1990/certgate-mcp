# CertGate Hard Platform Certification Ceilings

| Platform | Authority | VRAM Cap | System RAM Cap | OTA / Package Cap | Shader Variant Cap | Warn Ratio |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: |
| `PS5` | Sony TRC | 12,288 MB | 12,288 MB | 102,400 MB | 50,000 | 85% |
| `XBOX_SERIES` | Xbox XR (Series S Parity) | 8,192 MB | 8,192 MB | 102,400 MB | 50,000 | 85% |
| `SWITCH` | Nintendo Lotcheck | 3,200 MB | 3,200 MB | 16,384 MB | 15,000 | 85% |
| `IOS` | Apple App Store OTA | 2,048 MB | 2,048 MB | **200 MB** | 10,000 | 85% |
| `STEAM_DECK` | Valve Steam Deck Verified | 11,264 MB | 11,264 MB | 65,536 MB | 35,000 | 85% |

## Localization Expansion Ceilings (vs `en`)

- `de` / `ru`: `1.35x`
- `fr` / `es` / `it` / `pt-BR`: `1.25x`
- `ko` / `ja`: `1.15x`
- `zh-Hans` / `zh-Hant`: `1.00x`
- Hard UI `maxChars` always overrides relative expansion ratios with `CRITICAL` severity.
