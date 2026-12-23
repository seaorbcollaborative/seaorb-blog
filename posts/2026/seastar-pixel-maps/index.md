---
date: 2026-12-23
author: weertman
category: Computer Vision for Animals
summary: An early demonstration of real-time pixel-level sea star species, individual sea star instances, 8-region anatomy, benthic scene segmentation and continuous semantic maps built from a stratified 5,000-frame labeled training set.
tags: sea stars, sunflower sea star, computer vision, benthic ecology, intertidal, habitat mapping
---

# Pixel-level species, anatomy and scene maps for sea star imagery

This post is an early demonstration, not a finished benthic survey or
sea-star wasting diagnostic tool. Built from a **compact labeled dataset —
5,000 training frames** drawn from a stratified **5,200-frame** sample with
**200 unseen frames** held out for validation across 28 Pacific Northwest sea
star species, one real-time forward pass labels every pixel with its individual
sea star instance, eight anatomical regions, sea star species group, benthic
scene class and continuous semantic fields ({numref}`fig-seastar-hero-six-views`).

Treat the outputs as an early proof of concept: the models are not calibrated
to a specific dive transect, towed benthic sled or regional photo-ID catalog,
do not match individual sea stars across encounters or measure arm radius in
centimeters, and still struggle to separate tightly interlocked intertidal
clusters or identify rare extreme close-up viewpoints from a single frame even
when localization holds. How we train these models from that compact labeled
set is outside the scope of this note and kept for a separate report.

```{figure} seastar-hero-six-views.webp
:alt: Six panels of the same underwater photograph of a multi-armed sunflower sea star resting on a kelp-covered rocky reef. Panel a shows the original frame; panel b overlays color-coded 8-region sea star anatomy across the yellow aboral central disc, tiny magenta madreporite, emerald arm bodies, orange arm tips and cyan tube feet; panel c isolates the sunflower sea star as a main colored instance with a center marker plus a tiny detached arm tip at the far-left frame border; panel d labels the benthic scene into sea star, kelp, rocky reef and open water; panel e maps per-pixel sea star species probability uniformly onto sunflower star; panel f shows a continuous semantic color map.
:name: fig-seastar-hero-six-views

Six aligned views from one pass on an unseen subtidal sunflower sea star
(*Pycnopodia helianthoides*) frame (CC BY 4.0, Ken-ichi Ueda). (a) Original
frame. (b) Pixel-level 8-region sea star anatomy masked to the sea star
silhouette, separating the aboral central disc, tiny magenta madreporite,
multi-ray arm bodies, distal arm tips and marginal tube feet. (c) Individual
sea star instance mask and center marker (a clipped ray tip touching the
far-left frame edge splits into a second edge fragment). (d) Benthic scene
segmentation across 11 classes, separating the sea star from kelp blades,
rocky reef and open water. (e) Per-pixel sea star species map locking uniformly
to sunflower star across the disc and rays (Sunflower star 95%, Dwarf blood star 0%). (f) Continuous semantic
color map.
```

## 1. Interactive explorer

{numref}`fig-seastar-explorer` embeds the models' predictions directly into
this page across eight unseen CC0 and CC BY photographs (zero people or
restricted sites). Point at any pixel to inspect its sea star instance,
anatomy, benthic scene class and species distribution. Try **Sea star anatomy**
on the leather star (spot the tiny magenta madreporite on the central disc) or
the macro rainbow star's extended cyan tube feet, **Benthic scene** on the
mottled star weaving through dense sea urchins or the ochre stars beside green
sea anemones, **Sea star instances** on the submerged harbor pair or dense
intertidal cluster, or **Species map** to see how species certainty varies with
body plan and framing. Toggle **Model A (standard)** and **Model B (fast)** at
the top right.

