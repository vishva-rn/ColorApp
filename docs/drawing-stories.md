# Drawing Stories

## App flow

**Stories tab → story banner → numbered chapters → color a drawing → Next drawing.**

- Start a story or continue from its first unfinished chapter.
- Chapters appear in sequence; users can also choose any chapter.
- Completed chapters show a checkmark. The final drawing links back to the story.
- Progress is saved on the device and shared with History and the same drawing in Canvas.

## Manage in Supabase

### `drawing_stories`

Add the story's `id`, `title`, `description`, and HTTPS `banner_url`.
Use `sort_order` to order banner cards. Set `is_published = true` to show the story.

### `drawing_story_pages`

Add one row per chapter:

| Field | Value |
| --- | --- |
| `story_id` | Parent story ID |
| `position` | Sequence number: 1, 2, 3… |
| `drawing_id` | An existing published `catalog_drawings.id` |
| `title` | Chapter title; blank uses the drawing title |
| `caption` | A short piece of the story |
| `is_published` | `true` when ready |

Each drawing can appear once per story. Existing drawings can be reused across different stories. To add new artwork, first add a valid colorable drawing to the catalog, including its palette and SVG regions.

Drawings assigned to any story, including draft chapters, are excluded from the Canvas gallery and its category filters. Removing all story assignments makes a published drawing available in Canvas again. Story access and saved History remain available.

`drawing_story_chapters` is a read-only view used by the app. Edit the tables above instead. Draft stories, draft chapters, and unpublished drawings are hidden from public clients. Public clients cannot edit stories.

## Downloads

Story lists and chapter metadata are cached for **15 minutes**, including across app restarts. Pull to refresh to check for changes sooner. Full drawing data loads through the existing drawing flow only when needed; individual remote drawings retain their one-hour cache policy.

Rebuild or reload the updated app to see the new tab. Supabase changes are in `supabase/migrations/20261209000000_drawing_stories.sql` and have been applied to the connected project.
