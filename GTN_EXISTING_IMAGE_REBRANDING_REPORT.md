# GTN Existing Image Rebranding Report

Date: 2026-12-11  
Scope: `shippinga` GTN public site  
Status: Implementation complete; human visual QA still recommended

## 1. Summary

- Restored the original AI-generated Velcotiy imagery from `3d-motion-logistics-website-main/public/media`.
- Edited branding inside those existing images instead of replacing the photographs.
- Kept the existing application image filenames and `public/src/config/media.ts` unchanged, so no layout, copy, routing or functionality changes were required.
- Rebuilt `public/dist` after updating the source assets.
- No Git history was available because `shippinga` is not a Git repository.

The previous GTN assets were confirmed to be resized/cropped replacements derived from `shippingy/src/assets/images/*.jpg`, not the original Velcotiy set. The restored files now use the original compositions again.

## 2. Backups

Created before asset replacement:

- Full workspace backup: `backups/shippinga-pre-image-restore-20261211T165546Z.tar.gz`
- Previous GTN media: `backups/gtn-media-before-restore/`
- Original Velcotiy media: `backups/original-velcotiy-media/`
- Rebranding manifest and hashes: `backups/gtn-rebrand-manifest.json`

The original media remain untouched in:

- `3d-motion-logistics-website-main/public/media/`

Edited full-resolution source copies were kept in:

- `3d-motion-logistics-website-main/public/media/rebranded-sources/`

## 3. Editing Method

1. Located the original image for each GTN asset from the original Velcotiy media set.
2. Used Tesseract OCR at native, 2x and targeted crop scales to locate visible `VELCOTIY` / `VELOCITY` lettering.
3. For small/medium lettering, masked the old lettering and used targeted OpenCV inpainting, then composited a new GTN wordmark over the same area.
4. For large vehicle/container panels, repainted only the old-logo area using a surface colour sampled from the surrounding pixels, then applied the GTN wordmark. This prevents old lettering showing through while preserving the rest of the image.
5. Applied `GTN` in Manrope ExtraBold, with `GLOBAL TRANSPORT NETWORK` on larger panels. Text colour follows the original surface: Warm White on dark surfaces, Abyss Navy on light surfaces. No stretching was applied.
6. Generated 768px derivatives by clean downscale only.
7. Preserved all pixels outside the edited branding regions.

No new photographs were generated. No faces, vehicle models, camera angles, environments or compositions were intentionally changed.

## 4. Images Inspected and Old Branding Found

Coordinates below are `x,y,w,h` in the original source image.

| Source image | Dimensions | Branding boxes | Coordinates |
|---|---:|---:|---|
| `hero/velcotiy-hero-desktop.webp` | 1672x941 | 5 | 1210,466,45,14; 667,547,37,8; 1488,447,42,17; 1033,626,34,10; 901,542,28,8 |
| `hero/velcotiy-hero-mobile.webp` | 941x1672 | 4 | 106,1102,47,11; 603,1030,45,12; 392,1235,42,9; 310,1103,32,10 |
| `hero/velcotiy-sorting-desktop.webp` | 1672x941 | 2 | 863,375,48,10; 1296,403,26,8 |
| `hero/velcotiy-loading-desktop.webp` | 1672x941 | 7 | 424,471,60,13; 391,541,47,9; 506,568,46,11; 1098,671,53,14; 1278,663,41,11; 1589,368,66,31; 726,512,30,11 |
| `hero/velcotiy-loading-mobile.webp` | 941x1672 | 4 | 165,915,61,11; 95,989,46,9; 100,1080,46,13; 555,977,28,8 |
| `hero/velcotiy-departure-desktop.webp` | 1672x941 | 3 | 1628,462,40,14; 592,585,66,20; 1315,549,30,9 |
| `hero/velcotiy-departure-mobile.webp` | 941x1672 | 1 | 202,1040,54,28 |
| `hero/velcotiy-toronto-desktop.webp` | 1672x941 | 1 | 886,535,71,25 |
| `hero/velcotiy-toronto-mobile.webp` | 941x1672 | 1 | 399,1040,53,45 |
| `film/velcotiy-logistics-poster-branded.webp` | 1915x821 | 5 | 1172,290,76,30; 1468,290,76,30; 1582,295,92,30; 1729,289,70,20; 1858,295,57,26 |
| `operations/operations-center-branded.webp` | 1774x887 | 2 | 314,560,84,34; 599,572,46,20 |
| `ev/ev-delivery-branded.webp` | 1672x941 | 1 | 839,447,432,118 |
| `fleet/fleet-lineup-branded.webp` | 1672x941 | 7 | 84,490,86,32; 375,467,76,26; 614,430,68,41; 798,390,82,45; 1037,373,101,19; 1126,451,74,20; 1298,343,86,19 |
| `fleet/cargo-van-branded.webp` | 1536x1024 | 1 | 942,287,434,94 |
| `fleet/compact-cargo-branded.webp` | 1536x1024 | 1 | 1058,280,332,60 |
| `fleet/large-cargo-branded.webp` | 1536x1024 | 1 | 167,307,508,98 |
| `fleet/sedan-branded.webp` | 1536x1024 | 1 | 831,463,231,60 |
| `fleet/suv-branded.webp` | 1536x1024 | 1 | 867,436,338,79 |
| `city/toronto-final-mile.webp` | 1672x941 | 0 | No old brand lettering detected |
| `city/toronto-delivery-branded.webp` | 1672x941 | 0 | No old brand lettering detected |

