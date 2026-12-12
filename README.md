# Will It Hit

Shows the chance that your draft passes 10K views on X while you are still writing it.

![A draft with its forecast](media/willithit-view.png)

## Use it

1. Set your follower count in the plugin settings. The forecast depends on it a lot.
2. Open a note with your draft, or select just the post.
3. Click the flame in the left ribbon.

It also checks the hook: length, a number, a name, no links, no hashtags, no "bookmark this".

## How good is it

Honest answer: it's a nudge, not an oracle. The model was fitted on about 4,800 public posts, mostly English posts about AI, crypto and tech, and tested on authors it had never seen.

| It said | Posts that really passed 10K |
|---|---|
| under 10% | 6% |
| 10 to 20% | 17% |
| 20 to 30% | 24% |
| 30 to 40% | 31% |
| 40 to 60% | 50% |
| over 60% | 66% (only 70 posts) |

Follower count does most of the work (AUC 0.67) and the wording adds a little on top (0.70). It can't see your video, your timing or who reposts you. Outside those topics, trust it less.

The plugin ships a table of word weights. No one's posts are inside.

## Network use

The forecast runs on your computer and your draft goes nowhere.

There is one optional button, **Use my saved posts as examples**. If you keep X bookmarks as notes with the [X Bookmarks Sync](https://github.com/hfknight/x-bookmarks-sync) plugin, it shows the closest posts you saved and how they did. To get view counts it sends the post ids, and nothing else, to fxtwitter.com.

## Install

It is not in the community plugin list yet, so there are two ways:

**With BRAT**

1. Install [BRAT](https://github.com/TfTHacker/obsidian42-brat) from Community plugins.
2. Run "BRAT: Add a beta plugin" and paste `Floopi10/will-it-hit`.

**By hand**

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/Floopi10/will-it-hit/releases/latest).
2. Put them in `<your vault>/.obsidian/plugins/will-it-hit/`.
3. Turn the plugin on in Settings, Community plugins.

Desktop only, Obsidian 1.8 or newer.

## Build it yourself

```bash
npm install
npm test
npm run build
```

The built plugin lands in `dist/`.

## License

MIT. Made by [@fluixoo](https://x.com/fluixoo). Not affiliated with X or Obsidian.
