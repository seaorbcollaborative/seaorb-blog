---
date: 2026-12-20
author: weertman
category: Computer Vision for Animals
summary: An early demonstration of real-time pixel-level salmonid species, individual fish instances, 10-region anatomy, continuous depth, 3D surface normals and semantic habitat maps built from a carefully sampled 790-frame labeled training set.
tags: salmon, computer vision, fish anatomy, underwater video, habitat mapping, 3d geometry
---

# Pixel-level species, anatomy and 3D geometry maps for salmon imagery

This post is an early demonstration, not a finished fisheries tool. We wanted
to see how far a single real-time model could go when built from a **very small
labeled dataset — 790 training frames**, drawn from a stratified **1,000-frame**
sample with **210 unseen frames** held out for validation — rather than tens of
thousands of hand-drawn pixel masks, spanning wild rivers, counting chambers,
offshore trawls and hatchery trays.

Even from that small labeled set, one forward pass now labels every pixel with
its individual fish instance, ten anatomical fish regions, salmonid species or
surrounding habitat class, a continuous relative depth map, camera-space 3D
surface normals, and a continuous semantic representation for region grouping
and similarity search ({numref}`fig-hero-six-views`). The interactive viewer
below ({numref}`fig-salmon-explorer`) runs directly in the browser across eight
public-domain and CC BY frames so you can inspect where the predictions hold up
and where they still break down.

Because this is a proof of concept, treat the outputs accordingly. We have not
calibrated the models to a specific river weir or camera rig, relative depth is
per-frame rather than in meters, we have not checked the anatomy or normal maps
against clinical exams or stereo laser scans, and blown-out backlit frames still
split species probability across silvery salmonids even when fish localization
holds. How we train these models from that small labeled set is outside the
scope of this note and kept for a separate report.

## 1. Sampling a very small dataset

When your labeled training set is only **790 frames**, how you choose those
frames matters as much as what you label on them. Real fisheries archives are
heavily lopsided: a handful of fixed weir cameras or prolific uploaders can
produce thousands of near-identical frames from the same fish passing the same
background, while rarer conditions — low-light pelagic trawls, murky tannin
streams, juvenile parr, close-up flank scales, hatchery inspection trays or
empty fish-free water — make up only a small slice of the raw pool. Sampling
uniformly at random would waste most of a 1,000-frame budget on near-duplicates
from the largest feeds.

Instead, we drew our **1,000-frame** labeled dataset from a **55,313-frame**
candidate pool spanning **28 distinct source collections** (wild river video,
fixed counting chambers, offshore pelagic trawls, hatchery and research
collections, public agency archives and museum specimens) using four strict
sampling rules ({numref}`tbl-sampling`):

- **Stratified across 42 visual scene regimes:** We first grouped the candidate
  pool by visual appearance into 42 distinct scene regimes — covering clear
  spawning gravel, tannin streams, murky river weirs, bright counting chambers,
  dark offshore trawls, hatchery trays, juvenile parr, scale close-ups,
  riverbank habitats and fish-free water — and drew **23 to 24 frames from every
  regime** to reach exactly 1,000 frames.
- **Deduplicated by observation and video clip:** Within every scene regime,
  selection enforced unique source observations and video clips, yielding **978
  distinct observations or clips across the 1,000 frames (97.8%)** and zero
  duplicate files.
- **Broad visual and texture coverage without peeking at species labels:**
  Selection spread picks evenly across whole-frame appearances, fine-scale local
  visual textures and all **28 source collections** without using species tags
  at all. Even without species-guided sampling, all major Pacific and Atlantic
  salmonids — Atlantic, Coho, Chinook, Sockeye, Pink, Chum and Masu, alongside
  group-level salmon and unlabeled frames — landed naturally in the sample.
- **Both fish and empty scenes, cleanly split:** About **88%** of sampled frames
  contain one or more salmonids and **12%** are fish-free (empty streambeds,
  open water columns and empty counting chutes) so the models learn when no fish
  is present. The 1,000 frames were then split strictly by source observation
  into **790 labeled training frames** and **210 unseen validation frames**,
  with zero clips shared across splits and all 42 scene regimes represented in
  both.

:::{table} How the 1,000-frame labeled dataset (790 training, 210 held-out validation) was sampled from the full candidate archive.
:name: tbl-sampling

