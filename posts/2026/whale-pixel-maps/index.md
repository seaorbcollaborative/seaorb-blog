---
date: 2026-12-20
author: weertman
category: Computer Vision for Animals
summary: An early demonstration of real-time pixel-level cetacean species, individual whale instances, 12-region anatomy, marine scene segmentation and continuous semantic maps built from a stratified 4,600-frame labeled training set.
tags: whales, cetaceans, computer vision, marine mammals, photo id, habitat mapping
---

# Pixel-level species, anatomy and scene maps for whale imagery

This post is an early demonstration, not a finished marine mammal survey or
photo-ID tool. Built from a **compact labeled dataset — 4,600 training frames**
drawn from a stratified **5,000-frame** sample with **400 unseen frames** held
out for validation across 46 cetacean species, one real-time forward pass labels
every pixel with its individual whale instance, twelve anatomical regions,
cetacean species group, marine scene class and continuous semantic fields
({numref}`fig-whale-hero-six-views`).

Treat the outputs as an early proof of concept: the models are not calibrated
to a specific shore station, aerial survey rig or regional photo-ID catalog, do
not match known individual whales or measure body length in meters, and still
spread species probability across similar cetaceans on blow-only or murky
underwater frames even when whale localization holds. How we train these models
from that compact labeled set is outside the scope of this note and kept for a
separate report.

```{figure} hero-six-views.webp
:alt: Six panels of the same photograph of a surfacing orca showing its tall dorsal fin, pale saddle patch and bow wave. Panel a shows the original frame; panel b overlays color-coded 12-region whale anatomy across the dorsal fin, saddle patch, dorsal back and lateral flank; panel c isolates the whale as a single colored instance with a center marker; panel d labels the marine scene into live cetacean, whitewater splash and ocean water; panel e maps per-pixel cetacean species probability across the whale silhouette; panel f shows a continuous semantic color map.
:name: fig-whale-hero-six-views

Six aligned views from one pass on an unseen surfacing orca frame (CC0 1.0,
Public Domain). (a) Original frame. (b) Pixel-level 12-region whale anatomy
masked to the cetacean silhouette, separating the tall dorsal fin, pale saddle
patch, dorsal back and lateral flank. (c) Individual whale instance mask and
center marker. (d) Marine scene segmentation across 12 classes, cleanly
separating bow-wave whitewater from open water and the whale. (e) Per-pixel
cetacean species map locking uniformly to orca across the fin, saddle patch and
flank (Orca / Killer Whale 96%, Northern Bottlenose Whale 1%). (f) Continuous semantic color map.
```

## 1. Interactive explorer

{numref}`fig-whale-explorer` embeds the models' predictions directly into this
page across eight unseen CC0 and CC BY frames (zero people or restricted sites).
Point at any pixel to inspect its whale instance, anatomy, marine scene class
and species distribution. Try **Whale instances** on the polar humpback pod or
southern right whale pair, **Whale anatomy** on the submerged minke or breaching
humpback, **Marine scene** on the blue whale blow spout, or **Species map** to
see how species certainty shifts across body parts. Toggle **Model A
(standard)** and **Model B (fast)** at the top right.

```{densemap} interactive-fallback.webp
:data: explorer.json
:frames: frame-00.webp frame-01.webp frame-02.webp frame-03.webp frame-04.webp frame-05.webp frame-06.webp frame-07.webp
:alt: Interactive pixel-level whale vision viewer across eight unseen CC0 and CC BY photographs. The static fallback shows a surfacing orca beside its 12-region whale anatomy overlay.
:name: fig-whale-explorer

Interactive dense map explorer across eight unseen CC0 and CC BY frames. Switch
frames along the top strip, change layers (including Whale anatomy, Whale
instances, Marine scene, Species map, Region clusters and Concept search),
toggle Model A (standard) and Model B (fast), and move the pointer over the
image to inspect any pixel. Readers without scripts or on print see the static
orca anatomy pair.
```

## 2. What each pass produces