```{densemap} seastar-interactive-fallback.webp
:data: explorer.json
:frames: seastar-frame-00.webp seastar-frame-01.webp seastar-frame-02.webp seastar-frame-03.webp seastar-frame-04.webp seastar-frame-05.webp seastar-frame-06.webp seastar-frame-07.webp
:alt: Interactive pixel-level sea star vision viewer across eight unseen CC0 and CC BY photographs. The static fallback shows an underwater sunflower sea star beside its 8-region sea star anatomy overlay.
:name: fig-seastar-explorer

Interactive dense map explorer across eight unseen CC0 and CC BY frames. Switch
frames along the top strip, change layers (including Sea star anatomy, Sea star
instances, Benthic scene, Species map, Region clusters and Concept search),
toggle Model A (standard) and Model B (fast), and move the pointer over the
image to inspect any pixel. Readers without scripts or on print see the static
sunflower star anatomy pair.
```

## 2. What each pass produces

Most benthic survey detectors stop at a bounding box or coarse presence flag.
In practice, sunflower sea star recovery monitoring, intertidal biodiversity
transects and wasting-disease triage need what lives inside and around that
box: how many individual stars share a rock face, whether the aboral central
disc, madreporite, regenerating arm buds, extended tube feet or surface tissue
lesions are visible, whether nearby rounded shapes are sea urchins, anemones or
mussels rather than sea stars, which species is present, and what substrate
frames the animal. One forward pass produces five aligned dense layers
({numref}`tbl-seastar-outputs`):

:::{table} Output layers produced by each model tier on a single frame.
:name: tbl-seastar-outputs

| Output layer | Granularity | What it covers |
| --- | --- | --- |
| Sea star instances | Per-star masks + centers | Dedicated sea star silhouette probability, contour edge, and individual sea star masks with center markers |
| Sea star anatomy | 8 regions | Aboral central disc, madreporite, arm/ray body, arm tip, regenerating arm/stump, oral mouth/peristome, ambulacral groove/tube feet and wasting lesion/necrotic tissue |
| Benthic scene | 11 classes | Sea star, sea urchin, other fauna/prey (anemones, bivalves, barnacles), kelp/macroalgae, rock/reef/coralline, sand/mud/shell hash, open water column, water surface/foam, tank/hardware/scale, diver/hand/glove and frame border/overlay |
| Sea star species | 23 groups | Per-pixel probability across 22 named Pacific Northwest sea star species plus Other sea star, pooling naturally to frame- and instance-level species calls |
| Semantic fields | Continuous | Local-detail and whole-animal representations for color maps, region clustering, cursor similarity and concept highlighting |
:::

## 3. Sea star anatomy across body plans and viewpoints

Pacific Northwest sea stars span radically different body plans: a soft,
20-armed sunflower sea star draped across kelp, a smooth five-rayed leather
star with a webbed disc, a spiny rainbow star photographed sideways beneath a
rock overhang with rows of extended tube feet, and rough purple and orange
ochre stars wedged beside tidepool sea anemones. Because the anatomy head
shares context with the sea star silhouette, benthic scene and species layers,
the same eight anatomical regions stay legible across those morphologies and
viewpoints ({numref}`fig-seastar-anatomy-postures`).

```{figure} seastar-anatomy-postures.webp
:alt: Four pairs of unseen sea star photographs and 8-region anatomy overlays arranged in two columns: an underwater sunflower sea star showing its central disc, tiny madreporite, multiple arms, arm tips and tube feet; a subtidal leather star showing its webbed central disc, five arms and tiny magenta madreporite; a macro side view of a rainbow star under a rock ledge showing a vivid cyan band of extended tube feet; and intertidal ochre stars beside green sea anemones cleanly masked without spilling into the anemones.
:name: fig-seastar-anatomy-postures

Eight-region sea star anatomy across four body plans and viewpoints on unseen
photographs. (a, b) Subtidal sunflower sea star separating central disc,
madreporite, ray bodies, distal arm tips and marginal tube feet (CC BY 4.0,
Ken-ichi Ueda). (c, d) Subtidal leather star (*Dermasterias imbricata*) in
Cadboro Bay separating the webbed central disc, five arms and tiny off-center
magenta madreporite (CC BY 4.0, Lara Gibson). (e, f) Macro rainbow star
(*Orthasterias koehleri*) crawling beneath a rock ledge, tracing the continuous
cyan band of extended tube feet underneath the arched spiny arm (CC BY 4.0,
Erin McKittrick). (g, h) Intertidal ochre stars (*Pisaster ochraceus*) beside
green sea anemones, locating all three central discs, rays and arm tips while
leaving the anemones untouched (CC BY 4.0, Lee Cain).
```

