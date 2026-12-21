---
date: 2026-12-20
author: weertman
category: Computer vision
summary: An interactive 360-degree explorer for SeaOrb's flagship ocean-mind 5 ViT-L model, predicting 127 living classes, 57 substrate classes, 43 ecological attributes and 21 continuous language-aligned semantic fields in a single pass.
tags: segmentation, 360 video, marine ecology, computer vision, salish sea, habitat mapping
---

# Pixel-level habitat, substrate and semantic maps from 360° underwater surveys

Most marine habitat models treat an underwater photograph as a flat label map:
pick one class per pixel from a small closed list and move on. On real 360°
temperate dives, that breaks down immediately. A single ray through a kelp
forest or rocky wall carries layered ecological facts at once: **what living
organism** occupies the point (a bull kelp blade, a red sea urchin, pink
crustose coralline algae, or empty water), **what substrate or structure** sits
underneath it (bedrock, rippled sand, wooden pier pilings, or open water),
**how certain** the model is through turbidity and motion blur, and **how a
biologist would describe** both the patch and its surrounding habitat.

This post demonstrates **ocean-mind 5 ViT-L**, SeaOrb's current flagship 66-head
live annotation model, directly in the browser across ten cleared CC BY 4.0
360° Salish Sea panoramas ({numref}`fig-segv5-explorer`). You can inspect the
full **2:1 equirectangular panorama** or toggle into **360° Camera** mode to
drag and look around each dive while the live segmentation, attribute and
semantic maps project through the same perspective lens.

Because this is an active research and annotation model rather than a
calibrated fisheries census instrument, read its outputs accordingly. Rare
small invertebrates can be missed at wide 360° distance, turbid water softens
fine taxonomic calls toward broader ancestor groups, and retrieved ecological
notes come from a fixed ecological phrase bank rather than free-form
generation. How we train this model family is outside the scope of this post.

## 1. Sixty-six aligned outputs from one 360° pass

Each gravity-leveled 360° frame is evaluated across the full sphere in a single
forward pass ({numref}`fig-segv5-hero`, {numref}`tbl-segv5-outputs`). Instead
of running separate networks for habitat maps, visual quality, attributes and
text search, all 66 heads produce aligned predictions over the same panoramic
frame:

- **Dual hierarchical taxonomies (127 living + 57 substrate classes):** Living
  cover and underlying substrate are predicted as separate probability
  distributions over SeaOrb's ecological classification trees. Calibrated
  tree decoding steps back to a safer ancestor (for example, *Brown Algae*
  instead of a specific kelp species) whenever fine-level certainty drops.
- **Calibrated per-pixel certainty:** Normalized entropy across both trees maps
  where clear foreground rock or kelp gives sharp calls versus where distant
  haze, glare or motion blur warrants human review.
- **43 structured point & whole-scene attribute heads:** Predicts ray surface
  (*seabed*, *structure*, *water surface*, *open water*), living organism kind,
  growth form, substrate material, substrate visibility (*exposed*, *partly
  visible*, *hidden by occupant*, *distant hazy*), epibiotic cover, and
  whole-scene viewpoint, clarity and habitat tags.
- **21 continuous language-aligned semantic fields:** Predicts dense continuous
  semantic vectors for local patch notes, surrounding habitat context,
  diagnostic cues and whole-scene overviews—supporting continuous semantic
  color maps, live region clustering, pixel-to-pixel similarity search and
  open-vocabulary ecological concept search across the entire 360° sphere.

```{figure} segv5-hero-six-views.webp
:alt: Six panels of the same 360-degree underwater panorama of a red sea urchin reef. Panel a shows the original equirectangular panorama; panel b overlays 127-class fine living cover across urchins, coralline algae and kelp; panel c labels 57-class underlying substrate across consolidated rock, cobble and open water; panel d maps calibrated living certainty; panel e projects continuous semantic descriptions to RGB; panel f maps predicted living organism kind.
:name: fig-segv5-hero

Six aligned views from a single ocean-mind 5 ViT-L pass on a 360° Salish Sea reef
panorama (*Red sea urchin reef*, CC BY 4.0, SeaOrb Collaborative). (a)
Gravity-leveled 360° panorama. (b) Fine living cover (127 taxonomic classes,
open water masked). (c) Underlying substrate and structure (57 classes). (d)
Living calibrated certainty (emerald = high, purple = uncertain). (e)
Continuous semantic color map projected from dense ecological description
embeddings. (f) Structured point attribute head (*living organism kind*).
```