Most whale sighting pipelines stop at a bounding box. In practice, photo-ID
triage, vessel-strike monitoring and stranding response need what lives inside
and around that box: how many whales are surfacing together, whether a
diagnostic landmark (dorsal fin, saddle patch, ventral tail fluke or head
callosities) is visible, whether a bright plume is an exhaled blow or breaking
surf, which species is likely present, and what boats, shoreline or weather
frame the sighting. One forward pass produces five aligned dense layers
({numref}`tbl-whale-outputs`):

:::{table} Output layers produced by each model tier on a single frame.
:name: tbl-whale-outputs

| Output layer | Granularity | What it covers |
| --- | --- | --- |
| Whale instances | Per-whale masks + centers | Dedicated cetacean silhouette probability, waterline contour edge, and individual whale masks with center markers |
| Whale anatomy | 12 regions | Dorsal fin, saddle/eye patch, tail fluke, caudal peduncle, pectoral flipper, blow spout/mist, head/rostrum/jaw, throat/ventral belly, skeleton/bone, carcass/stranded tissue, dorsal back and lateral flank |
| Marine scene | 12 classes | Live cetacean, blow/spout, carcass/skeleton, ocean water, whitewater/foam/splash, sky/clouds, shore/rock/beach/ice, vegetation/forest, vessel/boat/gear, observer, built/museum and overlay/frame |
| Cetacean species | 21 groups (+ 46 open) | Per-pixel probability across 20 named cetacean species plus Other Cetacean, alongside open-vocabulary matching across 46 species |
| Semantic fields | Continuous | Local-detail and whole-animal representations for color maps, region clustering, cursor similarity and concept highlighting |
:::

## 3. Whale anatomy across behaviors and viewpoints

A surfacing orca's tall dorsal fin and pale saddle patch, a breaching
humpback's pleated throat, a submerged minke seen through rippled green water
and an Antarctic minke spyhopping vertically out of pack ice share almost no
silhouette geometry or surface texture. Because the anatomy head shares context
with the cetacean silhouette, marine scene and species layers, the same twelve
regions stay legible across those viewpoints ({numref}`fig-whale-anatomy-behaviors`).

```{figure} anatomy-behaviors.webp
:alt: Four pairs of unseen whale photographs and 12-region anatomy overlays arranged in two columns: a surfacing orca showing dorsal fin and saddle patch, a breaching humpback beside a coastal cliff showing head and ventral throat pleats, a submerged common minke whale seen through green water showing six body regions, and an Antarctic minke whale spyhopping vertically out of sea ice showing head/rostrum and pleated ventral throat.
:name: fig-whale-anatomy-behaviors

Twelve-region whale anatomy across four behaviors and optical viewpoints on
unseen validation frames. (a, b) Surfacing orca dorsal fin and saddle patch
(CC0 1.0, Public Domain). (c, d) Breaching humpback beside coastal cliffs
separating head/rostrum, pleated ventral throat and lateral flank (CC BY 4.0,
Nicolás Baresch Uribe). (e, f) Submerged common minke whale beneath rippled
green coastal water tracking tail fluke, peduncle, dorsal fin, back, flank and
pectoral flipper (CC BY 4.0, Rhonda L Broussard). (g, h) Antarctic minke whale
spyhopping out of pack ice separating head/rostrum from ventral throat pleats
(CC BY 4.0, Julien Renoult).
```

````{details} How the twelve anatomical regions are defined
```{rubric} Region list
```

1. **Dorsal fin:** fin blade, tip, leading edge and trailing margin — a primary
   landmark for nick-and-notch photo-ID.
2. **Saddle / eye patch:** pale gray post-dorsal saddle patches and post-ocular
   eye patches characteristic of orcas.
3. **Tail fluke:** caudal tail lobes, notch and trailing edge used for ventral
   fluke photo-ID in humpbacks, right whales and sperm whales.
