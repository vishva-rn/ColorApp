# Seasonal coloring events

Canvas loads active records from `public.coloring_events`. Selecting a card opens `/event?eventId=<id>` and loads six published `public.event_drawings` at a time. Drawings open in the existing coloring screen and save progress in History.

## Manage the banner

In Supabase Table Editor, open `coloring_events` and edit the `christmas` row:

- `title`, `description`, `button_text`: stored for the event. The home card is image-only; title and description appear on the event screen, and button text is used in its accessibility label.
- `banner_url`: public HTTPS image URL. The banner fills the home card, cropped to fit. The event screen uses a 2:1 banner.
- `is_published`: show or hide the entire event.
- `starts_at`, `ends_at`: optional UTC schedule; leaving both empty keeps it active.
- `sort_order`: ascending order on Canvas.

Add another event row to create another seasonal card without an app update.

## Add the drawings later

Six unpublished Christmas drafts already exist in `event_drawings`. Edit those rows or add new ones:

- `id`: must start with `event-`; keep it stable because saved progress uses this ID.
- `event_id`: `christmas` (or another event ID).
- `title`: the drawing title.
- `preview_url`: optional public HTTPS reference preview for managing the artwork. Event cards render the actual outline until completed, then the saved colored artwork; they do not reveal this colored reference early.
- `outline_url`: optional public HTTPS black-and-white outline; do not use the colored preview here.
- `size`: square SVG coordinate size, normally `1024`.
- `line_width`: optional stroke width for vector artwork.
- `palette`: JSON array of hex colors, e.g. `["#C8403A", "#39714C"]`.
- `regions`: JSON array of SVG regions; `color` is a one-based palette index. `x` and `y` are interior points used for numbers and hint positioning. `r` is optional label radius.
- `sort_order`: ascending order within the event.
- `is_published`: set to `true` only after adding valid coloring data.

Example `regions` value (illustrative only; replace with actual artwork paths):

```json
[
  {"id":"hat","path":"M100 100H300V300H100Z","color":1,"x":200,"y":200,"r":20},
  {"id":"tree","path":"M500 100L700 400H300Z","color":2,"x":500,"y":300,"r":20}
]
```

An image URL alone cannot make a picture colorable. SVG region paths and a palette are required. The database prevents publishing rows with empty arrays. All coordinates must match `size` and the outline image.

Draft drawings are hidden from public clients. The Christmas event shows an empty state until drawings are published. The banner remains tappable before drawings are ready. Daily Challenge and event cards share a horizontal carousel that advances every four seconds; auto-advance pauses during interaction, in the background, and for reduced motion. Refresh Canvas or leave and return to fetch changes.

Client access is read-only under RLS. Admin edits happen in Supabase; no management token is bundled with the app.