:::{table} Output families produced in a single forward pass of ocean-mind 5 ViT-L on a 360° dive frame.
:name: tbl-segv5-outputs

| Output family | Granularity | What it covers |
| --- | --- | --- |
| Living cover taxonomy | 127 fine / 30 coarse classes | Kelp, understory brown/red/green algae, seagrass, fish, mobile & sessile invertebrates, attached biological cover and diver/gear |
| Underlying substrate | 57 fine / 25 coarse classes | Consolidated rock, boulders, cobble, sand, shell hash, artificial pilings/wrecks, open water column and sea surface |
| Calibrated certainty | Continuous per-pixel | Normalized entropy certainty for both living and substrate heads |
| Point & scene attributes | 43 structured heads | Ray surface, organism kind, growth form, substrate material & visibility, epibiotic cover, scene viewpoint, clarity and habitat tags |
| Semantic description fields | 21 continuous embedding heads | Per-ray ecological notes, surrounding context, diagnostic living/substrate cues and whole-scene overviews for clustering & search |
:::

## 2. Interactive 360° explorer

{numref}`fig-segv5-explorer` embeds ocean-mind 5 ViT-L's full 66-head outputs
across all ten cleared CC BY 4.0 Salish Sea dive scenes. Per-frame maps load on
demand directly from this site (no external scripts or APIs).

Things worth trying right away:

- Switch between **2:1 Panorama (ERP)** and **360° Camera** at the top left,
  then drag inside the 360° view (or click the corner minimap) to look straight
  up into the canopy on **Bull kelp cathedral** or along the reef wall on
  **Anemone canyon wall**.
- Toggle between **Living (fine)** and **Substrate (coarse)** on **Encrusted
  sunken wreck** or **Pier pilings & sea lettuce** to see living fouling
  separated cleanly from the underlying steel and wood structures.
- Open **Region clusters** on **Schooling bait ball** or **Red sea urchin
  reef** to run live spherical clustering directly in your browser, or switch
  to **Concept search** and pick *White plumose anemones*, *Red sea urchins on
  reef*, or *Seagrass over rippled sand*—and click any retrieved description in
  the right-hand card to highlight matching areas across the entire 360° dive.

```{densemap360} segv5-interactive-fallback.webp
:meta: explorer-meta.json
:frames: segv5-frame-00.webp segv5-frame-01.webp segv5-frame-02.webp segv5-frame-03.webp segv5-frame-04.webp segv5-frame-05.webp segv5-frame-06.webp segv5-frame-07.webp segv5-frame-08.webp segv5-frame-09.webp
:data: segv5-frame-00.json segv5-frame-01.json segv5-frame-02.json segv5-frame-03.json segv5-frame-04.json segv5-frame-05.json segv5-frame-06.json segv5-frame-07.json segv5-frame-08.json segv5-frame-09.json
:alt: Interactive 360-degree 66-head ecological segmentation and semantic explorer across ten CC BY 4.0 Salish Sea underwater panoramas. Readers without scripts or on print see the static Red sea urchin reef panorama beside its fine living-cover map.
:name: fig-segv5-explorer

Interactive ocean-mind 5 ViT-L explorer across ten cleared 360° Salish Sea
panoramas (CC BY 4.0, SeaOrb Collaborative). Select any dive along the top
strip, switch between 2:1 Panorama and 360° Camera views, inspect all 10 dense
layers, hover or click legend buttons to isolate classes, and click any point
or semantic description to highlight matching regions across the full sphere.
```

## 3. Separating living cover from underlying substrate

In temperate kelp forests and fouled structures, living organisms routinely
blanket hard substrates. Collapsing living and abiotic labels into a single
flat map forces a model to erase the seafloor whenever algae, anemones or
barnacles cover it.

