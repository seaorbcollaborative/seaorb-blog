---
date: 2026-12-10
author: your-github-login
category: One category from categories.yml
tags: example, template
summary: One or two sentences, at most 300 characters, that say what the post found or built. They show under the title, in lists and in the feed.
---

# A title in sentence case that says what the post shows

Open with the question or the problem in one short paragraph: why it
mattered, and what a reader will know by the end. Keep paragraphs short and
use plain words; a reader outside the project should follow every sentence.

## What we did

Say what you did in the order you did it, with enough detail that someone
else could repeat it: equipment and settings, where and when (no more
precisely than the content rules allow), how many dives, frames or labels.
Name each tool with its version.

## What we found

Give each number with its unit, its uncertainty and where it comes from,
for example "canopy height 0.42 ± 0.05 m (mean ± SD, n = 37 frames)".
After each method, say how you checked it.

```{figure} example-diagram.svg
:alt: Three boxes left to right, joined by arrows: a private draft, a public pull request, and the published post on blog.seaorb.org.
:name: fig-example
:width: 100%

Every figure has a caption that says what it shows and what to look for,
and alt text for readers who cannot see it. Refer to it by its name, as in
the text below.
```

{numref}`fig-example` shows how a post travels from a private draft to the
site. Cite sources from the post's own `refs.bib`, like this
{cite:p}`example2026`.

## What did not work

Say what failed, what you tried instead, and what you would do differently.
This section is the one readers learn most from.

## Data and code

Link the data and code a reader would need, at a tagged release or with a
DOI, in the post's header (`code`, `data`, `doi`) or here.

## References

```{bibliography}
:filter: docname in docnames
```

## Changelog

- 2026-12-10: first published.