4. **Caudal peduncle:** narrow tail stock linking the dorsal back to the flukes.
5. **Pectoral flipper:** lateral forelimb fin, including long scalloped humpback
   flippers and pale-banded minke flippers.
6. **Blow spout / mist:** exhaled respiratory plume above the blowhole,
   separated from breaking wave spray.
7. **Head / rostrum / jaw:** snout, melon, mouthline, baleen, blowhole
   splashguard and right-whale callosities.
8. **Throat / ventral belly:** pleated ventral throat grooves, chin and pale
   underside exposed during breaching, lunge feeding or rolling.
9. **Skeleton / bone / skull:** exposed crania, vertebrae, ribs and mounted
   museum skeletons.
10. **Carcass / stranded tissue:** stranded or decomposing cetacean remains on
    shorelines.
11. **Dorsal back / ridge:** upper surfacing spine and waterline back between
    head and peduncle.
12. **Lateral flank / skin:** side body surface carrying scars, barnacles,
    diatom film and pigmentation markings.
````

## 4. Individual whale instances, pods and distant sightings

Grouping whale pixels into individual animals while preserving fine waterline
boundaries handles both multi-whale encounters and tiny horizon sightings
({numref}`fig-whale-instances-pods`):

```{figure} instances-and-pods.webp
:alt: Three rows of three panels illustrating individual whale instances, distant small-target detection with zoomed insets, and cetacean silhouette probability masks. Row one shows a polar humpback group split into individual whale masks and a silhouette heatmap; row two shows a distant humpback tail fluke occupying 0.3 percent of a mountain fjord frame with zoomed insets of the detected instance and tail-fluke anatomy; row three shows a southern right whale and calf near coastal surf with three separated surfacing masks and a silhouette heatmap.
:name: fig-whale-instances-pods

Individual whale instances, small-target detection and silhouette masks from one
pass on unseen validation frames. (a–c) Polar humpback group (CC BY 4.0,
bungelina) separating the right-hand fluking whale from the left-hand pair
(2 instances detected) alongside cetacean silhouette probability. (d–f)
Distant humpback tail fluke in a mountain fjord (CC BY 4.0, Morten Kurvander /
Norwegian Species Observation Service via GBIF) covering 0.3% of the
frame, with upper-right zoomed insets showing the single detected instance and
tail-fluke anatomy (Humpback Whale 94%). (g–i) Southern right whale and calf near
coastal surf (CC BY 4.0, Carlos Otávio Gussoni) showing 3 detected
surfacing components and silhouette probability.
```

- **Separating pods while spotting overlap limits:** in the misty polar humpback
  group ({numref}`fig-whale-instances-pods`a–c), the model cleanly separates the
  fluking whale on the right from the surfacing animals on the left (2
  instances found), while merging the two tightly paired backs on the left into
  one mask — a clear example of where a single frame and limited pod training
  examples still fall short.
- **Holding onto tiny distant sightings:** in the Norwegian fjord frame
  ({numref}`fig-whale-instances-pods`d–f), the distant humpback tail fluke occupies
  just **0.3%** of the image against sunlit wave glitter and a steep
  mountain wall, yet Model A still isolates **1** crisp instance, labels
  **100%** of its visible pixels as tail fluke and calls **Humpback Whale 94%**.
- **Tracing callosity ridges and coastal surf:** on the southern right whale and
  calf near breaking surf ({numref}`fig-whale-instances-pods`g–i), the cetacean
  silhouette mask hugs the mother's callosity-covered head and back cleanly
  without spilling into breaking foam, while separating **3** visible
  surfacing components across the foreground wave trough.

````{details} Held-out validation summary (400 unseen frames)
```{rubric} Agreement against held-out reference targets
```

Across the **400 unseen held-out validation frames** (395 frames with dense
pixel masks totaling **871,388 unseen cetacean anatomy pixels**, including 184
small-whale frames and 26 multi-whale pods; 1,979 marine-scene evaluation points
and 500 cetacean anatomy and species points; not yet checked against curated
regional photo-ID matches or aerial photogrammetry), the two operating tiers
track closely across localization, anatomy and scene layers ({numref}`tbl-whale-heldout`).