| Sampling stage | Count / coverage | Why it matters |
| --- | --- | --- |
| Candidate archive pool | 55,313 unique frames across 28 collections | Spans wild rivers, counting weirs, offshore trawls, research rigs, public archives and specimens |
| Scene-regime stratification | 42 visual regimes × 23–24 frames = 1,000 frames | Stops large fixed-camera feeds from crowding out rare lighting, habitats or life stages |
| Observation & clip deduplication | 978 / 1,000 distinct observations or clips (97.8%) | Prevents burst frames from the same video or photo sequence from eating the sample budget |
| Visual & source balance | All 28 collections, zero species-label peeking | Covers fine textures and camera optics evenly without leaking species labels into selection |
| Fish-presence balance | ~88% fish-bearing · ~12% fish-free scenes | Teaches clean abstention on empty gravel, open water and unoccupied counting chutes |
| Source-grouped split | 790 training · 210 validation (0 shared clips) | Every scene regime appears in both splits while keeping evaluation strictly on unseen observations |
:::

## 2. What each pass produces

Underwater cameras, fish-counting chambers, hatchery surveys and offshore trawl
rigs already record far more salmon footage than biologists can review by hand.
Most counting pipelines stop at a bounding box around each fish. In practice,
the questions a watershed survey or welfare screen needs live inside the box
and around it: how many overlapping fish are present, which species is passing,
whether key fins and flanks are intact, how each body is oriented in 3D, and
whether glare, turbidity, weeds or weir walls are degrading the frame.

In a single pass, our model outputs six aligned dense layers over the frame
({numref}`tbl-outputs`, {numref}`fig-hero-six-views`):

- **Individual fish instances and silhouette mask:** separates overlapping fish
  into individual pixel masks and center points alongside a dedicated fish
  foreground probability map.
- **10-region fish anatomy:** separates eye, head/snout/jaw, gill cover
  (operculum), dorsal and adipose fins, caudal tail fin, lower fins, dorsal
  back, lateral flank, belly and eggs/specimens.
- **Species and scene (21 classes):** combines nine salmonid categories
  (Chinook, Coho, Sockeye, Pink, Chum, Atlantic, Masu, Trout/Char and
  unspecified salmonid) with twelve surrounding habitat, water, gear and
  background classes.
- **Continuous relative depth and 3D surface normals:** predicts a smooth
  per-frame relative depth field and unit camera-space surface orientation
  vectors at every pixel — enough to separate foreground fish from gravel and
  relight the scene from any virtual light direction.
- **Continuous semantic fields:** assigns every pixel a semantic vector so
  structurally similar parts share colors, group cleanly into regions and
  answer live similarity or concept queries without a closed label list.
- **Frame and pixel attributes:** predicts object edges, water-vs-air
  environment and visibility flags (blur, glare, turbidity, occlusion,
  truncation and low light).

```{figure} hero-six-views.webp
:alt: Six panels of the same underwater photograph of a spawning Sockeye salmon over river cobble under submerged grass. Panel a shows the original frame; panel b overlays color-coded regions for eye, head, operculum, dorsal back, lateral flank and lower fin; panel c labels species and habitat classes across the fish, gravel, vegetation and water column; panel d shows a continuous semantic color map; panel e shows a smooth relative depth map with the fish warm in the foreground against cooler background water; panel f shows camera-space 3D surface normals colored by surface tilt.
:name: fig-hero-six-views

Six aligned views from one pass on an underwater spawning Sockeye frame (Public
Domain, National Park Service). (a) Original frame. (b) Pixel-level 10-region
fish anatomy masked to the fish silhouette. (c) Species and scene segmentation
across 21 classes. You can see a unique effect of our training process here,
uncertainty of what an object is, is spatial. (d) Continuous semantic color
map. (e) Continuous relative depth (warm = nearer camera, cool = farther). (f)
Camera-space 3D surface normals showing body curvature across the head,
operculum and flank.
```

:::{table} Output layers produced by each model tier on a single frame.
:name: tbl-outputs

| Output layer | Granularity | What it covers |
| --- | --- | --- |
| Fish instances | Per-fish masks + centers | Dedicated fish silhouette probability plus individual fish masks and center markers |
| Fish anatomy | 10 regions | Eye, head/snout/jaw, gill/operculum, dorsal/adipose fin, caudal tail, lower fins, dorsal back, lateral flank, belly, eggs/specimen |
| Species and scene | 21 classes | 9 salmonid species groups plus non-salmonid fish, water column, rippled surface, gravel/cobble, submerged vegetation, nets/weirs and background |
| 3D geometry | Continuous per-pixel | Scale-relative depth map and unit camera-space 3D surface normals (supporting live clay relighting) |
| Semantic fields | Continuous | Local-detail and whole-object representations for color maps, region clustering, cursor similarity and concept highlighting |
| Frame attributes | Per-pixel and frame | Object edges, environment (underwater vs above water) and six visibility flags |
:::

