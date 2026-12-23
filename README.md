# Tuk Tuk Cake Panic

A funny, bright 3D browser game prototype: drive a tuk-tuk with a tall
3-tier wedding cake on the roof down one short road to the wedding venue.
Drive gently or the cake wobbles, sheds tiers… and it's game over.

Built with **Three.js + Vite (plain JavaScript)**. Every model, texture and
sound is generated in code from Three.js primitives — no downloads.

**This step is single-player only.** The input system is already built so
up to 4 friends can later share one tuk-tuk (one person steering, one on
the gas, one on the brake, one on the horn).

---

## Run it on your PC

```bash
npm install
npm run dev
```

Then open **http://localhost:5173** in your browser.

Production build (also a good error check):

```bash
npm run build      # outputs dist/
npm run preview    # serves dist/ at http://localhost:4173
```

## Test it on your phone

The dev server listens on `0.0.0.0`, so your phone can reach it over Wi-Fi:

1. Start the game on your PC with `npm run dev`.
2. Find your PC's local IP address:
   - **Windows:** open Command Prompt, run `ipconfig`, look for IPv4 (e.g. `192.168.1.42`)
   - **Mac:** System Settings → Wi-Fi → IP address, or run `ipconfig getifaddr en0`
   - **Linux:** run `ip addr` or `hostname -I`
3. On your phone (same Wi-Fi network!), open `http://<your-pc-ip>:5173`
   e.g. `http://192.168.1.42:5173`
4. If it won't load, your firewall is probably blocking Node — allow it
   (private network) when Windows/macOS asks, or add an inbound rule for
   port `5173`.

Tips: rotate the phone to landscape for the widest view (portrait works
too — controls adapt). Touch buttons support true multi-touch: hold **GAS**
with one thumb, steer with the other, and tap **HORN** at the cow, all at
once.

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Gas | `W` / `↑` | GAS button (bottom-right) |
| Brake / reverse | `S` / `↓` | BRAKE button (bottom-right) |
| Steer | `A` `D` / `←` `→` | ◀ ▶ buttons (bottom-left) |
| Horn | `Space` | HORN button |
| Restart | `R` | pause menu / buttons |
| Pause | `Esc` / `P` | pause button (top-right) |

**Beep at the cow** — honking near it makes it jump and hurry off the road.

## How to play

- Deliver the cake through the **WEDDING** gate at the end of the road
  (≈650 m, about 60–90 seconds).
- The cake is a spring-damper simulation driven by acceleration, braking,
  cornering, bumps and potholes. Lean too far (red vignette + shaking HUD)
  and the top tier flies off. Lose all 3 tiers → game over.
- Watch out for: the **cow** crossing (z −150 m), the **pothole**
  (z −285 m, right lane), and the **speed bump** (z −430 m).
- Winning with all 3 tiers quickly earns 3 stars. **Next Level** makes
  the cow faster every level.

## Project structure

```
index.html                  shell page (UI is built by JS)
src/
  main.js                   entry point
  strings.js                EVERY player-visible text lives here
  style.css                 all UI styling (HUD, screens, touch buttons)
  input/
    InputState.js           the one shared input state (merge rules inside)
    KeyboardControls.js     keyboard → writes 'keyboard' source
    TouchControls.js        multi-touch buttons → writes 'touch' source
  audio/
    SoundFX.js              all sounds synthesised with WebAudio (no files)
  world/
    models.js               tuk-tuk, cake, cow, houses, venue… from primitives
    Level.js                road layout, scenery chunks, the 3 obstacles
  game/
    Game.js                 orchestrates renderer, states, camera, collisions
    VehicleController.js    arcade driving physics (reads only InputState)
    CakeWobble.js           per-tier spring-damper cake physics
    Effects.js              exhaust, dust, confetti, dropped-tier debris
  ui/
    UI.js                   DOM screens/HUD built from strings.js + SVG icons
```

### Multiplayer-ready input (next step)

Steering, gas, brake and horn are separate modules that only **write**
into the shared `InputState`; gameplay only **reads** the merged values.
For the future 4-player mode, each friend gets an adapter that writes
their own source id (e.g. `player1-steer`, `player2-gas`) — no gameplay
code changes needed. Merge rules: steering sums (clamped), gas/brake take
the max, horn is “any”.

### Performance notes (low-end phones)

- Scenery is chunked into 85 m segments; only chunks near the tuk-tuk draw.
- Shared/cached geometries and materials; instanced road markings & fences.
- One 1024px shadow map that follows the vehicle.
- Adaptive resolution: if FPS drops, pixel ratio steps down automatically.
- Chunky but lightweight: the whole 3D world is a few hundred KB of code.

## Development checks used during the build

- `npm run build` — must pass clean.
- Node simulations of the vehicle (top speed, obstacle triggers, run time)
  and the cake springs (braking/turning/bump thresholds) so emergency
  braking is scary but survivable, while reckless driving drops tiers.
