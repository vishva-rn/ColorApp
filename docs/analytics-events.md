# Rybbit drawing and ad events

Events use the existing platform-specific Rybbit sites. The shared `trackEvent` helper includes `platform` and sends events asynchronously.

| Event | When | Properties |
| --- | --- | --- |
| `ad_shown` | Google impression callback; AppLovin fullscreen displayed callback; AppLovin banner revenue/impression callback | `provider`, `format`, `placement`; Google includes `test_ad`; AppLovin banners include `network` and `callback_source` |
| `click_drawing_hint` | User taps the enabled hint control | `drawing_id`, `source` (`free` or `rewarded_ad`), `hints_remaining` |
| `hint_used` | A hint is applied and the canvas focuses on a region | `drawing_id`, `region_id`, `source` |
| `hint_ad_result` | Rewarded hint ad resolves | `drawing_id`, `result` (`earned`, `dismissed`, `unavailable`) |
| `drawing_completed` | The final unfilled region is colored | `drawing_id`, `drawing_title`, `drawing_type` (`catalog`, `daily_challenge`, `event`), `region_count`, `duration_seconds`, `resumed` |

Ad loads and failed show attempts do not count as `ad_shown`. Banner refresh impressions count individually. Completed drawings opened from History do not emit completion events again. Completion is emitted from the paint action, so retrying a failed progress save does not duplicate it. Duration is elapsed time in the current drawing session, including background time; `resumed` indicates previously saved progress.

To verify on a device: load a test banner or fullscreen ad, tap a free hint, try a rewarded hint, and finish a drawing. Check the corresponding platform's custom events in Rybbit. Google debug ad events have `test_ad=true` so they can be excluded from production reports.
