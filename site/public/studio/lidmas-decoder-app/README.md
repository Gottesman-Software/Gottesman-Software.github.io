# LiDMaS+ live decoder (static page)

Copied from `ui/web` in [Gottesman-Software/lidmas_cpp](https://github.com/Gottesman-Software/lidmas_cpp)
at commit `416d4c0`. Do not edit these files here; change them in `lidmas_cpp` and copy again:

    index.html  style.css  app.js  analysis.js  live.js
    data/shots.json
    engine/lidmas_engine.js  engine/lidmas_engine.wasm

`engine/` is the LiDMaS+ C++ engine compiled to WebAssembly (`ui/web/engine/build.sh` in `lidmas_cpp`).
The page loads three.js from cdn.jsdelivr.net.