:::{table} Held-out evaluation across 400 unseen validation frames (395 dense-mask frames, 184 small-whale frames, 26 multi-whale pods, 871,388 unseen cetacean anatomy pixels).
:name: tbl-whale-heldout

| Layer and metric | Model A (standard) | Model B (fast) |
| --- | ---: | ---: |
| Cetacean silhouette — point AUROC | 0.994 | 0.993 |
| Cetacean silhouette — Dice / IoU (%) | 91.6 / 84.6 | 91.3 / 84.0 |
| Small / distant whale silhouette — IoU (%, 184 frames) | 67.6 | 64.9 |
| Cetacean contour & waterline boundary — F1 (%) | 86.0 | 84.9 |
| 12-region whale anatomy — dense macro IoU (%) | 60.2 | 59.7 |
| 12-region whale anatomy — point accuracy (%) | 72.4 | 70.2 |
| Marine scene (10 dense classes) — macro IoU (%) | 74.5 | 73.2 |
| Cetacean species (21 groups) — Top-1 / Top-3 / Top-5 (%) | 76.2 / 92.8 / 96.4 | 70.6 / 87.2 / 93.2 |
| Open-vocabulary 46-species matching — Top-1 / Top-3 (%) | 52.5 / 63.7 | 51.6 / 61.7 |
| Individual whale grouping — instance / mask quality (%, 395 frames) | 52.6 / 77.0 | 48.6 / 77.4 |
:::

Across the twelve anatomical regions under Model A, dense IoU on unseen cetacean
pixels is highest on blow spout / mist (88.8%), skeleton / bone / skull
(88.0%), tail fluke (85.1%), carcass / stranded tissue
(65.6%) and dorsal fin (62.8%), moderate on dorsal back
(57.7%), pectoral flipper (55.0%), lateral flank (53.0%),
head / rostrum (49.8%) and throat / ventral belly (48.4%), and
lowest on smaller or low-contrast photo-ID landmarks such as caudal peduncle
(43.5%) and saddle / eye patch (25.3%).
````

## 5. Continuous semantic fields

Fixed marine taxonomies break down as soon as a coastline introduces unlisted
structures — sandstone cliffs, sunlit fjord slopes, breaking swash foam,
foraging seabirds or glacial brash ice. Every pixel also carries continuous
semantic vectors that project cleanly to **Semantic color** and partition each
frame into coherent regions without task-specific rules or a fixed label list
({numref}`fig-whale-semantic-fields`).

```{figure} semantic-fields.webp
:alt: Three rows of three panels showing original unseen whale photographs, continuous semantic color maps, and six-group semantic region clusters with area share keys below each row. Row one shows a breaching humpback beside a coastal cliff; row two shows a distant humpback tail fluke in a mountain fjord; row three shows a southern right whale and calf near coastal surf.
:name: fig-whale-semantic-fields

Continuous semantic color maps and six-group region clustering across three
marine environments on unseen validation frames. (a–c) Breaching humpback beside
a coastal cliff (CC BY 4.0, Nicolás Baresch Uribe). (d–f) Distant humpback tail
fluke in a mountain fjord (CC BY 4.0, Morten Kurvander / Norwegian Species
Observation Service via GBIF). (g–i) Southern right whale and calf near coastal
surf (CC BY 4.0, Carlos Otávio Gussoni). Region swatches under each row show the
area share of each discovered group.
```

## 6. Field conditions and operating tiers

{numref}`fig-whale-field-conditions` compares four field optical regimes under Model
A: a coastal breach with cliff and forest backdrop, a tall open-ocean blue whale
blow spout, a submerged minke whale beneath rippled green coastal water, and a
southern right whale mother and calf near breaking beach surf.