````{details} How the eight anatomical regions are defined
```{rubric} Region list
```

1. **Aboral central disc:** dorsal body center where all rays radiate outward
   around the aboral surface.
2. **Madreporite:** small, off-center calcareous sieve plate on the aboral disc
   connecting the water-vascular system to seawater — a persistent landmark for
   orienting individual sea stars.
3. **Arm / ray body:** main dorsal and lateral ray surfaces carrying ossicles,
   spines, dermal papulae and color patterns.
4. **Arm tip:** distal end of each ray holding the sensory terminal tentacle
   and eyespot, useful for arm-count and radius estimation.
5. **Regenerating arm / stump:** shortened budding ray or healing autotomy
   stump regrowing after predation or arm drop.
6. **Oral mouth / peristome:** ventral central mouth frame and everted cardiac
   stomach visible during inversion, righting or feeding on glass and overhangs.
7. **Ambulacral groove / tube feet:** ventral ray furrow and rows of extended
   suction-cup tube feet (podia) used for locomotion and gripping substrate.
8. **Wasting lesion / necrotic tissue:** pale, sunken, deflated or sloughing
   tissue patches associated with sea star wasting signs (flagged visually only,
   not as a clinical diagnosis).
````

## 4. Individual sea star instances, aggregations and small targets

Grouping sea star pixels into individual animals while preserving fine ray
contours handles isolated tidepool targets and submerged pairs, while exposing
clearly where single-frame grouping hits its limit on densely stacked
intertidal clusters ({numref}`fig-seastar-instances-groups`):

```{figure} seastar-instances-and-groups.webp
:alt: Three rows of three panels illustrating individual sea star instances, anatomy separation in dense clusters, small-target coastal surf detection with zoomed insets, and submerged silhouette probability masks. Row one shows a dense intertidal aggregation of purple and orange ochre stars merged into one single-frame instance mask while 8-region anatomy highlights over a dozen individual yellow central discs; row two shows a small ochre star occupying 1.4 percent of a rocky surf frame with zoomed insets where a whitewater rivulet splits the star into two instance halves while anatomy resolves one central disc and five rays; row three shows two submerged ochre stars in misty green harbor water cleanly split into two instances with a foreground silhouette probability heatmap.
:name: fig-seastar-instances-groups

Individual sea star instances, small-target detection and silhouette masks from
one pass on unseen photographs. (a–c) Dense intertidal aggregation of ochre
stars on mussels (CC BY 4.0, Lee Cain): single-frame grouping merges tightly
interlocked neighbors into a single mask (1 found), whereas the aligned
anatomy layer in (c) still resolves over a dozen individual yellow central
discs across the pile. (d–f) Small ochre star clinging to a rocky headland in
crashing surf (CC BY 4.0, Jonathan Eisen) covering 1.4% of the frame,
with lower-right zoomed insets showing clean localization, crisp single-disc
anatomy and Ochre star 98%, alongside an honest over-split where whitewater
crossing the ray triggers 2 instance centers on one star. (g–i) Two
submerged ochre stars in misty green harbor water (CC0 1.0, Public Domain)
cleanly separated into 2 instances (Ochre star 88%) alongside their foreground
silhouette probability map.
```