`warehouse/warehouse-sorting-branded.webp` is byte-identical to `film/velcotiy-logistics-poster-branded.webp`, so it is covered by the poster edit. `fleet/ev-sedan-branded.webp` is byte-identical to `ev/ev-delivery-branded.webp`, so it is covered by the EV edit.

## 5. Restored Production Assets

All files below are in `public/public/media/gtn/`.

| Production asset | Restored source | Output size |
|---|---|---:|
| `gtn-hero-warehouse.webp` | `hero/velcotiy-hero-desktop.webp` | 1672x941 |
| `gtn-hero-warehouse-768.webp` | `hero/velcotiy-hero-mobile.webp` | 941x1672 |
| `gtn-hero-documents.webp` | `hero/velcotiy-sorting-desktop.webp` | 1672x941 |
| `gtn-hero-documents-768.webp` | `hero/velcotiy-sorting-desktop.webp` | 768x432 |
| `gtn-hero-road.webp` | `hero/velcotiy-loading-desktop.webp` | 1672x941 |
| `gtn-hero-road-768.webp` | `hero/velcotiy-loading-mobile.webp` | 941x1672 |
| `gtn-hero-ocean.webp` | `hero/velcotiy-departure-desktop.webp` | 1672x941 |
| `gtn-hero-ocean-768.webp` | `hero/velcotiy-departure-mobile.webp` | 941x1672 |
| `gtn-hero-air.webp` | `hero/velcotiy-toronto-desktop.webp` | 1672x941 |
| `gtn-hero-air-768.webp` | `hero/velcotiy-toronto-mobile.webp` | 941x1672 |
| `gtn-journey.webp` | `film/velcotiy-logistics-poster-branded.webp` | 1915x821 |
| `gtn-journey-768.webp` | `film/velcotiy-logistics-poster-branded.webp` | 768x329 |
| `gtn-journey-mobile.webp` | `film/velcotiy-logistics-poster-branded.webp` | 1915x821 |
| `gtn-journey-mobile-768.webp` | `film/velcotiy-logistics-poster-branded.webp` | 768x329 |
| `gtn-mode-air.webp` | `fleet/fleet-lineup-branded.webp` | 1672x941 |
| `gtn-mode-air-768.webp` | `fleet/fleet-lineup-branded.webp` | 768x432 |
| `gtn-mode-ocean.webp` | `hero/velcotiy-departure-desktop.webp` | 1672x941 |
| `gtn-mode-ocean-768.webp` | `hero/velcotiy-departure-desktop.webp` | 768x432 |
| `gtn-mode-road.webp` | `fleet/cargo-van-branded.webp` | 1536x1024 |
| `gtn-mode-road-768.webp` | `fleet/cargo-van-branded.webp` | 768x512 |
| `gtn-mode-customs.webp` | `operations/operations-center-branded.webp` | 1774x887 |
| `gtn-mode-customs-768.webp` | `operations/operations-center-branded.webp` | 768x384 |
| `gtn-mode-warehouse.webp` | `film/velcotiy-logistics-poster-branded.webp` | 1915x821 |
| `gtn-mode-warehouse-768.webp` | `film/velcotiy-logistics-poster-branded.webp` | 768x329 |
| `gtn-mode-distribution.webp` | `city/toronto-final-mile.webp` | 1672x941 |
| `gtn-mode-distribution-768.webp` | `city/toronto-final-mile.webp` | 768x432 |
| `gtn-operations.webp` | `operations/operations-center-branded.webp` | 1774x887 |
| `gtn-operations-768.webp` | `operations/operations-center-branded.webp` | 768x384 |
| `gtn-delivery.webp` | `city/toronto-final-mile.webp` | 1672x941 |
| `gtn-delivery-768.webp` | `city/toronto-final-mile.webp` | 768x432 |
| `gtn-care.webp` | `ev/ev-delivery-branded.webp` | 1672x941 |
| `gtn-care-768.webp` | `ev/ev-delivery-branded.webp` | 768x432 |
| `gtn-partner.webp` | `fleet/fleet-lineup-branded.webp` | 1672x941 |
| `gtn-partner-768.webp` | `fleet/fleet-lineup-branded.webp` | 768x432 |
| `gtn-coverage.webp` | `city/toronto-delivery-branded.webp` | 1672x941 |
| `gtn-coverage-768.webp` | `city/toronto-delivery-branded.webp` | 768x432 |
| `gtn-about.webp` | `operations/operations-center-branded.webp` | 1774x887 |
| `gtn-about-768.webp` | `operations/operations-center-branded.webp` | 768x384 |

