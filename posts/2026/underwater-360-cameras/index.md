---
date: 2026-12-11
author: weertman
category: Field methods
summary: Why SeaOrb films its survey dives with Insta360's 360 cameras, and how we rig them.
tags: 360 cameras, insta360, underwater video, computer vision
---

# 360 action cameras for underwater surveys

We film our survey dives with Insta360 X5 and X6 cameras in dive cases, on a
selfie stick with weights and a leash at the bottom, so the camera stays
upright when we let go. Camera, case and stick cost about US$550 with an X5 or US$830
with an X6 at Insta360's US store in December 2026, before the card and
weights.

(sec-why)=
## 1. Why a 360 camera

An ordinary camera only records what it's pointed at, so its footage is as
much a record of where the diver looked as of the habitat. A 360 camera
records the whole sphere. We choose the view afterwards, on a screen, and can
choose again years from now when someone asks a question nobody thought of on
the dive.

Seeing everything at once also makes new measurements possible. One moment of
video holds the canopy overhead and the bottom below, and we can measure what
share of the whole view each habitat takes up, all the way around the camera.
And because water swallows light and contrast with distance, it helps that a
360 camera can stay close to the bottom and still take in the whole scene.

People have used panoramic and 360 cameras underwater for more than a decade,
on reefs and soft bottoms, around marine energy devices and even on marine
predators
{cite:p}`underwater-360-cameras-gonzalez-rivero-2014,underwater-360-cameras-mallet-2021,underwater-360-cameras-hemery-2022,underwater-360-cameras-gallagher-2021`.
The Catlin Seaview Survey built its own camera for the job. Now a 360 action
camera in a dive case costs less than US$1,000.

(sec-how)=
## 2. How a 360 camera works

A 360 camera is two fisheye lenses back to back, each seeing a little more
than half the sphere ({numref}`fig-two-lenses`). Software joins the two images
where they overlap into one equirectangular frame, a flat map of the sphere
like a map of the world. In a dive case each lens looks out through its own
dome, which lets it keep its full view underwater.

```{figure} two-lenses.png
:alt: A drawing of the Insta360 X6 inside two translucent shells. The front lens's view, in green, covers more than a hemisphere. The back lens's view, in grey, covers the other side, and the two overlap in a ring around the camera's sides.
:name: fig-two-lenses

The X6's front lens (4) sees the green part of the sphere (1) and the back
lens the grey (2). The stitcher joins them where they overlap (3). Insta360
doesn't publish the lens angle, so we drew a typical 200°.
```

````{details} A deeper dive into how 360 cameras work

```{rubric} Two lenses and a stitch line
```

The stitcher finds matching detail in the ring where the two images overlap,
warps the images until they agree there, and blends them along a seam, the
stitch line. The camera saves the two fisheye images in Insta360's own .insv
format, and stitching turns them into an ordinary video file.

The lenses sit a few centimetres apart, so something close to the camera
shows up in slightly different places in the two images (parallax). The
stitcher can line up the close thing or the background behind it, but not
both, so close objects can tear or double at the seam. Point one lens straight
at whatever you're filming to keep it away from the seam.

```{rubric} The blind band
```

Roughly, each lens fills the half of the stitched sphere on its own side of a
plane through that lens. That leaves a band through the middle of the camera,
about as thick as the gap between the lenses, that neither half covers. Far
from the camera the band takes up almost none of the view, but something
thin lying inside it, like the stick, can drop out of the stitched picture,
and that's how Insta360's "invisible" selfie stick works ({numref}`fig-stick-slab`). The real
stitcher chooses exactly where to join the two images, so our drawing only
shows the idea.

```{rubric} Dome ports
```

