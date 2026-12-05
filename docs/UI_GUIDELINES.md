# Bespotted UI guidelines

Status: version 2 (November 2026). Canonical visual and interaction direction
for the mobile app, the web app, the public website, legal and support pages,
store graphics and product mockups. These rules describe the target system.
They do not claim that every existing screen already conforms.

The quality bar is a social product people already know how to use: X,
Facebook and T3 Code. Borrow their speed, density and predictability, not
their colors.

### Reference: T3 Code

T3 Code (`github.com/pingdotgg/t3code`, web app in `apps/web`) is the
reference for UI and UX quality: layout, density, settings, forms, states and
copy. When a screen has no rule here, look at how T3 Code solves the same
problem and follow that, in Bespotted tokens and colors. What to take from it:

- quiet surfaces: rows divided by thin lines, no decorative icon bubbles, no
  extra borders or shadows to make something look important;
- hierarchy from order and size, not color: the common thing is first and
  large, the rare thing is last or one level deeper;
- short labels, one plain description line only when the label is not enough;
- the control sits next to its label and shows the current value, so no
  separate "selected" text is needed;
- advanced, rare or risky options live in their own section or sub-page,
  never mixed into the basics.

## Product character

Bespotted is a local social network: people post about places near them and
meet there. It should feel as fast and obvious as the apps people use every
day, and calmer than them in tone.

Every surface should reinforce four qualities:

- local: nearby people, places and meetups are the content, the map is the
  context;
- fast: one tap or one key to the common action, no waiting without feedback,
  no decorative steps;
- human: copy is direct and warm, without gamification or exaggerated claims;
- dependable: states, actions and privacy consequences are explicit.

When visual polish conflicts with clarity, accessibility or native behavior,
clarity, accessibility and native behavior win.

## One system, different surfaces

The apps, website and store material share one identity and one component
language. Layouts adapt to the device.

- The mobile app is a 1:1 port of the web phone view: same layout, tokens and
  copy, with native gestures, back button and system dialogs.
- The web app follows web conventions: hover states, keyboard shortcuts, real
  links, text selection and a multi-column layout on wide screens.
- The marketing website may be more editorial. Its app previews must show the
  real rendered app.
- Legal, safety and support pages prioritize reading and trust over campaign
  styling.
- Store graphics simplify the same identity and must not promise UI the app
  does not have.

## Brand foundation

The official asset rules in `assets/brand/README.md` remain authoritative for
logo geometry and exports.

Core brand colors:

| Role | Value | Use |
| --- | --- | --- |
| deep navy | `#2F3654` | dark-theme surfaces and structure |
| saturated purple | `#4A18AE` | primary action, light-theme selection |
| light lavender | `#B39FEF` | dark and OLED accent, focus and selection |
| lavender mist | `#E8E9FA` | logo tile, light brand surface |

Semantic colors, the same meaning everywhere:

| Role | OLED value | Use |
| --- | --- | --- |
| meetup | `#F2B866` | meetup tags, meetup markers, meetup filters |
| park | `#7FC79B` | green places on the map and park filters |
| like | `#F4718F` | your own active "thanks", never decoration |
| danger | `#FFB4AB` | destructive actions and errors |

Purple is the only primary action color. Do not use color alone to
communicate state: pair it with an icon, label or shape. Amber meetup fills
always carry `--bs-on-meetup` text or a dark ring, because amber alone is too
light against the light theme and white marker borders. An amber icon or text
on a surface uses `--bs-meetup-strong`, a dark amber in the light theme.

### Themes

There are three themes: OLED, dark and light. OLED (black) is Bespotted's main
theme, for the apps and the operator panel: it is the simplest, it stands out
and it stays minimal. It is the default on first run on every surface, and new
work is designed and checked in it first. Dark and light are secondary.

- OLED: true black canvas, near-black raised surfaces (`#13131B`), quiet
  borders (`#22222E`), lavender accent.
- Dark: navy-led surfaces, never neutral grey.
- Light: lavender-tinted near-white canvas, white raised surfaces.

Maintain WCAG AA contrast (4.5:1 for text, 3:1 for meaningful non-text
controls) in every theme, checked on the final surface the text sits on,
including hover and pressed backgrounds. A filled button is identified by its
label, so the purple fill needs no 3:1 boundary against a black canvas, but its
label must pass 4.5:1 against the fill.

Do not add a new raw color to a feature when a token fits. Third-party sign-in
controls may keep provider-required colors and geometry.

## Web tokens

`webapp/src/styles/tokens.css` defines the color tokens once per theme under
`html[data-theme]` and the scale tokens once under `:root`. Feature CSS uses `var(--bs-*)` and never a raw value that a
token covers. The MD3 roles from `webapp/src/app/theme.tsx` (`--surface`,
`--primary` and so on) stay for existing screens until they migrate.

- Surfaces: `--bs-canvas`, `--bs-surface`, `--bs-surface-raised`,
  `--bs-surface-hover`, `--bs-glass` (controls floating over the map),
  `--bs-scrim`, `--bs-nav-current` (the current navigation pill).
- Lines: `--bs-border`, `--bs-border-strong`, `--bs-focus`,
  `--bs-panel-edge` (the wide-web panel's left edge; none in OLED).
- Text: `--bs-text-primary`, `--bs-text-secondary`, `--bs-text-tertiary`.
- Actions: `--bs-action-primary`, `--bs-action-primary-pressed`,
  `--bs-on-action-primary`, `--bs-accent`, `--bs-on-accent`.
- Focus: `--bs-focus-ring`, the one ring for every control.
- Semantic: `--bs-meetup`, `--bs-on-meetup`, `--bs-meetup-strong`,
  `--bs-park`, `--bs-like`, `--bs-danger`.
- Map notes, the same in every theme: `--bs-map-card`, `--bs-on-map-card`,
  `--bs-map-card-line`, `--bs-map-note-shadow`; map labels (place names,
  hints, the sources button), glass in the map's own tone (the Map setting,
  not the app theme): dark on a dark map, white on the light map
  (`html[data-map-tone="light"]` swaps in the `-light` set):
  `--bs-map-label`, `--bs-on-map-label`, `--bs-map-label-line`.
- Scale: `--bs-space-1` to `--bs-space-8`, `--bs-radius-*`, `--bs-font`,
  `--bs-text-*`,
  `--bs-duration-*`, `--bs-ease`, `--bs-rail-width`, `--bs-panel-width`,
  `--bs-target-min`.

The React Native app keeps its theme objects and should mirror these values by
role when its screens migrate.

## Typography

Use the platform system sans-serif everywhere in the product. Marketing may use
one restrained serif accent in large display copy only. The public website may
self-host Inter as its fallback where the platform font is not an Apple one.

| Token | Size / line / weight | Use |
| --- | --- | --- |
| `--bs-text-title` | 20 / 24 / 800 | panel and screen title |
| `--bs-text-section` | 17 / 22 / 700 | section title, display name on profile |
| `--bs-text-nav` | 12 / 16 / 400, primary color when current | web navigation rail labels |
| `--bs-text-body` | 15 / 20 / 400 | posts, replies, explanations, post metadata |
| `--bs-text-lead` | 17 / 24 / 400 | the open post's text |
| `--bs-text-button` | 15 / 20 / 600 | every button label |
| `--bs-text-label` | 13 / 16 / 600 | chips, tags |
| `--bs-text-caption` | 13 / 16 / 400 | place line, counts, secondary status |

Use sentence case. Use at most three weights on one surface. In post metadata
only the display name is bold. Do not solve weak hierarchy by making labels
bold: use order, size and the three text colors.

## Spacing, shape and elevation

Use a 4-point base and this spacing scale: `4, 8, 12, 16, 24, 32, 48, 64`.

- Standard gutter: 16.
- Post row padding: 12 vertical, 16 horizontal.
- Related items: 4 to 8 apart. Groups: 16 to 24. Sections: 32 or more.

Shapes:

- 8: tags, small media, compact controls;
- 12: inputs, map controls, menus;
- 16: post media and previews;
- 20: sheets and dialogs;
- full circle: avatars, post pins, icon-only buttons;
- full pill: navigation items, chips, search fields, buttons, the "Nowy wpis" button.

Lists are rows divided by a 1px `--bs-border` line, not stacks of floating
cards. Use elevation only for real stacking: a sheet over the map, a floating
map control, a menu or dialog. At most three perceived levels on one screen.

## Navigation and layout

The map is the canvas. The feed is a panel beside or over it. Both are always
one action away, and moving between them never loses scroll position or the
selected spot.

### Wide web (900px and up)

Three columns:

1. Navigation rail, `--bs-rail-width` wide, left: the logo mark, the home
   button (it closes panels, picks Okolica, drops the map area, scrolls the
   feed to the top, refreshes it and recenters on a known position), then
   Powiadomienia (count badge), Wiadomości (count
   badge, shown only while private messages are switched on) and Zapisane, each
   an icon in a pill with a short label under it; the current item's pill is
   filled `--bs-nav-current`. Up to five people the account follows come next
   as avatars, the one with the newest post first. A small accent dot marks
   someone with a post newer than the last time the account opened their
   profile. "Wszyscy" under them opens the full following list in the right
   panel. Signed out, or following nobody, the area is empty. At the bottom,
   Ustawienia (account, privacy, legal pages, sign-out) sits above the
   account avatar, which opens the profile, or a sign-in item when signed out
   (a neutral person icon; it opens the sign-in prompt, never Google
   directly). The Google mark is on the prompt's Google button and on the
   phone account menu's sign-in row ("Zaloguj się kontem Google"). Every
   rail label is one line, never broken inside a word, so all items share
   one height in both languages: the copy is chosen to fit ("Powiadomienia"
   is the widest, and the 108px rail leaves it about 8px on each side).
2. Map, flexible width. A search pill and the feed pills float at its top
   left. A round filled "+" button for a new spot sits above the locate
   button at its bottom right edge (not for a guest, see "Guests").
   Feed pills that do not fit beside the zoom buttons wrap to a second row. The
   map sources line sits at the bottom right; on a map too narrow for it in
   one line it moves left of the buttons.
3. Feed panel, `--bs-panel-width` wide by default, right: sticky header with
   the area title (it names the feed shown) and a one-line summary, then
   post rows. A 1px
   `--bs-panel-edge` line marks its left edge, which drags to resize it (the map keeps at least 360px), a round button just
   left of that edge, wholly on the map side so it never covers a row,
   toggles a wide reading width, double click resets it. The width is
   remembered per browser.

The nearby feed is ordered in three distance zones from the person: up to
300 m, up to 1 km, and farther. The zones have no headings, since every row
shows its distance and a heading over one or two posts only cuts the list up.
The two near zones show the newest post first, so the top of the feed changes
from day to day; the farther zone is nearest first. A searched area, another
category or an unknown location has no zones and stays nearest first. There are three
feeds, in this order: "Okolica", "Wydarzenia" and "Obserwowani". They
are one single choice: exactly one is selected, text only, with no icon and
no post count. Wide, they are pills over the map; on a phone, underline
`Tabs` in the sheet (see "Chips, tabs and badges"). A signed-out guest
follows nobody and has no "Obserwowani" feed. Saved posts have no feed: they open from "Zapisane" in the
rail, or on a phone from the account menu. Saved lists upcoming
saved events first, soonest at the top, each with its event tag and time, then
the other saved posts, newest save first. Expired posts are not listed. The
order is fixed when the list loads, so nothing moves while it is open. A saved
event with a start time sends one reminder about an hour before it starts (in
the notification list, and as a push where push is on); the Saved empty state
is "Nic jeszcze nie zapisano." with one hint line that says only this, no
toast or popup, no icon, no count caption and no refresh button. The empty
Obserwowani feed says "Brak wpisów od obserwowanych osób." with "Pokaż
okolicę". Farther posts need no
chip of their own: they come last in "Okolica".

With a mouse, the feed and the map follow each other: hovering a post row
grows its pin on the map, and hovering a pin or its note on the map
highlights its row and scrolls the list until that row is at the top. The last
rows get there too: the list adds empty room after its end for them, as much
as the scroll needs, and scrolling back up takes it away out of sight, so
nothing in view jumps when the hover ends. The feed, the group panel, Saved
and a profile's posts all work this way.

The feed starts anchored to the person's surroundings. Once they move the map
or search for a place, the feed and the pins follow the visible part of the map
by themselves, a moment after the map rests. There is no button to ask for it.
The feed shows no bar for it. The logo, the locate button and, on a phone, a
tap on a feed name go back to the surroundings.

The list follows the map as a calm change, never a reload:

- When the map comes to rest, the posts the map already holds in the new view
  show at once; the feed's own list completes them a moment later.
- A post that stays keeps its row, so its picture and reply preview do not
  load again. A new post grows in at its place, a post that left fades out,
  both in `--bs-duration-base` with `--bs-ease`, at once with reduced motion.
- An area list is nearest the center when it first loads. After that a pan or
  zoom only adds and removes posts: sorting again from every new center would
  reshuffle the whole list.
- A list at the top stays at the top. A scrolled list keeps the row the reader
  is on in place on screen. A row under the pointer or focused never leaves
  under them; it goes once they leave it.
- The list is never blanked or replaced by a loader while it changes. A slow
  load shows a thin line under the header after 400ms. The empty state shows
  only for a list that arrived empty.
- A zoom into an area whose list was complete (its page was not full) loads
  nothing, and a move too small to change the view asks for nothing.
- The refresh button, live posts and coming back to the tab change the list
  the same way. On a phone the card in view stays while its post is still in
  the feed.

The rules live in `webapp/src/features/map/feedListOrder.ts`, `feedRows.ts`
and `feedScrollAnchor.ts`.

Spot detail, profile, notifications and settings open in the right panel and
replace the feed with a back button. The composer opens in the right panel too,
in one step: the new post's pin is already on the map next to it and moves by
dragging it, clicking the map or "Moja lokalizacja" in the composer's place row.
The place row names the place the post goes to and follows the pin while it is
dragged; what the map shows meanwhile is under "Placing a post" in the map
language.