## 6. Verification

- OCR checks were run against the edited sources and the final production assets at 1x and 2x, plus around every edited box.
- No confirmed `VELCOTIY` / `VELOCITY` text remains in the final production assets.
- A small fleet-lineup logo that was missed by the first OCR pass was found during final-asset verification, added, and re-verified.
- Remaining low-confidence OCR hits were inspected at high magnification and confirmed to be background/compression false positives, not old branding.
- Pixel-difference checks confirm that changes are localised to the branding areas; untouched regions differ only by normal WebP re-encoding noise.
- `npm run typecheck`: passed.
- `npm run lint`: 0 errors, 2 pre-existing warnings in `TrackingPage.tsx`.
- `npm run build`: passed.
- `public/dist/media/gtn/` was rebuilt and matches the new production assets.

## 7. Images Restored From Git History

None. `shippinga` is not a Git repository, so there was no Git history to restore from. The originals were recovered from the retained `3d-motion-logistics-website-main` project and backed up separately.

## 8. Images Requiring Manual Attention

Human visual QA is recommended for all edited assets because this environment has no image preview/vision capability. The edits are OCR- and pixel-verified, but realism, perspective and decal blending should still be checked by a person at full resolution.

Prioritise the large vehicle/container panels:

- `ev/ev-delivery-branded.webp`
- `fleet/cargo-van-branded.webp`
- `fleet/compact-cargo-branded.webp`
- `fleet/large-cargo-branded.webp`
- `fleet/sedan-branded.webp`
- `fleet/suv-branded.webp`
- `film/velcotiy-logistics-poster-branded.webp`

Semantic substitutions that may need review:

- `gtn-hero-air.webp` / `gtn-mode-air.webp` use the closest available original Toronto/fleet imagery because there was no original air-freight photograph in the retained media set.
- `gtn-mode-warehouse.webp` uses the original poster image, which is the same source as the original `warehouse-sorting-branded.webp`.
- `gtn-journey-mobile.webp` is currently unused by the application and is mapped to the film poster for consistency.

## 9. Website Changes

- No changes to `public/src/config/media.ts`.
- No changes to layout, copy, routing, forms, Admin or Server code.
- Only production image assets under `public/public/media/gtn/` were replaced.
- `public/dist/` was rebuilt.

## 10. Commit and Push

Not performed. `shippinga` has no `.git` repository and no `origin/main` remote configured.

If the correction is later moved into a Git repository, the intended commit scope is:

- `public/public/media/gtn/*.webp`
- `public/dist/` rebuild output
- `backups/` additions
- `GTN_EXISTING_IMAGE_REBRANDING_REPORT.md`
