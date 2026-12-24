# alokin-jaywalker.com

One page: a pedestrian light made of glass, and a name.

Plain files, nothing to build. To look at it on your own computer:

    python3 -m http.server 8090

| File | What it does |
|---|---|
| `index.html`, `style.css` | the page and the name |
| `main.js` | starts everything, the camera, the name's colour |
| `programme.js` | what is shown when: grounds, moods, flicker, in random order |
| `lamp.js` | draws the lamp, its dots and the plain grounds |
| `road.js` | draws the asphalt |
| `gpu.js` | the little bit of WebGL 2 all of this needs |
| `img/` | the glass, ray-traced once and packed small |
| `font/` | Doto, only the letters of the name, under the SIL Open Font License (`OFL.txt`) |

Now and then the light turns signal red: only the figure first, then the whole lamp, in turns. It comes only where it stands out (`STANDS_OUT` in `programme.js`), never on the orange ground.

Click, tap or press space to go on. `?seed=7` always plays the same order. People who ask their device for less motion get one calm picture.

The strong flicker stays under the limits for flashing in WCAG 2.3.1. Please measure again after changing it.