- **Anatomy resolves discs even when stacked arms merge:** in the crowded
  intertidal ochre star aggregation ({numref}`fig-seastar-instances-groups`a–c),
  intertwined rays cause single-frame instance grouping to merge adjacent
  animals into a single mask (**1** found) — an honest limit of
  single-frame grouping on dense piles. At the same time, the aligned anatomy
  map ({numref}`fig-seastar-instances-groups`c) still locates over a dozen
  distinct yellow aboral central discs inside the cluster, giving downstream
  counters a direct anatomical signal for separating individuals.
- **Holding onto tiny surf targets while showing split limits:** on the Pacific
  Grove headland ({numref}`fig-seastar-instances-groups`d–f), a lone ochre star
  covers just **1.4%** of a cluttered frame full of wet rock, mussels
  and bright white surf foam. Model A detects the star with zero false
  positives in the foam, delineates a single yellow central disc and radiating
  rays ({numref}`fig-seastar-instances-groups`f) and calls **Ochre star 98%**,
  while illustrating the opposite instance failure mode in
  {numref}`fig-seastar-instances-groups`e: a streak of whitewater crossing the
  tiny animal splits it into **2** instance centers.
- **Separating submerged pairs through murky harbor water:** in Burrard
  Inlet's milky green water ({numref}`fig-seastar-instances-groups`g–i), Model
  A cleanly separates both submerged ochre stars (**2** instances,
  **Ochre star 88%**) and preserves crisp ray silhouettes in low-contrast scatter.

````{details} Held-out validation summary (200 unseen frames)
```{rubric} Agreement against held-out reference targets and independent manual outlines
```

Across the **200 unseen held-out validation frames** (198 frames with
dense pixel masks totaling **900,760 unseen sea star anatomy
pixels**, including 60 small/distant sea star frames covering at most
5% of frame area and 48 multi-star frames; 921 benthic scene
evaluation points, 242 anatomy points and 165 species-labeled frames; plus
**179 frames with independent manually drawn sea star outlines**:
152 star-bearing and 27 star-free negative frames), the two
operating tiers track closely across localization, anatomy, species and scene
layers ({numref}`tbl-seastar-heldout`).

:::{table} Held-out evaluation across 200 unseen validation frames (including 179 independent manual sea star outlines, 198 dense-mask frames, 60 small-star frames and 900,760 unseen anatomy pixels).
:name: tbl-seastar-heldout

| Layer and metric | Model A (standard) | Model B (fast) |
| --- | ---: | ---: |
| Independent manual outlines — Dice / IoU (%, 152 frames) | 91.3 / 85.5 | 88.7 / 81.8 |
| Independent manual outlines — median IoU (%) | 90.0 | 86.5 |
| Star-free false-positive area (%, 27 negative frames) | 0.33 | 0.48 |
| Sea star silhouette — point AUROC (921 pts) | 0.994 | 0.995 |
| Dense sea star silhouette — Dice / IoU (%) | 94.2 / 89.1 | 92.7 / 86.4 |
| Small / distant sea star silhouette — IoU (%, 60 frames) | 76.2 | 67.7 |
| 8-region sea star anatomy — dense macro IoU (%) | 68.6 | 62.9 |
| 8-region sea star anatomy — point accuracy (%) | 86.0 | 83.9 |
| Benthic scene (11 classes) — macro IoU (%) | 66.6 | 61.7 |
| Sea star species (23 groups) — frame Top-1 / Top-3 / Macro F1 (%) | 93.3 / 96.4 / 87.4 | 88.5 / 95.2 / 73.6 |
| Sunflower star vs. other sea stars — frame AUROC | 0.997 | 0.991 |
| Open-vocabulary sea star foreground — point AUROC | 0.987 | 0.984 |
| Individual sea star grouping — instance / mask quality (%, 198 frames) | 60.2 / 80.0 | 53.1 / 78.8 |
:::

