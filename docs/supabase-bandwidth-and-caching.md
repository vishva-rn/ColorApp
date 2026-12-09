# Supabase Usage and Cache Fix

## Issue

Supabase downloads reached **6.615 GB**, exceeding the **5 GB** allowance.

The app downloaded the same data repeatedly:
- The full catalog contains roughly **3 MB** of drawing data before compression.
- It could download again after just **30 seconds**.
- Reopening a saved drawing also downloaded it again.

## Fixed

| Data | Now reused for |
| --- | --- |
| Full catalog | 15 minutes |
| Opened drawing | 1 hour |

You can reopen cached content **as many times as you want** within these windows without downloading that data again. The cache also survives app restarts.

After the window expires, the next visit can download fresh data. Manual refresh can download sooner. Other app requests and images can still use bandwidth.

## Example

Download at **2:00 PM**:
- Catalog: reused until **2:15 PM**.
- Drawing: reused until **3:00 PM**.

## Important

- **Rebuild and release the updated app** to use the fix.
- This reduces future downloads. It does not reduce the existing 6.615 GB usage.
- Usage resets with the next usage cycle. Deleting cache will not reset it.
- No Supabase files or settings were changed.

Cache behavior checks and lint passed.
