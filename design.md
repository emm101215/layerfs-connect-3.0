# Design: LayerFS Connect

Owner direction, 2026-12-31. One light theme for Projects, Storage, Activity, Settings, Project tabs
and Session detail. Projects are stacks of plates, one plate per saved version, and
History opens one stack beside a timeline that can be dragged back to any moment. Storage is the
same stack with a plate per Store, as thick as the Store is big.

## Layout and information

- No boxes inside boxes, nested cards or spare divider lines.
- No slogans, subtitles, secondary labels or explanatory copy.
- Alignment and spacing show the hierarchy.
- Everything that is not a stack is a list of plain lines: no tables, frames or column headings.
- A line says one thing. Pressing it opens the rest in place, or goes to the page it is about.
- A state is said only when something is wrong or under way, as an icon and a word. Ready, OK and
  Success go without saying; Unknown never does.
- What a page is about is behind the `i` in its header; filters, grouping, sorting and refresh are
  behind one icon.

## Color and space

- Reference: the restraint of apple.com.
- About 90% of the area is black, white and gray; about 10% is one accent (`--primary`) for the main
  action or the key figure.
- No gradients, high-saturation or neon colors, or heavy shadows.
- Red, amber and green appear only for errors, warnings and diffs, always with an icon or words.
- Titles are heavier and darker, body text lighter. Padding and margins are 1.5 times the usual.

## Type, grid and icons

- Geist everywhere; Geist Mono for code and identifiers.
- Titles 18px at 600 or 700. Body 16px or 14px at 400 or 500.
- Main text `#181818`, secondary text `#6A6A6A`.
- Every spacing value is a multiple of 4px.
- Corner radius from 8px to 40px, by component size and level.
- Reicon icons through `components/icons.tsx`: 18px glyph, 1.5px line, 24px transparent box.

## Interaction

- Secondary actions appear on hover, focus, nearby scrolling or once the area is in use.
- Multi-level desktop menus have an open delay, a close delay and a safe triangle between the
  pointer and the submenu's near edge.
- Visible keyboard focus; reduced motion is respected; transitions run 150 to 250ms, and things that
  cross the page take up to half a second.

## Continuity

When a state changes, what the reader pressed does not vanish and come back. It becomes the next
state, so it stays clear where they came from and where they are.

- Navigation: a line's name becomes the page's title and the old title the back button; going back
  runs the same way in reverse. While scrolling, the title folds into the top bar.
- Card: a plate opens into what it holds, a Store into its projects and a project into its versions,
  and closes along the same path.
- Search: the field stays, matches travel up, the rest fade where they stood.
- Chart: the small bar beside a Store's name grows into the wide one on its page.
- Menu: menus unfold from their button; a new item drops into its place and the others make room.
- Tab bar: the chosen capsule stretches to the next tab, then settles.
- What is already known is drawn at once. Two pages that show the same thing have no loading state
  between them, and a page the reader returns to is as they left it.
- Whatever follows a finger, a pointer or a wheel is one number on a spring, never a transition of
  fixed length.

## Acceptance

Judge the rendered page in a browser, not computed values: check alignment, wrapping, space and
overlap.

## Tokens

`src/renderer/src/tokens.css` holds the palette, `styles.css` the Tailwind mapping and type, and
`cindy-theme.css` the shared surface rules. Token names were adapted from makecindy/cindy
(Apache-2.0, Copyright 2026 XD Inc.). No Cindy logo or artwork is bundled.
