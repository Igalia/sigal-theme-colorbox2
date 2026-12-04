# Tweaked Colorbox Theme for Sigal

This a tweaked [Colorbox theme](http://sigal.saimon.org/en/latest/themes.html)
for the [Sigal static generator](http://sigal.saimon.org/en/latest/).


## Video pages

With the `sigal.plugins.media_page` plugin, each video gets a page with the
same player as the Jitsi recordings app, without its editor: a subtitles
toggle, a downloads list and a transcript whose timestamps seek the video and
which follows playback.

The player looks for these files next to the video in the output folder,
named after the video (`meeting.mp4` → `meeting.srt`), and leaves out any that
are missing:

| File    | Used for                                          |
|---------|---------------------------------------------------|
| `.srt`  | Subtitles (WebVTT is accepted too)                |
| `.json` | Transcript, in the Jitsi transcript-worker format |
| `.txt`  | Plain transcript, offered as a download           |

Sigal does not copy these files, so put them in the output folder yourself,
as with slides. To point elsewhere, or to turn one off, set it in the video's
Markdown metadata. A value is either an extension, a URL, or `none`:

```
Subtitles: vtt
Transcript: https://example.com/recordings/meeting.json
```