## 3. Interactive explorer

{numref}`fig-salmon-explorer` embeds the models' predictions directly into this
page across eight public-domain and CC BY frames (zero people or restricted
sites). Point at any pixel to inspect its fish instance, anatomy, species distribution, relative
depth, 3D surface normal and matching semantic descriptions. Try **Fish
instances** on the Coho school, **Depth 3D** on the river boulder frame, or
**Clay relight** on the Atlantic profile — moving your pointer steers a virtual
3D light over the predicted surface normals in real time. You can also toggle
between **Model A (standard)** and **Model B (fast)** at the top right.

```{densemap} interactive-fallback.webp
:data: explorer.json
:frames: frame-00.webp frame-01.webp frame-02.webp frame-03.webp frame-04.webp frame-05.webp frame-06.webp frame-07.webp
:alt: Interactive pixel-level salmon vision viewer across eight public-domain and CC BY photographs. The static fallback shows an underwater spawning Sockeye salmon beside its 10-region fish anatomy overlay.
:name: fig-salmon-explorer

Interactive dense map explorer across eight public-domain and CC BY frames.
Switch frames along the top strip, change layers (including Fish instances,
Depth 3D, 3D normals and live Clay relight), toggle Model A (standard) and
Model B (fast), and move the pointer over the image to inspect any pixel.
Readers without scripts or on print see the static Sockeye anatomy pair.
```

## 4. Fish anatomy across life stages

Keeping anatomical regions consistent across salmonid life stages is harder
than separating fish from water. A riverine juvenile parr with dark vertical
bars, a bright silver ocean-phase Atlantic salmon, a crimson spawning Sockeye
and a fish crossing a high-contrast counting chamber look very different in
color and texture.

Because the anatomy head shares context with the dedicated fish silhouette,
3D geometry and species representations, the same ten regions track cleanly
across those regimes ({numref}`fig-anatomy-life-stages`). Even small parts —
eyes, opercular plates, dorsal and adipose fins, and ventral fins — hold crisp
borders without spilling into background gravel or chamber walls.

```{figure} anatomy-life-stages.webp
:alt: Four pairs of photographs and fish anatomy overlays arranged in two columns: an underwater spawning Sockeye over gravel, a silver Atlantic salmon underwater profile, a salmon crossing a white counting-chamber backboard, and a juvenile salmon parr. Each right-hand panel color-codes eye, head, gill cover, dorsal and adipose fins, caudal fin, lower fins, dorsal back, flank and belly.
:name: fig-anatomy-life-stages

Ten-region fish anatomy across four life stages and optical setups. (a, b)
Spawning Sockeye over sunlit gravel (Public Domain, NPS). (c, d) Ocean-phase
Atlantic salmon profile (CC BY 4.0, ScaleLossDataSet). (e, f) Fixed
fish-counting chamber (CC BY 4.0, Iceland MFRI / Martins et al.). (g, h)
Juvenile salmon parr (Public Domain, USFWS).
```

````{details} How the ten anatomical regions are defined
```{rubric} Region list
```

1. **Eye:** orbital region and pupil, useful as a crisp landmark for head
   orientation and scale checks.
2. **Head / snout / jaw:** mouth, kype, snout and cheek anterior to the gill
   cover.
3. **Gill / operculum:** opercular plate behind the eye.
4. **Dorsal / adipose fin:** upper median fins; isolating the small adipose
   zone is the entry point for checking hatchery fin clips.
5. **Tail / caudal fin:** caudal fin blade and fork.
6. **Lower fins (pectoral / pelvic / anal):** ventral fin group along the lower
   body margin.
7. **Dorsal back:** upper pigmented body strip between head and tail.
8. **Lateral flank / scales:** mid-body lateral zone where spotting, parr
   marks, spawning color and scale loss are most visible.
9. **Belly / ventral:** pale lower body surface.
10. **Eggs / roe / lab specimen:** reserved for hatchery egg trays and
    preserved specimens.
````