Across the eight anatomical regions under Model A, dense IoU on unseen sea star
pixels is highest on arm / ray body (86.4%), aboral central disc
(62.5%), wasting lesion / necrotic tissue (53.5%), ambulacral
groove / tube feet (48.5%) and arm tip (46.9%), moderate on the
tiny calcareous madreporite (34.2%), and lowest on the rarest structures
in the 200-frame validation split — regenerating arm buds (2.9%) and
ventral oral mouths (0.0%), which appear in only a handful of unseen
frames.
````

## 5. Continuous semantic fields

Fixed benthic taxonomies break down quickly on real coastlines, where a single
tidepool or reef frame can mix encrusting pink coralline algae, barnacle bands,
anemone tentacles, sea urchin beds, sunlit surf foam and wet basalt shadows.
Every pixel also carries continuous semantic vectors that project cleanly to
**Semantic color** and partition each frame into coherent regions without
task-specific rules or a fixed label list ({numref}`fig-seastar-semantic-fields`).

```{figure} seastar-semantic-fields.webp
:alt: Three rows of three panels showing original unseen sea star photographs, continuous semantic color maps, and six-group semantic region clusters with area share keys below each row. Row one shows a subtidal leather star over kelp and rock; row two shows a small ochre star clinging to rock in coastal surf; row three shows a mottled sea star weaving through dense sea urchins on rocky reef.
:name: fig-seastar-semantic-fields

Continuous semantic color maps and six-group region clustering across three
benthic habitats on unseen photographs. (a–c) Subtidal leather star in Cadboro
Bay kelp (CC BY 4.0, Lara Gibson). (d–f) Small ochre star on a rocky headland
in breaking surf (CC BY 4.0, Jonathan Eisen). (g–i) Subtidal mottled star
weaving through dense sea urchins (CC BY 4.0, Marilynne Box). Region swatches
under each row show the area share of each discovered group.
```

## 6. Field conditions and operating tiers

{numref}`fig-seastar-field-conditions` compares four field optical and
ecological regimes under Model A: a subtidal mottled star threading through
dense sea urchins (testing echinoderm look-alike rejection), intertidal ochre
stars beside green sea anemones, an extreme macro side view of a rainbow star's
extended tube feet beneath a rock overhang, and two submerged ochre stars in
misty green harbor water.

```{figure} seastar-field-conditions.webp
:alt: Four rows showing unseen sea star photographs paired with Model A outputs across different benthic field conditions. Row one pairs a subtidal mottled star surrounded by dense sea urchins with its 11-class benthic scene map showing crisp separation between green sea star and purple sea urchins; row two pairs intertidal ochre stars beside green sea anemones with its benthic scene map separating sea stars from pink other-fauna anemones; row three pairs a macro under-ledge rainbow star with its 8-region anatomy overlay tracing extended cyan tube feet; row four pairs two submerged ochre stars in misty green harbor water with a sea star silhouette probability heatmap and colorbar.
:name: fig-seastar-field-conditions

Four benthic optical and ecological regimes under Model A on unseen
photographs. (a, b) Subtidal mottled star amid dense sea urchins (14.2%
sea star foreground, 1 instance; Mottled star 68%, Sunflower star 14%) — surrounding sea urchins are
labeled explicitly in purple in the benthic scene layer with zero spillover
into the sea star mask (CC BY 4.0, Marilynne Box). (c, d) Intertidal ochre
stars beside green sea anemones (11.2% sea star foreground, 2
instances; Sunflower star 39%, Ochre star 34%) — anemones map cleanly to Other fauna / prey rather than
sea star, though two stacked upper-right purple ochre stars split species
probability between sunflower and ochre star (CC BY 4.0, Lee Cain). (e, f)
Macro under-ledge crawl of a rainbow star (38.2% sea star foreground)
resolving extended cyan tube feet along the underside of the arched ray (CC BY
4.0, Erin McKittrick). (g, h) Submerged ochre stars in misty green harbor water
(17.5% sea star foreground, 2 instances; Ochre star 88%, Leather star 2%; CC0 1.0, Public
Domain).
```