The composer shows only what most posts need: the place row, the avatar with
the text, the photo or video row with its preview, and the primary button,
pinned at the bottom.

The place row is one line, the same on a phone and a wide screen: a pin
icon, the place ("Trafi do: PWR" in a hub or a named place, else "Wybrany
punkt"), cut with an ellipsis, then one compact "Moja lokalizacja" icon button
with a tooltip. On a phone the pin and the name are one button with a small
pencil that lowers the sheet to move the pin ("Zmień miejsce" for screen
readers). How to move the pin lives on the map, in the pin's own note ("Tu
pojawi się wpis / Przeciągnij, żeby zmienić"), not in the form. The privacy
warning is one muted line under the row ("Inni zobaczą pin. Nie oznaczaj
niczyjego domu."): it shows until the person has published a post (a post of
theirs is on the map, or this browser saw one) and always on a bare point
outside any hub or named place; it has no info button. Screen readers get the
full instruction and warning as the row's description.

Under the text one row of option chips holds the rest, always the same chips
in the same order: "Wydarzenie", the lifetime ("1 mies.", or a custom length
such as "30 h" or "4 dni"), the visibility ("Publiczny" or "Obserwujący"),
"Anonimowo" and, last, "Później". "Wydarzenie" and "Później" show only their
name; their picked moment starts the helper line under the row and is in the
chip's label. So all five fit two rows on a 390px phone in both languages, and
the sheet's first stop shows them all with the button. Moments in the chips
were measured and need a third chip row, which overflows the first stop at
390x844 even before a browser bar takes its share.

A value chip opens a small popup menu under the finger (the shared `Menu`, see
"Single-choice menus" under "Shared post controls"), with its choices as single-choice rows and a
check on the current one. Picking a row applies it and closes the menu, so
nothing stays open with a state out of sight. The form has at most two
layers: the chip, then its menu or its one date and time picker under the row.

- "Wydarzenie": "Dziś 18:00", "Jutro 18:00", "W sobotę 18:00" (only those
  still ahead), "Inny termin…", a line, then "Bez wydarzenia", checked while
  the event is off. A tap on the chip while off only opens the menu. Off is
  the outline with the calendar icon, on is the accent fill; there is no "x".
- "Później": "Dziś wieczorem 18:00", "Jutro 09:00", "Za tydzień", "Inny
  termin…", a line, then "Publikuj od razu", checked while nothing is planned.
  The clock icon tells it from the event.
- The lifetime chip: the presets and "Własny…", which opens the picker for the
  end. While an event has a time it stays in place with the same outline and
  says the same as the line under the row ("6 h po starcie"), so the form never
  shows two numbers for one end; a tap opens no menu and brings that line's
  "Wpis zniknie 6 godz. po starcie." up from muted.
- The visibility chip: "Publiczny" and "Obserwujący". For an anonymous post it
  stays in place with the same outline as "Publiczny"; the anonymous line under
  the row starts with the reason, "Anonimowe wpisy są zawsze publiczne.", and a
  tap on the chip brings that reason up from muted.
- "Anonimowo" is a plain toggle, no menu. While on, one muted line says what
  matters ("Inni nie zobaczą, kto pisze. Bespotted zna autora i musi go
  ujawnić, gdy wymaga tego prawo.") with "Więcej" for the full legal text,
  unchanged.

Under the row there are no panels of choices. What sits there: the date and
time picker only while "Inny termin…" or "Własny…" is being picked (it closes
itself on Done, Escape, Back or a tap outside), inline errors, one helper line
while an event or a plan is on ("Publikacja: jutro 09:00. Wydarzenie: jutro
18:00. Wpis zniknie 6 godz. po starcie. Proponuj miejsca publiczne…", the
moments in the primary text colour), the anonymous note and an old event's
text when editing.

Two looks only: the outline while a chip shows its default, the accent fill
once it is on or changed from the default (an event, "Obserwujący", a
lifetime other than the default, a planned time). An open menu does not fill
its chip. The icon and the value start together, the spare room at the end.
The row wraps to a second line, never scrolls sideways. Escape and Back close
a menu, then an open picker, before the composer. A submit problem with a time
opens its picker, which takes the focus; with no time to pick the chip takes
it. Topics are the #tags written in the text (at most 5),
with no field of their own; an edited post whose topics are not in its text
gets them added at the end of the text as #tags. In a feed row and in the open
post the #tags in the text link to their topic, and pills show only topics the
text lacks, so a topic never shows twice. An older post whose topics are not in
its text keeps its pills.

Every date and time in the composer uses one shared picker, never the
browser's (`DateTimePanel`): it opens under the chip row, inside the form,
never as a floating popover, from "Inny termin…" or "Własny…".
It has a month grid (weeks start on Monday in Polish) of always six
weeks of 40px rows, so changing the month never changes its height, days outside the range
shown disabled and today ringed, month arrows only when the range crosses a
month, and below it the hour and minute on a 24 hour clock, typed or stepped
by 5 minutes. An hour or minute that does not exist says so under the clock
("Godzina musi być od 00 do 23."). Quick choices are rows of the chip's
menu, so one tap sets a time without opening the calendar. A wrong time shows
its error under the row at once. Done, Escape, or a tap anywhere outside the
picker closes it and keeps the value.

An event's time ("Kiedy") is a real date and time, with quick choices "Dziś
18:00", "Jutro 18:00" and "W sobotę 18:00" (only the ones still ahead), and
"Inny termin…", which opens the calendar under the chips, up to 31 days after
publishing; a time that is none of the quick ones checks "Inny termin…". The
helper line under the row says the start, then when the post
disappears: 6 hours after the start, or, when the 31 day limit ends it sooner,
the real moment and that reason ("Wpis zniknie pon. 21 gru, 23:44, 31 dni po
publikacji."). While no photo or video is attached, "Opublikuj" is disabled
and the reason ("Wydarzenie wymaga zdjęcia lub filmu.") sits beside it in the
footer, at most two lines, so the form never moves. With
"Później" the event must start after the publish time, and the error shows at
once under the row. Editing an old event with only text shows that text
read-only under the row with "Ustaw godzinę, żeby go zastąpić"; a set time
replaces it. The line that says when the post disappears goes on to suggest
public places, so the event ends in one helper line, not a stack. Feeds, the open post, cards, the composer chips and pins show
only the stored start, through `formatEventStart` (`src/features/spots/eventTime.ts`,
built on `src/lib/dateFormat.ts`) in the interface language, always on a 24
hour clock with two digit hours: "dziś 18:00", "jutro 18:00" or "sob. 21 lis,
18:00" ("Sat 21 Nov, 18:00" in English). A pin has room only for the day: "21
lis" ("21 Nov"), or the hour on the day itself. An event that started and whose
post is still up is not past: on its first day it reads "dziś 10:00", later "od
20 lis" ("since 20 Nov"); only a post shown after it ended reads "było 20 lis",
muted. Every "dziś" and "jutro" follows the clock (`useMinuteClock`), so they
turn over at midnight without a reload. An event whose time is only the
author's text (old posts, the app's text field) has a tag without a time and
that text beside it on the same status line, muted and outside the tag
("Wydarzenie · każdy piątek o 19:00"), everywhere (`EventTag`): cut with an
ellipsis on a row or a card, wrapped in the open post. In the open post the
status line sits right under the text; the meeting safety line comes after the
media, above the meta line.

The Events feed lists coming events soonest first, then the ones under way
(latest start first), then events without a known time; the map goes to the
first of them. The server pages it in the same order.

"Później" starts at the next full hour at least half an hour away, with quick
choices ("Dziś wieczorem 18:00" while that is ahead, "Jutro 09:00", "Za
tydzień"), up to 31 days ahead, and the primary button then reads "Zaplanuj".
The lifetime menu, "Aktywny przez", offers the usual lifetimes as rows, and
"Własny…" last: it opens the same picker for "Aktywny do", counted from
publishing (now or the planned time), from 1 hour to 31 days; the chip then
shows the lifetime in words ("3 dni", "30 h") and its label the end. Planned posts wait in a "Zaplanowane" list at the top of the
owner's own profile, each with its publish time and "Anuluj". Nobody else sees
them before they publish.

### Phone (app, and web below 900px)

The phone screen answers one question: what is around me right now. It has two
states and nothing between them. The web below 900px and the app both have them.

- Map state (the default): the map fills the screen. Two round buttons float in
  the top right corner: search, and the avatar, which carries the notification
  badge and opens the account menu. No search pill and no chips over the map,
  so people look at what is near before they think of searching.
- Under the map sits one row of post cards, in the feed's order. Above it is
  the feed switcher: the feed names as `Tabs` sized to their labels, Okolica,
  Wydarzenia, Obserwowani (a guest has no Obserwowani), the same tabs as
  wide and in every panel: the current feed bold with the 4px accent line,
  the others `--bs-text-secondary`, with no pills, icons or count. A tap on a name
  switches the feed and the cards start again from the first one, and the map
  follows that card. A tap on the current name starts its cards over the same
  way. Each name
  is a 44px tall target and the line fits 360px in Polish. For assistive tech
  it is a tab list, and the arrow keys move between the names. When the
  cards show a list that is not one of these feeds, such as a topic, the line
  holds that list's name and a back arrow instead. A moved map only narrows
  the current feed to the area in view, so the switcher stays, and a tap on
  any name, the current one too, drops the area again.
- A card shows the author, the distance,
  two lines of text, the time left (only under three days) or the meetup time, the reply count and
  the photo. A card with none of the time left, meetup time or replies gives
  that line to the text, three lines, so it never ends on an empty line. All
  cards keep one height (104px): a row of different heights would move the
  locate button and the toast as it scrolls. The photo fills the card's full height, flush with its right edge
  and corners; a card without a photo keeps its text across the full width.
- The card's author line is the name, then the time and the distance. The
  name wins the line: when they do not all fit, the distance and then the time
  drop out whole, and the name takes the ellipsis only when it alone is longer
  than the line. An anonymous post's name is "Anonim" / "Anonymous" in every
  author line (row, card, open post); "Anonimowy wpis" stays its accessible
  name.
- The card in view sits on the left gutter (16px) and about 40px of the next
  card peeks in from the right, so the row reads as one that moves sideways.
  The last card lines up with the right gutter instead. A feed with one post
  shows one full-width card. The neighbours are a little smaller and lie 4px
  lower, and a card grows and rises as it reaches the gutter, with the finger
  (where the browser supports scroll-driven animations). On each full page load, the first time the cards are visible
  with nothing over them, they glide in from
  the right and settle (420ms, `--bs-ease`, no bounce). Not when the row comes
  back after a post, a sheet or the list, not on a feed switch, and not with
  reduced motion.
- A swipe sideways goes to the next card. The card in view gets a 2px accent
  border and a light accent tint, and its neighbours dim. It also lies higher:
  a short neutral shadow under it (`--feed-card-raised`, black, never the
  accent) fades in with the mark. This is the one card that takes elevation,
  because it is the one the map answers to; on the black OLED surface the
  shadow cannot be seen and the step in height says it alone. It marks its pin on
  the map as if hovered, and the map moves that pin into the space above the
  cards, zoomed past the hubs and groups so the pin always stands alone.
  A tap on a pin brings its card; a tap on the card, or on the pin of the card
  in view, opens the post. A tap on the photo opens it full screen in the photo
  viewer; a swipe that starts on the photo still moves the row.
- The map moves as the finger lifts, toward the card the row will stop on, so
  a quick run of swipes moves it only for the cards the row stops on. The move
  is a short pan with ease out: 260ms, up to 350ms for a pin several screens
  away. Only a pin more than eight screens away, or a zoom of more than one
  level, flies, in 400ms. With reduced motion the map jumps.
- Back from a post, a sheet or the list shows the same card again, in place
  from the first frame, without the slide in, and the map on its pin.
- List state: a swipe up, or a tap on the handle bar above the feed names (or
  on the empty part of that line), opens the feed over the whole screen, with
  no strip of map left. Its top row holds the search and avatar buttons on
  the right and, after the map narrowed the feed to an area, "Ten obszar" in
  muted label text on the left, with no button: a tap on a feed name drops
  the area, as the locate button on the map does. The feed names sit on their
  own line under it, the same text switcher as in the map state: beside the
  buttons the three Polish names do not fit 360px. A tap on a name also brings the list back to its top. A
  "Mapa" pill at the bottom, a swipe down on the top row and Back return to
  the map. Every list in the sheet ends with room for "Mapa", "+" and the
  safe area, so its last row and the end note scroll clear of them, and a
  112px fade of the sheet's colour sits under them, so they never cover a
  line of text.
- The country level is not one of the feeds: the line of feed names gives
  way to its name, "Polska teraz" / "Poland now", in the map state and in
  the list, like a topic's name. A city card reads like the wide country
  row: the city, its counts, then the newest post. A place name near the
  map's edge slides back inside it (12px), so it is never cut; its square
  stays where it is.
- The map sources button ("i") sits folded in the top left corner, because
  the cards cover the map's bottom edge. From about 480px up the card keeps a
  phone width (420px) on the left gutter and more of the next card shows. On a
  phone held sideways "+" and locate sit side by side.
- "+" and locate ride the top edge of the cards in the map state. Over the list
  only "+" stays, in the bottom right corner.
- The search button grows into a search pill across the top, over the map,
  with suggestions in a dropdown under it, and shrinks back into the button
  when search closes. The map stays visible.
- The search dropdown (phone and wide) ends at its last row, with the map
  visible under it; on wide web the feed chips hide while it is open, so none
  peeks out past its corner. When more rows wait below, its last 24px fade
  out instead of cutting a row mid-line. Focused and empty, it lists the
  person's own recent searches (up to five, newest first, kept on the device
  only and dropped on sign-out): a "Ostatnie wyszukiwania" caption with
  "Wyczyść", then one row per search with a history icon and its own remove
  X. A tap puts the search back in the field. No popular or suggested
  searches; with no recent searches there is no dropdown. A query with no
  answer says "Nic nie znaleziono dla „…”." in one row. A place shows once,
  also when the map has it under its English and its Polish name, and every
  place has the same outline pin: its count line says whether it holds posts.
- The composer is a bottom sheet with three stops: it opens at 60% of the screen (the place row, text, media row, chips and button fit there without scrolling) with the
  new post's pin in the map above it, a tap on the place name lowers it to
  peek (exactly the place row and its privacy line) while the pin is moved
  and "Gotowe" raises it again, typing raises it to full. The
  map above it follows "Placing a post" in the map language.
- No bottom tab bar. Bespotted has one main view (map and feed); notifications,
  messages, profile and settings are secondary and live behind the avatar. Its
  badge adds unread notifications and messages ("9+" above nine) and sits
  outside the avatar circle, ringed in the canvas color, so the picture stays
  whole.
- The account menu (`webapp/src/features/shell/AccountMenu.tsx`) is the
  phone's version of the rail: the shared `Menu` under the avatar, growing
  out of it, so the map stays in view and five choices never take the whole
  screen. Your profile (your picture, name and "Twój profil"), then under a
  line Powiadomienia, Wiadomości (while messages are on), Zapisane and
  Ustawienia, each with its own count, then under a line Opinia, then under
  a line Wyloguj się. On a phone sign-out lives only here, not in
  Ustawienia; wide screens have no account menu, so Ustawienia keeps it
  there. A guest's menu is "Zaloguj się" with the Google mark (the sign-in
  prompt), Ustawienia and Opinia. A tap
  on the avatar again or beside the menu closes it. It is one Back layer and goes
  away when a row is picked, so Back from the view it opened returns to the
  map, as from the rail. Your own profile has no icons for these in its
  header.

Panel scrollers (feed, sheets, the search dropdown) use a thin scrollbar
whose track is the panel's own colour, with a `--bs-border-strong` thumb.
Where a scrollbar always shows (Windows, Linux) row lines then end at a
narrow gutter, not a wide grey bar.

Every non-root view has a back control in the top left; the header's icon
says what it does (see `SheetHeader` under "Shared primitives (web)"). On
web, Escape goes back one level and the browser back button does the same.

Back from a search result returns to the search: the same query, the
suggestions open and the field focused. That holds for a person, a post, a
topic and a place's posts, through Back, Escape and the view's own close, on
wide web and on a phone. A place only moves the map, so it has nothing to
return from.

Navigation rules on a phone (web below 900px):

- The map state with the card row is the root. Everything else is a layer
  over it: the list state, a topic list (a #tag), a map group, search, a post,
  a panel, the composer, the photo viewer.
- Back (the header back or X, Escape, the browser or system Back) closes the
  top layer only and returns to the exact view it was opened from: the same
  list at the same scroll position, the same card in the row, the same panel
  on the same tab or page, the same map camera.
- A post or a topic list opened from inside another view (a notification,
  Saved, a profile, a chat, a #tag in a post) returns to that view.
- A topic list (a #tag) goes back to where it was opened from, by every way
  out (Back, Escape, its back arrow): the search it was picked in (with the
  query), else the post whose #tag opened it, else the feed it replaced
  (Wydarzenia stays Wydarzenia, it does not fall back to Okolica).
- Leaving the map state (for the list, a group, a post, a panel) remembers
  it: the camera (centre, zoom, bearing), the feed and the card in view.
  Coming back by any plain way out (the "Mapa" pill, a swipe down on the top
  row, Back, Escape, a group's back) puts back exactly that, in place before
  the first frame: no flight to a card's pin, no pass through another card, no
  replay of the cards' entry. Scrolling the list never moves the map under it.
- A new place chosen on purpose meanwhile wins over the remembered map state:
  "Pokaż na mapie", a feed name tapped in the list (the map state then starts
  that feed from its first card), a place, post or hub picked in search, and
  locate. Opening a post from the list and going Back to the list is not one.
- If the remembered post is gone when the map state comes back (expired,
  deleted, the feed refreshed), the row shows the card nearest to where it
  was, and the camera stays the remembered one.
- A map group opened from the map state raises the list to show its posts.
  Every way out of it (Back, its header back, the "Mapa" pill, a swipe down)
  returns to the remembered map state, from before the group zoomed in. A
  group opened from the list state returns to the list. A group opened from
  search keeps the searched camera.
- Back from the list state returns to the map state.
- Back from a city opened from the country level (its card, row or square)
  returns to the whole country, after any list or group opened there.
- "Pokaż na mapie" always ends in the map state, whatever was open: the post's
  card in view and its pin marked, the camera on the pin above the cards. The
  post's card wins over the card the row remembered. A post outside the
  current list switches the feed to Okolica and makes it follow the map to the
  post. It is a fresh start: Back afterwards does not reopen what was closed.
- The browser Back never leaves the app while one of our layers is shown, and
  one press closes exactly one layer. Forward onto a layer that was closed
  does nothing visible and costs no extra Back press.
  `webapp/src/lib/historyStack.ts` holds the rules: one history entry per
  layer, pushed only right after a tap, never while handling Back or Forward
  (Chrome would let the next Back skip the map and leave the site). Menus,
  dialogs and the photo viewer are layers too. A layer that opens without a
  tap (a link, a reload) gets its entry at the next tap.
- A closed layer never reopens by itself: not on a reload, not after a
  rotation. A post opened from a link (`/spots/<id>`) keeps that address only
  while it is open; once closed, a reload shows the map.

## Components

New UI first reuses or extends a shared primitive. A feature must not create
its own visual version of a button, input, chip, row, avatar, empty state,
notice or sheet header.

### Post row

The core content unit, modeled on an X post:

- 40px avatar on the left, content column on the right.
- Metadata line in `--bs-text-body`: display name (bold, primary), then
  `@handle · time · distance` in secondary. It truncates with an ellipsis,
  never wraps: the handle gives way first, then the name takes the ellipsis;
  the time and the distance are short and never shrink. The phone card and a
  reply follow the same order. Anonymous posts show the anonymous name and
  icon, no handle.
- Body text, then one status line (the meetup tag, the time left,
  "Obserwujący"), then tags, then media, always in this order. A meetup tag is
  amber text with its icon and time ("Spotkanie · dziś 18:00"), no fill and no
  border, in `--bs-meetup-strong`; other tags are plain accent text.
- A web address in the text is one line: the domain and the start of the
  path, without the scheme and "www.", cut with an ellipsis, accent colour,
  no underline until hovered. The hover title and the link keep the full
  address.
- Place line in caption with a pin icon, when the post has a named place.
- Time left, with a timer icon, only when the post ends in under three days,
  in the status line.
- Media with `--bs-radius-lg` and a 1px border, the full width of the
  content column. A photo is 220px tall in the wide-web feed panel and at
  most 300px elsewhere, cut to its middle (`object-fit: cover`); the photo
  viewer shows it whole.
- Action row across the content column, tertiary color, 22px icons: thanks
  and reply on the left, save and share at the right end. The reply count
  sits next to its icon when above zero, for everyone, signed out included.
  Like counts are shown only to the author: on your own post or reply the
  heart's place holds a quiet outline heart, not a control, with the count
  once it is above zero, so the row never shows an empty hole. Nobody else
  sees a number. Your own active thanks uses `--bs-like`
  and a filled icon.
- Under the action row of a feed post with replies sits its most thanked
  reply (the earliest on a tie or with no thanks), hanging off the post like
  a thread: a 2px `--bs-border-strong` line runs down the avatar column from
  under the post's avatar to the reply's 28px avatar, centred in that column,
  and the reply's bubble starts where the post text starts. The bubble
  (`--bs-surface-hover`)
  holds the name and up to three lines, with no like count and no label. The
  preview sits below the action row, so the actions read as the post's and
  the line passes beside them. The whole preview is one button that opens the
  post with its replies, like the reply button. While the row is highlighted,
  or the preview is hovered or focused, the bubble takes the 8% text layer
  over `--bs-surface-hover` that a hovered button gets, one step further from
  the canvas in every theme; the name is never underlined and nothing moves.
- A double tap (a double click with a mouse) on a post's text or photo, in a
  feed row or the open post, toggles the thanks exactly like the heart
  button, a guest's sign-in prompt included. A single tap still acts at once:
  in a feed row it opens the post, and a second tap within 350 ms on the same
  spot counts as the double tap wherever it lands in the post that opened.
  Only a tap on the photo of the open post waits those 350 ms before opening
  the photo viewer. A tap on a link, mention, #tag, button or the reply
  preview does only its own action. A small heart in `--bs-like` (filled for
  a thanks, an outline when taken back) fades where the tap landed, except
  with reduced motion. Your own post has no heart, so a double tap on it does
  nothing.
- The whole row is clickable and opens the spot; actions stop propagation.
  Hover adds `--bs-surface-hover`. Focus on its open area rings the whole
  row (2px, inset, `--bs-radius-sm`), like the reply preview, never the text
  block alone.

Never sort or badge content by popularity, and never show public like or
follower counts, in the feed or on a profile. The author's own thanks count is
not public: only they see it, on their own post or reply.

### Shared post controls (web)

Each control below has one component. A feature uses it and never draws its
own icon, size or color for the same thing. `tests/web-shared-controls.test.mjs`
fails when the heart, the share glyph, the `post-action` class, a third
action size or the incognito mark shows up outside its owner. `LikeButton`
co-owns the `post-action` class for the author's thanks count.

- Any icon action of a post or a reply: `PostActionButton`
  (`webapp/src/features/spots/actions/PostActionButton.tsx`), in
  `--bs-text-tertiary` with a tooltip and an accessible name. Hover and "on"
  use the accent, `--bs-like` for the heart and `--bs-danger` for delete. The
  row is `.post-actions`: common actions on the left, rare ones in
  `.post-actions-end` at the right. It has exactly two sizes, and only
  `posts.css` styles it:
  - regular, on posts: a 22px icon in a 40px round hover area, a 44px target;
  - compact, on replies: an 18px icon in a 28px circle on a 32px line, the
    44px target kept by a hit area that adds no height, 12px between icons,
    the first glyph lined up with the bubble's left edge.
- Thanks: `LikeButton` (`actions/LikeButton.tsx`), on feed rows, the open
  post and replies. Outline heart off, filled `--bs-like` heart on,
  `aria-pressed`, no count. Your own post or reply has no heart button. Its
  place there has one fixed width, the target plus room for four characters,
  and always holds a quiet outline heart in `--bs-text-tertiary` at the same
  icon size, with the count once someone thanks (up to "999+"), not a control
  (no hover, no tap), named "12 podziękowań" / "12 thanks" for screen
  readers. A new thanks never moves the icons after it. Everyone
  else's heart is the plain button in a slot of the same width, so reply
  sits at one offset from the heart in every row, reply and the open post. A guest sees it
  and gets the sign-in prompt. The toggle is optimistic and rolls back with a
  toast on failure, for posts and replies alike.
- Reply: `ReplyButton` (`actions/ReplyButton.tsx`), a comment icon. On a post
  it opens the replies and shows their count (in the open post it goes to the
  reply field); on a reply it starts an answer.
- Rare actions: one "more" icon (`mdiDotsHorizontal`) opening `Menu`
  (`webapp/src/ui/Menu.tsx`), the one popup menu, the share menu included.
  The open post and a profile put it in the header (`MoreMenuButton`): edit
  for the author, report for everyone else, block on a profile. A reply puts
  it at the end of its compact row (`PostMoreButton`, `actions/`): edit and
  delete (in `--bs-danger`) for its author, report for everyone else. A
  `MoreMenuButton` with one action shows that action's own icon button (its
  label as the name and tooltip), never a menu of one row. Menu
  rows are an icon and a label, 44px on touch and 36px with a mouse. A menu
  grows out of its button on the menu spring
  (`src/ui/tokens/menuMotion.ts`), see "Motion and feedback".
- Single-choice menus: the same `Menu` with `checked` rows
  (`menuitemradio`): a check in a leading slot on the current row, the same
  slot kept empty on the others so every label starts at one edge, and the
  focus on the checked row when it opens. A composer chip's menu lines up with
  the chip's start and stays attached to it (`follow`) while the phone
  keyboard goes down and the sheet settles, instead of closing on the resize.
- Save: `SaveButton` (`actions/SaveButton.tsx`), bookmark outline or filled
  in the accent. A guest sees it and gets the sign-in prompt.
- Share: `ShareButton` (`webapp/src/features/share/ShareMenu.tsx`), the
  system share sheet on touch, else the share menu.
- Report, edit, delete, hide and ban: `ACTION_ICONS`
  (`actions/actionIcons.ts`), one glyph each; report is the alert circle.
- The author's picture: `AuthorAvatar`
  (`webapp/src/features/spots/AuthorAvatar.tsx`). 40px on a post row and the
  open post, 36px on the phone card, 28px on every reply and the reply
  preview. An anonymous post shows the incognito mark in a ringed circle of
  the same size.
- The author line reads `name · @handle · time · distance` on a post row,
  `name · time · distance` on the phone card and `name · time` on a reply,
  with only the name bold. A reply by the post's own author reads
  `name · autor wpisu · time`, never on an anonymous post (the mark would
  name its author). The open post puts the handle under the name in
  its header and the full date in its detail lines.
- A reply is the reply preview's bubble (`--bs-surface-hover`,
  `--bs-radius-lg`) with the compact action row under it. A nested reply is
  indented one step and hangs off its parent by the thread line.
- Text of a post and of a reply goes through `LinkedText`
  (`webapp/src/features/spots/LinkedText.tsx`): links, @mentions and #tags
  open their page, and a web address shows as one short line (see "Post
  row"). The reply preview under a feed post is one button, so its text stays
  plain; a private message links only web addresses.
- A meetup's label: `EventTag` (`webapp/src/features/spots/EventTag.tsx`),
  amber text and icon with its time, no fill, on a feed row, the open post
  and the phone card. In a row and the open post it has its own line above
  the tags; the open post's safety line follows the tags, 12px below. Once
  the event is over (its visible window, 6 hours after the start, has
  passed) the tag says when it was ("Wydarzenie · było 13 lis", "Event · was
  13 Nov") in `--bs-text-tertiary`, and the open post drops the safety line.

Kept different on purpose:

- The phone card has no action row: the whole card opens the post, and it
  shows only the reply count.
- The open post's action row is the feed row's, in the same order, with
  "Pokaż na mapie" before save; its edit and report live in the header's
  "more" menu.
- A double tap thanks for a post only, not for a reply.
- The open post's text is `--bs-text-lead`. Under it one muted caption line
  gives the full date and the distance ("19 paź, 19:42 · 300 m od Ciebie").
  The time left joins it only when the post ends within three days, in the
  feed row's words ("Wpis zniknie za 2 dni"): a second date with the same
  hour read as noise. Rows and cards give the relative age and the time left.
- Under the open post, the replies have no heading; with none there is one
  muted line, "Brak odpowiedzi.". Replies are always signed, so under an
  anonymous post the reply field has one muted line above it, "Odpowiadasz
  jako {imię}.". On a phone the send button is a 44px round send icon, so
  the field keeps the width; wide it says "Odpowiedz".

### Shared primitives (web)

One component per element; a feature does not style its own version.

- Panel header: `SheetHeader` (`webapp/src/ui/Sheet.tsx`). Left: one nav
  button, one rule on a phone and wide: every view has the back arrow (a
  post, a profile, your own included, a chat, Powiadomienia, Wiadomości,
  Zapisane, Ustawienia and their sub-pages), wherever it was opened from,
  since it always returns to something: the view it came from, at least the
  map and the feed. The close X is only for a task that cancels: the
  composer and profile editing (`tests/web-shared-controls.test.mjs` keeps
  it there).
  Then the title, left-aligned in `--bs-text-title` with an optional caption
  line (the feed panel's title is the selected feed's own tab label, a
  topic's is its `#tag`; a feed narrowed to the map area says "Ten obszar"
  under it), or a person (`HeaderPerson`, `webapp/src/ui/HeaderPerson.tsx`: 40px
  picture, name, @handle), then the actions.
- Tabs: `Tabs` (`webapp/src/ui/Tabs.tsx`), 48px, the 4px accent line under
  the current label. Profile, messages, the group panel's sort and the phone
  feed switcher in the sheet (`fit`: each tab as wide as its label, 44px;
  `compact`: `--bs-text-label` text at the top of its 44px target, the line
  4px under the text, 12px clear of the handle above and the card below).
  The sheet drags from the switcher, so its row is never a scroll container
  and has `touch-action: none`.
  The segmented control is only for a setting's value. Arrow keys move
  between tabs and select.
- Feed pills over the wide map: `CategoryChips`
  (`webapp/src/features/map/CategoryChips.tsx`, `.map-pill`), the chip look
  on a dark glass surface, the current feed in the accent fill, arrow keys
  move and select.
- Reply thread: `ThreadLine` (`webapp/src/ui/ThreadLine.tsx`, placed only
  in `styles/thread.css`), a 2px `--bs-border-strong` line through the
  centre of the parent's avatar. In a feed row it runs from the post's
  avatar to the reply preview's. In the open post it runs down from a
  reply with answers, enters each answer's avatar with a rounded elbow and
  ends at the last answer. Lines are positioned, so rows keep their height.
  Threads are two levels deep: the server refuses an answer to an answer,
  and the app files an answer to a nested reply under its top reply, so the
  picture shows exactly what is stored.
- Lists of people or places: `ListRow` (`webapp/src/ui/ListRow.tsx`: leading
  picture, bold title, muted line, optional third line, one action) and
  `PersonRow` (`webapp/src/features/profile/PersonRow.tsx`: 40px avatar,
  name, @handle, bio). Search suggestions show a person's avatar in place of
  the kind icon; a post is the post glyph and a place the pin, so the two
  never look alike. Notifications and conversations share the notification row
  (`styles/notifications.css`): the bold title (with the kind in muted
  text) and the date on the right, then the text. The date never shrinks.
  In Powiadomienia the title and the text each wrap between words to at most
  two lines, so nothing is cut inside a word; a chat row keeps one line each,
  where the name takes the ellipsis.
- Notifications: opening the panel marks everything read, so every count
  badge drops at once, but the rows that were waiting stay new (bold title,
  tint, dot) until each one is opened; an opened row calms to the regular
  weight and stays in the list, also after Back. A person's notice shows
  their picture, every other kind one glyph of its own (`IconAvatar`). A moderation notice is a disclosure: one
  line of the decision, and a tap opens the whole statement under it as short
  lines, nothing dropped: the title and decision in full, then each further
  sentence on its own line (the ground, how it was found and that a person
  decided, for a ban the scope and time), then labelled lines "Treść" (the
  quoted content), "Odwołanie" (the appeal route with the address, the
  regulator and the court where the law asks) and the reference number. Refresh and "Wyczyść wszystkie" sit in the header's "more" menu; with no notifications refresh is a plain icon.
  A notice names what it is about: the decision line quotes the text (at
  most 40 characters, "Możesz ponownie wysłać „Noc Politechniki…” do 22 lis,
  13:24."), and then no separate "Treść" line repeats it. An approval whose
  window to send the text again has passed asks nothing more of the author
  and leaves the list and the badge. The title (600, 700 while new) always
  outranks the text (`--bs-text-secondary`).
  With a mouse a row's X shows on hover or focus, in space the row keeps.
- Follow: `FollowButton` (`webapp/src/features/profile/FollowButton.tsx`),
  a pill without an icon. In the profile header it is filled while you do not
  follow; in a person row it is always the outlined pill (`quiet`), so a
  list is not a wall of primary buttons.
- An icon in a person's place (anonymous author, system notice):
  `IconAvatar` (`webapp/src/ui/IconAvatar.tsx`), a ringed circle of the
  avatar's size.
- Empty and failed lists: `EmptyState` (`webapp/src/ui/EmptyState.tsx`):
  optional icon, one title line, one short hint, at most one outlined pill
  action; `error` for a failed load with its retry. One look everywhere
  ("Brak odpowiedzi.", Saved, Obserwowani, Znajomi, Wiadomości): left
  aligned at the content inset, 24px from the top, the title in
  `--bs-text-body` primary, the hint in caption secondary, the pill under
  them.
- Loading: `PostSkeleton` for posts and `RowSkeleton`
  (`webapp/src/ui/RowSkeleton.tsx`) for rows, replies and chat bubbles. A
  spinner only inside a button or field whose action is in progress.
- Errors: `--bs-danger` is the only error color. An inline error is
  `.inline-error` (caption, next to its field); a boxed error uses a
  `--bs-danger` border on a 12% danger tint.
- Photos full screen: `PhotoViewer` (`webapp/src/ui/PhotoViewer.tsx`) on
  opaque black, so nothing of the post reads through, with the 44px close
  button in the top right. The photo fades in once decoded, never painting
  as a growing strip.
- Dates: `src/lib/dateFormat.ts` holds one cached `Intl.DateTimeFormat` per
  kind (relative age, date, date with time, event time through
  `src/features/spots/eventTime.ts`). Polish and British English, day before
  month, 24-hour time. A relative age is "teraz", "5 min", "8 godz." / "8 h",
  then the date. Every absolute moment (the open post's date, a meetup time,
  the time-left tooltip) is one short form, `formatDateTime`: "12 lis,
  20:55", with the year ("19 paź 2025, 19:42") only when it is not this
  year.

### Actions

- One filled primary action per view. In the shell it is "Nowy wpis".
- Every button is `Button` (`webapp/src/ui/controls.tsx`), styled only in
  `styles/controls.css`. The filled primary (`mode="contained"`) is
  `--bs-action-primary` with a white `--bs-text-button` (600) label, the same
  for Publish, Save, Reply, Accept, Send and Follow; pressed and hovered it
  takes `--bs-action-primary-pressed`. The lavender accent is never a button
  fill.
- Secondary actions are outlined (`--bs-border-strong` line, primary text) or
  text buttons (accent text); icon-only actions are round and borderless with
  a `--bs-surface-hover` background on hover.
- Disabled is one look for every mode: `--bs-text-tertiary` text, and a
  `--bs-surface-hover` fill where the button has a fill. Never a paler purple.
  A button that is working keeps its look and shows its spinner.
- Destructive actions use `--bs-danger`, a precise label and confirmation
  proportional to reversibility. Danger is only for deleting and blocking:
  declining a message request, cancelling or removing a draft value is a
  neutral outlined or text button.
- Icon-only actions need an accessible label and a tooltip on web.
- An underline on hover marks a real link only: a name, mention, #tag or
  text that opens its own page. A surface that is one button (a row, a card,
  the reply preview) takes the hover surface and the pointer instead.
- Touch targets are at least 48 by 48 on phones and `--bs-target-min` (44) on
  touch web, and 32px high for compact controls such as segmented buttons with
  a mouse (`pointer: fine`). A visual element may be smaller if its hit area is not.
  On web a control drawn smaller than 44px (a compact pill button, a 40px
  avatar, a topic pill, the compass and map sources buttons below 900px)
  grows only its hit area, centred on it, by one rule in `layout.css`; the
  wide map's zoom and compass buttons are one 36px wide pill group. Text links in a sentence are
  exempt. Below 900px a tablet keeps the phone layout and the phone's type
  sizes; nothing shrinks with the width. From 640px a panel and the feed list
  read in one 600px column in the middle (`sheets.css`), so rows do not
  stretch across a tablet.

### Inputs

- Labels stay visible when a field has content.
- Help and validation text appear next to the field.
- Required, optional, error and disabled states never depend on placeholder
  text or color alone.

### Chips, tabs and badges

- Where a single choice sits decides its control: over the map, pills;
  inside a panel or sheet, underline tabs. So the wide feed selector over the
  map is pills and the phone feed switcher in the sheet is tabs; both are
  correct, not two looks for one control.
- Chips filter content or set an option. One anatomy: a pill with the label,
  an optional leading icon. Two looks: off is the `--bs-border-strong`
  outline, on is filled `--bs-accent` with `--bs-on-accent` text. A chip that
  opens a menu keeps its look while the menu is open. A chip that does not apply now stays
  in place with its usual look, and a tap shows its reason (in the composer)
  or it sits at 40% opacity with its reason elsewhere, never dashed.
- Segmented controls use the same selected state: the selected segment is
  filled `--bs-accent` with `--bs-on-accent` text in every theme.
- Tabs are text with a 4px accent underline under the current tab. Hover only
  brightens the text (no filled cell); the focus ring is drawn round the
  label text only, 4px clear of it, with `--bs-radius-sm`, and the current
  tab's line stays outside the ring.
- Badges show small counts only, in accent with `--bs-on-accent` text. Show
  "9+" above nine. One component everywhere, `CountBadge`
  (`webapp/src/ui/CountBadge.tsx`): 18px tall, at least as wide, 11px bold
  digits, a 2px ring in the colour of the surface under it. On a round control
  (the phone avatar) it hangs on the top-right edge, mostly outside the circle
  (-4px, -4px), and never moves or resizes the control.
- A dot without a number marks something new where a count would not help,
  such as a rail avatar. It is accent with a canvas-colored border, and the
  item's accessible name says what it means.

### Sheets, dialogs and notices

- Phone: sheets for focused tasks over the map. Wide web: the right panel.
- Dialogs only for short decisions, see "Dialogs and toasts".
- Inline notices for local status, toasts for brief news, persistent banners
  only for cross-screen conditions.

### Dialogs and toasts

One quiet family. `tests/web-shared-controls.test.mjs` fails when another
file renders a dialog or a toast, or a retired class comes back.

- Every dialog is `Dialog` (`webapp/src/ui/Dialog.tsx`): a short plain title,
  at most a line or two, one primary action and one quiet secondary, 400px
  wide and centred (on a phone a sheet on the bottom edge), `--bs-radius-sheet`,
  the raised surface, `--bs-scrim` behind. It
  enters with opacity and an 8px rise in 180ms, and not at all with reduced
  motion.
  Escape, a tap on the scrim and Back close it where closing is allowed; the
  safe action has focus, so Enter never confirms a deletion. No icons, logos
  or headlines that explain the obvious.
- More than two choices (a report reason) are `ListRow` rows in the body,
  edge to edge, with Cancel as the secondary in its usual place.
- Reporting (a post, a reply, a profile, a private message) is two steps of
  the same dialog: "Zgłoś" plus the target as the title and the seven reasons
  as rows; then the reason, the details field and, for illegal content, the
  required justification and the good-faith switch a DSA notice needs, with
  "Wyślij zgłoszenie". Sent or failed is a toast. The reasons wrap to a
  second line instead of losing their end, weight 500 with a chevron. The
  details field asks what fits the reason: "Dlaczego ta treść jest
  nielegalna lub łamie zasady?" only for illegal content, else "Dodaj opis
  (opcjonalnie)". A length counter sits at the end of the help line
  (`TextField` `counter`), never on a line of its own.
- Confirms (`Alert.alert` through `AlertHost`) use it; so do the sign-in
  prompt, the rules step after sign-in and the photo crop.
- The analytics card is the same dialog, docked and without a scrim: on a
  phone the dialog's bottom sheet over the post cards, in thumb reach, with
  the map and its top buttons clear (locate and "+" wait for it); at the
  map's bottom left wide. It steps aside while search, a dialog or, on a
  phone, a panel or the composer is open, and comes back after. The title
  asks the question ("Zezwolić na analitykę?"), one line says what is
  collected and that the choice changes in Settings. On the web it opens
  only for an account past the rules step that has not chosen yet, so a
  guest's first screen stays clear; the native app still shows it to guests.
  Nothing is sent before a choice. Two equal choices name
  what they do ("Zezwól na analitykę", "Bez analityki"); the sentence about
  the Terms, "Dla osób od 16 lat" and the links (Regulamin, Prywatność,
  Bezpieczeństwo dzieci) sit apart from the choice. It fades in when it
  arrives and leaves no gap when it goes.
- The rules step after sign-in keeps the age, the Terms, privacy (OpenAI,
  the public account photo), rights and contact lines and the links, and asks
  "Mam ukończone 16 lat" with its own switch before "Akceptuję zasady".
- Every toast is `ToastHost` (`webapp/src/ui/Toast.tsx`), fed by
  `setSnack`: one line, at most one action (Undo, Retry), 4 seconds, held
  while the pointer or a finger is on it, one at a time from a queue. A
  longer text (one that says how to fix something, such as where to allow
  location) wraps inside the toast's box, never past the screen edge, and
  stays 8 seconds; a tap on it dismisses it. One anchor per layout, never on
  text or a control. Phone: at the bottom, in thumb reach: 12px over the card
  row, left of "+" and locate; over the list, a post or a panel, above
  "Mapa", "+" and the reply field, where the list's bottom fade grows while
  it shows so it sits on the sheet's colour, not on half-read lines; only
  with the composer sheet open, over the map above the sheet. Wide: the
  map's bottom right, 24px clear of "+" and locate, next to the panel most
  actions come from (not inside the panel, where it would cover rows or the
  reply field). The raised surface with
  a `--bs-border-strong` edge and a deep shadow sets it apart from the text
  under it. An error has a
  straight 3px `--bs-danger` bar inside its left padding, clear of the rounded
  corners (an edge on the border bends round them and reads as a second toast
  behind), nothing more.
- No toast for what the screen already shows (`webapp/src/features/map/
  toastMessages.ts`): a published post, a saved profile or photo, a deleted
  post or reply, accepted rules.
- Copy: short, Polish and English, no exclamation marks, no "Ups", no emoji.

### Settings

Modeled on T3 Code's settings rows (`apps/web/src/components/settings/settingsLayout.tsx`).

- The first screen holds only what people change often: language,
  theme and map style. Each is one row with its control at the right end, so
  the right edge stays even and nothing in the row is filled with the accent
  (`webapp/src/features/settings/SettingsPreferences.tsx`):
  - language is the current value as plain text with an up-down mark; it
    opens the shared `Menu` with a check on the current one;
  - theme and map show themselves: four 30px dots in the themes' own
    surface colours, two small scraps of map. The row's second line names
    the current choice, and the selected one has a 2px ring in
    `--bs-text-primary`. One tap changes it and the screen is the proof. No
    larger preview cards;
  - a yes or no setting is a switch.
  A segmented control is for a choice among words that has no picture and
  is too rare for the first screen (who may message you).
- Everything rarer goes one level deeper behind a link row with a chevron
  and a one-line summary: privacy and data (analytics, public friends list,
  messages, legal documents, export, account deletion). Operator tools are
  not in the app's settings; they live in the operator panel.
- Groups, in order: Preferences (language, theme, map),
  Notifications, Feed (Wpisy), the privacy and data link, Bespotted
  (feedback, donate), then Log out. A group is a muted `--bs-text-label`
  heading and rows divided by 1px `--bs-border` lines, edge to edge; no
  cards or boxes.
- A row is a title (`--bs-text-body`, weight 500, so nothing shouts), an
  optional description in `--bs-text-secondary` and a control on the right.
  A description is there only when the title cannot say it: the rows of the
  first screen have none, beyond the current choice of theme and map.
  When the control is too wide for the panel it goes under the title and
  starts at the left edge. A helper text longer than two lines shows two
  and a "Więcej" that opens the rest in place; consent text is never cut.
- No icon per row. Chevrons only on rows that open another view. A row that
  acts at once (export) says what it does in its description.
- Copy names the team, never a person: "zespół Bespotted".
- The feedback form (`webapp/src/features/moderation/FeedbackNote.tsx`) is
  a small note, not a screen: it grows out of the avatar on a phone and out
  of the rail's Opinia item wide, on the menu spring. One line says who
  reads it ("Do zespołu Bespotted"), then one field whose placeholder is the
  question ("Co nie działa albo czego brakuje?"; the one field without a
  visible label, its name is the placeholder text). Nothing has to be chosen
  first: "Błąd" and "Pomysł" are optional chips, both off, and no choice
  sends `other`. "Wyślij" sits in the note beside the chips. No privacy
  warning and no example text. A tap beside an empty note closes it; a note
  with words closes only with its "x", Escape or Back (in the app a tap
  beside it with the keyboard up only puts the keyboard away). A tap on the avatar
  puts the note away and never opens the menu over it. Closing keeps the
  words: the note comes back as it was left until it is sent. The thanks is not a
  toast: "Dzięki, dotarło." comes out of the same control on the spring and
  leaves after about 2.5 seconds
  (`webapp/src/features/moderation/FeedbackThanks.tsx`). A failure stays in
  the note, in `--bs-danger`, and is a toast as well.
- Settings has no account row. Your profile, or "Zaloguj się" for a guest,
  is the first row of the phone account menu and the last item of the rail,
  one step before Settings; a second copy here was left from the time
  before that menu.
- The form (for a bug or an idea, which needs an
  account) is reachable without digging: a row in Settings ("Opinia"), the last row
  of the phone account menu and a rail item above Ustawienia (both "Opinia",
  one word so the rail label stays on one line, with a plain speech bubble:
  an exclamation mark reads as an error and puts people off), and
  one quiet caption line after the last post of the feed list ("Coś nie
  działa albo czegoś brakuje? Napisz."), never in the phone card row. No
  banner, card or popup. A guest gets the sign-in prompt from each.
- The legal sheet opened from Settings by an account that accepted is for
  reading: the same text and links, "Zaakceptowano · <date>", one "Zamknij"
  button and no switch. The rules step after sign-in keeps its age switch.
- Account deletion sits alone in the last group of its page, in
  `--bs-danger`. Its dialog repeats what is deleted and asks for the
  @handle typed out before the danger button works; it is still two taps
  from Settings. Log out is a plain row, not a danger action.
- A sub-page has a back button, and Escape returns to the previous page.

### Profile

Following is one-way in the data. Two people who follow each other are friends
(Znajomi), and that is the word the UI shows.

- The header shows no follower or following numbers, and neither do the tabs.
  The name shows once: the header's title (the name, with the post count in
  words as its caption, "285 wpisów") fades in only after the profile's own
  name has scrolled under it, and while the profile still loads. Opacity
  only, so nothing moves.
- Someone's profile has two actions beside the picture: the message icon
  button and Obserwuj. Report and block sit in the header's "more" menu
  (block in `--bs-danger`). Your own profile has "Edytuj profil", an outlined
  pill without an icon.
- The status line is `--bs-text-secondary`, never the accent, so it does not
  read as a link. A profile without a cover photo has no cover box: the
  picture (72px) starts under the panel header with the actions beside it,
  and nothing shifts, since whether there is a cover is known with the
  profile, before it paints (only the photo itself arrives later, into a box
  that is already there). The editor keeps the box as a quiet wash,
  `--bs-accent` at 14% over `--bs-surface-raised` with a `--bs-border`
  hairline, since it holds the camera button that adds a cover.
- The profile editor changes each picture where it is: a round 44px camera
  button in the map label glass (white while the map is light) on the cover
  and on the picture; "Usuń zdjęcie" is a
  quiet text button beside the picture.
- Tabs: Wpisy, Znajomi, Obserwowani. Znajomi lists mutual follows, Obserwowani
  the people the profile follows. There is no public followers tab.
- On your own Znajomi tab, people who follow you and whom you do not follow
  back come first under "Obserwują cię", with "Obserwuj też" on each row. The
  friends follow under a "Znajomi" heading. Following back moves the row there.
- The follow button reads by the relation: Obserwuj, Obserwuj też (they follow
  you), Obserwujesz (one-way) or Znajomi (both ways). Filled while you do not
  follow, outlined once you do. Tapping it still follows or unfollows.
- "Publiczna lista znajomych" (Settings, privacy) off: the Znajomi and
  Obserwowani tabs stay. Someone who may not see the lists gets one neutral
  line in place of the list. A friend sees mutual friends only, under a muted
  line "Widzisz tylko wspólnych znajomych". Your own profile shows a muted line
  that your list is private.

### Messages

Private messages open in the right panel (a full-screen sheet on a phone), like
notifications.

- The header has one refresh icon, "Odśwież wiadomości" (a menu of one row is
  never shown).
- The list has two text tabs, Skrzynka and Prośby, and reuses the notification
  row: avatar, name, time, an accent dot when unread, one line of the last
  message.
- A chat is a column of bubbles: yours on the right in an accent tint, the other
  person's on the left on the raised surface. Time sits under the bubble with
  one quiet action cluster: react, then delete for your own message or report
  for theirs. With a mouse the cluster shows on hover or focus and its space is
  always kept, so nothing moves.
- Reactions: six fixed emoji (heart, laugh, wow, sad, thumbs up, fire), one per
  person per message, only in an accepted chat. The react button opens one row
  of emoji over the bubble. On touch a long press on the bubble opens the same
  row with the message's own action under it (one menu), and a double tap
  toggles the heart; a mouse keeps double click for selecting text. A reaction
  is a small pill on the bubble's bottom edge, at the bubble's outer corner,
  drawn inside the time line so the list never changes height. The same emoji
  from both people is one pill with a 2; your own pill is a button that takes
  it off. The change is optimistic and rolls back with a snackbar.
- A first message to a friend, or to someone who follows you, lands in
  Skrzynka for both at once. Anyone else gets it in Prośby.
- The bottom of a chat is the composer, or a notice in its place: accept or
  decline for a request, a waiting note after your first message, or that the
  person takes no messages.
- A message written from a post quotes it in one line above the text.
- You reach a chat from a profile (an outlined icon button next to Obserwuj) and
  from a signed post (an action in its action row). Anonymous posts have none.

### Guests

A guest reads everything a member reads: every post, its replies, profiles
and places. Signing in is offered, never pushed.

- One quiet way in, where the account avatar sits: the rail's Sign in item
  (wide), and on a phone the account button beside search, which opens the
  account menu with Sign in first. Both open the sign-in
  prompt first, never the Google page directly, since the prompt carries the
  age line and the links the law asks for. Nothing else asks a guest
  to sign in: no banners, cards, intros or "Sign in to ..." labels in the
  feed, the map or a post.
- Controls that need an account (thanks, save, reply, follow, message,
  report, block) look and sit exactly as for a member. A tap opens the one
  sign-in prompt, `SignInPrompt` (`webapp/src/features/auth/SignInPrompt.tsx`):
  the small dialog, the title "Zaloguj się", one line saying what the action
  needs, one quiet line "Dla osób od 16 lat." with the Regulamin and
  Prywatność links above the Google button (read before going to Google, as
  the law asks), the Google button, and "Nie teraz". For a report "Zgłoś
  bez konta" (be-spotted.org/report) is a text button left of "Nie teraz"
  (the dialog's `tertiary` action), not a third link style. After signing in the person comes back to where they
  were, the open post included.
- The reply field of a guest is the field's own empty shape, same height; a
  tap opens the prompt.
- A guest finds people like a signed-in stranger
  (`GET /api/public/users/search`: the same matching, never a banned,
  shadowbanned or deleting account). Against a backend without that route (a
  `404`), a guest's "@name" shows one quiet row, "Szukanie osób wymaga
  konta.", with no button, instead of an empty result.
- No "+" for a guest anywhere: not on the map, the rail, the phone list, an
  empty feed or the `n` key. Its place closes up, and since the signed-in or
  guest shell is decided under the boot splash, nothing moves when the
  session resolves.
- Someone's profile is public, like on Facebook: a guest sees what a
  signed-in stranger sees, the header, the public posts and the Znajomi and
  Obserwowani lists when the person keeps them public (the
  `/api/public/users/:id/*` routes, the same visibility code). Anonymous and
  followers-only posts never show. Follow, message, block and report sit as
  for a member and open the prompt. Only while a backend lacks those routes
  (a 404) the profile shows the header and a plain `EmptyState`.
- `tests/web-shared-controls.test.mjs` fails when another file renders a
  sign-in call to action or hides one of these controls from a guest.

### Loading, empty and error states

- Lists load with skeleton rows shaped like the content, not a lone spinner.
  Only a first load shows them; a list that refreshes keeps its rows, and an
  empty list that refreshes keeps its empty state.
- Empty states say what is missing and offer the next action.
- Errors say what failed and offer a retry. A list that failed with nothing
  to show says so in its place with "Spróbuj ponownie" (`EmptyState` with
  `error`). A failed refresh of a list already in view keeps the list and
  says so in one quiet line with "Spróbuj ponownie" (`FeedStaleNote`), never
  a row on top that would push what the person reads: wide in the feed
  header's caption line, on a phone a dark label at the top left. It names
  the case ("Brak połączenia. Widzisz zapisane wpisy." while offline, else
  "Nie udało się odświeżyć. Widzisz zapisane wpisy.") and stays until a load
  works. A post that fails to open says "Ten wpis nie jest już dostępny."
  only when the server says it is gone; a lost connection or a server error
  says "Nie udało się wczytać wpisu." The rail keeps its items on a failed
  load: the web keeps the last runtime switches the API gave.
- A photo that fails to load keeps its box, dark like its loading state, with
  a muted image glyph; the browser's broken image and alt text never show.
- A person without a picture, or whose picture fails, shows their initial on
  a neutral disc (`ProfileAvatar`, `--bs-surface-hover` with a `--bs-border`
  hairline, so it shows on the light canvas too), never the Bespotted mark,
  so no user's post looks official.
- There is one loader from launch to the first real frame, never two stages.
  Web: the boot splash in `webapp/index.html` (logo tile, name, spinner on the
  theme canvas, centered) stays until auth settles and shows again whenever
  auth reloads, for example on sign-out. It offers a reload after 45 seconds.
  Mobile: the native splash shows only the mark and cannot follow the app
  theme, only the system scheme. The in-app loading screen draws the same
  image at the same size and position on the same system-scheme background,
  plus a spinner below it.

### Loading: paint once

A page arrives in its final shape. Nothing appears, jumps, and jumps again
before it settles.

- Reserve space. Every image and avatar has its size before it loads. A post
  row keeps the place of what it will show: the photo box (the API gives no
  photo size, so the side panel uses a fixed 220px box at the column's full
  width) and the reply preview when the post has replies. Bars
  and banners that may appear are part of the first paint or wait for the
  next visit.
- Decide before painting when the answer is cheap. The signed-in shell waits
  for Clerk under the boot splash, so the rail and chips paint once. The
  silent location fix starts at boot; the feed holds its skeleton until the
  position and the topics answer (at most 1.5s), so rows never reorder or grow
  pills after they show. The phone sheet starts at its map state height.
  Stored choices (consent, a closed intro) are read before the first paint.
- Skeletons, not spinners, where rows will come, shaped like the rows and
  replaced in place. One loader at a time: wide, the panel skeleton; a phone
  in the map state, the map spinner. No empty-state text while loading.
- A skeleton never flashes. It waits 250ms unseen, then fades in
  (`--bs-duration-base`), so a fast answer goes straight to its rows or its
  empty state. The wait lives in the skeleton lists themselves (`PostSkeleton`,
  `RowSkeleton`), web and native, not in each screen.
- Late arrivals stay calm. What depends on a slow network answer fades in
  (`--bs-duration-base`) into space that was already reserved, in one group
  (the followed people in the rail). Never move content the person may be
  reading or about to tap. A dialog is either in the first paint or fades in
  when it arrives later.
- One deliberate entry motion: the phone card row glides in from the right
  once per page load, to show it moves sideways. It uses transforms, so it
  never shifts layout. Everything else is still.


### Composer: nothing moves under the pointer

Nothing the person points at, and nothing above it, moves because of their own
action. What must appear does so in space already reserved, or below
everything else.

- Chips keep their place and size. A chip is as wide as the widest text it can
  show in the current language (`StableLabel`) and has a fixed height: 36px
  high, 12px sides, an 18px icon 6px from the text. A chip that does not apply
  stays with its usual outline; it never leaves the row. A tap on the locked
  lifetime brings up the helper line's "Wpis zniknie…".
- The text field has no resize grip, 17px text, a one-line placeholder ("Co
  się tu dzieje?") and no spellcheck squiggles (tags, mentions and place codes
  are not words). Size limits are not printed: a file that is too large or
  too long gets an error that names the limit.
- An event's time is shown once, at the start of the helper line under the
  row, and checked in the Event menu. The calendar starts the week on Monday
  in both languages and leaves out weeks that are already over.
- Choices open as a menu over the form, so the form does not move. Only the
  date and time picker opens under the chip row, and it grows only downward
  and fades in where it stands. Opening it scrolls the form only when it would
  end below its visible part: once, smoothly, just far enough to show its end
  and never past its start, inside the form's own scroll area, so the page and
  the map stay still. The form keeps its scrollbar gutter, so starting to scroll never
  narrows it, and the primary button stays pinned at the bottom.
- The text field has a fixed minimum height; its counter and error line always
  hold their line, and suggestion lists float over the form.
- "Opublikuj" (and "Zapisz zmiany" when editing) wears the one disabled look
  until the post has text, like "Odpowiedz" under a post, and while an event
  has no photo or video, with that reason beside it: a button that only
  answers with an error never looks ready.
- The photo preview is a box of fixed height under the photo row, so the row
  never moves; only what is below it does.
- The place row is one line; its privacy line keeps its space while hidden, so
  dragging the pin never changes the form. The place name wins its space: no
  "Trafi do:" prefix on screen (screen readers still hear it), and on a phone
  the name itself (with a small pencil) is the move button; at peek one short
  "Gotowe" brings the form back.
- Phone sheet: the stops depend on the screen, not the content, and the form
  keeps the same spacing at every stop, so a stop change moves the sheet as one
  piece.
- Measure it: a probe that records every composer part's box before and after
  each interaction must show zero movement for the chips, the text field, the
  photo row and the button.
## Operator panel

The operator panel (`admin/`, `admin.be-spotted.org`) is a tool for one person
who uses it daily. It follows T3 Code more closely than the product does:
dense, calm and predictable. It imports `webapp/src/styles/tokens.css` and
uses the OLED (black) theme, or light only when the system asks for light; it
has no navy dark variant. Its primitives live in `admin/src/ui/`; a new page
uses them and adds no control styles of its own.

- Shell: a sticky top bar on `--bs-surface` with the brand mark, the page links
  (current one with the 4px accent underline) and an account menu (avatar
  initial; name, email and Clerk id inside, then "Wyloguj"). Content sits on
  `--bs-canvas`, at most 1280px wide with a 24px gutter (16px on a phone).
- Page header: title in `--bs-text-title`, one caption line under it, page
  actions (refresh, the one primary action) on the right.
- Cards on `--bs-surface` with a 1px `--bs-border` and `--bs-radius-lg`. In a
  card the content under review is the largest text (17/24); reason and
  metadata follow in secondary and tertiary caption; actions come last.
- Actions: one filled primary per view or card. Destructive actions are
  outlined `--bs-danger`, grouped at the end of the row behind a divider
  (their own line on a phone). The final confirm of a destructive step is
  filled `--bs-danger` with `--bs-canvas` text; focus starts on "Wróć".
- Selection: segmented controls for small fixed choices (range, sort, kind),
  tabs with count badges for queues. Native selects only for long lists.
- Numbers: Polish formats, tabular figures in tables and axes, proportional
  figures in tiles. Stat tiles: label, a 34px value, the change against the
  previous period (arrow, sign, percent; neutral when the base is zero).
- Charts: inline SVG, one series per small chart or two stacked with a legend,
  zero-based axes with at most five round ticks, thin bars with a 4px rounded
  data end, weekends shaded, today labelled "dziś", the peak labelled, and a
  readout line instead of a floating tooltip. Series colors are tokens
  (`--bs-accent`, `--bs-park`, `--bs-meetup-strong`, `--bs-like`); text never
  takes a series color. Every chart has a table or list with the same numbers.
- Tables only for tabular data: at most six columns, rows at least 36px,
  numbers right-aligned, zeros dimmed, sticky header, zebra rows, scrolling in
  their own frame. Anything else is a card list, a chart or a map.
- Places are edited on the map: circles to scale in the accent, names as pills
  on the top edge, map hubs as pills on their point (renamed with an amber
  square, hidden struck through and dashed), the form in the side column.
- States: skeletons shaped like the content, empty states that say what is
  missing, errors with the server's text and a retry, and a refetch that dims
  the old content instead of replacing it.
- Loading: `index.html` paints the top bar and a page skeleton before any
  script runs; React keeps that shape until the page can draw whole. Card
  pictures load only near the viewport, a video only when played.
- Phone: one column, 44px targets, the top bar's links scroll sideways.

## Map language

The map exists to choose where to go and whom to meet. Parks, squares, cafés
and other meeting places are emphasized; roads, transit and commercial noise
are quiet. Style tuning lives in `src/features/map/mapStyleTuning.ts`, the
colors in `src/features/map/mapStylePalette.ts`.
Every theme recolors its hosted style there: the dark and OLED maps are
navy-led, and the light map tones Liberty toward the brand (white streets with
lavender-grey casings, calm blue water, clear soft greens, no yellow or orange
roads).

- Every map reads in the same steps: ground, buildings, streets, main roads.
  On the dark maps each step is lighter than the one before, so a block, a
  street and a main road never share a tone.
- Buildings are flat at every zoom. The map is seen from above, where raised
  buildings only add grey walls beside each block.
- On the light map the ground is a clear step darker than the white streets
  and buildings a step darker than the ground, so the street net reads
  without leaning on its casings.
- A footpath is one thin solid line, never a row of dashes.
- No one-way arrows and no ticks on tram tracks: they are for driving.
- Squares and pedestrian zones are a plain near-white, not a texture.
- The green wash of national parks and protected areas is for the far zooms
  and ends by zoom 12: a whole old town can be a protected area.

- Green areas use the park role; their labels are readable from zoom 14.
- Meeting-place POIs show a grey label from zoom 14.5 and no dot: on the web
  nothing on the base map is lavender or dot-shaped, so nothing passes for a
  post at any level (`webapp/src/features/map/quietBasemap.ts`).
- At campus zoom the base map's own names step back behind the posts: below
  zoom 17 every point of interest is at 60%, shop and food names wait until
  16.5 (bookshops and statues too: OpenMapTiles files them as `library` and
  `artwork`), and only university, school and library names stay at full
  strength. Stop names are grey, never the style's blue, and road numbers end
  before the Hubs level (`quietBasemap.ts`, the app and the web alike).
- The base map shows no region or country names. Before the Areas level (10)
  it names only large cities, faintly (35%), in grey and in their own
  language, and not a city that has a square: the square names it
  (`useBasemapCityNames.ts`). Towns and smaller places start at the Areas
  level.
- The look comes from the landing page film. Share the look and these numbers,
  not code: `src/features/map/spotPin.ts` holds them for the app and the web.
- A post is a round pin: a disk (dark; white with a 20% black track on the
  light map, `spotPinImages.ts`, `assets/map-pins/light/` in the app), a ring
  for the time it has left, a stem, and
  a small reply badge when it has replies. Its face is the author's initial, a
  meetup's hour when it is today and its date (`4 gru`) on another day, or the
  incognito icon for an anonymous post. A meetup that has started reads
  `teraz` / `now` in place of its hour, from its start until its post ends and
  for at most 6 hours, because a meetup has no end time of its own. The face
  changes at that minute on the web and in the app
  (`src/features/map/usePinClock.ts`). A post's photo (a video's poster) or
  else its author's picture replaces the initial, cropped to the circle; an
  anonymous post shows only its photo, never its author's picture. The app
  draws the server's square pin copy under a frame with a round hole, and the
  letter shows while it loads or when it cannot.
- A post being edited or read that has no pin of its own, like one that has
  ended, gets a faded pin you cannot click at its place.
- Round means one post, square means a place or a group. Lavender `#B39FEF` is
  for posts, `--bs-meetup` only for meetups, and your own posts get no color of
  their own.
- Notes: up to ten lone spots with a short post (at most four words and 24
  characters) and room get a light note above the pin with its whole text,
  only at the Spots level (from zoom 16), in the app too. A longer
  post is never cut into a note; it stays a plain pin. The selected spot goes first, then meetups within
  a day, then the spots nearest the center. Notes never overlap each other,
  never cover another pin, a hub or your location, and stay inside the visible
  map. They fade out while zooming. The note of a hovered or open post hides
  (the feed or the post's detail already shows its text) and fades back after;
  the mouse resting on that hidden note still counts as hovering its pin.
  Notes of the other pins stay.
- Cards and spot notes are light in every theme: `--bs-map-card`, dark text, a
  soft shadow, no glass and no border. On the dark maps they are the only
  light things. A place's name above its square, the place names while
  placing a new post, the "Twój wpis trafi tutaj" hint, the stale-list note
  and the map sources button are glass in the map's tone: dark on a dark
  map, white glass with dark text on the light map, so nothing on either map
  reads as a hole or a glare (`--bs-map-label`, `--bs-on-map-label`, a 1px
  `--bs-map-label-line`), and a place name is at most 150px wide, so it stays
  on screen beside its square. A place name never sits under a control that
  floats over the map (search, feed pills, account buttons, "+", locate, the
  map's own buttons): it fades out until the map moves it clear
  (`webapp/src/features/map/hubLabelInset.ts`). On web the map shows no cards at all: a pin
  only grows. In the app a post card leads with the post, then its age and
  distance. Hubs and groups have no card: hovering one only lifts its square.
- Tapping a square (web): only a named hub (a place with its name above the
  square, at any level) opens its group panel. Any square without a name, an
  area, a district or a cluster of free posts, zooms in instead, centred on
  its posts, at least 0.3 past the start of the first deeper level where its
  posts no longer share one square, so it splits with the usual animation,
  and never past the start of the Spots level (16.3) in one tap; a city's
  square flies into the city. No panel opens. Posts that all stand on one
  spot (within 15 m) cannot split, so their square opens its list. The move
  counts as the person's: the feed follows the new area, and on a phone the
  card row and the sheet keep their rules. On wide web the cursor over a
  square without a name, and over a city's square, is the zoom-in cursor; a
  named hub and a pin keep the pointer. Named hubs are buttons, so Enter on
  one opens it (a city's square flies in); squares without a name are drawn
  in the map's canvas and take no keyboard focus. The rules live in
  `src/features/map/groupTap.ts`.
- Group panel: a place can hold a thousand posts, so the map never lists them
  all. Clicking or tapping a named hub puts its posts in the feed panel
  (the side panel on web, the bottom sheet raised to full on a phone) with a
  back arrow, the place as title, the count line, and sort tabs: "Najpierw
  wydarzenia" / "Events first" (default: coming meetups first, then the
  newest posts; named for what it does, since most of a place's posts are not
  events), Newest, Popular. Rows
  are the feed's own post rows and load as you scroll. Behind it the map fits
  the group's posts, at least into the next level. Picking another feed,
  Escape or Back closes it. Renaming or hiding a place is done in the
  operator panel, never here.
- A meetup's time shows once. Today the pin has the hour and a post card adds
  nothing. On another day the pin has the date, so the card adds the hour. A
  hub's square has neither; its group panel rows carry them.
- Levels (web): posts are grouped by level, never by the exact zoom, so
  zooming changes groups only when the map crosses into another level, never
  inside one; within a level only new posts nearby regroup them. Country,
  from the map's min zoom to 10: one square per city with live posts for this
  feed, on the city itself, with the city's name above it like a hub and its
  number of posts (from `GET /api/spots/cities`, so the map never loads every
  post in the country). A post counts toward the nearest city of the backend's
  list within 150 km (every place in Poland is). A city without posts shows
  nothing. Two city squares within about 72px at the min zoom merge into the
  one with more posts, which keeps its name (Gdynia takes Gdańsk). A post
  alone is no pin here. Tapping a city zooms into it, to the Areas level,
  where its square splits into its areas. Zooming toward a city, hovering
  its square or tapping it fetches its posts ahead, so they are there when it
  splits. Areas,
  from 10 to 12.5: the places an admin added (only the outer one of nested
  places) and squares of other posts within about 72px at the zoom where one
  city fills the shorter side of the view (10.4 on a 1280x800 window, 10 at
  least). Districts, from 12.5 (the app opens at 13.5): the same places and
  squares of other posts within about 72px at zoom 13 (about 440 m). Hubs,
  from 14: places as hubs and squares of other posts within about 72px at zoom
  14 (about 220 m). Hubs, inner, from 15: the Hubs level with every place
  that has places inside it opened up (see nested places below); everything
  else stays exactly as at Hubs and does not move. Spots, from 16: every post
  is a pin, fanned out when they share a spot. A deeper level starts at its
  boundary and ends only 0.3 below it. A level measures its pixel rules once,
  at a fixed zoom (the min zoom for Country, the city zoom for Areas, 13 for Districts, 14 for Hubs, 15
  for the opened places of Hubs, inner), and switches during the gesture. A hub
  sits on its place, any other square on its most central post, never on an
  average. A hub and another square that would cover each other merge into the
  larger one, which keeps its spot and its name (or none). A post alone in its
  group is a pin at every level. The map is never empty where posts are
  known: when the zoom's level has nothing on screen there (a city's posts
  not loaded yet, or a square whose posts are on screen but whose anchor is
  not), the level shown so far stays while it has marks on screen, so a
  city's square stays until its posts are in and the map has drawn them,
  else the nearest deeper level with marks on screen shows
  (`src/features/map/levelInView.ts`). The rules live in
  `src/features/map/mapLevels.ts`, `src/features/map/spotLayout.ts` and
  `src/features/map/countryLayout.ts`. The map zooms in to 18 at most and out
  until all of Poland fits the view, and pans only over Poland with a margin
  (`src/features/map/countryCamera.ts`).
- Country panel (web): at the Country level the feed panel lists cities,
  not posts, under the title "Polska teraz" / "Poland now". One row per city
  with live posts in the current feed (Okolica, Wydarzenia, Obserwowani or a
  topic), as the shared list row: the city's name; how many posts are live
  and, only when above zero, how many events start today and this week
  ("12 wpisów · 2 wydarzenia dziś · 5 w tym tygodniu"); under it one line of
  the city's newest visible post with its age, never its author and never
  the most liked. The person's own city comes first, then the others by
  distance from them, nearest first; without a position the launch city
  (Wrocław) leads. Nothing is ranked by popularity and there is no stream of
  the newest posts in Poland. Hovering a row lifts its square and hovering a
  square lights its row, like post rows and pins; a city merged into a
  neighbour's square lifts that square. A square that took in neighbours
  names them as a count after its city ("Katowice +3"), since its number is
  theirs together; a row and a square show the real count and cap it the
  same way only past 999 ("999+", "999+ wpisów"), so a merged square never
  reads "99+" beside a city card with a smaller number. A tap on a row, a card or a square
  flies into the city at the Areas level, where its square splits, and the
  panel turns into that city's own feed; Back, Escape or the browser Back
  returns to the whole country. The panel loads with row skeletons and says
  so when no city has posts. On a phone the card row under the map shows one
  card per city (name, teaser, counts) in the same order; the card in view
  lights its square but the camera stays on the whole country, a tap zooms
  into the city, and the list state shows the city rows. The rules live in
  `src/features/map/countryPanel.ts` and
  `webapp/src/features/map/CountryFeed.tsx`.
- Splits and merges (web): when the level changes, or new posts regroup the
  level shown, markers move instead of swapping. A group that splits sends
  its children out from its own anchor to theirs while its square fades in
  place; groups that merge move to the parent's anchor and fade into it while
  the parent fades in. Markers are related by the posts they hold, never by
  where they sit. A marker that keeps its posts' group and its place does not
  move, even when its count changes, so a post that only joins a group moves
  nothing. Markers with no related group fade in or out where they are.
  Motion lasts `--bs-duration-base` (220ms) with `--bs-ease`, no bounce or
  overshoot; with more than 30 moving markers in sight everything that
  changes cross-fades in place for `--bs-duration-fast` (140ms) instead.
  Markers out of sight swap at once. A new switch during one (a fast zoom
  across two levels, posts arriving mid-zoom) carries every marker on from
  where it is. The moving markers are copies drawn over the map that follow
  it while you zoom, and the real ones come back in the frame the copies go.
  A hub's name hides with its square and fades back after; notes and the
  open pin wait until their pin has landed. With `prefers-reduced-motion`
  every change is an instant swap. The rules live in
  `src/features/map/groupTransitionPlan.ts` and
  `webapp/src/features/map/groupTransitions.ts`.
- Starting place (web): the map never waits for a position on a return
  visit. A link to a post always wins and moves the map itself. A returning
  visitor's map starts, visible in its first frame, at the camera they last
  looked at (only the camera is stored, rounded to about 100 m), unless the
  place of their last position fix lies more than 60 km from it: then it
  starts there, at the normal zoom. A fix during the visit only moves the
  dot. Only a first visit on the device (no stored camera) decides from a
  position, and only from one the browser already holds (a cached read of at
  most 300 ms, never a prompt or a new fix): without one, the launch campus;
  near the launch city (60 km), on the person at once; farther, the map waits
  behind its placeholder for the post counts per city, at most about 1 s in
  all, and opens on the person when a city with live posts is within 60 km,
  else on the nearest city with posts at zoom 10.6, else on the launch
  campus. The camera never jumps after the first visible frame. The feed and
  the phone card row start on the same place: the area of the stored camera,
  the person's surroundings, or the area of the nearest city. The rules live
  in `src/features/map/startCamera.ts` and
  `webapp/src/features/map/startCameraStore.ts`.
- First draw (web): the map shows its markers once, already settled. Nothing
  is drawn until the position check has answered, the posts for the current
  place with their points (or extra pages), the admin's places, at the Hubs
  levels the tile places of the view and at the Country level the city counts
  are in, at most 0.5 s after the map first rests (4 s at the latest). If the
  wait runs out first, the map shows the posts it already has (this visit's or
  the stored ones) and the late load changes them in place. Pictures never
  hold the markers back: a pin shows its letter until its picture is in, then
  the picture replaces it in place. The markers appear by themselves, with no
  copies drawn over the map, so nothing vanishes or relabels after the draw.
  The pins of the posts the map knows are painted ahead in idle time. The
  rules live in `webapp/src/features/map/useCalmLayoutInputs.ts`.
- Zooming (web): a level switch is the user's: it flips in the frame the camera
  crosses the boundary and plays split and merge. Data never splits or merges
  in front of the user: a load's feed page and its points change the map once,
  together (or after 1.5 s at most); new or gone posts and count changes fade
  in place; only a post published after the page opened moves into its group.
  Tile places read after the map rests wait for the next move. Zooming in
  never drops the posts kept within 40 km, and every kept post's picture is
  fetched ahead (the ones in view first), decoded and shrunk to the pin's
  size off the main thread, and swapped into its pins while the map rests,
  so zooming back out or into pins shows them at once. Any user move of the
  visible area, a mouse-wheel zoom included, makes the feed follow the map
  once it rests.
- Kept posts (web): the map keeps the posts it has already shown while you
  zoom and pan, so a post on screen never vanishes because the feed reloaded
  another area. It drops a post when a fresh page proves it gone, when it is
  deleted, hidden, expired or its author is blocked, and when it lies more
  than twice the loaded area (and at least 40 km) away; it holds at most 300, dropping the farthest
  first. Another feed, signing in or out, hiding official posts and the logo
  start it over. Beside the feed's first page the map asks for the points of
  every post in the view (up to 300, nearest first): place, meetup time, pin
  face and counts, no text. A post known only by its point draws its pin and
  counts in its group; its card loads when it is opened, hovered or reached in
  a group panel, whose rows wait for their cards in order. Against a backend
  without the points route the map loads up to two more feed pages instead,
  while the last post of a page still lies inside the view. The feed list
  shows what the feed returned, and while a new area loads, the map's posts
  there (never one known only by its point); a group's count and its panel
  list the map's posts. The rules live in
  `webapp/src/features/map/controller/mapSpotStore.ts` and `mapPoints.ts`.
- Groups: the same numbered square as a hub, without a note.
- Place hubs: at the Hubs level, two or more spots near a named social place
  gather on that place as a numbered square, with a note like
  "Ogród Japoński · 3 wpisy". Social places are parks and gardens, sport
  venues, cafes, bars and restaurants, cinemas and other culture, castles,
  schools, universities, malls and supermarkets. Monuments, statues and
  murals, attractions, playgrounds, pitches, small shops (bookshops and music
  shops too), ruins and kindergartens keep their map label but
  never form a hub: the list lives in `src/features/map/placeHubPoi.ts`. Hub photos have no
  backend yet, so the square shows only its count. Never invent data for it.
  Parks and gardens win over a cafe at a similar distance. A hub reaches at most
  about 120px on screen from its marker at zoom 14. Hubs whose markers would
  overlap at the level's start merge into the larger one. Tapping a hub opens
  its group panel and zooms in until its spots stand alone.
- Nested places (web): a place an admin added belongs to the smallest other
  added place whose circle holds it whole (10 m of slack, ties by id, so two
  near-equal circles are never each other's parent). A place on the map
  tiles hangs under the circle around its point, but only added places make a
  parent. A post belongs to the smallest added place around it. Up to the
  Hubs level a parent is one square with its name and the posts of its whole
  tree, and the places inside it are not drawn. At Hubs, inner a parent's
  square opens: the places inside it show as hubs with their own posts
  (two or more, else a pin), and the parent's other posts become pins or
  small groups by the rules of free posts. A place inside with places of its
  own opens the same way, with no extra level. Places without places inside
  them look the same at Hubs and Hubs, inner. Tapping a parent lists all its
  posts and lands at Hubs, inner or deeper; tapping a hub that would look the
  same at Hubs, inner skips it. The editor shows an added place's parent
  ("W: PWR") and how many places lie inside it. The rules live in
  `src/features/map/placeTree.ts`.
- Placing a post (web): the composer lands at the Spots level (zoom 16), or
  keeps a closer zoom, so every post nearby is its own pin. The other posts
  stay as context at 70% and do not react: a click or tap anywhere moves the
  new pin. The place the post goes to (the smallest added place around the
  pin, else the nearest tile place in reach) has its solid circle and its name
  in a filled accent label under the circle. The added places the pin can aim
  at are faint dashed circles with their names in small light labels: every
  place around the pin, the places inside those (the other buildings of the
  campus) and any place whose edge is within 300 m. Tile places get no circle
  unless the post goes to them. While placing, the target's own square
  hides, and a square whose place has a label drops its note, so a name never
  shows twice. While the pin is dragged its note fades out, the place row and
  the circles switch only when the pin crosses into another place, and nothing
  regroups. The rules live in `src/features/map/placingCircles.ts`.
  Closing the composer without publishing (X, Escape, Back) eases the map
  back to the camera it opened from, the same move as the way in; the card
  row keeps its card. A published post keeps the camera on it. On a phone
  publishing ends in the map state with the new post's card in view, the same
  state as "Pokaż na mapie", so its pin is seen to land; a wide screen opens
  the post beside the map.
- A finger held on the map starts a new post at that place (touch and pen;
  the mouse has the "Nowy wpis" button and its shortcut). Only on the bare
  map: a pin or a square under the finger keeps its tap, and the hold follows
  the add button's rule, so a guest has none and nothing may cover the map.
  After 120ms the new post's pin grows out of the place under the finger for
  430ms while a ring closes around the finger. Let go sooner, move 10px (a
  pan), put a second finger down or zoom, and the pin goes back into the map
  in 140ms. Held to the end, the pin answers once (14% over its size and back
  on the spring, with a tick where the browser can vibrate) and the composer
  opens as the finger comes up, with its own pin on that place and the map
  eased to it like after the button. With reduced motion nothing grows; the
  hold still works. Web: `webapp/src/features/map/useMapHold.ts`; app:
  `src/features/map/view/useMapHold.ts` (a long press of the gesture handler
  over the map, so the map keeps the finger until the hold fires); the numbers
  are in `src/ui/tokens/mapHoldMotion.ts` for the web and the app.
- Opening a marker: the pin grows from its tip out of the map's own drawing with
  no bounce, and the other posts dim to 78%. An opened post gets no card on
  the map, since the post itself is on screen. Hubs and groups do not dim. A
  spot inside a group or hub never grows its own pin over the square.
  On web, hovering a pin or a note, hovering a post row and opening a post all
  grow the pin the same way, never with a card, and dim the other posts. The
  mouse has to rest on a marker for a moment (120ms), so crossing the map opens
  nothing, and moving from a pin to its note keeps it open.
  In the app, a hovered pin whose row is not in view gets a card that slides in
  from the marker's side, and only what is really under the card fades out. In
  the app, the last spot opened stays open after
  its detail closes, until a gesture or a tap on the map. Its card sits under the
  pin, as on the landing page on a phone.
- Phone card row, web: while a finger swipes the row, the pins follow the
  cards. Each of the two cards the row is between has its pin as open as the
  card is in view: the open pin gives way as its card leaves and the next
  card's pin grows by the same share, with no easing, because the finger is
  the motion. A swipe called off puts both back. When the row rests, the pin
  the swipe grew opens from the size it has. The map still moves only once
  the finger is off. Only a touch does this, not the arrow buttons, and not
  with reduced motion (`webapp/src/features/map/cardSwipe.ts`). The app's
  open pin follows the row through one shared value on the UI thread
  (`src/features/map/view/cardSwipeValue.ts`); the next card's pin is still
  the map's own drawing and grows once the row rests.
- The app draws pins and squares as map layers from the images in
  `assets/map-pins/`. `scripts/generate-map-pin-sprites.mjs` makes them from
  `spotPin.ts`, so run it after changing those numbers. Notes and the open marker
  are native views. Notes rest while the map moves.
- User location: an accent dot with a canvas-colored border and a soft
  accent ring. It never uses the spot or meetup colors.
- A map tile that fails to load is asked for again by itself, with no
  button: a few quick retries, then every half minute while the page is
  shown, when it is shown again, after the map rests and when the
  connection comes back (`webapp/src/features/map/tileRetry.ts`). A style
  that cannot load at all says so in one line over the map.
- Controls floating over the map use `--bs-glass`, `--bs-radius-md` and a
  border.
- The locate control shows an outlined crosshair. While the map is centered
  on your position it switches to the crosshair with a center dot in the
  accent color, and back as soon as the map moves away. When your dot is out
  of sight (off the map or under the cards), it shows an accent arrow that
  points to it from the middle of the visible map and turns with the map.
  While locating it keeps the pulsing crosshair.
- Places and parks sit one step behind spots and groups: muted labels,
  small dots and soft green fills, so the content stays the loudest layer.

Avoid halos and extra colors on a marker. A pin's parts are listed above, and
nothing else goes on it.

## Motion and feedback

Motion explains change: sheet and panel transitions, selection and content
arriving after a direct action. The interface answers the person: what they
touch gives way at once, and what they did is seen to happen.

- Routine feedback: `--bs-duration-fast` (140ms) to `--bs-duration-base`
  (220ms). Major transitions: up to `--bs-duration-slow` (320ms). Use
  `--bs-ease`.
- Looping motion is allowed only for loading indicators, with one exception:
  a meetup that is running now breathes. A 2px ring in the meetup colour
  around its pin's disk swells from 106% to 120% of the disk and settles
  again, 1.7s each way, between 15% and 55% opacity, every ring in step. It
  shows on at most 12 pins at once, on the open pin too, and not on a pin
  that is a moving copy. Styles alone move it, so the map is not drawn again
  for it. With reduced motion there is no ring; the pin still reads `teraz`.
  Web: `webapp/src/features/map/useMeetupBreath.ts` and `pinBreath.ts`; app:
  `src/features/map/view/BreathRing.tsx` (one shared value on the UI thread
  for every ring, each ring a native marker); the numbers are in
  `src/ui/tokens/pinBreathMotion.ts` for the web and the app.
- A spring with one small overshoot is allowed only as the answer to a touch
  or to the person's own action (a press released, a thanks given, a post
  published). Motion the app starts itself (a sheet, a panel, the map, content
  arriving) keeps `--bs-ease` and never bounces.
- No parallax and nothing that moves as decoration. No staggered list
  animation; map notes may fade in nearest first, because they are not a list.
- Feed sheet (phone): a stop that changes by itself (Back, a group opening)
  slides on `--bs-ease` in 180 to 260ms. A sheet the person throws (released
  at 300px/s or more toward its stop) rides a spring from the finger's speed
  for 420ms and passes its stop by a few px, 12px at most, once; at its full
  height it stops without passing, because nothing is above it. Dragged under
  its lowest stop it follows the finger less and less, never 72px, and comes
  back when let go. Web: `webapp/src/features/map/sheetMotion.ts`; the
  numbers are in `src/ui/tokens/sheetFlingMotion.ts` for the web and the app.
- Menu: a popup menu the person opened grows out of the middle of its button,
  from 60% to full size on a spring that passes it once by about 2%, fading
  in over 100ms; it closes at once. With reduced motion it only appears.
- Thanks: when a thanks turns on, by the heart or by a double tap, the heart
  comes in from 60% on a spring in about 460ms, past its size by about 6%,
  once, and 6 sparks of 4px in `--bs-like` leave it evenly and fade in 420ms.
  Taking a thanks back has no answer of its own. The author's count does not
  move: nobody pressed it. Nothing plays with reduced motion. Web:
  `webapp/src/features/spots/actions/playThanks.ts`; the numbers are in
  `src/ui/tokens/thanksMotion.ts` for the web and the app.
- Press: a control that reads as an object (a button, a chip, a round map
  button, the phone's post card) shrinks to 96% under the finger in 90ms and
  comes back on the spring in about 480ms, past its size by about 1%, once. A
  row or a tab only tints. On a touch screen the press waits 60ms and a move
  of 6px first calls it off, so a control does not flinch when a scroll starts
  on it; a tap shorter than that still gets the whole answer. Nothing scales
  with reduced motion. One listener gives it to every control on the web
  (`webapp/src/lib/pressFeedback.ts`, its `PRESSABLE` list); the numbers are
  in `src/ui/tokens/pressMotion.ts` for the web and the app.
- Publish: the pin of a post just published lands. It falls 56px onto its
  place in 240ms, gives way at its tip (7% wider, 12% lower) and comes back on
  a spring in about 480ms, past its height by about 2%, once. A ring in the
  pin's colour spreads on the map under the tip and fades, and the time ring
  draws itself from empty in 620ms. The map does not draw that pin before it
  lands, so nothing fades in first; a pin that is not on the map within 4
  seconds only appears. With reduced motion the pin only appears. Shared:
  `src/features/map/pinLanding.ts`; web: `playPinLanding.ts`; app:
  `src/features/map/view/usePinLanding.ts` on the open pin's view (its pin is
  a fixed picture, so its time ring is whole from the start); the numbers are
  in `src/ui/tokens/pinLandMotion.ts` for the web and the app.
- A post's time ends: its pin leaves the map at that moment, not at the next
  load, and it is seen going out, the landing played backwards. The pin draws
  in a little (4% narrower, 3% taller), then sinks into its tip in 440ms in
  all, gathering speed, and fades over the last part of the way. No spring:
  the app starts it. A clock that fires more than 3 seconds late (a tab that
  slept) only takes the pin away, and with reduced motion the pin only goes.
  Only the map answers: the post's row and card keep their own expired state
  until the list loads again. Shared: `src/features/map/pinExpiry.ts`; web:
  `playPinOut.ts`; app: `src/features/map/view/usePinsGoingOut.ts` (a copy
  of the pin as a native marker stands over it and sinks, the open pin sinks
  itself); the numbers are in `src/ui/tokens/pinOutMotion.ts` for the web and
  the app.
- Phone screens come from where the finger was: every screen (a post, a
  profile, Settings, the composer, a photo) grows out of what was tapped. Its
  layer starts as a window the size and corner of that control, with the top
  of the screen where the control's top is, and it reaches its
  full size in 320ms on `--bs-ease`, fading in over the first 100ms. No
  spring: the screen is content arriving. A post opened from a phone card
  grows out of the whole card; a row of a popup menu is gone once tapped, so
  what it opens grows out of the menu's button (the account button for
  Settings); a tap on the map grows from a 48px circle under the finger.
  Every way back (the back arrow, close, Escape, the phone's Back) plays it in
  reverse: the screen shrinks back into it in 240ms and fades over its last
  100ms, into the control where it is now, or where it was if it is gone.
  The screen Back returns to only appears under it. A screen opened by a tap
  that replaces another one grows over it, and the old one stays still under
  it until the new one is in. A screen with no tap behind it (a link, the app
  itself) keeps the rise every sheet has and falls the same way when closed.
  With reduced motion screens only appear and go, and the wide side panel
  keeps its own slide. Web: `webapp/src/ui/sheetGrow.ts` and `tapOrigin.ts`;
  the numbers are in `src/ui/tokens/sheetGrowMotion.ts` for the web and the
  app.
- A post on a phone can be pulled back by the finger. A finger that starts at
  the top of the post (its list of replies not scrolled) and goes down takes
  the post along: it is the same window it grew through, as far back as the
  finger is down, with its top under the finger. Let go 140px down or 40% of
  the way, counting where the finger's speed would carry it in 0.15s, the
  post goes back like its arrow, from where it is, in the rest of the 240ms
  and never under 140ms. Let go sooner, it comes back whole in 200ms on
  `--bs-ease`, without a spring: nothing is above it to pass into. A post
  scrolled down scrolls, a move that starts sideways is the photo row's, and
  the reply field keeps its touches. Only the post has it: a task that
  cancels (the composer, profile editing) must not be dropped by a slip of
  the finger. With reduced motion there is no pull. Web:
  `webapp/src/ui/sheetPull.ts` and `pullOf` in `sheetGrow.ts`; the numbers are
  in `src/ui/tokens/sheetPullMotion.ts` for the web and the app.
- Haptics on the web: where the browser can vibrate (Chrome on Android, not
  Safari), the web answers what the app answers, with one pulse of 8 to 14ms:
  a thanks or a save toggled, a reply sent, a post published, the feed sheet
  on a new stop, and the phone card row taking another card under a swipe,
  like a detent. A post whose pin lands is felt as the pin touches the map,
  not before. Never a pattern, never for motion the app starts itself. The
  browser gives a length only, no kind of tick, and it is not known to follow
  the system touch feedback switch the app follows, so the pulses stay this
  short. Web: `webapp/src/lib/haptics.ts` and
  `webapp/src/features/map/actionHaptic.ts`; the app's kinds are in
  `src/lib/hapticFeedback.ts`.
- No browser tap box: the web turns off the tap highlight everywhere, and a
  held button, tab or menu item selects no text and opens no callout
  (`webapp/src/styles/base.css`).
- Honor `prefers-reduced-motion`: the result must stay understandable with
  animation off.
- Pressed, focused, selected, loading and completed states must be visibly
  distinct without layout jumps.
- Hover is for a pointer that hovers. A touch screen keeps `:hover` on the last
  tapped element, so on web every `:hover` rule sits inside
  `@media (hover: hover)` (`tests/web-shared-controls.test.mjs` fails
  otherwise). A tap leaves no tint behind, and the phone list marks no row:
  nothing is selected there.

## Keyboard (web)

- Escape: close or go back one level.
- `/`: focus search. `n`: new post. `j` and `k`: next and previous post in the
  panel. Enter: open the focused post.
- Shortcuts never fire while typing in a field.
- Every interactive element is reachable with Tab and shows the one focus
  ring, `--bs-focus-ring` (2px `--bs-focus`), on `:focus-visible`. It follows
  the control's own shape: a pill for buttons and chips, `--bs-radius-sm`
  round a tab label or a whole list row (inset 2px). A field shows focus with
  its own border instead.
- Hover styles sit inside `@media (hover: hover)`, so a tap never leaves a
  tinted control behind on touch.

## Content and localization

Write short, concrete Polish first, then equivalent English rather than a
literal translation. Say what happened, what it affects and what the person can
do next.

- Use local and human language, not growth or engagement language.
- No shame, urgency or artificial scarcity.
- Name destructive and privacy-sensitive actions precisely.
- Do not truncate essential state, safety or legal information.
- Design controls for the longer translation and for larger text.
- A fixed-width slot (a pill over the map, a rail label, a tab) is checked
  with the Polish string at 360px. A status word is never cut: the action next
  to it shrinks to an icon first, then the label gets a shorter word
  (`tests/web-floating-labels.test.mjs`).

### Glossary

One word per thing, the same on every screen, in labels, errors, toasts and
accessible names. `tests/copy-glossary.test.mjs` fails on the banned words in
the copy files (operator-only copy is left out).

| Thing | Polish | English | Never |
| --- | --- | --- | --- |
| what people publish | wpis | post | spot (except the brand) |
| an answer under a post | odpowiedź | reply | komentarz, comment |
| the heart | podziękowanie, Podziękuj | thanks | reakcja, reaction, like |
| a person's page | profil | profile | konto, account (that is the sign-in account: deleting it, signing in) |
| a named spot on the map | miejsce | place | hub, Hub |
| the list of posts | wpisy, lista wpisów | feed | feed in Polish |
| saved posts | Zapisane | Saved | Zapisane wpisy, Saved spots |
| the country view | Polska teraz | Poland now | Polska, Poland, Ten obszar |
| a failure | Nie udało się ... | Could not ... | Couldn't, Unable to |

The feed panel's title is the name of the selected feed, the same word as
its pill or tab ("Okolica", "Wydarzenia", "Obserwowani"); a feed narrowed to
the map area says "Ten obszar" in the line under it. The country view is
called "Polska teraz" / "Poland now", in its panel title and nowhere else
under another name.

## Accessibility baseline

Accessibility is part of done:

- logical reading and focus order;
- visible keyboard focus on web;
- accessible names for icons, fields and custom controls;
- dynamic text support without clipped actions or overlap;
- screen-reader announcements for important asynchronous results;
- no gesture-only action without a discoverable alternative;
- sufficient contrast in every theme and over the map;
- alternatives for media;
- reduced-motion support.

Do not disable platform text scaling to preserve a layout.

## UI change protocol

For every UI-affecting task:

1. Read this document, `docs/PRODUCT.md` and the closest feature
   document before implementation.
2. List the affected surfaces and states: OLED, dark, light, PL/EN, loading,
   empty, error, offline, disabled and signed-out variants as applicable.
3. Identify the tokens and shared components to reuse.
4. If the task changes brand direction, navigation hierarchy or a shared
   primitive beyond this document, present the proposal and stop for approval
   before code changes.
5. Change the shared primitive or token first, then consume it in features.
6. Review on a 360px phone, a 1280px desktop and one size in between. For web,
   also review keyboard navigation.
7. Record intentional exceptions beside the component or in the task handoff.

Review UI changes with screenshots of the real rendered surface, not only
source inspection.

## Definition of done

A UI change is ready for review when:

- it uses tokens and shared components rather than feature-local values;
- related surfaces use the same component and state treatment;
- primary and destructive actions are unmistakable;
- all applicable states exist and copy is clear in Polish and English;
- touch, keyboard, screen reader, contrast, text scaling and reduced motion are
  covered in proportion to the change;
- all three themes keep the same hierarchy;
- it adds no competing primary color, radius family, icon style or elevation
  model.

## Adoption

The web app is where a rule lands first. The phone app is a 1:1 port of the
web's phone view and mirrors the web tokens by role
(`tests/ui-tokens-parity.test.mjs`).

Remove obsolete values only after their consumers have migrated. Do not claim
conformance until the rendered surfaces have been reviewed.
