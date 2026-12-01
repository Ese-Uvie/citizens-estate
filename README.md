# Citizens

An interactive 3D essay about the post-war council estate, built around the
Heygate in Walworth. You walk a modelled estate through the seasons and open
essays on planning, community, economy, time and memory. Each essay changes
the scene as you read.

Built with [Three.js](https://threejs.org) and [Vite](https://vitejs.dev).

## Running it

```sh
npm install
npm run dev
```

`npm run build` writes a static site to `dist/`.

## Backing track

The site loops an optional ambient track from `public/backing-track.mp3`.
It isn't in the repo because it's a commercial recording. Put any mp3 at that
path to hear one. Without it, the site still plays its generated wind, rain
and street sound.

## Layout

- `src/main.js`: scene setup and the main loop
- `src/estates.js`, `plaza.js`, `urban-context.js`, `commons.js`: the estate model
- `src/seasons.js`, `weather.js`, `lighting.js`, `audio.js`: atmosphere
- `src/essay-*.js`, `essays.js`: essay text and the scene changes tied to each one
- `essays/`: the essay drafts

## Licence

Code is MIT (see `LICENSE`). The essays are © Ese Adjara, all rights reserved.