## 5. Individual fish instances, depth and 3D surface normals

Adding dense geometry and per-fish grouping onto the same forward pass lets a
single frame answer three questions that semantic labels alone cannot:

- **Separating overlapping fish:** in the wild Coho school
  ({numref}`fig-instances-geometry`a–b), center and offset predictions split
  the dense shoal into 32 individual fish masks instead of one merged
  blob. I think this one is a good example of not enough training data, it
  captures that there is a school, but the instances and count are obviously
  off.
- **Relative foreground-to-background depth:** continuous per-frame depth
  ({numref}`fig-instances-geometry`c, h) places each fish cleanly in front of
  streambed boulders, cobble and open water, giving a smooth depth ordering
  across a school even when fish overlap.
- **3D body curvature and surface orientation:** camera-space surface normals
  ({numref}`fig-instances-geometry`e) recover the rounded dorsal ridge, flat
  lateral flank, opercular bevel and angled streambed rocks. Shading those
  predicted normals with a single virtual directional light
  ({numref}`fig-instances-geometry`f, i) reveals clean 3D clay-like relief
  straight from a single 2D frame.

```{figure} instances-and-geometry.webp
:alt: Three rows of three panels illustrating individual fish instances, continuous relative depth, 3D surface normals and clay relighting. Row one shows a wild Coho school split into colored individual fish masks with white center dots and a warm-to-cool relative depth map; row two shows an underwater Atlantic salmon with its RGB camera-space 3D surface normals and clay relit rendering; row three shows a spawning salmon over river boulders with its continuous relative depth map and clay relit rendering.
:name: fig-instances-geometry

Individual fish instances and 3D surface geometry from one pass. (a–c) Wild
Coho school (Public Domain, USFWS Pacific Region) with 32 detected fish
instances and continuous relative depth. (d–f) Underwater Atlantic salmon
(CC BY 4.0, ScaleLossDataSet) showing camera-space 3D surface normals and
directional clay relighting. (g–i) Spawning salmon passing river boulders
(Public Domain, BLM Oregon and Washington) with continuous relative depth and
clay relighting.
```

````{details} Held-out validation summary (210 unseen frames)
```{rubric} Agreement against held-out reference targets
```

On a held-out split of 210 unseen frames checked against our reference dense
perception targets (not yet checked against manual stereo laser scans or
clinical measurements), the two operating tiers score closely across every
geometry and anatomy layer ({numref}`tbl-heldout`).

:::{table} Held-out evaluation across 210 unseen frames (191–210 valid frames per layer depending on fish presence and valid masks; 137,218 unseen fish anatomy pixels).
:name: tbl-heldout

| Layer and metric | Model A (standard) | Model B (fast) |
| --- | ---: | ---: |
| Fish silhouette — pixel AUROC | 0.994 | 0.991 |
| Fish silhouette — Dice / IoU (%) | 84.7 / 78.2 | 82.0 / 75.3 |
| 10-region fish anatomy — pixel accuracy (%) | 75.7 | 74.3 |
| 10-region fish anatomy — macro IoU (%) | 56.9 | 54.3 |
| Continuous relative depth — mean Pearson r | 0.885 | 0.878 |
| Continuous relative depth — within ±25% scale (%) | 79.9 | 77.9 |
| 3D surface normals — median error (°) | 17.1 | 17.9 |
| 3D surface normals — pixels within 22.5° (%) | 60.8 | 59.0 |
:::

Across the ten individual anatomy regions under Model A, dense IoU on unseen
fish pixels is highest on head/snout/jaw (71.1%), lateral flank (66.8%),
tail/caudal fin (63.6%) and eye (57.7%), and lower on smaller or softly
bounded regions such as belly (44.4%), gill/operculum (49.2%) and
dorsal/adipose fin (52.5%).
````

## 6. Continuous semantic fields

Fixed class lists break down as soon as a river introduces something nobody put
in the taxonomy: tangled surface weeds, floating bubbles, cast shadows across
river cobble, camera vignettes or trawl netting. Instead of collapsing
unlisted regions into a single background bucket, every pixel carries a
continuous semantic vector ({numref}`fig-semantic-fields`).

