# The design

A dark room, and the family is the light in it. The page stays quiet so that people, handwriting and faces are the brightest things on it. Everything below serves that.

## Color

- The page is nearly black (`#06070a`) or paper (`#f9f8f5`). Panels sit one small step away. The names of the tones are at the top of `app/base.css`.
- **Four colors mean four grandparent lines, everywhere:** strand, name, pin, bar and heading. They come from `settings.json`, and `app/src/settings.js` mixes the tones each view needs. The root and the parents are neutral, because all lines meet in them.
- Evidence has its own colors, used only where it is named in words beside them.
- On paper the lines use their darker tones, so that small text can be read.

## Type

- Everything the app says is set in Helvetica Neue or Arial, regular and medium: names, titles, buttons and the story.
- Everything a record says is set in Instrument Serif: transcripts, quotations, and the covers of records without a scan. So a visitor can tell whose words they are reading.
- Sizes follow the width of the page. Words are sentence case, plain and short.

## Light and depth

- Strands pass over and under one another: the nearer one is brighter and throws a little shade.
- Glow marks what is chosen. When something is chosen the rest steps back rather than disappearing, so the visitor keeps their place.
- Records are shown as themselves. A record without a scan is set in type; it is never made to look old.

## Motion

- A move says where you went: the line you followed on the tree is the line you land on in the map, and Back returns to the same spot.
- One thing moves at a time, for less than a second, except the opening of a view.
- When nothing is happening nothing is drawn. A settled or hidden view asks for no frames.
- With reduced motion set, everything arrives at once and nothing is lost by it.

## Honesty

- Doubt has a look: solid and broken lines, filled and open pins, plain, quieter and slanted words. Each comes with the words for it.
- Numbers agree. Every count comes from one place in the code, over the same people, each counted once.
- When a filter hides the chosen person, the view says so and offers the way back. It never swaps in someone else.

## Layout

- The shape of the page decides, not the device: phone, phone on its side, tablet upright, desk. On a phone a profile is a sheet that follows the finger; on a desk it stands beside the picture.
- The picture gets the page. Controls stay at the edges, and there are few.
- Every control is at least 40 pixels, shows keyboard focus and has a name for screen readers.

## Speed

- Aim for 4 milliseconds of work a frame. Text drawn on a canvas at changing sizes is the slowest thing there is: draw it once and move the picture of it.
- Nothing off the screen is worked on, and nothing is allocated or measured inside a frame.

## Trying a change

Look at it with the demo, on a phone and at a desk, dark and light, with a person chosen and with none. Then ask of each thing you added whether the page is better without it.
