# Cost per config (generated)

Energy: estimate, 32.1p/kWh, 80 W idle, wall power NOT measured; additional = max(0,load-80) W x job wall time. Pence.

| config | attempts | accepted | hours | extra p/attempt @250/325/400 W | extra p/accepted @250/325/400 W | extra p per 8 h night @250/325/400 W |
|---|---:|---:|---:|---|---|---|
| B_vk | 11 | 11 | 1.34 | 0.67 / 0.96 / 1.25 | 0.67 / 0.96 / 1.25 | 43.66 / 62.92 / 82.18 |
| A_vk | 14 | 14 | 4.13 | 1.61 / 2.32 / 3.03 | 1.61 / 2.32 / 3.03 | 43.66 / 62.92 / 82.18 |
| C_vk | 10 | 2 | 1.11 | 0.60 / 0.87 / 1.14 | 3.02 / 4.35 / 5.68 | 43.66 / 62.92 / 82.18 |
| C_think | 5 | 2 | 0.35 | 0.38 / 0.54 / 0.71 | 0.94 / 1.36 / 1.78 | 43.66 / 62.92 / 82.18 |

OpenRouter simulation (offline; Glimmer example rates 0.30 fresh / 0.04 cached / 1.20 output USD per M; 1.278 USD/GBP; 5.5% card fee; no VAT/min-fee/FX). Tokens = cumulative over all tool turns, reasoning counted once. Recorded cache-read share comes from the LOCAL llama.cpp prompt cache and is not a hosted cache rate.

| config | attempts | fresh in | cache-read | output | recorded cache share | GBP+fee @0% | @50% | @90% | GBP+fee per accepted @50% |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| B_vk | 11 | 147503 | 4174545 | 187301 | 97% | 1.26 | 0.79 | 0.42 | 0.072 |
| A_vk | 14 | 181789 | 5842127 | 220671 | 97% | 1.71 | 1.06 | 0.55 | 0.076 |
| C_vk | 10 | 80963 | 2822323 | 127796 | 97% | 0.85 | 0.53 | 0.28 | 0.267 |
| C_think | 5 | 38962 | 1017291 | 68594 | 96% | 0.33 | 0.22 | 0.13 | 0.108 |
