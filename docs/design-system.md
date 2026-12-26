---
status: Living
tool: artifact           # artifact | figma | pencil | code — the single committed source of the design-tool choice (never sdd.local.md: that file is per-developer + gitignored)
artifact_url: "https://claude.ai/artifact/EaZDvEUhRcJ5YtoTHwMWCJ"         # tool: artifact → the claude.ai Artifact (Design canvas) link holding the HTML mocks; "" until screens first publishes it; else ""
figma_file: ""           # tool: figma → the Figma file URL/key the canon lives in; else ""
pen_file: ""             # tool: pencil → the .pen library path (e.g. docs/design/library.pen); else ""
updated_at: "2026-11-29"
---

# Design system — Voto

> The project's **design canon**, produced once per repo by `design-system` and read by
> `ux-flows` / `screens` / `implement` / `review`. Committed — the tool choice and the inventory
> are team-wide, not per-developer. `architecture-map.md` §Frontend / UI foundation stays the
> inventory of the **code**; this file is the **design-side** canon (tool, posture, tokens,
> component inventory, cross-screen conventions). Refresh via `/sdd:design-system` when the
> foundation changes.

Voto builds on **Astryx** (`@astryxdesign/core`, open source, React 19 and StyleX, MIT). Source anchors below point into the Astryx repo (github.com/meta/astryx) at commit `afa53da` (2026-11-25), checked out locally at `tdk-pr-work/astryx-src/repo`. Paths are relative to that repo's `packages/` folder. Docs: astryx.atmeta.com.

## Platform posture

- **Posture:** responsive-both — launch links are opened on phones from social apps as often as the board is browsed and products are submitted on desktop (confirmed in `docs/features/voto/ux-flows.md`).
- **Breakpoints / device classes:** Astryx defines no central breakpoint tokens. Voto uses two: phone below 640 px, desktop from 1024 px, with tablet in between using the phone layout plus wider margins. Navigation switches from `TopNav` to `MobileNav` below 640 px.

## Design tool

- **Tool:** artifact — live HTML mocks on the existing Voto design canvas, reviewable in a browser and styled with the Voto theme's values, so a mock matches what Astryx will render.
- **Library location:** the Voto design canvas (`artifact_url` above) holds the mocks; the Astryx components listed below are the component library. Mocks use Astryx component names in their markup comments so `implement` can map them one to one.

## Token source

Voto's own theme, **theme-voto**, is a thin override of `@astryxdesign/theme-neutral`, made with `astryx docs theme` / `defineTheme`. It keeps Neutral's spacing, radius, type scale and light and dark modes, and changes only:

