---
date: 2026-12-20
author: weertman
category: Computer vision
summary: How we turn 360 video from any dive into a labelled 3D marine habitat map using adaptive full-sphere views, water-column masking, and COLMAP fused with Depth Anything 3.
tags: 3d mapping, photogrammetry, 360 cameras, gaussian splatting, habitat mapping
---

# From 360 video to 3D maps

We can build 3D habitat maps from 360 video recorded on any kind of dive that
is not a pelagic dive. Roaming dives, transect dives, and fun dives all work.
If you can bring a 360 camera underwater, we can turn that footage into a 3D
marine habitat map. We are big fans of the Insta360 X series cameras and have
been building for them, though this technology could be applied to any 360
vision system. 360 cameras are incredible tools for marine surveying because
they solve multiple problems at once. First, they see in every direction, so
you really don't have to worry too much about how you hold them. Second,
because they have an excellent accelerometer and digital gyroscope inside,
their stabilization for a gimbal-less camera is phenomenal. In addition to
providing video stability, those internal sensors let us always know which way
is down, which unlocks some nifty tricks. Our segmentation system (more on it
in a later blog post—it's our real secret sauce here at SeaOrb) paired with the
full 360 view gives our 3D habitat models superpowers for understanding marine
environments.

```{scene3d} assembly.png
:data: assembly.json
:splat: splat-tile.splatbin
:alt: An interactive 3D diagram in eight steps of an 18 minute 43 second stretch from a San Juan Islands dive over rock, sand, kelp, red algae and eelgrass. It shows the full 2,247-keyframe path with the six active camera views at 6:00, six consecutive 30-second windows solved separately with adaptive full-sphere views and joined along the path, dense photo-coloured points, habitat labels for what lives there and for the bottom, a live 90-second Gaussian splat tile, and ten frames along the continuous dive path voting on one seagrass point.
:name: fig-maps-assembly

An unbroken 18 min 43 s stretch from a dive in the San Juan Islands, Washington
(2,247 keyframes across 340 h of seafloor). Scroll with your mouse wheel to
zoom in or out on any step. Step 7 renders a live 90 s Gaussian splat tile, and
Step 8 shows ten frames along the dive path voting on one point. The static
print figure shows steps 2, 3, 5 and 6.
```

This is a technical post with concrete numbers, so bear with me. I've done my
best to share how a complex technical system works without it being too
confusing; if you want to know more, please reach out to SeaOrb directly.
Disclaimer at the start: the design space for computer vision systems is very
large—like many things in life, it is an effectively infinite space. That being
said, because it's so useful, clever computer scientists have over the years
built a library of tools, tips, and tricks shared as open-source code and
papers. Many thanks to these fantastic humans (and now machines)—thank you.
This is all to say there is no single correct algorithm for underwater 3D
mapping. The 3D modelling and scene segmentation pipeline described in this
blog post is our current working approach at the time of writing. I can say
with near 100% certainty that our pipeline will evolve from it. Even so,
software tends to grow and change from seeds, so future systems of ours will
likely stay very similar in structure. Take the exact settings and parameters
shared here with a grain of salt. What matters is that this combination works
reliably on real dives.

There are many good reasons for wanting 3D models for ecological surveys over
just straight raw 360 videos. To start, 360 video files are very large, and
once you add in our segmentation system the number of bytes grows dramatically,
so we do not use every frame in our 3D models. In fact, 3D models are a
fantastic way of compressing data into a much smaller and more interpretable
shape—more on that later. The compression starts at the very first step: we
actually only sample our videos at 2 Hz (one levelled keyframe every 0.5 s) for
our analysis. This is a practical trade-off between speed and map quality.
We've run a whole bunch of experiments, and you really don't get much more
information at faster frame rates; we are currently playing with adaptive
sampling approaches (faster than 2 Hz only helps if you are moving really
fast).

Next, because our segmentation system knows what the pixels mean, we don't even
have to keep the whole frame. On each sampled frame, we pick only the views
around the camera that see rigid habitat (you cannot 3D model the open water
column). We mask out divers and open water, then solve the camera path in
overlapping 30 s windows with COLMAP. We also chose a 30 s window for
computational efficiency based on experiments. Next, we join those windows into
continuous stretches using math. Then we use an open-source AI model called
Depth Anything 3 to predict dense surface points anchored to COLMAP's 3D
geometry. This lets us go from sparse photogrammetrically aligned points to
smooth depth fields—very cool. Finally, nearby 360 frames vote on habitat
labels and language descriptions for each 3D point ({numref}`fig-maps-assembly`).

Next, we use a clever "hack" to get approximate metric depths. 3D models do not
come with metric scale on their own—you need calibrating measurements from
objects in the scene. At this stage of the pipeline, we measure distances in
camera heights (`h`) instead of metres. Divers usually hold the camera 1.5 m to
2 m above the seafloor, but that isn't enough to calibrate because swim
altitude changes, so `h` does not convert directly to metres. Instead, we use a
calibrating measurement from an object that all divers have: their scuba mask!
We measure the width of the scuba mask frame across many different perspectives
throughout the whole dive ({numref}`fig-maps-mask-scale`). It seems to work very
well—I've compared our metric depths to survey transects and found that they
line up closely. I'd say we haven't 100% proven this is the final answer and we
still need more field testing, but it works in a pinch, can be applied to every
dive, and doesn't require you to place objects on the bottom. Very cool.

```{figure} mask-scale.webp
:alt: A four-panel diagram from the Condo Rocks dive showing how a diver's scuba mask provides metric scale for a 3D underwater map. Panel (a) shows a gravity-levelled 360-degree frame at 3:56 containing both the diver wearing a scuba mask and the kelp, red algae and sand seafloor mapped in the same frame. Panel (b) zooms in on the mask with endpoints across the 14.2 cm inner glass width and a ray-wedge schematic showing how an angular width of 7.35 degrees gives a physical camera-to-mask distance of 1.10 m. Panel (c) shows a top-down plan view of the reconstructed seafloor points and ten consecutive 2 Hz camera poses sweeping a 21.8-degree parallax arc across a 0.87 h baseline, with viewing rays converging onto the triangulated 3D mask point at a 1.9-degree median ray fit and a 1.20 h range on Frame 6. Panel (d) plots per-frame scale estimates in metres per h across the 4.5-second pass, where taking the median across perspectives locks the scale at 1.53 m per h (interquartile range 1.34 to 1.83 m per h) and converts the stretch's median swim altitude from 0.79 h to 1.20 m.
:name: fig-maps-mask-scale

How a diver's scuba mask anchors metric scale without putting scale bars on the
bottom, shown on the same Condo Rocks dive. **(a)** One gravity-levelled 360°
frame at 3:56 sees both the diver and the mapped seafloor at the same time.
**(b)** Measuring the angular span between the inner glass-lens corners
(W = 14.2 cm) gives the camera's physical distance to the mask in metres
(7.35° gives 1.10 m). **(c)** Across ten consecutive 2 Hz camera poses
(4.5 s, 0.87 h baseline, 21.8° parallax), viewing rays from COLMAP's trajectory
triangulate the mask in arbitrary `h`-units (1.20 h on Frame 6, matched to
1.60 m from the mask). **(d)** Taking the median ratio across all ten
perspectives cancels single-frame jitter and locks the pass scale at
1.53 m per h (IQR 1.34–1.83 m/h), converting the dive map directly into metres.
```

Finally, data sharing is easier with 3D models. Counterintuitively (I was
surprised when I learned this), a labelled 3D map uses far less storage space
than annotated video. Our demo video for this blog post is an 18-minute stretch
of diving at a site I call Condo Rocks (there are some condo-looking buildings
along the shoreline by it; it's a boat dive). The labelled 3D model only takes
about 220 MB, making it a compact way to store model outputs—the raw 360 video
itself is 17.2 GB.

We like to have fun—I freaking love diving, and we live in one of the best
places in the whole world for cold-water diving: the San Juan Archipelago of
Washington State. Most of our archive comes from fun roaming dive footage
around the San Juan Islands that I donated to SeaOrb Collaborative so we could
test our technology out. This video archive is mostly roaming dives. The
example we use in this blog post is from a spearfishing expedition
(unfortunately we failed to find any fish on it), and you can see me
double-fisting a 360 camera and a speargun in the images. We also film
transects and standard scientific dives. I've found that I can hold a dive
slate and my camera pole at the same time and still get pretty good models. The
future is now: you can count while the computer counts with you.

3D maps hold the promise of capturing information about marine ecosystem health
that traditional dive surveys simply could not. They open up many different
cool analyses. Off the cuff, they let us measure percent cover of kelp or
eelgrass blades per square metre, echinoderm counts, micro-habitat clusters,
algae that normally get ignored, vegetation volumes, and more—there are almost
certainly more uses for this technology than I can imagine. Just as important,
3D maps ground measurements that 360 video captures well but static 3D models
miss, because they let us map measurements from the camera feed onto the
spatial trajectory the diver swam. That includes fish and other transient
organisms—for example, fish counts along a transect while simultaneously
measuring the vegetation below and above you.

360 video, to me, is magic-level technology for marine surveying. Photogrammetry
has been around for a while now—it's really not new technology, GPUs have just
made it way more powerful. With an ordinary 2D camera, divers must aim
carefully and swim planned passes to cover the bottom. Burns and colleagues
built photogrammetric models over marked plots
{cite:p}`habitat-maps-from-360-video-burns-2015`. NOAA's protocol places scale
bars and swims about 1 m above the seafloor
{cite:p}`habitat-maps-from-360-video-torres-pulliza-2024`. A 360 camera lets us
build 3D maps even on casual swims, largely because we combine 360 vision with
360 segmentation so we use only the parts of the video that are useful for 3D
mapping. Even your newest diver's terrible trim (*cough*, we all know who we're
talking about) won't interfere with model making that much. That being said,
deliberate mapping swim routes, good buoyancy, and generally being a good diver
still help coverage. Finally, as stated previously, because a 360 camera sees
the diver and the marine habitat at the same time, we do not need scale bars on
the bottom. Fusing COLMAP with Depth Anything lets us ground metric scale on
known-size objects carried by the diver. We like to use the diver's goggles for
this, though there are likely more reasonable objects (e.g., a speed square)
one could carry.

AI really is changing the game, and not just for coding. Full disclosure:
SeaOrb is only possible because we use AI coding, and we will share our
thoughts and practices on AI coding in a later blog post. Back to 3D vision.

Newer neural systems estimate camera paths straight from images. Recent
underwater 360 pipelines also combine visual and inertial tracking
{cite:p}`habitat-maps-from-360-video-guo-2026`. Yang and colleagues tested two
neural SLAM systems, VGGT-SLAM and MASt3R-SLAM, on long underwater robot
surveys {cite:p}`habitat-maps-from-360-video-yang-2026`. Both systems kept
track for only part of each run. On our dives, we tested pose-free tracking
with Depth Anything 3 and [MapAnything](https://map-anything.github.io/). Pure
neural-network-based systems are not quite there yet for underwater vision
applications, so a fusion of old and new techniques is what works currently. If
I were a betting man, I would say pure AI methods will win in about *(checks
watch, winces)* 1–365 days, depending on how fast the singularity occurs (TBD
whether open source gets there that fast). Over bare sand, the open-source 3D
depth models drifted into smooth paths that did not follow the dive. We do not
use Depth Anything or MapAnything alone because of that drift. Our approach is
a **fusion of COLMAP and Depth Anything 3**. COLMAP solves rigid camera poses
from our adaptive full-sphere rig. Depth Anything 3 then predicts dense surface
depth anchored to COLMAP's 3D points.

(sec-maps-keyframes)=
## Keyframes, levelling and the adaptive virtual rig

We start from the 1920 × 960 equirectangular proxy video stitched with the
Insta360 SDK for every upload (see [our post on 360 action
cameras](../underwater-360-cameras/index.md)). One ffmpeg pass decodes two
keyframes per second of video.

```{view360} rig-views.webp
:erp: rig-scene.webp
:views: down=0,-89 ahead=0,-35 right=120,-35 left=-120,-35 upright=60,15 upback=180,15 upleft=-60,15 up=0,89
:skipped: upleft up
:start: upright
:fov: 96
:alt: Top, a levelled 360 frame at 6:00 from a San Juan Islands dive showing a sloping sand and eelgrass bank rising above the horizon on the right and behind, with a diver on the left, a 30-degree grid and all eight 96-degree view outlines: six solid gold outlines for active views (down, ahead, right, left, upright, upback) and two dashed grey outlines for skipped open-water views (upleft, up). Bottom, the interactive perspective view (or in print, all eight square views in two rows).
:name: fig-maps-rig

A levelled keyframe at 6:00 with all eight 96° rig views outlined on the top
360 frame (six active in gold, two skipped open-water views in dashed grey).
Drag the lower view or click any preset button to follow the teal viewport
across the full rig.
```

A 360 camera on a stick rolls and pitches as a diver swims. Sometimes it also
sits sideways on its mount. Sometimes I do things other than worry about my
camera while I swim... sometimes. We level every keyframe first using the
camera's gyroscope and accelerometer in a forward-backward complementary filter.
That is, we smooth the raw outputs from the sensor, just a little bit. At each
step, the filter rotates the upward vector with the gyroscope. During steady
motion, it pulls that vector gently toward gravity. Running the filter forward
and backward removes lag. Our gyroscope always gives us down, and our
segmentation models locate the substrate. Comparing gravity with the centre of
the substrate detections even gives us the seafloor slope angle.

We evaluate the levelled frame at each keyframe's exact timestamp. We also
carry the forward heading smoothly from step to step. Smooth heading prevents
sudden 180° flips when a sideways camera tilts near vertical. Rapid camera
motion makes it hard for visual matching to hold tracking across frames. Smooth
swimming therefore still helps a lot. If you want a good model, swim smoothly.
If you decide to do a barrel roll we might be able to use that data, but if you
use your camera like a lightsaber, probably not.

```{figure} sphere-cut.webp
:alt: Left, a 360-degree unit sphere with gravity pointing up, the equatorial horizon dashed, and eight 96-degree square view footprints projected onto the sphere: four lower views in solid teal (down, ahead, right, left) and four adaptive upper views in dashed amber (upright, upback, upleft, up). Right, the eight unwrapped 512 by 512 pixel pinhole perspective views arranged in an adaptive upper row and a core lower row, sharing one optical centre.
:name: fig-maps-sphere-cut

How one levelled 360° frame splits into eight upright 96° perspective views
sharing one optical centre. Lower views cover the seafloor; upper views turn on
dynamically whenever rigid habitat rises above the horizon.
```

COLMAP has supported 360 frames directly since version 4.1. We tested direct
360 solving on our dives. Like [COLMAP's own
changelog](https://colmap.github.io/changelog.html), we found that cutting each
360 frame into perspective views gave more reliable results. Hopefully COLMAP
does better in the future. We split each levelled sphere into an upright
eight-view full-sphere [rig](https://colmap.github.io/rigs.html)
({numref}`fig-maps-sphere-cut`). Each view is a 512 × 512 square with a 96°
field of view:

- one view pointed straight down (−90°)
- three lower-slanting views pointed 35° below the horizon: ahead, 120° right
  and 120° left
- three upper-slanting views pointed 15° above the horizon, staggered by 60°:
  60° right, 180° behind and 60° left
- one view pointed straight up (+90°)

Because all eight views share one optical centre, a single keyframe cannot
measure 3D depth on its own. We recover 3D depth from camera motion as the
diver moves and features match across keyframes. The chosen resolution here is
derived from our experiments on what's a good trade-off between computational
efficiency and performance. Higher resolution helps a bit, but computation
scales non-linearly with resolution. If we want to serve 3D models and
segmentation to everyone and not go bankrupt, some compromises must be made.

As I hinted at in earlier sections, we do not spend matching compute on all
eight perspectives in every frame. Our segmentation system is our secret sauce
for making 3D models from 360 footage. Over flat sand or eelgrass, the upper
views see mostly empty water. On each keyframe, semantic segmentation checks
which candidate views see rigid habitat. Rigid habitat includes rock, sand,
seagrass, low algae and invertebrates. It excludes open water, divers and
swaying surface bull kelp. Sometimes, however, you swim a wall, or under a
dock, or maybe you're inside a cave—our adaptive system lets us build 3D models
in all directions, adaptively. So that one clever "hack" lets us choose which
perspectives to process:

- **Lower views** activate when rigid habitat covers at least 6% of the view.
- **Upper-slanting views (+15°)** activate when rigid habitat above +3°
  elevation covers at least 4% of the view. They turn on automatically beside
  walls, slopes and boulders.
- **The straight-up view (+90°)** activates when rigid overhead habitat covers
  at least 6% of the view.
- **Low-feature fallback:** If fewer than two views qualify, lower views retry
  with a looser open-water cutoff so tracking does not drop out.

On the keyframe in {numref}`fig-maps-rig`, six views activate (`down`, `ahead`,
`right`, `left`, `upright` and `upback`). The two upper views turn on where a
sloping sand and eelgrass bank rises above the horizon. The remaining two upper
views (`upleft` and `up`) point into open water and stay skipped. All eight
footprints appear on the top panorama so you can drag around in context.

```{figure} masks.webp
:alt: Two copies of the active left view (-120 degrees yaw, -35 degrees pitch) at 6:00 over sloping sand, kelp and eelgrass. Left, pixel-sharp masks cover the diver, gear and bubbles in solid black with a dashed 16-pixel margin, hatched blue-grey covers open water from the water-column class with no horizon cutoff line, and a pale frame marks the 10-pixel border. Right, white rings mark the 733 kept SuperPoint keypoints on the seafloor and eelgrass right up to the water-column silhouette, and pink crosses mark the 291 removed keypoints.
:name: fig-maps-masks

(a) The left view at 6:00 with per-pixel masks: solid black marks diver, gear
and bubble pixels with a 16 px dashed margin, hatched blue-grey marks open
water from the water-column class (no fixed horizon line), and a pale frame
marks the 10 px border. (b) Of 1,024 SuperPoint keypoints, 733 pass the masks
and enter feature matching.
```

Before feature matching, we mask each active view using whole-field-of-view 360
semantic segmentation ({numref}`fig-maps-masks`). Our taxonomy includes an
explicit **water column** class alongside sea surface and sky. We therefore
mask open water directly at pixel resolution instead of using a fixed horizon
line. Eelgrass blades and rock crests silhouetted against blue water stay
unmasked. We drop keypoints in four zones:

- **open water:** water column, sea surface or sky probability of 0.45 or
  higher
- **divers, scooters, gear and bubbles:** diver probability of 0.16 or higher,
  plus a 16 px margin around the boundary
- **swaying surface bull kelp:** floating canopy blades and stipes that move in
  surge (keeping rigid rock, walls, urchins, seagrass and understory kelp)
- **a 10 px border** around each view

(sec-maps-windows)=
## Solving 30-second windows

So, another sort of arbitrary choice we've made (based on experiments around
computational efficiency) is to cut up dives into 30 s windows. The way the 3D
models work, it's cheaper to solve little sections and assemble them later than
to build full maps all at once. Really, if your models are good there isn't too
much of a trade-off here. On every active view, we detect up to 1,024
SuperPoint keypoints {cite:p}`habitat-maps-from-360-video-detone-2018`. We match
unmasked keypoints across views with LightGlue
{cite:p}`habitat-maps-from-360-video-lindenberger-2023`. We disable early
stopping and keypoint pruning so every pair uses the full network.

```{figure} pairs.webp
:alt: All eight candidate views at 6:00 arranged down the left: six active views (down, ahead, right, left, upright, upback) faded where per-pixel water-column and diver masks removed keypoints, and two dimmed skipped views (upleft, up) with empty dashed nodes and no edges. Lines connect active views to themselves up to five keyframes ahead (+0.5 s to +2.5 s) and to overlapping neighbours in the same and next keyframe, with line width scaled by COLMAP-verified match counts from 586 down to zero.
:name: fig-maps-pairs

The 49 dynamic view pairs started at 6:00 across six active views, with line
width scaled by COLMAP-verified matches. Skipped open-water views (`upleft` and
`up`) draw no edges, and `upback` drops out briefly for two keyframes before
reconnecting.
```

For computational efficiency, we do not match every keyframe against every
other keyframe. Instead, each keyframe builds a dynamic pair graph over only
its active views ({numref}`fig-maps-pairs`):

- Every active view matches itself across the next five keyframes (up to 2.5 s
  ahead) whenever that view remains active.
- Overlapping neighbours on the sphere match within the same keyframe and
  across the next keyframe whenever both views are active. That connects `down`
  to the lower views, lower views to neighbouring upper views, and `up` to the
  upper views.

Skipped open-water views draw no edges at all. Because matching stops 2.5 s
ahead, swimming back over an earlier rock does not link the two passes. Pairs
with at least 15 matches enter COLMAP's geometric check (RANSAC with a 4 px
limit). Failed pairs count as zero.

We split each dive into 30 s windows of 61 keyframes. A new window starts every
20 s, so neighbouring windows share 10 s (21 keyframes). Thirty seconds is a
happy balance between stability and speed. Bundle adjustment slows down quickly
as window length grows. Short windows solve fast in parallel and stop one
murky patch from spoiling the whole dive.

COLMAP's incremental mapper
{cite:p}`habitat-maps-from-360-video-schonberger-2016` builds each window one
keyframe at a time. Sometimes a difficult patch splits an incremental solve
into small pieces. When that happens, we fall back to **GLOMAP**
{cite:p}`habitat-maps-from-360-video-pan-2024`. Unlike incremental COLMAP,
GLOMAP is a global structure-from-motion solver. It estimates all camera poses
in the 30 s window jointly in one optimization, using our gravity vectors as a
prior. That global solve often rescues windows where sequential tracking
stalls. We switch to GLOMAP only if it registers more keyframes and passes
stricter tilt and point-density checks. COLMAP is widely favored for steady,
predictable results in hands-off pipelines. GLOMAP can occasionally produce
badly misaligned poses or fail when there isn't enough camera
baseline/separation between shots, or with symmetric geometry or noisy initial
matches.

We check every returned window model on its own before joining. Each solved
window arrives with an arbitrary origin, heading and scale. We rotate each
window so gravity points along `+z`. The internal sensors of the camera save
the day again. We then measure the median vertical gap from each keyframe to
the sparse points beneath it. Finally, we scale the window so that median
height equals `1 h` (one camera height). Because seafloor cover changes along a
dive, `1 h` varies slightly per window and gets rescaled during joining.

To make these numbers concrete, we walk through one example segment from our
San Juan Islands archive. It covers six consecutive 30 s windows (`6:00` to
`8:10`, 261 keyframes) inside the 18 min 43 s stretch in
{numref}`fig-maps-assembly`. Across those six windows, an average of 4.18 views
activated per keyframe. All four lower views stayed active throughout, while
upper views activated on 43 keyframes (16.5%) beside rising eelgrass banks. At
`6:00`, six active views started 49 dynamic pairs. Over flatter eelgrass at
`7:19`, only the four lower views activated and started 29 pairs. All six
windows solved all 61 keyframes in one incremental model without GLOMAP. Median
reprojection errors stayed between 1.36 px and 1.45 px, and median gravity
tilts stayed between 0.7° and 1.4°.

In production, the geometry pipeline averages roughly **1.5 to 2.5 minutes per
minute of dive video**. On the 19.6-minute San Juan Islands dive used here,
geometry took 33.7 minutes total (1.72 minutes per minute of video). That run
used a workstation GPU (**NVIDIA RTX A6000**) and multi-core CPU, while
optional Gaussian splat tiles train on a consumer GPU (**NVIDIA RTX 5070**).
In routine processing, multiple jobs usually run in parallel on shared
machines. So these times are for a single dive—in practice, a single machine
can process dives faster than these numbers via the magic of parallelized
computation. Also, these speeds are only semi-optimized; likely future
iterations (after we lock Gemini in a room and ask it kindly to optimize) will
be a fair bit faster. Wall-clock times therefore vary with machine load, and
several steps run much faster than the full pipeline:

| Pipeline step | Share of geometry runtime | Example 19.6 min dive |
| --- | --- | --- |
| Proxy video decode & gravity levelling (2 Hz) | ~2% | 0.6 min |
| Whole-frame 360 segmentation & keypoint extraction | ~5% | 1.2 min |
| Dynamic LightGlue feature matching | ~22% | 6.4 min |
| Parallel 30 s window solves (COLMAP / GLOMAP) & joining | ~42% | 12.3 min |
| COLMAP-anchored Depth Anything 3 dense depth | ~28% | 8.3 min |
| Export labelled point cloud (Parquet) | ~1% | 0.2 min |
| *Optional:* Gaussian splat training (for 3D viewer, RTX 5070) | *separate* | *~5–6 min per 90 s tile* |

````{details} Window settings, GLOMAP fallback and model quality checks
- **Parallelism and end window:** Up to 12 windows solve at once. The final
  window stops at the end of the dive and can be shorter than 30 s.
- **GLOMAP fallback:** We run GLOMAP with the gravity prior when the largest
  incremental model places fewer than 40 keyframes while pairs with at least 15
  verified matches link at least 30 keyframes in one component. We switch to
  GLOMAP only if it places at least 5 more keyframes, stays within 6° median
  gravity tilt, and keeps at least 25 points per keyframe.
- **Model quality checks:** A window model must keep at least 10 keyframes and
  at least 40 points seen in 3 or more views, with reprojection error at most
  2.5 px (median at most 2.2 px) and median gravity tilt at most 10° (8.5° at
  the join stage).
````

(sec-maps-join)=
## Joining windows into stretches

```{figure} join.png
:alt: A multi-panel diagram showing how window 24 joins window 23 of the San Juan Islands stretch. Panel (a) shows the existing stretch (teal) and incoming window 24 (amber) in separate gravity-levelled local frames with their shared 10-second (21-keyframe) overlap highlighted in purple. Panel (b) shows the gravity-fixed five-parameter fit turning the incoming window by minus 114 degrees and scaling it by 0.92 so its 21 shared keyframes align with 0.02 h RMS error (against a 0.28 h limit) and 2.1 degrees orientation difference. Panel (c) shows the cosine-blended continuous stretch with zero step at the seam (+40 new keyframes) alongside the smooth cosine weight curve from 0 to 1 across the overlap.
:name: fig-maps-join

Joining two overlapping 30 s windows from our example segment. (a) Both windows
are levelled with gravity up, but live in separate origins, headings and
scales. (b) Fitting scale, heading and 3D shift on their 21 shared keyframes
aligns them to 0.02 h RMS. (c) Cosine blending merges the overlap smoothly with
no step at the seam.
```

Neighbouring 30 s windows share 10 s (21 keyframes) of overlap
({numref}`fig-maps-join`). On those shared keyframes, the existing stretch and
the incoming window give two estimates of the same camera motion. Because both
models are already levelled to gravity, we hold tilt fixed and fit five
parameters. Those parameters are a scale `s`, a heading turn `ψ` around the
vertical axis, and a 3D shift `t`.

The least-squares fit has a simple closed form ({numref}`code-maps-fit`), a
gravity-fixed form of Umeyama's method
{cite:p}`habitat-maps-from-360-video-umeyama-1991`. To stop one or two noisy
boundary frames from breaking a stretch, we run a two-pass trimmed fit. The
first pass fits all shared keyframes and flags clear outliers (at most 25% of
the overlap). The second pass refits on the remaining clean inliers. Because
the fit cannot change roll or pitch, we check 3D orientation agreement
separately after turning by `ψ`.

```{code-block} python
:caption: Closed-form fit that joins an incoming window to a stretch. P and Q hold the shared keyframes' camera positions in the incoming model and in the stretch (N × 3, z up). A second pass refits after trimming noisy boundary outliers.
:name: code-maps-fit

def fit_scale_heading_shift(P, Q):
    """Q ~ s * P @ Rz(psi).T + t, in the least-squares sense."""
    p, q = P - P.mean(0), Q - Q.mean(0)
    a = np.sum(p[:, 0] * q[:, 0] + p[:, 1] * q[:, 1])
    b = np.sum(p[:, 0] * q[:, 1] - p[:, 1] * q[:, 0])
    psi = np.arctan2(b, a)
    c, sn = np.cos(psi), np.sin(psi)
    Rz = np.array([[c, -sn, 0.0], [sn, c, 0.0], [0.0, 0.0, 1.0]])
    s = np.sum((p @ Rz.T) * q) / np.sum(p * p)
    t = Q.mean(0) - s * Rz @ P.mean(0)
    rmse = np.sqrt(np.mean(np.sum((s * P @ Rz.T + t - Q) ** 2, axis=1)))
    return s, psi, t, rmse
```

An incoming window joins an existing stretch only when all four checks pass:

- At least 7 shared keyframes, with at least 6 clean inliers after trimming.
- Inlier RMS position error at most 9% of the shared path length, clamped
  between 0.28 h and 0.75 h.
- Scale factor `s` between 0.2 and 5.0.
- Median camera orientation difference at most 10° after rotating by `ψ`.

Across the 10 s overlap, we blend positions linearly and orientations with
spherical linear interpolation. A smooth cosine weight rises from 0 to 1 so the
seam has no step. A window that fails the checks starts a new stretch. If a
short gap of 15 s or less separates two stretches, we solve one centred
full-sphere bridging window across the gap. In our six-window walkthrough (Step
3 of {numref}`fig-maps-assembly`), all six windows joined cleanly. Overlap RMS
gaps stayed between 0.01 h and 0.02 h, with scale factors from ×0.83 to ×0.94.

(sec-maps-dense)=
## Dense depth

```{figure} depth.webp
:alt: Three square panels of the lower-slanting ahead view (-35 degrees) at 6:00 over eelgrass, red algae and sand beneath open blue water. Left, the camera view with a dashed white outline tracing the pixel-sharp water-column boundary. Centre, COLMAP-anchored Depth Anything 3 depth predicted everywhere, with a callout pointing to the dark false fog wall in open water above the seafloor. Right, the 60 percent of pixels kept as seafloor depth, with open water (22 percent) cleanly tinted pale blue-grey and low-confidence hazy edges (18 percent) removed while keeping the seafloor and foreground eelgrass blades intact.
:name: fig-maps-depth

(a) The ahead view (−35°) at 6:00 with the pixel-sharp water-column boundary
outlined. (b) Depth Anything 3 predicts detailed seafloor relief alongside a
false dark fog wall in open water. (c) Filtering removes the water-column fog
wall (22%) and hazy uncertain edges (18%) while keeping 60% of the view as
crisp seafloor depth.
```

COLMAP's sparse 3D points cover only matched keypoints. To build a dense
seafloor surface, we send overlapping 5-keyframe batches (whole seconds, stride
4) of active views to Depth Anything 3
{cite:p}`habitat-maps-from-360-video-lin-2025`. We supply our fixed camera
poses and focal length. Skipped open-water views stay out, while active upper
views capture walls and slopes above the horizon. Depth Anything 3 is a magical
model—check out [their GitHub
repository](https://github.com/ByteDance-Seed/Depth-Anything-3). I cannot wait
for Depth Anything 4.

Depth Anything 3 aligns its predictions to our camera positions, but neural
depth scale can still drift across batches. To lock every batch to COLMAP, we
project our triangulated 3D points into each active view. We drop occluded
points behind closer surfaces, then rescale the batch by the median ratio of
COLMAP depth to predicted depth. On our `6:00` to `6:04` example batch, 33,058
visible COLMAP projections anchored depth at scale ×0.99.

In open water, Depth Anything 3 still predicts a solid dark "fog wall" where
only water haze sits. Again, our segmentation system comes to the rescue. We
strip those false walls at pixel resolution with our **water column**
segmentation ({numref}`fig-maps-depth`). We also drop low-confidence distant
haze and background streaks behind sharp depth jumps. That
foreground-preserving edge filter keeps eelgrass blades and rock crests intact.
Kept pixels project along their rays into the stretch frame. We then average
overlapping points onto a 0.02 h voxel grid, keeping voxels seen by at least
two views.

(sec-maps-labels)=
## Habitat labels and language embeddings on the points

Finally, we will talk a bit about getting data out of these models. This will
be a future blog post (and technical arXiv paper), so this will be relatively
brief. Other underwater mapping systems also pair 3D geometry with automated
habitat classification. Sauder and colleagues label 3D clouds from neural poses
and depth {cite:p}`habitat-maps-from-360-video-sauder-2024`. Hopkinson and
colleagues and Remmers and colleagues fuse labels across multiple views
{cite:p}`habitat-maps-from-360-video-hopkinson-2020,habitat-maps-from-360-video-remmers-2025`.
So we are not unique here, but our particular approach is, we like to think,
more practical and scalable.

```{pointcard} point-card.webp
:data: point-card.json
:crops: point-erp.webp point-seg-liv.png point-seg-sub.png
:alt: An interactive single-frame 360 full-model inspector for keyframe 3:56 of the Condo Rocks dive showing sea colander kelp, sugar kelp, kelp stipes, foliose red algae, macroalgae, turf, sand, rock, boulder, open water, and the diver with distinct fine colours for dive mask, speargun, harness, hoses and bubbles. Left, an interactive 360 perspective view with a whole-scene fine-class segmentation overlay toggle, opacity slider, Living and Bottom layer switches, draggable orange crosshair, and whole-scene 360 descriptions. Right, live single-frame top-4 fine Living and Bottom probability bars, ecological attributes, mask signals, and dynamically retrieved per-pixel 1024-d language embeddings.
:name: fig-maps-pointcard

Single-frame 360 full-model outputs at `3:56` from the Condo Rocks dive, shown
with a fine-class colour map. Drag the orange crosshair (or click anywhere) to
watch fine probabilities, ecological attributes, and 1024-d point language
embeddings update live at every pixel, drag the scene to look around all 360°,
and slide the whole-scene segmentation opacity between **Living (fine)** and
**Bottom (fine)** (try jumping to **Dive mask** or **Speargun & diver** to see
how finely the model separates mask, gear, hoses, and bubbles).
```

In our pipeline, every 3D point and local habitat patch carries both **semantic
segmentation outputs** and **natural-language embeddings**. How we get those
labels is a whole paper. At every pixel of a 360 frame, our segmentation model
outputs two probability lists: one for what lives there and one for the bottom
substrate. It also estimates whether living cover veils the bottom and scores
epibiont growth load. Alongside those structured classes, a vision-language
model encodes local habitat patches into 1024-dimensional embedding vectors.
Those vectors let us search 3D maps with plain English queries and retrieve a
natural-language phrase for each patch.

Each pixel in {numref}`fig-maps-pointcard` exposes four fields live:

- **Living probabilities:** single-frame class probabilities for kelp, red
  algae, turf, divers, gear, or bare bottom at any pixel in the 360 scene.
- **Bottom probabilities:** single-frame probabilities for hard rock, boulder,
  sand, open water column, or sea surface at the same pixel.
- **Mask signals:** pixel-level open-water and diver probabilities that control
  what enters 3D reconstruction versus what gets masked out.
- **Language-embedding patch context:** a 1024-d semantic search vector and its
  closest natural-language phrase for the local habitat patch.

We've been experimenting with better ways of integrating multiple perspectives
of the same object. Currently, we use a weighted combination across views. A
diver swims past every rock and blade from several angles and distances. We
therefore combine labels across multiple perspectives instead of trusting a
single frame ({numref}`fig-maps-vote-curve`). For each 3D point, we first find
`r_min`, its distance to the nearest camera in the stretch. Whole-second 360
frames in that stretch vote if three rules hold: distance `r` is at most 4 h,
`r` is at most 1 h beyond `r_min`, and the projected pixel is not a diver. (We
do not yet test line-of-sight occlusion, so a foreground rock can still vote on
a point hidden behind it.)

```{figure} vote-curve.png
:alt: A three-panel diagram illustrating multi-perspective voting on a featured understory kelp point (r_min = 0.88 h, 11 whole-second voting frames from 3:51 to 4:01). Panel (a) plots the continuous dive trajectory above the seafloor with 11 camera markers and viewing rays converging on the kelp point, with ray weight proportional to vote weight. Panel (b) plots the exponential distance-decay curve w(r) = exp(-3(r - r_min)) with all 11 real frames and the excluded zone beyond r_min + 1 h shaded. Panel (c) shows the resulting weighted vote shares (78 percent understory kelp vs 25 percent living cutoff; 60 percent consolidated rock and 15 percent continuous bedrock vs 35 percent bottom cutoff).
:name: fig-maps-vote-curve

How multi-perspective voting labels an understory kelp point from the `3:56`
pass (`r_min = 0.88 h`). (a) Eleven whole-second frames along the continuous
dive path view the point from changing angles and distances. (b) Each frame's
top-four class probabilities are weighted by `exp(−3 (r − r_min))`, giving the
closest pass (`3:56`) nearly 16× the weight of the farthest pass (`3:51`). (c)
The weighted shares clear the living (25%) and bottom (35%) hierarchical
cutoffs.
```

Each voting frame takes its four highest class probabilities at the projected
pixel. It multiplies those probabilities by an exponential distance-decay
weight, `w(r) = exp(−3 (r − r_min))`. Close, sharp views therefore dominate
while farther oblique views fade smoothly toward zero beyond `r_min + 1 h`. We
sum weighted votes separately for living and bottom classes and normalise each
list to 1. We then step down our class hierarchy from coarse to fine. Whenever
no child branch clears the cutoff (0.25 for living, 0.35 for bottom), the label
stops at the coarser parent class.

Steps 5 and 6 of {numref}`fig-maps-assembly` show both label layers across the
full 18 min 43 s San Juan Islands stretch. The living layer maps brown kelp
(26%), teal eelgrass (9%), yellow red algae and other life (27%) and bare
bottom (36%). The bottom layer separates hard rock outcrops (29%) from broad
sand channels (70%). Both layers come from the same camera pixels. A kelp
point's bottom label reflects the substrate around it in the photo, not a
separate 3D rock surface beneath the blades. To be totally honest, I'm not sure
this current approach is the best—maybe we should just use the closest image.
TBD.

Finally, we can decouple labelling from 3D modelling. Knowing where the ground
and water column are is a much easier computer vision task than accurate life
identification. So we don't really need to re-run segmentation for 3D model
assembly, because our current model is fantastic. However, we will have future
models that are even better at understanding the life in the pixels. Because
voting reads only the stored points and poses, we can re-label an archive
whenever a better model arrives without re-solving geometry. From any 3D point,
our viewer can also open the nearest 360 photo in one click.

(sec-maps-splats)=
## Gaussian splats for the human viewer

```{splat3d} splats.webp
:splat: splat-tile.splatbin
:data: splat-tile.json
:alt: An interactive WebGL2 3D Gaussian splat viewer of the 90-second San Juan Islands tile (6:00 to 7:30, 100,000 importance-sorted Gaussians over kelp, red algae, eelgrass and sand) with viewpoint presets, drag-to-orbit, scroll-to-zoom, dive-path overlay and a Habitat labels colour toggle. In print or without WebGL2, shows two held-out validation views (6:53 ahead view and 7:00 down view) beside base-colour splat renders (26.2 dB and 28.7 dB).
:name: fig-maps-splats

Interactive 90 s Gaussian splat tile (`6:00` to `7:30`, 100,000
importance-sorted blobs) rendered live in WebGL2. Drag to orbit, scroll to
zoom, pick preset viewpoints, or toggle **Habitat labels** to inspect semantic
classes directly on the splats. (Static fallback shows held-out camera renders
at `6:53` and `7:00`.)
```

Humans absolutely love pretty pictures. They can also help with planning dives,
understanding what's going on, building trust in the data, and more. Point
clouds are compact and ideal for ecological measurements, but dots look sparse
up close. Gaussian splatting is for the human. Gaussian splats are a really
cool, now relatively mature technology—if you want to learn more about them,
take a look at [Hugging Face's visual
guide](https://huggingface.co/blog/gaussian-splatting), [the original INRIA
project page](https://repo-sam.inria.fr/fungraph/3d-gaussian-splatting/), and
[the gsplat documentation](https://docs.gsplat.studio/main/). For interactive
visual viewing, we also make 3D Gaussian splats
{cite:p}`habitat-maps-from-360-video-kerbl-2023`—clouds of small,
semi-transparent, oriented 3D colour blobs. We train them with gsplat
{cite:p}`habitat-maps-from-360-video-ye-2024` on our fixed camera poses. Recent
research has also explored omnidirectional Gaussian splatting directly from
underwater 360 video {cite:p}`habitat-maps-from-360-video-hu-2026`. Exploring
different splat approaches is on our to-do list.

Similar to how we cut up the dives for building the 3D models, we also split
long stretches into overlapping 90 s tiles so our computers don't explode and
we don't go bankrupt. Each tile starts from our COLMAP and dense depth points
and trains on two view sets from our adaptive rig. Active habitat views teach
rigid seafloor pixels colour and depth while ignoring divers and swaying
surface bull kelp. Empty upper open-water views apply an opacity penalty on
water-column pixels to carve floating haze blobs away to transparent.

We hold out every 16th active habitat view to test rendering quality. On the
90 s tile in {numref}`fig-maps-splats` (`6:00` to `7:30`), the full trained
model (422,858 blobs) reached **27.2 dB PSNR** with view-dependent colour. In
base colour alone—the fast mode our viewer renders—it reached **26.4 dB PSNR**.
Because blobs are stored sorted by visual importance, web viewers can load a
compact prefix first. {numref}`fig-maps-splats` renders the top 100,000 blobs
live in WebGL2 right in your browser.

(sec-maps-limits)=
## What does not work yet

This pipeline turns casual 360 dives into dense, labelled 3D habitat maps, but
underwater conditions still set clear limits:

- **No global coordinate frame:** Each stretch has its own origin, heading and
  camera-height scale `h`. Without underwater GPS or compass bearings, separate
  stretches or repeat site visits do not align automatically. We really,
  really—I MEAN REALLY—want to test acoustic tracking of divers alongside the
  360 cameras. This is obviously the future.
- **Murky water:** Low visibility removes matchable texture and shortens
  stretches. Below a couple of metres of visibility, the pipeline refuses to
  place frames rather than invent a false path. If you cannot see, you cannot
  see. Sorry, muck divers.
- **Moving kelp and bare sand:** Masking swaying surface bull kelp keeps surge
  from corrupting poses and splats. Dense swaying blades can still hide the
  rock beneath them, and flat bare sand still offers few distinct features. We
  can, however, hack bull kelp back into our models after the model is made
  using Depth Anything 3. More on that in a later blog post.
- **No loop closure:** Matching stops 2.5 s ahead. Swimming back over an
  earlier rock therefore does not tie the two passes together or remove slow
  drift. Acoustics or GPS grounding is the solution for this. We also account
  for this when aligning trajectories: when trajectories pass over each other,
  we can refine the alignment.
- **No underwater refraction model:** We use Insta360's dive-case stitching
  profile and treat perspective views as ideal pinhole cameras instead of
  modelling dome-port refraction directly. To be honest, this is why we LOVE
  Insta360 cameras—their SDK and camera build do so much heavy lifting.

Next, the biggest leap for 3D mapping is fusing these visual models with other
sensors. Those include dive-computer depth logs, GPS tracks from surface buoys,
and acoustic USBL positioning. Sensor fusion is the future!

## References

```{bibliography}
:filter: docname in docnames
```

## Changelog

- 2026-12-20: first published.