We keep two operating tiers that you can compare live on every frame in
{numref}`fig-seastar-explorer`:

- **Model A (standard):** higher fidelity on fine anatomical margins (central
  discs, madreporites, tube feet and tissue lesions), 23-class species
  discrimination (+4.8 percentage points frame Top-1 over Model B),
  small surf or benthic targets and dense semantic search.
- **Model B (fast):** compact high-throughput tier built for real-time benthic
  video streams and large-scale dive-archive screening while retaining
  individual sea star instances, 8-region anatomy, species probabilities and
  benthic scene structure.

## 7. Sampling a stratified dataset

When your labeled training set is **5,000 frames**, how you choose those frames
matters as much as what you label on them. Raw sea star archives are heavily
skewed: top-down dorsal photographs of common intertidal ochre stars and
captive rearing tanks dominate uploads, while rare deep-reef sun stars,
ventral oral views, regenerating arm buds, wasting tissue signs, multi-star
aggregations, low-contrast towed benthic video stills and look-alike sea
urchin beds make up narrow slices of the pool.

We assembled our **5,200-frame** labeled dataset (**5,000 training frames** and
**200 strictly unseen validation frames**) from a multi-source Pacific
Northwest candidate archive spanning wild subtidal and intertidal photography,
conservation rearing tanks, towed benthic ROV video surveys and 360-degree
dive imagery using four strict sampling rules ({numref}`tbl-seastar-sampling`):

- **Stratified across 20 visual scene regimes and five ecological slices:**
  organized across 20 distinct benthic regimes (subtidal kelp reef, intertidal
  tidepool, sandy seafloor, pink coralline boulder, low-contrast towed video,
  macro spine close-ups, ventral oral views, multi-star clusters, urchin prey
  beds, laboratory tanks, righting trials, juvenile stars and star-free
  negatives) balanced into **1,700** wild sunflower sea star frames, **1,550**
  wild frames across 27 co-occurring Pacific Northwest sea star species,
  **850** laboratory and rearing frames, **600** star-free hard benthic
  negatives (urchins, bivalves, sand dollars and empty reefs) and **500** towed
  ROV and 360-degree field survey frames.
- **Deduplicated across capture groups and visual near-duplicates:** enforced
  file-hash uniqueness across all **5,200** frames and spread coverage across
  **4,187 distinct capture groups**, preventing burst sequences from a single
  dive or tank session from consuming the labeling budget.
- **Targeted rare-species, rare-anatomy and hard-negative coverage:**
  prioritized rare co-occurring sea star taxa, multi-star scenes (**1,358+**
  multi-star training frames), uncommon anatomical views (tube feet,
  madreporites, regenerating arms, oral mouths and wasting signs) and visually
  confusable star-free substrates so small populations and false-positive traps
  are well represented.
- **Strict zero-leak train / validation split:** grouped by file hash, capture
  group and visual similarity so the **200 unseen validation frames** share
  zero files, zero capture groups and zero visual near-duplicates with the
  **5,000 training frames**, while preserving **179** unseen frames with
  independent manually drawn sea star outlines for blind silhouette checks.

:::{table} How the 5,200-frame labeled dataset (5,000 training, 200 unseen validation) was sampled and stratified.
:name: tbl-seastar-sampling