Projecting those vectors to three colors produces the **Semantic color**
view, where matching biological structures or substrates lock to similar hues.
Grouping the vectors directly partitions a frame into coherent regions with
plain-language labels: in the wild Coho school ({numref}`fig-semantic-fields`a–c),
overlapping fish separate cleanly from turbid upper water and shaded streambed
gravel; in the pelagic trawl frame ({numref}`fig-semantic-fields`g–i), the net
mesh, dark camera housing vignette, water column, lateral flank, caudal fin and
head split into distinct groups without task-specific rules.

```{figure} semantic-fields.webp
:alt: Three rows of three panels showing original frames, continuous semantic color maps, and six-group semantic region clusters with color keys below each row. Row one shows a dense wild Coho salmon school in a clear river; row two shows a spawning salmon swimming beside river boulders; row three shows a backlit salmon inside a low-light offshore pelagic trawl net.
:name: fig-semantic-fields

Continuous semantic color maps and six-group region clustering across three
environments. (a–c) Wild Coho school in a clear river (Public Domain, USFWS
Pacific Region). (d–f) Spawning adult passing river boulders (Public Domain,
BLM Oregon and Washington). (g–i) Low-light pelagic trawl camera (CC0 1.0,
NOAA AFSC / RACE / MACE). Region labels under each row show the closest
matching descriptions for each discovered cluster.
```

## 7. Field conditions and operating tiers

Deployments span very different cameras and compute budgets, from solar-powered
streamside counting chambers to multi-camera video review. We keep two
operating tiers that you can compare live on every frame in
{numref}`fig-salmon-explorer`:

- **Model A (standard):** higher-fidelity dense maps for detailed species
  breakdowns, subtle fin boundaries, sharper 3D geometry and fine semantic
  search.
- **Model B (fast):** compact high-throughput tier built for real-time
  multi-camera video streams while preserving fish instances, anatomy, depth,
  normals and scene structure.

{numref}`fig-field-conditions` compares four operational regimes: a natural
river school, a fixed counting chamber, a low-light marine trawl net with
suspended backscatter, and a bright above-water hatchery inspection tray.

```{figure} field-conditions.webp
:alt: Four pairs of photographs and model outputs across different field conditions. Row one pairs a clear natural river Coho school with its species and scene map; row two pairs a river counting chamber with fish anatomy; row three pairs a low-light pelagic trawl with a fish silhouette probability map and colorbar; row four pairs a hatchery inspection tray with fish anatomy.
:name: fig-field-conditions

Four field optical regimes under Model A. (a, b) Clear natural river school
(55.9% fish foreground; Coho 45%, Trout / Char 18%). (c, d) Fixed underwater counting
chamber (20.1% fish foreground, underwater (97%)). (e, f) Low-light offshore
pelagic trawl with backscatter; the dedicated fish silhouette head isolates the
backlit salmon cleanly from the surrounding mesh (16.6% fish foreground,
underwater (96%)). (g, h) Above-water hatchery inspection tray (13.0% fish
foreground; Atlantic 70%, Trout / Char 15%).
```

## 8. What did not work and open limits

- **Dense schools still merge or split individual fish.** In crowded shoals
  such as {numref}`fig-instances-geometry`b, heavily overlapping background
  fish can merge under one mask while a large foreground fish near an occlusion
  edge can occasionally trigger two center peaks. Accurate passage counts still
  need multi-frame tracking across a calibrated counting zone.
- **Backlit trawl silhouettes lose species cues.** In the offshore pelagic
  trawl ({numref}`fig-field-conditions`e–f), the fish silhouette mask and
  geometry hold up well, but bright strobe glare washes out flank spotting and
  fin edges. Species probability spreads across silvery salmonids, matching
  NOAA's own group-level salmon label rather than a confident species call.
- **Relative depth is not metric distance.** The continuous depth map orders
  fish and habitat cleanly within each frame, but its scale is relative per
  image. Turning it into fish lengths or distances in meters still requires
  stereo calibration or a physical scale reference in the field of view.
- **Specular glare and rippled water disturb 3D normals.** Bright specular
  highlights on wet scales or churning water surfaces can tilt predicted
  surface normals locally, and thin translucent fins have higher angular error
  than solid flanks and boulders.
- **Silvery adults remain ambiguous in single frames.** Side-profile silver
  salmon without spawning coloration — such as the counting-chamber fish in
  {numref}`fig-anatomy-life-stages`e — can spread probability across Atlantic,
  Coho and Chinook. Passage counters should retain per-fish confidence scores
  and flag low-margin crossings for human review rather than committing to hard
  argmax counts.

## Changelog

- 2026-12-20: first published.