Predicting both hierarchies jointly lets ocean-mind 5 ViT-L keep both answers
simultaneously ({numref}`fig-segv5-living-substrate`): on **Pier pilings & sea
lettuce**, bright green sea lettuce and encrusting cover separate cleanly from
the wooden pilings and sand below (Piling / Dock (34%), Substrate (23%), Water Column (15%)); on **Encrusted
sunken wreck**, plumose anemones and turf map onto the living head while the
sunken steel structure stays intact underneath (Hard / Consolidated Rock (30%), Water Column (26%), Human Structure (11%)); on
**Seagrass & rippled sand**, sparse seagrass blades stand out above the
continuous fine-sediment seafloor (Soft Fine Sediment (46%), Sea Surface (29%), Water Column (20%)); and on **Anemone
canyon wall**, coralline crust and anemones track the vertical rock walls
(Hard / Consolidated Rock (45%), Water Column (19%), Sea Surface (16%)).

```{figure} segv5-living-vs-substrate.webp
:alt: Four rows of three panels comparing original 360-degree panoramas, fine living-cover segmentation and coarse underlying substrate segmentation across Pier pilings and sea lettuce, Encrusted sunken wreck, Seagrass and rippled sand, and Anemone canyon wall.
:name: fig-segv5-living-substrate

Dual-layer separation across four contrasting Salish Sea habitats under
ocean-mind 5 ViT-L. Each row pairs the 360° panorama (left), 127-class fine living
cover (center, open water masked) and 25-class coarse underlying substrate &
structure (right). (a–c) Pier pilings & sea lettuce. (d–f) Encrusted sunken
wreck. (g–i) Seagrass & rippled sand. (j–l) Anemone canyon wall.
```

## 4. Continuous semantic fields on the sphere

Even a 184-class taxonomy cannot capture every ecological nuance—such as
sunlit canopy gaps, backlit fish silhouettes, drift blades or the transition
between shaded crevices and exposed boulders. Because ocean-mind 5 ViT-L predicts
dense language-aligned semantic embeddings at every ray, regions with similar
ecological descriptions lock to coherent hues and partition cleanly under
spherical clustering ({numref}`fig-segv5-semantic-fields`).

```{figure} segv5-semantic-fields-360.webp
:alt: Three rows of three panels showing original 360-degree panoramas, continuous semantic color maps and six-group spherical region clusters with discovered description keys for Bull kelp cathedral, Red sea urchin reef and Schooling bait ball.
:name: fig-segv5-semantic-fields

Continuous semantic color maps and six-group spherical region clusters across
three Salish Sea 360° dives. (a–c) Bull kelp cathedral. (d–f) Red sea urchin
reef. (g–i) Schooling bait ball. Keys below each row show the closest matching
reference ecological descriptions for each discovered cluster.
```

## 5. Ecological attributes and calibrated certainty

Alongside taxonomy and semantic vectors, the 43 structured point and scene
heads expose interpretable physical signals directly useful for QA and
ecological summaries ({numref}`fig-segv5-attributes`): **Ray surface**
separates overhead sunlit water surface, open water column and seabed on
**Sunlit kelp forest**; **Substrate material** distinguishes consolidated
bedrock, coarse rubble and water on **Sea cucumber & reef pinnacle**; and
**Substrate visibility** flags where the seafloor is clearly exposed versus
obscured by algae or distant turbidity on **Reef ridge & silver fish**.

```{figure} segv5-attributes-and-certainty.webp
:alt: Three rows of three panels pairing original 360-degree panoramas, structured ecological attribute maps (ray surface, substrate material and substrate visibility) and calibrated living certainty maps across Sunlit kelp forest, Sea cucumber and reef pinnacle, and Reef ridge and silver fish.
:name: fig-segv5-attributes

Structured ecological attributes and calibrated certainty from the same forward
pass. (a–c) Sunlit kelp forest with predicted ray surface and living certainty.
(d–f) Sea cucumber & reef pinnacle with predicted substrate material. (g–i)
Reef ridge & silver fish with predicted substrate visibility.
```

## Geographic scope

This system has only been trained to work around the San Juan Islands
archipelago. However, the way we train this model family enables rapid
adaptation—which means we can get the SeaOrb system working in your habitat
quickly, easily, and at low cost.

SeaOrb is a non-profit organization and we are habitat-agnostic: our goal is to
aggregate visual intelligence across many different collaborators and habitats.
If you want to work with SeaOrb, please contact us at
[seaorb.org](https://seaorb.org).

## Changelog

- 2026-12-20: first published.