- the neutral family seed to ink navy `#0F1B2D` (text and dark surfaces);
- the accent family to Voto orange, seed `#C93A12` (primary action, the vote button's accent, sealed lock icon);
- the page background to warm cream `#FFF7E3` in light mode.

| Token group | Source |
|---|---|
| **Colors** | Astryx color variables `core/src/theme/tokens.stylex.ts:25` (`colorDefaults`, exposed as `colorVars` at `:181`), generated per theme from `themes/neutral/palette.config.json` (OKLCH recipe, light and dark). theme-voto overrides the neutral and accent seeds in its own `palette.config.json`. |
| **Spacing / sizing** | `core/src/theme/tokens.stylex.ts:190` (`spacingDefaults`), `:256` (`radiusDefaults`). Unchanged from Neutral. |
| **Typography** | `core/src/theme/tokens.stylex.ts:350` (`typographyDefaults`), `:364` (`textSizeDefaults`), `:386` (`fontWeightDefaults`); Neutral's Figtree, `themes/neutral/fonts.css:15`. Unchanged. Numbers (scores, prices) use tabular figures. |
| **Theme wiring** | `core/src/theme/defineTheme.ts:892` (`defineTheme`), `core/src/theme/Theme.tsx:421` (`Theme` provider), base theme `themes/neutral/src/neutralTheme.ts:45`. |

A screen never declares a color, spacing or font value inline; it uses the theme's variables.

## Component inventory

| Component | Source (`file:line` / node / URL) | States it supports | Notes |
|---|---|---|---|
| AppShell | `core/src/AppShell/AppShell.tsx:589` | default | Page frame: top nav, content, footer |
| TopNav | `core/src/TopNav/TopNav.tsx:230` | default, signed in, signed out | Desktop navigation with the voto wordmark |
| MobileNav | `core/src/MobileNav/MobileNav.tsx:302` | closed, open | Phone navigation |
| Layout | `core/src/Layout/Layout.tsx:347` | default | Main column plus side column, stacks on phone |
| Section | `core/src/Section/Section.tsx:247` | default | Page sections with a heading |
| VStack / HStack | `core/src/VStack/VStack.tsx:69`, `core/src/HStack/HStack.tsx:70` | default | Spacing between siblings |
| Grid | `core/src/Grid/Grid.tsx:387` | default | Listing facts grid |
| Heading | `core/src/Heading/Heading.tsx:233` | levels 1 to 4 | Page and section titles |
| Text | `core/src/Text/Text.tsx:203` | body, small, muted | All running text |
| Link | `core/src/Link/Link.tsx:350` | default, hover, focus, visited | |
| Button | `core/src/Button/Button.tsx:377` | default, hover, focus, disabled, loading | Primary action per section, one only |
| IconButton | `core/src/IconButton/IconButton.tsx:51` | default, hover, focus, disabled | Needs an accessible label |
| ToggleButton | `core/src/ToggleButton/ToggleButton.tsx:260` | off, on, disabled, loading | Base of the vote button: off = Vote, on = Sealed, disabled = locked after 22:00 PT |
| SegmentedControl | `core/src/SegmentedControl/SegmentedControl.tsx:304` | selected item, disabled | Today sealed vs a revealed day; pricing model on submit |
| TabList | `core/src/TabList/TabList.tsx:406` | selected, focus | My launches states; Moderator queue groups |
| List / Item | `core/src/List/List.tsx:346`, `core/src/Item/Item.tsx:368` | default, hover, selected | Board rows, results rows, mentions |
| ClickableCard | `core/src/ClickableCard/ClickableCard.tsx:352` | default, hover, focus | Launch row as one click target |
| Card | `core/src/Card/Card.tsx:297` | default | Side panels: how ranking works, my votes, maker results |
| Avatar (rounded, 64 px) | `core/src/Avatar/Avatar.tsx:115` | image, initials | Product logo, letter tile when there is no logo or it fails (`src/app/components/product-logo.tsx`; `Thumbnail` shows a picture icon instead of a letter) |
| Avatar | `core/src/Avatar/Avatar.tsx:115` | image, initials | Maker and mention authors |
| MetadataList | `core/src/MetadataList/MetadataList.tsx:199` | default | Listing facts: price, trial, platforms, refunds, source |
| Timestamp | `core/src/Timestamp/Timestamp.tsx:321` | relative, absolute | Last price check, mention dates, correction dates |
| Badge | `core/src/Badge/Badge.tsx:231` | neutral, success, warning, danger | Real state only: price changed, price not checked, flagged, rejected, verified |
| StatusDot | `core/src/StatusDot/StatusDot.tsx:209` | variants | Submission state in My launches |
| Banner | `core/src/Banner/Banner.tsx:531` | info, warning, danger | Locked listing, corrected results, ban notice |
| EmptyState | `core/src/EmptyState/EmptyState.tsx:149` | default | No launches yet, no mentions yet, empty queue |
| Skeleton | `core/src/Skeleton/Skeleton.tsx:213` | loading | Board and listing while loading |
| Spinner | `core/src/Spinner/Spinner.tsx:433` | loading | Import and claim checks |
| Toast | `core/src/Toast/Toast.tsx:228` | info, success, error | Vote cast or taken back, report sent |
| Dialog | `core/src/Dialog/Dialog.tsx:199` | open, closed | Report dialog; confirm take back near the vote lock |
| Tooltip / InfoTip | `core/src/Tooltip/Tooltip.tsx:211`, `core/src/InfoTip/InfoTip.tsx:132` | hover, focus | Explain sealed, vote trust, not-counted reasons in plain words |
| FormLayout | `core/src/FormLayout/FormLayout.tsx:163` | default | Submit and claim forms |
| Field / FieldStatus | `core/src/Field/Field.tsx:218`, `core/src/FieldStatus/FieldStatus.tsx:158` | default, error, imported | Label, help and error per field; "imported" shown as field help |
| TextInput / TextArea | `core/src/TextInput/TextInput.tsx:315`, `core/src/TextArea/TextArea.tsx:412` | default, focus, error, disabled | |
| NumberInput | `core/src/NumberInput/NumberInput.tsx:683` | default, error | Price |
| Selector | `core/src/Selector/Selector.tsx:1206` | closed, open, error | Category, currency, free trial |
| CheckboxList / RadioList | `core/src/CheckboxList/CheckboxList.tsx:171`, `core/src/RadioList/RadioList.tsx:67` | checked, unchecked, error | Platforms; report reason |
| DateInput | `core/src/DateInput/DateInput.tsx:1198` | default, error, out of range | Launch day 2 to 60 days ahead; offer end date |
| Table | `core/src/Table/Table.tsx:456` | default, sorted | Moderator per-vote detail after reveal |
| Pagination | `core/src/Pagination/Pagination.tsx:346` | default | Past results, Moderator queue |
| Divider | `core/src/Divider/Divider.tsx:144` | default | Between groups instead of nested cards |

**Where the built app differs from this inventory** (review 35): `TabList` became links with the tab in the query (they work with no script); `Pagination` became a cursor link; `StatusDot` became `Badge`; `SegmentedControl` is on the board (Today / Past day) but not on the pricing model (a `Selector`) or the badge preview; the report `Dialog` became a form on the page, and `Dialog` is used only to confirm taking a vote back; `Toast` after a submit became a success `Banner`; the Banner's "danger" is Astryx's "error"; `CheckboxInput` is used for the Moderator's hand-picked votes. The per-screen detail is in `docs/features/voto/screens.md`, "Deviations of the built screens".

No `NEW:` components yet. Voto-specific pieces (vote button, launch row, launch badge image) are compositions of the rows above; the launch badge on makers' sites is an image Voto serves, not an Astryx component.

## Interaction & writing conventions

- **Errors:** inline on the field (`Field` error) for forms; a `Banner` at the top of the page for page-level blocks (locked listing, vote lock, ban); a `Toast` only to confirm a finished action, never for an error that needs reading.
- **Look:** flat, strong colour and big type, on a warm cream ground (`pageTint`) with white cards. The board opens with a sun-yellow band across the page (`Page` `hero`): the promise in up to 62 px over flat sun rays, the time left, and a ballot box with logos of listed products over it (`BallotBox`, a picture only). Launches are cards with a coloured cover (`LaunchCard`), not a ranked list, because the order means nothing on Voto; on a phone they become rows. Listed products are open rows with no boxes (`Listed`), and each ranking rule has a small picture (`HowRankingWorks`). A product's page opens with a band in that product's own tint. All of it is in `theme/brand-css.ts`, on the colours of the logo; pages set no colour of their own, and text is never below 14 px in these parts.
- **What the front page says:** it speaks to someone who wants to launch, and says that votes matter. That votes are hidden during the day is explained once, further down, with its reason; it is not the headline.
- **Sealed day and numbers:** nothing that ends in a number may stand right before a Vote button (a date, for example): read aloud or as plain text it looks like a tally, and the seal probe reports it.
- **Logos:** wherever a product is named as a row or a page title, its logo stands beside it (`ProductLogo`, `ProductHeading`).
- **After a submit:** the page moves to the first field to fix, or to the Banner when there is none. A result is never left out of sight above a long form.
- **Codes:** a category, platform, kind or pricing model is shown in words (`src/app/lib/labels.ts`), never as its stored code.
- **Empty states:** `EmptyState` with one plain sentence on what will appear and when, plus at most one action.
- **Loading:** `Skeleton` in the shape of the content for pages and lists; `Spinner` only inside a button or a running check (import, claim, verify).
- **Validation:** on submit, then live on each field once it has been touched; every error names the field and how to fix it.
- **Sealed state:** never show a count, rank, star change or anything that moves during a sealed day; the lock icon plus "Sealed" is the only vote state shown.
- **Microcopy tone:** plain, short, sentence case, no hype words; say what happens and when, in Pacific Time with the reader's local time beside it.
