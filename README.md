# Algorithm Arena: Dual Core

A stylish local 2-player arena game built with HTML5 Canvas and JavaScript.

## Run

Open `/Users/mo/Downloads/Project21/index.html` in your browser.

## Controls

- Player 1: `WASD` move, `G` shoot, `F` dash, `Q` spawn drone (costs energy)
- Player 2: `Arrow Keys` move, `L` shoot, `K` dash, `/` spawn drone (costs energy)
- Restart round: `Space`

## Advanced algorithms included

- Fixed-timestep deterministic simulation loop (`120 Hz`) for stable gameplay
- Spatial hash broadphase to accelerate entity collision checks
- A* grid pathfinding for autonomous hunter drones navigating around obstacles