| Sampling stage | Count / coverage | Why it matters |
| --- | --- | --- |
| Multi-source candidate pool | >10,200 screened candidate frames across wild, intertidal, ROV, 360° dive and rearing sources | Spans subtidal kelp reefs, tidepools, towed benthic video, urchins/bivalves and laboratory tanks |
| Ecological slice balance | 1,700 wild sunflower · 1,550 wild other stars · 850 lab · 600 hard negatives · 500 ROV / field | Stops common dorsal reef shots from crowding out rare species, towed video or star-free look-alikes |
| Scene-regime stratification | 20 visual scene regimes across all 5,200 frames | Keeps ventral views, multi-star groups, juveniles, macro close-ups and urchin beds represented |
| Capture-group deduplication | 5,200 unique files across 4,187 distinct capture groups | Prevents burst frames from a single encounter or tank from dominating the training budget |
| Taxonomic breadth | 28 Pacific Northwest sea star species (23 modeled species groups) | Covers *Pycnopodia helianthoides* alongside 27 co-occurring intertidal and subtidal asteroids |
| Grouped train / validation split | 5,000 training · 200 unseen validation (0 shared files, capture groups or near-duplicates) | Ensures every held-out score — including 179 independent manual outlines — runs strictly on unseen scenes |
:::

## 8. What did not work and open limits

- **Dense clusters merge, while water creases or frame edges can split one
  animal.** In the intertidal ochre star pile
  ({numref}`fig-seastar-instances-groups`b), overlapping arms fuse adjacent
  stars into a single mask (1 found) even though the aligned anatomy layer
  ({numref}`fig-seastar-instances-groups`c) still pinpoints separate central
  discs. Conversely, a whitewater streak crossing a small star
  ({numref}`fig-seastar-instances-groups`e) or a ray tip clipped at the frame
  border ({numref}`fig-seastar-hero-six-views`c) can trigger an extra instance
  split. Reliable counts in packed intertidal beds or surf will need
  disc-seeded post-processing or multi-frame tracking.
- **Extreme macro side profiles and stacked crevices soften species margins.**
  On the under-ledge rainbow star ({numref}`fig-seastar-field-conditions`e–f),
  the camera sees only the underside of a single curved ray and its rows of
  extended tube feet — almost none of the central disc or overall arm count.
  Anatomy tracks the tube feet cleanly, yet species probability spreads across
  similar spiny asteroids (Sunflower star 22%, Spiny sun star 20%, Ochre star 15%) rather than locking onto rainbow star.
  Similarly, when two purple ochre stars overlap tightly in a rock crevice
  beside green anemones ({numref}`fig-seastar-field-conditions`c–d), their
  bundled arms pull frame species probability toward multi-armed sunflower star
  (Sunflower star 39%, Ochre star 34%). Monitoring pipelines should retain full per-star probability
  vectors and flag low-margin frames for review instead of taking hard argmax
  counts.
- **Rare ventral and healing structures remain the hardest anatomy classes.**
  Prominent regions like ray bodies (`86.4%` held-out dense IoU), central
  discs (`62.5%`), wasting tissue patches (`53.5%`), extended
  tube feet (`48.5%`) and arm tips (`46.9%`) localize reliably,
  whereas small calcareous madreporites (`34.2%`), early regenerating
  arm buds (`2.9%`) and rarely photographed ventral oral mouths
  (`0.0%`) remain difficult on unseen frames and need further targeted
  collection.
- **No individual photo-reidentification, metric radius or clinical wasting
  diagnosis.** These pixel maps locate species, anatomical landmarks and
  benthic context; they do not match individual *Pycnopodia* across dives,
  measure arm radius in centimeters from uncalibrated single frames, or
  diagnose sea star wasting syndrome clinically from surface appearance alone.

Both metric size estimation and individual photo-reidentification can be built
directly on top of these pixel outputs. Feeding localized aboral central disc,
madreporite, ray-body and arm-tip masks into individual matching pipelines lets
photo-ID align sea stars around stable anatomical landmarks rather than
variable arm posture or rocky background clutter. Recovering real-world arm
radius and disc diameter in centimeters is primarily a matter of capture
geometry — pairing these pixel masks with laser scalers, stereo cameras with a
known baseline, calibrated ROV altimetry, or 360-degree underwater rigs that
observe metric scale references in the same reef scene.

## Changelog

- 2026-12-23: first published.