A flat window is the wrong port for a fisheye. Trace a ray out from the lens
and it bends toward the window's axis as it passes into the water, so even a
ray leaving the lens almost sideways enters the water less than 49° off axis
(the angle whose sine is 1/1.333, water's refractive index). Behind a flat
port a lens sees at most about 97° of the water, however wide it sees in air
({numref}`fig-ports`a). A dome centred on the lens meets every ray square on,
so the rays pass straight through and the lens keeps its whole view
({numref}`fig-ports`b)
{cite:p}`underwater-360-cameras-menna-2017,underwater-360-cameras-she-2022`.
So a 360 dive case puts a dome over each lens.

```{figure} ports.png
:alt: Two diagrams side by side. Left, a lens behind a flat window. Rays fanning out from the lens up to 80 degrees bend toward the window's axis and enter the water at no more than 47.6 degrees. Right, a lens at the centre of a dome. Rays leave in every direction without bending.
:name: fig-ports

A flat port and a dome port, with rays traced out from the lens. (a) Behind a
flat window, a ray leaving the lens 80° off axis enters the water at only
47.6°, and no ray gets past 48.6°. (b) A dome centred on the lens lets every
ray through unbent. Water's refractive index taken as 1.333.
```

```{rubric} The 360 frame
```

The stitched sphere is stored as an equirectangular frame twice as wide as it
is tall, with longitude running across it and latitude up and down
({numref}`fig-erp`a). Every row spans the full 360°, so rows near the top and
bottom, which cover small circles on the sphere, get stretched sideways, and
each pole is smeared across the whole width. At 8K the frame is 7,680 by 3,840
pixels. Along the horizon that's about 21 pixels per degree, as many as a
1080p camera with a 90° view spreads across its picture. Those are pixels in
the stitched frame, though, and they don't tell you how much detail the lenses
resolve.
````

(sec-cameras)=
## 3. The Insta360 X5 and X6

SeaOrb's footage comes from both cameras ({numref}`tbl-cameras`). Both go to
60 m in Insta360's
[dive cases](https://onlinemanual.insta360.com/x6/en-us/operating-tutorials/accessories/dive-case-qa),
and the company's selfie stick vanishes from their footage
({ref}`section 4 <sec-rig>` says how). The X6 has bigger sensors, which should
help in dim green water, and in Insta360's tests its battery lasts about 50%
longer at 8K. It also has 47 GB of
[built-in storage](https://onlinemanual.insta360.com/x6/en-us/specs/hardware)
free for footage, about 35 minutes at the top bitrate, so a forgotten card
doesn't cost you the whole dive. But the X5 costs US$190 less, and its dive
case half as much.

:::{table} The two cameras, from Insta360's specifications and US store, read 10 and 11 December 2026. Battery times are Insta360's lab figures at 25 °C.
:name: tbl-cameras

| | Insta360 X5 | Insta360 X6 |
| --- | --- | --- |
| Released | April 2025 | August 2026 |
| Sensor type (two per camera) | 1/1.28-inch | 1/1.1-inch |
| Top 360 video | 8K at 30 fps | 8K at 50 fps |
| Storage | microSD | 64 GB built in (47 GB free), plus microSD |
| Battery at 8K, 30 fps | about 93 min | about 140 min |
| Battery at 5.7K or 6K, 30 fps | about 135 min | about 170 min |
| Dive case | Invisible Dive Case, 60 m | Invisible Dive Case Pro, 60 m |
| Price | US$439.99 | US$629.99 |
:::

The other reason we use Insta360 is software. Our server stitches every upload
with the
[Insta360 Media SDK](https://github.com/Insta360Develop/Desktop-MediaSDK-Cpp),
a C++ library that developers can
[apply for](https://www.insta360.com/sdk/apply). It needs a GPU, runs on
Windows and Ubuntu, and has four stitching modes, of which we use optical
flow, one step below AI stitching. Insta360 has kept it up to date since 2020,
from the ONE X to the X6, and we're grateful, because without it we'd be
stitching every dive by hand in their app.

(sec-rig)=
## 4. The rig

The rig we recommend is an X6 in its
[Invisible Dive Case Pro](https://store.insta360.com/product/x6-invisible-dive-case-pro)
on Insta360's
[114 cm Invisible Selfie Stick](https://store.insta360.com/product/selfie_stick),
with two of NICEYRIG's 100 g
[gimbal counterweights](https://www.amazon.com/dp/B088YR961B) at the bottom
({numref}`fig-rig`). They're stainless steel and sold in pairs, and each has a
1/4-inch screw on one end and a threaded hole in the other, so you can screw
them into the stick and into each other. In line with them goes a 1/4-inch
[D-ring screw](https://www.amazon.com/dp/B07Z89N2N8) for the leash's bolt snap. With the weights on, the
rig is negatively buoyant, but because the weights sit at the bottom, the
air-filled case tips up and the camera stays on top. In his
[review of the X5 dive bundle](https://divemagazine.com/underwater-photography/camera-gear/insta360-x5-action-camera-dive-bundle-review)
for DIVE Magazine, Mark Russell found the X5's Dive Case Pro much more buoyant
than the standard case, and says it ships with a weighted rod that cancels
most of that lift.

```{figure} rig.png
:alt: Two renderings of the rig. Above, a close view of the X6 in its dive case on top of the stick, a break in the stick, then the grip, two weights and a D-ring at the bottom, with eight numbered callouts. Below, the whole rig to scale with dimension lines.
:name: fig-rig

The rig we recommend. (a) The domes (1), one of four latches (2), the thumb screw (3), the
stick's 1/4-inch stud (4), the telescoping stick (5), the grip (6), the
inline weights (7) and the D-ring screw for the leash (8). (b) The whole rig
at one scale. Camera, case, stick and weights follow their makers' published
sizes, and the D-ring and the rings inside the domes are approximate.
```

We hold it all together with blue Loctite, which still comes apart with hand
tools, unlike the stronger red. Keep it to metal threads. Henkel's
[data sheet](https://datasheets.tdx.henkel.com/LOCTITE-243-SG-en_GL.pdf) for
blue Loctite 243 warns that it can crack plastics, and the dive case is
plastic.

Screw the case down tight and keep it in a straight line with the stick, as
Insta360's
[dive case notes](https://onlinemanual.insta360.com/x6/en-us/operating-tutorials/accessories/dive-case-qa)
also say, or the stick slides out of its hiding place and into every frame
({numref}`fig-stick-slab`).

```{figure} stick-slab.png
:alt: Two side views of the camera in its case and the top of the stick. Above, the stick runs down inside a shaded band between the front lens's half of the sphere and the back lens's half. Below, the case is tilted 3 degrees, and the stick crosses out of the band.
:name: fig-stick-slab

(a) The stick sits in the thin band between the two lenses' halves of the
sphere, which neither half covers. (b) The same rig with the case tilted 3°,
drawn with our guess at the band's thickness. Most of the stick leaves the
band and can show up in the footage.
```

When I need both hands, I let go of the rig. It hangs from its leash,
clipped to the D-ring screw below the weights, camera tipped up above my
shoulder and still recording ({numref}`fig-stowed`). To film something, I take
it back and hold it out in front of me ({numref}`fig-deployed`).

```{figure} rig-stowed.webp
:alt: A diver lies in an eelgrass bed beside a white crate and a yellow line. The 360 camera on its stick stands upright above the diver's shoulder.
:name: fig-stowed

Stowed while I work. The leash runs from the bottom of the stick to a D-ring
on my BCD, and the air in the case tips the camera up. Photo: Mitchel
McCloskey, at Eagle Cove on San Juan Island, Washington.
```

```{figure} rig-deployed.webp
:alt: A diver in a drysuit holds the 360 camera rig out at arm's length in a kelp forest. A second diver's yellow fins are in the background.
:name: fig-deployed

Filming, with the rig held out at arm's length in front of me. Photo:
Mitchel McCloskey, at Eagle Cove.
```

Camera, case and stick come to about US$550 for an X5 rig and US$830 for an
X6 rig at Insta360's US store ({numref}`tbl-parts`). Most were sale prices
when we checked, so look again before you buy. The X6 Invisible Dive Bundle
(US$930) adds a floating hand grip. The X6 case was out of stock on its own
at Insta360's store when we looked, but Insta360 had it on Amazon. The fold
below the table has the other stores' prices, and how the prices have moved
since the X5 came out.

:::{table} Parts and prices at the Insta360 US store and, for the weights, Amazon, read 10 and 11 December 2026, in US dollars.
:name: tbl-parts

| Part | Price | Notes |
| --- | ---: | --- |
| [Insta360 X6](https://store.insta360.com/product/x6) | 629.99 | list price 699.99 |
| X6 Invisible Dive Bundle | 929.99 | the X6, Dive Case Pro and 114 cm stick, plus a floating hand grip |
| [X6 Invisible Dive Case Pro](https://store.insta360.com/product/x6-invisible-dive-case-pro) | 179.99 | out of stock, US$160.99 on Amazon |
| [Insta360 X5](https://store.insta360.com/product/x5) | 439.99 | list price 549.99 |
| X5 Invisible Dive Bundle | 700.00 | |
| X5 Invisible Dive Case | 88.99 | 60 m, list price 99.99 |
| [114 cm Invisible Selfie Stick](https://store.insta360.com/product/selfie_stick) | 21.99 | aluminium, 138 g |
| microSD card, UHS-I V30 | | {ref}`section 5 <sec-dive>` |
| [NICEYRIG counterweights, 2 × 100 g](https://www.amazon.com/dp/B088YR961B) | 17.79 | stainless steel, they stack, from Amazon |
| [1/4-inch D-ring screws, 2](https://www.amazon.com/dp/B07Z89N2N8) | 7.99 | for the leash, from Amazon |
| Blue Loctite | | metal threads only |
:::

````{details} Prices at other stores, and how they've moved
```{rubric} What they cost now
```

We looked up the camera, cases and stick at Insta360's store, Amazon, the big
US camera stores and two dive shops ({numref}`tbl-prices-now`). We left out
bundles, used and open-box offers, and anyone selling through a store's
marketplace. B&H and Adorama turn away automated page reads, so for them we
took the newest copy in the [Wayback Machine](https://web.archive.org/).
Best Buy, Target and REI sell the X5 and the stick too, but the newest prices
we could read there were from the spring, so they're only in the chart.

:::{table} The camera, cases and stick at US stores, in US dollars, from each store's page on 11 December 2026 or, where noted, the newest Wayback Machine copy.
:name: tbl-prices-now

| Part | Store | Price | List price | Notes |
| --- | --- | ---: | ---: | --- |
| Insta360 X5 | [Insta360](https://store.insta360.com/product/x5) | 439.99 | 549.99 | |
| | [Amazon](https://www.amazon.com/dp/B0DZCBYCNY) | 439.99 | 549.99 | Insta360's own listing |
| | [B&H](https://www.bhphotovideo.com/c/product/1887887-REG/insta360_cinsaaha_x501_x5_360_camera.html) | 439.99 | 549.99 | copy of 3 December |
| | [Adorama](https://www.adorama.com/insta360-x5-8k-360-action-camera/p/insta360x501) | 439.99 | 549.99 | copy of 8 December |
| | [Backscatter](https://www.backscatter.com/Insta360-X5-360-Action-Camera-Standard-Bundle) | 549.99 | | |
| Insta360 X6 | [Insta360](https://store.insta360.com/product/x6) | 629.99 | 699.99 | |
| | [Amazon](https://www.amazon.com/dp/B0H5CR9LZF) | 629.99 | 699.99 | Insta360's own listing |
| | [Adorama](https://www.adorama.com/insta360-x6-8k-action-camera-standard-bundle/p/insta360x6sb) | 629.99 | 699.99 | copy of 8 December |
| | [Bluewater Photo](https://www.bluewaterphotostore.com/insta360-x6-360-8k-camera-standard-bundle/) | 629.99 | 699.99 | |
| | [Backscatter](https://www.backscatter.com/Insta360-X6-360-Action-Camera-Standard-Bundle) | 699.99 | | out of stock |
| X5 Invisible Dive Case | [Insta360](https://store.insta360.com/product/x5-invisible-dive-case) | 88.99 | 99.99 | |
| | [Backscatter](https://www.backscatter.com/Insta360-X5-Invisible-Dive-Case-Underwater-Housing) | 99.99 | | |
| | [Bluewater Photo](https://www.bluewaterphotostore.com/insta360-dive-case-for-x5/) | 99.99 | | |
| | [Amazon](https://www.amazon.com/dp/B0FCG7184J) | 99.99 | | from EVO Gimbals, as Insta360's own listing had no offer |
| X5 Invisible Dive Case Pro | [Insta360](https://store.insta360.com/product/x5-invisible-dive-case-pro) | 106.99 | 119.99 | |
| | [Backscatter](https://www.backscatter.com/Insta360-X5-Dive-Pro-Case-Underwater-Housing) | 119.99 | | |
| | [Bluewater Photo](https://www.bluewaterphotostore.com/insta360-x5-invisible-dive-case-pro/) | 119.99 | | |
| | Amazon | | | unavailable |
| X6 Invisible Dive Case Pro | [Insta360](https://store.insta360.com/product/x6-invisible-dive-case-pro) | 179.99 | | out of stock |
| | [Amazon](https://www.amazon.com/dp/B0H7XCQ1NH) | 160.99 | 179.99 | Insta360's own listing |
| | [Bluewater Photo](https://www.bluewaterphotostore.com/insta360-x6-invisible-dive-case-pro/) | 176.99 | 179.99 | |
| | [Backscatter](https://www.backscatter.com/Insta360-X6-Invisible-Dive-Case-Pro-Underwater-Housing) | 179.99 | | out of stock |
| 114 cm Invisible Selfie Stick | [Insta360](https://store.insta360.com/product/selfie_stick) | 21.99 | 24.99 | |
| | [Amazon](https://www.amazon.com/dp/B0H7XPH5P6) | 21.99 | 24.99 | Insta360's own listing, 22.99 on its older one |
| | [Adorama](https://www.adorama.com/insta360-invisible-selfie-stick-action-camera-handgrip/p/instcinsaavf) | 24.99 | | copy of 18 November |
| | [Backscatter](https://www.backscatter.com/Insta360-114cm-Invisible-Selfie-Stick) | 24.99 | | |
:::

```{rubric} How they've moved
```

Insta360 sets the price, and the camera stores follow it. Where we had a
reading from Insta360's store in the week before, 105 of the 135 prices we
found elsewhere matched it to the cent ({numref}`fig-prices`). Most of the
rest were read just as a sale started or ended, or came from the dive shops,
which kept to list price apart from Bluewater Photo's X6 and X6 case. The
stick is the odd one out. Insta360 often has it at US$21.99, but the other
stores mostly keep it at US$24.99.

The X5 has spent about a quarter of its life on sale at Insta360's store, in
at least eight sales of one to seven weeks, at US$519.99 down to US$434.99 in
late June 2026. The X6 has had one sale that we saw since it came out in
August, the one running now. So unless you're in a hurry, wait for a sale.

```{chart} prices.png
:data: prices.csv
:columns: series=label group=camera source=store value=price_usd reference=list_price_usd
:line: Insta360
:line-label: Insta360's store
:points-label: other US stores
:prefix: $
:from: 2025-04-01
:to: 2026-12-31
:gap: 35
:name: fig-prices
:alt: A chart of price against time from April 2025 to December 2026, on one dollar scale, with a line for each of the X5, the X6, three dive cases and the stick. The cameras sit between about US$430 and US$700, the cases between US$89 and US$180 and the stick near US$24. Insta360's price steps down during sales and back up after, and the other stores' prices mostly sit on the same values.

Prices of the camera, cases and stick at US stores since the X5 came out, on
one dollar scale. The lines are Insta360's store, read about once a week from
Wayback Machine copies, and dotted where no copy shows a price for more than
five weeks. The dots are Amazon, B&H, Adorama, Best Buy, Target, REI,
Backscatter and Bluewater Photo. Amazon has few because its archived pages
often hide the price. Green is the X5 and its cases, orange the X6 and its
case, and blue the stick, which fits both. The prices, each with its store
and date, are in {download}`prices.csv`.
```
````

(sec-dive)=
## 5. Batteries, cards and the dive case

```{rubric} Batteries
```

Don't count on Insta360's
[lab figures](https://onlinemanual.insta360.com/x6/en-us/operating-tutorials/duration/battery-duration)
({numref}`tbl-cameras`) underwater. In Mark Russell's
[review](https://divemagazine.com/underwater-photography/camera-gear/insta360-x5-action-camera-dive-bundle-review),
an X5 at 5.7K easily lasted a 70-minute dive, but at 8K its battery was nearly
flat after an hour. Insta360's lab got the same 140 minutes from an X6 at 8K
and 30 fps at −20 °C as at 25 °C. We haven't checked that underwater.
We film at 8K and 24 fps in PureVideo, Insta360's low-light mode, and most of
our dives record 30 to 50 minutes of video. One X6 charge lasts me two full
dives, so I don't change batteries on site. Spares swap in between dives if
you need them, and
[Insta360 quotes](https://onlinemanual.insta360.com/x6/en-us/specs/hardware)
20 to 25 minutes to charge a battery to 80% in the camera on a 30 W USB-C
charger.

```{rubric} Cards
```

Insta360 asks for a microSD card rated UHS-I and V30 or faster, formatted
exFAT, and
[warns](https://onlinemanual.insta360.com/x6/en-us/specs/compatibility/sdcard)
that UHS-II and UHS-III cards can stop a recording. At 180 Mbps, the highest
[bitrate](https://onlinemanual.insta360.com/x6/en-us/specs/shooting-specs)
either camera uses for ordinary 360 video, a camera writes about 81 GB an
hour. A 256 GB card holds about 3.2 hours, more than a full X6 battery lasts at
8K, and a 512 GB card about 6.3 hours, enough for a spare battery too
({numref}`fig-cards`). We use both sizes, and I prefer 256 GB: we copy
everything off and back it up after each dive day, so a card only has to hold
one day's dives. Then format the card in the camera before the next.

```{figure} cards-battery.png
:alt: A bar chart. At 180 Mbps the X6's 47 GB of built-in storage holds 35 minutes of video, a 256 GB card 3.2 hours and a 512 GB card 6.3 hours. Dashed lines mark Insta360's lab time for one X6 battery at 8K and 30 fps, about 2.3 hours, and twice that for a spare, about 4.7 hours.
:name: fig-cards

The bars assume a steady 180 Mbps. The first dashed line is Insta360's lab
time for one X6 battery at 8K and 30 fps, the second twice that, for a spare.
A dive may well fall short of both.
```

```{rubric} Looking after the dive case
```

**Don't scratch the domes.** A scratch sits in front of a lens in every frame
you'll ever shoot with that case. Keep the lens cap on whenever the case is
out of the water, never rest it on a dome, and rinse off sand before you wipe
anything. Keep sand, hair and lint off the seal, and open the case only when
it's dry and never where sand or dust is blowing around.

After salt water,
[Insta360 says](https://onlinemanual.insta360.com/x6/en-us/operating-tutorials/accessories/dive-case-qa)
to soak the empty case, closed, in fresh water for 5 to 10 minutes, rinse it
gently and wipe it dry without a hairdryer. Keep sunscreen off it too. Moisture
sealed in with the camera condenses on the cold domes as fog, so use the
anti-fog inserts, dried first, and replace each one after four uses. The X6
case also needs underwater lenses on the camera, best swapped indoors where
it's dry.

(sec-vision)=
## 6. Computer vision for 360 footage

Most computer vision models learned from ordinary photos, where straight
lines stay straight and an urchin looks much the same anywhere in the frame.
The flat 360 frame breaks both ({numref}`fig-erp`). The transect tape curves
and the quadrat bends, and the farther below the horizon an urchin sits, the
more it's stretched. The seafloor under the camera, often what a survey cares
about most, is smeared along the bottom edge, where the stretching is worst.

```{view360} erp-distortion.png
:erp: erp-scene.webp
:views: b=-60,-8 c=0,-43.6
:start: c
:alt: Above, a wide equirectangular image of a seafloor scene with a 30-degree grid. The straight tape and the square quadrat appear curved and stretched toward the bottom edge. Below, two ordinary 90-degree views made from it, one toward the horizon showing kelp stipes and rocks, one looking down at the square quadrat.
:name: fig-erp

A made-up seafloor scene. (a) The 360 frame from 1 m above the bottom, with
a 30° grid. The 1 m quadrat bends, the tape curves and identical 10 cm urchins
stretch toward the bottom edge. (b) Toward the horizon and (c) down at the
quadrat, ordinary views rendered from the same frame look normal again.
```

Researchers have built networks that work on the sphere itself
{cite:p}`underwater-360-cameras-cohen-2018`, filters that bend to follow the
distortion
{cite:p}`underwater-360-cameras-su-2017,underwater-360-cameras-coors-2018`,
and ways to render the sphere as many small flat views that ordinary models can read
{cite:p}`underwater-360-cameras-eder-2020`. But as far as we know, none of
them was made for underwater footage.

We started SeaOrb to build computer vision made for 360 footage of marine
habitats. Because we build the whole system ourselves, we can hill-climb on
benchmarks, trying changes to a model's architecture and keeping one only when
the score goes up and the model runs no slower. We tune the machines that run
the models too, so a dive's footage is processed quickly.

Video is great, and a 3D model of a site is even better, but to get useful
numbers out of either we need to know which pixels are kelp, urchin, sand or
rock. Labelling them by hand is slow, tedious work, so we make the computer
do it. How we train those models is for a technical report we'll publish
later.

## References

```{bibliography}
:filter: docname in docnames
```

## Changelog

- 2026-12-11: first published.