```{figure} field-conditions.webp
:alt: Four rows showing unseen whale photographs paired with Model A outputs across different marine field conditions. Row one pairs a coastal breaching humpback with its 12-class marine scene map; row two shows a four-panel strip of an open-ocean blue whale blow spout alongside its whale anatomy, marine scene and cetacean mask maps; row three pairs a submerged common minke whale with its cetacean silhouette probability map and colorbar; row four pairs a southern right whale near coastal surf with its 12-region whale anatomy overlay.
:name: fig-whale-field-conditions

Four field optical regimes under Model A on unseen validation frames. (a, b)
Breaching humpback beside a coastal cliff (1.3% cetacean foreground;
Humpback Whale 90%, Eden's / Bryde's Whale 2%). (c–f) Open-ocean blue whale blow spout (19.0% cetacean
foreground, predominantly blow spout / mist cleanly separated from sea spray and
waterline body; Humpback Whale 33%, Gray Whale 16%). (g, h) Submerged common minke whale through rippled
green water (3.1% cetacean foreground; Common Minke Whale 25%, Other Cetacean 17%). (i, j) Southern right
whale and calf near coastal surf (8.0% cetacean foreground; Southern Right Whale 67%, Humpback Whale 23%).
```

We keep two operating tiers that you can compare live on every frame in
{numref}`fig-whale-explorer`:

- **Model A (standard):** higher fidelity on fine anatomical margins, 21-class
  species discrimination (+5.6 percentage points Top-1 over Model B), small
  distant sightings and dense semantic search.
- **Model B (fast):** compact high-throughput tier built for real-time video
  streams and large-scale archive screening while retaining individual whale
  instances, 12-region anatomy, species probabilities and marine scene structure.

## 7. Sampling a stratified dataset

When your labeled training set is **4,600 frames**, how you choose those frames
matters as much as what you label on them. Public whale archives are heavily
lopsided: close-up whale-watching shots and humpback tail flukes dominate
uploads, while distant shore sightings, polar sea ice, submerged views,
multi-whale pods, open-ocean blow spouts, rare beaked whales, strandings and
skeletal specimens make up narrow slices of the raw pool.

We drew our **5,000-frame** labeled dataset from a **79,491-frame**
observation-complete candidate pool — filtered from a **180,972-file**
multi-source archive across 49 intake taxon labels after dropping 21
cross-species label conflicts, 3 flagged records and 16,229 no-derivatives files
— using four strict sampling rules ({numref}`tbl-whale-sampling`):

- **Stratified across 50 visual scene regimes:** grouped by visual appearance
  into 50 distinct scene regimes (orca dorsal and saddle close-ups, forested
  Salish Sea coastlines, distant tiny fins, fluke-up dives, breaching splashes,
  open-ocean spouts, murky underwater views, polar ice, boats, carcasses and
  museum skeletons) and drew **100 frames from every regime** to reach 5,000
  frames.
- **Deduplicated by encounter and source record:** enforced unique source
  observations within each regime, yielding **4,952 distinct source encounters
  across 5,000 frames (99.0%)** and zero duplicate files.
- **Broad visual, regional and taxonomic coverage without species-label
  peeking:** balanced whole-frame appearances, local textures, regional Salish
  Sea sightings (**1,010** regional frames, including **588** regional orca
  frames) and smaller public archives without peeking at species tags during
  visual clustering — naturally capturing **46 cetacean species**.
- **Encounter- and near-duplicate-grouped split:** merged shared source
  encounters (48 merges) and visually near-identical re-uploads (43 pairs) into
  **4,916 independent components**, then split strictly into **4,600 labeled
  training frames** and **400 unseen validation frames** with zero shared
  encounters or near-duplicates and exactly **8 unseen frames from every one of
  the 50 regimes** in validation.

:::{table} How the 5,000-frame labeled dataset (4,600 training, 400 unseen validation) was sampled from the full archive.
:name: tbl-whale-sampling

