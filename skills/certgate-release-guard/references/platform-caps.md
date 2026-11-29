# CertGate Platform Hardware & OTA Budget Ceilings

Console and handheld targets use **Unified Memory** architectures where GPU (VRAM) and CPU (RAM) draw from one shared physical pool. CertGate enforces **both** the combined `Unified Memory (VRAM + RAM)` ceiling and conservative per-pool ceilings.

| Platform | Authority | Unified Memory Cap (`VRAM + RAM`) | VRAM Sub-Pool Cap | RAM Sub-Pool Cap | OTA / Package Cap | Shader Variant Cap | Warn Ratio |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `PS5` | Sony TRC | **12,800 MB** | 10,500 MB | 6,000 MB | 102,400 MB | 50,000 | 85% |
| `XBOX_SERIES` | Xbox XR (Series S Parity) | **8,000 MB** | 5,750 MB | 3,500 MB | 102,400 MB | 50,000 | 85% |
| `SWITCH` | Nintendo Lotcheck | **3,200 MB** | 2,400 MB | 2,048 MB | 16,384 MB | 15,000 | 85% |
| `IOS` | Apple App Store (Default Cellular OTA Prompt) | *Jetsam per-pool* | 2,048 MB | 2,048 MB | **200 MB*** | 10,000 | 85% |
| `STEAM_DECK` | Valve Steam Deck Verified | **14,000 MB** | 10,000 MB | 10,000 MB | 65,536 MB | 35,000 | 85% |

*\*Base PlayStation 5 exposes ~12.5 GB (`12,800 MB`) of its 16 GB GDDR6 pool to games (~3.5 GB OS reserve). `iOS 200 MB` (`IOS-OTA-200`, severity `STUDIO_RELEASE_GATE`) reflects Apple's default App Store cellular download prompt threshold (`Ask If Over 200 MB`)—not an App Store 4 GB hard submission rejection cap, but a critical mobile UA install-conversion budget gate.*

## Localization Expansion Ceilings (vs `en`)

- `de` / `ru`: `1.35x` *(German expands +20–35% by character count; Russian expands +15–25% with wider Cyrillic glyph metrics, conservatively modeled at 1.35x)*
- `fr` / `es` / `it` / `pt-BR`: `1.25x`
- `ko` / `ja`: `1.15x`
- `zh-Hans` / `zh-Hant`: `1.00x`
- Hard UI `maxChars` always overrides relative expansion ratios with `CRITICAL` severity.