| Sampling stage | Count / coverage | Why it matters |
| --- | --- | --- |
| Multi-source archive snapshot | 180,972 distinct files across 4 public archives (49 taxon labels) | Spans global coastal, pelagic, polar, stranding and museum cetacean photography |
| Conflict & rights filtering | 79,491 observation-complete candidates (100% of 66,975 encounters) | Drops cross-species conflicts, flagged files and no-derivatives items while retaining every encounter |
| Scene-regime stratification | 50 visual regimes × 100 frames = 5,000 frames | Stops common whale-watching angles from crowding out distant fins, spouts, ice or underwater views |
| Encounter deduplication | 4,952 / 5,000 distinct source encounters (99.0%) | Prevents burst shots from a single sighting from consuming the labeling budget |
| Taxonomic & regional reach | 46 cetacean species · 1,010 Salish Sea regional frames | Captures rare species and regional waters cleanly without peeking at species labels during grouping |
| Grouped train / validation split | 4,600 training · 400 unseen validation (8 per regime, 0 leaks) | Merges shared encounters and near-duplicates so evaluation runs strictly on unseen sightings |
:::

## 8. What did not work and open limits

- **Tightly paired whales merge, while wave troughs can split one animal.** In
  the polar humpback group ({numref}`fig-whale-instances-pods`b), two tightly adjacent
  surfacing backs on the left merge into one instance mask. Conversely, when a
  submerged body, wave trough or steep vertical posture breaks or stretches a
  whale's silhouette — as on the faint submerged snout tip of the minke in
  {numref}`fig-whale-anatomy-behaviors`e–f, the spyhopping minke head in
  {numref}`fig-whale-anatomy-behaviors`g–h, or the coastal surf pair in
  {numref}`fig-whale-instances-pods`h — single-frame grouping can trigger extra center
  peaks. Reliable pod counts still require multi-frame tracking across surfacing
  intervals.
- **Blow-only sightings lose species cues.** On the open-ocean blue whale blow
  ({numref}`fig-whale-field-conditions`c–f), the model isolates the exhaled mist plume
  cleanly (`88.8%` held-out dense IoU), but because almost no dorsal fin
  or body markings show above the waterline, species probability spreads across
  large baleen whales (Humpback Whale 33%, Gray Whale 16%, Blue Whale 10%) rather than locking onto blue whale.
- **Murky underwater water softens species margins even when anatomy holds.** In
  the submerged common minke frame ({numref}`fig-whale-anatomy-behaviors`e–f), all six
  visible underwater anatomy parts track cleanly, but green water attenuation
  flattens surface markings and spreads species probability (Common Minke Whale 25%, Other Cetacean 17%, Long-finned Pilot Whale 13%). Triage
  pipelines should keep per-whale probability distributions and route low-margin
  sightings to human review instead of taking hard argmax species counts.
- **Subtle photo-ID landmarks remain the hardest anatomy classes.** High-contrast
  structures like blow spouts (`88.8%` IoU), tail flukes (`85.1%`)
  and dorsal fins (`62.8%`) localize reliably, whereas low-contrast orca
  saddle patches (`25.3%`) and transitional caudal peduncles
  (`43.5%`) still show wider mask error on unseen frames.
- **No individual re-identification, metric length or population assignment.**
  These pixel maps locate species, anatomical landmarks and scene context; they
  do not match known individual whales across encounters (such as distinguishing
  Southern Resident from Bigg's orcas), measure length in meters from
  uncalibrated single frames, or replace veterinary assessment on strandings.

Both metric length estimation and photo-reidentification can be built directly
on top of these pixel outputs. Feeding localized dorsal-fin, saddle-patch,
head-callosity and tail-fluke masks into photo-reidentification pipelines lets
individual matching focus on diagnostic anatomy rather than sea state or
background clutter. Recovering metric sizes in meters is primarily a matter of
camera calibration or capture geometry — using calibrated cameras with known
altitude or range, stereo cameras with a known baseline, or omnidirectional
cameras that can observe whales while simultaneously observing metric scale
references in the same scene.

## Changelog

- 2026-12-20: first published.
